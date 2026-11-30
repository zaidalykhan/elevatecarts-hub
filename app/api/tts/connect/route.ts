import { NextResponse } from 'next/server';
import { access, SERVER_SECRET } from '@/lib/supabase-server';
import { signPayload } from '@/lib/tiktok-oauth';
import { ttsAuthorizeUrl, ttsReady } from '@/lib/tts';

export const dynamic = 'force-dynamic';

// ?ws=…           → opens TikTok Shop's authorization page (the person must be logged in to the shop's main Seller Center account).
// ?ws=…&format=json → returns a shareable link for the brand owner instead (valid 14 days).
export async function GET(req: Request) {
  const u = new URL(req.url);
  const ws = u.searchParams.get('ws') || '';
  const json = u.searchParams.get('format') === 'json';
  const { user, canView } = await access(ws);
  if (!user) return json ? NextResponse.json({ error: 'Not signed in' }, { status: 401 }) : NextResponse.redirect(`${u.origin}/login`);
  if (!canView) return json ? NextResponse.json({ error: 'No access' }, { status: 403 }) : NextResponse.redirect(`${u.origin}/`);
  if (!ttsReady() || !SERVER_SECRET) {
    const msg = 'TikTok Shop is not set up yet (app secret missing).';
    return json ? NextResponse.json({ error: msg }, { status: 400 }) : NextResponse.redirect(`${u.origin}/w/${ws}/settings?tts_error=${encodeURIComponent(msg)}#tiktok-shop`);
  }
  const url = ttsAuthorizeUrl(signPayload({ ws, uid: user.id, k: 'tts' }));
  return json ? NextResponse.json({ url }) : NextResponse.redirect(url);
}
