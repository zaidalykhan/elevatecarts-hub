// The morning brief: turns a GMV Max report + the shop's targets into a short list of things to do.
// Software recommends, operators confirm. Nothing here changes anything on TikTok.
import type { Creative, FullReport } from './tiktok';
import { daysInMonth } from './dates';
import { creativeName } from './creative';
import { money } from './format';
import { shortProduct } from './productName';
import type { StockAlert } from './stock';

export type Targets = { gmv_goal?: number | null; ad_budget?: number | null; roas_target?: number | null; cpo_target?: number | null };

export type BriefItem = {
  kind: 'pause' | 'scale' | 'fatigue' | 'account' | 'pacing' | 'product' | 'stock' | 'videos';
  gid?: string;
  severity: 'high' | 'medium' | 'info';
  title: string;
  detail: string;
  creative?: Creative;
  impact?: number; // $ per day at stake, used to rank
};

export function effectiveRoasTarget(t: Targets | null | undefined, r: FullReport): number {
  if (t?.roas_target) return Number(t.roas_target);
  const custom = r.campaigns.filter((c) => c.target_roi > 0);
  if (custom.length) return custom.reduce((a, c) => a + c.target_roi * c.spend, 0) / Math.max(1, custom.reduce((a, c) => a + c.spend, 0)) || custom[0].target_roi;
  return 2;
}

export function effectiveCpoTarget(t: Targets | null | undefined, r: FullReport): number {
  if (t?.cpo_target) return Number(t.cpo_target);
  return r.totals.cpo ? r.totals.cpo * 1.5 : 25;
}

export function classify(c: Creative, roasT: number, cpoT: number): 'pause' | 'scale' | 'watch' | null {
  if (c.is_card || !c.item_id || c.status === 'EXCLUDED') return null; // already excluded: nothing left to do
  const minSpend = Math.max(cpoT * 1.5, 15);
  if (c.spend >= minSpend && c.orders === 0) return 'pause';
  if (c.spend >= minSpend && c.roas < roasT * 0.6) return 'pause';
  if (c.orders >= 3 && c.roas >= roasT * 1.3 && c.status !== 'EXCLUDED') return 'scale';
  if ((c.fatigue ?? 0) >= 60 && c.spend >= minSpend / 2) return 'watch';
  return null;
}

