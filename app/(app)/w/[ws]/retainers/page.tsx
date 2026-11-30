'use client';
import { useEffect, useMemo, useState } from 'react';
import { Plus, Check, Send, ExternalLink, Handshake, CalendarClock, AlertTriangle, TrendingUp, Clapperboard, Wallet } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { PageHead } from '@/components/Shell';
import { Card, Empty, Stat, Avatar, Badge, Drawer, DrawerHero, Skeleton, Modal } from '@/components/ui';
import { FormModal, type FieldDef } from '@/components/Form';
import { RETAINER_STATUS, label } from '@/lib/constants';
import { money, num } from '@/lib/format';
import { addDays, fmtDate, opsToday } from '@/lib/dates';

const today = () => opsToday();

function schedule(start: string, end: string | null, period: string, perPeriod: number, fee: number) {
  // Spread deliverables evenly through each month; one payment per month (or per video / one-off).
  const deliverables: { due_date: string }[] = [];
  const payments: { amount: number; due_date: string }[] = [];
  const last = end || addDays(start, period === 'monthly' ? 29 : 13);
  if (period === 'monthly') {
    let cur = start;
    let guard = 0;
    while (cur <= last && guard++ < 24) {
      const monthEnd = addDays(cur, 29) > last ? last : addDays(cur, 29);
      const span = Math.max(1, Math.round((Date.parse(monthEnd) - Date.parse(cur)) / 864e5));
      for (let i = 1; i <= perPeriod; i++) deliverables.push({ due_date: addDays(cur, Math.round((span * i) / perPeriod)) });
      payments.push({ amount: fee, due_date: cur });
      cur = addDays(cur, 30);
    }
  } else {
    const span = Math.max(1, Math.round((Date.parse(last) - Date.parse(start)) / 864e5));
    for (let i = 1; i <= perPeriod; i++) deliverables.push({ due_date: addDays(start, Math.round((span * i) / perPeriod)) });
    if (period === 'per_video') deliverables.forEach((d) => payments.push({ amount: fee, due_date: d.due_date }));
    else payments.push({ amount: fee, due_date: start });
  }
  return { deliverables, payments };
}

