import { syncVideoFinder } from './videoFinder';
import { gzipSync, gunzipSync } from 'zlib';
import { sbAnon, SERVER_SECRET } from './supabase-server';
import { accountToday, fullReport, type Conn } from './tiktok';
import { resolveRange, type RangeKey } from './dates';
import { syncCreators } from './creatorSync';
import { packReport } from './reportPack';
import { importChangelog } from './changelog';
import { syncCatalog } from './catalog';
import type { SupabaseClient } from '@supabase/supabase-js';

export const SYNC_RANGES: RangeKey[] = ['today', 'yesterday', '7d', '14d', '30d', 'mtd'] as RangeKey[];
/** How often the background sync refreshes each range. */
export const REFRESH_MIN: Record<string, number> = { today: 5, '7d': 10, '14d': 30, '30d': 30, mtd: 30, yesterday: 180, changelog: 30, catalog: 120, videos: 360 };
/** Saved data older than this is not shown; the page loads live instead. */
export const SERVE_MAX_MIN = 6 * 60;

export const encode = (o: unknown) => gzipSync(Buffer.from(JSON.stringify(o))).toString('base64');
export const decode = (s: string) => JSON.parse(gunzipSync(Buffer.from(s, 'base64')).toString());

/** Saved report for a shop and range, read as the signed-in user (RLS decides access). */
export async function readCached(s: SupabaseClient, ws: string, range: string) {
  const { data } = await s.from('hub_report_cache').select('payload, fetched_at').eq('workspace_id', ws).eq('range_key', range).maybeSingle();
  if (!data?.payload || !data.fetched_at) return null;
  const ageMin = (Date.now() - new Date(data.fetched_at).getTime()) / 60000;
  if (ageMin > SERVE_MAX_MIN) return null;
  try { return { report: decode(data.payload), fetchedAt: data.fetched_at as string, ageMin }; } catch { return null; }
}

/** Pull one shop/range from TikTok and save it. */
export async function syncOne(conn: Conn, ws: string, range: RangeKey | 'changelog' | 'catalog' | 'videos', deadline: number, first = false) {
  if (range === 'videos') {
    // New video finder: eligible videos worth more GMV Max budget (about 6 TikTok calls per shop).
    const res = await syncVideoFinder(conn, ws, deadline);
    await sbAnon().rpc('hub_server_sync_put', { p_secret: SERVER_SECRET, ws, rk: 'videos', p_payload: encode({ eligible: (res as any).eligible || 0, found: res.rows.length, campaigns: res.campaigns, note: (res as any).note || null, at: new Date().toISOString() }), p_start: null, p_end: null, p_error: null });
    return null;
  }
  if (range === 'catalog') {
    const products = await syncCatalog(conn, ws);
    await sbAnon().rpc('hub_server_sync_put', { p_secret: SERVER_SECRET, ws, rk: 'catalog', p_payload: encode({ products, at: new Date().toISOString() }), p_start: null, p_end: null, p_error: null });
    return null;
  }
  const { tz, today } = await accountToday(conn);
  if (range === 'changelog') {
    // Changes made in TikTok Ads Manager flow into the Decision log. First run looks back 29 days (TikTok's limit is 30).
    const imported = await importChangelog(conn, ws, tz, today, first ? 29 : 7);
    await sbAnon().rpc('hub_server_sync_put', { p_secret: SERVER_SECRET, ws, rk: 'changelog', p_payload: encode({ imported, at: new Date().toISOString() }), p_start: null, p_end: null, p_error: null });
    return null;
  }
  const { start, end } = resolveRange(range, today);
  const report = await fullReport(conn, start, end, tz, today, { deadline });
  await saveCached(ws, range, report);
  // The 30-day report also keeps the Creators page filled (new sellers added, 30-day ad numbers refreshed).
  if (range === '30d') await syncCreators(ws, report).catch((e) => console.error('[creators sync]', ws, e?.message));
  return report;
}

export async function saveCached(ws: string, range: string, report: any, error: string | null = null) {
  const packed = report ? packReport(report) : null;
  await sbAnon().rpc('hub_server_sync_put', {
    p_secret: SERVER_SECRET, ws, rk: range, p_payload: packed ? encode(packed) : null,
    p_start: report?.start || null, p_end: report?.end || null, p_error: error,
  });
}