export function buildBrief(r: FullReport, t: Targets | null | undefined, mtd?: { revenue: number; spend: number; today: string } | null, stock?: StockAlert[] | null): BriefItem[] {
  const items: BriefItem[] = [];
  const days = r.daily.length || 1;
  const roasT = effectiveRoasTarget(t, r);
  const cpoT = effectiveCpoTarget(t, r);

  // Account health
  if (r.totals.spend > 0 && r.totals.roas < roasT * 0.9) {
    items.push({ kind: 'account', severity: 'high', title: `Account ROAS ${r.totals.roas.toFixed(2)}x is under the ${roasT.toFixed(2)}x target`,
      detail: `Spent ${money(r.totals.spend)} for ${money(r.totals.revenue)} in this period. Start with the pause list below.`, impact: 1e6 });
  }

  // Pacing against the monthly goal
  if (mtd && t?.gmv_goal) {
    const dim = daysInMonth(mtd.today), day = Number(mtd.today.slice(8, 10));
    const expected = (Number(t.gmv_goal) * day) / dim;
    const gap = mtd.revenue - expected;
    const needPerDay = (Number(t.gmv_goal) - mtd.revenue) / Math.max(1, dim - day + 1);
    if (gap < -expected * 0.05) {
      items.push({ kind: 'pacing', severity: gap < -expected * 0.15 ? 'high' : 'medium', title: `Behind pace by ${money(Math.abs(gap))} this month`,
        detail: `${money(mtd.revenue)} of ${money(Number(t.gmv_goal))} GMV goal. Needs about ${money(needPerDay)}/day for the rest of the month.`, impact: 1e5 });
    }
  }
  if (mtd && t?.ad_budget) {
    const dim = daysInMonth(mtd.today), day = Number(mtd.today.slice(8, 10));
    const expected = (Number(t.ad_budget) * day) / dim;
    if (mtd.spend > expected * 1.1) items.push({ kind: 'pacing', severity: 'medium', title: `Ad spend running ${(((mtd.spend - expected) / expected) * 100).toFixed(0)}% over budget pace`,
      detail: `${money(mtd.spend)} spent vs ${money(expected)} expected by today (${money(Number(t.ad_budget))} monthly budget).`, impact: 5e4 });
  }

  const pauses = r.creatives.filter((c) => classify(c, roasT, cpoT) === 'pause');
  const scales = r.creatives.filter((c) => classify(c, roasT, cpoT) === 'scale');
  const fatigued = r.creatives.filter((c) => classify(c, roasT, cpoT) === 'watch');

  if (pauses.length) {
    const waste = pauses.reduce((a, c) => a + Math.max(0, c.spend - c.revenue / roasT), 0) / days;
    items.push({ kind: 'pause', severity: 'high', title: `${pauses.length} video${pauses.length > 1 ? 's' : ''} burning budget`,
      detail: `About ${money(waste)}/day spent above what the ${roasT.toFixed(2)}x target allows. Review and exclude.`, impact: waste * 10 });
  }
  pauses.slice(0, 3).forEach((c) => items.push({ kind: 'pause', severity: 'medium', creative: c,
    title: `Exclude ${creativeName(c)}`,
    detail: c.orders === 0 ? `${money(c.spend)} spent, 0 orders` : `${c.roas.toFixed(2)}x ROAS on ${money(c.spend)} spend`, impact: c.spend / days }));

  scales.slice(0, 3).forEach((c) => items.push({ kind: 'scale', severity: 'medium', creative: c,
    title: `Boost ${creativeName(c)}`,
    detail: `${c.roas.toFixed(2)}x ROAS, ${c.orders} orders at $${c.cpo.toFixed(2)} CPO`, impact: (c.revenue / days) * 0.5 }));

  fatigued.slice(0, 2).forEach((c) => items.push({ kind: 'fatigue', severity: 'info', creative: c,
    title: `${creativeName(c)} is wearing out`,
    detail: c.prior ? `ROAS ${c.prior.roas.toFixed(2)}x → ${c.roas.toFixed(2)}x vs prior period. Line up a replacement.` : `Fatigue score ${c.fatigue}. Line up a replacement.`, impact: c.spend / days / 2 }));

  // Product with spend and weak return
  r.products.filter((p) => p.spend > cpoT * 3 && p.roas < roasT * 0.7).slice(0, 2).forEach((p) => items.push({ kind: 'product', severity: 'medium',
    title: `${shortProduct(p.name)} is under target`, detail: `${p.roas.toFixed(2)}x ROAS on ${money(p.spend)}. Check price, stock and creatives.`, impact: p.spend / days }));

  // Stock: sold-out products still getting ad spend, and best sellers about to run out.
  const st = stock || [];
  const shown = st.filter((a) => (a.level === 'out' && (a.spend > 0 || a.perDay > 0)) || a.level === 'critical' || (a.level === 'low' && a.perDay > 0)).slice(0, 4);
  shown.forEach((a) => items.push({
    kind: 'stock', gid: a.gid, title: a.title, detail: a.detail,
    severity: (a.level === 'out' && a.spend > 0) || a.level === 'critical' ? 'high' : 'medium',
    impact: a.level === 'out' ? a.spend / days * 20 + a.revenue / days : (a.revenue / days) * (a.level === 'critical' ? 5 : 1),
  }));
  // Sold-out products with no recent ad sales are just clutter in the campaign: one summary line, with the count.
  const idleOut = st.filter((a) => a.level === 'out' && a.inGmv && !shown.includes(a)).length;
  if (idleOut > 0) items.push({ kind: 'stock', severity: 'info', title: `${idleOut} sold-out product${idleOut > 1 ? 's are' : ' is'} still in GMV Max campaigns`, detail: 'No recent ad sales, so little is at stake. Restock or remove them to keep campaigns tidy.', impact: 0 });

  return items.sort((a, b) => (b.impact || 0) - (a.impact || 0));
}
