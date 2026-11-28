'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, TrendingUp, PauseCircle, Flame, Target, Package, RefreshCw, ArrowRight, NotebookPen } from 'lucide-react';
import { useSession } from '@/lib/session';
import { useGmv } from '@/lib/useGmv';
import { buildBrief, effectiveRoasTarget, effectiveCpoTarget, type BriefItem } from '@/lib/brief';
import { PageHead } from '@/components/Shell';
import { Card, Stat, Empty, DailyChart, Skeleton, Badge, useLocal } from '@/components/ui';
import { RangePicker } from '@/components/RangePicker';
import { ActionModal, type ActionKind } from '@/components/ActionModal';
import { money, roas, change, num } from '@/lib/format';
import { daysInMonth, fmtDate, RANGE_LABELS, type RangeKey } from '@/lib/dates';
import { sb } from '@/lib/supabase';
import type { Creative } from '@/lib/tiktok';
import { VerdictBadge, actionLabel } from '@/components/Decisions';

const ICON = { pause: PauseCircle, scale: TrendingUp, fatigue: Flame, account: AlertTriangle, pacing: Target, product: Package };

export default function Overview({ params }: { params: { ws: string } }) {
  const ws = params.ws;
  const { workspaces, canEdit, isStaff } = useSession();
  const shop = workspaces.find((w) => w.id === ws);
  const edit = canEdit(ws);
  const [range, setRange] = useLocal<RangeKey>('hub:range', '7d');
  const { data, loading, error, refresh } = useGmv(ws, range, { enabled: !!shop?.advertiser_id });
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
      s.from('hub_decisions').select('*').eq('workspace_id', ws).order('created_at', { ascending: false }).limit(6),
      s.from('hub_approvals').select('*').eq('workspace_id', ws).eq('status', 'pending').order('created_at', { ascending: false }),
      s.from('hub_deliverables').select('*, hub_retainers(title, hub_creators(handle))').eq('workspace_id', ws).eq('status', 'due').lte('due_date', in7).order('due_date').limit(6),
      s.from('hub_tasks').select('*').eq('workspace_id', ws).neq('status', 'done').order('due_date', { ascending: true, nullsFirst: false }).limit(6),
    ]).then(([d, a, dl, t]) => setSide({ decisions: d.data || [], approvals: a.data || [], due: dl.data || [], tasks: t.data || [] }));
  }, [ws, act]);

  const r = data?.report;
  const t = data?.targets;
  const brief: BriefItem[] = useMemo(() => (r ? buildBrief(r, t, pulse ? { revenue: pulse.mtd.revenue, spend: pulse.mtd.spend, today: pulse.today } : null) : []), [r, t, pulse]);
  const roasT = r ? effectiveRoasTarget(t, r) : 0;
  const cpoT = r ? effectiveCpoTarget(t, r) : 0;

  if (!shop) return <div className="page"><Empty title="Shop not found">You may not have access to this shop.</Empty></div>;

  const goal = pulse?.targets?.gmv_goal;
  const day = pulse ? Number(pulse.today.slice(8, 10)) : 0;
  const dim = pulse ? daysInMonth(pulse.today) : 30;
  const projected = pulse && day ? (pulse.mtd.revenue / day) * dim : 0;

  return (
    <div className="page">
      <PageHead kicker="Overview" title={shop.name} sub={r ? `${RANGE_LABELS[range]} · ${fmtDate(r.start)} to ${fmtDate(r.end)} · ${r.tz}` : 'GMV Max performance, today’s priorities and what changed.'}>
        <RangePicker value={range} onChange={setRange} />
        <button className="btn btn-icon" onClick={refresh} aria-label="Refresh" title="Refresh"><RefreshCw className="icon" /></button>
        {edit && <button className="btn" onClick={() => setAct({ kind: 'note' })}><NotebookPen className="icon" />Log a change</button>}
      </PageHead>

      {!shop.advertiser_id && (
        <Card pad><Empty title="TikTok isn't linked to this shop yet" action={isStaff ? <Link href={`/w/${ws}/settings`} className="btn btn-primary">Open shop settings</Link> : null}>Creators, retainers, samples and tasks still work. GMV Max numbers appear once the ad account is linked.</Empty></Card>
      )}
      {error && <div className="alert err" style={{ marginBottom: 16 }}>{error}</div>}

      {shop.advertiser_id && (
        <>
          <div className="grid g5">
            {loading && !r ? Array.from({ length: 5 }).map((_, i) => <div key={i} className="card stat"><Skeleton h={12} w="50%" /><div style={{ height: 12 }} /><Skeleton h={28} w="70%" /></div>) : r && (
              <>
                <Stat label="Revenue" value={money(r.totals.revenue)} delta={change(r.totals.revenue, r.prevTotals.revenue)} foot="vs prior period" />
                <Stat label="Ad spend" value={money(r.totals.spend)} delta={change(r.totals.spend, r.prevTotals.spend)} deltaGoodWhenUp={false} foot="vs prior period" />
                <Stat label="ROAS" value={roas(r.totals.roas)} tone={r.totals.roas >= roasT ? 'ok' : 'no'} foot={<span>Target {roasT.toFixed(2)}x{t?.roas_target ? '' : ' (campaign)'}</span>} />
                <Stat label="Orders" value={num(r.totals.orders)} delta={change(r.totals.orders, r.prevTotals.orders)} foot="vs prior period" />
                <Stat label="Cost per order" value={money(r.totals.cpo, { cents: true })} tone={t?.cpo_target ? (r.totals.cpo <= cpoT ? 'ok' : 'no') : undefined} foot={t?.cpo_target ? `Target ${money(cpoT, { cents: true })}` : 'No target set'} />
              </>
            )}
          </div>

          <div className="grid split mt16">
            <div className="stack">
              <Card title="Today's brief" sub="What to act on first, ranked by money at stake" action={<Link href={`/w/${ws}/gmv`} className="link small">Open GMV Max</Link>}>
                {loading && !r ? <div className="card-pad stack"><Skeleton /><Skeleton /><Skeleton /></div> :
                  brief.length === 0 ? <Empty title="Nothing urgent">Spend is in line with targets. Check back tomorrow.</Empty> :
                  brief.slice(0, 8).map((b, i) => {
                    const I = ICON[b.kind];
                    return (
                      <div className="brief-item" key={i}>
                        <div className={`brief-icon ${b.kind === 'scale' ? 'scale' : b.severity}`}><I className="icon" /></div>
                        <div className="grow">
                          <div className="brief-title">{b.title}</div>
                          <div className="brief-detail">{b.detail}{b.creative?.product ? ` · ${b.creative.product.slice(0, 40)}` : ''}</div>
                        </div>
                        {edit && b.creative && b.kind === 'pause' && <button className="btn btn-sm btn-danger" onClick={() => setAct({ kind: 'remove_creative', c: b.creative })}>Exclude</button>}
                        {edit && b.creative && b.kind === 'scale' && <button className="btn btn-sm btn-ok" onClick={() => setAct({ kind: 'creative_boost', c: b.creative })}>Boost</button>}
                        {b.kind === 'pause' && !b.creative && <Link className="btn btn-sm" href={`/w/${ws}/gmv?view=pause`}>Review</Link>}
                      </div>
                    );
                  })}
              </Card>
              <Card title="Daily revenue and spend" sub={r ? `${r.daily.length} days` : ''} pad>
                {r ? <DailyChart days={r.daily} /> : <Skeleton h={200} />}
              </Card>
            </div>

            <div className="stack">
              <Card title="Month pacing" sub={pulse ? `Day ${day} of ${dim}` : ''} pad>
                {!pulse ? <Skeleton h={60} /> : (
                  <>
                    <div className="row between"><span className="dim small">GMV Max revenue</span><b>{money(pulse.mtd.revenue)}</b></div>
                    {goal ? (
                      <>
                        <div className="bar mt8"><i style={{ width: Math.min(100, (pulse.mtd.revenue / goal) * 100) + '%' }} /><b style={{ left: (day / dim) * 100 + '%' }} /></div>
                        <div className="row between small mt8"><span className="dim">Goal {money(goal)}</span><span className={projected >= goal ? 'up' : 'down'} style={{ fontWeight: 600 }}>On track for {money(projected)}</span></div>
                      </>
                    ) : <p className="small dim mt8">No monthly goal yet. {edit && <Link className="link" href={`/w/${ws}/settings`}>Set targets</Link>}</p>}
                    <div className="divider" style={{ margin: '14px 0' }} />
                    <div className="row between small"><span className="dim">Spend MTD</span><span><b>{money(pulse.mtd.spend)}</b>{pulse.targets?.ad_budget ? <span className="dim"> of {money(pulse.targets.ad_budget)}</span> : null}</span></div>
                    <div className="row between small mt8"><span className="dim">ROAS MTD</span><b>{roas(pulse.mtd.roas)}</b></div>
                  </>
                )}
              </Card>

              {side.approvals.length > 0 && (
                <Card title="Waiting for approval" action={<Link href={`/w/${ws}/approvals`} className="link small">View</Link>}>
                  {side.approvals.slice(0, 4).map((a) => (
                    <div className="brief-item" key={a.id}><div className="grow"><div className="brief-title">{a.title}</div><div className="brief-detail">{a.amount ? money(a.amount) + ' · ' : ''}{fmtDate(a.created_at)}</div></div><Badge tone="warn">Pending</Badge></div>
                  ))}
                </Card>
              )}

              <Card title="Recent decisions" sub="Every change, and whether it worked" action={<Link href={`/w/${ws}/decisions`} className="link small">All</Link>}>
                {side.decisions.length === 0 ? <Empty title="No changes logged yet">Exclusions, boosts and notes show up here with their results.</Empty> :
                  side.decisions.map((d) => (
                    <div className="brief-item" key={d.id}>
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="brief-title trunc">{actionLabel(d.action)}{d.entity_name ? ': ' + d.entity_name : ''}</div>
                        <div className="brief-detail">{fmtDate(d.created_at)} · {d.created_by_name || 'Team'}</div>
                      </div>
                      <VerdictBadge d={d} />
                    </div>
                  ))}
              </Card>

              <Card title="Due this week" action={<Link href={`/w/${ws}/retainers`} className="link small">Retainers</Link>}>
                {side.due.length === 0 && side.tasks.length === 0 ? <Empty title="Nothing due" /> : (
                  <>
                    {side.due.map((d) => (
                      <div className="brief-item" key={d.id}><div className="grow"><div className="brief-title">Video from @{d.hub_retainers?.hub_creators?.handle || 'creator'}</div><div className="brief-detail">{d.hub_retainers?.title} · due {fmtDate(d.due_date)}</div></div></div>
                    ))}
                    {side.tasks.map((x) => (
                      <div className="brief-item" key={x.id}><div className="grow"><div className="brief-title">{x.title}</div><div className="brief-detail">{x.assignee_name || 'Unassigned'}{x.due_date ? ' · due ' + fmtDate(x.due_date) : ''}</div></div></div>
                    ))}
                  </>
                )}
                <div className="card-pad" style={{ paddingTop: 8 }}><Link href={`/w/${ws}/tasks`} className="link small">Open tasks<ArrowRight className="icon" style={{ display: 'inline', verticalAlign: '-3px' }} /></Link></div>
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
