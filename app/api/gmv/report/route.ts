import { NextResponse } from 'next/server';
import { access, workspaceToken } from '@/lib/supabase-server';
import { accountToday, fullReport } from '@/lib/tiktok';
import { resolveRange, monthStart, type RangeKey } from '@/lib/dates';
import { readCached, saveCached, SYNC_RANGES } from '@/lib/reportCache';
import { packReport } from '@/lib/reportPack';

export const dynamic = 'force-dynamic';
export const maxDuration = 90;

const cache = new Map<string, { at: number; data: unknown }>();
const TTL = 3 * 60 * 1000;
const inflight = new Map<string, Promise<unknown>>();

export async function GET(req: Request) {
  const u = new URL(req.url);
  const ws = u.searchParams.get('ws') || '';
  const range = (u.searchParams.get('range') || '7d') as RangeKey;
  const fresh = u.searchParams.get('fresh') === '1';
  const views = u.searchParams.get('views') === '1';
  const lite = u.searchParams.get('lite') === '1';

  const { user, canView, s } = await access(ws);
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  if (!canView) return NextResponse.json({ error: 'No access to this shop' }, { status: 403 });

  const key = `${ws}:${range}:${u.searchParams.get('start')}:${u.searchParams.get('end')}:${views}:${lite}`;
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < TTL) return NextResponse.json(hit.data);

  // Standard ranges are kept fresh by the background sync: answer from saved data instantly.
  const custom = !!(u.searchParams.get('start') && u.searchParams.get('end'));
  const syncable = !custom && !views && SYNC_RANGES.includes(range);
  if (syncable && !fresh) {
    const saved = await readCached(s, ws, range);
    if (saved) {
      const { data: targets } = await s.from('hub_targets').select('*').eq('workspace_id', ws).eq('month', monthStart(saved.report.today)).maybeSingle();
      // The quick ("lite") request only needs headline numbers: skip the per-video rows so it lands in a second;
      // the full request that follows brings the videos.
      if (lite) return NextResponse.json({ report: { ...saved.report, creatives: [] }, targets: targets || null, fetchedAt: saved.fetchedAt, partial: true, saved: true });
      return NextResponse.json({ report: saved.report, targets: targets || null, fetchedAt: saved.fetchedAt, partial: false, saved: true });
    }
  }

  try {
    const conn = await workspaceToken(ws);
    const { tz, today } = await accountToday(conn);
    let { start, end } = resolveRange(range, today);
    const cs = u.searchParams.get('start'), ce = u.searchParams.get('end');
    if (cs && ce && /^\d{4}-\d{2}-\d{2}$/.test(cs) && /^\d{4}-\d{2}-\d{2}$/.test(ce)) { start = cs; end = ce; }

    // Two tabs asking for the same report share one TikTok pull.
    let job = inflight.get(key) as Promise<Awaited<ReturnType<typeof fullReport>>> | undefined;
    if (!job) {
      job = fullReport(conn, start, end, tz, today, { viewRates: views, lite });
      inflight.set(key, job);
      job.finally(() => inflight.delete(key)).catch(() => {});
    }
    const [report, targetsRes] = await Promise.all([
      job,
      s.from('hub_targets').select('*').eq('workspace_id', ws).eq('month', monthStart(today)).maybeSingle(),
    ]);
    if (syncable && !lite) await saveCached(ws, range, report).catch(() => {});
    const data = { report: packReport(report), targets: targetsRes.data || null, fetchedAt: new Date().toISOString(), partial: lite };
    cache.set(key, { at: Date.now(), data });
    return NextResponse.json(data);
  } catch (e: any) {
    console.error('[report]', ws, e?.message, e?.cause?.code || '');
    // TikTok hiccup: show the last good numbers rather than an error screen.
    if (hit) return NextResponse.json({ ...(hit.data as object), stale: true, staleReason: e.message });
    const saved = syncable ? await readCached(s, ws, range).catch(() => null) : null;
    if (saved) return NextResponse.json({ report: saved.report, targets: null, fetchedAt: saved.fetchedAt, partial: false, saved: true, stale: true, staleReason: e.message });
    return NextResponse.json({ error: e.message || 'Could not load TikTok data' }, { status: 502 });
  }
}
