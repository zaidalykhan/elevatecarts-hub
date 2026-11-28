'use client';
import { useEffect, useState } from 'react';
import { Plus, Check, BookOpen } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { PageHead } from '@/components/Shell';
import { Card, Empty, Skeleton, Badge } from '@/components/ui';
import { FormModal, type FieldDef } from '@/components/Form';
import { TaskList, TASK_FIELDS } from '@/components/TaskList';
import { addDays, fmtDate, opsToday } from '@/lib/dates';
import { cls } from '@/lib/format';

const today = () => opsToday();
const monday = (d: string) => { const dow = new Date(d + 'T00:00:00Z').getUTCDay(); return addDays(d, dow === 0 ? -6 : 1 - dow); };

const SOP_FIELDS: FieldDef[] = [
  { k: 'title', label: 'Checklist name', required: true, placeholder: 'e.g. GMV Max daily check' },
  { k: 'cadence', label: 'How often', type: 'select', required: true, half: true, options: [{ v: 'daily', l: 'Every day' }, { v: 'weekly', l: 'Every week' }, { v: 'as_needed', l: 'Reference only' }] },
  { k: 'role_name', label: 'Who does it', half: true, placeholder: 'e.g. Ads, Creator outreach' },
  { k: 'items_text', label: 'Steps (one per line)', type: 'textarea', required: true },
  { k: 'body', label: 'Notes / how-to', type: 'textarea' },
];

