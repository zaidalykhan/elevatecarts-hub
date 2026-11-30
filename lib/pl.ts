// P&L maths shared by the P&L page and the MCP connection, so both give the same numbers.
import { addDays, daysInMonth, monthStart } from './dates';

export type Day = {
  day: string; orders: number; units: number; gross: number; discounts: number; net: number; cogs: number; uncosted: number;
  samples: number; sample_cogs: number; cancelled: number; settled_orders: number; settled_net: number; settlement: number;
  fees: number; affiliate: number; ship_cost: number; other_adj: number; ads_spend: number; ads_revenue: number;
};
export type Settings = {
  fixed: { name: string; monthly: number }[]; offsite: { month: string; gmv: number; margin: number }[];
  shipPerOrder: number; sampleShip: number; feeRate: number; affRate: number; refundRate: number; defaultRatio: number;
};
export const DEFAULTS: Settings = { fixed: [], offsite: [], shipPerOrder: 0, sampleShip: 0, feeRate: 0.08, affRate: 0.15, refundRate: 0, defaultRatio: 0.25 };
export type Period = 'mtd' | 'last_month' | '7d' | '30d' | string; // or 'YYYY-MM'

export const n = (v: unknown) => Number(v) || 0;
export const sumBy = (rows: Day[], k: keyof Day) => rows.reduce((a, r) => a + n(r[k]), 0);
export const pct = (v: number | null) => (v == null || !isFinite(v) ? '—' : `${(v * 100).toFixed(1)}%`);

export function periodRange(p: Period, today: string) {
  if (p === 'mtd') return { start: monthStart(today), end: today };
  if (p === '7d') return { start: addDays(today, -6), end: today };
  if (p === '30d') return { start: addDays(today, -29), end: today };
  if (p === 'last_month') { const end = addDays(monthStart(today), -1); return { start: monthStart(end), end }; }
  const start = p + '-01'; const last = addDays(monthStart(addDays(start, 32)), -1);
  return { start, end: last < today ? last : today };
}

/** Rates seen on orders TikTok has already settled. Used to estimate orders not settled yet. */
export function observed(rows: Day[]) {
  const sn = sumBy(rows, 'settled_net'), so = sumBy(rows, 'settled_orders');
  if (so < 30 || sn <= 0) return null;
  const aff = sumBy(rows, 'affiliate'), fees = Math.max(0, sumBy(rows, 'fees') - aff), ship = sumBy(rows, 'ship_cost');
  const adj = sumBy(rows, 'settlement') - sn + sumBy(rows, 'fees') + ship;
  return { feeRate: fees / sn, affRate: aff / sn, shipPerOrder: ship / so, adjRate: adj / sn, orders: so };
}

export function compute(rows: Day[], s: Settings, rates: ReturnType<typeof observed>, today: string) {
  const net = sumBy(rows, 'net'), orders = sumBy(rows, 'orders');
  const settledNet = sumBy(rows, 'settled_net'), settledOrders = sumBy(rows, 'settled_orders');
  const openNet = Math.max(0, net - settledNet), openOrders = Math.max(0, orders - settledOrders);
  const aff = sumBy(rows, 'affiliate'), feeAll = sumBy(rows, 'fees'), shipAct = sumBy(rows, 'ship_cost');
  const feeRate = rates?.feeRate ?? n(s.feeRate), affRate = rates?.affRate ?? n(s.affRate);
  const fees = Math.max(0, feeAll - aff) + openNet * feeRate;
  const affiliate = aff + openNet * affRate;
  // TikTok-bought labels show up in settlements; otherwise use the shop's own cost per order.
  const tiktokShip = rates && rates.shipPerOrder > 0.05;
  const shipping = tiktokShip ? shipAct + openOrders * rates!.shipPerOrder : orders * n(s.shipPerOrder);
  // Settled orders: whatever TikTok paid beyond net sales − fees − commissions − shipping (refunds, subsidies, adjustments).
  const adjSettled = sumBy(rows, 'settlement') - settledNet + feeAll + shipAct;
  const adjustments = adjSettled - openNet * n(s.refundRate) + sumBy(rows, 'other_adj');
  const cogs = sumBy(rows, 'cogs');
  const samples = sumBy(rows, 'sample_cogs') + sumBy(rows, 'samples') * n(s.sampleShip);
  const grossProfit = net - cogs - fees - affiliate - shipping + adjustments - samples;
  const ads = sumBy(rows, 'ads_spend'), adsRev = sumBy(rows, 'ads_revenue');
  let fixed = 0, offsiteGmv = 0, offsiteProfit = 0;
  for (const r of rows) {
    const dim = daysInMonth(r.day);
    fixed += s.fixed.reduce((a, f) => a + n(f.monthly), 0) / dim;
    const o = s.offsite.find((x) => x.month === r.day.slice(0, 7));
    if (o) {
      // A month in progress is entered month-to-date, so spread it over the days so far.
      const span = r.day.slice(0, 7) === today.slice(0, 7) ? Number(today.slice(8, 10)) : dim;
      offsiteGmv += n(o.gmv) / span; offsiteProfit += (n(o.gmv) * n(o.margin)) / span;
    }
  }
  const contribution = grossProfit - ads;
  const profit = contribution - fixed + offsiteProfit;
  const keep = net ? grossProfit / net : 0;
  return {
    gross: sumBy(rows, 'gross'), discounts: sumBy(rows, 'discounts'), net, orders, units: sumBy(rows, 'units'), cogs, fees, affiliate, shipping,
    adjustments, samples, sampleCount: sumBy(rows, 'samples'), grossProfit, ads, adsRev, contribution, fixed, offsiteGmv, offsiteProfit, profit,
    margin: net + offsiteGmv ? profit / (net + offsiteGmv) : null, breakEven: keep > 0 ? 1 / keep : null,
    settledShare: net ? settledNet / net : 0, uncosted: sumBy(rows, 'uncosted'), feeRate, affRate, usingObserved: !!rates,
  };
}

