import { NextResponse } from 'next/server';
import { sbServer, SERVER_SECRET } from '@/lib/supabase-server';
import { TT_APP_ID, TT_APP_SECRET, makeState } from '@/lib/tiktok-oauth';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  const back = (msg: string) => NextResponse.redirect(`${origin}/admin?tt_error=${encodeURIComponent(msg)}#tiktok`);
  const s = sbServer();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return NextResponse.redirect(`${origin}/login`);
  const { data: admin } = await s.rpc('hub_is_admin');
  if (!admin) return back('Only admins can connect TikTok ad accounts.');
  if (!TT_APP_SECRET || !SERVER_SECRET) return back('TIKTOK_APP_SECRET is not set in Vercel yet.');
  const url = new URL('https://business-api.tiktok.com/portal/auth');
  url.searchParams.set('app_id', TT_APP_ID);
  url.searchParams.set('state', makeState(user.id));
  url.searchParams.set('redirect_uri', `${origin}/api/tiktok/callback`);
  return NextResponse.redirect(url.toString());
}
