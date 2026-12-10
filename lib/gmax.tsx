'use client';
// Shared state for the GMV Max area (/gmax): which shops are in view, the date range, and the cross-shop overview.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useSession, type Workspace } from './session';
import { useLocal } from '@/components/ui';
import { unpackReport } from './reportPack';
import type { RangeKey } from './dates';
import type { BriefItem, Targets } from './brief';
import type { FullReport, Creative } from './tiktok';

export type Totals = { spend: number; revenue: number; orders: number; roas: number; cpo: number };
export type FinderRow = {
  item_id: string; campaign_id: string; bucket: 'boost' | 'addback' | 'new' | 'replacement'; score: number; creator: string | null; creator_avatar: string | null;
  product: string | null; product_image: string | null; cover_url: string | null; reasons: string[]; delivery_status: string | null; ad_spend_7d: number | null; ad_revenue_7d: number | null; ad_orders_7d: number | null; posted_at: string | null; gmv_rank: number | null;
  views_rank: number | null; campaign: string | null; spu_id: string | null; caption: string | null;
};
export type ShopSummary = {
  id: string; name: string; slug: string | null; logo: string | null; fetchedAt: string | null; error?: string;
  roasT: number; cpoT: number; health: 'good' | 'watch' | 'bad' | 'idle';
  start: string | null; end: string | null; tz: string | null;
  totals: Totals | null; prevTotals: Totals | null; today: Totals | null; todayAt: string | null;
  daily: { date: string; spend: number; revenue: number; orders: number }[];
  mtd: (Totals & { today: string }) | null; goal: number | null; adBudget: number | null;
  counts: { pause: number; scale: number; watch: number; excluded: number; videos: number };
  brief: BriefItem[]; finder: FinderRow[];
  products: FullReport['products'];
};

type Ctx = {
  shop: string; setShop: (v: string) => void; range: RangeKey; setRange: (r: RangeKey) => void;
  shops: Workspace[]; inView: Workspace[];
  overview: ShopSummary[] | null; overviewLoading: boolean; reloadOverview: () => void;
};
const C = createContext<Ctx | null>(null);
const ovMemo = new Map<string, { at: number; data: ShopSummary[] }>();

export function GmaxProvider({ children }: { children: React.ReactNode }) {
  const { workspaces } = useSession();
  const [shop, setShop] = useLocal<string>('hub:gmax:shop', 'all');
  const [range, setRange] = useLocal<RangeKey>('hub:gmax:range', '7d');
  const shops = useMemo(() => workspaces.filter((w) => w.advertiser_id), [workspaces]);
  const inView = useMemo(() => (shop === 'all' ? shops : shops.filter((w) => w.id === shop)), [shop, shops]);
  const [overview, setOverview] = useState<ShopSummary[] | null>(ovMemo.get(range)?.data || null);
  const [overviewLoading, setLoading] = useState(false);
  const gen = useRef(0);
  const load = useCallback(async (force = false) => {
    const m = ovMemo.get(range);
    if (!force && m && Date.now() - m.at < 3 * 60 * 1000) { setOverview(m.data); return; }
    const my = ++gen.current;
    setLoading(true);
    try {
      const j = await fetch(`/api/gmax/overview?range=${range}`).then((r) => r.json());
      if (my !== gen.current) return;
      if (j.shops) { ovMemo.set(range, { at: Date.now(), data: j.shops }); setOverview(j.shops); }
    } catch { /* keep what we have */ } finally { if (my === gen.current) setLoading(false); }
  }, [range]);
  useEffect(() => { setOverview(ovMemo.get(range)?.data || null); load(); }, [load, range]);
  // A shop that was removed from view (or never existed) falls back to all shops.
  useEffect(() => { if (shop !== 'all' && shops.length && !shops.some((w) => w.id === shop)) setShop('all'); }, [shop, shops]); // eslint-disable-line react-hooks/exhaustive-deps

  return <C.Provider value={{ shop, setShop, range, setRange, shops, inView, overview, overviewLoading, reloadOverview: () => load(true) }}>{children}</C.Provider>;
}

export function useGmax() {
  const c = useContext(C);
  if (!c) throw new Error('useGmax outside GmaxProvider');
  return c;
}

/** Overview rows for the shops in view. */
export function useInView() {
  const { overview, inView } = useGmax();
  return useMemo(() => (overview ? inView.map((w) => overview.find((o) => o.id === w.id)).filter(Boolean) as ShopSummary[] : null), [overview, inView]);
}

// Full per-shop reports (with every video) for the shops in view. Saved reports load in about a second each.
type Full = { report: FullReport; targets: Targets | null; fetchedAt: string };
const repMemo = new Map<string, { at: number; data: Full }>();
export function useReports(ids: string[], range: RangeKey) {
  const key = ids.join(',') + ':' + range;
  const [data, setData] = useState<Record<string, Full>>({});
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const gen = useRef(0);
  const load = useCallback(async (fresh = false) => {
    const my = ++gen.current;
    setLoading(true);
    const next: Record<string, Full> = {};
    ids.forEach((id) => { const m = repMemo.get(id + ':' + range); if (m) next[id] = m.data; });
    setData({ ...next });
    const errs: Record<string, string> = {};
    await Promise.all(ids.map(async (id) => {
      const m = repMemo.get(id + ':' + range);
      if (!fresh && m && Date.now() - m.at < 3 * 60 * 1000) return;
      try {
        const r = await fetch(`/api/gmv/report?ws=${id}&range=${range}${fresh ? '&fresh=1' : ''}`);
        const j = await r.json().catch(() => ({ error: 'TikTok is slow right now. Try refresh in a minute.' }));
        if (!r.ok || j.error) throw new Error(j.error || 'Could not load');
        j.report = unpackReport(j.report);
        repMemo.set(id + ':' + range, { at: Date.now(), data: j });
        if (my === gen.current) setData((d) => ({ ...d, [id]: j }));
      } catch (e: any) { errs[id] = e.message; }
    }));
    if (my === gen.current) { setErrors(errs); setLoading(false); }
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  return { data, loading, errors, refresh: () => load(true) };
}

/** A video's TikTok post time is in the top 32 bits of its ID. */
export function postedAt(itemId: string | null | undefined): Date | null {
  if (!itemId) return null;
  try { const s = Number(BigInt(itemId) >> BigInt(32)); return s > 1.4e9 && s < 2.2e9 ? new Date(s * 1000) : null; } catch { return null; }
}
export const daysAgo = (d: Date | string | null | undefined) => {
  if (!d) return '';
  const days = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : days < 30 ? `${days}d ago` : days < 365 ? `${Math.round(days / 30)}mo ago` : `${Math.round(days / 365)}y ago`;
};
export const sumTotals = (xs: (Totals | null | undefined)[]): Totals => {
  const spend = xs.reduce((a, t) => a + (t?.spend || 0), 0), revenue = xs.reduce((a, t) => a + (t?.revenue || 0), 0), orders = xs.reduce((a, t) => a + (t?.orders || 0), 0);
  return { spend, revenue, orders, roas: spend ? revenue / spend : 0, cpo: orders ? spend / orders : 0 };
};
export const playerUrl = (id: string, sound = false) => `https://www.tiktok.com/player/v1/${id}?autoplay=1&muted=${sound ? 0 : 1}&controls=${sound ? 1 : 0}&progress_bar=${sound ? 1 : 0}&play_button=0&volume_control=${sound ? 1 : 0}&fullscreen_button=0&timestamp=0&loop=1&description=0&music_info=0&rel=0&closed_caption=0`;
export type { Creative };
