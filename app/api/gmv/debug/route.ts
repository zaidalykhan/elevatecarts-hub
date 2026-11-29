import { NextResponse } from 'next/server';
import { sbServer, workspaceToken } from '@/lib/supabase-server';
import { report } from '@/lib/tiktok';
export const dynamic = 'force-dynamic';
// Temporary admin-only diagnostic.
export async function GET(req: Request) {
  const s = sbServer();
  const { data: admin } = await s.rpc('hub_is_admin');
  if (!admin) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const u = new URL(req.url);
  const conn = await workspaceToken(u.searchParams.get('ws') || '');
  const start = u.searchParams.get('start')!, end = u.searchParams.get('end')!;
  const out: Record<string, unknown> = {};
  for (const [k, f] of Object.entries({ product: { gmv_max_promotion_types: ['PRODUCT'] }, live: { gmv_max_promotion_types: ['LIVE'] }, none: {} })) {
    try { out[k] = (await report(conn, start, end, ['campaign_id'], ['campaign_name', 'cost', 'gross_revenue', 'orders'], f)).map((r) => ({ id: r.dimensions?.campaign_id, ...r.metrics })); }
    catch (e: any) { out[k] = 'ERR ' + e.message; }
  }
  return NextResponse.json(out);
}
