'use client';
import { useEffect, useState } from 'react';
import { Plus, Check, X, ShieldCheck, History, Handshake, Wallet, Package, FileQuestion } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { PageHead, WorkTabs } from '@/components/Shell';
import { Card, Empty, Badge, Skeleton, Modal } from '@/components/ui';
import { FormModal, type FieldDef } from '@/components/Form';
import { money } from '@/lib/format';
import { fmtDate } from '@/lib/dates';

const FIELDS: FieldDef[] = [
  { k: 'kind', label: 'Type', type: 'select', required: true, half: true, options: [{ v: 'budget', l: 'Ad budget' }, { v: 'sample_batch', l: 'Sample batch' }, { v: 'other', l: 'Other' }] },
  { k: 'amount', label: 'Amount ($)', type: 'number', half: true },
  { k: 'title', label: 'What needs approval', required: true, placeholder: 'e.g. Raise GMV Max budget to $600/day for BFCM week' },
  { k: 'details', label: 'Why', type: 'textarea' },
];

export default function ApprovalsPage({ params }: { params: { ws: string } }) {
  const ws = params.ws;
  const { canEdit, toast } = useSession();
  const edit = canEdit(ws);
  const [rows, setRows] = useState<any[] | null>(null);
  const [form, setForm] = useState(false);
  const [decide, setDecide] = useState<{ a: any; status: 'approved' | 'rejected' } | null>(null);
  const [note, setNote] = useState('');

  const load = () => sb().from('hub_approvals').select('*').eq('workspace_id', ws).order('created_at', { ascending: false }).then(({ data }) => setRows(data || []));
  useEffect(() => { load(); }, [ws]); // eslint-disable-line react-hooks/exhaustive-deps

  async function create(v: Record<string, any>) {
    const { data: { user } } = await sb().auth.getUser();
    const { error } = await sb().from('hub_approvals').insert({ ...v, workspace_id: ws, requested_by: user?.id });
    if (error) return error.message;
    toast('Sent for approval'); setForm(false); load();
  }
  async function confirm() {
    if (!decide) return;
    const { error } = await sb().from('hub_approvals').update({ status: decide.status, decision_note: note || null }).eq('id', decide.a.id);
    if (error) { toast(error.message, true); return; }
    toast(decide.status === 'approved' ? 'Approved' : 'Declined');
    setDecide(null); setNote(''); load();
  }

  const pending = (rows || []).filter((a) => a.status === 'pending');
  const done = (rows || []).filter((a) => a.status !== 'pending');

  return (
    <div className="page">
      <WorkTabs ws={ws} />
      <PageHead kicker="Approvals" title="Decisions that need a yes" sub={edit ? 'Retainers and spend the client signs off on before the team goes ahead.' : 'Approve or decline. The team is notified in the Hub.'}>
        {edit && <button className="btn btn-primary" onClick={() => setForm(true)}><Plus className="icon" />Request approval</button>}
      </PageHead>

      <Card icon={ShieldCheck} tone="warn" title="Waiting for a decision" sub={`${pending.length} pending`}>
        {!rows ? <div className="card-pad"><Skeleton h={100} /></div> : pending.length === 0 ? <Empty icon={ShieldCheck} title="Nothing waiting">You're all caught up.</Empty> : pending.map((a) => (
          <div key={a.id} className="list-item">
            <span className="chip-icon">{a.kind === 'retainer' ? <Handshake className="icon" /> : a.kind === 'budget' ? <Wallet className="icon" /> : a.kind === 'sample_batch' ? <Package className="icon" /> : <FileQuestion className="icon" />}</span>
            <div className="grow">
              <div className="brief-title">{a.title}</div>
              <div className="brief-detail">{a.amount ? money(a.amount) + ' · ' : ''}Requested {fmtDate(a.created_at)}</div>
              {a.details && <div className="note-box mt8">{a.details}</div>}
            </div>
            <div className="row">
              <button className="btn btn-sm" onClick={() => setDecide({ a, status: 'rejected' })}><X className="icon" />Decline</button>
              <button className="btn btn-sm btn-primary" onClick={() => setDecide({ a, status: 'approved' })}><Check className="icon" />Approve</button>
            </div>
          </div>
        ))}
      </Card>

      <Card icon={History} title="History" className="mt16">
        {done.length === 0 ? <Empty icon={History} title="No decisions yet" /> : done.map((a) => (
          <div key={a.id} className="list-item center">
            <div className="grow"><div className="brief-title">{a.title}</div><div className="brief-detail">{a.amount ? money(a.amount) + ' · ' : ''}{a.decided_at ? 'Decided ' + fmtDate(a.decided_at) : ''}{a.decision_note ? ' · “' + a.decision_note + '”' : ''}</div></div>
            <Badge tone={a.status === 'approved' ? 'ok' : 'no'}>{a.status === 'approved' ? 'Approved' : 'Declined'}</Badge>
          </div>
        ))}
      </Card>

      {form && <FormModal title="Request approval" fields={FIELDS} initial={{ kind: 'budget' }} onClose={() => setForm(false)} onSubmit={create} submitLabel="Send" />}
      {decide && (
        <Modal title={decide.status === 'approved' ? 'Approve this?' : 'Decline this?'} sub={decide.a.title} onClose={() => setDecide(null)}
          footer={<><button className="btn" onClick={() => setDecide(null)}>Cancel</button><button className={decide.status === 'approved' ? 'btn btn-primary' : 'btn btn-dark'} onClick={confirm}>{decide.status === 'approved' ? 'Approve' : 'Decline'}</button></>}>
          <div className="field"><label>Note for the team (optional)</label><textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        </Modal>
      )}
    </div>
  );
}
