// The cross-shop to-do list: the morning brief of every shop plus the video finder's picks, in one queue.
import { PauseCircle, Rocket, Flame, Gauge, CalendarClock, Package, Boxes, Clapperboard, RotateCcw, Sparkles, Repeat } from 'lucide-react';
import type { BriefItem } from './brief';
import type { Creative } from './tiktok';
import type { FinderRow, ShopSummary } from './gmax';

export type TodoGroup = 'now' | 'today' | 'later';
export type TodoItem = {
  key: string; shop: ShopSummary; kind: string; group: TodoGroup; tone: 'ok' | 'warn' | 'info' | 'dim' | undefined;
  title: string; detail: string; impact: number | null; w: number; creative?: Creative; finder?: FinderRow; gid?: string; reasons?: string[];
};

export const KIND_ICON: Record<string, any> = {
  pause: PauseCircle, scale: Rocket, fatigue: Flame, account: Gauge, pacing: CalendarClock, product: Package, stock: Boxes, videos: Clapperboard,
  boost: Rocket, addback: RotateCcw, new: Sparkles, replacement: Repeat,
};
const TONE: Record<string, TodoItem['tone']> = {
  pause: undefined, scale: 'ok', fatigue: 'warn', account: undefined, pacing: 'warn', product: 'warn', stock: 'warn',
  boost: 'ok', addback: 'warn', new: 'info', replacement: 'info',
};
const FINDER_TITLE: Record<FinderRow['bucket'], string> = { boost: 'Boost', addback: 'Add back', new: 'New & taking off:', replacement: 'Replacement ready:' };

// What to show as "$/day at stake". The brief's impact is partly a sort weight, so only real money figures are shown.
function shownImpact(b: BriefItem): number | null {
  if (!b.impact) return null;
  if (b.kind === 'pause') return b.creative ? b.impact : b.impact / 10; // waste per day (summary is weighted x10)
  if (b.kind === 'product') return b.impact;
  return null;
}

export function todoItems(shops: ShopSummary[]): TodoItem[] {
  const out: TodoItem[] = [];
  for (const s of shops) {
    s.brief.forEach((b: BriefItem, i) => {
      if (b.kind === 'videos') return; // finder picks are listed one by one below
      out.push({
        key: `${s.id}:b:${b.kind}:${b.creative?.item_id || b.gid || i}:${b.title}`, shop: s, kind: b.kind,
        group: b.severity === 'high' ? 'now' : b.severity === 'medium' ? 'today' : 'later', tone: TONE[b.kind],
        title: b.title, detail: b.detail.replace(' Start with the pause list below.', ''), impact: shownImpact(b), w: b.impact || 0, creative: b.creative, gid: b.gid,
      });
    });
    s.finder.forEach((f) => {
      const who = f.creator ? `${f.creator}'s video` : 'a video';
      out.push({
        key: `${s.id}:f:${f.item_id}:${f.campaign_id}`, shop: s, kind: f.bucket, finder: f,
        group: f.bucket === 'boost' || f.bucket === 'addback' || f.bucket === 'new' ? 'today' : 'later', tone: TONE[f.bucket],
        title: `${FINDER_TITLE[f.bucket]} ${who}`, detail: (f.product ? f.product.slice(0, 60) + ' · ' : '') + (f.reasons?.[0] || ''), impact: null, w: f.score / 10, reasons: f.reasons,
      });
    });
  }
  const g = { now: 0, today: 1, later: 2 };
  return out.sort((a, b) => g[a.group] - g[b.group] || b.w - a.w);
}

export const finderCreative = (f: FinderRow): Creative => ({
  item_id: f.item_id, campaign_id: f.campaign_id, campaign: f.campaign || '', item_group_id: f.spu_id || '', product: f.product || '', product_image: f.product_image,
  title: f.caption, creator: f.creator || '', creator_avatar: f.creator_avatar, is_card: false, auth_type: '', status: f.delivery_status || '',
  spend: Number(f.ad_spend_7d) || 0, revenue: Number(f.ad_revenue_7d) || 0, orders: f.ad_orders_7d || 0, roas: Number(f.ad_spend_7d) ? Number(f.ad_revenue_7d) / Number(f.ad_spend_7d) : 0, cpo: f.ad_orders_7d ? Number(f.ad_spend_7d) / f.ad_orders_7d : 0, ctr: 0, cvr: 0, impressions: 0, clicks: 0, hook: 0, hold: 0, completion: 0, target_roi: 0, bid_type: '', prior: null, fatigue: null,
});

