import { NextResponse } from 'next/server';
import { access, workspaceToken, sbAnon, SERVER_SECRET } from '@/lib/supabase-server';
import { syncVideoFinder } from '@/lib/videoFinder';
import { encode, decode } from '@/lib/reportCache';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// GET: when the finder last ran and what it saw. POST: run it now (team only).
export async function GET(req: Request) {
  const ws = new URL(req.url).searchParams.get('ws') || '';
  const { user, s } = await access(ws);
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const { data } = await s.from('hub_report_cache').select('payload, fetched_at, last_error').eq('workspace_id', ws).eq('range_key', 'videos').maybeSingle();
  let summary: any = {};
  try { if (data?.payload) summary = decode(data.payload); } catch { /* ignore */ }
  return NextResponse.json({ at: data?.fetched_at || null, error: data?.last_error || null, ...summary });
}

export async function POST(req: Request) {
  const ws = new URL(req.url).searchParams.get('ws') || '';
  const { user, canEdit, s } = await access(ws);
  if (!user || !canEdit) return NextResponse.json({ error: 'No access' }, { status: 403 });
  const { data: staff } = await s.rpc('hub_is_staff');
  if (!staff) return NextResponse.json({ error: 'Team only' }, { status: 403 });
  try {
    const conn = await workspaceToken(ws);
    const res: any = await syncVideoFinder(conn, ws, Date.now() + 45000);
    await sbAnon().rpc('hub_server_sync_put', { p_secret: SERVER_SECRET, ws, rk: 'videos', p_payload: encode({ eligible: res.eligible || 0, found: res.rows.length, campaigns: res.campaigns, note: res.note || null, at: new Date().toISOString() }), p_start: null, p_end: null, p_error: null });
    return NextResponse.json({ eligible: res.eligible || 0, found: res.rows.length, note: res.note || null });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Check failed' }, { status: 502 });
  }
}
