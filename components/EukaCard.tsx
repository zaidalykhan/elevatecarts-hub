'use client';
import { useEffect, useState } from 'react';
import { Plug } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { Card, Badge } from '@/components/ui';
import { fmtDate } from '@/lib/dates';

// Per-shop Euka OpenAPI key, used to pull sample requests for vetting. The key goes straight to the server.
export function EukaCard({ ws }: { ws: string }) {
  const { isStaff, canEdit, toast } = useSession();
  const [row, setRow] = useState<any | null | undefined>(undefined);
  const [key, setKey] = useState('');
  const [choose, setChoose] = useState<{ id: string; name: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => sb().from('hub_integrations_public').select('*').eq('workspace_id', ws).eq('provider', 'euka').maybeSingle().then(({ data }) => setRow(data || null));
  useEffect(() => { load(); }, [ws]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!isStaff) return null;

  const save = async (brand_id?: string) => {
    setBusy(true);
    const r = await fetch(`/api/integrations/euka?ws=${ws}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, brand_id }) });
    const j = await r.json(); setBusy(false);
    if (j.choose) return setChoose(j.choose);
    if (!r.ok || j.error) return toast(j.error || 'Could not connect', true);
    setKey(''); setChoose(null); toast(`Connected to Euka: ${j.brand.name}`); load();
  };
  const remove = async () => {
    if (!confirm('Disconnect Euka for this shop?')) return;
    await fetch(`/api/integrations/euka?ws=${ws}`, { method: 'DELETE' }); load();
  };

  return (
    <Card icon={Plug} title="Euka (optional)" sub="Pulls this shop's pending sample requests into Samples → Vet requests. Each brand has its own key: Euka → Settings → Integrations → OpenAPI keys." pad>
      {row === undefined ? null : row ? (
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <Badge tone="ok">Connected</Badge><b>{row.meta?.brand_name}</b><span className="dim">key ending {row.hint} · {fmtDate(row.connected_at)}</span>
          {canEdit(ws) && <button className="btn btn-sm btn-ghost" onClick={remove}>Disconnect</button>}
        </div>
      ) : canEdit(ws) ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="row" style={{ gap: 8 }}>
            <input className="input" type="password" autoComplete="off" placeholder="euka_openapi_…" value={key} onChange={(e) => setKey(e.target.value)} />
            <button className="btn btn-primary" disabled={busy || !key.trim()} onClick={() => save()}>{busy ? 'Checking…' : 'Connect'}</button>
          </div>
          {choose && <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}><span className="dim">This key sees several brands. Pick this shop's:</span>{choose.map((b) => <button key={b.id} className="btn btn-sm" onClick={() => save(b.id)}>{b.name}</button>)}</div>}
        </div>
      ) : <span className="dim">Not connected.</span>}
    </Card>
  );
}
