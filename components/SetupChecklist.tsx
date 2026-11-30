'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CheckCircle2, Circle, Rocket } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { cls } from '@/lib/format';

type Step = { key: string; label: string; hint: string; href: string; done: boolean };

/** What's still missing for a shop to get full value from the Hub. Hidden once everything is done. */
export function SetupChecklist({ ws, hasTargets }: { ws: string; hasTargets: boolean }) {
  const [steps, setSteps] = useState<Step[] | null>(null);
  useEffect(() => {
    const s = sb();
    const count = (q: any) => q.then((r: any) => r.count || 0);
    Promise.all([
      count(s.from('hub_playbook_items').select('id', { count: 'exact', head: true }).eq('workspace_id', ws)),
      count(s.from('hub_members').select('user_id', { count: 'exact', head: true }).eq('workspace_id', ws).eq('role', 'client')),
      count(s.from('hub_invites').select('id', { count: 'exact', head: true }).eq('workspace_id', ws).eq('role', 'client')),
      count(s.from('hub_members').select('user_id', { count: 'exact', head: true }).eq('workspace_id', ws).eq('role', 'team')),
      count(s.from('hub_invites').select('id', { count: 'exact', head: true }).eq('workspace_id', ws).eq('role', 'team')),
      count(s.from('hub_creators').select('id', { count: 'exact', head: true }).eq('workspace_id', ws)),
      count(s.from('hub_product_costs').select('item_group_id', { count: 'exact', head: true }).eq('workspace_id', ws)),
    ]).then(([pb, cl, clInv, tm, tmInv, cr, costs]) => setSteps([
      { key: 'targets', label: 'Set this month’s targets', hint: 'GMV goal, budget, ROAS and CPO. Pacing and shop health use them.', href: `/w/${ws}/settings`, done: hasTargets },
      { key: 'costs', label: 'Add product costs', hint: 'So profit per product is real.', href: `/w/${ws}/profit`, done: costs > 0 },
      { key: 'team', label: 'Assign a team member', hint: 'Who works on this shop day to day.', href: `/w/${ws}/settings`, done: tm + tmInv > 0 },
      { key: 'creators', label: 'Add creators', hint: 'Paste your sheet or pull them from GMV Max.', href: `/w/${ws}/creators`, done: cr > 0 },
      { key: 'playbook', label: 'Start the growth playbook', hint: 'The 34-step plan with owners and dates.', href: `/w/${ws}/playbook`, done: pb > 0 },
      { key: 'client', label: 'Invite the client', hint: 'They see their numbers, reports and approvals.', href: `/w/${ws}/settings`, done: cl + clInv > 0 },
    ]));
  }, [ws, hasTargets]);

  if (!steps) return null;
  const done = steps.filter((x) => x.done).length;
  if (done === steps.length) return null;
  return (
    <div className="card setup-card">
      <div className="row between" style={{ gap: 12, marginBottom: 12 }}>
        <div className="row" style={{ gap: 10 }}><span className="chip-icon"><Rocket className="icon" /></span>
          <div><b>Finish setting up this shop</b><div className="small dim">{done} of {steps.length} done. Each step makes the brief and reports more useful.</div></div></div>
        <div className="bar" style={{ width: 120 }}><i style={{ width: `${(done / steps.length) * 100}%` }} /></div>
      </div>
      <div className="setup-steps">
        {steps.map((x) => (
          <Link key={x.key} href={x.href} className={cls('setup-step', x.done && 'done')}>
            {x.done ? <CheckCircle2 className="icon up" /> : <Circle className="icon dim" />}
            <div style={{ minWidth: 0 }}><div className="li-title">{x.label}</div>{!x.done && <div className="li-meta">{x.hint}</div>}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
