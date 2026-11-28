import type { SupabaseClient } from '@supabase/supabase-js';
import { fullReport, accountToday, type Conn } from './tiktok';
import { addDays } from './dates';
import { SERVER_SECRET } from './supabase-server';

export type WeeklyData = {
  week_start: string; week_end: string;
  gmv: { spend: number; revenue: number; orders: number; roas: number; cpo: number };
  prev: { spend: number; revenue: number; orders: number; roas: number; cpo: number };
  top: { creator: string; item_id: string | null; product: string; spend: number; revenue: number; orders: number; roas: number }[];
  stats: Record<string, number>;
};

/** Last full Monday–Sunday week in the ad account's time zone. */
export async function buildWeekly(db: SupabaseClient, ws: string, conn: Conn): Promise<WeeklyData> {
  const { tz, today } = await accountToday(conn);
  const dow = new Date(today + 'T00:00:00Z').getUTCDay(); // 0 = Sunday
  const lastSunday = addDays(today, dow === 0 ? -7 : -dow);
  const start = addDays(lastSunday, -6);
  const r = await fullReport(conn, start, lastSunday, tz, today);
  const { data: stats } = await db.rpc('hub_server_week_stats', { p_secret: SERVER_SECRET, ws, p_start: start, p_end: lastSunday });
  return {
    week_start: start, week_end: lastSunday, gmv: r.totals, prev: r.prevTotals,
    top: r.creatives.filter((c) => !c.is_card && c.orders > 0).sort((a, b) => b.revenue - a.revenue).slice(0, 5)
      .map((c) => ({ creator: c.creator, item_id: c.item_id, product: c.product, spend: c.spend, revenue: c.revenue, orders: c.orders, roas: c.roas })),
    stats: (stats as Record<string, number>) || {},
  };
}

export function weeklySummary(name: string, w: WeeklyData): string {
  const $ = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
  const ch = (a: number, b: number) => (b ? `${a >= b ? 'up' : 'down'} ${Math.abs(((a - b) / b) * 100).toFixed(0)}%` : 'no prior week');
  const lines = [
    `GMV Max revenue was ${$(w.gmv.revenue)} (${ch(w.gmv.revenue, w.prev.revenue)} on the week before) on ${$(w.gmv.spend)} of ad spend: ${w.gmv.roas.toFixed(2)}x ROAS across ${w.gmv.orders.toLocaleString('en-US')} orders.`,
  ];
  if (w.stats.decisions) lines.push(`${w.stats.decisions} optimizations made${w.stats.worked ? `, ${w.stats.worked} confirmed as improving results` : ''}.`);
  if (w.stats.posted) lines.push(`${w.stats.posted} retainer videos posted.`);
  if (w.stats.creators_added) lines.push(`${w.stats.creators_added} creators added to the pipeline.`);
  return lines.join(' ');
}

export function weeklyEmailHtml(name: string, w: WeeklyData, url: string): string {
  const row = (k: string, v: string) => `<tr><td style="padding:8px 0;color:#52525b;font-size:14px">${k}</td><td style="padding:8px 0;text-align:right;font-weight:600;color:#111114;font-size:14px">${v}</td></tr>`;
  const $ = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
  return `<!doctype html><html><body style="margin:0;background:#f6f6f9;font-family:Inter,Arial,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:32px 20px">
<div style="background:#fff;border:1px solid rgba(16,16,24,.09);border-radius:16px;padding:28px">
<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#f7294f;font-weight:600">Weekly report</div>
<h1 style="font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:22px;margin:8px 0 4px;color:#111114">${name}</h1>
<div style="color:#71717a;font-size:13px;margin-bottom:20px">${w.week_start} to ${w.week_end}</div>
<p style="color:#111114;font-size:15px;line-height:1.6">${weeklySummary(name, w)}</p>
<table style="width:100%;border-collapse:collapse;margin-top:12px">
${row('GMV Max revenue', $(w.gmv.revenue))}${row('Ad spend', $(w.gmv.spend))}${row('ROAS', w.gmv.roas.toFixed(2) + 'x')}${row('Orders', String(w.gmv.orders))}${row('Cost per order', '$' + w.gmv.cpo.toFixed(2))}
</table>
<a href="${url}" style="display:inline-block;margin-top:24px;background:linear-gradient(135deg,#ff0a7f,#b43bdd);color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:600;font-size:14px">Open the full report</a>
</div>
<div style="text-align:center;color:#71717a;font-size:12px;margin-top:16px">ElevateCarts · elevatecarts.com</div>
</div></body></html>`;
}

export async function sendEmail(to: string[], subject: string, html: string): Promise<{ ok: boolean; error?: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, error: 'Email not configured (RESEND_API_KEY missing)' };
  if (!to.length) return { ok: false, error: 'No client emails on this shop' };
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.REPORT_FROM || 'ElevateCarts <reports@elevatecarts.com>', to, subject, html }),
  });
  if (!r.ok) return { ok: false, error: await r.text() };
  return { ok: true };
}
