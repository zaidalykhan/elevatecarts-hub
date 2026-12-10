// New video finder: which eligible TikTok videos should get more GMV Max budget.
// Sources (all from the TikTok Business API the Hub already uses, no extra cost):
//   /gmv_max/video/get/  every video eligible for the shop's Product GMV Max campaigns, ranked by TikTok
//                        by organic GMV, post time and views (TikTok returns the order, not the numbers)
//   /gmv_max/campaign/get/ + /campaign/gmv_max/info/  which products each live campaign covers
//   saved 7-day / 30-day GMV Max reports  what each campaign actually spends on each video
import { ttGet, type Conn, type FullReport, type Creative } from './tiktok';
import { sbAnon, SERVER_SECRET } from './supabase-server';
import { gunzipSync } from 'zlib';
const decode = (s: string) => JSON.parse(gunzipSync(Buffer.from(s, 'base64')).toString());
import { unpackReport } from './reportPack';
import { stockAlerts, type CatalogRow } from './stock';
import { shortProduct } from './productName';

export type Bucket = 'boost' | 'addback' | 'new' | 'replacement';

/** TikTok post IDs carry their creation time in the top 32 bits. */
export const postedAt = (itemId: string) => { try { const s = Number(BigInt(itemId) >> BigInt(32)); return s > 1.4e9 && s < 2.2e9 ? new Date(s * 1000) : null; } catch { return null; } };

const money = (v: number) => '$' + Math.round(v).toLocaleString('en-US');
const ago = (d: Date) => { const h = (Date.now() - d.getTime()) / 3600000; return h < 24 ? `${Math.max(1, Math.round(h))}h ago` : `${Math.round(h / 24)} days ago`; };

async function cached(ws: string, rk: string) {
  const { data } = await sbAnon().rpc('hub_server_cache_get', { p_secret: SERVER_SECRET, ws, rk });
  if (!data) return null;
  try { return decode(data as string); } catch { return null; }
}

type Video = { item_id: string; spus: string[]; creator: string; avatar: string | null; identity_type: string; caption: string; cover: string | null; gmvRank?: number; viewsRank?: number; newRank?: number };

