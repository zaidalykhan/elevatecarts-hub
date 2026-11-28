'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, RefreshCw, ArrowRight } from 'lucide-react';
import { useSession, type Workspace } from '@/lib/session';
import { PageHead } from '@/components/Shell';
import { Card, Empty, Spark, Skeleton } from '@/components/ui';
import { money, roas, change, cls } from '@/lib/format';
import { daysInMonth } from '@/lib/dates';
import { sb } from '@/lib/supabase';

type Pulse = {
  today: string;
  mtd: { spend: number; revenue: number; orders: number; roas: number };
  last7: { spend: number; revenue: number; orders: number; roas: number };
  prev7: { spend: number; revenue: number; orders: number; roas: number };
  yesterday: { spend: number; revenue: number; orders: number; roas: number };
  spark: number[];
  targets: { gmv_goal?: number; roas_target?: number; ad_budget?: number } | null;
  error?: string;
};

function health(p: Pulse | undefined): { tone: 'ok' | 'warn' | 'no' | 'dim'; label: string } {
  if (!p || p.error) return { tone: 'dim', label: p?.error ? 'Not connected' : 'Loading' };
  const rt = p.targets?.roas_target;
  const goal = p.targets?.gmv_goal;
  let score = 0;
  if (rt && p.last7.roas < rt * 0.9) score += 2;
  else if (rt && p.last7.roas < rt) score += 1;
  if (goal) {
    const day = Number(p.today.slice(8, 10));
    const expected = (goal * day) / daysInMonth(p.today);
    if (p.mtd.revenue < expected * 0.85) score += 2;
    else if (p.mtd.revenue < expected * 0.97) score += 1;
  }
  const c = change(p.last7.revenue, p.prev7.revenue);
  if (c !== null && c < -20) score += 1;
  if (!rt && !goal) return { tone: 'dim', label: 'Set targets' };
  return score >= 3 ? { tone: 'no', label: 'Needs attention' } : score >= 1 ? { tone: 'warn', label: 'Watch' } : { tone: 'ok', label: 'On track' };
}

function ShopCard({ w, p, tasks }: { w: Workspace; p?: Pulse; tasks: number }) {
  const h = health(p);
  const goal = p?.targets?.gmv_goal;
  const pctOfGoal = goal && p && !p.error ? Math.min(100, (p.mtd.revenue / goal) * 100) : 0;
  const ok = p && !p.error;
  const expectedPct = ok ? (Number(p.today.slice(8, 10)) / daysInMonth(p.today)) * 100 : 0;
  const c7 = ok ? change(p.last7.revenue, p.prev7.revenue) : null;
  return (
    <Link href={`/w/${w.id}`} className="card" style={{ display: 'block', padding: 20 }}>
      <div className="row between">
        <div className="row" style={{ minWidth: 0 }}>
          <span className={cls('dot', h.tone)} />
          <h3 className="trunc" style={{ fontSize: 16 }}>{w.name}</h3>
        </div>
        <span className={cls('badge', h.tone === 'ok' ? 'ok' : h.tone === 'no' ? 'no' : h.tone === 'warn' ? 'warn' : '')}>{h.label}</span>
      </div>
      {!p ? (
        <div className="stack mt16" style={{ gap: 10 }}><Skeleton h={28} w="50%" /><Skeleton h={8} /><Skeleton h={14} w="70%" /></div>
      ) : p.error ? (
        <p className="small dim mt16">{p.error}</p>
      ) : (
        <>
          <div className="row between mt16" style={{ alignItems: 'flex-end' }}>
            <div>
              <div className="small dim">GMV Max revenue, last 7 days</div>
              <div className="stat-value" style={{ fontSize: 24, marginTop: 4 }}>{money(p.last7.revenue)}</div>
              <div className="small" style={{ marginTop: 2 }}>
                {c7 !== null && <span className={c7 >= 0 ? 'up' : 'down'} style={{ fontWeight: 600 }}>{c7 >= 0 ? '+' : ''}{c7.toFixed(0)}% </span>}
                <span className="dim">vs prior 7 days</span>
              </div>
            </div>
            <Spark values={p.spark} w={110} h={40} />
          </div>
          <div className="mt16">
            <div className="row between small"><span className="dim">Month to date</span><span><b>{money(p.mtd.revenue)}</b>{goal ? <span className="dim"> of {money(goal)}</span> : <span className="dim"> · no goal set</span>}</span></div>
            {goal ? <div className="bar mt8"><i style={{ width: pctOfGoal + '%' }} /><b style={{ left: expectedPct + '%' }} title="Where you should be today" /></div> : null}
          </div>
          <div className="grid g3 mt16" style={{ gap: 8 }}>
            <div><div className="small dim">ROAS 7d</div><div style={{ fontWeight: 700 }} className={p.targets?.roas_target ? (p.last7.roas >= p.targets.roas_target ? 'up' : 'down') : ''}>{roas(p.last7.roas)}</div></div>
            <div><div className="small dim">Spend 7d</div><div style={{ fontWeight: 700 }}>{money(p.last7.spend)}</div></div>
            <div><div className="small dim">Open tasks</div><div style={{ fontWeight: 700 }}>{tasks}</div></div>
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
  const sorted = [...workspaces].sort((a, b) => order[health(pulse[a.id]).tone] - order[health(pulse[b.id]).tone]);
  const hello = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="page">
      <PageHead kicker="All shops" title={`${hello}${profile?.name ? ', ' + profile.name.split(' ')[0] : ''}`} sub="Shops that need attention are listed first.">
        <button className="btn" onClick={() => { setPulse({}); setTick(tick + 1); }}><RefreshCw className="icon" />Refresh</button>
        {isAdmin && <Link href="/admin" className="btn btn-primary"><Plus className="icon" />Add shop</Link>}
      </PageHead>

      <div className="grid g4">
        <div className="card stat hero-card"><div className="stat-label">GMV Max revenue, 7 days</div><div className="stat-value">{money(total7)}</div><div className="stat-foot">{totalPrev7 ? <span className={total7 >= totalPrev7 ? 'up' : 'down'} style={{ fontWeight: 600 }}>{change(total7, totalPrev7)! >= 0 ? '+' : ''}{change(total7, totalPrev7)!.toFixed(0)}%</span> : null} across {vals.length} shops</div></div>
        <div className="card stat"><div className="stat-label">Ad spend, 7 days</div><div className="stat-value">{money(spend7)}</div><div className="stat-foot">Blended {roas(spend7 ? total7 / spend7 : 0)}</div></div>
        <div className="card stat"><div className="stat-label">Month to date</div><div className="stat-value">{money(mtd)}</div><div className="stat-foot">GMV Max revenue</div></div>
        <div className="card stat"><div className="stat-label">Needs attention</div><div className="stat-value down">{workspaces.filter((w) => health(pulse[w.id]).tone === 'no').length}</div><div className="stat-foot">of {workspaces.length} shops</div></div>
      </div>

      {workspaces.length === 0 ? (
        <Card className="mt24"><Empty title="No shops yet" action={isAdmin ? <Link href="/admin" className="btn btn-primary">Add your first shop<ArrowRight className="icon" /></Link> : null}>Shops you are assigned to will show up here.</Empty></Card>
      ) : (
        <div className="grid g3 mt24">{sorted.map((w) => <ShopCard key={w.id} w={w} p={pulse[w.id]} tasks={tasks[w.id] || 0} />)}</div>
      )}
    </div>
  );
}
