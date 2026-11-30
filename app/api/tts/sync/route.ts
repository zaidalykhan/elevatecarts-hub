import { NextResponse } from 'next/server';
import { access, sbAnon, SERVER_SECRET } from '@/lib/supabase-server';
import { syncShopPl } from '@/lib/ttsSync';

export const dynamic = 'force-dynamic';
export const maxDuration = 90;

// "Sync now" from the P&L page (staff).
export async function POST(req: Request) {
  const ws = new URL(req.url).searchParams.get('ws') || '';
  const { user, canView, s } = await access(ws);
  if (!user || !canView) return NextResponse.json({ error: 'No access' }, { status: 403 });
  const { data: staff } = await s.rpc('hub_is_staff');
  if (!staff) return NextResponse.json({ error: 'Staff only' }, { status: 403 });
  const { data: claimed } = await sbAnon().rpc('hub_server_tts_claim', { p_secret: SERVER_SECRET, ws });
  if (!claimed) return NextResponse.json({ busy: true, message: 'A sync is already running for this shop.' });
  try { return NextResponse.json(await syncShopPl(ws, Date.now() + 70000)); }
  finally { await sbAnon().rpc('hub_server_tts_state', { p_secret: SERVER_SECRET, ws, p: { release: true } }); }
}
