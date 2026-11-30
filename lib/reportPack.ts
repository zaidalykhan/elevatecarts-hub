import type { FullReport, Creative } from './tiktok';
import { shortProduct } from './productName';

/**
 * A full report repeats campaign and product details on every video row and carries
 * thousands of videos that never spent. Packing drops both (26 MB → a few MB for Glo Melanin);
 * unpack puts the repeated fields back from the campaign and product lists.
 */
export function packReport(r: FullReport): FullReport {
  const creatives = r.creatives
    .filter((c) => c.spend > 0 || c.orders > 0 || (c.prior && c.prior.spend > 0))
    .map((c) => {
      const { campaign, product, product_image, target_roi, bid_type, ...rest } = c; // eslint-disable-line @typescript-eslint/no-unused-vars
      return rest as Creative;
    });
  return { ...r, creatives, packed: true } as FullReport;
}

export function unpackReport(r: FullReport): FullReport {
  if (!(r as any)?.packed) return r;
  const camp = Object.fromEntries(r.campaigns.map((c) => [c.id, c]));
  const prod = Object.fromEntries(r.products.map((p) => [p.item_group_id, p]));
  r.creatives = r.creatives.map((c) => {
    const k = camp[c.campaign_id], p = prod[c.item_group_id];
    return { ...c, campaign: k?.name || '', target_roi: k?.target_roi || 0, bid_type: k?.bid_type || '', product: p && p.name !== p.item_group_id ? shortProduct(p.name) : '', product_image: p?.image || null };
  });
  delete (r as any).packed;
  return r;
}
