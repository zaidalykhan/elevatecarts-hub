'use client';
import { useEffect, useMemo, useState } from 'react';
import { Zap, SearchX, Boxes } from 'lucide-react';
import { useGmax, useReports } from '@/lib/gmax';
import { effectiveRoasTarget } from '@/lib/brief';
import { stockAlerts, type CatalogRow } from '@/lib/stock';
import { useSession } from '@/lib/session';
import { sb } from '@/lib/supabase';
import { ShopMark } from '@/components/ImageUpload';
import { ActionModal } from '@/components/ActionModal';
import { Card, Empty, Skeleton, Avatar, RoasPill } from '@/components/ui';
import { shortProduct } from '@/lib/productName';
import { money, num, cls } from '@/lib/format';
import type { Creative } from '@/lib/tiktok';

type F = 'all' | 'under' | 'stock';

export default function ProductsPage() {
  const { inView, range, shop } = useGmax();
  const { canEdit } = useSession();
  const ids = useMemo(() => inView.map((w) => w.id), [inView]);
  const { data, loading } = useReports(ids, range);
  const [cat, setCat] = useState<(CatalogRow & { workspace_id: string })[]>([]);
  const [f, setF] = useState<F>('all');
  const [act, setAct] = useState<{ ws: string; c: Creative } | null>(null);
  useEffect(() => {
    if (ids.length) sb().from('hub_products').select('workspace_id, item_group_id, title, quantity, status, gmv_max_status').in('workspace_id', ids).then(({ data: d }) => setCat((d as any) || []));
  }, [ids.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => {
    const out: any[] = [];
    inView.forEach((w) => {
      const d = data[w.id];
      if (!d) return;
      const r = d.report, roasT = effectiveRoasTarget(d.targets, r);
      const alerts = new Map(stockAlerts(cat.filter((c) => c.workspace_id === w.id), r).map((a) => [String(a.gid), a]));
      const qty = new Map(cat.filter((c) => c.workspace_id === w.id).map((c) => [String(c.item_group_id), c.quantity]));
      const title = new Map(cat.filter((c) => c.workspace_id === w.id).map((c) => [String(c.item_group_id), c.title]));
      r.products.forEach((p) => {
        const vids = r.creatives.filter((c) => c.item_group_id === p.item_group_id && c.spend > 0 && !c.is_card).sort((a, b) => b.revenue - a.revenue);
        out.push({ ...p, name: p.name && p.name !== p.item_group_id ? p.name : title.get(String(p.item_group_id)) || p.name, ws: w.id, shop: w.name, logo: w.logo_url, roasT, share: r.totals.spend ? p.spend / r.totals.spend : 0, vids, stock: alerts.get(String(p.item_group_id)) || null, qty: qty.get(String(p.item_group_id)) ?? null, any: r.creatives.find((c) => c.item_group_id === p.item_group_id) });
      });
    });
    return out.sort((a, b) => b.spend - a.spend);
  }, [data, inView, cat]);

  const list = rows.filter((p) => f === 'all' || (f === 'under' ? p.spend >= 20 && p.roas < p.roasT : !!p.stock));
  const maxMoney = Math.max(1, ...list.map((p) => Math.max(p.spend, p.revenue)));

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="seg" style={{ alignSelf: 'flex-start' }}>
        {([['all', 'All products', rows.length], ['under', 'Under target', rows.filter((p) => p.spend >= 20 && p.roas < p.roasT).length], ['stock', 'Stock issues', rows.filter((p) => p.stock).length]] as [F, string, number][]).map(([k, l, n]) => (
          <button key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{l}<span className="n">{n || ''}</span></button>
        ))}
      </div>
      {loading && rows.length > 0 && <p className="small dim">Loading {inView.filter((w) => !data[w.id]).map((w) => w.name).join(', ')}…</p>}
      {loading && !rows.length ? <div className="stack">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} h={110} />)}</div>
        : !list.length ? <Card><Empty icon={SearchX} title="Nothing here">No products match this view.</Empty></Card> : (
        <div className="stack" style={{ gap: 10 }}>
          {list.map((p) => (
            <div key={p.ws + p.item_group_id} className="card gx-prod">
              {p.image ? <img className="gx-prod-img" src={p.image} alt="" referrerPolicy="no-referrer" /> : <span className="gx-prod-img" />}
              <div className="gx-prod-main">
                <div className="row" style={{ gap: 8, minWidth: 0 }}>
                  {shop === 'all' && <span className="gx-shop-tag"><ShopMark name={p.shop} logo={p.logo} className="ws-mini" />{p.shop}</span>}
                  <b className="trunc" title={p.name}>{shortProduct(p.name)}</b>
                </div>
                <div className="gx-flow" title="Ad spend in, revenue out">
                  <div className="gx-flow-row"><span>Spend</span><div className="gx-flow-track"><i className="spend" style={{ width: (p.spend / maxMoney) * 100 + '%' }} /></div><b>{money(p.spend)}</b></div>
                  <div className="gx-flow-row"><span>Revenue</span><div className="gx-flow-track"><i className={cls('rev', p.roas < p.roasT && 'under')} style={{ width: (p.revenue / maxMoney) * 100 + '%' }} /></div><b>{money(p.revenue)}</b></div>
                </div>
                <div className="gx-prod-foot small">
                  <span><b>{num(p.orders)}</b> orders</span>
                  <span>{p.orders ? <><b>{money(p.cpo, { cents: true })}</b> CPO</> : 'no orders'}</span>
                  <span><b>{(p.share * 100).toFixed(0)}%</b> of {shop === 'all' ? 'its shop\'s' : 'the'} spend</span>
                  <span className="row" style={{ gap: 4 }}>
                    {p.vids.slice(0, 4).map((c: Creative) => <Avatar key={c.campaign_id + c.item_id} name={c.creator || '?'} src={c.creator_avatar} size={20} />)}
                    <span className="dim">{p.vids.length} video{p.vids.length === 1 ? '' : 's'} spending</span>
                  </span>
                  {p.stock ? <span className={cls('gx-chip', p.stock.level === 'low' ? 'warn' : 'no')}><Boxes className="icon" />{p.stock.level === 'out' ? 'Sold out' : `${num(p.stock.qty)} left${p.stock.daysLeft ? ` · ~${Math.round(p.stock.daysLeft)}d` : ''}`}</span>
                    : p.qty !== null ? <span className="dim">{num(p.qty)} in stock</span> : null}
                </div>
              </div>
              <div className="gx-prod-side">
                <RoasPill v={p.roas} target={p.roasT} />
                <span className="small dim">target {p.roasT.toFixed(2)}x</span>
                {canEdit(p.ws) && p.any && <button className="btn btn-sm" onClick={() => setAct({ ws: p.ws, c: { ...p.any, item_id: null, creator: '', product: p.name, spend: p.spend, revenue: p.revenue, orders: p.orders, roas: p.roas, cpo: p.cpo } })}><Zap className="icon" />Max delivery</button>}
              </div>
            </div>
          ))}
        </div>
      )}
      {act && <ActionModal ws={act.ws} kind="max_delivery" creative={act.c} days={data[act.ws]?.report.daily.length || 7} onClose={() => setAct(null)} />}
    </div>
  );
}
