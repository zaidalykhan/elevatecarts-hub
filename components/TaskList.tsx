'use client';
import { useState } from 'react';
import { Circle, CheckCircle2, Clock } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { Badge, Empty } from './ui';
import { FormModal, type FieldDef } from './Form';
import { fmtDate, opsToday } from '@/lib/dates';

export const TASK_FIELDS = (shops?: { v: string; l: string }[]): FieldDef[] => [
  ...(shops ? [{ k: 'workspace_id', label: 'Shop', type: 'select' as const, options: shops }] : []),
  { k: 'title', label: 'Task', required: true },
  { k: 'assignee_name', label: 'Assigned to', half: true, placeholder: 'e.g. Jasir' },
  { k: 'due_date', label: 'Due', type: 'date', half: true },
  { k: 'priority', label: 'Priority', type: 'select', half: true, required: true, options: [{ v: 'high', l: 'High' }, { v: 'normal', l: 'Normal' }, { v: 'low', l: 'Low' }] },
  { k: 'status', label: 'Status', type: 'select', half: true, required: true, options: [{ v: 'todo', l: 'To do' }, { v: 'doing', l: 'In progress' }, { v: 'done', l: 'Done' }] },
  { k: 'description', label: 'Details', type: 'textarea' },
  { k: 'client_visible', label: 'Show to the client as an update', type: 'checkbox' },
];

export function TaskList({ tasks, edit, onChange, showShop, shopNames }: { tasks: any[]; edit: boolean; onChange: () => void; showShop?: boolean; shopNames?: Record<string, string> }) {
  const { toast } = useSession();
  const [form, setForm] = useState<any | null>(null);
  const t = opsToday();

  async function toggle(x: any) {
    const status = x.status === 'done' ? 'todo' : 'done';
    const { error } = await sb().from('hub_tasks').update({ status, completed_at: status === 'done' ? new Date().toISOString() : null }).eq('id', x.id);
    if (error) toast(error.message, true); else onChange();
  }
  async function save(v: Record<string, any>) {
    const patch = { ...v, completed_at: v.status === 'done' ? form.completed_at || new Date().toISOString() : null };
    const { error } = await sb().from('hub_tasks').update(patch).eq('id', form.id);
    if (error) return error.message;
    setForm(null); onChange();
  }

  if (!tasks.length) return <Empty icon={CheckCircle2} title="No tasks here">Add one, or check back when the team has work queued.</Empty>;
  return (
    <>
      {tasks.map((x) => {
        const overdue = x.status !== 'done' && x.due_date && x.due_date < t;
        return (
          <div key={x.id} className="list-item center">
            <button disabled={!edit} onClick={() => toggle(x)} aria-label={x.status === 'done' ? 'Mark not done' : 'Mark done'} style={{ color: x.status === 'done' ? 'var(--ok)' : 'var(--text-dim)' }}>
              {x.status === 'done' ? <CheckCircle2 className="icon" style={{ width: 22, height: 22, color: 'var(--accent)' }} /> : x.status === 'doing' ? <Clock className="icon" style={{ width: 20, height: 20, color: 'var(--warn)' }} /> : <Circle className="icon" style={{ width: 22, height: 22 }} />}
            </button>
            <div className="grow" style={{ minWidth: 0, cursor: edit ? 'pointer' : 'default' }} onClick={() => edit && setForm(x)}>
              <div className="brief-title trunc" style={{ textDecoration: x.status === 'done' ? 'line-through' : undefined, color: x.status === 'done' ? 'var(--text-dim)' : undefined }}>{x.title}</div>
              <div className="brief-detail">
                {showShop && shopNames && x.workspace_id ? shopNames[x.workspace_id] + ' · ' : ''}{x.assignee_name || 'Unassigned'}{x.due_date ? ` · due ${fmtDate(x.due_date)}` : ''}{x.description ? ' · ' + String(x.description).slice(0, 80) : ''}
              </div>
            </div>
            {x.priority === 'high' && x.status !== 'done' && <Badge tone="accent">High</Badge>}
            {overdue && <Badge tone="no">Overdue</Badge>}
            {x.client_visible && edit && <Badge tone="info">Client sees</Badge>}
          </div>
        );
      })}
      {form && <FormModal title="Edit task" fields={TASK_FIELDS()} initial={form} onClose={() => setForm(null)} onSubmit={save}
        danger={{ label: 'Delete', onClick: async () => { await sb().from('hub_tasks').delete().eq('id', form.id); setForm(null); onChange(); } }} />}
    </>
  );
}
