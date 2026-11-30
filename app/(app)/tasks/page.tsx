'use client';
import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { PageHead } from '@/components/Shell';
import { Card, Skeleton, Stat } from '@/components/ui';
import { FormModal } from '@/components/Form';
import { TaskList, TASK_FIELDS } from '@/components/TaskList';
import { opsToday } from '@/lib/dates';

export default function MyTasks() {
  const { profile, workspaces, isStaff, toast } = useSession();
  const [rows, setRows] = useState<any[] | null>(null);
  const [who, setWho] = useState<string>('me');
  const [form, setForm] = useState<any | null>(null);
  const load = () => sb().from('hub_tasks').select('*').neq('status', 'done').order('due_date', { ascending: true, nullsFirst: false }).limit(1000).then(({ data }) => setRows(data || []));
  useEffect(() => { if (isStaff) load(); }, [isStaff]);

  const names = useMemo(() => Array.from(new Set((rows || []).map((r) => r.assignee_name).filter(Boolean))).sort(), [rows]);
  const first = (profile?.name || profile?.email || '').split(/[\s@]/)[0].toLowerCase();
  const list = (rows || []).filter((r) => who === 'all' || (who === 'me' ? first && String(r.assignee_name || '').toLowerCase().includes(first) : who === 'none' ? !r.assignee_name : r.assignee_name === who));
  const shopNames = Object.fromEntries(workspaces.map((w) => [w.id, w.name]));
  const t = opsToday();

  async function add(v: Record<string, any>) {
    const { error } = await sb().from('hub_tasks').insert({ ...v, workspace_id: v.workspace_id || null, created_by: profile?.user_id });
    if (error) return error.message;
    toast('Task added'); setForm(null); load();
  }

  return (
    <div className="page">
      <PageHead title="Everything on the team's plate" sub="Open tasks across every shop. Daily checklists live inside each shop.">
        <select className="select" style={{ width: 180 }} value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="me">Assigned to me</option><option value="all">Everyone</option><option value="none">Unassigned</option>
          {names.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <button className="btn btn-primary" onClick={() => setForm({ priority: 'normal', status: 'todo', assignee_name: profile?.name || '' })}><Plus className="icon" />Add task</button>
      </PageHead>
      {rows && rows.length > 0 && <div className="grid g3">
        <Stat label="Open" value={list.length} foot="in this view" />
        <Stat label="Overdue" value={list.filter((x) => x.due_date && x.due_date < t).length} tone={list.some((x) => x.due_date && x.due_date < t) ? 'no' : undefined} foot="past their due date" />
        <Stat label="Due today" value={list.filter((x) => x.due_date === t).length} foot="US Eastern date" />
      </div>}
      <Card className="mt16">{!rows ? <div className="card-pad"><Skeleton h={160} /></div> : <TaskList tasks={list} edit onChange={load} showShop shopNames={shopNames} />}</Card>
      {form && <FormModal title="Add task" fields={TASK_FIELDS([{ v: '', l: 'Agency (no shop)' }, ...workspaces.map((w) => ({ v: w.id, l: w.name }))])} initial={form} onClose={() => setForm(null)} onSubmit={add} />}
    </div>
  );
}