export async function syncVideoFinder(conn: Conn, ws: string, deadline = Date.now() + 40000) {
  const adv = conn.advertiser_id;
  // 1. Store + its Business Center
  const stores = await ttGet(conn, '/gmv_max/store/list/', { advertiser_id: adv });
  const store = (stores?.store_list || []).find((s: any) => String(s.store_id) === String(conn.store_id));
  if (!store?.store_authorized_bc_id) throw new Error('This shop is not available for GMV Max in this ad account');
  const bc = String(store.store_authorized_bc_id);

  // 2. Live Product GMV Max campaigns and the products they cover
  const camps = await ttGet(conn, '/gmv_max/campaign/get/', { advertiser_id: adv, filtering: { gmv_max_promotion_types: ['PRODUCT_GMV_MAX'] }, page_size: 50 });
  const live = (camps?.list || []).filter((c: any) => c.operation_status === 'ENABLE');
  const campInfo: { id: string; name: string; spus: Set<string> | null; auto: boolean; accel: string | null }[] = [];
  for (const c of live.slice(0, 15)) {
    if (Date.now() > deadline) break;
    const info = await ttGet(conn, '/campaign/gmv_max/info/', { advertiser_id: adv, campaign_id: c.campaign_id }).catch(() => null);
    if (!info) continue;
    const groups: string[] = (info.item_group_ids || []).map(String);
    campInfo.push({ id: String(c.campaign_id), name: String(c.campaign_name || info.campaign_name || ''), spus: info.product_specific_type === 'CUSTOMIZED_PRODUCTS' && groups.length ? new Set(groups) : null, auto: info.product_video_specific_type !== 'CUSTOM_SELECTION', accel: info.accelerate_testing_for_new_videos || null });
  }
  if (!campInfo.length) return { rows: [], note: 'No live Product GMV Max campaigns', campaigns: [] };

  // 3. Identities that can supply videos
  const ids = await ttGet(conn, '/gmv_max/identity/get/', { advertiser_id: adv, store_id: conn.store_id, store_authorized_bc_id: bc });
  const identity_list = (ids?.identity_list || []).filter((i: any) => i.product_gmv_max_available !== false).slice(0, 20).map((i: any) => {
    const o: any = { identity_id: i.identity_id, identity_type: i.identity_type };
    if (i.identity_authorized_bc_id) o.identity_authorized_bc_id = i.identity_authorized_bc_id;
    if (i.identity_authorized_shop_id) o.identity_authorized_shop_id = i.identity_authorized_shop_id;
    if (i.identity_type === 'TTS_TT') o.store_id = i.store_id || conn.store_id;
    return o;
  });

  // 4. Eligible videos, in TikTok's own order: organic GMV (4 pages), newest (2), most viewed (2)
  const videos = new Map<string, Video>();
  let eligible = 0;
  const pull = async (sort: string, pages: number, key: 'gmvRank' | 'newRank' | 'viewsRank') => {
    for (let p = 1; p <= pages && Date.now() < deadline; p++) {
      const d = await ttGet(conn, '/gmv_max/video/get/', { advertiser_id: adv, store_id: conn.store_id, store_authorized_bc_id: bc, need_auth_code_video: true, identity_list, sort_field: sort, sort_type: 'DESC', page: p, page_size: 50 }).catch(() => null);
      const list: any[] = d?.item_list || [];
      if (d?.page_info?.total_number) eligible = Math.max(eligible, Number(d.page_info.total_number));
      list.forEach((x, i) => {
        const id = String(x.item_id);
        const v: Video = videos.get(id) || { item_id: id, spus: (x.spu_id_list || []).map(String), creator: x.identity_info?.display_name || '', avatar: x.identity_info?.profile_image || null, identity_type: x.identity_info?.identity_type || '', caption: String(x.text || '').slice(0, 220), cover: x.video_info?.video_cover_url || null };
        if (v[key] == null) v[key] = (p - 1) * 50 + i + 1;
        if (!v.cover && x.video_info?.video_cover_url) v.cover = x.video_info.video_cover_url;
        videos.set(id, v);
      });
      if (list.length < 50) break;
    }
  };
  await pull('GMV', 4, 'gmvRank');
  await pull('POST_TIME', 2, 'newRank');
  await pull('VIDEO_VIEWS', 2, 'viewsRank');
  // Keep every cover we saw, so the GMV Max video grid can show real thumbnails (covers last about a day).
  if (videos.size) await sbAnon().rpc('hub_server_covers_put', { p_secret: SERVER_SECRET, ws, p_rows: Array.from(videos.values()).map((v) => ({
    item_id: v.item_id, cover_url: v.cover, creator: v.creator, creator_avatar: v.avatar, caption: v.caption, posted_at: postedAt(v.item_id)?.toISOString() || null,
    gmv_rank: v.gmvRank ?? null, views_rank: v.viewsRank ?? null,
  })) }).then(() => {}, () => {});

  // 5. What the campaigns actually do with these videos (saved reports)
  const r7raw = await cached(ws, '7d'), r30raw = await cached(ws, '30d');
  const { data: catRows } = await sbAnon().rpc('hub_server_products_get', { p_secret: SERVER_SECRET, ws });
  const catalog: (CatalogRow & { image_url?: string | null })[] = Array.isArray(catRows) ? (catRows as any[]) : [];
  const r7: FullReport | null = r7raw ? unpackReport(r7raw) : null;
  const r30: FullReport | null = r30raw ? unpackReport(r30raw) : null;
  const inAds = new Map<string, Creative>(); // campaign:item -> 7d row
  (r7?.creatives || []).forEach((c) => { if (c.item_id) inAds.set(c.campaign_id + ':' + c.item_id, c); });
  const excluded30 = new Set((r30?.creatives || []).filter((c) => c.status === 'EXCLUDED' && c.item_id).map((c) => c.campaign_id + ':' + c.item_id));
  // Creator track record in your ads (30 days), by display name
  const creatorRev = new Map<string, number>();
  (r30?.creatives || []).forEach((c) => { if (c.creator) creatorRev.set(c.creator.toLowerCase(), (creatorRev.get(c.creator.toLowerCase()) || 0) + c.revenue); });
  // Products: names, images, stock, and which ones have a wearing-out top video
  const prodName = new Map<string, { name: string; image: string | null }>();
  catalog.forEach((p) => { if (p.title) prodName.set(String(p.item_group_id), { name: p.title, image: p.image_url || null }); });
  [...(r30?.products || []), ...(r7?.products || [])].forEach((p) => { if (p.name && p.name !== p.item_group_id) prodName.set(String(p.item_group_id), { name: p.name, image: p.image || prodName.get(String(p.item_group_id))?.image || null }); });
  // Typical ad spend per video for each product (7 days), so "barely any spend" is relative to the shop.
  const topSpend = new Map<string, number>();
  (r7?.creatives || []).forEach((c) => { if (c.spend > (topSpend.get(c.item_group_id) || 0)) topSpend.set(c.item_group_id, c.spend); });
  const stock = stockAlerts(catalog, r7);
  const stockOut = new Map(stock.map((s) => [String(s.gid), s.level]));
  const fatigued = new Map<string, Creative>(); // spu -> worst wearing-out video
  (r7?.creatives || []).forEach((c) => {
    if (!c.item_id || c.is_card || c.status === 'EXCLUDED') return;
    const wearing = (c.fatigue ?? 0) >= 60 || (c.prior && c.prior.roas > 0 && c.roas < c.prior.roas * 0.7 && c.spend >= 30);
    if (wearing && (!fatigued.get(c.item_group_id) || c.spend > fatigued.get(c.item_group_id)!.spend)) fatigued.set(c.item_group_id, c);
  });

  // 6. Score and sort into buckets
  const rows: any[] = [];
  const now = Date.now();
  const campFor = (spu: string) => {
    const options = campInfo.filter((c) => !c.spus || c.spus.has(spu));
    if (!options.length) return null;
    // Prefer the campaign that already spends most on this product
    const spend = (cid: string) => (r7?.creatives || []).filter((c) => c.campaign_id === cid && c.item_group_id === spu).reduce((a, c) => a + c.spend, 0);
    return options.sort((a, b) => spend(b.id) - spend(a.id))[0];
  };
  for (const v of Array.from(videos.values())) {
    const spu = v.spus.find((s) => campFor(s)) || null;
    if (!spu) continue;
    const camp = campFor(spu)!;
    const level = stockOut.get(spu);
    if (level === 'out') continue; // never push a sold-out product
    const ad = inAds.get(camp.id + ':' + v.item_id);
    const spend7 = ad?.spend || 0;
    const posted = postedAt(v.item_id);
    const ageDays = posted ? (now - posted.getTime()) / 86400000 : 999;
    const isExcluded = ad?.status === 'EXCLUDED' || excluded30.has(camp.id + ':' + v.item_id);
    const crev = creatorRev.get(v.creator.toLowerCase()) || 0;
    const reasons: string[] = [];
    let bucket: Bucket | null = null;
    const status = ad?.status || '';
    if (status === 'UNAVAILABLE') continue; // TikTok can't use it
    const lowBar = Math.max(15, 0.1 * (topSpend.get(spu) || 0)); // "barely any ad spend" for this product
    // TikTok's organic GMV order is all-time, so older videos must be top-tier to count.
    const rankOk = (limit: number) => !!v.gmvRank && (ageDays <= 60 ? v.gmvRank <= limit : ageDays <= 120 ? v.gmvRank <= Math.min(limit, 20) : v.gmvRank <= Math.min(limit, 8));

    if (isExcluded && rankOk(100)) {
      bucket = 'addback';
      reasons.push(`Removed from GMV Max, but it's #${v.gmvRank} for organic sales`);
    } else if (ageDays <= 7 && spend7 < 10 && ((v.gmvRank && v.gmvRank <= 150) || (v.viewsRank && v.viewsRank <= 60))) {
      bucket = 'new';
      reasons.push(`Posted ${posted ? ago(posted) : 'this week'}` + (v.gmvRank ? `, already #${v.gmvRank} for organic sales` : `, #${v.viewsRank} for views`));
      if (camp.accel === 'OFF') reasons.push('"Accelerate testing for new videos" is off in this campaign');
    } else if (rankOk(40) && spend7 < lowBar) {
      bucket = 'boost';
      reasons.push(`#${v.gmvRank} of ${(eligible || videos.size).toLocaleString('en-US')} eligible videos for organic sales, but only ${money(spend7)} ad spend in 7 days`);
    }
    // Replacement: a strong, recent candidate for a product whose top video is wearing out (top 3 picked below)
    const worn = fatigued.get(spu);
    const canReplace = !!worn && worn.item_id !== v.item_id && ageDays <= 60 && (v.gmvRank || 999) <= 120 && spend7 < lowBar && bucket !== 'addback';
    if (!bucket && !canReplace) continue;
    if (status === 'AUTHORIZATION_NEEDED') reasons.push('Needs the creator\'s authorization first: ask them for a Spark code');
    if (crev >= 500) reasons.push(`${v.creator} already sells ${money(crev)} in your GMV Max (30 days)`);
    if (level === 'critical' || level === 'low') reasons.push('Heads up: this product is running low on stock');

    const gmvPart = v.gmvRank ? Math.max(0, 1 - (v.gmvRank - 1) / 200) : 0;
    const viewPart = v.viewsRank ? Math.max(0, 1 - (v.viewsRank - 1) / 100) : 0;
    const fresh = Math.max(0, 1 - ageDays / 30);
    const creatorPart = Math.min(1, crev / 3000);
    const score = Math.round(100 * (0.4 * gmvPart + 0.15 * viewPart + 0.25 * fresh + 0.1 * creatorPart + (level ? 0 : 0.1)) + (bucket === 'addback' ? 5 : 0));
    const pn = prodName.get(spu);
    rows.push({
      item_id: v.item_id, campaign_id: camp.id, campaign: camp.name, spu_id: spu, product: pn ? shortProduct(pn.name) : null, product_image: pn?.image || null,
      creator: v.creator, creator_avatar: v.avatar, identity_type: v.identity_type, caption: v.caption, cover_url: v.cover,
      posted_at: posted?.toISOString() || null, gmv_rank: v.gmvRank ?? null, views_rank: v.viewsRank ?? null, new_rank: v.newRank ?? null,
      bucket: bucket || 'replacement', score: Math.min(100, score), reasons, _replace: canReplace ? spu : null, _worn: worn ? { id: worn.item_id, from: worn.prior?.roas || null, to: worn.roas } : null,
      ad_spend_7d: ad ? Math.round(ad.spend * 100) / 100 : 0, ad_revenue_7d: ad ? Math.round(ad.revenue * 100) / 100 : 0, ad_orders_7d: ad?.orders || 0,
      delivery_status: ad?.status || (isExcluded ? 'EXCLUDED' : null), replaces_item_id: null,
    });
  }
  rows.sort((a, b) => b.score - a.score);
  // Best 3 replacements per wearing-out product; the rest keep their own bucket (or drop out).
  const picked = new Map<string, number>();
  for (const r of rows) {
    if (r._replace && (picked.get(r._replace) || 0) < 3) {
      picked.set(r._replace, (picked.get(r._replace) || 0) + 1);
      r.bucket = 'replacement'; r.replaces_item_id = r._worn?.id || null; r.score = Math.min(100, r.score + 8);
      r.reasons.unshift(`Replacement for a wearing-out video on this product (ROAS ${r._worn?.from ? r._worn.from.toFixed(1) + 'x → ' : ''}${(r._worn?.to || 0).toFixed(1)}x)`);
    } else if (r.bucket === 'replacement' && !r.replaces_item_id) r.bucket = null;
  }
  const cap: Record<string, number> = { boost: 15, replacement: 12, new: 10, addback: 10 }, used: Record<string, number> = {};
  const keep = rows.filter((r) => r.bucket).sort((a, b) => b.score - a.score)
    .filter((r) => (used[r.bucket] = (used[r.bucket] || 0) + 1) <= cap[r.bucket]).slice(0, 40)
    .map(({ _replace, _worn, ...r }) => r); // eslint-disable-line @typescript-eslint/no-unused-vars
  await sbAnon().rpc('hub_server_videos_put', { p_secret: SERVER_SECRET, ws, p_rows: keep });

  // 7. Results for videos the team boosted or added (3 and 7 days later)
  const { data: track } = await sbAnon().rpc('hub_server_videos_tracking', { p_secret: SERVER_SECRET, ws });
  for (const t of (track as any[]) || []) {
    const days = (now - new Date(t.action_at).getTime()) / 86400000;
    const key = days >= 7 ? 'd7' : 'd3';
    if (t.outcome?.[key]) continue;
    const c = inAds.get(t.campaign_id + ':' + t.item_id);
    const o = { spend: c?.spend || 0, revenue: c?.revenue || 0, orders: c?.orders || 0, roas: c && c.spend ? c.revenue / c.spend : 0, at: new Date().toISOString() };
    await sbAnon().rpc('hub_server_videos_outcome', { p_secret: SERVER_SECRET, ws, p_item: t.item_id, p_campaign: t.campaign_id, p_outcome: { [key]: o } });
  }

  return {
    rows: keep, eligible: eligible || videos.size,
    campaigns: campInfo.map((c) => ({ id: c.id, name: c.name, auto: c.auto, accel: c.accel })),
  };
}
