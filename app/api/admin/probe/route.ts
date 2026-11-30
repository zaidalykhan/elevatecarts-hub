import { NextResponse } from 'next/server';
import { sbServer, workspaceToken } from '@/lib/supabase-server';
import { ttRaw } from '@/lib/tiktok';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
// Temporary admin-only: call a read-only GMV Max endpoint with the shop's token.
export async function POST(req: Request) {
  const { data: admin } = await sbServer().rpc('hub_is_admin');
  if (!admin) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const { ws, path, params, method, version } = await req.json();
  if (!/^\/(gmv_max|campaign\/gmv_max)\//.test(path) || /create|update|delete/.test(path)) return NextResponse.json({ error: 'path not allowed' }, { status: 400 });
  const conn = await workspaceToken(ws);
  const t0 = Date.now();
  const j = await ttRaw(conn, path, { advertiser_id: conn.advertiser_id, ...params }, method === 'POST' ? 'POST' : 'GET', /^v\d\.\d$/.test(version || '') ? version : 'v1.3');
  return NextResponse.json({ ms: Date.now() - t0, store_id: conn.store_id, ...j });
}
