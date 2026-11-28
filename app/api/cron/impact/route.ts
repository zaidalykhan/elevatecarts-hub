import { NextResponse } from 'next/server';
import { sbAnon, SERVER_SECRET } from '@/lib/supabase-server';
import { entityWindow, type Conn } from '@/lib/tiktok';
import { addDays } from '@/lib/dates';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Daily: for every change made 3 and 7 days ago, compare the N days after with the N days before.
// Excluding a video is judged on the campaign (the video stops spending); boosts on the video itself.
export async function GET(req: Request) {
  if (!SERVER_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET || SERVER_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const db = sbAnon();
  const { data: pending, error } = await db.rpc('hub_server_pending_checks', { p_secret: SERVER_SECRET });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const conns: Record<string, Conn | null> = {};
  let done = 0;
  const errors: string[] = [];
  for (const d of pending || []) {
    try {
      if (!(d.workspace_id in conns)) {
        const { data } = await db.rpc('hub_server_token', { p_secret: SERVER_SECRET, ws: d.workspace_id });
        const row = Array.isArray(data) ? data[0] : data;
        conns[d.workspace_id] = row?.access_token ? row : null;
      }
      const conn = conns[d.workspace_id];
      if (!conn || !d.campaign_id) continue;
      const day = String(d.created_at).slice(0, 10);
      const ageDays = (Date.now() - Date.parse(d.created_at)) / 86400000;
      const which = !d.check_3d ? '3d' : ageDays >= 7 && !d.check_7d ? '7d' : null;
      if (!which) continue;
      const n = which === '3d' ? 3 : 7;
      const creativeLevel = d.action === 'creative_boost' || d.action === 'add_creative';
      const [before, after] = await Promise.all([
        entityWindow(conn, addDays(day, -n), addDays(day, -1), d.campaign_id, creativeLevel ? d.item_group_id : null, creativeLevel ? d.entity_id : null),
        entityWindow(conn, addDays(day, 1), addDays(day, n), d.campaign_id, creativeLevel ? d.item_group_id : null, creativeLevel ? d.entity_id : null),
      ]);
      const roasDelta = before.roas ? ((after.roas - before.roas) / before.roas) * 100 : null;
      const cpoDelta = before.cpo ? ((after.cpo - before.cpo) / before.cpo) * 100 : null;
      let verdict = 'neutral';
      if (roasDelta !== null && roasDelta >= 5) verdict = 'worked';
      else if (roasDelta !== null && roasDelta <= -5) verdict = 'hurt';
      if (d.action === 'creative_boost' && after.orders > before.orders && (roasDelta ?? 0) > -10) verdict = 'worked';
      await db.rpc('hub_server_save_check', {
        p_secret: SERVER_SECRET, p_id: d.id, p_which: which, p_verdict: verdict,
        p_data: { level: creativeLevel ? 'creative' : 'campaign', days: n, before, after, roas_delta: roasDelta, cpo_delta: cpoDelta },
      });
      done++;
    } catch (e: any) { errors.push(`${d.id}: ${e.message}`); }
  }
  return NextResponse.json({ checked: done, pending: pending?.length || 0, errors });
}
