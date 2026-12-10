import { NextResponse } from 'next/server';
import { sbServer } from '@/lib/supabase-server';
import { readCached } from '@/lib/reportCache';
import { unpackReport } from '@/lib/reportPack';
import { buildBrief, classify, effectiveRoasTarget, effectiveCpoTarget, type BriefItem } from '@/lib/brief';
import { stockAlerts } from '@/lib/stock';
import { monthStart } from '@/lib/dates';
import type { Creative, FullReport } from '@/lib/tiktok';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const RANGES = ['today', 'yesterday', '7d', '14d', '30d', 'mtd'];
const slim = (c?: Creative) => c && ({
  item_id: c.item_id, campaign_id: c.campaign_id, campaign: c.campaign, item_group_id: c.item_group_id, product: c.product, product_image: c.product_image,
  title: c.title, creator: c.creator, creator_avatar: c.creator_avatar, is_card: c.is_card, auth_type: c.auth_type, status: c.status,
  spend: c.spend, revenue: c.revenue, orders: c.orders, roas: c.roas, cpo: c.cpo, ctr: c.ctr, cvr: c.cvr, fatigue: c.fatigue, prior: c.prior,
  impressions: 0, clicks: 0, hook: 0, hold: 0, completion: 0, target_roi: c.target_roi, bid_type: c.bid_type,
});

/** One screen for every shop: headline numbers, health, and the to-do list. Built from saved reports, so it loads fast. */
export async function GET(req: Request) {
  const range = new URL(req.url).searchParams.get('range') || '7d';
  if (!RANGES.includes(range)) return NextResponse.json({ error: 'Unknown range' }, { status: 400 });
  const s = sbServer();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const { data: staff } = await s.rpc('hub_is_staff');
  if (!staff) return NextResponse.json({ error: 'Team only' }, { status: 403 });

  const { data: shops } = await s.from('hub_workspaces').select('id, name, slug, logo_url, advertiser_id').order('name');
  const list = (shops || []).filter((w: any) => w.advertiser_id);

  const out = await Promise.all(list.map(async (w: any) => {
    try {
      const [cur, today, spark, mtd, cat, cands] = await Promise.all([
        readCached(s, w.id, range), range === 'today' ? Promise.resolve(null) : readCached(s, w.id, 'today'), readCached(s, w.id, '14d'), readCached(s, w.id, 'mtd'),
        s.from('hub_products').select('item_group_id, title, quantity, status, gmv_max_status').eq('workspace_id', w.id),
        s.from('hub_video_candidates').select('item_id, campaign_id, bucket, score, creator, creator_avatar, product, product_image, cover_url, reasons, delivery_status, ad_spend_7d, ad_revenue_7d, ad_orders_7d, posted_at, gmv_rank, views_rank, campaign, spu_id, caption')
          .eq('workspace_id', w.id).is('action', null).is('dismissed_at', null).order('score', { ascending: false }).limit(40),
      ]);
      const r: FullReport | null = cur ? unpackReport(cur.report) : null;
      const rt: FullReport | null = range === 'today' ? r : today ? unpackReport(today.report) : null;
      const r14: FullReport | null = spark ? unpackReport(spark.report) : null;
      const rm: FullReport | null = mtd ? unpackReport(mtd.report) : null;
      const tday = r?.today || rt?.today || null;
      const { data: t } = tday ? await s.from('hub_targets').select('*').eq('workspace_id', w.id).eq('month', monthStart(tday)).maybeSingle() : { data: null };
      const roasT = r ? effectiveRoasTarget(t, r) : Number(t?.roas_target || 2);
      const cpoT = r ? effectiveCpoTarget(t, r) : Number(t?.cpo_target || 25);
      let brief: BriefItem[] = [];
      const counts = { pause: 0, scale: 0, watch: 0, excluded: 0, videos: r?.creatives.length || 0 };
      if (r) {
        brief = buildBrief(r, t, rm && tday ? { revenue: rm.totals.revenue, spend: rm.totals.spend, today: tday } : null, stockAlerts(cat.data as any, r));
        r.creatives.forEach((c) => {
          if (c.status === 'EXCLUDED') counts.excluded++;
          const k = classify(c, roasT, cpoT); if (k) counts[k]++;
        });
      }
      const high = brief.filter((b) => b.severity === 'high').length;
      const roasNow = r?.totals.roas || 0;
      const health = !r || !r.totals.spend ? 'idle' : high > 0 || roasNow < roasT * 0.85 ? 'bad' : roasNow < roasT || brief.some((b) => b.severity === 'medium') ? 'watch' : 'good';
      return {
        id: w.id, name: w.name, slug: w.slug, logo: w.logo_url, fetchedAt: cur?.fetchedAt || null, roasT, cpoT, health,
        start: r?.start || null, end: r?.end || null, tz: r?.tz || null,
        totals: r?.totals || null, prevTotals: r?.prevTotals || null,
        today: rt?.totals || null, todayAt: (range === 'today' ? cur : today)?.fetchedAt || null,
        daily: r14?.daily || [],
        mtd: rm ? { ...rm.totals, today: tday } : null, goal: t?.gmv_goal ? Number(t.gmv_goal) : null, adBudget: t?.ad_budget ? Number(t.ad_budget) : null,
        counts, brief: brief.map((b) => ({ ...b, creative: slim(b.creative) })), finder: cands.data || [],
        products: (r?.products || []).slice(0, 6),
      };
    } catch (e: any) {
      return { id: w.id, name: w.name, slug: w.slug, logo: w.logo_url, error: e.message || 'Could not read saved data', health: 'idle', brief: [], finder: [], daily: [], counts: { pause: 0, scale: 0, watch: 0, excluded: 0, videos: 0 }, products: [] };
    }
  }));
  return NextResponse.json({ range, shops: out });
}
