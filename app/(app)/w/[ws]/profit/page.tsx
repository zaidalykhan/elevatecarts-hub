'use client';
import { stockAlerts, stockLabel, type CatalogRow } from '@/lib/stock';
import { shortProduct } from '@/lib/productName';
import { useEffect, useMemo, useState } from 'react';
import { Coins, Package, PackageX, Wallet, AlertTriangle, Search, Info } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { useGmv } from '@/lib/useGmv';
import { PageHead, ProfitTabs } from '@/components/Shell';
import { Card, Empty, Stat, Badge, Skeleton, RoasPill } from '@/components/ui';
import { RangePicker } from '@/components/RangePicker';
import { money, roas, cls } from '@/lib/format';
import type { RangeKey } from '@/lib/dates';

type Row = {
  gid: string; title: string; image: string | null; price: number | null; minP: number | null; maxP: number | null;
  stock: number | null; inGmv: string; cost: number | null; ratio: number | null; source: string | null;
  revenue: number; spend: number; orders: number; roas: number;
  breakEven: number | null; profit: number | null; margin: number | null;
};

/**
 * Profit after product cost, TikTok fees, creator commissions, shipping and ad spend.
 * With a cost ratio (cost as a share of selling price, weighted across pack sizes) product cost = revenue × ratio.
 * Without one, units are estimated from revenue ÷ average price.
 */
function calc(price: number | null, cost: number | null, ratio: number | null, fee: number, ship: number, revenue: number, spend: number, orders: number) {
  const aov = orders ? revenue / orders : price || 0;
  const shipShare = aov ? ship / aov : 0;
  if (ratio != null) {
    const keep = 1 - fee - ratio - shipShare;
    const profit = revenue * (1 - fee - ratio) - orders * ship - spend;
    return { breakEven: keep > 0 ? 1 / keep : Infinity, profit, margin: revenue ? profit / revenue : null };
  }
  if (!price || cost == null) return { breakEven: null, profit: null, margin: null };
  const netUnit = price * (1 - fee) - cost - ship;
  const profit = revenue * (1 - fee) - (revenue / price) * cost - orders * ship - spend;
  return { breakEven: netUnit > 0 ? price / netUnit : Infinity, profit, margin: revenue ? profit / revenue : null };
}

