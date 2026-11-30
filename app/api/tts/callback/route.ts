import { NextResponse } from 'next/server';
import { readPayload } from '@/lib/tiktok-oauth';
import { sbAnon, SERVER_SECRET } from '@/lib/supabase-server';
import { ttsExchange, ttsShops, ttsSave } from '@/lib/tts';
import { accountTimezone, type Conn } from '@/lib/tiktok';

export const dynamic = 'force-dynamic';

// TikTok Shop sends the seller back here after they authorize. Public: brand owners aren't Hub users.
// The signed state names the shop; without one we match the authorized shop to a Hub shop by its ID.
export async function GET(req: Request) {
  const u = new URL(req.url);
  const done = (ok: boolean, msg: string, ws?: string) =>
    NextResponse.redirect(`${u.origin}/connected?${new URLSearchParams({ ok: ok ? '1' : '0', msg, ...(ws ? { ws } : {}) })}`);
  const code = u.searchParams.get('code') || u.searchParams.get('auth_code');
  if (!code) return done(false, u.searchParams.get('error_description') || u.searchParams.get('error') || 'Authorization was cancelled.');
  const st = readPayload(u.searchParams.get('state') || '', 14 * 24 * 3600 * 1000);
  try {
    const tok = await ttsExchange(code);
    const shops = await ttsShops(tok.access_token);
    if (!shops.length) return done(false, 'TikTok returned no shops for this authorization.');
    // Which Hub shop each authorized TikTok shop belongs to (by shop ID).
    const owners = await Promise.all(shops.map(async (s) => (await sbAnon().rpc('hub_server_tts_find', { p_secret: SERVER_SECRET, p_shop: s.id })).data as string | null));
    let ws: string | null = st?.ws || null;
    let shop = shops[0];
    if (ws) {
      const i = owners.findIndex((o) => o === ws);
      if (i >= 0) shop = shops[i];
      else if (owners[0] && owners[0] !== ws) return done(false, `This login is for ${shops[0].name}, which is a different Hub shop. Log in to the right Seller Center account and open the link again.`);
    } else {
      const i = owners.findIndex(Boolean);
      if (i < 0) return done(false, `Authorized ${shops[0].name}, but no Hub shop has that shop ID. Ask ElevateCarts to add it.`);
      ws = owners[i]; shop = shops[i];
    }
    // Days follow the GMV Max ad account's time zone so sales and ad spend line up.
    let tz: string | undefined;
    const { data: t } = await sbAnon().rpc('hub_server_token', { p_secret: SERVER_SECRET, ws });
    const conn = (Array.isArray(t) ? t[0] : t) as Conn | null;
    if (conn?.access_token && conn.advertiser_id) tz = await accountTimezone(conn);
    await ttsSave(ws!, {
      ...(tz ? { tz } : {}),
      ...tok, shop_id: shop.id, shop_name: shop.name, shop_code: shop.code, region: shop.region, cipher: shop.cipher,
      ...(st?.uid ? { connected_by: st.uid } : { connected_by: '' }),
    });
    return done(true, `${shop.name} is connected. ElevateCarts can now see orders and settlements for your P&L.`, ws!);
  } catch (e: any) {
    return done(false, 'TikTok Shop: ' + (e.message || 'connection failed'));
  }
}
