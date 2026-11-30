import { sbAnon, SERVER_SECRET } from './supabase-server';
import { TT_APP_ID, TT_APP_SECRET } from './tiktok-oauth';

const TT = 'https://business-api.tiktok.com/open_api/v1.3';
export const ACCOUNT_REDIRECT = 'https://hub.elevatecarts.com/api/tiktok/account-callback';
export const ACCOUNT_SCOPES = 'video.list,video.insights,biz.ads.recommend,biz.brand.insights,comment.list';

export function accountAuthUrl(state: string) {
  const u = new URL('https://www.tiktok.com/v2/auth/authorize/');
  u.searchParams.set('client_key', TT_APP_ID);
  u.searchParams.set('scope', ACCOUNT_SCOPES);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('redirect_uri', ACCOUNT_REDIRECT);
  u.searchParams.set('state', state);
  return u.toString();
}

async function post(path: string, body: Record<string, unknown>) {
  const r = await fetch(TT + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
  const j = await r.json().catch(() => ({ code: -1, message: 'Bad response from TikTok' }));
  if (j.code !== 0) throw new Error(j.message || 'TikTok error');
  return j.data;
}

const tokenRow = (d: any) => ({
  open_id: d.open_id, access_token: d.access_token, refresh_token: d.refresh_token, scope: d.scope,
  expires_at: new Date(Date.now() + (Number(d.expires_in) || 86400) * 1000).toISOString(),
  refresh_expires_at: d.refresh_token_expires_in ? new Date(Date.now() + Number(d.refresh_token_expires_in) * 1000).toISOString() : null,
});

export async function exchangeAccountCode(code: string) {
  return tokenRow(await post('/tt_user/oauth2/token/', {
    client_id: TT_APP_ID, client_secret: TT_APP_SECRET, grant_type: 'authorization_code', auth_code: code, redirect_uri: ACCOUNT_REDIRECT,
  }));
}

/** Public profile of the connected business account. Optional: never blocks a connection. */
export async function accountProfile(token: string, openId: string) {
  try {
    const u = new URL(TT + '/business/get/');
    u.searchParams.set('business_id', openId);
    u.searchParams.set('fields', JSON.stringify(['display_name', 'username', 'profile_image', 'followers_count']));
    const j = await fetch(u, { headers: { 'Access-Token': token }, cache: 'no-store' }).then((r) => r.json());
    const d = j?.data || {};
    return { display_name: d.display_name || null, username: d.username || null, avatar_url: d.profile_image || null, followers: d.followers_count ?? null };
  } catch { return {}; }
}

export async function saveAccount(ws: string, row: Record<string, unknown>) {
  const { error } = await sbAnon().rpc('hub_server_tt_save', { p_secret: SERVER_SECRET, ws, p: row });
  if (error) throw new Error(error.message);
}

/** Access token for a shop's brand account, renewed when it's about to expire (tokens last a day). */
export async function accountToken(ws: string): Promise<{ token: string; openId: string } | null> {
  const { data } = await sbAnon().rpc('hub_server_tt_get', { p_secret: SERVER_SECRET, ws });
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;
  if (row.expires_at && new Date(row.expires_at).getTime() - Date.now() > 10 * 60 * 1000) return { token: row.access_token, openId: row.open_id };
  try {
    const fresh = tokenRow(await post('/tt_user/oauth2/refresh_token/', {
      client_id: TT_APP_ID, client_secret: TT_APP_SECRET, grant_type: 'refresh_token', refresh_token: row.refresh_token, redirect_uri: ACCOUNT_REDIRECT,
    }));
    await saveAccount(ws, { ...fresh, open_id: fresh.open_id || row.open_id });
    return { token: fresh.access_token, openId: fresh.open_id || row.open_id };
  } catch (e: any) {
    await sbAnon().rpc('hub_server_tt_error', { p_secret: SERVER_SECRET, ws, p_error: 'Reconnect needed: ' + (e.message || 'token expired') });
    return null;
  }
}
