import crypto from 'crypto';
import { SERVER_SECRET } from './supabase-server';

export const TT_APP_ID = process.env.TIKTOK_APP_ID || '7636709605757681681';
export const TT_APP_SECRET = process.env.TIKTOK_APP_SECRET || '';

const sign = (s: string) => crypto.createHmac('sha256', SERVER_SECRET).update(s).digest('hex').slice(0, 32);

/** State = user id + time, signed, so a callback can't be forged or replayed later. */
export function makeState(userId: string) {
  const body = `${userId}.${Date.now()}`;
  return Buffer.from(`${body}.${sign(body)}`).toString('base64url');
}
export function readState(state: string, userId: string) {
  try {
    const [uid, ts, sig] = Buffer.from(state, 'base64url').toString().split('.');
    if (uid !== userId || sig !== sign(`${uid}.${ts}`)) return false;
    return Date.now() - Number(ts) < 30 * 60 * 1000;
  } catch { return false; }
}

/** Signed, expiring payload for OAuth state (works without a session cookie on the return trip). */
export function signPayload(obj: Record<string, string>) {
  const body = Buffer.from(JSON.stringify({ ...obj, ts: Date.now() })).toString('base64url');
  return `${body}.${sign(body)}`;
}
export function readPayload(state: string, maxAgeMs = 30 * 60 * 1000): Record<string, string> | null {
  try {
    const [body, sig] = state.split('.');
    if (!body || sig !== sign(body)) return null;
    const o = JSON.parse(Buffer.from(body, 'base64url').toString());
    return Date.now() - Number(o.ts) < maxAgeMs ? o : null;
  } catch { return null; }
}
