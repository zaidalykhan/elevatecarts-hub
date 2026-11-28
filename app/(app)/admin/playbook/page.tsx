'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Plus, ArrowLeft, EyeOff } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { PageHead } from '@/components/Shell';
import { Card, Empty, Badge } from '@/components/ui';
import { FormModal, type FieldDef } from '@/components/Form';
import { PHASES, LINK_LABEL } from '@/lib/playbook';

const FIELDS: FieldDef[] = [
  { k: 'title', label: 'Step', required: true },
  { k: 'description', label: 'What done looks like', type: 'textarea' },
  { k: 'phase', label: 'Phase', type: 'select', required: true, half: true, options: PHASES.map((p) => ({ v: String(p.n), l: `${p.n}. ${p.name}` })) },
  { k: 'owner_role', label: 'Owner role', half: true, placeholder: 'Ads, Creator outreach…' },
  { k: 'day_offset', label: 'Starts on day', type: 'number', half: true, hint: 'Days after the playbook starts' },
  { k: 'duration_days', label: 'Takes (days)', type: 'number', half: true },
  { k: 'link', label: 'Opens page', type: 'select', half: true, options: Object.entries(LINK_LABEL).map(([v, l]) => ({ v, l })) },
  { k: 'sort', label: 'Order in phase', type: 'number', half: true },
  { k: 'client_visible', label: 'Client can see this step', type: 'checkbox' },
];

export default function PlaybookTemplate() {
  const { isAdmin, toast } = useSession();
  const [rows, setRows] = useState<any[]>([]);
  const [form, setForm] = useState<any | null>(null);
  const load = () => sb().from('hub_playbook_template').select('*').order('phase').order('sort').then(({ data }) => setRows(data || []));
  useEffect(() => { if (isAdmin) load(); }, [isAdmin]);
  if (!isAdmin) return <div className="page"><Empty title="Admins only" /></div>;

  async function save(v: Record<string, any>) {
    const payload = { ...v, phase: Number(v.phase), day_offset: v.day_offset ?? 0, duration_days: v.duration_days ?? 1, sort: v.sort ?? 99 };
    const { error } = form.id ? await sb().from('hub_playbook_template').update(payload).eq('id', form.id) : await sb().from('hub_playbook_template').insert(payload);
    if (error) return error.message;
    toast('Template saved'); setForm(null); load();
  }

  return (
    <div className="page">
      <PageHead kicker="Admin" title="Playbook" highlight="template" sub="New shops start from this. Changing it doesn't touch shops that already started their playbook.">
        <Link href="/admin" className="btn"><ArrowLeft className="icon" />Admin</Link>
        <button className="btn btn-primary" onClick={() => setForm({ phase: '1', client_visible: true, day_offset: 0, duration_days: 1 })}><Plus className="icon" />Add step</button>
      </PageHead>
      <div className="stack">
        {PHASES.map((p) => (
          <Card key={p.n} icon={p.icon} title={`${p.n}. ${p.name}`} sub={`${p.days} · ${p.goal}`}>
            {rows.filter((r) => r.phase === p.n).map((r) => (
              <div key={r.id} className="list-item center" style={{ cursor: 'pointer' }} onClick={() => setForm({ ...r, phase: String(r.phase) })}>
                <span className="num-font dim" style={{ width: 20, fontWeight: 800 }}>{r.sort}</span>
                <div className="grow" style={{ minWidth: 0 }}><div className="li-title">{r.title}{!r.client_visible && <EyeOff className="icon dim" style={{ width: 13, display: 'inline', marginLeft: 6, verticalAlign: '-2px' }} />}</div><div className="li-meta trunc">{r.description}</div></div>
                <Badge plain>{r.owner_role || 'Any'}</Badge>
                <Badge plain>Day {r.day_offset}{r.duration_days > 1 ? `–${r.day_offset + r.duration_days - 1}` : ''}</Badge>
              </div>
            ))}
          </Card>
        ))}
      </div>
      {form && <FormModal title={form.id ? 'Edit template step' : 'Add template step'} fields={FIELDS} initial={form} onClose={() => setForm(null)} onSubmit={save}
        danger={form.id ? { label: 'Delete', onClick: async () => { await sb().from('hub_playbook_template').delete().eq('id', form.id); setForm(null); load(); } } : undefined} />}
    </div>
  );
}
