import { NextResponse } from 'next/server';
import { sbAnon, SERVER_SECRET } from '@/lib/supabase-server';
import { syncShopPl } from '@/lib/ttsSync';
import { ttsReady } from '@/lib/tts';

export const dynamic = 'force-dynamic';
export const maxDuration = 90;

// Called every few minutes by the Supabase scheduler: TikTok Shop orders, settlements and ad spend for the P&L.
export async function GET(req: Request) {
  if (!SERVER_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET || SERVER_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!ttsReady()) return NextResponse.json({ skipped: 'TTS_APP_SECRET not set' });
  const t0 = Date.now();
  const db = sbAnon();
  const { data, error } = await db.rpc('hub_server_tts_due', { p_secret: SERVER_SECRET });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // Shops still backfilling and least recently synced go first.
  const shops = (data || []).sort((a: any, b: any) => (a.mode === 'live' ? 1 : 0) - (b.mode === 'live' ? 1 : 0)
    || (a.orders_synced_at ? Date.parse(a.orders_synced_at) : 0) - (b.orders_synced_at ? Date.parse(b.orders_synced_at) : 0));
  const results: Record<string, unknown> = {};
  for (const s of shops) {
    const left = t0 + 75000 - Date.now();
    if (left < 15000) break;
    const { data: claimed } = await db.rpc('hub_server_tts_claim', { p_secret: SERVER_SECRET, ws: s.workspace_id });
    if (!claimed) continue;
    // Split the time across the remaining shops so one big backfill doesn't starve the rest.
    const share = Math.max(15000, left / Math.max(1, shops.length - Object.keys(results).length));
    try { results[s.workspace_id.slice(0, 8)] = await syncShopPl(s.workspace_id, Date.now() + share); }
    finally { await db.rpc('hub_server_tts_state', { p_secret: SERVER_SECRET, ws: s.workspace_id, p: { release: true } }); }
  }
  return NextResponse.json({ results, ms: Date.now() - t0 });
}
