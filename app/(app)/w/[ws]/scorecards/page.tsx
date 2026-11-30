'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Trophy, Award, Handshake, Ban, Search, ArrowDown, ArrowUp, Info, ExternalLink, UserCheck } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { useGmv } from '@/lib/useGmv';
import { PageHead, CreatorTabs } from '@/components/Shell';
import { Card, Empty, Stat, Avatar, Badge, Skeleton } from '@/components/ui';
import { buildScorecards, adGmvIndex, type Scorecard } from '@/lib/scorecard';
import { stageLabel } from '@/lib/constants';
import { money, compact, cls } from '@/lib/format';
import { opsToday } from '@/lib/dates';

const fx = (v: number) => (v >= 100 ? '100x+' : v.toFixed(1) + 'x');

type F = 'all' | 'retainer' | 'samples' | 'decide';
type K = 'score' | 'gmv' | 'roi' | 'cost' | 'postRate' | 'onTimeRate' | 'gmvPerSample' | 'adGmv';

function GradeChip({ g }: { g: Scorecard['grade'] }) {
  const style: Record<string, React.CSSProperties> = {
    A: { background: 'var(--grad-cta)', color: '#fff', boxShadow: '0 6px 14px -6px rgba(255,10,127,.8)' },
    B: { background: 'var(--ok-soft)', color: 'var(--ok)', border: '1px solid var(--ok-line)' },
    C: { background: 'var(--warn-soft)', color: 'var(--warn)', border: '1px solid var(--warn-line)' },
    D: { background: 'var(--no-soft)', color: 'var(--no)', border: '1px solid var(--accent-line)' },
    New: { background: 'var(--bg-alt)', color: 'var(--text-dim)', border: '1px solid var(--border)', fontSize: 10 },
  };
  return <span className="grade" style={style[g]}>{g}</span>;
}

function Pct({ v }: { v: number | null }) {
  if (v === null) return <span className="dim">—</span>;
  const c = v >= 0.7 ? '#22c55e' : v >= 0.4 ? '#f59e0b' : 'var(--accent)';
  return <span className="row" style={{ gap: 8, justifyContent: 'flex-end' }}><span className="meter"><i style={{ width: v * 100 + '%', background: c }} /></span><b style={{ fontSize: 12, width: 34, textAlign: 'right' }}>{Math.round(v * 100)}%</b></span>;
}

