// Kalodata Open API (market-wide TikTok Shop data). POST + JSON, `secret-key` header.
// Pricing: detail lookups 0.1 credit, rank lists 0.1 credit per 100 rows (1 credit ≈ $0.10).
export const KALODATA_KEY = process.env.KALODATA_API_KEY || '';
const BASE = process.env.KALODATA_BASE_URL || 'https://www.kalodata.com/openapi/v1';

export function kalodataReady() { return !!KALODATA_KEY; }

export class KaloError extends Error { constructor(msg: string, public kind: 'auth' | 'quota' | 'param' | 'notfound' | 'other' = 'other') { super(msg); } }

export async function kalo(path: string, body: Record<string, unknown> = {}, method: 'POST' | 'GET' = 'POST') {
  if (!KALODATA_KEY) throw new KaloError('Kalodata API key is not set (KALODATA_API_KEY in Vercel)', 'auth');
  const headers = { 'Content-Type': 'application/json;charset=UTF-8', 'secret-key': KALODATA_KEY, 'source-type': 'ElevateCartsHub' };
  for (let attempt = 0; ; attempt++) {
    let j: any;
    try {
      const url = BASE + path + (method === 'GET' && Object.keys(body).length ? '?' + new URLSearchParams(body as any) : '');
      const r = await fetch(url, { method, headers, body: method === 'POST' ? JSON.stringify(body) : undefined, cache: 'no-store' });
      j = await r.json().catch(() => ({ success: false, code: String(r.status), message: `HTTP ${r.status}` }));
    } catch (e: any) { j = { success: false, code: '2000', message: e.message || 'network error' }; }
    if (j.success) return j.data;
    const msg = String(j.message || ''), code = String(j.code || '');
    if (/not found|未找到/i.test(msg)) throw new KaloError(msg || 'not found', 'notfound');
    if (code === '501' && /^the key/i.test(msg)) throw new KaloError('Kalodata rejected the API key: ' + msg, 'auth');
    if ((code === '2000' || /timeout/i.test(msg)) && attempt < 2) { await new Promise((r) => setTimeout(r, 700 * (attempt + 1))); continue; }
    if (code === '2016') throw new KaloError(/must be|invalid|required|parameter/i.test(msg) ? 'Kalodata parameter error: ' + msg : 'Kalodata credit or plan limit: ' + msg, /must be|invalid|required|parameter/i.test(msg) ? 'param' : 'quota');
    throw new KaloError('Kalodata: ' + (msg || 'request failed') + (code ? ` (${code})` : ''));
  }
}

const base = (region = 'US') => ({ region, language: 'en-US', currency: 'USD', date_range: 'last30Day' });

/** One creator's last-30-day record, looked up by @handle (Kalodata's handle match is fuzzy, so the caller checks it). */
export async function creatorByHandle(handle: string, region = 'US') {
  return kalo('/tiktok/creator/detailByHandle', { ...base(region), creator_handle: handle.replace(/^@/, ''), need_extra: true });
}

export async function creditBalance() {
  return kalo('/credit/balance', {}, 'GET');
}
