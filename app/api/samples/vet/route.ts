import { NextResponse } from 'next/server';
import { access, sbAnon, SERVER_SECRET } from '@/lib/supabase-server';
import { cleanHandle, intelFor, judge, DEFAULT_RULES, type Rules } from '@/lib/vetting';
import { eukaSampleRequests, isPending } from '@/lib/euka';
import { kalodataReady } from '@/lib/kalodata';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Vet sample requests for one shop. Body: { handles?: string[] } (pasted) or { source: 'euka' }.
export async function POST(req: Request) {
  const ws = new URL(req.url).searchParams.get('ws') || '';
  const { user, canEdit, s } = await access(ws);
  if (!user || !canEdit) return NextResponse.json({ error: 'No access' }, { status: 403 });
  const { data: staff } = await s.rpc('hub_is_staff');
  if (!staff) return NextResponse.json({ error: 'Team only' }, { status: 403 });
  if (!kalodataReady()) return NextResponse.json({ error: 'Kalodata is not connected yet. Add KALODATA_API_KEY in Vercel, then try again.' }, { status: 409 });

  const body = await req.json().catch(() => ({}));
  type Req = { handle: string; source: string; request_key: string; request: any };
  let reqs: Req[] = [];
  if (body.source === 'euka') {
    const { data: integ } = await sbAnon().rpc('hub_server_integration', { p_secret: SERVER_SECRET, ws, p_provider: 'euka' });
    const row = (integ as any[])?.[0];
    if (!row) return NextResponse.json({ error: 'Euka is not connected for this shop. Add its Euka OpenAPI key in Settings.' }, { status: 409 });
    try {
      const list = await eukaSampleRequests(row.secret, row.meta?.brand_id, Number(body.days) || 14);
      reqs = list.filter((r) => isPending(r.status)).map((r) => ({ handle: cleanHandle(r.handle), source: 'euka', request_key: r.id, request: { product: r.product, requested_at: r.requested_at, status: r.status } }));
    } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 502 }); }
  } else {
    const raw: string[] = Array.isArray(body.handles) ? body.handles : String(body.handles || '').split(/[\s,;]+/);
    const seen = new Set<string>();
    for (const h of raw.map(cleanHandle).filter((h) => /^[\w.]{2,40}$/.test(h))) {
      if (seen.has(h.toLowerCase())) continue; seen.add(h.toLowerCase());
      reqs.push({ handle: h, source: 'paste', request_key: '', request: null });
    }
  }
  if (!reqs.length) return NextResponse.json({ added: 0, message: body.source === 'euka' ? 'No pending sample requests in Euka for the last 14 days.' : 'No valid @handles found.' });
  if (reqs.length > 150) reqs = reqs.slice(0, 150);

  const [{ data: wsRow }, { data: mine }] = await Promise.all([
    s.from('hub_workspaces').select('vetting_rules').eq('id', ws).single(),
    s.from('hub_creators').select('handle, tiktok_name, ads_revenue_30d, ads_orders_30d').eq('workspace_id', ws).gt('ads_revenue_30d', 0),
  ]);
  const rules: Rules = { ...DEFAULT_RULES, ...((wsRow as any)?.vetting_rules || {}) };
  const sells = new Map<string, { revenue: number; orders: number }>();
  for (const c of (mine as any[]) || []) for (const n of [c.handle, c.tiktok_name]) if (n) sells.set(String(n).replace(/^@/, '').toLowerCase(), { revenue: Number(c.ads_revenue_30d) || 0, orders: Number(c.ads_orders_30d) || 0 });

  const handles = Array.from(new Set(reqs.map((r) => r.handle)));
  const res = await intelFor(handles, 'US');
  const rows = reqs.filter((r) => res.intel[r.handle.toLowerCase()] || sells.has(r.handle.toLowerCase())).map((r) => {
    const i = res.intel[r.handle.toLowerCase()];
    const j = judge(i, rules, sells.get(r.handle.toLowerCase()));
    return { ...r, intel: i || null, ...j };
  });
  if (rows.length) {
    const { error } = await sbAnon().rpc('hub_server_vetting_put', { p_secret: SERVER_SECRET, ws, p_rows: rows });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const skipped = reqs.length - rows.length;
  return NextResponse.json({
    added: rows.length, looked_up: res.looked, from_cache: res.cachedCount,
    error: res.fatal || undefined,
    message: skipped ? `${skipped} handle${skipped === 1 ? '' : 's'} not checked yet${res.fatal ? '' : ' (time limit), run again to finish'}.` : undefined,
  });
}
