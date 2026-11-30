// TikTok Marketing API v1.3 — GMV Max. Ported from the working gmv.elevatecarts.com backend.
// Rules learned the hard way (see project notes):
// - Use /gmv_max/report/get/ (standard report returns zero rows for GMV Max).
// - Campaign-level totals are the source of truth; creative rows miss unattributed spend.
// - Attribute metrics (title, tt_account_name) need a single campaign AND a single item_group_id.
// - Video view-rate metrics also need a single item_group_id.
// - Dates are in the ad account's time zone.
import { addDays, daysBetween, todayIn } from './dates';

const TT = 'https://business-api.tiktok.com/open_api/v1.3';

export type Conn = { advertiser_id: string; store_id: string; access_token: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// One shared throttle per advertiser: caps requests per second and, when TikTok says
// "Too many requests", pauses every worker together instead of each one hammering on.
const gates = new Map<string, { next: number; coolUntil: number }>();
const MIN_GAP_MS = 25; // ~40 requests/second: app is on Ultimate (50 QPS shared across the app), leaves headroom
async function gate(key: string) {
  const g = gates.get(key) || { next: 0, coolUntil: 0 };
  gates.set(key, g);
  const now = Date.now();
  const at = Math.max(now, g.next, g.coolUntil);
  g.next = at + MIN_GAP_MS;
  if (at > now) await sleep(at - now);
}

export async function ttGet(conn: Conn, path: string, params: Record<string, unknown>, version = 'v1.3') {
  const url = new URL(TT.replace('v1.3', version) + path);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v)));
  const key = conn.advertiser_id;
  for (let attempt = 0; ; attempt++) {
    await gate(key);
    const r = await fetch(url.toString(), { headers: { 'Access-Token': conn.access_token }, cache: 'no-store' });
    const j = await r.json().catch(() => ({ code: -1, message: 'Bad response from TikTok' }));
    if (j.code === 0) return j.data;
    const limited = r.status === 429 || /too many requests|rate limit/i.test(j.message || '') || j.code === 51021 || j.code === 40100;
    if (limited && attempt < 4) {
      const g = gates.get(key)!;
      g.coolUntil = Math.max(g.coolUntil, Date.now() + 1200 * 2 ** attempt);
      continue;
    }
    throw new Error(j.message || 'TikTok error ' + j.code);
  }
}

export async function ttPost(conn: Conn, path: string, body: Record<string, unknown>) {
  const r = await fetch(TT + path, {
    method: 'POST',
    headers: { 'Access-Token': conn.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  return r.json() as Promise<{ code: number; message?: string; data?: any }>;
}

/** Runs async jobs with a concurrency cap so we stay fast without tripping rate limits. */
async function pool<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>, deadline = Infinity): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length && Date.now() < deadline) { const idx = i++; out[idx] = await fn(items[idx]); }
  });
  await Promise.all(workers);
  return out;
}

export async function accountTimezone(conn: Conn): Promise<string> {
  try {
    const d = await ttGet(conn, '/advertiser/info/', { advertiser_ids: [conn.advertiser_id], fields: ['timezone'] });
    return d?.list?.[0]?.timezone || 'America/New_York';
  } catch { return 'America/New_York'; }
}

export async function accountToday(conn: Conn): Promise<{ tz: string; today: string }> {
  const tz = await accountTimezone(conn);
  return { tz, today: todayIn(tz) };
}

async function report(conn: Conn, start: string, end: string, dims: string[], mets: string[], filtering: Record<string, unknown>) {
  const all: any[] = [];
  for (let page = 1; page <= 20; page++) {
    const d = await ttGet(conn, '/gmv_max/report/get/', {
      advertiser_id: conn.advertiser_id, store_ids: [conn.store_id], start_date: start, end_date: end,
      dimensions: dims, metrics: mets, filtering, page, page_size: 1000,
    });
    const list = d?.list || [];
    all.push(...list);
    const total = d?.page_info?.total_page || 1;
    if (page >= total || list.length < 1000) break;
  }
  return all;
}

const f = (v: unknown) => parseFloat(String(v ?? 0)) || 0;
const i = (v: unknown) => parseInt(String(v ?? 0), 10) || 0;

export type DayRow = { date: string; spend: number; revenue: number; orders: number };

