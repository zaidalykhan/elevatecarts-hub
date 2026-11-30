import { NextResponse } from 'next/server';
import { access, workspaceToken } from '@/lib/supabase-server';
import { ttGet } from '@/lib/tiktok';

export const dynamic = 'force-dynamic';
const cache = new Map<string, { at: number; data: unknown }>();

// TikTok's recommended ROI target and daily budget (based on the product category's averages).
// Optional gids = the products in a campaign, for a campaign-specific suggestion.
export async function GET(req: Request) {
  const u = new URL(req.url);
  const ws = u.searchParams.get('ws') || '';
  const gids = (u.searchParams.get('gids') || '').split(',').filter((g) => /^\d+$/.test(g)).slice(0, 50);
  const { user, canView } = await access(ws);
  if (!user || !canView) return NextResponse.json({ error: 'No access' }, { status: 403 });
  const key = `${ws}:${gids.sort().join(',')}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 6 * 3600 * 1000) return NextResponse.json(hit.data);
  try {
    const conn = await workspaceToken(ws);
    const d = await ttGet(conn, '/gmv_max/bid/recommend/', {
      advertiser_id: conn.advertiser_id, store_id: conn.store_id, shopping_ads_type: 'PRODUCT', optimization_goal: 'VALUE',
      ...(gids.length ? { item_group_ids: gids } : {}),
    });
    const data = { roas_bid: Number(d?.roas_bid) || null, budget: Number(d?.budget) || null };
    cache.set(key, { at: Date.now(), data });
    return NextResponse.json(data);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
