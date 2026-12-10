import { NextResponse } from 'next/server';
import { SERVER_SECRET, workspaceToken } from '@/lib/supabase-server';
import { ttGet } from '@/lib/tiktok';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Temporary: inspect what TikTok returns for GMV Max videos (server password only).
export async function GET(req: Request) {
  if (!SERVER_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET || SERVER_SECRET}`) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const ws = new URL(req.url).searchParams.get('ws') || '';
  const conn = await workspaceToken(ws);
  const out: Record<string, unknown> = {};
  const safe = async (k: string, f: () => Promise<any>) => { try { return await f(); } catch (e: any) { out[k + '_error'] = e.message; return null; } };
  const stores = await safe('stores', () => ttGet(conn, '/gmv_max/store/list/', { advertiser_id: conn.advertiser_id }));
  const st = (stores?.store_list || []).find((s: any) => String(s.store_id) === String(conn.store_id)) || stores?.store_list?.[0];
  out.store = st ? { id: st.store_id, bc: st.store_authorized_bc_id, keys: Object.keys(st), available: st.is_gmv_max_available } : stores;
  const camps = await safe('campaigns', () => ttGet(conn, '/gmv_max/campaign/get/', { advertiser_id: conn.advertiser_id, filtering: { gmv_max_promotion_types: ['PRODUCT_GMV_MAX'] }, page_size: 50 }));
  const list = camps?.list || [];
  out.campaigns = await Promise.all(list.slice(0, 6).map(async (c: any) => {
    const info = await safe('info_' + c.campaign_id, () => ttGet(conn, '/campaign/gmv_max/info/', { advertiser_id: conn.advertiser_id, campaign_id: c.campaign_id }));
    return { id: c.campaign_id, name: c.campaign_name, status: c.operation_status, sel: info?.product_video_specific_type, affiliate: info?.affiliate_posts_enabled, accel: info?.accelerate_testing_for_new_videos, items: (info?.item_list || []).length, identities: (info?.identity_list || []).map((i: any) => i.identity_type), groups: (info?.item_group_ids || []).length, product_specific_type: info?.product_specific_type };
  }));
  const bc = st?.store_authorized_bc_id;
  const ids = bc ? await safe('identities', () => ttGet(conn, '/gmv_max/identity/get/', { advertiser_id: conn.advertiser_id, store_id: conn.store_id, store_authorized_bc_id: bc })) : null;
  const idl = (ids?.identity_list || []).filter((i: any) => i.product_gmv_max_available !== false);
  out.identities = idl.map((i: any) => ({ type: i.identity_type, name: i.display_name, keys: Object.keys(i) })).slice(0, 10);
  const pick = (i: any) => { const o: any = { identity_id: i.identity_id, identity_type: i.identity_type }; if (i.identity_authorized_bc_id) o.identity_authorized_bc_id = i.identity_authorized_bc_id; if (i.identity_authorized_shop_id) o.identity_authorized_shop_id = i.identity_authorized_shop_id; if (i.identity_type === 'TTS_TT') o.store_id = i.store_id || conn.store_id; return o; };
  for (const sort of ['GMV', 'POST_TIME']) {
    const v = bc ? await safe('videos_' + sort, () => ttGet(conn, '/gmv_max/video/get/', { advertiser_id: conn.advertiser_id, store_id: conn.store_id, store_authorized_bc_id: bc, need_auth_code_video: true, identity_list: idl.slice(0, 20).map(pick), sort_field: sort, sort_type: 'DESC', page: 1, page_size: 50 })) : null;
    out['videos_' + sort] = v ? { total: v.page_info?.total_number, sample: (v.item_list || []).slice(0, 8).map((x: any) => ({ item: x.item_id, who: x.identity_info?.display_name, type: x.identity_info?.identity_type, spu: x.spu_id_list, text: String(x.text || '').slice(0, 50), keys: Object.keys(x) })) } : null;
  }
  return NextResponse.json(out);
}
