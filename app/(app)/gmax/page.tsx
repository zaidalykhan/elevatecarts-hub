'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { ArrowRight, AlertTriangle, PauseCircle, Rocket, Sparkles, Flame, Target } from 'lucide-react';
import { useGmax, useInView, sumTotals, type ShopSummary } from '@/lib/gmax';
import { ShopMark } from '@/components/ImageUpload';
import { Card, Empty, Skeleton, Delta, Area, DailyChart, Badge } from '@/components/ui';
import { money, roas, num, change, cls } from '@/lib/format';
import { RANGE_LABELS, daysInMonth, fmtDate } from '@/lib/dates';
import { todoItems, KIND_ICON } from '@/lib/gmaxTodo';
import { HEALTH, RoasBar, SHOP_COLORS } from '@/components/Gmax';

function ShopCard({ s, color, onOpen }: { s: ShopSummary; color: string; onOpen: () => void }) {
  const h = HEALTH[s.health];
  const t = s.totals;
  const c = t && s.prevTotals ? change(t.revenue, s.prevTotals.revenue) : null;
  const goalPct = s.goal && s.mtd ? Math.min(100, (s.mtd.revenue / s.goal) * 100) : null;
  const expPct = s.mtd ? (Number(s.mtd.today.slice(8, 10)) / daysInMonth(s.mtd.today)) * 100 : 0;
  const chips = [
    s.counts.pause > 0 && { icon: PauseCircle, n: s.counts.pause, l: 'to pause', tone: 'no' },
    s.counts.scale > 0 && { icon: Rocket, n: s.counts.scale, l: 'to scale', tone: 'ok' },
    s.counts.watch > 0 && { icon: Flame, n: s.counts.watch, l: 'wearing out', tone: 'warn' },
    s.finder.length > 0 && { icon: Sparkles, n: s.finder.length, l: 'new video picks', tone: 'info' },
  ].filter(Boolean) as { icon: any; n: number; l: string; tone: string }[];
  return (
    <button type="button" className="card card-link gx-shop" onClick={onOpen} style={{ ['--shop' as any]: color }}>
      <div className="row" style={{ gap: 12, minWidth: 0 }}>
        <ShopMark name={s.name} logo={s.logo} />
        <div className="grow" style={{ minWidth: 0, textAlign: 'left' }}>
          <div className="gx-shop-name trunc">{s.name}</div>
          <Badge tone={h.tone}>{h.label}</Badge>
        </div>
      </div>
      {s.error || !t ? <p className="small dim" style={{ marginTop: 14, textAlign: 'left' }}>{s.error || 'No saved numbers yet. They arrive within a few minutes of connecting.'}</p> : (
        <>
          <div className="gx-shop-big">
            <div><div className="l">Revenue</div><div className="v">{money(t.revenue)}</div></div>
            <Delta v={c} />
          </div>
          <RoasBar v={t.roas} target={s.roasT} />
          <div className="gx-shop-mini">
            <div><span>Spend</span><b>{money(t.spend)}</b></div>
            <div><span>Orders</span><b>{num(t.orders)}</b></div>
            <div><span>CPO</span><b>{t.orders ? money(t.cpo, { cents: true }) : '—'}</b></div>
          </div>
          {s.daily.length > 1 && <Area values={s.daily.map((d) => d.revenue)} className="gx-shop-spark" color={color} height={42} />}
          {goalPct !== null && (
            <div className="gx-goal" title={`${money(s.mtd!.revenue)} of ${money(s.goal!)} this month`}>
              <div className="row between small"><span className="dim">Month goal</span><b>{goalPct.toFixed(0)}%</b></div>
              <div className="gx-goal-track"><i style={{ width: goalPct + '%' }} /><b style={{ left: expPct + '%' }} /></div>
            </div>
          )}
          {chips.length > 0 && <div className="gx-chips">{chips.map((x) => <span key={x.l} className={cls('gx-chip', x.tone)}><x.icon className="icon" />{x.n} {x.l}</span>)}</div>}
        </>
      )}
    </button>
  );
}

