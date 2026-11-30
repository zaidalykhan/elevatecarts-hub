import { NextResponse } from 'next/server';
import { readPayload } from '@/lib/tiktok-oauth';
import { exchangeAccountCode, accountProfile, saveAccount } from '@/lib/ttAccount';

export const dynamic = 'force-dynamic';

// TikTok sends the brand back here (hub.elevatecarts.com). The signed state says which shop and who started it.
export async function GET(req: Request) {
  const u = new URL(req.url);
  const st = readPayload(u.searchParams.get('state') || '');
  const back = (ws: string | undefined, q: string) => NextResponse.redirect(`${u.origin}${ws ? `/w/${ws}/settings` : '/'}?${q}#brand-account`);
  if (!st?.ws) return back(undefined, 'tt_account_error=' + encodeURIComponent('That sign-in link expired. Start again from Shop settings.'));
  const code = u.searchParams.get('code') || u.searchParams.get('auth_code');
  if (!code) return back(st.ws, 'tt_account_error=' + encodeURIComponent(u.searchParams.get('error_description') || 'TikTok sign-in was cancelled.'));
  try {
    const tok = await exchangeAccountCode(code);
    const prof = await accountProfile(tok.access_token, tok.open_id);
    await saveAccount(st.ws, { ...tok, ...prof, connected_by: st.uid });
    return back(st.ws, 'tt_account=connected');
  } catch (e: any) {
    return back(st.ws, 'tt_account_error=' + encodeURIComponent('TikTok: ' + (e.message || 'connection failed')));
  }
}
