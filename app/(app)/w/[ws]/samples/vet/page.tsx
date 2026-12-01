'use client';
import { useEffect, useMemo, useState } from 'react';
import { Check, X, Download, ClipboardPaste, SlidersHorizontal, Copy, ShieldCheck, HelpCircle, Ban, Coins, ExternalLink, RotateCcw } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { PageHead, SampleTabs } from '@/components/Shell';
import { Card, Empty, Stat, Avatar, Badge, Skeleton, Modal } from '@/components/ui';
import { DEFAULT_RULES, type Rules } from '@/lib/vettingRules';
import { fmtDate } from '@/lib/dates';

const usd = (v?: number | null) => v == null ? '—' : '$' + Math.round(v).toLocaleString('en-US');
const k = (v?: number | null) => !v ? '0' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? Math.round(v / 1e3) + 'k' : String(Math.round(v));
const VERDICT: Record<string, { l: string; tone: 'ok' | 'warn' | 'no' }> = { approve: { l: 'Approve', tone: 'ok' }, maybe: { l: 'Check', tone: 'warn' }, skip: { l: 'Skip', tone: 'no' } };

export default function VetPage({ params }: { params: { ws: string } }) {
  const ws = params.ws;
  const { canEdit, isStaff, toast, profile } = useSession();
  const edit = canEdit(ws) && isStaff;
  const [rows, setRows] = useState<any[] | null>(null);
  const [f, setF] = useState('todo');
  const [paste, setPaste] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [rules, setRules] = useState<Rules>(DEFAULT_RULES);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [euka, setEuka] = useState<any | null>(null);
  const [credits, setCredits] = useState<{ connected: boolean; balance?: number | null; error?: string } | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());

  const load = async () => {
    const [v, w, e] = await Promise.all([
      sb().from('hub_sample_vetting').select('*').eq('workspace_id', ws).order('created_at', { ascending: false }).limit(500),
      sb().from('hub_workspaces').select('vetting_rules').eq('id', ws).single(),
      sb().from('hub_integrations_public').select('*').eq('workspace_id', ws).eq('provider', 'euka').maybeSingle(),
    ]);
    setRows(v.data || []); setRules({ ...DEFAULT_RULES, ...((w.data as any)?.vetting_rules || {}) }); setEuka(e.data || null);
  };
  const loadCredits = () => fetch('/api/kalodata/balance').then((r) => r.json()).then(setCredits).catch(() => {});
  useEffect(() => { load(); loadCredits(); }, [ws]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (body: any, label: string) => {
    setBusy(label);
    try {
      const r = await fetch(`/api/samples/vet?ws=${ws}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok || j.error) toast(j.error || 'Could not check these', true);
      else toast(j.added ? `Checked ${j.added} creator${j.added === 1 ? '' : 's'}${j.from_cache ? ` (${j.from_cache} from the last 7 days, free)` : ''}` + (j.message ? '. ' + j.message : '') : j.message || 'Nothing new');
      if (j.added) { setPaste(false); setText(''); setF('todo'); }
      await load(); loadCredits();
    } finally { setBusy(null); }
  };

  const decide = async (ids: string[], decision: 'approved' | 'skipped' | null) => {
    if (!ids.length) return;
    const { error } = await sb().from('hub_sample_vetting').update({ decision, decided_at: decision ? new Date().toISOString() : null, decided_by_name: decision ? profile?.name || profile?.email || null : null, updated_at: new Date().toISOString() }).in('id', ids);
    if (error) return toast(error.message, true);
    if (decision === 'approved') {
      // Add approved creators to this shop's pipeline (skips anyone already there).
      const picked = (rows || []).filter((r) => ids.includes(r.id));
      const { data: have } = await sb().from('hub_creators').select('handle, tiktok_name').eq('workspace_id', ws);
      const known = new Set(((have as any[]) || []).flatMap((c) => [c.handle, c.tiktok_name]).filter(Boolean).map((h: string) => h.replace(/^@/, '').toLowerCase()));
      const fresh = picked.filter((r) => !known.has(r.handle.toLowerCase())).map((r) => ({
        workspace_id: ws, handle: r.handle, name: r.intel?.nickname || null, followers: r.intel?.followers || null, stage: 'sample_sent',
        email: r.intel?.email || null, gmv: r.intel?.revenue || null, videos: r.intel?.videos || null, source: 'sample_vetting',
        notes: `Sample approved ${new Date().toISOString().slice(0, 10)} (vetting: ${r.reasons?.[0] || r.verdict})`,
      }));
      if (fresh.length) { const { error: e2 } = await sb().from('hub_creators').insert(fresh); if (e2) toast('Approved, but could not add to the pipeline: ' + e2.message, true); }
    }
    setSel(new Set());
    await load();
  };

  const saveRules = async (r: Rules) => {
    const { error } = await sb().from('hub_workspaces').update({ vetting_rules: r }).eq('id', ws);
    if (error) return toast(error.message, true);
    setRulesOpen(false); toast('Rules saved. Re-check to apply them to open requests.');
  };

  const all = rows || [];
  const todo = all.filter((r) => !r.decision);
  const list = (f === 'todo' ? todo : f === 'done' ? all.filter((r) => r.decision) : todo.filter((r) => r.verdict === f))
    .sort((a, b) => (a.decision ? 1 : 0) - (b.decision ? 1 : 0) || (b.score || 0) - (a.score || 0));
  const counts = useMemo(() => ({ approve: todo.filter((r) => r.verdict === 'approve').length, maybe: todo.filter((r) => r.verdict === 'maybe').length, skip: todo.filter((r) => r.verdict === 'skip').length }), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const approvedHandles = all.filter((r) => r.decision === 'approved').map((r) => '@' + r.handle);
  const toggle = (id: string) => { const n = new Set(sel); n.has(id) ? n.delete(id) : n.add(id); setSel(n); };

  if (!isStaff) return <div className="page"><Empty title="Team only">Sample vetting is for the ElevateCarts team.</Empty></div>;

  return (
    <div className="page">
      <SampleTabs ws={ws} />
      <PageHead title="Vet sample requests" sub="See each requester's real TikTok Shop sales before you send product. Approve in Seller Center or Euka as usual.">
        {edit && <button className="btn" onClick={() => setRulesOpen(true)}><SlidersHorizontal className="icon" />Rules</button>}
        {edit && euka && <button className="btn" disabled={!!busy} onClick={() => run({ source: 'euka' }, 'euka')}><Download className="icon" />{busy === 'euka' ? 'Pulling…' : 'Pull from Euka'}</button>}
        {edit && <button className="btn btn-primary" onClick={() => setPaste(true)}><ClipboardPaste className="icon" />Paste handles</button>}
      </PageHead>

      {credits && !credits.connected && <Card pad style={{ marginBottom: 16 }}><div className="row" style={{ gap: 10 }}><Coins className="icon" /><div><b>Kalodata isn't connected yet.</b> <span className="dim">Add KALODATA_API_KEY in Vercel (Project → Settings → Environment Variables) and redeploy. Until then nothing can be checked.</span></div></div></Card>}

      <div className="grid g4">
        <Stat icon={ShieldCheck} label="Approve" value={counts.approve} tone={counts.approve ? 'ok' : undefined} foot={`${usd(rules.minSales)}+ sales and ${rules.minVideos}+ videos in 30 days`} />
        <Stat icon={HelpCircle} label="Check by hand" value={counts.maybe} foot="some sales or views, or no record" />
        <Stat icon={Ban} label="Skip" value={counts.skip} foot="little or no selling, or a brand account" />
        <Stat icon={Coins} label="Kalodata credits" value={credits?.balance != null ? credits.balance.toFixed(1) : '—'} foot={euka ? `Euka: ${euka.meta?.brand_name || 'connected'}` : 'about 0.1 credit per new creator'} />
      </div>

      <Card className="mt16">
        <div className="card-head">
          <div className="seg">
            {[['todo', `To decide · ${todo.length}`], ['approve', 'Approve'], ['maybe', 'Check'], ['skip', 'Skip'], ['done', 'Decided']].map(([key, l]) => <button key={key} className={f === key ? 'on' : ''} onClick={() => { setF(key); setSel(new Set()); }}>{l}</button>)}
          </div>
          <div className="row" style={{ gap: 8 }}>
            {edit && sel.size > 0 && <>
              <button className="btn btn-sm" onClick={() => decide(Array.from(sel), 'approved')}><Check className="icon" />Approve {sel.size}</button>
              <button className="btn btn-sm" onClick={() => decide(Array.from(sel), 'skipped')}><X className="icon" />Skip {sel.size}</button>
            </>}
            {f === 'done' && approvedHandles.length > 0 && <button className="btn btn-sm" onClick={() => { navigator.clipboard.writeText(approvedHandles.join('\n')); toast(`Copied ${approvedHandles.length} approved handles`); }}><Copy className="icon" />Copy approved</button>}
          </div>
        </div>
        {!rows ? <div className="card-pad"><Skeleton h={160} /></div> : list.length === 0 ? (
          <Empty icon={ShieldCheck} title={all.length ? 'Nothing here' : 'No requests checked yet'} action={edit && !all.length ? <button className="btn btn-primary" onClick={() => setPaste(true)}><ClipboardPaste className="icon" />Paste handles</button> : undefined}>
            {all.length ? 'Try another filter.' : <>Copy the @handles from the sample requests page in Seller Center{euka ? ', or pull them from Euka' : ''}. Each creator costs about 0.1 Kalodata credit and is reused free for 7 days across every shop.</>}
          </Empty>
        ) : (
          <div className="table-wrap"><table className="t">
            <thead><tr>
              {edit && f !== 'done' && <th style={{ width: 32 }}><input type="checkbox" checked={sel.size > 0 && sel.size === list.length} onChange={(e) => setSel(e.target.checked ? new Set(list.map((r) => r.id)) : new Set())} /></th>}
              <th>Creator</th><th>Verdict</th><th className="num">Sales 30d</th><th className="num hide-md">Videos</th><th className="num hide-md">Views</th><th className="num hide-lg">Followers</th><th className="hide-lg">Why</th><th></th>
            </tr></thead>
            <tbody>{list.map((r) => {
              const i = r.intel || {}; const v = VERDICT[r.verdict] || VERDICT.maybe;
              return (
                <tr key={r.id}>
                  {edit && f !== 'done' && <td><input type="checkbox" checked={sel.has(r.id)} onChange={() => toggle(r.id)} /></td>}
                  <td><div className="row" style={{ gap: 10 }}>
                    <Avatar name={r.handle} size={28} />
                    <div style={{ minWidth: 0 }}>
                      <a className="cell-main" href={`https://www.tiktok.com/@${r.handle}`} target="_blank" rel="noreferrer">@{r.handle} <ExternalLink className="icon" style={{ width: 11, height: 11 }} /></a>
                      <div className="dim" style={{ fontSize: 12 }}>{[i.nickname, r.request?.product, r.source === 'euka' ? 'from Euka' : null].filter(Boolean).join(' · ') || fmtDate(r.created_at)}</div>
                    </div>
                  </div></td>
                  <td><Badge tone={v.tone}>{v.l}</Badge>{r.decision && <div className="dim" style={{ fontSize: 11, marginTop: 4 }}>{r.decision === 'approved' ? 'Approved' : 'Skipped'}{r.decided_by_name ? ` by ${r.decided_by_name.split(' ')[0]}` : ''}</div>}</td>
                  <td className="num">{i.found ? usd(i.revenue) : <span className="dim">—</span>}{i.found && (i.live_revenue || 0) > (i.video_revenue || 0) ? <div className="dim" style={{ fontSize: 11 }}>mostly Live</div> : null}</td>
                  <td className="num hide-md">{i.found ? i.videos : '—'}</td>
                  <td className="num hide-md">{i.found ? k(i.video_views) : '—'}</td>
                  <td className="num hide-lg">{i.found && i.followers ? k(i.followers) : '—'}</td>
                  <td className="hide-lg"><div style={{ maxWidth: 300, fontSize: 13 }}>{(r.reasons || []).join('. ')}</div></td>
                  <td className="num" style={{ whiteSpace: 'nowrap' }}>{edit && (r.decision
                    ? <button className="btn btn-sm btn-ghost" title="Undo" onClick={() => decide([r.id], null)}><RotateCcw className="icon" /></button>
                    : <>
                      <button className="btn btn-sm" title="Approve" onClick={() => decide([r.id], 'approved')}><Check className="icon" /></button>{' '}
                      <button className="btn btn-sm btn-ghost" title="Skip" onClick={() => decide([r.id], 'skipped')}><X className="icon" /></button>
                    </>)}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </Card>

      {paste && (
        <Modal title="Paste sample requests" sub="One @handle per line, or separated by commas. TikTok profile links work too." onClose={() => setPaste(false)}
          footer={<><button className="btn" onClick={() => setPaste(false)}>Cancel</button><button className="btn btn-primary" disabled={!!busy || !text.trim()} onClick={() => run({ handles: text }, 'paste')}>{busy === 'paste' ? 'Checking…' : 'Check creators'}</button></>}>
          <textarea className="textarea" style={{ height: 200, padding: 12 }} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={'@creator_one\n@creator_two\nhttps://www.tiktok.com/@creator_three'} />
          <p className="dim" style={{ fontSize: 12, marginTop: 8 }}>Up to 150 at a time. Creators checked in the last 7 days (by any shop) are free.</p>
        </Modal>
      )}
      {rulesOpen && <RulesModal rules={rules} onClose={() => setRulesOpen(false)} onSave={saveRules} />}
    </div>
  );
}

function RulesModal({ rules, onClose, onSave }: { rules: Rules; onClose: () => void; onSave: (r: Rules) => void }) {
  const [v, setV] = useState(rules);
  const field = (key: keyof Rules, l: string, hint: string) => (
    <div className="field"><label>{l}</label><input className="input" type="number" min={0} value={v[key]} onChange={(e) => setV({ ...v, [key]: Number(e.target.value) || 0 })} /><div className="dim" style={{ fontSize: 12, marginTop: 4 }}>{hint}</div></div>
  );
  return (
    <Modal title="Vetting rules for this shop" sub="Creators already selling this shop's products through GMV Max are always approved." onClose={onClose}
      footer={<><button className="btn" onClick={() => setV(DEFAULT_RULES)}>Reset</button><button className="btn btn-primary" onClick={() => onSave(v)}>Save rules</button></>}>
      <div className="grid g2">
        {field('minSales', 'Approve: sales in 30 days ($)', 'and…')}
        {field('minVideos', 'Approve: videos in 30 days', 'both must be met')}
        {field('maybeSales', 'Check: sales at least ($)', 'otherwise skip')}
        {field('maybeViews', 'Check: video views at least', 'with enough videos')}
      </div>
    </Modal>
  );
}
