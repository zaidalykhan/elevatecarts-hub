import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { sbAnon, SERVER_SECRET } from '@/lib/supabase-server';
import { decode } from '@/lib/reportCache';
import { unpackReport } from '@/lib/reportPack';
import { addDays, todayIn } from '@/lib/dates';
import { DEFAULTS, compute, observed, periodRange, type Day, type Settings } from '@/lib/pl';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// Read-only MCP server (Streamable HTTP, JSON responses) for the ElevateCarts team.
// Each person gets a private URL from their Account page; queries run with that person's Hub access.

const SERVER = { name: 'elevatecarts-hub', title: 'ElevateCarts Hub', version: '1.0.0' };
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const INSTRUCTIONS = 'ElevateCarts Hub: TikTok Shop data for the agency\'s client shops. Start with list_shops, then pass a shop name or id to the other tools. Money is in the shop currency (USD unless stated). Read-only.';

const shopArg = { shop: { type: 'string', description: 'Shop name (e.g. "Glo Melanin") or id from list_shops' } };
const TOOLS = [
  { name: 'list_shops', title: 'List shops', description: 'All client shops you can see, with ids and whether TikTok Shop order data is connected.', inputSchema: { type: 'object', properties: {} } },
  {
    name: 'gmv_max_report', title: 'GMV Max performance',
    description: 'GMV Max ad performance for a shop: totals vs the previous period, daily spend/revenue, campaigns (with ROI targets), products and top videos/creatives. Data refreshes every few minutes.',
    inputSchema: { type: 'object', required: ['shop'], properties: { ...shopArg,
      range: { type: 'string', enum: ['today', 'yesterday', '7d', '14d', '30d', 'mtd'], description: 'Date range (default 7d)' },
      top: { type: 'integer', description: 'How many products/videos to include (default 15, max 50)' } } },
  },
  {
    name: 'profit_and_loss', title: 'P&L',
    description: 'Profit & loss for a shop from TikTok Shop orders and settlements plus GMV Max spend: net sales, COGS, TikTok fees, creator commissions, shipping, refunds/adjustments, samples, ads, fixed costs, off-TikTok profit, net profit, margin, break-even ROAS. Only works for shops with TikTok Shop connected.',
    inputSchema: { type: 'object', required: ['shop'], properties: { ...shopArg,
      period: { type: 'string', description: 'mtd (default), last_month, 7d, 30d, or a month like 2026-10' },
      daily: { type: 'boolean', description: 'Include a day-by-day breakdown' } } },
  },
  {
    name: 'ad_spend_daily', title: 'Daily ad spend',
    description: 'GMV Max spend, attributed revenue and orders per day for a date range (synced for shops with TikTok Shop connected).',
    inputSchema: { type: 'object', required: ['shop'], properties: { ...shopArg, start: { type: 'string', description: 'YYYY-MM-DD' }, end: { type: 'string', description: 'YYYY-MM-DD' } } },
  },
  {
    name: 'decision_log', title: 'Decision log',
    description: 'Changes made to GMV Max campaigns (ROI target, budget, boosts, pauses...) by the team or imported from TikTok, with reasons and 3/7-day results.',
    inputSchema: { type: 'object', required: ['shop'], properties: { ...shopArg, days: { type: 'integer', description: 'Look back this many days (default 30)' }, limit: { type: 'integer' } } },
  },
  {
    name: 'products', title: 'Products & costs',
    description: 'Shop catalog with prices, stock, GMV Max status, all-time units sold and the unit cost / cost ratio used for profit.',
    inputSchema: { type: 'object', required: ['shop'], properties: { ...shopArg, limit: { type: 'integer', description: 'Default 50, max 200' } } },
  },
  {
    name: 'shop_records', title: 'Shop records',
    description: 'Other Hub records for a shop: tasks, creators, retainers, samples, wins, monthly targets, or weekly client report summaries.',
    inputSchema: { type: 'object', required: ['shop', 'type'], properties: { ...shopArg,
      type: { type: 'string', enum: ['tasks', 'creators', 'retainers', 'samples', 'wins', 'targets', 'weekly_reports'] }, limit: { type: 'integer' } } },
  },
].map((t) => ({ ...t, annotations: { readOnlyHint: true, openWorldHint: false } }));

const r2 = (v: unknown): unknown => {
  if (typeof v === 'number') return Math.round(v * 100) / 100;
  if (Array.isArray(v)) return v.map(r2);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null && x !== undefined && x !== '').map(([k, x]) => [k, r2(x)]));
  return v;
};

class UserError extends Error {}

