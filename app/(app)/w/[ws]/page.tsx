'use client';
import { stockAlerts, type CatalogRow } from '@/lib/stock';
import { series as trendSeries } from '@/components/Trend';
import { TREND_RANGES } from '@/lib/dates';
import { SetupChecklist } from '@/components/SetupChecklist';
import { decisionBy, decisionReason } from '@/lib/labels';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, TrendingUp, PauseCircle, Flame, Target, Package, PackageX, RefreshCw, ArrowRight, NotebookPen, DollarSign,
  Wallet, ShoppingBag, Receipt, Gauge, ShieldCheck, History, CalendarClock, Sparkles, Link2,
  Clapperboard,
} from 'lucide-react';
import { useSession } from '@/lib/session';
import { useGmv } from '@/lib/useGmv';
import { buildBrief, effectiveRoasTarget, effectiveCpoTarget, type BriefItem } from '@/lib/brief';
import { PageHead } from '@/components/Shell';
import { Card, Stat, Empty, DailyChart, Skeleton, Badge, Ring, Avatar, useLocal } from '@/components/ui';
import { RangePicker } from '@/components/RangePicker';
import { ActionModal, type ActionKind } from '@/components/ActionModal';
import { money, roas, change, num, cls, tzLabel, ago } from '@/lib/format';
import { daysInMonth, fmtDate, RANGE_LABELS, type RangeKey } from '@/lib/dates';
import { sb } from '@/lib/supabase';
import type { Creative } from '@/lib/tiktok';
import { VerdictBadge, actionLabel } from '@/components/Decisions';

const ICON = { pause: PauseCircle, scale: TrendingUp, fatigue: Flame, account: AlertTriangle, pacing: Target, product: Package, stock: PackageX, videos: Clapperboard };
const TONE: Record<string, string> = { high: '', medium: 'warn', info: 'info', scale: 'ok' };

