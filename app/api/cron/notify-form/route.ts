import { NextResponse } from 'next/server';
import { SERVER_SECRET } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

// Called by the database the moment someone submits a form on elevatecarts.com
// (website_leads = "See if you qualify", creator_applications = creator network).
// Emails the owner with every answer.
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const pretty: Record<string, string> = {
  'under-20k': 'Under $20K', '20k-100k': '$20K to $100K', '100k-500k': '$100K to $500K', '500k-plus': '$500K+',
  'not-live': 'Not live yet', 'live-under-50k': 'Live, under $50K/month', 'live-over-50k': 'Live, over $50K/month',
  creators: 'Creators', ads: 'Ads', content: 'Content', operations: 'Operations', 'not-sure': 'Not sure',
};
const p = (v: unknown) => (typeof v === 'string' && pretty[v]) || (typeof v === 'boolean' ? (v ? 'Yes' : 'No') : v);

export async function POST(req: Request) {
  if (!SERVER_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET || SERVER_SECRET}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const { table, record: r } = await req.json().catch(() => ({}));
  if (!r) return NextResponse.json({ error: 'no record' }, { status: 400 });

  let subject: string, title: string, rows: [string, unknown][];
  if (table === 'creator_applications') {
    subject = `New creator application: ${r.tiktok_handle ? '@' + String(r.tiktok_handle).replace(/^@/, '') : r.email}`;
    title = 'New creator application';
    rows = [['TikTok', r.tiktok_handle ? '@' + String(r.tiktok_handle).replace(/^@/, '') : ''], ['Email', r.email], ['Phone / WhatsApp', r.phone], ['GMV last 30 days', r.gmv_30d], ['Marketing emails OK', p(r.marketing_opt_in)], ['Page', r.page]];
  } else {
    const q = r.qualified;
    subject = `${q ? '✅ Qualified lead' : 'New lead (not qualified)'}: ${r.brand || r.name || r.email}`;
    title = q ? 'New qualified lead, they were shown your Calendly' : 'New lead (below your revenue minimum)';
    rows = [['Name', r.name], ['Email', r.email], ['Brand', r.brand], ['Website', r.website], ['Monthly revenue', p(r.revenue)], ['TikTok Shop', p(r.tiktok_status)], ['Biggest bottleneck', p(r.bottleneck)], ['Qualified', p(q)], ['Page', r.page]];
  }
  const when = new Date(r.created_at || Date.now()).toLocaleString('en-US', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' }) + ' PKT';
  const html = `<div style="font-family:Inter,Segoe UI,Arial,sans-serif;max-width:560px;color:#111114">
    <h2 style="margin:0 0 4px;font-size:20px">${esc(title)}</h2><p style="margin:0 0 18px;color:#71717a;font-size:13px">${esc(when)} · elevatecarts.com</p>
    <table style="border-collapse:collapse;width:100%;font-size:14px">${rows.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) =>
      `<tr><td style="padding:9px 12px 9px 0;color:#71717a;border-top:1px solid #eee;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:9px 0;border-top:1px solid #eee;font-weight:600">${/^https?:\/\//.test(String(v)) ? `<a href="${esc(v)}" style="color:#ff0a7f">${esc(v)}</a>` : k === 'Email' ? `<a href="mailto:${esc(v)}" style="color:#ff0a7f">${esc(v)}</a>` : esc(v)}</td></tr>`).join('')}</table>
    <p style="margin:20px 0 0;color:#a1a1aa;font-size:12px">All entries: Supabase → elevatecarts → Table Editor → ${esc(table)}</p></div>`;

  const key = process.env.RESEND_API_KEY;
  if (!key) { console.error('[notify-form] RESEND_API_KEY missing, email not sent for', table); return NextResponse.json({ ok: false, error: 'RESEND_API_KEY missing' }, { status: 503 }); }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.NOTIFY_FROM || 'ElevateCarts Website <notifications@elevatecarts.com>', to: (process.env.NOTIFY_TO || 'zaid@elevatecarts.com').split(',').map((s) => s.trim()), reply_to: r.email || undefined, subject, html }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) { console.error('[notify-form] Resend error', res.status, out); return NextResponse.json({ ok: false, error: out }, { status: 502 }); }
  return NextResponse.json({ ok: true, id: out.id });
}