export default function ProfitPage({ params }: { params: { ws: string } }) {
  const ws = params.ws;
  const { workspaces, canEdit, toast, reload } = useSession();
  const shop = workspaces.find((w) => w.id === ws);
  const edit = canEdit(ws);
  const [range, setRange] = useState<RangeKey>('30d');
  const { data } = useGmv(ws, range, { enabled: !!shop?.advertiser_id });
  const [cat, setCat] = useState<any[] | null>(null);
  const [costs, setCosts] = useState<Record<string, { unit_cost: number | null; cost_ratio: number | null; source: string | null }>>({});
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [feeDraft, setFeeDraft] = useState<string>('');
  const [shipDraft, setShipDraft] = useState<string>('');
  const [commDraft, setCommDraft] = useState<string>('');
  const [q, setQ] = useState('');
  const [onlySelling, setOnlySelling] = useState(true);
  const tiktokFee = (shop?.other_cost_pct ?? 8) / 100;
  // Creator commission is the biggest cost after product cost; leaving it out made every product look profitable.
  const commission = (shop?.commission_pct ?? 15) / 100;
  const fee = tiktokFee + commission;
  const ship = Number(shop?.shipping_per_order ?? 0);

  useEffect(() => {
    Promise.all([
      sb().from('hub_products').select('*').eq('workspace_id', ws),
      sb().from('hub_product_costs').select('item_group_id, unit_cost, cost_ratio, source').eq('workspace_id', ws),
    ]).then(([p, c]) => {
      setCat(p.data || []);
      setCosts(Object.fromEntries((c.data || []).map((x) => [x.item_group_id, x])));
    });
  }, [ws]);
  useEffect(() => { setFeeDraft(String(shop?.other_cost_pct ?? 8)); setShipDraft(String(shop?.shipping_per_order ?? 0)); setCommDraft(String(shop?.commission_pct ?? 15)); }, [shop?.other_cost_pct, shop?.shipping_per_order, shop?.commission_pct]);

  const rows: Row[] = useMemo(() => {
    const perf = Object.fromEntries((data?.report?.products || []).map((p) => [p.item_group_id, p]));
    const ids = new Set<string>([...(cat || []).map((c) => c.item_group_id), ...Object.keys(perf)]);
    return Array.from(ids).map((gid) => {
      const c = (cat || []).find((x) => x.item_group_id === gid);
      const p = perf[gid];
      const minP = c?.min_price != null ? Number(c.min_price) : null, maxP = c?.max_price != null ? Number(c.max_price) : null;
      const price = minP != null && maxP != null ? (minP + maxP) / 2 : minP ?? maxP;
      const revenue = p?.revenue || 0, spend = p?.spend || 0;
      const cc = costs[gid];
      const cost = cc?.unit_cost ?? null, ratio = cc?.cost_ratio ?? null;
      return {
        gid, title: c?.title || (p?.name && p.name !== gid ? p.name : 'Product ' + gid), image: c?.image_url || p?.image || null,
        price, minP, maxP, stock: c?.quantity ?? null,
        // Spending in GMV Max right now counts as in; otherwise trust TikTok's flags, and only call it a gap when TikTok says it's free to add.
        inGmv: (p && p.spend > 0) || c?.gmv_max_status === 'OCCUPIED' || !c ? 'in' : c.status === 'AVAILABLE' && c.gmv_max_status === 'UNOCCUPIED' ? 'out' : 'unavailable',
        cost, ratio, source: cc?.source || null, revenue, spend, orders: p?.orders || 0, roas: spend ? revenue / spend : 0,
        ...calc(price, cost, ratio, fee, ship, revenue, spend, p?.orders || 0),
      };
    });
  }, [cat, data, costs, fee, ship]);

  // Stock warnings use the same rules as the Overview brief (sold out while advertised, or under ~2 weeks left).
  const stockMap = useMemo(() => Object.fromEntries(stockAlerts(cat as CatalogRow[] | null, data?.report).map((a) => [a.gid, a])), [cat, data]);
  const stockCount = Object.keys(stockMap).length;
  const [stockOnly, setStockOnly] = useState(false);
  useEffect(() => { if (new URLSearchParams(window.location.search).get('stock') === '1') setStockOnly(true); }, []);

  const list = useMemo(() => {
    const ql = q.toLowerCase();
    return rows
      .filter((r) => (stockOnly ? !!stockMap[r.gid] : !onlySelling || r.spend > 0 || r.revenue > 0))
      .filter((r) => !ql || r.title.toLowerCase().includes(ql))
      .sort((a, b) => {
        if (stockOnly) { const rank = { out: 0, critical: 1, low: 2 } as const; const d = rank[stockMap[a.gid].level] - rank[stockMap[b.gid].level]; if (d) return d; }
        return b.spend - a.spend || b.revenue - a.revenue || (stockOnly ? (a.stock ?? 0) - (b.stock ?? 0) : 0);
      });
  }, [rows, q, onlySelling, stockOnly, stockMap]);

  const totals = useMemo(() => {
    const costed = rows.filter((r) => r.profit != null);
    return {
      revenue: rows.reduce((a, r) => a + r.revenue, 0), spend: rows.reduce((a, r) => a + r.spend, 0),
      profit: costed.reduce((a, r) => a + (r.profit || 0), 0), costedRevenue: costed.reduce((a, r) => a + r.revenue, 0),
      missing: rows.filter((r) => (r.spend > 0 || r.revenue > 0) && r.cost == null).length,
      losing: costed.filter((r) => (r.profit || 0) < 0 && r.spend > 0).length,
      notInGmv: rows.filter((r) => r.inGmv === 'out' && (r.stock ?? 0) > 0).length,
    };
  }, [rows]);

  async function saveCost(gid: string) {
    const v = draft[gid];
    if (v === undefined || v === String(costs[gid]?.unit_cost ?? '')) { setDraft((d) => { const x = { ...d }; delete x[gid]; return x; }); return; }
    const n = v.trim() === '' ? null : Number(v);
    if (n !== null && (!isFinite(n) || n < 0)) { toast('Enter a cost like 4.50', true); return; }
    // A typed cost replaces any imported pack-size ratio for this product.
    const { error } = await sb().from('hub_product_costs').upsert({ workspace_id: ws, item_group_id: gid, unit_cost: n, cost_ratio: null, source: 'manual', updated_at: new Date().toISOString() });
    if (error) { toast(error.message, true); return; }
    setCosts((c) => ({ ...c, [gid]: { unit_cost: n, cost_ratio: null, source: 'manual' } }));
    setDraft((d) => { const x = { ...d }; delete x[gid]; return x; });
  }
  async function saveFee() {
    const n = Number(feeDraft), sh = Number(shipDraft), cm = Number(commDraft);
    if (!isFinite(n) || n < 0 || n > 60) { toast('Use a percentage between 0 and 60', true); return; }
    if (!isFinite(cm) || cm < 0 || cm > 60) { toast('Commission must be between 0 and 60%', true); return; }
    if (!isFinite(sh) || sh < 0) { toast('Shipping must be a number like 3.75', true); return; }
    const { error } = await sb().from('hub_workspaces').update({ other_cost_pct: n, shipping_per_order: sh, commission_pct: cm }).eq('id', ws);
    if (error) toast(error.message, true); else { toast('Saved'); reload(); }
  }

  const loading = cat === null || !data;
  return (
    <div className="page">
      <ProfitTabs ws={ws} />
      <PageHead title="Products & profit" sub="What each product actually makes after product cost, TikTok fees and ad spend.">
        <RangePicker value={range} onChange={setRange} />
      </PageHead>

      <div className="grid g4">
        <Stat night icon={Coins} label="Estimated profit" value={totals.costedRevenue ? money(totals.profit) : '—'}
          foot={totals.costedRevenue ? `on ${money(totals.costedRevenue)} of revenue · before refunds, retainers and fixed costs` : 'Add unit costs below to see profit'} />
        <Stat icon={Wallet} label="GMV Max revenue" value={money(totals.revenue)} foot={`${money(totals.spend)} ad spend · ${roas(totals.spend ? totals.revenue / totals.spend : 0)}`} />
        <Stat icon={AlertTriangle} label="Losing money" value={String(totals.losing)} tone={totals.losing ? 'no' : undefined} foot="products below break-even ROAS" />
        <Stat icon={Package} label="Not in GMV Max" value={String(totals.notInGmv)} foot="in stock, eligible, not in any campaign" />
      </div>

      <Card className="mt16" icon={Package} title="Products" sub={totals.missing ? `${totals.missing} selling products have no unit cost yet` : 'Break-even ROAS = the lowest ROAS where a sale still pays for itself'}
        action={<div className="row wrap" style={{ gap: 8 }}>
          <div className="input-icon"><Search className="icon" /><input className="input" style={{ width: 220 }} placeholder="Search products" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {stockCount > 0 && <button className={cls('btn btn-sm', stockOnly ? 'btn-danger' : '')} onClick={() => setStockOnly(!stockOnly)}><PackageX className="icon" />Stock warnings · {stockCount}</button>}
          {!stockOnly && <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={onlySelling} onChange={(e) => setOnlySelling(e.target.checked)} />Selling only</label>}
        </div>}>
        {loading ? <div className="card-pad stack"><Skeleton h={44} /><Skeleton h={44} /><Skeleton h={44} /></div> : list.length === 0 ? (
          <Empty icon={Package} title="No products yet">The product list syncs from TikTok every few hours. It appears here after the first sync.</Empty>
        ) : (
          <div className="table-wrap"><table className="t">
            <thead><tr>
              <th>Product</th><th className="num hide-lg">Price</th><th className="num">Stock</th><th className="num">Unit cost</th>
              <th className="num">Revenue</th><th className="num">Spend</th><th className="num">ROAS</th><th className="num hide-md">Break-even</th><th className="num">Est. profit</th>
            </tr></thead>
            <tbody>{list.map((r) => (
              <tr key={r.gid}>
                <td><div className="row" style={{ gap: 10, minWidth: 0 }}>
                  {r.image ? <img src={r.image} alt="" width={36} height={36} style={{ borderRadius: 8, objectFit: 'cover', flex: 'none' }} /> : <span className="thumb-ph" />}
                  <div style={{ minWidth: 0 }}>
                    <div className="cell-main trunc" style={{ maxWidth: 260 }} title={r.title}>{shortProduct(r.title)}</div>
                    <div className="cell-sub">{r.inGmv === 'in' ? <Badge tone="ok" plain>In GMV Max</Badge> : r.inGmv === 'out' ? <Badge tone="warn" plain>Not in GMV Max</Badge> : <Badge plain>Not available for ads</Badge>}</div>
                  </div>
                </div></td>
                <td className="num hide-lg">{r.minP == null ? '—' : r.minP === r.maxP ? money(r.minP, { cents: true }) : `${money(r.minP, { cents: true })}–${money(r.maxP || 0, { cents: true })}`}</td>
                <td className="num">{r.stock ?? '—'}{(() => { const l = stockLabel(stockMap[r.gid]); return l ? <div className="mt4"><Badge tone={l.tone} plain>{l.text}</Badge></div> : null; })()}</td>
                <td className="num">{edit ? (
                  <input className="input input-sm num" style={{ width: 84 }} inputMode="decimal" placeholder="$0.00"
                    value={draft[r.gid] ?? (r.cost ?? '')} onChange={(e) => setDraft((d) => ({ ...d, [r.gid]: e.target.value }))}
                    onBlur={() => saveCost(r.gid)} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
                ) : r.cost != null ? money(r.cost, { cents: true }) : '—'}
                  {r.source === 'euka' && <div className="cell-sub" title="Imported from Euka. Average across pack sizes, weighted by units sold.">from Euka · avg</div>}</td>
                <td className="num">{money(r.revenue)}</td>
                <td className="num">{money(r.spend)}</td>
                <td className="num">{r.spend ? <RoasPill v={r.roas} target={r.breakEven && isFinite(r.breakEven) ? r.breakEven : 2} /> : '—'}</td>
                <td className="num hide-md">{r.breakEven == null ? <span className="dim">—</span> : isFinite(r.breakEven) ? roas(r.breakEven) : <span className="down">Never</span>}</td>
                <td className={cls('num', r.profit != null && (r.profit < 0 ? 'down' : 'up'))} style={{ fontWeight: 600 }}>{r.profit == null ? <span className="dim">—</span> : money(r.profit)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>

      <Card className="mt16" icon={Info} title="How profit is worked out" pad>
        <p className="small muted" style={{ marginTop: 0 }}>
          Profit = GMV Max revenue minus TikTok fees, creator commissions, product cost, shipping per order and ad spend. It doesn&apos;t include refunds, retainers or fixed costs, so treat it as the best case.
          Costs imported from Euka are averaged across pack sizes by units sold, so product cost tracks revenue accurately even when 1x, 3x and 6x packs sell at different prices. A cost typed here is used as a single unit cost instead.
          Break-even ROAS is the lowest ROAS where a sale from ads still pays for itself. Below it, every ad sale loses money.
        </p>
        <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
          <label className="small">TikTok fees (%)</label>
          <input className="input input-sm num" style={{ width: 72 }} value={feeDraft} onChange={(e) => setFeeDraft(e.target.value)} disabled={!edit} />
          <label className="small" style={{ marginLeft: 12 }} title="Average creator commission as a share of GMV Max sales. 15% if not set.">Creator commission (%)</label>
          <input className="input input-sm num" style={{ width: 72 }} value={commDraft} onChange={(e) => setCommDraft(e.target.value)} disabled={!edit} />
          <label className="small" style={{ marginLeft: 12 }}>Shipping per order ($)</label>
          <input className="input input-sm num" style={{ width: 72 }} value={shipDraft} onChange={(e) => setShipDraft(e.target.value)} disabled={!edit} />
          {edit && <button className="btn btn-sm" onClick={saveFee}>Save</button>}
        </div>
      </Card>
    </div>
  );
}
