// Euka OpenAPI (per brand: Euka app → Settings → Integrations → OpenAPI keys). Bearer euka_openapi_…
const BASE = 'https://api.euka.ai/api/v1';

export async function euka(key: string, path: string, params: Record<string, string> = {}) {
  const u = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { Authorization: `Bearer ${key}` }, cache: 'no-store' });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`Euka: ${j?.error?.message || j?.message || j?.error || 'HTTP ' + r.status}`);
  return j;
}

/** Brands this key can read (used when connecting). */
export async function eukaBrands(key: string): Promise<{ id: string; name: string }[]> {
  const j = await euka(key, '/brands');
  const list = (Array.isArray(j) ? j : j?.data || j?.brands || []) as any[];
  return list.map((b) => ({ id: String(b.brand_id || b.brandId || b.id), name: String(b.name || b.brand_name || b.brandName || 'Brand') }));
}

const pick = (o: any, ks: string[]) => { for (const k of ks) if (o?.[k] !== undefined && o[k] !== null && o[k] !== '') return o[k]; return undefined; };

/** Sample requests from the last N days, normalised. Field names vary, so we read the common ones. */
export async function eukaSampleRequests(key: string, brandId: string, days = 14) {
  const end = new Date(), start = new Date(Date.now() - days * 86400000);
  const ymd = (d: Date) => d.toISOString().slice(0, 10);
  const j = await euka(key, '/data-export', { type: 'sample_requests', brand_id: brandId, start_date: ymd(start), end_date: ymd(end), export_type: 'json' });
  const rows = (Array.isArray(j) ? j : j?.data || j?.rows || j?.sample_requests || j?.items || []) as any[];
  return rows.map((r) => {
    const handle = String(pick(r, ['creator_handle', 'creator_username', 'username', 'handle', 'tiktok_handle', 'creatorHandle', 'creator_name']) || '').replace(/^@/, '');
    const status = String(pick(r, ['status', 'request_status', 'sample_status', 'state']) || '');
    return {
      handle, status,
      id: String(pick(r, ['id', 'request_id', 'sample_request_id', 'apply_id']) || `${handle}-${pick(r, ['created_at', 'requested_at', 'request_time']) || ''}`),
      product: pick(r, ['product_name', 'product_title', 'product']), requested_at: pick(r, ['created_at', 'requested_at', 'request_time', 'apply_time']),
      raw: r,
    };
  }).filter((r) => r.handle);
}

export const isPending = (status: string) => !status || /pend|wait|review|request|new|apply|open/i.test(status) && !/approv|reject|declin|ship|cancel|complet|deliver/i.test(status);
