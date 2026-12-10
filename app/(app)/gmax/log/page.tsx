'use client';
import { useEffect, useMemo, useState } from 'react';
import { History, CheckCircle2, XCircle, Hourglass, Rocket } from 'lucide-react';
import { useGmax } from '@/lib/gmax';
import { sb } from '@/lib/supabase';
import { ShopMark } from '@/components/ImageUpload';
import { Card, Empty, Skeleton, Stat } from '@/components/ui';
import { VerdictBadge, ImpactLine, actionLabel, ActionIcon } from '@/components/Decisions';
import { decisionBy, decisionReason } from '@/lib/labels';
import { money, roas, cls } from '@/lib/format';

type F = 'all' | 'worked' | 'hurt' | 'checking' | 'boosts';

export default function LogPage() {
  const { inView, shop } = useGmax();
  const ids = useMemo(() => inView.map((w) => w.id), [inView]);
  const [rows, setRows] = useState<any[] | null>(null);
  const [boosts, setBoosts] = useState<any[]>([]);
  const [f, setF] = useState<F>('all');
  useEffect(() => {
    if (!ids.length) return;
    setRows(null);
    const since = new Date(Date.now() - 60 * 86400000).toISOString();
    sb().from('hub_decisions').select('*').in('workspace_id', ids).gte('created_at', since).neq('action', 'note').order('created_at', { ascending: false }).limit(400).then(({ data }) => setRows(data || []));
    sb().from('hub_video_candidates').select('workspace_id, item_id, creator, product, cover_url, bucket, action, action_at, action_by_name, baseline, outcome').in('workspace_id', ids).not('action', 'is', null).order('action_at', { ascending: false }).limit(100).then(({ data }) => setBoosts(data || []));
  }, [ids.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const name = (id: string) => inView.find((w) => w.id === id);
  const stats = useMemo(() => {
    const r = rows || [];
    const judged = r.filter((d) => d.verdict && d.verdict !== 'pending');
    const fromFinder = boosts.reduce((a, b) => a + Number(b.outcome?.d7?.revenue ?? b.outcome?.d3?.revenue ?? 0), 0);
    return { total: r.length, worked: judged.filter((d) => d.verdict === 'worked').length, hurt: judged.filter((d) => d.verdict === 'hurt').length, judged: judged.length, checking: r.filter((d) => !d.verdict || d.verdict === 'pending').length, fromFinder };
  }, [rows, boosts]);
  const list = (rows || []).filter((d) => f === 'all' || (f === 'checking' ? !d.verdict || d.verdict === 'pending' : d.verdict === f));

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="grid g4">
        <Stat night icon={History} label="Changes, last 60 days" value={stats.total} foot="made in the Hub or TikTok Ads Manager" />
        <Stat icon={CheckCircle2} label="Worked" value={stats.worked} tone="ok" foot={stats.judged ? `${Math.round((stats.worked / stats.judged) * 100)}% of checked changes` : 'Waiting on first checks'} />
        <Stat icon={XCircle} label="Hurt results" value={stats.hurt} tone={stats.hurt ? 'no' : undefined} foot="worth reversing or learning from" />
        <Stat icon={Rocket} label="Made by new-video picks" value={money(stats.fromFinder)} foot={`${boosts.length} video${boosts.length === 1 ? '' : 's'} boosted or added back`} />
      </div>

      <Card>
        <div className="card-head">
          <div className="seg">
            {([['all', 'All', stats.total], ['worked', 'Worked', stats.worked], ['hurt', 'Hurt', stats.hurt], ['checking', 'Checking', stats.checking], ['boosts', 'New-video picks', boosts.length]] as [F, string, number][]).map(([k, l, n]) => <button key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{l}<span className="n">{n || ''}</span></button>)}
          </div>
          <span className="small dim hide-sm"><Hourglass className="icon" style={{ width: 13, verticalAlign: '-2px' }} /> Results land 3 and 7 days after a change</span>
        </div>
        {f === 'boosts' ? (
          !boosts.length ? <Empty icon={Rocket} title="No picks acted on yet">Boost or add back a video from To do or Videos → New picks, and its results show here.</Empty> : boosts.map((b) => {
            const o3 = b.outcome?.d3, o7 = b.outcome?.d7, w = name(b.workspace_id);
            return (
              <div key={b.workspace_id + b.item_id + b.action_at} className="list-item">
                {b.cover_url ? <img className="gx-todo-thumb" src={b.cover_url} alt="" referrerPolicy="no-referrer" /> : <ActionIcon a={b.action} />}
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row wrap" style={{ gap: 8 }}>
                    {shop === 'all' && w && <span className="gx-shop-tag"><ShopMark name={w.name} logo={w.logo_url} className="ws-mini" />{w.name}</span>}
                    <span className="brief-title">{b.action === 'add_creative' ? 'Added back' : 'Boosted'} {b.creator ? `${b.creator}'s video` : 'a video'}</span>
                  </div>
                  <div className="brief-detail">{new Date(b.action_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}{b.action_by_name ? ` · ${b.action_by_name}` : ''}{b.product ? ` · ${b.product.slice(0, 60)}` : ''}</div>
                  <div className="row wrap small mt8" style={{ gap: 16 }}>
                    {[['After 3 days', o3], ['After 7 days', o7]].map(([l, o]: any) => <span key={l}>{l}: {o ? <><b>{money(o.revenue)}</b> on {money(o.spend)} <span className={cls(o.roas >= 2 ? 'up' : 'dim')}>({roas(o.roas)})</span></> : <span className="dim">waiting</span>}</span>)}
                  </div>
                </div>
              </div>
            );
          })
        ) : !rows ? <div className="card-pad stack"><Skeleton h={40} /><Skeleton h={40} /><Skeleton h={40} /></div> : !list.length ? <Empty icon={History} title="Nothing here">Changes made from the Hub, and in TikTok Ads Manager, show up here.</Empty> : list.map((d) => {
          const w = name(d.workspace_id);
          return (
            <div key={d.id} className="list-item">
              <ActionIcon a={d.action} />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="row wrap" style={{ gap: 8 }}>
                  {shop === 'all' && w && <span className="gx-shop-tag"><ShopMark name={w.name} logo={w.logo_url} className="ws-mini" />{w.name}</span>}
                  <span className="brief-title">{d.action === 'tiktok_change' && d.reason ? decisionReason(d.reason) : actionLabel(d.action)}</span>
                  {d.entity_name && <span className="muted trunc" style={{ maxWidth: 380 }}>{d.entity_name}</span>}
                </div>
                <div className="brief-detail">
                  {new Date(d.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · {decisionBy(d.created_by_name).text}
                  {d.params?.budget_from ? ` · budget ${money(d.params.budget_from)} → ${money(d.params.budget)}` : d.params?.budget ? ` · ${money(d.params.budget)} budget` : ''}{d.params?.roas_bid_from ? ` · target ${d.params.roas_bid_from}x → ${d.params.roas_bid}x` : d.params?.roas_bid ? ` · target ${d.params.roas_bid}x` : ''}
                </div>
                {d.api_error && <div className="small down mt8">TikTok error: {d.api_error}</div>}
                {d.check_3d && <div className="mt8"><ImpactLine c={d.check_3d} /></div>}
                {d.check_7d && <div className="mt8"><ImpactLine c={d.check_7d} /></div>}
              </div>
              <VerdictBadge d={d} />
            </div>
          );
        })}
      </Card>
    </div>
  );
}
