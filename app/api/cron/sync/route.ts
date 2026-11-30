import { NextResponse } from 'next/server';
import { sbAnon, SERVER_SECRET } from '@/lib/supabase-server';
import { REFRESH_MIN, syncOne, saveCached } from '@/lib/reportCache';
import type { RangeKey } from '@/lib/dates';
import type { Conn } from '@/lib/tiktok';

export const dynamic = 'force-dynamic';
export const maxDuration = 90;

// Called every 2 minutes by the Supabase scheduler. Refreshes whichever shop/range is most
// overdue, as many as fit in ~60s, so pages open from saved data instead of waiting on TikTok.
export async function GET(req: Request) {
  if (!SERVER_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET || SERVER_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const t0 = Date.now();
  const db = sbAnon();
  const { data: targets, error } = await db.rpc('hub_server_sync_targets', { p_secret: SERVER_SECRET });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const now = Date.now();
  // Overdue = minutes past its refresh interval. Never-fetched ranges go first; "today" outranks the rest.
  const due = (targets || [])
    .map((t: any) => {
      const age = t.fetched_at ? (now - new Date(t.fetched_at).getTime()) / 60000 : Infinity;
      return { ...t, over: age - (REFRESH_MIN[t.range_key] ?? 60) };
    })
    .filter((t: any) => t.over >= 0 && !(t.claimed_at && now - new Date(t.claimed_at).getTime() < 3 * 60000))
    .sort((a: any, b: any) => {
      // Never-fetched first, then most overdue; "today" breaks ties.
      const x = isFinite(a.over) ? a.over : 1e9, y = isFinite(b.over) ? b.over : 1e9;
      return y - x || (a.range_key === 'today' ? -1 : b.range_key === 'today' ? 1 : 0);
    });

  const conns: Record<string, Conn | null> = {};
  const done: string[] = [], failed: string[] = [];
  for (const t of due) {
    if (Date.now() - t0 > 35000) break; // leave room for the job in flight
    const { data: claimed } = await db.rpc('hub_server_sync_claim', { p_secret: SERVER_SECRET, ws: t.workspace_id, rk: t.range_key });
    if (!claimed) continue;
    try {
      if (!(t.workspace_id in conns)) {
        const { data } = await db.rpc('hub_server_token', { p_secret: SERVER_SECRET, ws: t.workspace_id });
        const row = Array.isArray(data) ? data[0] : data;
        conns[t.workspace_id] = row?.access_token && row?.store_id ? row : null;
      }
      const conn = conns[t.workspace_id];
      if (!conn) { await saveCached(t.workspace_id, t.range_key, null, 'Not connected'); continue; }
      await syncOne(conn, t.workspace_id, t.range_key as RangeKey, Math.min(Date.now() + 45000, t0 + 80000), !t.fetched_at);
      done.push(`${t.workspace_id.slice(0, 8)}:${t.range_key}`);
    } catch (e: any) {
      failed.push(`${t.workspace_id.slice(0, 8)}:${t.range_key}: ${e.message}`);
      await saveCached(t.workspace_id, t.range_key, null, e.message || 'failed');
    }
  }
  return NextResponse.json({ done, failed, waiting: Math.max(0, due.length - done.length - failed.length), ms: Date.now() - t0 });
}