export default function Scorecards({ params }: { params: { ws: string } }) {
  const ws = params.ws;
  const { workspaces } = useSession();
  const shop = workspaces.find((w) => w.id === ws);
  const [raw, setRaw] = useState<{ creators: any[]; samples: any[]; retainers: any[] } | null>(null);
  const [f, setF] = useState<F>('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ k: K; d: 1 | -1 }>({ k: 'score', d: -1 });
  const { data: gmv } = useGmv(ws, '30d', { enabled: !!shop?.advertiser_id });

  useEffect(() => {
    Promise.all([
      sb().from('hub_creators').select('*').eq('workspace_id', ws),
      sb().from('hub_samples').select('creator_id, status, cost, qty, gmv').eq('workspace_id', ws),
      sb().from('hub_retainers').select('id, creator_id, status, hub_payments(*), hub_deliverables(*)').eq('workspace_id', ws),
    ]).then(([c, s, r]) => setRaw({ creators: c.data || [], samples: s.data || [], retainers: r.data || [] }));
  }, [ws]);

  const cards = useMemo(() => raw ? buildScorecards(raw.creators, raw.samples, raw.retainers, gmv?.report && !gmv.partial ? adGmvIndex(gmv.report.creatives) : {}, opsToday()) : [], [raw, gmv]);
  const list = useMemo(() => {
    const ql = q.toLowerCase().replace('@', '');
    return cards
      .filter((c) => f === 'all' || (f === 'retainer' ? c.retainerPaid > 0 || c.stage === 'retainer' : f === 'samples' ? c.samplesShipped > 0 && c.retainerPaid === 0 : ['Renew', "Don't renew", 'Offer a retainer', 'Stop samples', 'Fix delivery'].includes(c.verdict.label)))
      .filter((c) => !ql || c.handle.toLowerCase().includes(ql) || (c.owner || '').toLowerCase().includes(ql))
      .sort((a, b) => (((a[sort.k] ?? -1) as number) > ((b[sort.k] ?? -1) as number) ? sort.d : -sort.d));
  }, [cards, f, q, sort]);

  const rated = cards.filter((c) => c.grade !== 'New');
  const totalCost = rated.reduce((a, c) => a + c.cost, 0), totalGmv = rated.reduce((a, c) => a + c.gmv, 0);
  const top = [...rated].sort((a, b) => b.score - a.score)[0];
  const offer = cards.filter((c) => c.verdict.label === 'Offer a retainer').length;
  const waste = cards.filter((c) => ['Stop samples', "Don't renew"].includes(c.verdict.label));
  const wasteCost = waste.reduce((a, c) => a + c.cost, 0);
  const podium = [...rated].sort((a, b) => b.score - a.score).slice(0, 3);

  const Th = ({ k, children, title }: { k: K; children: React.ReactNode; title?: string }) => (
    <th className={cls('num sortable', sort.k === k && 'sorted')} title={title} onClick={() => setSort({ k, d: sort.k === k ? (sort.d === 1 ? -1 : 1) : -1 })}>
      {children}{sort.k === k && (sort.d === -1 ? <ArrowDown className="icon" style={{ width: 12, display: 'inline', verticalAlign: '-2px' }} /> : <ArrowUp className="icon" style={{ width: 12, display: 'inline', verticalAlign: '-2px' }} />)}
    </th>
  );

  return (
    <div className="page">
      <CreatorTabs ws={ws} />
      <PageHead kicker="Creators" title="Creator" highlight="scorecards" sub="Who sells, who delivers on time, and who's worth a retainer. Built from samples, retainers and GMV Max.">
        <div className="input-icon"><Search className="icon" /><input className="input" style={{ width: 220 }} placeholder="Search creator or owner" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </PageHead>

      {!raw ? <Skeleton h={300} /> : cards.length === 0 ? (
        <Card><Empty icon={Trophy} title="No creators to score yet" action={<Link className="btn btn-primary" href={`/w/${ws}/creators`}>Add creators</Link>}>Scorecards fill in as you log samples and retainers.</Empty></Card>
      ) : (
        <>
          <div className="grid g4">
            <Stat night icon={Trophy} label="Return on creator spend" value={totalCost ? (totalGmv / totalCost).toFixed(1) + 'x' : '—'} foot={`${money(totalGmv)} GMV on ${money(totalCost)} samples and retainers`} />
            <Stat icon={Award} label="Top creator" value={<span style={{ fontSize: 22 }}>{top ? '@' + top.handle : '—'}</span>} foot={top ? `Grade ${top.grade} · ${money(top.gmv)} GMV` : 'Not enough data yet'} />
            <Stat icon={Handshake} label="Worth a retainer" value={offer} tone={offer ? 'ok' : undefined} foot="strong sellers not on retainer yet" />
            <Stat icon={Ban} label="Not paying back" value={waste.length} tone={waste.length ? 'no' : 'ok'} foot={waste.length ? `${money(wasteCost)} spent on them so far` : 'Everyone is earning their keep'} />
          </div>

          {podium.length >= 2 && (
            <div className="grid g3 mt16">
              {podium.map((c, i) => (
                <div key={c.id} className={cls('card podium', i === 0 && 'night-card')}>
                  <div className="row between"><span className="podium-rank">#{i + 1}</span><GradeChip g={c.grade} /></div>
                  <div className="row" style={{ gap: 12, marginTop: 10 }}>
                    <Avatar name={c.handle} size={46} ring={i === 0} />
                    <div style={{ minWidth: 0 }}><div className="trunc" style={{ fontFamily: 'var(--font-head)', fontWeight: 800, fontSize: 17, letterSpacing: '-0.02em' }}>@{c.handle}</div><div className="small dim">{stageLabel(c.stage)}{c.owner ? ' · ' + c.owner : ''}</div></div>
                  </div>
                  <div className="mini-stats" style={{ marginTop: 14 }}>
                    <div><div className="l">GMV</div><div className="v">{money(c.gmv)}</div></div>
                    <div><div className="l">Return</div><div className="v">{c.roi !== null ? fx(c.roi) : '—'}</div></div>
                    <div><div className="l">Score</div><div className="v">{c.score}</div></div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <Card className="mt16">
            <div className="card-head">
              <div className="seg">
                {([['all', 'All'], ['decide', 'Needs a decision'], ['retainer', 'On retainer'], ['samples', 'Samples only']] as [F, string][]).map(([k, l]) => <button key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{l}</button>)}
              </div>
              <span className="small dim row" style={{ gap: 6 }}><Info className="icon" style={{ width: 14 }} />Score = return 50%, post rate 20%, on-time 20%, GMV size 10%</span>
            </div>
            {list.length === 0 ? <Empty icon={UserCheck} title="Nobody in this view" /> : (
              <div className="table-wrap"><table className="t">
                <thead><tr>
                  <th>Creator</th><Th k="score">Grade</Th><Th k="gmv">GMV</Th><Th k="cost" title="Sample product cost plus retainer payments">Cost</Th><Th k="roi">Return</Th>
                  <Th k="gmvPerSample">GMV / sample</Th><Th k="postRate">Post rate</Th><Th k="onTimeRate">On time</Th>
                  <th>Recommendation</th>
                </tr></thead>
                <tbody>{list.map((c) => (
                  <tr key={c.id}>
                    <td><div className="row" style={{ gap: 10 }}><Avatar name={c.handle} /><div style={{ minWidth: 0, maxWidth: 190 }}><div className="cell-main row" style={{ gap: 6 }}>@{c.handle}<a href={`https://www.tiktok.com/@${c.handle}`} target="_blank" rel="noreferrer" className="dim" aria-label="TikTok profile"><ExternalLink className="icon" style={{ width: 12 }} /></a></div><div className="cell-sub trunc">{stageLabel(c.stage)}{c.owner ? ' · ' + c.owner : ''}</div></div></div></td>
                    <td className="num"><span className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>{c.grade !== 'New' && <span className="dim small">{c.score}</span>}<GradeChip g={c.grade} /></span></td>
                    <td className="num" style={{ fontWeight: 600 }}>{money(c.gmv)}{c.adGmv > 0 && <div className="cell-sub" title="From this creator's videos in GMV Max, last 30 days">{money(c.adGmv)} via GMV Max</div>}</td>
                    <td className="num">{c.cost ? money(c.cost) : '—'}{c.retainerPaid > 0 && <div className="cell-sub">{money(c.retainerPaid)} retainer</div>}</td>
                    <td className="num">{c.roi !== null ? <span className={cls('metric-pill', c.roi >= 4 ? 'ok' : c.roi >= 1.5 ? 'mid' : 'no')}>{fx(c.roi)}</span> : <span className="metric-pill none">—</span>}</td>
                    <td className="num">{c.gmvPerSample !== null ? money(c.gmvPerSample) : '—'}<div className="cell-sub">{c.samplesPosted}/{c.samplesShipped} posted</div></td>
                    <td className="num"><Pct v={c.postRate} /></td>
                    <td className="num"><Pct v={c.onTimeRate} />{c.due > 0 && <div className="cell-sub">{c.onTime}/{c.due} videos</div>}</td>
                    <td><Badge tone={c.verdict.tone}>{c.verdict.label}</Badge><div className="cell-sub" style={{ marginTop: 3 }}>{c.verdict.why}</div></td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
