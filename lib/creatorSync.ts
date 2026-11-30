// Keeps each shop's Creators page filled from GMV Max: anyone whose videos sold in the last 30 days
// is added, and everyone's 30-day ad numbers refresh. The team's own fields are never overwritten.
import { sbAnon, SERVER_SECRET } from './supabase-server';
import type { FullReport } from './tiktok';

export function creatorsFromReport(r: FullReport) {
  const m: Record<string, { name: string; avatar: string | null; revenue: number; spend: number; orders: number; videos: number }> = {};
  for (const c of r.creatives || []) {
    const name = (c.creator || '').trim();
    if (c.is_card || !name || name === 'undefined') continue;
    const k = name.toLowerCase();
    const x = (m[k] ||= { name, avatar: c.creator_avatar || null, revenue: 0, spend: 0, orders: 0, videos: 0 });
    x.revenue += c.revenue || 0; x.spend += c.spend || 0; x.orders += c.orders || 0; x.videos += 1;
    if (!x.avatar && c.creator_avatar) x.avatar = c.creator_avatar;
  }
  return Object.values(m).map((x) => ({ ...x, revenue: +x.revenue.toFixed(2), spend: +x.spend.toFixed(2) }));
}

export async function syncCreators(ws: string, r: FullReport) {
  const rows = creatorsFromReport(r);
  const { data, error } = await sbAnon().rpc('hub_server_creators_sync', { p_secret: SERVER_SECRET, ws, p_rows: rows, p_day: r.end || r.today });
  if (error) throw new Error(error.message);
  return data as { added: number; updated: number };
}
