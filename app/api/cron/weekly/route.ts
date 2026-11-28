import { NextResponse } from 'next/server';
import { sbAnon, SERVER_SECRET } from '@/lib/supabase-server';
import { buildWeekly, weeklySummary, weeklyEmailHtml, sendEmail } from '@/lib/weekly';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Mondays: build last week's report for every active shop, save it, and email clients if email is set up.
export async function GET(req: Request) {
  if (!SERVER_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET || SERVER_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const db = sbAnon();
  const base = process.env.APP_URL || 'https://hub.elevatecarts.com';
  const { data: list, error } = await db.rpc('hub_server_workspaces', { p_secret: SERVER_SECRET });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const out: { ws: string; ok: boolean; emailed?: boolean; error?: string }[] = [];
  for (const w of list || []) {
    try {
      const { data: tok } = await db.rpc('hub_server_token', { p_secret: SERVER_SECRET, ws: w.id });
      const conn = Array.isArray(tok) ? tok[0] : tok;
      if (!conn?.access_token) continue;
      const data = await buildWeekly(db, w.id, conn);
      const summary = weeklySummary(w.name, data);
      const { data: rid } = await db.rpc('hub_server_save_report', { p_secret: SERVER_SECRET, ws: w.id, p_week: data.week_start, p_data: data, p_summary: summary });
      const { data: emails } = await db.rpc('hub_server_client_emails', { p_secret: SERVER_SECRET, ws: w.id });
      const sent = await sendEmail((emails as string[]) || [], `${w.name} weekly report: ${data.week_start}`, weeklyEmailHtml(w.name, data, `${base}/w/${w.id}/report`));
      if (sent.ok && rid) await db.rpc('hub_server_mark_sent', { p_secret: SERVER_SECRET, p_id: rid });
      out.push({ ws: w.name, ok: true, emailed: sent.ok, error: sent.error });
    } catch (e: any) { out.push({ ws: w.name, ok: false, error: e.message }); }
  }
  return NextResponse.json({ reports: out });
}
