// Pulls TikTok Shop orders + finance settlements, and GMV Max daily spend, into Supabase for the P&L.
// Resumable: the order cursor and finished statements are saved as it goes, so a large backfill
// spreads over several background runs.
import { sbAnon, SERVER_SECRET } from './supabase-server';
import { tts, ttsConn, type TtsShop } from './tts';
import { dailyTotals, type Conn } from './tiktok';
import { addDays, todayIn } from './dates';

const rpc = (fn: string, args: Record<string, unknown>) => sbAnon().rpc(fn, { p_secret: SERVER_SECRET, ...args });
const num = (v: unknown) => { const n = parseFloat(String(v ?? '')); return isFinite(n) ? n : 0; };
const now = () => Math.floor(Date.now() / 1000);

type Cursor = { mode: 'backfill' | 'live'; ge: number; lt: number; token?: string | null };

/** One TikTok order → one row. Line items are per unit in API v202309. */
export function mapOrder(o: any, tz: string) {
  const created = Number(o.create_time) || now();
  const cancelled = o.status === 'CANCELLED';
  const active = (o.line_items || []).filter((li: any) => li.display_status !== 'CANCELLED' && !li.is_gift);
  const byKey: Record<string, { p: string; s: string; q: number; net: number }> = {};
  let gross = 0, sd = 0, pd = 0;
  for (const li of active) {
    const orig = num(li.original_price) || num(li.sale_price);
    const sdi = num(li.seller_discount);
    gross += orig; sd += sdi; pd += num(li.platform_discount);
    const k = `${li.product_id}|${li.sku_id}`;
    byKey[k] = byKey[k] || { p: String(li.product_id || ''), s: String(li.sku_id || ''), q: 0, net: 0 };
    byKey[k].q += Number(li.quantity) || 1;
    byKey[k].net += orig - sdi;
  }
  const pay = o.payment || {};
  if (!active.length && !cancelled) { gross = num(pay.original_total_product_price); sd = num(pay.seller_discount); pd = num(pay.platform_discount); }
  return {
    order_id: String(o.id), created_at: new Date(created * 1000).toISOString(), day: todayIn(tz, new Date(created * 1000)),
    status: o.status || null, is_sample: o.is_sample_order === true, cancelled,
    gross: +gross.toFixed(2), seller_discount: +sd.toFixed(2), platform_discount: +pd.toFixed(2), net: +(gross - sd).toFixed(2),
    shipping_paid: num(pay.shipping_fee), units: Object.values(byKey).reduce((a, b) => a + b.q, 0),
    items: Object.values(byKey).map((x) => ({ ...x, net: +x.net.toFixed(2) })),
    updated_at: new Date((Number(o.update_time) || created) * 1000).toISOString(),
  };
}

/** Sum every numeric field with one of these names, at any depth (the finance payload nests breakdowns). */
function pick(obj: any, names: string[]): number {
  let total = 0;
  const walk = (x: any) => {
    if (!x || typeof x !== 'object') return;
    for (const [k, v] of Object.entries(x)) {
      if (names.includes(k) && (typeof v === 'string' || typeof v === 'number')) total += num(v);
      else if (typeof v === 'object') walk(v);
    }
  };
  walk(obj);
  return total;
}
const AFF = ['affiliate_commission_amount', 'affiliate_partner_commission_amount', 'affiliate_ads_commission_amount'];

export function mapTxn(t: any, statementId: string, idx: number) {
  const fee = t.fee_amount ?? t.fee_tax_amount;
  return {
    txn_id: String(t.id || `${statementId}-${t.order_id || 'x'}-${idx}`),
    order_id: t.order_id ? String(t.order_id) : '', type: t.type || null,
    settlement: num(t.settlement_amount), fee_total: Math.abs(num(fee)), affiliate: Math.abs(pick(t, AFF)),
    ship_cost: Math.abs(num(t.shipping_cost_amount)), adjustment: num(t.adjustment_amount),
    raw: idx < 15 || (t.type && t.type !== 'ORDER') ? t : null,
  };
}

const firstArray = (d: any, key: string) => (Array.isArray(d?.[key]) ? d[key] : (Object.values(d || {}).find(Array.isArray) as any[]) || []);

async function syncOrders(c: TtsShop & { orders_cursor?: Cursor | null; backfill_from?: string | null }, deadline: number) {
  const tz = c.tz || 'America/Los_Angeles';
  let cur: Cursor = c.orders_cursor || {
    mode: 'backfill', ge: Math.floor(Date.parse((c.backfill_from || addDays(todayIn(tz), -45)) + 'T00:00:00Z') / 1000) - 12 * 3600, lt: now(), token: null,
  };
  if (cur.mode === 'live' && !cur.token) cur = { mode: 'live', ge: cur.lt - 900, lt: now(), token: null };
  let pages = 0, saved = 0;
  while (Date.now() < deadline) {
    const field = cur.mode === 'backfill' ? 'create_time' : 'update_time';
    const d = await tts(c.access_token, 'POST', '/order/202309/orders/search',
      { page_size: 100, sort_field: field, sort_order: 'ASC', page_token: cur.token || undefined },
      { [`${field}_ge`]: cur.ge, [`${field}_lt`]: cur.lt }, c.cipher);
    const orders = d?.orders || [];
    if (orders.length) {
      const { error } = await rpc('hub_server_tts_orders', { ws: c.workspace_id, p_rows: orders.map((o: any) => mapOrder(o, tz)) });
      if (error) throw new Error(error.message);
      saved += orders.length;
    }
    pages++;
    const next = d?.next_page_token || null;
    if (next && orders.length) cur = { ...cur, token: next };
    else if (cur.mode === 'backfill') cur = { mode: 'live', ge: cur.lt - 3600, lt: cur.lt, token: null }; // catch status changes since backfill began
    else { cur = { ...cur, token: null }; await rpc('hub_server_tts_state', { ws: c.workspace_id, p: { orders_cursor: cur, orders_synced_at: new Date().toISOString() } }); break; }
    await rpc('hub_server_tts_state', { ws: c.workspace_id, p: { orders_cursor: cur } });
  }
  return { pages, saved, mode: cur.mode };
}

