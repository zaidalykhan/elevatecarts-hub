import { NextResponse } from 'next/server';
import { sbServer, sbAnon, SERVER_SECRET } from '@/lib/supabase-server';
import { TT_APP_ID, TT_APP_SECRET, readState } from '@/lib/tiktok-oauth';

export const dynamic = 'force-dynamic';
const TT = 'https://business-api.tiktok.com/open_api/v1.3';

export async function GET(req: Request) {
  const u = new URL(req.url);
  const origin = u.origin;
  const back = (q: string) => NextResponse.redirect(`${origin}/admin?${q}#tiktok`);
  const fail = (msg: string) => back('tt_error=' + encodeURIComponent(msg));

  const code = u.searchParams.get('auth_code') || u.searchParams.get('code');
  const state = u.searchParams.get('state') || '';
  if (!code) return fail('TikTok did not return an authorization code. The connection was cancelled.');

  const s = sbServer();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return NextResponse.redirect(`${origin}/login`);
  if (!readState(state, user.id)) return fail('That connection link expired or was started by someone else. Try again.');

  try {
    const tok = await fetch(`${TT}/oauth2/access_token/`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app_id: TT_APP_ID, secret: TT_APP_SECRET, auth_code: code }), cache: 'no-store',
    }).then((r) => r.json());
    if (tok.code !== 0) return fail('TikTok: ' + (tok.message || 'could not exchange the code'));
    const token: string = tok.data.access_token;
    const ids: string[] = (tok.data.advertiser_ids || []).map(String);
    const scope = Array.isArray(tok.data.scope) ? tok.data.scope.join(',') : (tok.data.scope ? String(tok.data.scope) : null);
    if (!ids.length) return fail('TikTok connected, but no ad accounts were shared. Tick the ad accounts on the TikTok screen.');

    // Account names, so the dropdowns read "Glo Melanin" instead of a long number.
    const names: Record<string, string> = {};
    try {
      const q = new URLSearchParams({ app_id: TT_APP_ID, secret: TT_APP_SECRET });
      const a = await fetch(`${TT}/oauth2/advertiser/get/?${q}`, { headers: { 'Access-Token': token }, cache: 'no-store' }).then((r) => r.json());
      (a.data?.list || []).forEach((x: any) => { names[String(x.advertiser_id)] = x.advertiser_name; });
    } catch { /* names are a nicety */ }

    let saved = 0;
    for (const id of ids) {
      // The TikTok Shop linked to this ad account, when GMV Max can see one.
      let store: string | null = null;
      try {
        const q = new URLSearchParams({ advertiser_id: id });
        const st = await fetch(`${TT}/gmv_max/store/list/?${q}`, { headers: { 'Access-Token': token }, cache: 'no-store' }).then((r) => r.json());
        const first = st.data?.store_list?.[0] || st.data?.list?.[0];
        store = first?.store_id ? String(first.store_id) : null;
      } catch { /* set it by hand later */ }
      const { error } = await sbAnon().rpc('hub_server_save_token', {
        p_secret: SERVER_SECRET, p_advertiser_id: id, p_token: token, p_scope: scope, p_name: names[id] || null, p_store_id: store, p_user: user.id,
      });
      if (!error) saved++;
    }
    if (!saved) return fail('TikTok connected, but saving the accounts failed.');
    return back('tt_connected=' + saved);
  } catch (e: any) {
    return fail(e.message || 'TikTok connection failed');
  }
}
