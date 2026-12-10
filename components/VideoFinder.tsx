'use client';
import { useEffect, useMemo, useState } from 'react';
import { Rocket, RotateCcw, Sparkles, Repeat, X, Play, RefreshCw, CheckCircle2, Clapperboard } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { Card, Empty, Badge, Avatar, Skeleton } from '@/components/ui';
import { ActionModal } from '@/components/ActionModal';
import type { Creative } from '@/lib/tiktok';
import { money } from '@/lib/format';

type Row = {
  item_id: string; campaign_id: string; spu_id: string | null; product: string | null; product_image: string | null; campaign: string | null;
  creator: string | null; creator_avatar: string | null; caption: string | null; cover_url: string | null; posted_at: string | null;
  gmv_rank: number | null; views_rank: number | null; bucket: 'boost' | 'addback' | 'new' | 'replacement'; score: number; reasons: string[];
  ad_spend_7d: number | null; ad_revenue_7d: number | null; ad_orders_7d: number | null; delivery_status: string | null;
  dismissed_at: string | null; action: string | null; action_at: string | null; action_by_name: string | null;
  baseline: any; outcome: any;
};

const B: Record<Row['bucket'], { label: string; tone: 'ok' | 'info' | 'warn' | 'accent'; icon: any; act: 'creative_boost' | 'add_creative' }> = {
  boost: { label: 'Boost', tone: 'ok', icon: Rocket, act: 'creative_boost' },
  new: { label: 'New & taking off', tone: 'info', icon: Sparkles, act: 'creative_boost' },
  addback: { label: 'Add back', tone: 'warn', icon: RotateCcw, act: 'add_creative' },
  replacement: { label: 'Replacement', tone: 'accent', icon: Repeat, act: 'creative_boost' },
};
const ago = (iso: string | null) => {
  if (!iso) return '';
  const h = (Date.now() - new Date(iso).getTime()) / 3600000;
  return h < 1 ? 'just now' : h < 24 ? `${Math.round(h)}h ago` : `${Math.round(h / 24)}d ago`;
};