async function q(uid: string, kind: string, ws: string | null, args: Record<string, unknown> = {}) {
  const { data, error } = await sbAnon().rpc('hub_server_mcp', { p_secret: SERVER_SECRET, p_uid: uid, p_kind: kind, p_ws: ws, p_args: args });
  if (error) throw new UserError(error.message);
  return data as any;
}

async function findShop(uid: string, shop: unknown) {
  const s = String(shop || '').trim().toLowerCase();
  if (!s) throw new UserError('Pass a shop name or id (see list_shops).');
  const shops = (await q(uid, 'shops', null)) as { id: string; name: string }[];
  const hit = shops.find((x) => x.id === s) || shops.find((x) => x.name.toLowerCase() === s)
    || shops.filter((x) => x.name.toLowerCase().includes(s) || s.includes(x.name.toLowerCase()))[0]
    || shops.find((x) => x.name.toLowerCase().replace(/\s/g, '').includes(s.replace(/\s/g, '')));
  if (!hit) throw new UserError(`No shop matches "${shop}". Shops: ${shops.map((x) => x.name).join(', ')}`);
  return hit;
}

async function runTool(uid: string, name: string, a: Record<string, any>) {
  if (name === 'list_shops') return { shops: await q(uid, 'shops', null) };
  const shop = await findShop(uid, a.shop);
  const tz = 'America/Los_Angeles';
  const today = todayIn(tz);

  if (name === 'gmv_max_report') {
    const range = ['today', 'yesterday', '7d', '14d', '30d', 'mtd'].includes(a.range) ? a.range : '7d';
    const top = Math.min(Math.max(Number(a.top) || 15, 1), 50);
    const row = await q(uid, 'report', shop.id, { range });
    if (!row?.payload) return { shop: shop.name, range, note: row?.error ? `Not available: ${row.error}` : 'This range has not synced yet. Try again in a few minutes.' };
    const r = unpackReport(decode(row.payload));
    return {
      shop: shop.name, range, start: r.start, end: r.end, timezone: r.tz, data_as_of: row.fetched_at,
      totals: r.totals, previous_period: r.prevTotals, daily: r.daily,
      campaigns: r.campaigns.map((c) => ({ name: c.name, type: c.type, roi_target: c.target_roi, bid_type: c.bid_type, spend: c.spend, revenue: c.revenue, orders: c.orders, roas: c.roas, cpo: c.cpo })),
      products: [...r.products].sort((x, y) => y.spend - x.spend).slice(0, top).map(({ image, ...p }) => p), // eslint-disable-line @typescript-eslint/no-unused-vars
      top_videos: [...r.creatives].sort((x, y) => y.spend - x.spend).slice(0, top).map((c) => ({
        video_id: c.item_id, creator: c.creator && c.creator !== 'undefined' ? c.creator : null, title: c.title, product: c.product, campaign: c.campaign, spend: c.spend, revenue: c.revenue, orders: c.orders,
        roas: c.roas, cpo: c.cpo, ctr: c.ctr, cvr: c.cvr, hook_rate: c.hook, hold_rate: c.hold, fatigue: c.fatigue,
        prior_period: c.prior ? { spend: c.prior.spend, roas: c.prior.roas } : null,
      })),
      warnings: r.warnings?.length ? r.warnings : undefined,
    };
  }

  if (name === 'profit_and_loss') {
    const period = a.period || 'mtd';
    const { start, end } = periodRange(period, today);
    const settings: Settings = { ...DEFAULTS, ...(await q(uid, 'pl_settings', shop.id)) };
    const [rows, rateRows] = await Promise.all([
      q(uid, 'pl_daily', shop.id, { start, end, default_ratio: settings.defaultRatio }) as Promise<Day[]>,
      q(uid, 'pl_daily', shop.id, { start: addDays(today, -60), end: today, default_ratio: settings.defaultRatio }) as Promise<Day[]>,
    ]);
    if (!rows.some((d) => Number(d.orders) > 0)) {
      return { shop: shop.name, period, start, end, note: 'No TikTok Shop orders synced for this period. The shop may not be connected to TikTok Shop yet (see list_shops).' };
    }
    const rates = observed(rateRows);
    const t = compute(rows, settings, rates, today);
    return {
      shop: shop.name, period, start, end,
      pnl: {
        gross_sales: t.gross, seller_discounts: -t.discounts, net_sales: t.net, cogs: -t.cogs, tiktok_fees: -t.fees, creator_commissions: -t.affiliate,
        shipping: -t.shipping, refunds_and_adjustments: t.adjustments, samples: -t.samples, gross_profit_before_ads: t.grossProfit,
        gmv_max_spend: -t.ads, profit_after_ads: t.contribution, fixed_costs: -t.fixed, off_tiktok_profit: t.offsiteProfit, net_profit: t.profit,
      },
      metrics: { orders: t.orders, units: t.units, sample_orders: t.sampleCount, margin: t.margin, ads_roas: t.ads ? t.adsRev / t.ads : null, break_even_roas: t.breakEven, off_tiktok_sales: t.offsiteGmv },
      method: {
        settled_share_of_sales: t.settledShare, fee_rate_for_unsettled: t.feeRate, commission_rate_for_unsettled: t.affRate,
        rates_from: t.usingObserved ? 'last 60 days of settled orders' : 'P&L settings (not enough settled orders yet)',
        sales_without_product_cost: t.uncosted, note: 'Settled orders use actual TikTok fees/commissions/refunds; newer orders are estimated.',
      },
      daily: a.daily ? rows.filter((d) => d.day <= today).map((d) => { const c = compute([d], settings, rates, today); return { day: d.day, orders: d.orders, net_sales: c.net, ads: c.ads, profit_after_ads: c.contribution }; }) : undefined,
    };
  }

  if (name === 'ad_spend_daily') {
    const start = a.start || addDays(today, -29), end = a.end || today;
    return { shop: shop.name, start, end, days: await q(uid, 'ads_daily', shop.id, { start, end }) };
  }
  if (name === 'decision_log') {
    const days = Math.min(Math.max(Number(a.days) || 30, 1), 365);
    return { shop: shop.name, days, decisions: await q(uid, 'decisions', shop.id, { start: addDays(today, -days), end: addDays(today, 1), limit: a.limit }) };
  }
  if (name === 'products') return { shop: shop.name, products: await q(uid, 'products', shop.id, { limit: a.limit }) };
  if (name === 'shop_records') {
    const type = String(a.type || '');
    if (!['tasks', 'creators', 'retainers', 'samples', 'wins', 'targets', 'weekly_reports'].includes(type)) throw new UserError('type must be one of tasks, creators, retainers, samples, wins, targets, weekly_reports');
    return { shop: shop.name, type, records: await q(uid, type, shop.id, { limit: a.limit }) };
  }
  throw new UserError(`Unknown tool ${name}`);
}

