'use client';
import { ShopMark } from '@/components/ImageUpload';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, RefreshCw, ArrowRight, TrendingUp, Wallet, CalendarRange, AlertTriangle, Store } from 'lucide-react';
import { useSession, type Workspace } from '@/lib/session';
import { PageHead } from '@/components/Shell';
import { Card, Empty, Skeleton, Stat, Delta, Area } from '@/components/ui';
import { money, roas, change, cls, initials } from '@/lib/format';
import { addDays, daysInMonth, opsToday } from '@/lib/dates';
import { summarize } from '@/lib/playbook';
import { sb } from '@/lib/supabase';

type Pulse = {
  today: string;
  mtd: { spend: number; revenue: number; orders: number; roas: number };
  last7: { spend: number; revenue: number; orders: number; roas: number };
  prev7: { spend: number; revenue: number; orders: number; roas: number };
  yesterday: { spend: number; revenue: number; orders: number; roas: number };
  spark: number[];
  sparkSpend?: number[];
  targets: { gmv_goal?: number; roas_target?: number; ad_budget?: number } | null;
  urgent?: string[];
  error?: string;
};

function health(p: Pulse | undefined): { tone: 'ok' | 'warn' | 'no' | 'dim'; label: string; why?: string } {
  if (!p) return { tone: 'dim', label: 'Loading' };
  if (p.error) return { tone: 'no', label: 'Not connected', why: p.error };
  const urgent = p.urgent || [];
  const c = change(p.last7.revenue, p.prev7.revenue);
  const goal = p.targets?.gmv_goal;
  let behind = false;
  if (goal) {
    const expected = (goal * Number(p.today.slice(8, 10))) / daysInMonth(p.today);
    behind = p.mtd.revenue < expected * 0.85;
  }
  if (urgent.length || (c !== null && c <= -40) || behind) {
    const why = urgent[0] || (c !== null && c <= -40 ? `Sales down ${Math.abs(Math.round(c))}% vs the prior 7 days` : 'Behind the monthly goal');
    return { tone: 'no', label: urgent.length > 1 ? `${urgent.length} urgent` : 'Needs attention', why };
  }
  if (c !== null && c <= -20) return { tone: 'warn', label: 'Watch', why: `Sales down ${Math.abs(Math.round(c))}% vs the prior 7 days` };
  return { tone: 'ok', label: 'On track' };
}

function ShopCard({ w, p, tasks, pb }: { w: Workspace; p?: Pulse; tasks: number; pb?: { pct: number; phase: string; n: number; overdue: number } }) {
  const h = health(p);
  const ok = p && !p.error;
  const goal = p?.targets?.gmv_goal;
  const pctOfGoal = goal && ok ? Math.min(100, (p!.mtd.revenue / goal) * 100) : 0;
  const expectedPct = ok ? (Number(p!.today.slice(8, 10)) / daysInMonth(p!.today)) * 100 : 0;
  const c7 = ok ? change(p!.last7.revenue, p!.prev7.revenue) : null;
  const rt = p?.targets?.roas_target;
  return (
    <Link href={`/w/${w.id}`} className="card card-link shop-card">
      {/* Name gets the full width; the health badge sits on its own line so nothing gets cut off. */}
      <div className="row" style={{ minWidth: 0, gap: 12 }}>
        <ShopMark name={w.name} logo={w.logo_url} />
        <div style={{ minWidth: 0 }} className="grow">
          <h3 className="trunc" style={{ fontSize: 16, fontWeight: 800, letterSpacing: '-0.02em' }} title={w.name}>{w.name}</h3>
          <div className="row" style={{ gap: 8, marginTop: 4, minWidth: 0 }}>
            <span title={h.why} className={cls('badge', h.tone === 'ok' ? 'ok' : h.tone === 'no' ? 'no' : h.tone === 'warn' ? 'warn' : '')} style={{ flex: 'none' }}>{h.label}</span>
            <span className="small dim trunc">{pb ? <>Phase {pb.n} · {pb.phase} · <b style={{ color: 'var(--text)' }}>{Math.round(pb.pct * 100)}%</b>{pb.overdue ? <span className="down"> · {pb.overdue} overdue</span> : null}</> : 'Playbook not started'}</span>
          </div>
        </div>
      </div>
      {!p ? (
        <div className="stack mt16" style={{ gap: 10 }}><Skeleton h={30} w="55%" /><Skeleton h={40} /><Skeleton h={10} /></div>
      ) : p.error ? (
        <div className="alert err mt16"><AlertTriangle className="icon" /><span>{p.error.includes('permission') ? 'TikTok access for this ad account has expired. Reconnect it in Shop settings.' : p.error}</span></div>
      ) : (
        <>
          <div className="row between mt16" style={{ alignItems: 'flex-end' }}>
            <div>
              <div className="small dim">GMV Max revenue · 7 days</div>
              <div className="stat-value" style={{ fontSize: 28, marginTop: 4 }}>{money(p.last7.revenue)}</div>
            </div>
            <div style={{ textAlign: 'right' }}><Delta v={c7} /><div className="small dim" style={{ marginTop: 4 }}>vs prior 7 days</div></div>
          </div>
          <div style={{ margin: '8px -22px 0' }}><Area values={p.spark} height={54} /></div>
          <div style={{ marginTop: 6 }}>
            <div className="row between small" style={{ marginBottom: 8 }}><span className="dim">Month to date</span><span><b>{money(p.mtd.revenue)}</b>{goal ? <span className="dim"> of {money(goal)}</span> : <span className="dim"> · no goal set</span>}</span></div>
            {goal ? <div className="bar"><i style={{ width: pctOfGoal + '%' }} /><b style={{ left: expectedPct + '%' }} title="Where you should be today" /></div> : <div className="bar" />}
          </div>
          <div className="shop-stats">
            <div><div className="small dim">ROAS 7d</div><div className={cls('v', rt ? (p.last7.roas >= rt ? 'up' : 'down') : '')}>{roas(p.last7.roas)}</div></div>
            <div><div className="small dim">Spend 7d</div><div className="v">{money(p.last7.spend)}</div></div>
            <div><div className="small dim">Orders 7d</div><div className="v">{p.last7.orders.toLocaleString()}</div></div>
          </div>
        </>
      )}
    </Link>
  );
}