async function syncFinance(c: TtsShop & { fin_from?: number | null; backfill_from?: string | null }, deadline: number) {
  const tz = c.tz || 'America/Los_Angeles';
  const from = c.fin_from || Math.floor(Date.parse((c.backfill_from || addDays(todayIn(tz), -45)) + 'T00:00:00Z') / 1000);
  const { data: doneIds } = await rpc('hub_server_tts_stmt_done', { ws: c.workspace_id });
  const done = new Set<string>((doneIds as any[] || []).map((x: any) => (typeof x === 'string' ? x : Object.values(x)[0] as string)));
  const statements: any[] = [];
  let token: string | null = null;
  do {
    const d = await tts(c.access_token, 'GET', '/finance/202309/statements',
      { statement_time_ge: from, statement_time_lt: now(), page_size: 100, sort_field: 'statement_time', sort_order: 'ASC', page_token: token || undefined }, undefined, c.cipher);
    statements.push(...firstArray(d, 'statements'));
    token = d?.next_page_token || null;
  } while (token && Date.now() < deadline);

  let processed = 0, txns = 0, complete = true, lastTime = from;
  for (const s of statements) {
    const sid = String(s.id);
    const time = Number(s.statement_time) || 0;
    if (done.has(sid)) { lastTime = Math.max(lastTime, time); continue; }
    if (Date.now() > deadline) { complete = false; break; }
    const stmt = { id: sid, time: new Date(time * 1000).toISOString(), day: todayIn(tz, new Date(time * 1000)), settlement: num(s.settlement_amount), count: null as number | null };
    let pt: string | null = null, idx = 0, finished = true;
    const rows: any[] = [];
    do {
      if (Date.now() > deadline) { finished = false; break; }
      const d = await tts(c.access_token, 'GET', `/finance/202309/statements/${sid}/statement_transactions`,
        { page_size: 100, sort_field: 'order_create_time', sort_order: 'ASC', page_token: pt || undefined }, undefined, c.cipher);
      for (const t of firstArray(d, 'statement_transactions')) rows.push(mapTxn(t, sid, idx++));
      stmt.count = d?.total_count ?? stmt.count;
      pt = d?.next_page_token || null;
    } while (pt);
    const { error } = await rpc('hub_server_tts_statement', { ws: c.workspace_id, p_stmt: stmt, p_rows: rows, p_done: finished });
    if (error) throw new Error(error.message);
    txns += rows.length;
    if (!finished) { complete = false; break; }
    processed++;
    lastTime = Math.max(lastTime, time);
  }
  // Re-list the last few days next time (statements can be added late); finished ones are skipped.
  await rpc('hub_server_tts_state', { ws: c.workspace_id, p: { fin_from: Math.max(from, lastTime - 3 * 86400), ...(complete ? { fin_synced_at: new Date().toISOString() } : {}) } });
  return { statements: statements.length, processed, txns, complete };
}

async function syncAds(ws: string, c: { tz: string | null; backfill_from?: string | null; ads_synced_at?: string | null }) {
  const { data } = await rpc('hub_server_token', { ws });
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.access_token || !row?.advertiser_id) return { days: 0 };
  const today = todayIn(c.tz || 'America/Los_Angeles');
  const start = c.ads_synced_at ? addDays(today, -3) : (c.backfill_from || addDays(today, -45));
  const days = await dailyTotals(row as Conn, start, today);
  if (days.length) await rpc('hub_server_pl_ads', { ws, p_rows: days });
  await rpc('hub_server_tts_state', { ws, p: { ads_synced_at: new Date().toISOString() } });
  return { days: days.length };
}

/** One sync pass for a shop. Ads every 30 min, orders every run, settlements hourly (or until backfilled). */
export async function syncShopPl(ws: string, deadline: number) {
  const c = (await ttsConn(ws)) as any;
  if (!c) return { skipped: 'not connected' };
  const out: Record<string, unknown> = {};
  const age = (t: string | null | undefined) => (t ? (Date.now() - new Date(t).getTime()) / 60000 : Infinity);
  try {
    if (age(c.ads_synced_at) > 30) out.ads = await syncAds(ws, c).catch((e) => ({ error: e.message }));
    out.orders = await syncOrders(c, deadline - 15000);
    if (age(c.fin_synced_at) > 60 && Date.now() < deadline - 5000) out.finance = await syncFinance(c, deadline);
    await rpc('hub_server_tts_state', { ws, p: { last_error: null } });
  } catch (e: any) {
    out.error = e.message;
    await rpc('hub_server_tts_state', { ws, p: { last_error: String(e.message || 'sync failed').slice(0, 300) } });
  }
  return out;
}