export function VideoFinder({ ws }: { ws: string }) {
  const { isStaff, canEdit, toast, profile } = useSession();
  const edit = isStaff && canEdit(ws);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [meta, setMeta] = useState<any>(null);
  const [f, setF] = useState<'todo' | Row['bucket'] | 'done'>('todo');
  const [busy, setBusy] = useState(false);
  const [act, setAct] = useState<{ row: Row; kind: 'creative_boost' | 'add_creative' } | null>(null);

  const load = async () => {
    const [c, m] = await Promise.all([
      sb().from('hub_video_candidates').select('*').eq('workspace_id', ws).order('score', { ascending: false }).limit(200),
      fetch(`/api/gmv/videos?ws=${ws}`).then((x) => x.json()).catch(() => null),
    ]);
    setRows((c.data as Row[]) || []);
    setMeta(m);
  };
  useEffect(() => { load(); }, [ws]); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = async () => {
    setBusy(true);
    const r = await fetch(`/api/gmv/videos?ws=${ws}`, { method: 'POST' });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok || j.error) toast(j.error || 'Could not check videos', true);
    else toast(`Checked ${j.eligible} eligible videos · ${j.found} worth a look`);
    load();
  };

  const mark = async (row: Row, patch: Partial<Row>) => {
    const { error } = await sb().from('hub_video_candidates').update(patch).eq('workspace_id', ws).eq('item_id', row.item_id).eq('campaign_id', row.campaign_id);
    if (error) toast(error.message, true);
    load();
  };

  const all = rows || [];
  const open = all.filter((r) => !r.action && !r.dismissed_at);
  const done = all.filter((r) => r.action);
  const list = f === 'todo' ? open : f === 'done' ? done : open.filter((r) => r.bucket === f);
  const counts = useMemo(() => ({ boost: open.filter((r) => r.bucket === 'boost').length, new: open.filter((r) => r.bucket === 'new').length, addback: open.filter((r) => r.bucket === 'addback').length, replacement: open.filter((r) => r.bucket === 'replacement').length }), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const accelOff = (meta?.campaigns || []).filter((c: any) => c.accel === 'OFF');

  const asCreative = (r: Row): Creative => ({
    item_id: r.item_id, campaign_id: r.campaign_id, campaign: r.campaign || '', item_group_id: r.spu_id || '', product: r.product || '', product_image: r.product_image,
    title: r.caption, creator: r.creator || '', creator_avatar: r.creator_avatar, is_card: false, auth_type: '', status: r.delivery_status || '',
    spend: Number(r.ad_spend_7d) || 0, revenue: Number(r.ad_revenue_7d) || 0, orders: r.ad_orders_7d || 0,
    roas: Number(r.ad_spend_7d) ? Number(r.ad_revenue_7d) / Number(r.ad_spend_7d) : 0, cpo: r.ad_orders_7d ? Number(r.ad_spend_7d) / r.ad_orders_7d : 0,
    ctr: 0, cvr: 0, impressions: 0, clicks: 0, hook: 0, hold: 0, completion: 0, target_roi: 0, bid_type: '', prior: null, fatigue: null,
  });

  if (!isStaff) return <Empty title="Team only">The video finder is for the ElevateCarts team.</Empty>;

  return (
    <div>
      <div className="row between wrap" style={{ gap: 12, marginBottom: 14 }}>
        <div className="small dim">
          {meta?.at ? <>Checked <b style={{ color: 'var(--text)' }}>{(meta.eligible || 0).toLocaleString()}</b> eligible videos {ago(meta.at)} · <b style={{ color: 'var(--text)' }}>{open.length}</b> worth a look</> : 'Not checked yet. It runs automatically every few hours.'}
          {meta?.error && <span className="down"> · last check failed: {meta.error}</span>}
        </div>
        {edit && <button className="btn btn-sm" disabled={busy} onClick={refresh}><RefreshCw className={'icon' + (busy ? ' spin' : '')} />{busy ? 'Checking…' : 'Check now'}</button>}
      </div>

      {accelOff.length > 0 && (
        <div className="card" style={{ padding: '12px 16px', marginBottom: 14, display: 'flex', gap: 10, alignItems: 'center', fontSize: 13 }}>
          <Sparkles className="icon" style={{ color: 'var(--info)', flexShrink: 0 }} />
          <span><b>Tip:</b> "Accelerate testing for new videos" is off in {accelOff.length === 1 ? <b>{accelOff[0].name}</b> : <b>{accelOff.length} live campaigns</b>}. Turning it on in TikTok Ads Manager gets new videos tested faster.</span>
        </div>
      )}

      <div className="seg" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
        <button className={f === 'todo' ? 'on' : ''} onClick={() => setF('todo')}>All<span className="n">{open.length}</span></button>
        {(['boost', 'new', 'replacement', 'addback'] as const).map((k) => <button key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{B[k].label}<span className="n">{counts[k]}</span></button>)}
        <button className={f === 'done' ? 'on' : ''} onClick={() => setF('done')}>Acted on<span className="n">{done.length}</span></button>
      </div>

      {!rows ? <div className="grid g3">{[0, 1, 2].map((i) => <Card key={i} pad><Skeleton h={220} /></Card>)}</div> : list.length === 0 ? (
        <Card><Empty icon={Clapperboard} title={f === 'done' ? 'Nothing acted on yet' : 'No videos to suggest right now'}>
          {f === 'done' ? 'Videos you boost or add back from here show up with their 3-day and 7-day results.' : 'Every eligible video is either already getting budget or not selling yet. Checked again every few hours.'}
        </Empty></Card>
      ) : (
        <div className="grid g3">
          {list.map((r) => {
            const b = B[r.bucket], I = b.icon;
            const watch = `https://www.tiktok.com/embed/v2/${r.item_id}`;
            const o3 = r.outcome?.d3, o7 = r.outcome?.d7;
            return (
              <div key={r.item_id + r.campaign_id} className="card" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                <a href={watch} target="_blank" rel="noreferrer" style={{ position: 'relative', display: 'block', aspectRatio: '16 / 10', background: 'var(--bg-alt)', overflow: 'hidden' }}>
                  {(r.cover_url || r.product_image) && <img src={(r.cover_url || r.product_image)!} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />}
                  <span style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}><span style={{ width: 46, height: 46, borderRadius: '50%', background: 'rgba(0,0,0,.55)', display: 'grid', placeItems: 'center' }}><Play className="icon" style={{ color: '#fff', fill: '#fff' }} /></span></span>
                  <span style={{ position: 'absolute', left: 10, top: 10 }}><Badge tone={b.tone}><I className="icon" style={{ width: 12, height: 12 }} />{b.label}</Badge></span>
                  <span style={{ position: 'absolute', right: 10, top: 10, background: 'rgba(0,0,0,.6)', color: '#fff', borderRadius: 999, padding: '3px 9px', fontSize: 12, fontWeight: 700 }}>{r.score}</span>
                </a>
                <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
                  <div className="row" style={{ gap: 10, minWidth: 0 }}>
                    <Avatar name={r.creator || '?'} src={r.creator_avatar} size={30} />
                    <div style={{ minWidth: 0 }}>
                      <div className="trunc" style={{ fontWeight: 700 }}>{r.creator || 'Unknown creator'}</div>
                      <div className="small dim trunc">{[r.product, ago(r.posted_at) && 'posted ' + ago(r.posted_at)].filter(Boolean).join(' · ')}</div>
                    </div>
                  </div>
                  {r.caption && <div className="small dim" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{r.caption}</div>}
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, display: 'grid', gap: 4 }}>{r.reasons.slice(0, 3).map((x, i) => <li key={i}>{x}</li>)}</ul>
                  <div className="row small" style={{ gap: 14, marginTop: 'auto', color: 'var(--text-muted)' }}>
                    {r.gmv_rank && <span>Organic sales <b style={{ color: 'var(--text)' }}>#{r.gmv_rank}</b></span>}
                    {r.views_rank && <span>Views <b style={{ color: 'var(--text)' }}>#{r.views_rank}</b></span>}
                    <span>Ads 7d <b style={{ color: 'var(--text)' }}>{money(Number(r.ad_spend_7d) || 0)}</b></span>
                  </div>
                  {r.action ? (
                    <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, fontSize: 13 }}>
                      <div className="row" style={{ gap: 6 }}><CheckCircle2 className="icon up" style={{ width: 15, height: 15 }} /><b>{r.action === 'add_creative' ? 'Added back' : 'Boosted'}</b><span className="dim">{ago(r.action_at)}{r.action_by_name ? ` by ${r.action_by_name.split(' ')[0]}` : ''}</span></div>
                      {(o3 || o7) ? <div className="row" style={{ gap: 14, marginTop: 6 }}>
                        {[['3 days', o3], ['7 days', o7]].filter(([, o]) => o).map(([l, o]: any) => <span key={l}>{l}: <b>{money(o.revenue)}</b> on {money(o.spend)} <span className={o.roas >= 2 ? 'up' : 'dim'}>({o.roas.toFixed(1)}x)</span></span>)}
                      </div> : <div className="dim" style={{ marginTop: 4 }}>Results appear after 3 and 7 days.</div>}
                    </div>
                  ) : edit && r.delivery_status === 'AUTHORIZATION_NEEDED' ? (
                    <div className="row" style={{ gap: 8 }}>
                      <span className="small dim" style={{ flex: 1 }}>Get the creator's Spark code, then add it in TikTok.</span>
                      <button className="btn btn-sm btn-ghost" title="Not interested" onClick={() => mark(r, { dismissed_at: new Date().toISOString(), dismissed_by_name: profile?.name || null } as any)}><X className="icon" /></button>
                    </div>
                  ) : edit && (
                    <div className="row" style={{ gap: 8 }}>
                      <button className="btn btn-sm btn-primary" style={{ flex: 1 }} onClick={() => setAct({ row: r, kind: b.act })}><I className="icon" />{b.act === 'add_creative' ? 'Add back' : 'Boost'}</button>
                      <button className="btn btn-sm btn-ghost" title="Not interested" onClick={() => mark(r, { dismissed_at: new Date().toISOString(), dismissed_by_name: profile?.name || null } as any)}><X className="icon" /></button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {act && (
        <ActionModal ws={ws} kind={act.kind} creative={asCreative(act.row)} days={7} onClose={() => setAct(null)}
          onDone={() => mark(act.row, { action: act.kind, action_at: new Date().toISOString(), action_by_name: profile?.name || null, baseline: { spend: act.row.ad_spend_7d, revenue: act.row.ad_revenue_7d, orders: act.row.ad_orders_7d } } as any)} />
      )}
    </div>
  );
}