export default function RetainersPage({ params }: { params: { ws: string } }) {
  const ws = params.ws;
  const { canEdit, toast } = useSession();
  const edit = canEdit(ws);
  const [rows, setRows] = useState<any[] | null>(null);
  const [creators, setCreators] = useState<any[]>([]);
  const [form, setForm] = useState<any | null>(null);
  const [open, setOpen] = useState<any | null>(null);
  const [filter, setFilter] = useState<'live' | 'all'>('live');

  const load = async () => {
    const [r, c] = await Promise.all([
      sb().from('hub_retainers').select('*, hub_creators(id, handle, name), hub_deliverables(*), hub_payments(*)').eq('workspace_id', ws).order('created_at', { ascending: false }),
      sb().from('hub_creators').select('id, handle').eq('workspace_id', ws).order('handle'),
    ]);
    setRows(r.data || []); setCreators(c.data || []);
  };
  useEffect(() => { load(); }, [ws]); // eslint-disable-line react-hooks/exhaustive-deps

  const t = today();
  const enriched = useMemo(() => (rows || []).map((r) => {
    const ds = r.hub_deliverables || [];
    const ps = r.hub_payments || [];
    const posted = ds.filter((d: any) => d.status === 'posted').length;
    const late = ds.filter((d: any) => d.status === 'due' && d.due_date && d.due_date < t).length;
    const next = ds.filter((d: any) => d.status === 'due').sort((a: any, b: any) => (a.due_date || '').localeCompare(b.due_date || ''))[0];
    const paid = ps.filter((p: any) => p.status === 'paid').reduce((a: number, p: any) => a + Number(p.amount), 0);
    const owedNow = ps.filter((p: any) => p.status !== 'paid' && p.status !== 'cancelled' && p.due_date && p.due_date <= t).reduce((a: number, p: any) => a + Number(p.amount), 0);
    const vidGmv = ds.reduce((a: number, d: any) => a + Number(d.gmv || 0), 0);
    const gmv = Math.max(Number(r.attributed_gmv || 0), vidGmv);
    return { ...r, posted, total: ds.length, late, next, paid, owedNow, gmv, cpv: posted ? paid / posted : null, roi: paid ? gmv / paid : null };
  }), [rows, t]);

  const list = enriched.filter((r) => filter === 'all' || ['active', 'pending_approval', 'draft'].includes(r.status));
  const active = enriched.filter((r) => r.status === 'active');
  const monthly = active.reduce((a, r) => a + (r.period === 'monthly' ? Number(r.fee) : 0), 0);
  const lateCount = active.reduce((a, r) => a + r.late, 0);
  const dueWeek = active.reduce((a, r) => a + (r.hub_deliverables || []).filter((d: any) => d.status === 'due' && d.due_date >= t && d.due_date <= addDays(t, 7)).length, 0);
  const totalPaid = enriched.reduce((a, r) => a + r.paid, 0), totalGmv = enriched.reduce((a, r) => a + r.gmv, 0);

  const FIELDS: FieldDef[] = [
    { k: 'creator_id', label: 'Creator', type: 'select', required: true, options: creators.map((c) => ({ v: c.id, l: '@' + c.handle })), hint: creators.length ? undefined : 'Add the creator on the Creators page first.' },
    { k: 'title', label: 'Deal name', required: true, placeholder: 'e.g. December retainer, 8 videos' },
    { k: 'fee', label: 'Fee ($)', type: 'number', required: true, half: true },
    { k: 'period', label: 'Fee is', type: 'select', required: true, half: true, options: [{ v: 'monthly', l: 'Per month' }, { v: 'per_video', l: 'Per video' }, { v: 'one_off', l: 'One-off' }] },
    { k: 'videos_per_period', label: 'Videos (per month, or total)', type: 'number', required: true, half: true },
    { k: 'payment_terms', label: 'Payment terms', half: true, placeholder: '50% upfront, 50% on delivery' },
    { k: 'start_date', label: 'Start', type: 'date', required: true, half: true },
    { k: 'end_date', label: 'End', type: 'date', half: true },
    { k: 'notes', label: 'Deliverable details', type: 'textarea', placeholder: 'Hooks to use, product focus, usage rights, spark code…' },
    ...(form?.id ? [] : [{ k: 'ask_client', label: 'Send to the client for approval before it starts', type: 'checkbox' as const }]),
  ];

  async function save(v: Record<string, any>) {
    const ask = v.ask_client; delete v.ask_client;
    if (form?.id) {
      const { error } = await sb().from('hub_retainers').update(v).eq('id', form.id);
      if (error) return error.message;
      toast('Saved'); setForm(null); load(); return;
    }
    const status = ask ? 'pending_approval' : 'active';
    const { data: r, error } = await sb().from('hub_retainers').insert({ ...v, workspace_id: ws, status }).select().single();
    if (error) return error.message;
    const s = schedule(v.start_date, v.end_date, v.period, Math.max(0, v.videos_per_period || 0), Number(v.fee || 0));
    if (s.deliverables.length) await sb().from('hub_deliverables').insert(s.deliverables.map((d) => ({ ...d, retainer_id: r.id, workspace_id: ws })));
    if (s.payments.length) await sb().from('hub_payments').insert(s.payments.map((p) => ({ ...p, retainer_id: r.id, workspace_id: ws })));
    await sb().from('hub_creators').update({ stage: 'retainer' }).eq('id', v.creator_id);
    if (ask) {
      const c = creators.find((x) => x.id === v.creator_id);
      const { data: { user } } = await sb().auth.getUser();
      await sb().from('hub_approvals').insert({ workspace_id: ws, kind: 'retainer', ref_id: r.id, title: `Retainer for @${c?.handle}: ${v.title}`, details: `${money(v.fee)} ${v.period === 'monthly' ? 'per month' : v.period === 'per_video' ? 'per video' : 'one-off'}, ${v.videos_per_period} videos. ${v.payment_terms || ''}\n${v.notes || ''}`.trim(), amount: v.fee, requested_by: user?.id });
    }
    toast(ask ? 'Sent to the client for approval' : 'Retainer created with its schedule');
    setForm(null); load();
  }

  return (
    <div className="page">
      <PageHead title="Creator retainers" sub="What each creator owes, what's been posted, what's been paid, and what it returned.">
        <div className="seg"><button className={filter === 'live' ? 'on' : ''} onClick={() => setFilter('live')}>Current</button><button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>All</button></div>
        {edit && <button className="btn btn-primary" onClick={() => setForm({ period: 'monthly', start_date: t, videos_per_period: 4 })}><Plus className="icon" />New retainer</button>}
      </PageHead>

      {rows && rows.length > 0 && <div className="grid g4">
        <Stat night icon={Handshake} label="Active retainers" value={active.length} foot={`${money(monthly)} per month`} />
        <Stat icon={CalendarClock} label="Videos due in 7 days" value={dueWeek} foot="across all creators" />
        <Stat icon={AlertTriangle} label="Late videos" value={lateCount} tone={lateCount ? 'no' : undefined} foot="past due, not posted" />
        <Stat icon={TrendingUp} label="Retainer return" value={totalPaid ? (totalGmv / totalPaid).toFixed(1) + 'x' : '—'} foot={`${money(totalGmv)} GMV on ${money(totalPaid)} paid`} />
      </div>}

      <Card className="mt16">
        {!rows ? <div className="card-pad"><Skeleton h={160} /></div> : list.length === 0 ? <Empty icon={Handshake} title="No retainers yet" action={edit ? <button className="btn btn-primary" onClick={() => setForm({ period: 'monthly', start_date: t, videos_per_period: 4 })}>Create the first one</button> : null}>Set the fee and number of videos once. The app builds the due dates and payment schedule.</Empty> : (
          <div className="table-wrap"><table className="t">
            <thead><tr><th>Creator</th><th>Status</th><th>Delivery</th><th>Next due</th><th className="num">Fee</th><th className="num">Paid</th><th className="num">Cost / video</th><th className="num">GMV</th><th className="num">Return</th></tr></thead>
            <tbody>{list.map((r) => (
              <tr key={r.id} className="clickable" onClick={() => setOpen(r)}>
                <td><div className="row" style={{ gap: 10 }}><Avatar name={r.hub_creators?.handle} /><div style={{ minWidth: 0 }}><div className="cell-main">@{r.hub_creators?.handle || '—'}</div><div className="cell-sub trunc" style={{ maxWidth: 200 }}>{r.title}</div></div></div></td>
                <td><Badge tone={r.status === 'active' ? 'ok' : r.status === 'pending_approval' ? 'warn' : r.status === 'cancelled' ? 'no' : undefined}>{label(RETAINER_STATUS, r.status)}</Badge></td>
                <td style={{ minWidth: 170 }}>
                  <div className="row between small" style={{ whiteSpace: 'nowrap', gap: 8 }}><span><b>{r.posted}</b><span className="dim"> of {r.total} posted</span></span>{r.late > 0 && <span className="down" style={{ fontWeight: 700 }}>{r.late} late</span>}</div>
                  <div className="bar" style={{ height: 6, marginTop: 6 }}><i style={{ width: (r.total ? (r.posted / r.total) * 100 : 0) + '%' }} /></div>
                </td>
                <td>{r.next ? fmtDate(r.next.due_date) : <span className="dim">—</span>}</td>
                <td className="num">{money(r.fee)}<span className="dim small">{r.period === 'monthly' ? '/mo' : r.period === 'per_video' ? '/vid' : ''}</span></td>
                <td className="num">{money(r.paid)}{r.owedNow ? <div className="small down" style={{ fontWeight: 700 }}>{money(r.owedNow)} due</div> : null}</td>
                <td className="num">{r.cpv !== null ? money(r.cpv) : '—'}</td>
                <td className="num">{money(r.gmv)}</td>
                <td className="num">{r.roi !== null ? <span className={`metric-pill ${r.roi >= 3 ? 'ok' : r.roi >= 1 ? 'mid' : 'no'}`}>{r.roi.toFixed(1)}x</span> : <span className="metric-pill none">—</span>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>

      {open && <RetainerDrawer r={open} edit={edit} onClose={() => setOpen(null)} onEdit={() => { setForm(open); setOpen(null); }} onChange={async () => { await load(); }} />}
      {form && <FormModal title={form.id ? 'Edit retainer' : 'New retainer'} sub={form.id ? undefined : 'Due dates and payments are generated from these terms.'} fields={FIELDS} initial={form} onClose={() => setForm(null)} onSubmit={save}
        danger={form.id ? { label: 'Delete', onClick: async () => { await sb().from('hub_retainers').delete().eq('id', form.id); setForm(null); load(); } } : undefined} />}
    </div>
  );
}

function RetainerDrawer({ r, edit, onClose, onEdit, onChange }: { r: any; edit: boolean; onClose: () => void; onEdit: () => void; onChange: () => Promise<void> }) {
  const { toast } = useSession();
  const [ds, setDs] = useState<any[]>(r.hub_deliverables || []);
  const [ps, setPs] = useState<any[]>(r.hub_payments || []);
  const [post, setPost] = useState<any | null>(null);
  const t = today();

  async function refresh() {
    const [d, p] = await Promise.all([
      sb().from('hub_deliverables').select('*').eq('retainer_id', r.id).order('due_date'),
      sb().from('hub_payments').select('*').eq('retainer_id', r.id).order('due_date'),
    ]);
    setDs(d.data || []); setPs(p.data || []); onChange();
  }
  async function markPaid(p: any) {
    const { error } = await sb().from('hub_payments').update({ status: 'paid', paid_at: t }).eq('id', p.id);
    if (error) toast(error.message, true); else { toast('Marked paid'); refresh(); }
  }
  async function addVideo() {
    await sb().from('hub_deliverables').insert({ retainer_id: r.id, workspace_id: r.workspace_id, due_date: addDays(t, 7) });
    refresh();
  }
  async function setStatus(status: string) {
    await sb().from('hub_retainers').update({ status }).eq('id', r.id);
    toast('Updated'); onChange(); onClose();
  }

  return (
    <Drawer onClose={onClose}>
      <DrawerHero title={'@' + (r.hub_creators?.handle || 'creator')} sub={r.title} avatar={<Avatar name={r.hub_creators?.handle} size={52} ring />}
        actions={<>{edit && <button className="btn btn-sm" onClick={onEdit}>Edit</button>}<button className="btn btn-sm" onClick={onClose}>Close</button></>}>
        <div className="mini-stats">
          <div><div className="l">Posted</div><div className="v">{ds.filter((d) => d.status === 'posted').length} / {ds.length}</div></div>
          <div><div className="l">Paid</div><div className="v">{money(ps.filter((p) => p.status === 'paid').reduce((a, p) => a + Number(p.amount), 0))}</div></div>
          <div><div className="l">Video GMV</div><div className="v">{money(ds.reduce((a, d) => a + Number(d.gmv || 0), 0))}</div></div>
        </div>
      </DrawerHero>
      <div className="drawer-body">
        <div className="kv">
          <span className="dim">Status</span><span>{label(RETAINER_STATUS, r.status)}{r.approved_at ? ` · approved ${fmtDate(r.approved_at)}` : ''}</span>
          <span className="dim">Fee</span><span>{money(r.fee)} {r.period === 'monthly' ? 'per month' : r.period === 'per_video' ? 'per video' : 'one-off'}</span>
          <span className="dim">Dates</span><span>{fmtDate(r.start_date, true)} to {r.end_date ? fmtDate(r.end_date, true) : 'ongoing'}</span>
          <span className="dim">Terms</span><span>{r.payment_terms || '—'}</span>
        </div>
        {r.notes && <div className="note-box">{r.notes}</div>}

        <Card icon={Clapperboard} title="Videos" sub={`${ds.filter((d) => d.status === 'posted').length} of ${ds.length} posted`} action={edit ? <button className="btn btn-sm" onClick={addVideo}><Plus className="icon" />Add</button> : null}>
          {ds.length === 0 ? <p className="card-pad small dim">No videos scheduled.</p> : ds.map((d, i) => {
            const late = d.status === 'due' && d.due_date && d.due_date < t;
            return (
              <div key={d.id} className="brief-item">
                <div className="grow">
                  <div className="brief-title">Video {i + 1}{d.video_url && <a href={d.video_url} target="_blank" rel="noreferrer" className="link small" style={{ marginLeft: 8 }}>Open<ExternalLink className="icon" style={{ display: 'inline', width: 12, verticalAlign: '-2px' }} /></a>}</div>
                  <div className="brief-detail">{d.status === 'posted' ? `Posted ${fmtDate(d.posted_at)} · ${money(d.gmv)} GMV · ${num(d.views)} views` : `Due ${fmtDate(d.due_date)}`}</div>
                </div>
                {d.status === 'posted' ? <Badge tone="ok">Posted</Badge> : late ? <Badge tone="no">Late</Badge> : <Badge>Due</Badge>}
                {edit && <button className="btn btn-sm" onClick={() => setPost(d)}>{d.status === 'posted' ? 'Edit' : 'Mark posted'}</button>}
              </div>
            );
          })}
        </Card>

        <Card icon={Wallet} tone="ok" title="Payments" sub={`${money(ps.filter((p) => p.status === 'paid').reduce((a, p) => a + Number(p.amount), 0))} paid`}>
          {ps.length === 0 ? <p className="card-pad small dim">No payments scheduled.</p> : ps.map((p) => {
            const overdue = p.status === 'due' && p.due_date && p.due_date < t;
            return (
              <div key={p.id} className="brief-item">
                <div className="grow"><div className="brief-title">{money(p.amount)}</div><div className="brief-detail">{p.status === 'paid' ? `Paid ${fmtDate(p.paid_at)}` : `Due ${fmtDate(p.due_date)}`}</div></div>
                {p.status === 'paid' ? <Badge tone="ok">Paid</Badge> : overdue ? <Badge tone="no">Overdue</Badge> : <Badge>Due</Badge>}
                {edit && p.status !== 'paid' && <button className="btn btn-sm btn-ok" onClick={() => markPaid(p)}><Check className="icon" />Paid</button>}
              </div>
            );
          })}
        </Card>

        {edit && (
          <div className="row wrap">
            {r.status === 'draft' && <button className="btn" onClick={() => setStatus('active')}><Send className="icon" />Start retainer</button>}
            {r.status === 'active' && <button className="btn" onClick={() => setStatus('completed')}>Mark completed</button>}
            {['active', 'draft', 'pending_approval'].includes(r.status) && <button className="btn btn-danger" onClick={() => setStatus('cancelled')}>Cancel retainer</button>}
          </div>
        )}
      </div>
      {post && <PostModal d={post} onClose={() => setPost(null)} onDone={() => { setPost(null); refresh(); }} />}
    </Drawer>
  );
}

function PostModal({ d, onClose, onDone }: { d: any; onClose: () => void; onDone: () => void }) {
  const { toast } = useSession();
  const [url, setUrl] = useState(d.video_url || '');
  const [date, setDate] = useState(d.posted_at || today());
  const [gmv, setGmv] = useState(String(d.gmv || ''));
  const [views, setViews] = useState(String(d.views || ''));
  async function save(status: 'posted' | 'missed') {
    const { error } = await sb().from('hub_deliverables').update({ status, video_url: url || null, posted_at: status === 'posted' ? date : null, gmv: Number(gmv) || 0, views: Number(views) || 0 }).eq('id', d.id);
    if (error) toast(error.message, true); else onDone();
  }
  return (
    <Modal title="Video posted" onClose={onClose} footer={<><button className="btn btn-danger" style={{ marginRight: 'auto' }} onClick={() => save('missed')}>Mark missed</button><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={() => save('posted')}>Save</button></>}>
      <div className="field"><label>TikTok video link</label><input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.tiktok.com/@creator/video/…" /></div>
      <div className="grid g3">
        <div className="field"><label>Posted on</label><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="field"><label>GMV ($)</label><input className="input" type="number" value={gmv} onChange={(e) => setGmv(e.target.value)} /></div>
        <div className="field"><label>Views</label><input className="input" type="number" value={views} onChange={(e) => setViews(e.target.value)} /></div>
      </div>
    </Modal>
  );
}
