'use client';
import { useEffect, useMemo, useState } from 'react';
import { Wallet, Target, Pause, Play, RefreshCw } from 'lucide-react';
import { useGmax, useReports } from '@/lib/gmax';
import { effectiveRoasTarget } from '@/lib/brief';
import { useSession } from '@/lib/session';
import { ShopMark } from '@/components/ImageUpload';
import { RoasBar } from '@/components/Gmax';
import { ActionModal, type ActionKind } from '@/components/ActionModal';
import { Card, Empty, Skeleton, Badge } from '@/components/ui';
import { money, num, cls, ago } from '@/lib/format';
import { RANGE_LABELS } from '@/lib/dates';

type Live = { id: string; name: string; type: 'PRODUCT' | 'LIVE'; status: 'on' | 'off'; budget: number | null; roas_bid: number | null; bid_type: string | null; auto_videos: boolean | null; accel: string | null };
type LiveData = { campaigns: Live[]; today: Record<string, { spend: number; revenue: number; orders: number }>; todayAt: string | null; dayPct: number | null; error?: string };

function pace(spent: number, budget: number | null, dayPct: number | null) {
  if (!budget) return null;
  const p = spent / budget;
  if (p >= 0.97) return { l: 'Budget used up', tone: 'no', why: 'GMV Max stopped spending for today. If ROAS is good, raise the budget.' };
  if (dayPct !== null && dayPct > 0.15 && p > dayPct * 1.35) return { l: 'Spending fast', tone: 'warn', why: 'Likely to run out before the day ends.' };
  if (dayPct !== null && dayPct > 0.3 && p < dayPct * 0.45) return { l: 'Spending slow', tone: 'info', why: 'GMV Max isn\'t finding enough sales at this ROI target.' };
  return { l: 'On pace', tone: 'ok', why: '' };
}

