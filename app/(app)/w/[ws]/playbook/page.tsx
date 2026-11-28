'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Check, ArrowRight, Plus, Map as MapIcon, Flag, CalendarDays, AlertTriangle, ListChecks, EyeOff, Rocket } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { PageHead } from '@/components/Shell';
import { Card, Empty, Badge, Ring, Avatar, Skeleton, Modal } from '@/components/ui';
import { FormModal } from '@/components/Form';
import { PHASES, LINK_LABEL, linkHref, summarize, type PlaybookItem } from '@/lib/playbook';
import { cls } from '@/lib/format';
import { daysBetween, fmtDate, opsToday } from '@/lib/dates';

export default function PlaybookPage({ params }: { params: { ws: string } }) {
  const ws = params.ws;
  const { canEdit, isStaff, workspaces, profile, toast, reload } = useSession();
  const edit = canEdit(ws);
  const shop = workspaces.find((w) => w.id === ws) as any;
  const [items, setItems] = useState<PlaybookItem[] | null>(null);
  const [startedAt, setStartedAt] = useState<string | null>(null);
  const [open, setOpen] = useState<PlaybookItem | null>(null);
  const [adding, setAdding] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const today = opsToday();

  const load = async () => {
    const [{ data }, w] = await Promise.all([
      sb().from('hub_playbook_items').select('*').eq('workspace_id', ws).order('phase').order('sort'),
      sb().from('hub_workspaces').select('playbook_started_at').eq('id', ws).maybeSingle(),
    ]);
    setItems((data || []) as PlaybookItem[]);
    setStartedAt((w.data as any)?.playbook_started_at || null);
  };
  useEffect(() => { load(); }, [ws]); // eslint-disable-line react-hooks/exhaustive-deps

  const sum = useMemo(() => summarize(items || [], today), [items, today]);
  const next = (items || []).filter((i) => i.status !== 'done' && i.status !== 'skipped').sort((a, b) => (a.due_date || '9').localeCompare(b.due_date || '9'))[0];
  const dayN = startedAt ? daysBetween(startedAt, today) : 0;

  async function setStatus(it: PlaybookItem, status: PlaybookItem['status']) {
    const patch = { status, done_at: status === 'done' ? new Date().toISOString() : null, done_by_name: status === 'done' ? profile?.name || profile?.email || 'Team' : null };
    setItems((xs) => (xs || []).map((x) => (x.id === it.id ? { ...x, ...patch } : x)));
    const { error } = await sb().from('hub_playbook_items').update(patch).eq('id', it.id);
    if (error) { toast(error.message, true); load(); }
  }
  const toggle = (it: PlaybookItem) => setStatus(it, it.status === 'done' ? 'todo' : 'done');

  if (!shop) return null;

  if (items && items.length === 0) {
    return (
      <div className="page">
        <PageHead kicker="Growth playbook" title={shop.name} highlight="playbook" sub="The same five-phase path every ElevateCarts brand goes through, from kickoff to scaling." />
        <div className="grid split">
          <Card night pad>
            <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
              <span className="chip-icon lg"><MapIcon className="icon" /></span>
              <div>
                <h3 style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.03em' }}>Put {shop.name} on the playbook</h3>
                <p className="muted mt8">{edit ? 'We copy the agency template into this shop with due dates counted from the start date. Every step gets an owner, and the client can follow along in their Hub.' : 'Your ElevateCarts team hasn’t started the playbook for this shop yet.'}</p>
                {edit && <button className="btn btn-primary mt16" onClick={() => setStarting(true)}><Rocket className="icon" />Start the playbook</button>}
              </div>
            </div>
          </Card>
          <Card icon={ListChecks} title="What's in it" sub="Five phases, 34 steps">
            {PHASES.map((p) => (
              <div key={p.n} className="list-item center"><span className="chip-icon sm"><p.icon className="icon" /></span><div className="grow"><div className="li-title">{p.name}</div><div className="li-meta">{p.days} · {p.goal}</div></div></div>
            ))}
          </Card>
        </div>
        {starting && <FormModal title="Start the playbook" sub="Due dates are counted from this day." fields={[{ k: 'start', label: 'Start date', type: 'date', required: true }]} initial={{ start: today }} submitLabel="Start"
          onClose={() => setStarting(false)} onSubmit={async (v) => {
            const { error } = await sb().rpc('hub_start_playbook', { ws, p_start: v.start });
            if (error) return error.message;
            setStarting(false); toast('Playbook started'); load(); reload();
          }} />}
      </div>
    );
  }

  return (
    <div className="page">
      <PageHead kicker={startedAt ? `Day ${dayN + 1} · started ${fmtDate(startedAt, true)}` : 'Growth playbook'} title={shop.name} highlight="playbook"
        sub={items ? (sum.done === sum.total ? 'Every step is done. Keep the weekly rhythm going.' : <>Now in <b>Phase {sum.current.n}: {sum.current.name}</b>. {sum.current.goal}</>) : 'Loading'}>
        <label className="check small"><input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} />Hide finished steps</label>
        {edit && <button className="btn btn-primary" onClick={() => setAdding(sum.current.n)}><Plus className="icon" />Add step</button>}
      </PageHead>

      {!items ? <Skeleton h={220} /> : (
        <>
          <div className="grid g4">
            <div className="card stat night-card" style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
              <div style={{ position: 'relative' }}>
                <Ring value={sum.pct} size={84} stroke={8} />
                <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontFamily: 'var(--font-head)', fontWeight: 800, fontSize: 19 }}>{Math.round(sum.pct * 100)}%</div>
              </div>
              <div><div className="stat-label">Overall progress</div><div className="stat-value" style={{ fontSize: 26, marginTop: 6 }}>{sum.done} / {sum.total}</div><div className="stat-foot">steps done</div></div>
            </div>
            <div className="card stat"><div className="stat-label"><span>Current phase</span><span className="chip-icon sm"><Flag className="icon" /></span></div><div className="stat-value" style={{ fontSize: 22 }}>{sum.current.short}</div><div className="stat-foot">Phase {sum.current.n} of 5 · {Math.round(sum.current.pct * 100)}% done</div></div>
            <div className="card stat"><div className="stat-label"><span>Next up</span><span className="chip-icon sm"><CalendarDays className="icon" /></span></div><div className="li-title" style={{ marginTop: 10, fontSize: 15 }}>{next?.title || 'Nothing left'}</div><div className="stat-foot">{next ? <>{next.owner_name || next.owner_role || 'Unassigned'}{next.due_date ? ` · due ${fmtDate(next.due_date)}` : ''}</> : 'All done'}</div></div>
            <div className="card stat"><div className="stat-label"><span>Overdue</span><span className="chip-icon sm"><AlertTriangle className="icon" /></span></div><div className={cls('stat-value', sum.overdue ? 'down' : 'up')}>{sum.overdue || 'None'}</div><div className="stat-foot">{sum.overdue ? 'steps past their due date' : 'everything is on schedule'}</div></div>
          </div>

          <div className="phase-track mt24">
            {sum.byPhase.map((p) => {
              const state = p.total && p.done === p.total ? 'done' : p.n === sum.current.n ? 'current' : '';
              return (
                <a key={p.n} href={`#phase-${p.n}`} className={cls('phase-node', state)}>
                  <div className="row between"><span className="pn-icon">{state === 'done' ? <Check className="icon" /> : <p.icon className="icon" />}</span><span className="pn-days">{p.done}/{p.total}</span></div>
                  <div><div className="phase-num" style={{ fontSize: 11 }}>Phase {p.n}</div><div className="pn-name">{p.name}</div><div className="pn-days" style={{ marginTop: 2 }}>{p.days}</div></div>
                  <div className="bar"><i style={{ width: p.pct * 100 + '%' }} /></div>
                </a>
              );
            })}
          </div>

          <div className="stack mt24">
            {sum.byPhase.map((p) => {
              const steps = (items || []).filter((i) => i.phase === p.n && (!onlyOpen || (i.status !== 'done' && i.status !== 'skipped')));
              if (!steps.length && onlyOpen) return null;
              return (
                <section key={p.n} id={`phase-${p.n}`} className="card" style={{ scrollMarginTop: 80 }}>
                  <div className="phase-head">
                    <span className={cls('chip-icon lg', p.total > 0 && p.done === p.total && 'ok')}><p.icon className="icon" /></span>
                    <div className="grow"><div className="phase-num">Phase {p.n} · {p.days}</div><h3 style={{ fontSize: 18, fontWeight: 800, letterSpacing: '-0.03em', marginTop: 2 }}>{p.name}</h3><div className="small dim" style={{ marginTop: 2 }}>{p.goal}</div></div>
                    <Ring value={p.pct} size={46} stroke={5} label={`${p.done}/${p.total}`} />
                  </div>
                  {steps.length === 0 ? <p className="card-pad small dim">No steps in this phase.</p> : steps.map((it) => {
                    const overdue = it.status !== 'done' && it.status !== 'skipped' && it.due_date && it.due_date < today;
                    return (
                      <div key={it.id} className={cls('step', it.status)}>
                        <button className={cls('step-check', it.status === 'done' && 'on', it.status === 'doing' && 'doing')} onClick={() => edit && toggle(it)} disabled={!edit} aria-label={it.status === 'done' ? 'Mark not done' : 'Mark done'}>{it.status === 'done' && <Check className="icon" />}</button>
                        <div style={{ minWidth: 0, cursor: edit ? 'pointer' : 'default' }} onClick={() => edit && setOpen(it)}>
                          <div className="step-title">{it.title}{!it.client_visible && isStaff && <EyeOff className="icon dim" style={{ width: 13, display: 'inline', marginLeft: 6, verticalAlign: '-2px' }} />}</div>
                          {it.description && <div className="step-desc">{it.description}</div>}
                          {it.status === 'done' && it.done_by_name && <div className="step-desc" style={{ color: 'var(--ok)' }}>Done by {it.done_by_name}{it.done_at ? ` on ${fmtDate(it.done_at)}` : ''}</div>}
                          {it.notes && <div className="note-box mt8" style={{ fontSize: 12.5 }}>{it.notes}</div>}
                        </div>
                        <div className="step-meta">
                          {it.status === 'doing' && <Badge tone="warn">In progress</Badge>}
                          {it.status === 'skipped' && <Badge plain>Skipped</Badge>}
                          {it.owner_name ? <span className="owner-chip"><Avatar name={it.owner_name} size={20} />{it.owner_name}</span> : <span className="owner-chip none">{it.owner_role || 'Unassigned'}</span>}
                          {it.due_date && it.status !== 'done' && <Badge tone={overdue ? 'no' : undefined}>{overdue ? 'Overdue · ' : ''}{fmtDate(it.due_date)}</Badge>}
                          {it.link && it.status !== 'done' && LINK_LABEL[it.link] && <Link href={linkHref(ws, it.link)} className="btn btn-sm">{LINK_LABEL[it.link]}<ArrowRight className="icon" /></Link>}
                        </div>
                      </div>
                    );
                  })}
                  {edit && <div style={{ padding: '10px 22px 14px' }}><button className="link" onClick={() => setAdding(p.n)}><Plus className="icon" />Add a step to this phase</button></div>}
                </section>
              );
            })}
          </div>
        </>
      )}

      {open && (
        <FormModal title="Edit step" sub={`Phase ${open.phase} · ${PHASES[open.phase - 1]?.name}`} initial={open}
          fields={[
            { k: 'title', label: 'Step', required: true },
            { k: 'description', label: 'What done looks like', type: 'textarea' },
            { k: 'status', label: 'Status', type: 'select', required: true, half: true, options: [{ v: 'todo', l: 'To do' }, { v: 'doing', l: 'In progress' }, { v: 'done', l: 'Done' }, { v: 'skipped', l: 'Skipped (not needed)' }] },
            { k: 'owner_name', label: 'Owner', half: true, placeholder: open.owner_role ? `e.g. the ${open.owner_role}` : 'e.g. Jasir' },
            { k: 'due_date', label: 'Due', type: 'date', half: true },
            { k: 'phase', label: 'Phase', type: 'select', half: true, required: true, options: PHASES.map((p) => ({ v: String(p.n), l: `${p.n}. ${p.name}` })) },
            { k: 'notes', label: 'Notes', type: 'textarea', placeholder: 'Links, blockers, what the client said…' },
            { k: 'client_visible', label: 'Client can see this step', type: 'checkbox' },
          ]}
          onClose={() => setOpen(null)}
          onSubmit={async (v) => {
            const done = v.status === 'done' && open.status !== 'done';
            const patch = { ...v, phase: Number(v.phase), ...(done ? { done_at: new Date().toISOString(), done_by_name: profile?.name || profile?.email } : v.status !== 'done' ? { done_at: null, done_by_name: null } : {}) };
            const { error } = await sb().from('hub_playbook_items').update(patch).eq('id', open.id);
            if (error) return error.message;
            setOpen(null); load();
          }}
          danger={{ label: 'Delete step', onClick: async () => { await sb().from('hub_playbook_items').delete().eq('id', open.id); setOpen(null); load(); } }} />
      )}
      {adding !== null && (
        <FormModal title="Add a step" sub={`Phase ${adding} · ${PHASES[adding - 1]?.name}`} initial={{ phase: String(adding), client_visible: true }}
          fields={[
            { k: 'title', label: 'Step', required: true },
            { k: 'description', label: 'What done looks like', type: 'textarea' },
            { k: 'owner_name', label: 'Owner', half: true },
            { k: 'due_date', label: 'Due', type: 'date', half: true },
            { k: 'phase', label: 'Phase', type: 'select', required: true, options: PHASES.map((p) => ({ v: String(p.n), l: `${p.n}. ${p.name}` })) },
            { k: 'client_visible', label: 'Client can see this step', type: 'checkbox' },
          ]}
          onClose={() => setAdding(null)}
          onSubmit={async (v) => {
            const ph = Number(v.phase);
            const sort = Math.max(0, ...(items || []).filter((i) => i.phase === ph).map((i) => i.sort)) + 1;
            const { error } = await sb().from('hub_playbook_items').insert({ ...v, phase: ph, sort, workspace_id: ws });
            if (error) return error.message;
            setAdding(null); load();
          }} />
      )}
    </div>
  );
}