/** Account-level daily totals for GMV Max (spend / revenue / orders). */
export async function dailyTotals(conn: Conn, start: string, end: string): Promise<DayRow[]> {
  // TikTok allows at most 30 days per request when splitting by day.
  const windows: [string, string][] = [];
  for (let a = start; a <= end; a = addDays(a, 30)) { const b = addDays(a, 29); windows.push([a, b < end ? b : end]); }
  const parts = await Promise.all(windows.map(([a, b]) => report(conn, a, b, ['advertiser_id', 'stat_time_day'], ['cost', 'orders', 'gross_revenue'], {})));
  const rows = parts.flat();
  return rows
    .map((r) => ({ date: String(r.dimensions?.stat_time_day || '').slice(0, 10), spend: f(r.metrics?.cost), revenue: f(r.metrics?.gross_revenue), orders: i(r.metrics?.orders) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export type Campaign = { id: string; name: string; type: 'PRODUCT' | 'LIVE'; target_roi: number; bid_type: string; spend: number; revenue: number; orders: number; roas: number; cpo: number };

/** Product GMV Max and Live GMV Max campaigns. Both count toward shop totals. */
export async function campaigns(conn: Conn, start: string, end: string, filter?: Record<string, unknown>): Promise<Campaign[]> {
  const mets = ['campaign_id', 'campaign_name', 'roas_bid', 'bid_type', 'cost', 'orders', 'gross_revenue'];
  const pull = async (type: 'PRODUCT' | 'LIVE') => {
    const rows = await report(conn, start, end, ['campaign_id'], mets, { ...(filter || {}), gmv_max_promotion_types: [type] });
    return rows.map((c): Campaign => {
      const spend = f(c.metrics?.cost), revenue = f(c.metrics?.gross_revenue), orders = i(c.metrics?.orders);
      return {
        id: String(c.dimensions?.campaign_id), name: c.metrics?.campaign_name || '', type, target_roi: f(c.metrics?.roas_bid),
        bid_type: c.metrics?.bid_type || '', spend, revenue, orders, roas: spend ? revenue / spend : 0, cpo: orders ? spend / orders : 0,
      };
    }).filter((c) => c.id && c.id !== 'undefined');
  };
  const [prod, live] = await Promise.all([pull('PRODUCT'), filter?.gmv_max_promotion_types ? Promise.resolve([] as Campaign[]) : pull('LIVE').catch(() => [] as Campaign[])]);
  return [...prod, ...live].sort((a, b) => b.spend - a.spend);
}

export type Creative = {
  item_id: string | null; campaign_id: string; campaign: string; item_group_id: string;
  product: string; product_image: string | null; title: string | null; creator: string; creator_avatar: string | null;
  is_card: boolean; auth_type: string; status: string;
  spend: number; revenue: number; orders: number; roas: number; cpo: number; ctr: number; cvr: number;
  impressions: number; clicks: number; hook: number; hold: number; completion: number;
  target_roi: number; bid_type: string;
  prior: { spend: number; revenue: number; orders: number; roas: number; cpo: number; ctr: number; cvr: number } | null;
  fatigue: number | null;
};

export type FullReport = {
  start: string; end: string; tz: string; today: string;
  totals: { spend: number; revenue: number; orders: number; roas: number; cpo: number };
  prevTotals: { spend: number; revenue: number; orders: number; roas: number; cpo: number };
  daily: DayRow[];
  campaigns: Campaign[];
  products: { item_group_id: string; name: string; image: string | null; spend: number; revenue: number; orders: number; roas: number; cpo: number }[];
  creatives: Creative[];
  warnings: string[];
};

function sumTotals(rows: DayRow[]) {
  const spend = rows.reduce((a, r) => a + r.spend, 0), revenue = rows.reduce((a, r) => a + r.revenue, 0), orders = rows.reduce((a, r) => a + r.orders, 0);
  return { spend, revenue, orders, roas: spend ? revenue / spend : 0, cpo: orders ? spend / orders : 0 };
}

// Product names and video attributes don't change between date ranges, so keep them
// warm across requests. This is what keeps "Today" fast after the first load.
const META_TTL = 6 * 60 * 60 * 1000;
const prodCache = new Map<string, { at: number; v: { name: string; image: string | null } }>();
type Attr = { title: string | null; creator: string; avatar: string | null; type: string; auth: string };
const attrCache = new Map<string, { at: number; v: Attr }>();
const pairDone = new Map<string, number>();
const fresh = (at?: number) => at !== undefined && Date.now() - at < META_TTL;

export async function fullReport(conn: Conn, start: string, end: string, tz: string, today: string, opts: { viewRates?: boolean; lite?: boolean; deadline?: number } = {}): Promise<FullReport> {
  const warnings: string[] = [];
  const deadline = opts.deadline ?? Date.now() + 45000;
  let skipped = false;
  const span = daysBetween(start, end) + 1;
  const prevStart = addDays(start, -span), prevEnd = addDays(start, -1);

  const [camps, daily] = await Promise.all([
    campaigns(conn, start, end),
    dailyTotals(conn, prevStart, end).catch((e) => { warnings.push('Daily trend: ' + e.message); return [] as DayRow[]; }),
  ]);
  const cur = daily.filter((d) => d.date >= start);
  const prev = daily.filter((d) => d.date < start);
  // Campaign-level totals are the accurate number for the period.
  const ct = camps.reduce((a, c) => ({ spend: a.spend + c.spend, revenue: a.revenue + c.revenue, orders: a.orders + c.orders }), { spend: 0, revenue: 0, orders: 0 });
  const totals = { ...ct, roas: ct.spend ? ct.revenue / ct.spend : 0, cpo: ct.orders ? ct.spend / ct.orders : 0 };
  const prevTotals = sumTotals(prev);

  const base: FullReport = { start, end, tz, today, totals, prevTotals, daily: cur, campaigns: camps, products: [], creatives: [], warnings };
  // Video and product detail only exists for product campaigns; Live campaigns count in the totals.
  const campIds = camps.filter((c) => c.type === 'PRODUCT').map((c) => c.id);
  if (!campIds.length || opts.lite) return base;
  const campMeta = Object.fromEntries(camps.map((c) => [c.id, c]));

  // Products per campaign
  const prodRows = await report(conn, start, end, ['campaign_id', 'item_group_id'], ['cost', 'orders', 'gross_revenue'], { campaign_ids: campIds });
  const gidsByCamp: Record<string, string[]> = {};
  const prodAgg: Record<string, { spend: number; revenue: number; orders: number }> = {};
  prodRows.forEach((p) => {
    const cid = String(p.dimensions?.campaign_id), gid = String(p.dimensions?.item_group_id || '');
    if (!gid) return;
    (gidsByCamp[cid] ||= []).includes(gid) || gidsByCamp[cid].push(gid);
    const a = (prodAgg[gid] ||= { spend: 0, revenue: 0, orders: 0 });
    a.spend += f(p.metrics?.cost); a.revenue += f(p.metrics?.gross_revenue); a.orders += i(p.metrics?.orders);
  });

  const prodMeta: Record<string, { name: string; image: string | null }> = {};
  for (const gid of Object.keys(prodAgg)) { const c = prodCache.get(gid); if (c && fresh(c.at)) prodMeta[gid] = c.v; }
  const needNames = campIds.filter((c) => gidsByCamp[c]?.some((g) => !prodMeta[g]));
  await pool(needNames, 10, async (cid) => {
    try {
      const pa = await report(conn, start, end, ['item_group_id'], ['product_name', 'product_image_url'], { campaign_ids: [cid] });
      pa.forEach((p) => {
        const g = String(p.dimensions?.item_group_id), v = { name: p.metrics?.product_name || '', image: p.metrics?.product_image_url || null };
        prodMeta[g] = v; if (v.name) prodCache.set(g, { at: Date.now(), v });
      });
    } catch (e: any) { warnings.push('Product names: ' + e.message); }
  }, deadline);
  base.products = Object.entries(prodAgg).map(([gid, a]) => ({
    item_group_id: gid, name: prodMeta[gid]?.name || gid, image: prodMeta[gid]?.image || null, ...a,
    roas: a.spend ? a.revenue / a.spend : 0, cpo: a.orders ? a.spend / a.orders : 0,
  })).sort((a, b) => b.spend - a.spend);

  // Creative delivery metrics (current + prior period) per campaign
  const deliveryMets = ['creative_delivery_status', 'cost', 'orders', 'cost_per_order', 'gross_revenue', 'product_impressions', 'product_clicks', 'ad_click_rate', 'ad_conversion_rate'];
  const rows: Creative[] = [];
  const priorMap: Record<string, Creative['prior']> = {};
  await pool(campIds.filter((c) => gidsByCamp[c]?.length), 10, async (cid) => {
    const gids = gidsByCamp[cid];
    try {
      const [curRows, priorRows] = await Promise.all([
        report(conn, start, end, ['campaign_id', 'item_group_id', 'item_id'], deliveryMets, { campaign_ids: [cid], item_group_ids: gids }),
        report(conn, prevStart, prevEnd, ['campaign_id', 'item_group_id', 'item_id'], ['cost', 'orders', 'gross_revenue', 'ad_click_rate', 'ad_conversion_rate'], { campaign_ids: [cid], item_group_ids: gids })
          .catch(() => [] as any[]),
      ]);
      priorRows.forEach((r) => {
        const iid = r.dimensions?.item_id ? String(r.dimensions.item_id) : null;
        if (!iid) return;
        const spend = f(r.metrics?.cost), revenue = f(r.metrics?.gross_revenue), orders = i(r.metrics?.orders);
        priorMap[cid + ':' + iid] = { spend, revenue, orders, roas: spend ? revenue / spend : 0, cpo: orders ? spend / orders : 0, ctr: f(r.metrics?.ad_click_rate) / 100, cvr: f(r.metrics?.ad_conversion_rate) / 100 };
      });
      curRows.forEach((r) => {
        const m = r.metrics || {}, d = r.dimensions || {};
        const iid = d.item_id ? String(d.item_id) : null;
        const gid = String(d.item_group_id || '');
        const spend = f(m.cost), revenue = f(m.gross_revenue), orders = i(m.orders);
        const camp = campMeta[cid];
        rows.push({
          item_id: iid, campaign_id: cid, campaign: camp?.name || '', item_group_id: gid,
          product: prodMeta[gid]?.name || '', product_image: prodMeta[gid]?.image || null,
          title: null, creator: '', creator_avatar: null, is_card: iid === '-1', auth_type: '', status: m.creative_delivery_status || '',
          spend, revenue, orders, roas: spend ? revenue / spend : 0, cpo: orders ? spend / orders : 0,
          ctr: f(m.ad_click_rate) / 100, cvr: f(m.ad_conversion_rate) / 100,
          impressions: i(m.product_impressions), clicks: i(m.product_clicks), hook: 0, hold: 0, completion: 0,
          target_roi: camp?.target_roi || 0, bid_type: camp?.bid_type || '', prior: null, fatigue: null,
        });
      });
    } catch (e: any) { warnings.push('Creatives: ' + e.message); }
  }, deadline);

  // Attributes (+ optional view rates): one call per campaign x product, only for products with spend.
  const pairs = campIds.flatMap((cid) => (gidsByCamp[cid] || []).map((gid) => ({ cid, gid })));
  const attr: Record<string, Attr> = {};
  rows.forEach((r) => { if (r.item_id) { const c = attrCache.get(r.item_id); if (c && fresh(c.at)) attr[r.item_id] = c.v; } });
  const views: Record<string, { hook: number; hold: number; completion: number }> = {};
  // Skip a product when every video in it already has cached attributes (unless view rates are wanted).
  const covered = (cid: string, gid: string) => fresh(pairDone.get(cid + ':' + gid)) && rows.every((r) => r.campaign_id !== cid || r.item_group_id !== gid || !r.item_id || attr[r.item_id]);
  const todo = opts.viewRates ? pairs : pairs.filter((p) => !covered(p.cid, p.gid));
  // Biggest spenders first, so if time runs out the videos that matter are filled in.
  const pairSpend: Record<string, number> = {};
  rows.forEach((r) => { const k = r.campaign_id + ':' + r.item_group_id; pairSpend[k] = (pairSpend[k] || 0) + r.spend; });
  todo.sort((a, b) => (pairSpend[b.cid + ':' + b.gid] || 0) - (pairSpend[a.cid + ':' + a.gid] || 0));
  await pool(todo, 20, async ({ cid, gid }) => {
    try {
      const a = await report(conn, start, end, ['item_id'], ['title', 'tt_account_name', 'tt_account_profile_image_url', 'tt_account_authorization_type', 'shop_content_type'], { campaign_ids: [cid], item_group_ids: [gid] });
      a.forEach((r) => {
        const iid = r.dimensions?.item_id ? String(r.dimensions.item_id) : null;
        if (!iid || attr[iid]) return;
        const raw = r.metrics?.tt_account_name || '';
        attr[iid] = { title: r.metrics?.title || null, creator: raw === '0' || raw === '-1' ? '' : raw, avatar: r.metrics?.tt_account_profile_image_url || null, type: r.metrics?.shop_content_type || 'VIDEO', auth: r.metrics?.tt_account_authorization_type || '' };
        attrCache.set(iid, { at: Date.now(), v: attr[iid] });
      });
      pairDone.set(cid + ':' + gid, Date.now());
    } catch { /* attribute metrics unavailable for this product */ }
    if (opts.viewRates) {
      try {
        const v = await report(conn, start, end, ['campaign_id', 'item_group_id', 'item_id'], ['ad_video_view_rate_2s', 'ad_video_view_rate_6s', 'ad_video_view_rate_p100'], { campaign_ids: [cid], item_group_ids: [gid] });
        v.forEach((r) => { const iid = r.dimensions?.item_id ? String(r.dimensions.item_id) : null; if (iid) views[iid] = { hook: f(r.metrics?.ad_video_view_rate_2s), hold: f(r.metrics?.ad_video_view_rate_6s), completion: f(r.metrics?.ad_video_view_rate_p100) }; });
      } catch { /* optional */ }
    }
  }, deadline);
  if (Date.now() >= deadline) skipped = true;
  if (skipped) warnings.push('Some video details were skipped to keep this fast. Refresh in a minute to fill them in.');

  rows.forEach((r) => {
    if (r.item_id && attr[r.item_id]) {
      const a = attr[r.item_id];
      r.title = a.title; r.creator = a.creator; r.creator_avatar = a.avatar; r.auth_type = a.auth;
      if (a.type === 'PRODUCT_CARD') r.is_card = true;
    }
    if (r.item_id && views[r.item_id]) Object.assign(r, views[r.item_id]);
    r.prior = r.item_id ? priorMap[r.campaign_id + ':' + r.item_id] || null : null;
    r.fatigue = fatigueScore(r);
  });
  base.creatives = rows.sort((a, b) => b.spend - a.spend);
  return base;
}

/** 0–100, higher = more fatigued. Decay vs the prior period weighs most; benchmarks fill in. */
export function fatigueScore(r: Creative): number | null {
  if (r.spend <= 0 || r.is_card) return null;
  const decay = (cur: number, prev: number) => (prev ? Math.min(100, Math.max(0, -((cur - prev) / Math.abs(prev)) * 100)) : null);
  const p = r.prior && r.prior.spend > 0 ? r.prior : null;
  const sig: { v: number | null; w: number }[] = [
    { v: p ? decay(r.roas, p.roas) : null, w: 4 },
    { v: p ? decay(r.ctr, p.ctr) : null, w: 3 },
    { v: p ? decay(r.cvr, p.cvr) : null, w: 3 },
    { v: p && p.cpo ? Math.min(100, Math.max(0, ((r.cpo - p.cpo) / p.cpo) * 100)) : null, w: 3 },
    { v: r.hook ? Math.max(0, (1 - r.hook / 35) * 100) : null, w: p ? 1 : 3 },
    { v: r.ctr ? Math.max(0, (1 - (r.ctr * 100) / 1.5) * 100) : null, w: p ? 1 : 2 },
    { v: r.cvr ? Math.max(0, (1 - (r.cvr * 100) / 3) * 100) : null, w: p ? 1 : 2 },
  ];
  const used = sig.filter((s) => s.v !== null) as { v: number; w: number }[];
  if (!used.length) return null;
  const w = used.reduce((a, s) => a + s.w, 0);
  return Math.round(used.reduce((a, s) => a + s.v * s.w, 0) / w);
}

/** Metrics for one creative or one campaign over a window — used for before/after impact checks. */
export async function entityWindow(conn: Conn, start: string, end: string, campaign_id: string, item_group_id?: string | null, item_id?: string | null) {
  if (item_id && item_group_id) {
    const rows = await report(conn, start, end, ['campaign_id', 'item_group_id', 'item_id'], ['cost', 'orders', 'gross_revenue'], { campaign_ids: [campaign_id], item_group_ids: [item_group_id] });
    const r = rows.find((x) => String(x.dimensions?.item_id) === String(item_id));
    const spend = f(r?.metrics?.cost), revenue = f(r?.metrics?.gross_revenue), orders = i(r?.metrics?.orders);
    return { spend, revenue, orders, roas: spend ? revenue / spend : 0, cpo: orders ? spend / orders : 0 };
  }
  const c = (await campaigns(conn, start, end, { campaign_ids: [campaign_id] })).find((x) => x.id === String(campaign_id));
  return c ? { spend: c.spend, revenue: c.revenue, orders: c.orders, roas: c.roas, cpo: c.cpo } : { spend: 0, revenue: 0, orders: 0, roas: 0, cpo: 0 };
}

/** Raw call for admin diagnostics: returns TikTok's whole answer, never throws. */
export async function ttRaw(conn: Conn, path: string, params: Record<string, unknown>, method: 'GET' | 'POST' = 'GET', version = 'v1.3') {
  const url = new URL(TT.replace('v1.3', version) + path);
  if (method === 'GET') Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v)));
  const r = await fetch(url.toString(), {
    method, cache: 'no-store',
    headers: { 'Access-Token': conn.access_token, ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}) },
    body: method === 'POST' ? JSON.stringify(params) : undefined,
  });
  const t = await r.text();
  try { return JSON.parse(t); } catch { return { code: -1, status: r.status, message: t.slice(0, 300) }; }
}
