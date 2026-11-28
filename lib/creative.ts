import type { Creative } from './tiktok';

/** How to name a GMV Max creative in the UI. TikTok hides affiliate handles when the token lacks access. */
export function creativeName(c: Pick<Creative, 'creator' | 'is_card' | 'item_id'>): string {
  if (c.is_card) return 'Product card';
  // TikTok returns the account's display name here ("Julie Star"), not its @handle.
  if (c.creator) return c.creator;
  return 'Unattributed video';
}
export function creativeSub(c: Pick<Creative, 'title' | 'product' | 'item_id' | 'creator'>): string {
  if (c.title) return c.title;
  return c.product || (c.item_id ? 'Video ' + c.item_id.slice(-6) : '');
}
