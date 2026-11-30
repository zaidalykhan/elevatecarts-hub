'use client';
import { shortProduct } from '@/lib/productName';
import { decisionReason } from '@/lib/labels';
import { useEffect, useState } from 'react';
import { RefreshCw, Send, Printer, DollarSign, Wallet, Gauge, ShoppingBag, Receipt, Trophy, Users, History, FileText, Sparkles } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { PageHead } from '@/components/Shell';
import { Card, Empty, Stat, Skeleton, Avatar, Badge } from '@/components/ui';
import { money, roas, num, change } from '@/lib/format';
import { fmtDate } from '@/lib/dates';
import { VerdictBadge, actionLabel } from '@/components/Decisions';

export default function ReportPage({ params }: { params: { ws: string } }) {
  const ws = params.ws;
  const { canEdit, toast, workspaces } = useSession();
  const edit = canEdit(ws);
  const shop = workspaces.find((w) => w.id === ws);
  const [reports, setReports] = useState<any[] | null>(null);
  const [sel, setSel] = useState<any | null>(null);
  const [decisions, setDecisions] = useState<any[]>([]);
  const [busy, setBusy] = useState<'gen' | 'send' | null>(null);

  const load = async () => {
    const { data } = await sb().from('hub_reports').select('*').eq('workspace_id', ws).order('week_start', { ascending: false }).limit(26);
    setReports(data || []);
    setSel((cur: any) => (data || []).find((r) => r.id === cur?.id) || (data || [])[0] || null);
  };
  useEffect(() => { load(); }, [ws]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!sel) return;
    sb().from('hub_decisions').select('*').eq('workspace_id', ws).gte('created_at', sel.data.week_start).lte('created_at', sel.data.week_end + 'T23:59:59').order('created_at', { ascending: false })
      .then(({ data }) => setDecisions(data || []));
  }, [sel, ws]);

  async function generate(email: boolean) {
    setBusy(email ? 'send' : 'gen');
    const r = await fetch('/api/report/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ws, email }) });
    const j = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) { toast(j.error || 'Could not build the report', true); return; }
    if (email) toast(j.emailed?.ok ? 'Report emailed to the client' : `Report saved. Email not sent: ${j.emailed?.error || 'unknown'}`, !j.emailed?.ok);
    else toast('Report updated');
    load();
  }

  const d = sel?.data;
  return (
    <div className="page">
      <PageHead kicker="Weekly report" title={shop?.name || 'Weekly report'} sub={d ? `${fmtDate(d.week_start, true)} to ${fmtDate(d.week_end, true)} · built automatically every Monday` : 'Built automatically every Monday, or on demand.'}>
        {reports && reports.length > 1 && (
          <select className="select" style={{ width: 200 }} value={sel?.id || ''} onChange={(e) => setSel(reports.find((r) => r.id === e.target.value))}>
            {reports.map((r) => <option key={r.id} value={r.id}>Week of {fmtDate(r.week_start, true)}</option>)}
          </select>
        )}
        <button className="btn" onClick={() => window.print()} disabled={!d}><Printer className="icon" />Print / PDF</button>
        {edit && <button className="btn" onClick={() => generate(false)} disabled={!!busy}><RefreshCw className="icon" />{busy === 'gen' ? 'Building…' : 'Build last week'}</button>}
        {edit && <button className="btn btn-primary" onClick={() => generate(true)} disabled={!!busy}><Send className="icon" />{busy === 'send' ? 'Sending…' : 'Email to client'}</button>}
      </PageHead>

      {!reports ? <Skeleton h={300} /> : !d ? (
        <Card><Empty icon={FileText} title="No report yet" action={edit ? <button className="btn btn-primary" onClick={() => generate(false)}>Build last week&apos;s report</button> : null}>The first report is created next Monday.</Empty></Card>
      ) : (
        <div className="stack">
          {sel.summary && <Card night icon={Sparkles} title="The week in one paragraph" sub={sel.sent_at ? `Emailed to the client ${fmtDate(sel.sent_at, true)}` : 'Not emailed yet'} pad><p style={{ fontSize: 16, lineHeight: 1.7, color: 'var(--text)' }}>{shop && sel.summary.startsWith(shop.name + ': ') ? sel.summary.slice(shop.name.length + 2) : sel.summary}</p></Card>}
          <div className="grid g5">
            <Stat icon={DollarSign} label="GMV Max revenue" value={money(d.gmv.revenue)} delta={change(d.gmv.revenue, d.prev.revenue)} foot="vs week before" />
            <Stat icon={Wallet} label="Ad spend" value={money(d.gmv.spend)} delta={change(d.gmv.spend, d.prev.spend)} deltaGoodWhenUp={false} foot="vs week before" />
            <Stat icon={Gauge} label="ROAS" value={roas(d.gmv.roas)} foot={`was ${roas(d.prev.roas)}`} />
            <Stat icon={ShoppingBag} label="Orders" value={num(d.gmv.orders)} delta={change(d.gmv.orders, d.prev.orders)} foot="vs week before" />
            <Stat icon={Receipt} label="Cost per order" value={money(d.gmv.cpo, { cents: true })} foot={`was ${money(d.prev.cpo, { cents: true })}`} />
          </div>
          {(() => {
            const creatorStats: [string, number | string][] = [['Creators added', d.stats.creators_added], ['Selling now', d.stats.active_creators], ['Active retainers', d.stats.active_retainers], ['Retainer videos posted', d.stats.posted], ['Samples shipped', d.stats.samples_shipped], ['Sample cost', money(d.stats.sample_cost || 0)]];
            // The creator section only shows once the shop tracks creators in the Hub; a row of zeros reads as "nothing happened".
            const hasCreatorData = ['creators_added', 'active_creators', 'active_retainers', 'posted', 'samples_shipped'].some((k) => Number(d.stats[k]) > 0);
            const top = (
              <Card icon={Trophy} title="Top videos" sub="By revenue this week">
                {d.top.length === 0 ? <Empty title="No video sales this week" /> : d.top.map((x: any, i: number) => (
                  <div key={i} className="list-item center"><span className="num-font" style={{ width: 18, fontWeight: 800, color: i === 0 ? 'var(--accent)' : 'var(--text-dim)' }}>{i + 1}</span><Avatar name={x.creator || 'V'} /><div className="grow" style={{ minWidth: 0 }}><div className="brief-title trunc">{x.creator || 'Unattributed video'}</div><div className="brief-detail trunc">{shortProduct(x.product)}</div></div><div style={{ textAlign: 'right' }}><b>{money(x.revenue)}</b><div className="small dim">{x.orders} orders · {roas(x.roas)}</div></div></div>
                ))}
              </Card>
            );
            if (!hasCreatorData) return <>{top}{edit && <p className="small dim">The creator program section appears in the report once creators, retainers or samples are tracked for this shop.</p>}</>;
            return (
              <div className="grid g2">
                {top}
                <Card icon={Users} title="Creator program" sub="What the creator team delivered" pad>
                  <div className="grid g2" style={{ gap: 18 }}>
                    {creatorStats.map(([l, v]) => (
                      <div key={l}><div className="small dim">{l}</div><div className="stat-value" style={{ fontSize: 22 }}>{v ?? 0}</div></div>
                    ))}
                  </div>
                </Card>
              </div>
            );
          })()}
          <Card icon={History} title="What we changed" sub={`${decisions.length} logged this week`}>
            {decisions.length === 0 ? <Empty title="No changes logged this week" /> : decisions.map((x) => (
              <div key={x.id} className="brief-item"><div className="grow" style={{ minWidth: 0 }}><div className="brief-title trunc">{actionLabel(x.action)}{x.entity_name ? ': ' + x.entity_name : ''}</div><div className="brief-detail">{fmtDate(x.created_at)}{x.reason ? ' · ' + decisionReason(x.reason) : ''}</div></div><VerdictBadge d={x} /></div>
            ))}
          </Card>
          {d.stats.decisions > 0 && <p className="small dim">Results are measured by comparing the days after each change with the same number of days before it. <Badge tone="ok">Worked</Badge> means ROAS improved by 5% or more.</p>}
        </div>
      )}
    </div>
  );
}
