// Sample-request vetting: look up each requester's real TikTok Shop record (Kalodata, cached 7 days and
// shared across shops) and sort them into approve / maybe / skip using the shop's rules.
import { sbAnon, SERVER_SECRET } from './supabase-server';
import { creatorByHandle, KaloError } from './kalodata';

import type { Rules } from './vettingRules';
export { DEFAULT_RULES, type Rules } from './vettingRules';

export type Intel = {
  found: boolean; handle: string; nickname?: string; creator_id?: string; status?: string; followers?: number;
  revenue?: number; video_revenue?: number; live_revenue?: number; video_views?: number; live_views?: number;
  videos?: number; lives?: number; shops?: number; products?: number; video_gpm?: number; new_followers?: number;
  email?: string; bio?: string; trend?: number[]; _keys?: string[];
};

const num = (v: unknown) => { const n = Number(v); return isFinite(n) ? n : 0; };
export const cleanHandle = (h: string) => h.trim().replace(/^https?:\/\/(www\.)?tiktok\.com\/@/i, '').replace(/^@/, '').replace(/[/?#].*$/, '').trim();

function toIntel(handle: string, d: any): Intel {
  return {
    found: true, handle: String(d?.creator_handle || handle).replace(/^@/, ''), _keys: d && typeof d === 'object' ? Object.keys(d).slice(0, 60) : undefined, nickname: d?.creator_nickname, creator_id: d?.creator_id ? String(d.creator_id) : undefined,
    status: d?.creator_status, followers: num(d?.creator_followers), revenue: num(d?.revenue), video_revenue: num(d?.video_revenue),
    live_revenue: num(d?.live_revenue), video_views: num(d?.video_views), live_views: num(d?.live_views), videos: num(d?.video_number),
    lives: num(d?.live_number), shops: num(d?.shop_number), products: num(d?.product_number), video_gpm: num(d?.video_gpm),
    new_followers: num(d?.new_followers), email: d?.creator_contact_email || undefined, bio: d?.creator_bio ? String(d.creator_bio).slice(0, 280) : undefined,
    trend: Array.isArray(d?.revenue_trend) ? d.revenue_trend.slice(-30).map(num) : undefined,
  };
}

/** Intel for many handles: cache first, then Kalodata for the rest (a few at a time). */
export async function intelFor(handles: string[], region = 'US', deadline = Date.now() + 45000) {
  const keys = handles.map((h) => `${region}:${h.toLowerCase()}`);
  const { data: cached } = await sbAnon().rpc('hub_server_intel_get', { p_secret: SERVER_SECRET, p_keys: keys });
  const out: Record<string, Intel> = {};
  for (const c of (cached as any[]) || []) out[c.handle.toLowerCase()] = c.found ? (c.data as Intel) : { found: false, handle: c.handle };
  const todo = handles.filter((h) => !out[h.toLowerCase()]);
  const fresh: any[] = [];
  let fatal: string | null = null, looked = 0;
  for (let i = 0; i < todo.length && !fatal; i += 5) {
    if (Date.now() > deadline) break;
    await Promise.all(todo.slice(i, i + 5).map(async (h) => {
      try {
        const intel = toIntel(h, await creatorByHandle(h, region));
        // Kalodata matches handles loosely: only trust an exact match.
        const exact = intel.handle.toLowerCase() === h.toLowerCase();
        const rec = exact ? intel : { found: false, handle: h };
        out[h.toLowerCase()] = rec; looked++;
        fresh.push({ key: `${region}:${h.toLowerCase()}`, region, handle: h, found: exact, data: exact ? intel : { closest: intel.handle } });
      } catch (e: any) {
        if (e instanceof KaloError && e.kind === 'notfound') { out[h.toLowerCase()] = { found: false, handle: h }; looked++; fresh.push({ key: `${region}:${h.toLowerCase()}`, region, handle: h, found: false, data: null }); }
        else if (e instanceof KaloError && (e.kind === 'auth' || e.kind === 'quota')) fatal = e.message;
        else out[h.toLowerCase()] = { found: false, handle: h, nickname: 'lookup failed' } as Intel;
      }
    }));
  }
  if (fresh.length) await sbAnon().rpc('hub_server_intel_put', { p_secret: SERVER_SECRET, p_rows: fresh });
  return { intel: out, looked, cachedCount: handles.length - todo.length, fatal, unfinished: todo.length - looked };
}

/** approve / maybe / skip, with plain reasons. `already` = this shop's own GMV Max sales from the creator. */
export function judge(i: Intel | undefined, rules: Rules, already?: { revenue: number; orders: number } | null) {
  const reasons: string[] = [];
  if (already && already.revenue > 0) {
    reasons.push(`Already sells for this shop: $${Math.round(already.revenue).toLocaleString('en-US')} in GMV Max sales in 30 days`);
    return { verdict: 'approve' as const, score: 100, reasons };
  }
  if (!i || !i.found) {
    reasons.push(i?.nickname === 'lookup failed' ? 'Lookup failed, try again' : 'No TikTok Shop sales record found (new or very small account)');
    return { verdict: 'maybe' as const, score: 20, reasons };
  }
  if (i.status === 'BELONGED_TO_SELLER') { reasons.push("This is a shop's own account, not an affiliate"); return { verdict: 'skip' as const, score: 5, reasons }; }
  const rev = i.revenue || 0, vids = i.videos || 0, views = i.video_views || 0;
  const money = (v: number) => '$' + Math.round(v).toLocaleString('en-US');
  if (rev >= rules.minSales && vids >= rules.minVideos) {
    reasons.push(`${money(rev)} in sales and ${vids} videos in the last 30 days`);
    if ((i.live_revenue || 0) > (i.video_revenue || 0)) reasons.push('Sells mostly on Live');
    return { verdict: 'approve' as const, score: Math.min(99, 60 + Math.round(Math.log10(rev + 1) * 8)), reasons };
  }
  if (rev >= rules.maybeSales || (vids >= rules.minVideos && views >= rules.maybeViews)) {
    reasons.push(rev >= rules.maybeSales ? `Some sales (${money(rev)}) but ${vids < rules.minVideos ? `only ${vids} videos` : `under ${money(rules.minSales)}`} in 30 days` : `Posts regularly (${vids} videos, ${Math.round(views / 1000)}k views) but few sales`);
    return { verdict: 'maybe' as const, score: 40, reasons };
  }
  reasons.push(vids === 0 ? 'No videos and no sales in the last 30 days' : `Only ${money(rev)} in sales and ${vids} video${vids === 1 ? '' : 's'} in 30 days`);
  return { verdict: 'skip' as const, score: 10, reasons };
}
