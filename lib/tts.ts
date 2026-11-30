// TikTok Shop Partner API (orders, finance). Separate app from the Marketing API:
// Partner Center app "ElevateCarts GMV Intelligence" (Custom, TikTok Shop Seller, US).
import crypto from 'crypto';
import { sbAnon, SERVER_SECRET } from './supabase-server';

export const TTS_APP_KEY = process.env.TTS_APP_KEY || '6jsl1atus5ld9';
export const TTS_APP_SECRET = process.env.TTS_APP_SECRET || '';
export const TTS_SERVICE_ID = process.env.TTS_SERVICE_ID || '7636288623795373845';
export const TTS_CALLBACK = 'https://hub.elevatecarts.com/api/tts/callback';

const API = 'https://open-api.tiktokglobalshop.com';
const AUTH = 'https://auth.tiktok-shops.com';

export function ttsReady() { return !!TTS_APP_SECRET; }

/** The link a shop owner opens to authorize the Hub. US Seller Center directly: the generic
 *  services.tiktokshop.com link lands US sellers on the Global Selling site because the app also
 *  targets cross-border sellers. `state` brings them back to the right shop (we also match by shop ID). */
export function ttsAuthorizeUrl(state: string) {
  const u = new URL(`https://seller-us.tiktok.com/services/market/custom-authorize/${TTS_SERVICE_ID}`);
  u.searchParams.set('state', state);
  return u.toString();
}

/** TikTok Shop request signature: HMAC-SHA256(secret, secret + path + sorted(k+v) + body + secret). */
export function ttsSign(path: string, query: Record<string, string>, body?: string) {
  const keys = Object.keys(query).filter((k) => k !== 'sign' && k !== 'access_token').sort();
  let s = path + keys.map((k) => k + query[k]).join('');
  if (body) s += body;
  s = TTS_APP_SECRET + s + TTS_APP_SECRET;
  return crypto.createHmac('sha256', TTS_APP_SECRET).update(s).digest('hex');
}

export type TtsShop = { workspace_id: string; access_token: string; refresh_token: string; access_expires_at: string | null; cipher: string | null; tz: string | null; shop_id: string | null };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Signed call. Retries rate limits and transient errors a couple of times. */
export async function tts(token: string, method: 'GET' | 'POST', path: string, params: Record<string, unknown> = {}, body?: unknown, cipher?: string | null) {
  if (!TTS_APP_SECRET) throw new Error('TikTok Shop app secret is not set (TTS_APP_SECRET)');
  for (let attempt = 0; ; attempt++) {
    const q: Record<string, string> = { app_key: TTS_APP_KEY, timestamp: String(Math.floor(Date.now() / 1000)) };
    if (cipher) q.shop_cipher = cipher;
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q[k] = String(v);
    const b = body === undefined ? undefined : JSON.stringify(body);
    q.sign = ttsSign(path, q, b);
    const url = API + path + '?' + new URLSearchParams(q).toString();
    let j: any;
    try {
      const r = await fetch(url, { method, headers: { 'content-type': 'application/json', 'x-tts-access-token': token }, body: b, cache: 'no-store' });
      j = await r.json().catch(() => ({ code: r.status, message: `HTTP ${r.status}` }));
    } catch (e: any) { j = { code: -1, message: e.message || 'network error' }; }
    if (j.code === 0) return j.data;
    const retry = attempt < 3 && (j.code === 36009004 || /too many|rate|limit|timeout|internal|network|system busy/i.test(String(j.message)));
    if (!retry) { const err: any = new Error(`TikTok Shop ${path}: ${j.message || 'error'} (${j.code})`); err.code = j.code; throw err; }
    await sleep(800 * (attempt + 1));
  }
}

const tokenRow = (d: any) => ({
  access_token: d.access_token, refresh_token: d.refresh_token, open_id: d.open_id, seller_name: d.seller_name,
  access_expires_at: d.access_token_expire_in ? new Date(Number(d.access_token_expire_in) * 1000).toISOString() : null,
  refresh_expires_at: d.refresh_token_expire_in ? new Date(Number(d.refresh_token_expire_in) * 1000).toISOString() : null,
  scopes: Array.isArray(d.granted_scopes) ? d.granted_scopes.join(',') : null,
});

async function authCall(path: string, params: Record<string, string>) {
  const u = new URL(AUTH + path);
  for (const [k, v] of Object.entries({ app_key: TTS_APP_KEY, app_secret: TTS_APP_SECRET, ...params })) u.searchParams.set(k, v);
  const j = await fetch(u, { cache: 'no-store' }).then((r) => r.json()).catch(() => ({ code: -1, message: 'Bad response from TikTok Shop' }));
  if (j.code !== 0) throw new Error(j.message || 'TikTok Shop sign-in failed');
  return j.data;
}

export async function ttsExchange(code: string) {
  return tokenRow(await authCall('/api/v2/token/get', { auth_code: code, grant_type: 'authorized_code' }));
}

/** Shops this authorization covers (id, name, region, cipher). */
export async function ttsShops(token: string): Promise<{ id: string; name: string; region: string; cipher: string; code: string }[]> {
  const d = await tts(token, 'GET', '/authorization/202309/shops');
  return d?.shops || [];
}

export async function ttsSave(ws: string, row: Record<string, unknown>) {
  const { error } = await sbAnon().rpc('hub_server_tts_save', { p_secret: SERVER_SECRET, ws, p: row });
  if (error) throw new Error(error.message);
}

/** Connection for a shop, with the access token renewed when it's within a day of expiring. */
export async function ttsConn(ws: string): Promise<TtsShop | null> {
  const { data } = await sbAnon().rpc('hub_server_tts_get', { p_secret: SERVER_SECRET, ws });
  const row = (Array.isArray(data) ? data[0] : data) as TtsShop | undefined;
  if (!row?.access_token) return null;
  const left = row.access_expires_at ? new Date(row.access_expires_at).getTime() - Date.now() : Infinity;
  if (left > 24 * 3600 * 1000) return row;
  try {
    const fresh = tokenRow(await authCall('/api/v2/token/refresh', { refresh_token: row.refresh_token, grant_type: 'refresh_token' }));
    await ttsSave(ws, fresh);
    return { ...row, ...fresh };
  } catch (e: any) {
    await sbAnon().rpc('hub_server_tts_state', { p_secret: SERVER_SECRET, ws, p: { last_error: 'Reconnect needed: ' + (e.message || 'token expired') } });
    return left > 0 ? row : null;
  }
}