export default function CommandCenter() {
  const router = useRouter();
  const { range, setShop, shops, shop, overview } = useGmax();
  const view = useInView();
  const colorOf = (id: string) => SHOP_COLORS[Math.max(0, shops.findIndex((w) => w.id === id)) % SHOP_COLORS.length];

  const agg = useMemo(() => {
    if (!view) return null;
    const live = view.filter((s) => s.totals);
    const cur = sumTotals(live.map((s) => s.totals)), prev = sumTotals(live.map((s) => s.prevTotals)), today = sumTotals(view.map((s) => s.today));
    const target = cur.spend ? live.reduce((a, s) => a + s.roasT * (s.totals?.spend || 0), 0) / cur.spend : live[0]?.roasT || 2;
    const byDate = new Map<string, { date: string; spend: number; revenue: number }>();
    view.forEach((s) => s.daily.forEach((d) => { const x = byDate.get(d.date) || { date: d.date, spend: 0, revenue: 0 }; x.spend += d.spend; x.revenue += d.revenue; byDate.set(d.date, x); }));
    const daily = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
    return { cur, prev, today, target, daily, live };
  }, [view]);

  const items = useMemo(() => (view ? todoItems(view).filter((i) => i.group !== 'later').slice(0, 6) : []), [view]);

  if (!shops.length) return <Card><Empty title="No shops with TikTok linked">Link a TikTok ad account in a shop&apos;s settings to see it here.</Empty></Card>;
  if (!view || !agg) return <div className="stack"><Skeleton h={190} /><div className="grid g3"><Skeleton h={260} /><Skeleton h={260} /><Skeleton h={260} /></div></div>;
  const { cur, prev, today, target, daily, live } = agg;
  const open = (id: string) => { setShop(id); router.push('/gmax/todo'); };
  const anyRange = view.find((s) => s.start);

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="gx-hero-grid">
        <section className="card night-card gx-hero">
          <div className="gx-hero-k">Revenue from GMV Max · {RANGE_LABELS[range]}{anyRange?.start ? ` · ${fmtDate(anyRange.start)} to ${fmtDate(anyRange.end)}` : ''}</div>
          <div className="gx-hero-v">{money(cur.revenue)} <Delta v={change(cur.revenue, prev.revenue)} /></div>
          <div className="gx-hero-sub">{roas(cur.roas)} ROAS on {money(cur.spend)} ad spend · {num(cur.orders)} orders</div>
          <RoasBar v={cur.roas} target={target} night />
          {range !== 'today' && today.spend > 0 && (
            <div className="gx-today"><span className="live-dot" />Today so far: <b>{money(today.revenue)}</b> on {money(today.spend)} <span className="dim2">({roas(today.roas)})</span></div>
          )}
          {shop === 'all' && live.length > 1 && cur.revenue > 0 && (
            <div className="gx-share">
              <div className="gx-share-bar">{live.map((s) => <i key={s.id} style={{ width: `${((s.totals?.revenue || 0) / cur.revenue) * 100}%`, background: colorOf(s.id) }} title={`${s.name}: ${money(s.totals?.revenue || 0)}`} />)}</div>
              <div className="gx-share-l">{live.map((s) => <span key={s.id}><i style={{ background: colorOf(s.id) }} />{s.name} <b>{(((s.totals?.revenue || 0) / cur.revenue) * 100).toFixed(0)}%</b></span>)}</div>
            </div>
          )}
        </section>
        <Card title="Last 14 days" sub="Revenue (bars) and ad spend (line), all shops in view">
          <div className="card-pad" style={{ paddingTop: 8 }}>{daily.length > 1 ? <DailyChart days={daily} height={220} /> : <Skeleton h={220} />}</div>
        </Card>
      </div>

      {items.length > 0 && (
        <Card icon={Target} title="Needs you now" sub="The biggest money moves across these shops" action={<Link href="/gmax/todo" className="btn btn-sm">Open to do<ArrowRight className="icon" /></Link>}>
          <div className="gx-now">
            {items.map((i) => {
              const I = KIND_ICON[i.kind] || AlertTriangle;
              return (
                <Link key={i.key} href="/gmax/todo" className="gx-now-row" onClick={() => shop === 'all' || setShop(i.shop.id)}>
                  <span className={cls('chip-icon sm', i.tone)}><I className="icon" /></span>
                  <div className="grow" style={{ minWidth: 0 }}><div className="trunc" style={{ fontWeight: 600 }}>{i.title}</div><div className="small dim trunc">{shop === 'all' ? `${i.shop.name} · ` : ''}{i.detail}</div></div>
                  {i.impact ? <span className="gx-stake">{money(i.impact)}/day</span> : null}
                </Link>
              );
            })}
          </div>
        </Card>
      )}

      <div className="gx-shop-grid">
        {view.map((s) => <ShopCard key={s.id} s={s} color={colorOf(s.id)} onOpen={() => open(s.id)} />)}
      </div>
      {!overview && <Skeleton h={200} />}
    </div>
  );
}