export default function CampaignsPage() {
  const { inView, range } = useGmax();
  const { canEdit } = useSession();
  const ids = useMemo(() => inView.map((w) => w.id), [inView]);
  const { data } = useReports(ids, range);
  const [live, setLive] = useState<Record<string, LiveData>>({});
  const [act, setAct] = useState<{ ws: string; kind: ActionKind; camp: any } | null>(null);
  const [showOff, setShowOff] = useState<Record<string, boolean>>({});
  const load = (fresh = false) => ids.forEach((id) => fetch(`/api/gmax/campaigns?ws=${id}${fresh ? '&fresh=1' : ''}`).then((r) => r.json()).then((j) => setLive((m) => ({ ...m, [id]: j }))).catch(() => {}));
  useEffect(() => { load(); }, [ids.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="stack" style={{ gap: 22 }}>
      {inView.map((w) => {
        const rep = data[w.id]?.report;
        const L = live[w.id];
        const roasT = rep ? effectiveRoasTarget(data[w.id].targets, rep) : 2;
        const perf = new Map((rep?.campaigns || []).map((c) => [c.id, c]));
        const camps: Live[] = L?.campaigns?.length ? L.campaigns : (rep?.campaigns || []).map((c) => ({ id: c.id, name: c.name, type: c.type, status: 'on', budget: null, roas_bid: c.target_roi || null, bid_type: c.bid_type, auto_videos: null, accel: null }));
        const sorted = [...camps].sort((a, b) => (a.status === b.status ? (perf.get(b.id)?.spend || 0) - (perf.get(a.id)?.spend || 0) : a.status === 'on' ? -1 : 1));
        const offCount = sorted.filter((c) => c.status === 'off' && !(perf.get(c.id)?.spend)).length;
        const visible = showOff[w.id] ? sorted : sorted.filter((c) => c.status === 'on' || (perf.get(c.id)?.spend || 0) > 0);
        const todaySpend = Object.values(L?.today || {}).reduce((a, x) => a + x.spend, 0);
        const budgetSum = camps.filter((c) => c.status === 'on').reduce((a, c) => a + (c.budget || 0), 0);
        return (
          <section key={w.id}>
            <div className="gx-sec">
              <ShopMark name={w.name} logo={w.logo_url} className="ws-mini" />{w.name}
              {budgetSum > 0 && <span className="small dim" style={{ fontWeight: 500 }}>· {money(todaySpend)} of {money(budgetSum)} daily budget spent today</span>}
              <button className="btn btn-ghost btn-icon btn-sm" style={{ marginLeft: 'auto' }} onClick={() => load(true)} aria-label="Refresh budgets"><RefreshCw className="icon" /></button>
            </div>
            {L?.error && <div className="alert" style={{ marginBottom: 10 }}>Couldn&apos;t read live budgets: {L.error}</div>}
            {!rep && !L ? <Skeleton h={160} /> : !sorted.length ? <Card><Empty title="No GMV Max campaigns" /></Card> : (
              <div className="gx-camp-grid">
                {visible.map((c) => {
                  const p = perf.get(c.id);
                  const t = L?.today?.[c.id];
                  const spentToday = t?.spend || 0;
                  const pc = c.status === 'on' ? pace(spentToday, c.budget, L?.dayPct ?? null) : null;
                  const edit = canEdit(w.id);
                  const camp = { id: c.id, name: c.name, target_roi: c.roas_bid || p?.target_roi || 0, type: c.type, gids: Array.from(new Set((rep?.creatives || []).filter((x) => x.campaign_id === c.id).map((x) => x.item_group_id))).slice(0, 50) };
                  return (
                    <div key={c.id} className={cls('card gx-camp', c.status === 'off' && 'off')}>
                      <div className="row between" style={{ gap: 8, alignItems: 'flex-start' }}>
                        <div style={{ minWidth: 0 }}>
                          <div className="gx-camp-name trunc" title={c.name}>{c.name || c.id}</div>
                          <div className="row wrap" style={{ gap: 6, marginTop: 6 }}>
                            <Badge tone={c.status === 'on' ? 'ok' : undefined}>{c.status === 'on' ? 'On' : 'Paused'}</Badge>
                            {c.type === 'LIVE' && <Badge tone="info">Live</Badge>}
                            <Badge plain>{c.roas_bid ? `ROI target ${c.roas_bid}x` : 'Max delivery'}</Badge>
                            {c.auto_videos !== null && <Badge plain>{c.auto_videos ? 'Auto videos' : 'Picked videos'}</Badge>}
                            {c.accel === 'OFF' && <Badge tone="warn" plain>New-video testing off</Badge>}
                          </div>
                        </div>
                      </div>

                      {c.status === 'on' && (
                        <div className="gx-pace">
                          <div className="row between small"><span className="dim">Today</span>{pc && <span className={cls('gx-pace-l', pc.tone)} title={pc.why}>{pc.l}</span>}</div>
                          {c.budget ? (
                            <>
                              <div className="gx-pace-track" title={L?.dayPct != null ? `${Math.round(L.dayPct * 100)}% of the ad account's day has passed` : undefined}>
                                <i className={pc?.tone} style={{ width: Math.min(100, (spentToday / c.budget) * 100) + '%' }} />
                                {L?.dayPct != null && <b style={{ left: L.dayPct * 100 + '%' }} />}
                              </div>
                              <div className="small"><b>{money(spentToday)}</b> <span className="dim">of {money(c.budget)} budget{t?.revenue ? ` · ${money(t.revenue)} revenue` : ''}</span></div>
                            </>
                          ) : <div className="small dim">{L ? 'No daily budget reported' : 'Reading budget…'}</div>}
                        </div>
                      )}

                      <div className="gx-camp-stats">
                        <div><span>Spend</span><b>{money(p?.spend || 0)}</b></div>
                        <div><span>Revenue</span><b>{money(p?.revenue || 0)}</b></div>
                        <div><span>Orders</span><b>{num(p?.orders || 0)}</b></div>
                      </div>
                      {p && p.spend > 0 ? <RoasBar v={p.roas} target={c.roas_bid || roasT} /> : <div className="small dim">No spend in {RANGE_LABELS[range].toLowerCase()}</div>}

                      {edit && (
                        <div className="row wrap" style={{ gap: 6, marginTop: 'auto' }}>
                          <button className="btn btn-sm" onClick={() => setAct({ ws: w.id, kind: 'update_budget', camp })}><Wallet className="icon" />Budget</button>
                          {!!c.roas_bid && <button className="btn btn-sm" onClick={() => setAct({ ws: w.id, kind: 'update_roi', camp })}><Target className="icon" />ROI target</button>}
                          {c.status === 'on'
                            ? <button className="btn btn-sm btn-ghost" onClick={() => setAct({ ws: w.id, kind: 'pause_campaign', camp })}><Pause className="icon" />Pause</button>
                            : <button className="btn btn-sm btn-ghost" onClick={() => setAct({ ws: w.id, kind: 'enable_campaign', camp })}><Play className="icon" />Turn on</button>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {offCount > 0 && <button className="btn btn-sm btn-ghost" style={{ marginTop: 10 }} onClick={() => setShowOff({ ...showOff, [w.id]: !showOff[w.id] })}>{showOff[w.id] ? 'Hide' : 'Show'} {offCount} paused campaign{offCount > 1 ? 's' : ''} with no spend</button>}
            {L?.todayAt && <p className="small dim" style={{ marginTop: 8 }}>Today&apos;s spend updated {ago(L.todayAt)}. Budgets are read live from TikTok.</p>}
          </section>
        );
      })}
      {act && <ActionModal ws={act.ws} kind={act.kind} campaign={act.camp} days={data[act.ws]?.report.daily.length || 7} onClose={() => setAct(null)} onDone={() => setTimeout(() => load(true), 1200)} />}
    </div>
  );
}