const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

async function handle(msg: any, uid: string) {
  const { id, method, params } = msg || {};
  if (id === undefined || id === null) return null; // notification
  switch (method) {
    case 'initialize': {
      const v = VERSIONS.includes(params?.protocolVersion) ? params.protocolVersion : VERSIONS[1];
      return { jsonrpc: '2.0', id, result: { protocolVersion: v, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER, instructions: INSTRUCTIONS } };
    }
    case 'ping': return { jsonrpc: '2.0', id, result: {} };
    case 'tools/list': return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
    case 'tools/call': {
      try {
        const out = r2(await runTool(uid, params?.name, params?.arguments || {}));
        return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out } };
      } catch (e: any) {
        const msg2 = e instanceof UserError ? e.message : 'Something went wrong reading the Hub.';
        if (!(e instanceof UserError)) console.error('mcp tool error', params?.name, e);
        return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: msg2 }], isError: true } };
      }
    }
    case 'resources/list': return { jsonrpc: '2.0', id, result: { resources: [] } };
    case 'prompts/list': return { jsonrpc: '2.0', id, result: { prompts: [] } };
    default: return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

async function who(token: string) {
  if (!/^ecmcp_[0-9a-f]{48}$/.test(token)) return null;
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const { data } = await sbAnon().rpc('hub_server_mcp_user', { p_secret: SERVER_SECRET, p_hash: hash });
  return (Array.isArray(data) ? data[0] : data) as { user_id: string; name: string } | null;
}

export async function POST(req: Request, { params }: { params: { token: string } }) {
  const user = await who(params.token);
  if (!user) return NextResponse.json(rpcError(null, -32001, 'This Hub connection link is invalid or was revoked. Make a new one on your Hub Account page.'), { status: 401 });
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json(rpcError(null, -32700, 'Parse error'), { status: 400 }); }
  const batch = Array.isArray(body);
  const out = (await Promise.all((batch ? body : [body]).map((m: any) => handle(m, user.user_id)))).filter(Boolean);
  if (!out.length) return new NextResponse(null, { status: 202 });
  return NextResponse.json(batch ? out : out[0], { headers: { 'cache-control': 'no-store' } });
}

export async function GET() {
  return new NextResponse('ElevateCarts Hub MCP endpoint. Add this URL as a custom connector in Claude.', { status: 405, headers: { allow: 'POST' } });
}
export async function DELETE() { return new NextResponse(null, { status: 405, headers: { allow: 'POST' } }); }
