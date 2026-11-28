import { NextResponse } from 'next/server';
import { access, workspaceToken, sbAnon, SERVER_SECRET } from '@/lib/supabase-server';
import { buildWeekly, weeklySummary, weeklyEmailHtml, sendEmail } from '@/lib/weekly';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/** Team builds (and optionally emails) last week's report for one shop on demand. */
export async function POST(req: Request) {
  const { ws, email } = await req.json().catch(() => ({}));
  const { user, canEdit } = await access(ws);
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  if (!canEdit) return NextResponse.json({ error: 'Team only' }, { status: 403 });
  try {
    const db = sbAnon();
    const conn = await workspaceToken(ws);
    const { data: w } = await db.rpc('hub_server_workspaces', { p_secret: SERVER_SECRET });
    const name = (w || []).find((x: any) => x.id === ws)?.name || 'Your shop';
    const data = await buildWeekly(db, ws, conn);
    const summary = weeklySummary(name, data);
    const { data: rid } = await db.rpc('hub_server_save_report', { p_secret: SERVER_SECRET, ws, p_week: data.week_start, p_data: data, p_summary: summary });
    let emailed: { ok: boolean; error?: string } | null = null;
    if (email) {
      const { data: emails } = await db.rpc('hub_server_client_emails', { p_secret: SERVER_SECRET, ws });
      const base = process.env.APP_URL || new URL(req.url).origin;
      emailed = await sendEmail((emails as string[]) || [], `${name} weekly report: ${data.week_start}`, weeklyEmailHtml(name, data, `${base}/w/${ws}/report`));
      if (emailed.ok && rid) await db.rpc('hub_server_mark_sent', { p_secret: SERVER_SECRET, p_id: rid });
    }
    return NextResponse.json({ ok: true, data, summary, emailed });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
