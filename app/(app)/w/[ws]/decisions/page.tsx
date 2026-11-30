'use client';
import { decisionBy, decisionReason } from '@/lib/labels';
import { useEffect, useMemo, useState } from 'react';
import { NotebookPen, Eye, EyeOff, History, CheckCircle2, XCircle, Hourglass } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { PageHead } from '@/components/Shell';
import { Card, Empty, Stat, Skeleton, Badge } from '@/components/ui';
import { VerdictBadge, ImpactLine, actionLabel, ActionIcon } from '@/components/Decisions';
import { ActionModal } from '@/components/ActionModal';
import { money, roas } from '@/lib/format';

type F = 'all' | 'worked' | 'hurt' | 'checking' | 'note';

export default function DecisionsPage({ params }: { params: { ws: string } }) {
  const ws = params.ws;
  const { canEdit, toast } = useSession();
  const edit = canEdit(ws);
  const [rows, setRows] = useState<any[] | null>(null);
  const [f, setF] = useState<F>('all');
  const [note, setNote] = useState(false);

  const load = () => sb().from('hub_decisions').select('*').eq('workspace_id', ws).order('created_at', { ascending: false }).limit(500).then(({ data }) => setRows(data || []));
  useEffect(() => { load(); }, [ws]); // eslint-disable-line react-hooks/exhaustive-deps

  const stats = useMemo(() => {
    const r = (rows || []).filter((d) => d.action !== 'note' && d.api_ok);
    const judged = r.filter((d) => d.verdict && d.verdict !== 'pending');
    return { total: r.length, fromTikTok: r.filter((d) => d.source === 'tiktok').length, worked: judged.filter((d) => d.verdict === 'worked').length, hurt: judged.filter((d) => d.verdict === 'hurt').length, judged: judged.length, checking: r.filter((d) => !d.verdict || d.verdict === 'pending').length };
  }, [rows]);

  const list = (rows || []).filter((d) => f === 'all' || (f === 'note' ? d.action === 'note' : f === 'checking' ? d.action !== 'note' && (!d.verdict || d.verdict === 'pending') : d.verdict === f));

  async function toggleVisible(d: any) {
    const { error } = await sb().from('hub_decisions').update({ client_visible: !d.client_visible }).eq('id', d.id);
    if (error) toast(error.message, true); else { toast(d.client_visible ? 'Hidden from client' : 'Visible to client'); load(); }
  }

  return (
    <div className="page">
      <PageHead kicker="Decision log" title="Every change, and what it did" sub="Each GMV Max change is re-checked 3 and 7 days later against the same number of days before it.">
        {edit && <button className="btn btn-primary" onClick={() => setNote(true)}><NotebookPen className="icon" />Log a manual change</button>}
      </PageHead>

      <div className="grid g4">
        <Stat night icon={History} label="Changes made" value={stats.total} foot={stats.fromTikTok ? `${stats.total - stats.fromTikTok} in the Hub · ${stats.fromTikTok} in TikTok Ads Manager` : 'through the Hub'} />
        <Stat icon={CheckCircle2} label="Worked" value={stats.worked} tone="ok" foot={stats.judged ? `${Math.round((stats.worked / stats.judged) * 100)}% of checked changes` : 'Waiting on first checks'} />
        <Stat icon={XCircle} label="Hurt results" value={stats.hurt} tone={stats.hurt ? 'no' : undefined} foot="worth reversing or learning from" />
        <Stat icon={Hourglass} label="Being checked" value={stats.checking} foot="results land after 3 days" />
      </div>

      <Card className="mt16">
        <div className="card-head">
          <div className="seg">
            {([['all', 'All'], ['worked', 'Worked'], ['hurt', 'Hurt'], ['checking', 'Checking'], ['note', 'Notes']] as [F, string][]).map(([k, l]) => <button key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{l}</button>)}
          </div>
        </div>
        {!rows ? <div className="card-pad stack"><Skeleton h={40} /><Skeleton h={40} /><Skeleton h={40} /></div> : list.length === 0 ? <Empty icon={History} title="Nothing logged yet">Exclude, boost or change a campaign from GMV Max and it shows up here. Changes made in TikTok Ads Manager are added automatically.</Empty> : (
          list.map((d) => (
            <div key={d.id} className="list-item">
              <ActionIcon a={d.action} />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="row wrap" style={{ gap: 8 }}>
                  <span className="brief-title">{d.action === 'tiktok_change' && d.reason ? decisionReason(d.reason) : actionLabel(d.action)}</span>
                  {d.entity_name && <span className="muted trunc" style={{ maxWidth: 420 }}>{d.entity_name}</span>}
                  {d.source === 'tiktok' && <Badge tone="info" plain>From TikTok</Badge>}
                </div>
                <div className="brief-detail">
                  {new Date(d.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · <span title={decisionBy(d.created_by_name).title}>{decisionBy(d.created_by_name).text}</span>
                  {d.params?.budget_from ? ` · budget ${money(d.params.budget_from)} → ${money(d.params.budget)}` : d.params?.budget ? ` · ${money(d.params.budget)} budget` : ''}{d.params?.hours ? ` for ${d.params.hours}h` : ''}{d.params?.roas_bid_from ? ` · target ${d.params.roas_bid_from}x → ${d.params.roas_bid}x` : d.params?.roas_bid ? ` · target ${d.params.roas_bid}x` : ''}
                  {d.before ? ` · before: ${roas(d.before.roas)} ROAS on ${money(d.before.spend)} over ${d.before.days}d` : ''}
                </div>
                {/* TikTok imports: the budget/target change is already shown above, so only show other wording */}
                {d.reason && !(d.source === 'tiktok' && (d.action === 'tiktok_change' || d.params?.budget_from || d.params?.roas_bid_from)) && <div className="note-box mt8">{decisionReason(d.reason)}</div>}
                {d.api_error && <div className="small down mt8">TikTok error: {d.api_error}</div>}
                {d.check_3d && <div className="mt8"><ImpactLine c={d.check_3d} /></div>}
                {d.check_7d && <div className="mt8"><ImpactLine c={d.check_7d} /></div>}
              </div>
              <div className="row">
                <VerdictBadge d={d} />
                {edit && <button className="btn btn-ghost btn-icon btn-sm" title={d.client_visible ? 'Visible to client' : 'Hidden from client'} onClick={() => toggleVisible(d)}>{d.client_visible ? <Eye className="icon" /> : <EyeOff className="icon dim" />}</button>}
              </div>
            </div>
          ))
        )}
      </Card>
      {note && <ActionModal ws={ws} kind="note" days={7} onClose={() => setNote(false)} onDone={load} />}
    </div>
  );
}
