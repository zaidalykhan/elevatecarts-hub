import { ttGet, type Conn } from './tiktok';
import { sbAnon, SERVER_SECRET } from './supabase-server';

/** Pull the shop's product catalog (prices, stock, GMV Max status) and save it. Needs the TikTok Shop permission. */
export async function syncCatalog(conn: Conn, ws: string) {
  const stores = await ttGet(conn, '/gmv_max/store/list/', { advertiser_id: conn.advertiser_id });
  const store = (stores?.store_list || []).find((s: any) => String(s.store_id) === String(conn.store_id)) || (stores?.store_list || [])[0];
  const bc = store?.store_authorized_bc_id;
  if (!bc) throw new Error('No Business Center found for this TikTok Shop');
  const rows: any[] = [];
  for (let page = 1; page <= 30; page++) {
    const d = await ttGet(conn, '/store/product/get/', {
      bc_id: bc, store_id: conn.store_id, advertiser_id: conn.advertiser_id, page, page_size: 100,
      filtering: { ad_creation_eligible: 'GMV_MAX', product_status: 'ALL' },
    });
    rows.push(...(d?.store_products || []));
    if (page >= (d?.page_info?.total_page || 1)) break;
  }
  if (!rows.length) return 0;
  const { data, error } = await sbAnon().rpc('hub_server_put_products', { p_secret: SERVER_SECRET, ws, p_rows: rows });
  if (error) throw new Error(error.message);
  return data as number;
}