export default function Home() {
  const { workspaces, isStaff, isAdmin, profile } = useSession();
  const router = useRouter();
  const [pulse, setPulse] = useState<Record<string, Pulse>>({});
  const [tasks, setTasks] = useState<Record<string, number>>({});
  const [pbs, setPbs] = useState<Record<string, { pct: number; phase: string; n: number; overdue: number }>>({});
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!isStaff && workspaces.length) {
      let last: string | null = null;
      try { last = localStorage.getItem('hub:lastWs'); } catch { /* ignore */ }
      router.replace(`/w/${workspaces.find((w) => w.id === last)?.id || workspaces[0].id}`);
    }
  }, [isStaff, workspaces, router]);

  useEffect(() => {
    if (!isStaff) return;
    workspaces.forEach((w) => {
      if (!w.advertiser_id) { setPulse((p) => ({ ...p, [w.id]: { error: 'No TikTok ad account linked yet' } as Pulse })); return; }
      fetch(`/api/gmv/pulse?ws=${w.id}`).then((r) => r.json()).then((j) => setPulse((p) => ({ ...p, [w.id]: j.error ? ({ error: j.error } as Pulse) : j })));
    });
    sb().from('hub_tasks').select('workspace_id').neq('status', 'done').then(({ data }) => {
      const m: Record<string, number> = {};
      (data || []).forEach((t: any) => { if (t.workspace_id) m[t.workspace_id] = (m[t.workspace_id] || 0) + 1; });
      setTasks(m);
    });
    sb().from('hub_playbook_items').select('workspace_id, phase, status, due_date').then(({ data }) => {
      const by: Record<string, any[]> = {};
      (data || []).forEach((x: any) => (by[x.workspace_id] ||= []).push(x));
      const out: Record<string, { pct: number; phase: string; n: number; overdue: number }> = {};
      Object.entries(by).forEach(([k, xs]) => { const s = summarize(xs, opsToday()); out[k] = { pct: s.pct, phase: s.current.short, n: s.current.n, overdue: s.overdue }; });
      setPbs(out);
    });
  }, [isStaff, workspaces, tick]);

  if (!isStaff) {
    return <div className="page"><Empty title={workspaces.length ? 'Opening your shop…' : 'No shop shared with you yet'}>{!workspaces.length && 'Ask your ElevateCarts manager to invite this email address.'}</Empty></div>;
  }

  const vals = Object.values(pulse).filter((p) => p && !p.error);
  const total7 = vals.reduce((a, p) => a + p.last7.revenue, 0);
  const totalPrev7 = vals.reduce((a, p) => a + p.prev7.revenue, 0);
  const spend7 = vals.reduce((a, p) => a + p.last7.spend, 0);
  const mtd = vals.reduce((a, p) => a + p.mtd.revenue, 0);
  const order = { no: 0, warn: 1, ok: 2, dim: 3 } as const;
  const drop = (w: Workspace) => { const p = pulse[w.id]; return p && !p.error ? change(p.last7.revenue, p.prev7.revenue) ?? 0 : 0; };
  const sorted = [...workspaces].sort((a, b) => order[health(pulse[a.id]).tone] - order[health(pulse[b.id]).tone] || drop(a) - drop(b));
  // Greet by the Hub's working clock (US Eastern, same as the header), not whatever the device says.
  const hr = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
  const hello = hr < 5 ? 'Hello' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';

    const sumSeries = (key: 'spark' | 'sparkSpend') => { const arr = vals.filter((p) => p[key]?.length); if (!arr.length) return []; const n = Math.max(...arr.map((p) => p[key]!.length)); return Array.from({ length: n }, (_, i) => arr.reduce((a, p) => a + (p[key]![i] || 0), 0)); };
  // Trend views for the agency cards: last 14 days, all shops added together.
  const today0 = vals.find((p) => p.today)?.today;
  const pts = (arr: number[]) => (today0 ? arr.map((v, i) => ({ date: addDays(today0, -(arr.length - 1 - i)), value: v })) : []);
  const revPts = pts(sumSeries('spark')), spendPts = pts(sumSeries('sparkSpend'));
  const homeSub = `All ${vals.length} shops added together · last 14 days`;
  const revTrend = revPts.length > 1 ? { title: 'GMV Max revenue, all shops', format: 'money' as const, points: revPts, total: { label: '14-day total', value: revPts.reduce((a, p) => a + p.value, 0) }, overlay: { label: 'Ad spend', points: spendPts }, sub: homeSub } : null;
  const spendTrend = spendPts.length > 1 ? { title: 'Ad spend, all shops', format: 'money' as const, goodWhenUp: false, points: spendPts, total: { label: '14-day total', value: spendPts.reduce((a, p) => a + p.value, 0) }, sub: homeSub } : null;
  const goalSum = vals.reduce((a, p) => a + Number(p.targets?.gmv_goal || 0), 0);
  const goalMtd = vals.filter((p) => p.targets?.gmv_goal).reduce((a, p) => a + p.mtd.revenue, 0);
  const attention = workspaces.filter((w) => health(pulse[w.id]).tone === 'no').length;
  const loadingAll = workspaces.some((w) => !pulse[w.id]);

  return (
    <div className="page">
      <PageHead title={`${hello},`} highlight={profile?.name ? profile.name.split(' ')[0] : 'team'} sub={`${workspaces.length} shops. The ones that need attention are listed first.`}>
        <button className="btn" onClick={() => { setPulse({}); setTick(tick + 1); }}><RefreshCw className="icon" />Refresh</button>
        {isAdmin && <Link href="/admin" className="btn btn-primary"><Plus className="icon" />Add shop</Link>}
      </PageHead>

      <div className="grid g4 stats-m2">
        <Stat night label={<>GMV Max revenue<span className="hide-sm"> · 7 days</span></>} icon={TrendingUp} value={money(total7)} delta={change(total7, totalPrev7)} foot={`across ${vals.length} shops`} spark={sumSeries('spark')} trend={revTrend} />
        <Stat label="Ad spend · 7 days" icon={Wallet} value={money(spend7)} foot={<>Blended <b style={{ color: 'var(--text)' }}>{roas(spend7 ? total7 / spend7 : 0)}</b> ROAS</>} spark={sumSeries('sparkSpend')} sparkColor="#111114" trend={spendTrend} />
        <div className="card stat">
          <div className="stat-label"><span>Month to date</span><span className="chip-icon sm"><CalendarRange className="icon" /></span></div>
          <div className="stat-value">{money(mtd)}</div>
          <div className="stat-foot">{goalSum ? <>{Math.round((goalMtd / goalSum) * 100)}% of {money(goalSum)} in goals</> : 'No monthly goals set yet'}</div>
          {goalSum > 0 && <div className="bar" style={{ marginTop: 'auto' }}><i style={{ width: Math.min(100, (goalMtd / goalSum) * 100) + '%' }} /></div>}
        </div>
        <div className="card stat">
          <div className="stat-label"><span>Shop health</span><span className="chip-icon sm"><AlertTriangle className="icon" /></span></div>
          <div className="stat-value">{loadingAll ? '…' : attention ? <span className="down">{attention}</span> : <span className="up">All clear</span>}</div>
          <div className="stat-foot">{attention ? `of ${workspaces.length} shops need attention` : `${workspaces.length} shops checked`}</div>
          <div className="row wrap hide-sm" style={{ marginTop: 'auto', gap: 6 }}>
            {workspaces.map((w) => { const h = health(pulse[w.id]); return <span key={w.id} className="badge plain" title={h.why || h.label} style={{ gap: 6 }}><span className={cls('dot', h.tone)} />{w.name.split(' ')[0]}</span>; })}
          </div>
        </div>
      </div>

      <div className="row between" style={{ margin: '30px 0 14px' }}>
        <h2 style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.03em' }}>Your shops</h2>
        <span className="small dim hide-sm">Pacing marker shows where each shop should be today</span>
      </div>
      {workspaces.length === 0 ? (
        <Card><Empty icon={Store} title="No shops yet" action={isAdmin ? <Link href="/admin" className="btn btn-primary">Add your first shop<ArrowRight className="icon" /></Link> : null}>Shops you are assigned to will show up here.</Empty></Card>
      ) : (
        <div className="grid g3">{sorted.map((w) => <ShopCard key={w.id} w={w} p={pulse[w.id]} tasks={tasks[w.id] || 0} pb={pbs[w.id]} />)}</div>
      )}
    </div>
  );
}
