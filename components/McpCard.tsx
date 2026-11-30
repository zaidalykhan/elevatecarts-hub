'use client';
import { useEffect, useState } from 'react';
import { Bot, Copy, Trash2 } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { Card } from '@/components/ui';
import { fmtDate } from '@/lib/dates';

type Tok = { id: string; label: string | null; hint: string | null; created_at: string; last_used_at: string | null; revoked_at: string | null };

/** Team only: a private link that lets Claude (or any MCP client) read Hub data with your access. */
export function McpCard() {
  const { toast } = useSession();
  const [toks, setToks] = useState<Tok[] | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const load = () => sb().from('hub_mcp_tokens').select('*').is('revoked_at', null).order('created_at', { ascending: false }).then(({ data }) => setToks((data as Tok[]) || []));
  useEffect(() => { load(); }, []);
  const url = (t: string) => `${window.location.origin}/api/mcp/${t}`;

  async function create() {
    const { data, error } = await sb().rpc('hub_mcp_token_create', { p_label: label || 'Claude' });
    if (error) return toast(error.message, true);
    setFresh(data as string); setLabel(''); load();
  }
  async function revoke(id: string) {
    if (!window.confirm('Revoke this link? Anything using it stops working right away.')) return;
    const { error } = await sb().rpc('hub_mcp_token_revoke', { p_id: id });
    if (error) toast(error.message, true); else { toast('Link revoked'); load(); }
  }
  async function copy(t: string) {
    try { await navigator.clipboard.writeText(url(t)); toast('Link copied'); } catch { window.prompt('Copy this link:', url(t)); }
  }

  return (
    <Card icon={Bot} title="Connect Claude (MCP)" sub="Ask Claude about any shop's GMV Max, P&L, decisions, products and tasks. Read-only, with your access." pad>
      {fresh ? (
        <div className="stack">
          <div className="small"><b>Your connector link</b>. Copy it now; it won&apos;t be shown again. Treat it like a password: anyone with it can read Hub data.</div>
          <div className="row" style={{ gap: 8 }}>
            <input className="input" readOnly value={url(fresh)} onFocus={(e) => e.target.select()} style={{ fontFamily: 'monospace', fontSize: 12 }} />
            <button className="btn btn-primary btn-sm" onClick={() => copy(fresh)}><Copy className="icon" />Copy</button>
          </div>
          <ol className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
            <li>In Claude, open <b>Settings → Connectors</b> and choose <b>Add custom connector</b>.</li>
            <li>Name it &quot;ElevateCarts Hub&quot;, paste the link as the URL, and click Add.</li>
            <li>In a chat, turn the connector on and ask, e.g. &quot;What&apos;s Glo Melanin&apos;s P&amp;L this month?&quot;</li>
          </ol>
          <button className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setFresh(null)}>Done</button>
        </div>
      ) : (
        <div className="row" style={{ gap: 8 }}>
          <input className="input" placeholder="Name, e.g. Claude on my laptop" value={label} onChange={(e) => setLabel(e.target.value)} />
          <button className="btn btn-primary" onClick={create}>Create link</button>
        </div>
      )}
      {toks && toks.length > 0 && (
        <table className="t mt16"><tbody>{toks.map((t) => (
          <tr key={t.id}>
            <td><div className="cell-main">{t.label || 'Link'} <span className="muted">…{t.hint}</span></div>
              <div className="cell-sub">Created {fmtDate(t.created_at.slice(0, 10))} · {t.last_used_at ? `last used ${fmtDate(t.last_used_at.slice(0, 10))}` : 'not used yet'}</div></td>
            <td style={{ width: 40 }}><button className="btn btn-ghost btn-icon btn-sm" aria-label="Revoke" onClick={() => revoke(t.id)}><Trash2 className="icon" /></button></td>
          </tr>
        ))}</tbody></table>
      )}
    </Card>
  );
}
