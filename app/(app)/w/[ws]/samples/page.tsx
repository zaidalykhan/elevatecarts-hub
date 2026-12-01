'use client';
import { useEffect, useMemo, useState } from 'react';
import { Plus, Upload, PackageOpen, Percent, AlertTriangle, TrendingUp, Package } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { PageHead, SampleTabs } from '@/components/Shell';
import { Card, Empty, Stat, Avatar, Badge, Skeleton, Modal } from '@/components/ui';
import { FormModal, parseTable, type FieldDef } from '@/components/Form';
import { SAMPLE_STATUS, label } from '@/lib/constants';
import { money } from '@/lib/format';
import { daysBetween, fmtDate, opsToday } from '@/lib/dates';

const today = () => opsToday();

export default function SamplesPage({ params }: { params: { ws: string } }) {
  const ws = params.ws;
  const { canEdit, toast } = useSession();
  const edit = canEdit(ws);
  const [rows, setRows] = useState<any[] | null>(null);
  const [creators, setCreators] = useState<any[]>([]);
  const [f, setF] = useState<string>('open');
  const [form, setForm] = useState<any | null>(null);
  const [imp, setImp] = useState(false);

  const load = async () => {
    const [s, c] = await Promise.all([
      sb().from('hub_samples').select('*, hub_creators(id, handle)').eq('workspace_id', ws).order('requested_at', { ascending: false }).limit(1000),
      sb().from('hub_creators').select('id, handle').eq('workspace_id', ws).order('handle'),
    ]);
    setRows(s.data || []); setCreators(c.data || []);
  };
  useEffect(() => { load(); }, [ws]); // eslint-disable-line react-hooks/exhaustive-deps

  const t = today();
  const stale = (s: any) => ['shipped', 'delivered'].includes(s.status) && s.shipped_at && daysBetween(s.shipped_at, t) >= 14;
  const list = (rows || []).filter((s) => f === 'all' || (f === 'open' ? ['requested', 'approved', 'shipped', 'delivered'].includes(s.status) : f === 'stale' ? stale(s) : s.status === f));
  const st = useMemo(() => {
    const r = rows || [];
    const shipped = r.filter((s) => ['shipped', 'delivered', 'posted', 'ghosted'].includes(s.status));
    const posted = r.filter((s) => s.status === 'posted');
    const cost = shipped.reduce((a, s) => a + Number(s.cost || 0) * (s.qty || 1), 0);
    const gmv = r.reduce((a, s) => a + Number(s.gmv || 0), 0);
    return { requested: r.filter((s) => s.status === 'requested').length, shipped: shipped.length, postRate: shipped.length ? (posted.length / shipped.length) * 100 : 0, cost, gmv, stale: r.filter(stale).length };
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps

  const FIELDS: FieldDef[] = [
    { k: 'creator_id', label: 'Creator', type: 'select', options: creators.map((c) => ({ v: c.id, l: '@' + c.handle })), half: true },
    { k: 'new_handle', label: 'Or new creator handle', half: true, placeholder: 'adds them to Creators' },
    { k: 'product', label: 'Product', required: true },
    { k: 'qty', label: 'Units', type: 'number', half: true },
    { k: 'cost', label: 'Cost per unit ($)', type: 'number', half: true, hint: 'Product cost plus shipping' },
    { k: 'status', label: 'Status', type: 'select', options: SAMPLE_STATUS, required: true, half: true },
    { k: 'requested_at', label: 'Requested', type: 'date', half: true },
    { k: 'shipped_at', label: 'Shipped', type: 'date', half: true },
    { k: 'tracking', label: 'Tracking', half: true },
    { k: 'video_url', label: 'Video link (once posted)', half: true },
    { k: 'gmv', label: 'GMV from this sample ($)', type: 'number', half: true },
    { k: 'notes', label: 'Notes', type: 'textarea' },
  ];

  async function save(v: Record<string, any>) {
    let creator_id = v.creator_id;
    if (!creator_id && v.new_handle) {
      const handle = String(v.new_handle).replace(/^@/, '');
      const { data, error } = await sb().from('hub_creators').upsert({ workspace_id: ws, handle, stage: 'sample_sent' }, { onConflict: 'workspace_id,handle' }).select().single();
      if (error) return error.message;
      creator_id = data.id;
    }
    delete v.new_handle;
    if (v.status === 'shipped' && !v.shipped_at) v.shipped_at = t;
    const payload = { ...v, creator_id: creator_id || null, workspace_id: ws, qty: v.qty || 1, cost: v.cost || 0, gmv: v.gmv || 0, requested_at: v.requested_at || t };
    const { error } = form?.id ? await sb().from('hub_samples').update(payload).eq('id', form.id) : await sb().from('hub_samples').insert(payload);
    if (error) return error.message;
    if (creator_id && ['shipped', 'delivered'].includes(v.status)) await sb().from('hub_creators').update({ stage: 'sample_sent' }).eq('id', creator_id).in('stage', ['prospect', 'contacted']);
    if (creator_id && v.status === 'posted') await sb().from('hub_creators').update({ stage: 'posted' }).eq('id', creator_id).in('stage', ['prospect', 'contacted', 'sample_sent']);
    toast('Saved'); setForm(null); load();
  }

  async function quick(s: any, status: string) {
    const patch: any = { status };
    if (status === 'shipped' && !s.shipped_at) patch.shipped_at = t;
    setRows((rs) => (rs || []).map((x) => (x.id === s.id ? { ...x, ...patch } : x)));
    const { error } = await sb().from('hub_samples').update(patch).eq('id', s.id);
    if (error) { toast(error.message, true); load(); }
  }

  return (
    <div className="page">
      <SampleTabs ws={ws} />
      <PageHead title="Sample tracker" sub="Who got product, whether they posted, and what it sold.">
        {edit && <button className="btn" onClick={() => setImp(true)}><Upload className="icon" />Import</button>}
        {edit && <button className="btn btn-primary" onClick={() => setForm({ status: 'requested', qty: 1, requested_at: t })}><Plus className="icon" />Add sample</button>}
      </PageHead>

      {rows && rows.length > 0 && <div className="grid g4">
        <Stat night icon={PackageOpen} label="Waiting to ship" value={st.requested} foot="requested, not shipped" />
        <Stat icon={Percent} label="Post rate" value={st.shipped ? st.postRate.toFixed(0) + '%' : '—'} foot={`of ${st.shipped} shipped samples`} />
        <Stat icon={AlertTriangle} label="No post after 14 days" value={st.stale} tone={st.stale ? 'no' : undefined} foot="follow up or mark as no post" />
        <Stat icon={TrendingUp} label="Sample return" value={st.cost ? (st.gmv / st.cost).toFixed(1) + 'x' : '—'} foot={`${money(st.gmv)} GMV on ${money(st.cost)} product`} />
      </div>}

      <Card className="mt16">
        <div className="card-head">
          <div className="seg">
            {[['open', 'Open'], ['stale', 'Needs follow-up'], ['posted', 'Posted'], ['ghosted', 'No post'], ['all', 'All']].map(([k, l]) => <button key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{l}</button>)}
          </div>
        </div>
        {!rows ? <div className="card-pad"><Skeleton h={160} /></div> : list.length === 0 ? <Empty icon={Package} title="No samples here">Add samples as you send them, or import the rows from your sheet.</Empty> : (
          <div className="table-wrap"><table className="t">
            <thead><tr><th>Creator</th><th>Product</th><th>Status</th><th>Requested</th><th>Shipped</th><th className="num">Cost</th><th className="num">GMV</th></tr></thead>
            <tbody>{list.map((s) => (
              <tr key={s.id} className={edit ? 'clickable' : ''} onClick={() => edit && setForm({ ...s })}>
                <td><div className="row" style={{ gap: 10 }}><Avatar name={s.hub_creators?.handle} size={28} /><span className="cell-main">@{s.hub_creators?.handle || '—'}</span>{stale(s) && <Badge tone="no">{daysBetween(s.shipped_at, t)}d, no post</Badge>}</div></td>
                <td><div className="trunc" style={{ maxWidth: 220 }}>{s.product}{s.qty > 1 ? ` ×${s.qty}` : ''}</div></td>
                <td onClick={(e) => e.stopPropagation()}>
                  {edit ? (
                    <select className="select" style={{ height: 30, width: 128, fontSize: 12, borderRadius: 999, fontWeight: 600 }} value={s.status} onChange={(e) => quick(s, e.target.value)}>
                      {SAMPLE_STATUS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
                    </select>
                  ) : <Badge tone={s.status === 'posted' ? 'ok' : s.status === 'ghosted' ? 'no' : undefined}>{label(SAMPLE_STATUS, s.status)}</Badge>}
                </td>
                <td>{fmtDate(s.requested_at)}</td>
                <td>{fmtDate(s.shipped_at) || <span className="dim">—</span>}</td>
                <td className="num">{money(Number(s.cost) * (s.qty || 1))}</td>
                <td className="num">{Number(s.gmv) ? money(s.gmv) : '—'}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>

      {form && <FormModal title={form.id ? 'Edit sample' : 'Add sample'} fields={FIELDS} initial={form} onClose={() => setForm(null)} onSubmit={save}
        danger={form.id ? { label: 'Delete', onClick: async () => { await sb().from('hub_samples').delete().eq('id', form.id); setForm(null); load(); } } : undefined} />}
      {imp && <ImportSamples ws={ws} creators={creators} onClose={() => setImp(false)} onDone={() => { setImp(false); load(); }} />}
    </div>
  );
}

function ImportSamples({ ws, creators, onClose, onDone }: { ws: string; creators: any[]; onClose: () => void; onDone: () => void }) {
  const { toast } = useSession();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const rows = parseTable(text).filter((r) => (r.handle || r.creator) && r.product);
  async function run() {
    setBusy(true);
    const map = new Map(creators.map((c) => [c.handle.toLowerCase(), c.id]));
    const missing = Array.from(new Set(rows.map((r) => (r.handle || r.creator).replace(/^@/, '')).filter((h) => !map.has(h.toLowerCase()))));
    if (missing.length) {
      const { data } = await sb().from('hub_creators').upsert(missing.map((h) => ({ workspace_id: ws, handle: h, stage: 'sample_sent' })), { onConflict: 'workspace_id,handle' }).select('id, handle');
      (data || []).forEach((c: any) => map.set(c.handle.toLowerCase(), c.id));
    }
    const valid = SAMPLE_STATUS.map((s) => s.v);
    const { error } = await sb().from('hub_samples').insert(rows.map((r) => ({
      workspace_id: ws, creator_id: map.get((r.handle || r.creator).replace(/^@/, '').toLowerCase()) || null, product: r.product,
      qty: Number(r.qty || r.units || 1) || 1, cost: Number(String(r.cost || '0').replace(/[^0-9.]/g, '')) || 0,
      status: valid.includes((r.status || '').toLowerCase()) ? r.status.toLowerCase() : 'shipped',
      requested_at: /^\d{4}-\d{2}-\d{2}$/.test(r.requested || r.date || '') ? (r.requested || r.date) : today(),
      shipped_at: /^\d{4}-\d{2}-\d{2}$/.test(r.shipped || '') ? r.shipped : null, tracking: r.tracking || null,
      gmv: Number(String(r.gmv || '0').replace(/[^0-9.]/g, '')) || 0,
    })));
    setBusy(false);
    if (error) toast(error.message, true); else { toast(`${rows.length} samples imported`); onDone(); }
  }
  return (
    <Modal title="Import samples" onClose={onClose} wide footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!rows.length || busy} onClick={run}>{busy ? 'Importing…' : `Import ${rows.length}`}</button></>}>
      <p className="small muted">Paste rows from your sheet with a header row. Columns: handle, product, qty, cost, status, requested (YYYY-MM-DD), shipped, tracking, gmv. New handles are added to Creators.</p>
      <textarea className="textarea" style={{ minHeight: 180, fontFamily: 'var(--mono)', fontSize: 12 }} value={text} onChange={(e) => setText(e.target.value)} />
    </Modal>
  );
}