export default function Overview({ params }: { params: { ws: string } }) {
  const ws = params.ws;
  const { workspaces, canEdit, isStaff } = useSession();
  const shop = workspaces.find((w) => w.id === ws);
  const edit = canEdit(ws);
  const [range, setRange] = useLocal<RangeKey>('hub:range', '7d');
  const { data, loading, partial, error, refresh } = useGmv(ws, range, { enabled: !!shop?.advertiser_id });
  const [pulse, setPulse] = useState<any>(null);
  const [act, setAct] = useState<{ kind: ActionKind; c?: Creative | null } | null>(null);
  const [side, setSide] = useState<{ decisions: any[]; approvals: any[]; due: any[]; tasks: any[] }>({ decisions: [], approvals: [], due: [], tasks: [] });

  useEffect(() => {
    if (!shop?.advertiser_id) return;
    fetch(`/api/gmv/pulse?ws=${ws}`).then((r) => r.json()).then((j) => !j.error && setPulse(j));
  }, [ws, shop?.advertiser_id]);

  useEffect(() => {
    const s = sb();
    const in7 = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
    Promise.all([
      s.from('hub_decisions').select('*').eq('workspace_id', ws).order('created_at', { ascending: false }).limit(5),
      s.from('hub_approvals').select('*').eq('workspace_id', ws).eq('status', 'pending').order('created_at', { ascending: false }),
      s.from('hub_deliverables').select('*, hub_retainers(title, hub_creators(handle))').eq('workspace_id', ws).eq('status', 'due').lte('due_date', in7).order('due_date').limit(5),
      s.from('hub_tasks').select('*').eq('workspace_id', ws).neq('status', 'done').order('due_date', { ascending: true, nullsFirst: false }).limit(5),
    ]).then(([d, a, dl, t]) => setSide({ decisions: d.data || [], approvals: a.data || [], due: dl.data || [], tasks: t.data || [] }));
  }, [ws, act]);

  const r = data?.report;
  const t = data?.targets;
  // Stock from the TikTok catalog (synced every couple of hours) feeds the brief's stock warnings.
  const [catalog, setCatalog] = useState<CatalogRow[] | null>(null);
  useEffect(() => { sb().from('hub_products').select('item_group_id, title, quantity, status, gmv_max_status').eq('workspace_id', ws).then(({ data }) => setCatalog((data as CatalogRow[]) || [])); }, [ws]);
  const stock = useMemo(() => stockAlerts(catalog, r), [catalog, r]);
  // Video finder: eligible videos worth more GMV Max budget (team only).
  const [finder, setFinder] = useState<{ n: number; best: string | null } | null>(null);
  useEffect(() => {
    if (!isStaff) return;
    sb().from('hub_video_candidates').select('creator, bucket, score').eq('workspace_id', ws).is('action', null).is('dismissed_at', null).order('score', { ascending: false }).limit(50)
      .then(({ data }) => setFinder(data && data.length ? { n: data.length, best: (data[0] as any).creator || null } : null));
  }, [ws, isStaff]);
  const brief: BriefItem[] = useMemo(() => {
    const items = r ? buildBrief(r, t, pulse ? { revenue: pulse.mtd.revenue, spend: pulse.mtd.spend, today: pulse.today } : null, stock) : [];
    if (r && finder) items.push({ kind: 'videos', severity: 'info', title: `${finder.n} video${finder.n === 1 ? '' : 's'} worth more GMV Max budget`, detail: `Selling organically but getting little ad spend${finder.best ? `. Top pick: ${finder.best}` : ''}.`, impact: 0 });
    return items;
  }, [r, t, pulse, stock, finder]);
  const roasT = r ? effectiveRoasTarget(t, r) : 0;
  const cpoT = r ? effectiveCpoTarget(t, r) : 0;
  const series = (k: 'revenue' | 'spend' | 'orders') => (r?.daily || []).map((d) => d[k]);
  // Clicking a stat card opens its daily trend; the range buttons inside switch the whole page's range.
  const trendBase = { ranges: TREND_RANGES, range, onRange: (k: string) => setRange(k as RangeKey), loading, sub: r ? `${shop?.name} · ${fmtDate(r.start)} to ${fmtDate(r.end, true)} · ad account time zone` : undefined };
  const daily = r?.daily || [];
  const trends = r ? {
    revenue: { ...trendBase, title: 'GMV Max revenue', format: 'money' as const, points: trendSeries(daily, (d) => d.revenue), total: { label: 'Total', value: r.totals.revenue }, overlay: { label: 'Ad spend', points: trendSeries(daily, (d) => d.spend) } },
    spend: { ...trendBase, title: 'Ad spend', format: 'money' as const, goodWhenUp: false, points: trendSeries(daily, (d) => d.spend), total: { label: 'Total', value: r.totals.spend }, target: t?.ad_budget ? { label: 'Daily budget pace', value: Number(t.ad_budget) / daysInMonth(r.end) } : undefined },
    roas: { ...trendBase, title: 'ROAS', format: 'roas' as const, points: trendSeries(daily, (d) => (d.spend ? d.revenue / d.spend : null)), total: { label: 'Period ROAS', value: r.totals.roas }, target: { label: t?.roas_target ? 'Target' : 'Campaign target', value: roasT } },
    orders: { ...trendBase, title: 'Orders', format: 'num' as const, points: trendSeries(daily, (d) => d.orders), total: { label: 'Total', value: r.totals.orders } },
    cpo: { ...trendBase, title: 'Cost per order', format: 'money2' as const, goodWhenUp: false, points: trendSeries(daily, (d) => (d.orders ? d.spend / d.orders : null)), total: { label: 'Period CPO', value: r.totals.cpo }, target: t?.cpo_target ? { label: 'Target', value: cpoT } : undefined },
  } : null;

  if (!shop) return <div className="page"><Empty title="Shop not found">You may not have access to this shop.</Empty></div>;

  const goal = pulse?.targets?.gmv_goal;
  const day = pulse ? Number(pulse.today.slice(8, 10)) : 0;
  const dim = pulse ? daysInMonth(pulse.today) : 30;
  const projected = pulse && day ? (pulse.mtd.revenue / day) * dim : 0;
  const high = partial ? 0 : brief.filter((b) => b.severity === 'high').length;

  return (
    <div className="page">
      <PageHead kicker={r ? `${RANGE_LABELS[range]} · ${fmtDate(r.start)} to ${fmtDate(r.end)}` : 'Shop overview'} title={shop.name}
        sub={r && !partial ? (high ? <>There {high === 1 ? 'is' : 'are'} <b className="down">{high} urgent item{high === 1 ? '' : 's'}</b> in today&apos;s brief.</> : 'Nothing urgent today. Spend is in line with targets.') : 'GMV Max performance, today’s priorities and what changed.'}>
        <RangePicker value={range} onChange={setRange} />
        {data?.fetchedAt && !loading && <span className="updated">Updated {ago(data.fetchedAt)}</span>}
        <button className="btn btn-icon" onClick={refresh} aria-label="Refresh" title="Refresh from TikTok" disabled={loading}><RefreshCw className={cls('icon', loading && 'spin')} /></button>
        {edit && <button className="btn btn-dark" onClick={() => setAct({ kind: 'note' })}><NotebookPen className="icon" />Log a change</button>}
      </PageHead>

      {!shop.advertiser_id && (
        <Card><Empty icon={Link2} title="TikTok isn't linked to this shop yet" action={isStaff ? <Link href={`/w/${ws}/settings`} className="btn btn-primary">Open shop settings<ArrowRight className="icon" /></Link> : null}>Creators, retainers, samples and tasks already work. GMV Max numbers appear once the ad account is linked.</Empty></Card>
      )}
      {error && <div className="alert err" style={{ marginBottom: 16 }}><AlertTriangle className="icon" /><span>{error.includes('permission') ? 'TikTok access for this ad account has expired. An admin can reconnect it in Shop settings.' : error}</span></div>}

      {isStaff && edit && r && <SetupChecklist ws={ws} hasTargets={!!t} />}

      {shop.advertiser_id && (
        <>
          <div className="grid g5 stats-m2">
            {loading && !r ? Array.from({ length: 5 }).map((_, i) => <div key={i} className="card stat"><Skeleton h={12} w="50%" /><div style={{ height: 14 }} /><Skeleton h={30} w="70%" /><div style={{ height: 30 }} /></div>) : r && (
              <>
                <Stat night label="Revenue" icon={DollarSign} value={money(r.totals.revenue)} delta={change(r.totals.revenue, r.prevTotals.revenue)} foot="vs prior period" spark={series('revenue')} trend={trends?.revenue} />
                <Stat label="Ad spend" icon={Wallet} value={money(r.totals.spend)} delta={change(r.totals.spend, r.prevTotals.spend)} deltaGoodWhenUp={false} foot="vs prior" spark={series('spend')} sparkColor="#111114" trend={trends?.spend} />
                <Stat label="ROAS" icon={Gauge} value={roas(r.totals.roas)} tone={r.totals.roas >= roasT ? 'ok' : 'no'} foot={<>{t?.roas_target ? 'Target' : 'Campaign target'} <b style={{ color: 'var(--text)' }}>{roasT.toFixed(2)}x</b></>} spark={(r.daily || []).map((d) => (d.spend ? d.revenue / d.spend : 0))} sparkColor={r.totals.roas >= roasT ? '#16a34a' : '#e11d48'} trend={trends?.roas} />
                <Stat label="Orders" icon={ShoppingBag} value={num(r.totals.orders)} delta={change(r.totals.orders, r.prevTotals.orders)} foot="vs prior" spark={series('orders')} sparkColor="#b43bdd" trend={trends?.orders} />
                <Stat label="Cost per order" icon={Receipt} value={money(r.totals.cpo, { cents: true })} tone={t?.cpo_target ? (r.totals.cpo <= cpoT ? 'ok' : 'no') : undefined} foot={t?.cpo_target ? <>Target <b style={{ color: 'var(--text)' }}>{money(cpoT, { cents: true })}</b></> : 'No target set'} spark={(r.daily || []).map((d) => (d.orders ? d.spend / d.orders : 0))} sparkColor="#00a9e4" trend={trends?.cpo} />
              </>
            )}
          </div>

          <div className="grid split mt16">
            <div className="stack">
              <Card icon={Sparkles} title="Today's brief" sub="What to act on first, ranked by money at stake" action={<Link href={`/w/${ws}/gmv`} className="link">Open GMV Max<ArrowRight className="icon" /></Link>}>
                {(loading && !r) || partial ? <div className="card-pad stack"><div className="small dim">Reading every video in GMV Max…</div><Skeleton h={44} /><Skeleton h={44} /><Skeleton h={44} /></div> :
                  brief.length === 0 ? <Empty icon={ShieldCheck} title="Nothing urgent">Spend is in line with targets. Check back tomorrow.</Empty> :
                  brief.slice(0, 7).map((b, i) => {
                    const I = ICON[b.kind];
                    const tone = b.kind === 'scale' ? 'ok' : TONE[b.severity];
                    return (
                      <div className="list-item" key={i} style={{ alignItems: 'center' }}>
                        <span className={cls('chip-icon', tone)}><I className="icon" /></span>
                        <div className="grow" style={{ minWidth: 0 }}>
                          <div className="li-title trunc">{b.title}</div>
                          <div className="li-detail trunc">{b.detail}{b.creative?.product ? ` · ${b.creative.product}` : ''}</div>
                        </div>
                        {b.severity === 'high' && !b.creative && <Badge tone="no">Urgent</Badge>}
                        {edit && b.creative && b.kind === 'pause' && <button className="btn btn-sm btn-danger" onClick={() => setAct({ kind: 'remove_creative', c: b.creative })}>Exclude</button>}
                        {edit && b.creative && b.kind === 'scale' && <button className="btn btn-sm btn-ok" onClick={() => setAct({ kind: 'creative_boost', c: b.creative })}>Boost</button>}
                        {b.kind === 'pause' && !b.creative && <Link className="btn btn-sm" href={`/w/${ws}/gmv?view=pause`}>Review</Link>}
                        {b.kind === 'stock' && isStaff && <Link className="btn btn-sm" href={`/w/${ws}/profit?stock=1`}>Stock</Link>}
                        {b.kind === 'videos' && <Link className="btn btn-sm" href={`/w/${ws}/gmv?tab=finder`}>See videos</Link>}
                      </div>
                    );
                  })}
              </Card>
              <Card icon={TrendingUp} title="Revenue and ad spend" sub={r ? `${r.daily.length} days · dates in the ad account's time zone (${tzLabel(r.tz)})` : ''} pad>
                {r ? <DailyChart days={r.daily} /> : <Skeleton h={230} />}
              </Card>
            </div>

            <div className="stack">
              <Card night icon={Target} title="Month pacing" sub={pulse ? `Day ${day} of ${dim}` : 'Loading'} pad>
                {!pulse ? <Skeleton h={90} /> : (
                  <>
                    <div className="row" style={{ gap: 16 }}>
                      <div style={{ position: 'relative' }}>
                        <Ring value={goal ? pulse.mtd.revenue / goal : 0} size={78} stroke={7}  />
                        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontFamily: 'var(--font-head)', fontWeight: 800, fontSize: 17 }}>{goal ? Math.round((pulse.mtd.revenue / goal) * 100) + '%' : '—'}</div>
                      </div>
                      <div className="grow">
                        <div className="small dim">GMV Max revenue this month</div>
                        <div className="stat-value" style={{ fontSize: 28, marginTop: 4 }}>{money(pulse.mtd.revenue)}</div>
                        <div className="small dim">{goal ? <>of {money(goal)} goal</> : edit ? <Link className="link" href={`/w/${ws}/settings`}>Set a monthly goal</Link> : 'No goal set'}</div>
                      </div>
                    </div>
                    {goal ? (
                      <>
                        <div className="bar mt16"><i style={{ width: Math.min(100, (pulse.mtd.revenue / goal) * 100) + '%' }} /><b style={{ left: (day / dim) * 100 + '%' }} /></div>
                        <div className="row between small" style={{ marginTop: 10 }}><span className="dim">Projected month</span><b className={projected >= goal ? 'up' : 'down'}>{money(projected)}</b></div>
                      </>
                    ) : null}
                    <div className="divider" style={{ margin: '14px 0' }} />
                    <div className="row between small"><span className="dim">Spend this month</span><span><b>{money(pulse.mtd.spend)}</b>{pulse.targets?.ad_budget ? <span className="dim"> of {money(pulse.targets.ad_budget)}</span> : null}</span></div>
                    <div className="row between small" style={{ marginTop: 8 }}><span className="dim">ROAS this month</span><b>{roas(pulse.mtd.roas)}</b></div>
                  </>
                )}
              </Card>

              {side.approvals.length > 0 && (
                <Card icon={ShieldCheck} tone="warn" title="Waiting for approval" action={<Link href={`/w/${ws}/approvals`} className="link">Review<ArrowRight className="icon" /></Link>}>
                  {side.approvals.slice(0, 3).map((a) => (
                    <div className="list-item" key={a.id}><div className="grow"><div className="li-title">{a.title}</div><div className="li-meta">{a.amount ? money(a.amount) + ' · ' : ''}requested {fmtDate(a.created_at)}</div></div><Badge tone="warn">Pending</Badge></div>
                  ))}
                </Card>
              )}

              <Card icon={History} title="Recent decisions" sub="Every change, and whether it worked" action={<Link href={`/w/${ws}/decisions`} className="link">All<ArrowRight className="icon" /></Link>}>
                {side.decisions.length === 0 ? <Empty icon={History} title="No changes logged yet">Exclusions, boosts and notes show up here with their results.</Empty> :
                  side.decisions.map((d) => (
                    <div className="list-item center" key={d.id}>
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="li-title trunc">{d.action === 'tiktok_change' && d.reason ? decisionReason(d.reason) : actionLabel(d.action)}{d.entity_name ? ': ' + d.entity_name : ''}</div>
                        <div className="li-meta">{fmtDate(d.created_at)} · <span title={decisionBy(d.created_by_name).title}>{decisionBy(d.created_by_name).text}</span></div>
                      </div>
                      <VerdictBadge d={d} />
                    </div>
                  ))}
              </Card>

              <Card icon={CalendarClock} tone="info" title="Due this week" action={<Link href={`/w/${ws}/tasks`} className="link">Tasks<ArrowRight className="icon" /></Link>}>
                {side.due.length === 0 && side.tasks.length === 0 ? <Empty icon={CalendarClock} title="Nothing due" /> : (
                  <>
                    {side.due.map((d) => (
                      <div className="list-item center" key={d.id}>
                        <Avatar name={d.hub_retainers?.hub_creators?.handle} size={30} />
                        <div className="grow" style={{ minWidth: 0 }}><div className="li-title trunc">Video from @{d.hub_retainers?.hub_creators?.handle || 'creator'}</div><div className="li-meta trunc">{d.hub_retainers?.title}</div></div>
                        <Badge tone={d.due_date < (pulse?.today || '') ? 'no' : undefined}>{fmtDate(d.due_date)}</Badge>
                      </div>
                    ))}
                    {side.tasks.map((x) => (
                      <div className="list-item center" key={x.id}>
                        <span className="chip-icon sm dim"><NotebookPen className="icon" /></span>
                        <div className="grow" style={{ minWidth: 0 }}><div className="li-title trunc">{x.title}</div><div className="li-meta">{x.assignee_name || 'Unassigned'}</div></div>
                        {x.due_date && <Badge plain>{fmtDate(x.due_date)}</Badge>}
                      </div>
                    ))}
                  </>
                )}
              </Card>
            </div>
          </div>
        </>
      )}

      {act && r && <ActionModal ws={ws} kind={act.kind} creative={act.c} days={r.daily.length || 7} onClose={() => setAct(null)} onDone={refresh} />}
      {act && !r && act.kind === 'note' && <ActionModal ws={ws} kind="note" days={7} onClose={() => setAct(null)} />}
    </div>
  );
}
