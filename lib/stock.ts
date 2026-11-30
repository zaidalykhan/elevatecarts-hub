// Stock warnings: products about to sell out (or already out) while GMV Max is pushing them.
// Stock comes from the TikTok catalog sync; the sales pace comes from GMV Max orders in the report period.
// GMV Max only sees ad-driven orders, so real stock can run out sooner than this estimate.
import type { FullReport } from './tiktok';
import { shortProduct } from './productName';

export type CatalogRow = { item_group_id: string; title: string | null; quantity: number | null; status: string | null; gmv_max_status: string | null; min_price?: number | null };
export type StockLevel = 'out' | 'critical' | 'low';
export type StockAlert = {
  gid: string; name: string; qty: number; perDay: number; daysLeft: number | null;
  spend: number; revenue: number; inGmv: boolean; level: StockLevel; title: string; detail: string;
};

const DAYS_CRITICAL = 7, DAYS_LOW = 14;

export function stockAlerts(catalog: CatalogRow[] | null | undefined, r: FullReport | null | undefined): StockAlert[] {
  if (!catalog?.length) return [];
  const days = Math.max(1, r?.daily?.length || 7);
  const perf = Object.fromEntries((r?.products || []).map((p) => [p.item_group_id, p]));
  const out: StockAlert[] = [];
  for (const c of catalog) {
    if (c.quantity == null || /DELETED|ARCHIVED/i.test(c.status || '')) continue;
    const p = perf[c.item_group_id];
    const spend = p?.spend || 0, revenue = p?.revenue || 0, orders = p?.orders || 0;
    const inGmv = spend > 0 || c.gmv_max_status === 'OCCUPIED';
    if (!inGmv && orders === 0) continue; // not advertised and not selling through ads: not our problem here
    const perDay = orders / days;
    const qty = Number(c.quantity);
    const daysLeft = perDay > 0 ? qty / perDay : null;
    const name = shortProduct(c.title || p?.name || c.item_group_id);
    let level: StockLevel | null = null, title = '', detail = '';
    if (qty <= 0) {
      level = 'out';
      title = spend > 0 ? `${name} is sold out but still getting ad spend` : `${name} is sold out and still in GMV Max`;
      detail = spend > 0 ? `$${Math.round(spend / days).toLocaleString('en-US')}/day spent in this period. Restock, or pull it from the campaign.`
        : perDay > 0 ? `It was selling about ${perDay < 1 ? perDay.toFixed(1) : Math.round(perDay)} a day through ads. Restock or swap in another product.`
        : 'Restock it, or swap another product into the campaign.';
    } else if (daysLeft !== null && daysLeft < DAYS_CRITICAL) {
      level = 'critical';
      title = `${name} runs out in about ${Math.max(1, Math.round(daysLeft))} day${Math.round(daysLeft) === 1 ? '' : 's'}`;
      detail = `${qty} left, selling about ${perDay < 1 ? perDay.toFixed(1) : Math.round(perDay)} a day through ads alone. Reorder now or lower its budget.`;
    } else if ((daysLeft !== null && daysLeft < DAYS_LOW) || (daysLeft === null && qty <= 10 && inGmv)) { // a known pace wins over a small count
      level = 'low';
      title = `${name} is running low`;
      detail = daysLeft !== null ? `${qty} left, about ${Math.round(daysLeft)} days at the current ad pace.` : `Only ${qty} left and it's in GMV Max.`;
    }
    if (level) out.push({ gid: c.item_group_id, name, qty, perDay, daysLeft, spend, revenue, inGmv, level, title, detail });
  }
  const rank = { out: 0, critical: 1, low: 2 } as const;
  return out.sort((a, b) => rank[a.level] - rank[b.level] || b.spend - a.spend || b.revenue - a.revenue);
}

/** Short label for a product's stock in tables. */
export function stockLabel(a: StockAlert | undefined): { text: string; tone: 'no' | 'warn' } | null {
  if (!a) return null;
  if (a.level === 'out') return { text: 'Sold out', tone: 'no' };
  if (a.daysLeft !== null) return { text: `~${Math.max(1, Math.round(a.daysLeft))} days left`, tone: a.level === 'critical' ? 'no' : 'warn' };
  return { text: 'Low', tone: 'warn' };
}