export default function TasksPage({ params }: { params: { ws: string } }) {
  const ws = params.ws;
  const { canEdit, isStaff, isAdmin, profile, toast } = useSession();
  const edit = canEdit(ws);
  const [tasks, setTasks] = useState<any[] | null>(null);
  const [sops, setSops] = useState<any[]>([]);
  const [runs, setRuns] = useState<Record<string, any>>({});
  const [f, setF] = useState<'open' | 'mine' | 'done'>('open');
  const [form, setForm] = useState<any | null>(null);
  const [sopForm, setSopForm] = useState<any | null>(null);
  const t = today();

  const load = async () => {
    const qs: any[] = [sb().from('hub_tasks').select('*').eq('workspace_id', ws).order('status').order('due_date', { ascending: true, nullsFirst: false }).limit(500)];
    if (isStaff) {
      qs.push(sb().from('hub_sops').select('*').or(`workspace_id.is.null,workspace_id.eq.${ws}`).order('cadence').order('title'));
      qs.push(sb().from('hub_checklist_runs').select('*').eq('workspace_id', ws).in('run_date', [t, monday(t)]));
    }
    const [a, b, c] = await Promise.all(qs);
    setTasks(a.data || []);
    if (b) setSops(b.data || []);
    if (c) { const m: Record<string, any> = {}; (c.data || []).forEach((r: any) => (m[r.sop_id + ':' + r.run_date] = r)); setRuns(m); }
  };
  useEffect(() => { load(); }, [ws, isStaff]); // eslint-disable-line react-hooks/exhaustive-deps

  async function tick(sop: any, idx: number) {
    if (!edit) return;
    const date = sop.cadence === 'weekly' ? monday(t) : t;
    const key = sop.id + ':' + date;
    const done = { ...(runs[key]?.done || {}) };
    if (done[idx]) delete done[idx]; else done[idx] = profile?.name || profile?.email || 'Team';
    setRuns({ ...runs, [key]: { ...(runs[key] || {}), done } });
    const { error } = await sb().from('hub_checklist_runs').upsert({ sop_id: sop.id, workspace_id: ws, run_date: date, done, updated_at: new Date().toISOString() });
    if (error) { toast(error.message, true); load(); }
  }

  async function addTask(v: Record<string, any>) {
    const { data: { user } } = await sb().auth.getUser();
    const { error } = await sb().from('hub_tasks').insert({ ...v, workspace_id: ws, created_by: user?.id, completed_at: v.status === 'done' ? new Date().toISOString() : null });
    if (error) return error.message;
    toast('Task added'); setForm(null); load();
  }
  async function saveSop(v: Record<string, any>) {
    const items = String(v.items_text || '').split('\n').map((s) => s.replace(/^[-*\d.)\s]+/, '').trim()).filter(Boolean);
    const payload = { title: v.title, cadence: v.cadence, role_name: v.role_name, body: v.body, items, workspace_id: sopForm.scope === 'all' ? null : ws };
    const { error } = sopForm.id ? await sb().from('hub_sops').update(payload).eq('id', sopForm.id) : await sb().from('hub_sops').insert(payload);
    if (error) return error.message;
    setSopForm(null); load();
  }

  const me = (profile?.name || '').toLowerCase();
  const list = (tasks || []).filter((x) => f === 'done' ? x.status === 'done' : x.status !== 'done' && (f !== 'mine' || (me && String(x.assignee_name || '').toLowerCase().includes(me.split(' ')[0]))));
  const daily = sops.filter((s) => s.cadence !== 'as_needed');
  const refs = sops.filter((s) => s.cadence === 'as_needed');

  if (!isStaff) {
    return (
      <div className="page">
        <PageHead kicker="Updates" title="What the team is working on" />
        <Card>{!tasks ? <div className="card-pad"><Skeleton h={120} /></div> : <TaskList tasks={tasks} edit={false} onChange={load} />}</Card>
      </div>
    );
  }

  return (
    <div className="page">
      <PageHead kicker="Tasks & SOPs" title="Team work for this shop" sub="Daily checklists reset every day. Weekly ones reset on Monday.">
        {edit && <button className="btn" onClick={() => setSopForm({ cadence: 'daily', scope: 'shop' })}><BookOpen className="icon" />New checklist</button>}
        {edit && <button className="btn btn-primary" onClick={() => setForm({ priority: 'normal', status: 'todo' })}><Plus className="icon" />Add task</button>}
      </PageHead>

      <div className="grid split">
        <Card title="Tasks" action={<div className="seg">{([['open', 'Open'], ['mine', 'Mine'], ['done', 'Done']] as const).map(([k, l]) => <button key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{l}</button>)}</div>}>
          {!tasks ? <div className="card-pad"><Skeleton h={160} /></div> : <TaskList tasks={list} edit={edit} onChange={load} />}
        </Card>

        <div className="stack">
          {daily.length === 0 && <Card pad><Empty title="No checklists yet">Turn your daily routine into a checklist so nothing gets skipped.</Empty></Card>}
          {daily.map((s) => {
            const date = s.cadence === 'weekly' ? monday(t) : t;
            const done = runs[s.id + ':' + date]?.done || {};
            const items: string[] = Array.isArray(s.items) ? s.items : [];
            const n = Object.keys(done).length;
            return (
              <Card key={s.id} title={s.title} sub={`${s.cadence === 'weekly' ? 'Week of ' + fmtDate(date) : 'Today'}${s.role_name ? ' · ' + s.role_name : ''}${s.workspace_id ? '' : ' · all shops'}`}
                action={<div className="row"><Badge tone={n === items.length && items.length ? 'ok' : undefined}>{n}/{items.length}</Badge>{(isAdmin || (edit && s.workspace_id)) && <button className="btn btn-ghost btn-sm" onClick={() => setSopForm({ ...s, items_text: items.join('\n'), scope: s.workspace_id ? 'shop' : 'all' })}>Edit</button>}</div>}>
                {items.map((it, i) => (
                  <button key={i} className="brief-item" style={{ width: '100%', textAlign: 'left', padding: '10px 20px', alignItems: 'center' }} onClick={() => tick(s, i)} disabled={!edit}>
                    <span className={cls('brief-icon')} style={{ width: 22, height: 22, borderRadius: 6, border: '1.5px solid ' + (done[i] ? 'var(--ok)' : 'var(--border-strong)'), background: done[i] ? 'var(--ok)' : 'transparent', color: '#fff' }}>{done[i] && <Check className="icon" style={{ width: 14 }} />}</span>
                    <span className="grow" style={{ color: done[i] ? 'var(--text-dim)' : undefined }}>{it}</span>
                    {done[i] && <span className="small dim">{done[i]}</span>}
                  </button>
                ))}
              </Card>
            );
          })}
          {refs.length > 0 && (
            <Card title="Playbooks">
              {refs.map((s) => <div key={s.id} className="brief-item"><div className="grow"><div className="brief-title">{s.title}</div><div className="brief-detail" style={{ whiteSpace: 'pre-wrap' }}>{s.body || (s.items || []).join(' · ')}</div></div></div>)}
            </Card>
          )}
        </div>
      </div>

      {form && <FormModal title="Add task" fields={TASK_FIELDS()} initial={form} onClose={() => setForm(null)} onSubmit={addTask} />}
      {sopForm && <FormModal title={sopForm.id ? 'Edit checklist' : 'New checklist'}
        fields={[...SOP_FIELDS, ...(isAdmin ? [{ k: 'scope', label: 'Applies to', type: 'select' as const, required: true, options: [{ v: 'shop', l: 'This shop only' }, { v: 'all', l: 'Every shop' }] }] : [])]}
        initial={sopForm} onClose={() => setSopForm(null)} onSubmit={saveSop}
        danger={sopForm.id ? { label: 'Delete', onClick: async () => { await sb().from('hub_sops').delete().eq('id', sopForm.id); setSopForm(null); load(); } } : undefined} />}
    </div>
  );
}
