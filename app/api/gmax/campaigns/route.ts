import { NextResponse } from 'next/server';
import { access, workspaceToken } from '@/lib/supabase-server';
import { ttGet } from '@/lib/tiktok';
import { readCached } from '@/lib/reportCache';
import { unpackReport } from '@/lib/reportPack';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const cache = new Map<string, { at: number; data: unknown }>();

/** Live campaign settings (budget, status, ROI target) plus today's spend, for budget pacing bars. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const ws = u.searchParams.get('ws') || '';
  const { user, canView, s } = await access(ws);
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  if (!canView) return NextResponse.json({ error: 'No access' }, { status: 403 });
  const hit = cache.get(ws);
  if (hit && u.searchParams.get('fresh') !== '1' && Date.now() - hit.at < 5 * 60 * 1000) return NextResponse.json(hit.data);

  try {
    const conn = await workspaceToken(ws);
    const adv = conn.advertiser_id;
    const pull = async (type: 'PRODUCT_GMV_MAX' | 'LIVE_GMV_MAX') => {
      const d = await ttGet(conn, '/gmv_max/campaign/get/', { advertiser_id: adv, filtering: { gmv_max_promotion_types: [type] }, page_size: 50 }).catch(() => null);
      return ((d?.list || []) as any[]).map((c) => ({ ...c, _type: type === 'LIVE_GMV_MAX' ? 'LIVE' : 'PRODUCT' }));
    };
    const all = [...(await pull('PRODUCT_GMV_MAX')), ...(await pull('LIVE_GMV_MAX'))];
    const deadline = Date.now() + 18000;
    const rows = [];
    for (const c of all.slice(0, 25)) {
      let info: any = null;
      if (c.operation_status === 'ENABLE' && Date.now() < deadline) info = await ttGet(conn, '/campaign/gmv_max/info/', { advertiser_id: adv, campaign_id: c.campaign_id }).catch(() => null);
      rows.push({
        id: String(c.campaign_id), name: String(c.campaign_name || info?.campaign_name || ''), type: c._type,
        status: c.operation_status === 'ENABLE' ? 'on' : 'off',
        budget: Number(info?.budget ?? c.budget ?? 0) || null,
        roas_bid: Number(info?.roas_bid ?? c.roas_bid ?? 0) || null,
        bid_type: info?.deep_bid_type || info?.bid_type || c.bid_type || null,
        auto_videos: info ? info.product_video_specific_type !== 'CUSTOM_SELECTION' : null,
        accel: info?.accelerate_testing_for_new_videos || null,
      });
    }
    const saved = await readCached(s, ws, 'today').catch(() => null);
    const rt = saved ? unpackReport(saved.report) : null;
    const spendToday: Record<string, { spend: number; revenue: number; orders: number }> = {};
    (rt?.campaigns || []).forEach((c) => { spendToday[c.id] = { spend: c.spend, revenue: c.revenue, orders: c.orders }; });
    // How far through the ad account's day we are, so pacing compares spend with the time that has passed.
    let dayPct: number | null = null;
    if (rt?.tz) {
      const parts = new Intl.DateTimeFormat('en-US', { timeZone: rt.tz, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date());
      const h = Number(parts.find((p) => p.type === 'hour')?.value || 0), m = Number(parts.find((p) => p.type === 'minute')?.value || 0);
      dayPct = (h * 60 + m) / 1440;
    }
    const data = { campaigns: rows, today: spendToday, todayAt: saved?.fetchedAt || null, dayPct, tz: rt?.tz || null };
    cache.set(ws, { at: Date.now(), data });
    return NextResponse.json(data);
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Could not read campaigns' }, { status: 502 });
  }
}
