'use client';
import { series as trendSeries } from '@/components/Trend';
import { TREND_RANGES } from '@/lib/dates';
import { shortProduct } from '@/lib/productName';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { RefreshCw, Search, Download, ExternalLink, ArrowDown, ArrowUp, Eye, Flame, PauseCircle, TrendingUp, Clapperboard, Gauge, Package, Megaphone, AlertTriangle, SearchX, Rocket, EyeOff, RotateCcw } from 'lucide-react';
import { useSession } from '@/lib/session';
import { useGmv } from '@/lib/useGmv';
import { classify, effectiveRoasTarget, effectiveCpoTarget } from '@/lib/brief';
import { PageHead } from '@/components/Shell';
import { Card, Empty, Skeleton, Avatar, Badge, Drawer, DrawerHero, Stat, RoasPill, Meter, useLocal } from '@/components/ui';
import { creativeName, creativeSub } from '@/lib/creative';
import { RangePicker } from '@/components/RangePicker';
import { VideoFinder } from '@/components/VideoFinder';
import { ActionModal, type ActionKind } from '@/components/ActionModal';
import { money, roas, num, cls, ago } from '@/lib/format';
import { fmtDate, RANGE_LABELS, type RangeKey } from '@/lib/dates';
import type { Creative, Campaign } from '@/lib/tiktok';

type View = 'all' | 'pause' | 'scale' | 'watch' | 'excluded';
type SortKey = 'spend' | 'revenue' | 'orders' | 'roas' | 'cpo' | 'ctr' | 'cvr' | 'fatigue';

function csv(rows: Creative[]) {
  const head = ['creator', 'video_id', 'product', 'campaign', 'status', 'spend', 'revenue', 'orders', 'roas', 'cpo', 'ctr', 'cvr', 'fatigue'];
  const body = rows.map((r) => [r.creator, r.item_id, r.product, r.campaign, r.status, r.spend.toFixed(2), r.revenue.toFixed(2), r.orders, r.roas.toFixed(2), r.cpo.toFixed(2), (r.ctr * 100).toFixed(2), (r.cvr * 100).toFixed(2), r.fatigue ?? ''].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
  const blob = new Blob([[head.join(','), ...body].join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'gmv-max-videos.csv'; a.click();
}

function GmvInner({ ws }: { ws: string }) {
  const params = useSearchParams();
  const { canEdit, workspaces, isStaff } = useSession();
  const shop = workspaces.find((w) => w.id === ws);
  const edit = canEdit(ws);
  const [range, setRange] = useLocal<RangeKey>('hub:range', '7d');
  const [withViews, setWithViews] = useState(false);
  const { data, loading, partial, error, refresh } = useGmv(ws, range, { views: withViews, enabled: !!shop?.advertiser_id });
  const [tab, setTab] = useState<'videos' | 'products' | 'campaigns' | 'finder'>(params.get('tab') === 'finder' ? 'finder' : 'videos');
  const [rec, setRec] = useState<{ roas_bid: number | null; budget: number | null } | null>(null);
  useEffect(() => { if (tab === 'campaigns' && !rec) fetch(`/api/gmv/recommend?ws=${ws}`).then((x) => x.json()).then((j) => { if (!j.error) setRec(j); }).catch(() => {}); }, [tab, ws]); // eslint-disable-line react-hooks/exhaustive-deps
  const [view, setView] = useState<View>((params.get('view') as View) || 'all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ k: SortKey; d: 1 | -1 }>({ k: 'spend', d: -1 });
  const [open, setOpen] = useState<Creative | null>(null);
  const [limit, setLimit] = useState(100);
  const [act, setAct] = useState<{ kind: ActionKind; c?: Creative | null; camp?: Campaign | null } | null>(null);

  const r = data?.report;
  const t = data?.targets;
  const roasT = r ? effectiveRoasTarget(t, r) : 2;
  const cpoT = r ? effectiveCpoTarget(t, r) : 25;
  const days = r?.daily.length || 7;

  const tagged = useMemo(() => (r?.creatives || []).map((c) => ({ c, tag: c.status === 'EXCLUDED' ? 'excluded' : classify(c, roasT, cpoT) })), [r, roasT, cpoT]);
  const counts = useMemo(() => ({
    all: tagged.length, pause: tagged.filter((x) => x.tag === 'pause').length, scale: tagged.filter((x) => x.tag === 'scale').length,
    watch: tagged.filter((x) => x.tag === 'watch').length, excluded: tagged.filter((x) => x.tag === 'excluded').length,
  }), [tagged]);

  useEffect(() => setLimit(100), [view, q, sort.k, sort.d, range]);
  const rows = useMemo(() => {
    const ql = q.toLowerCase();
    return tagged
      .filter((x) => view === 'all' || x.tag === view)
      .map((x) => x.c)
      .filter((c) => !ql || [c.creator, c.product, c.campaign, c.item_id, c.title].some((v) => String(v || '').toLowerCase().includes(ql)))
      .sort((a, b) => ((a[sort.k] ?? -1) as number) > ((b[sort.k] ?? -1) as number) ? sort.d : -sort.d);
  }, [tagged, view, q, sort]);

  const Th = ({ k, children, className }: { k: SortKey; children: React.ReactNode; className?: string }) => (
    <th className={cls('num sortable', className)} onClick={() => setSort({ k, d: sort.k === k ? (sort.d === 1 ? -1 : 1) : -1 })}>
      {children}{sort.k === k && (sort.d === -1 ? <ArrowDown className="icon" style={{ width: 12, display: 'inline', verticalAlign: '-2px' }} /> : <ArrowUp className="icon" style={{ width: 12, display: 'inline', verticalAlign: '-2px' }} />)}
    </th>
  );

  if (!shop) return null;
  if (!shop.advertiser_id) return <div className="page"><Card><Empty title="No TikTok ad account linked">Link one in Shop settings to see GMV Max.</Empty></Card></div>;

  const wasted = rows.length && view === 'pause' ? rows.reduce((a, c) => a + Math.max(0, c.spend - c.revenue / roasT), 0) : 0;

  return (
    <div className="page">
      <PageHead title="Campaign performance" sub={r ? `${RANGE_LABELS[range]} · ${fmtDate(r.start)} to ${fmtDate(r.end)} · targets ${roasT.toFixed(2)}x ROAS, ${money(cpoT, { cents: true })} CPO` : 'Loading TikTok data…'}>
        <RangePicker value={range} onChange={setRange} />
        {data?.fetchedAt && !loading && <span className="updated">Updated {ago(data.fetchedAt)}</span>}
        <button className="btn btn-icon" onClick={refresh} aria-label="Refresh" disabled={loading}><RefreshCw className={cls('icon', loading && 'spin')} /></button>
      </PageHead>

      {error && <div className="alert err" style={{ marginBottom: 16 }}>{error}</div>}
      {r && r.warnings.length > 0 && <div className="alert" style={{ marginBottom: 16 }}>Some data was incomplete: {r.warnings.slice(0, 2).join('; ')}</div>}

      {r && (
        <div className="grid g4" style={{ marginBottom: 18 }}>
          <Stat night label="Revenue" icon={TrendingUp} value={money(r.totals.revenue)} foot={<><b style={{ color: 'var(--text)' }}>{roas(r.totals.roas)}</b> ROAS on {money(r.totals.spend)} spend</>} spark={r.daily.map((d) => d.revenue)}
            trend={{ title: 'GMV Max revenue', format: 'money', points: trendSeries(r.daily, (d) => d.revenue), total: { label: 'Total', value: r.totals.revenue },
              overlay: { label: 'Ad spend', points: trendSeries(r.daily, (d) => d.spend) }, ranges: TREND_RANGES, range, onRange: (k) => setRange(k as RangeKey), loading,
              sub: `${fmtDate(r.start)} to ${fmtDate(r.end, true)} · ad account time zone` }} />
          <Stat label="Pause candidates" icon={PauseCircle} value={partial ? '…' : counts.pause} tone={counts.pause ? 'no' : 'ok'} foot={partial ? 'Reading videos…' : counts.pause ? <>about <b className="down">{money(tagged.filter((x) => x.tag === 'pause').reduce((a, x) => a + Math.max(0, x.c.spend - x.c.revenue / roasT), 0) / days)}/day</b> above target</> : 'Nothing wasting budget'} />
          <Stat label="Scale candidates" icon={Megaphone} value={partial ? '…' : counts.scale} tone={counts.scale ? 'ok' : undefined} foot={`ROAS 1.3x over target with 3+ orders`} />
          <Stat label="Wearing out" icon={Flame} value={partial ? '…' : counts.watch} foot="performance falling vs prior period" />
        </div>
      )}

      <div className="row between wrap" style={{ marginBottom: 12 }}>
        <div className="seg">
          <button className={tab === 'videos' ? 'on' : ''} onClick={() => setTab('videos')}>Videos<span className="n">{r?.creatives.length ?? ''}</span></button>
          <button className={tab === 'products' ? 'on' : ''} onClick={() => setTab('products')}>Products<span className="n">{r?.products.length ?? ''}</span></button>
          <button className={tab === 'campaigns' ? 'on' : ''} onClick={() => setTab('campaigns')}>Campaigns<span className="n">{r?.campaigns.length ?? ''}</span></button>
          {isStaff && <button className={tab === 'finder' ? 'on' : ''} onClick={() => setTab('finder')}>New videos</button>}
        </div>
        {tab === 'videos' && (
          <div className="row wrap">
            <div className="input-icon"><Search className="icon" /><input className="input" style={{ width: 230 }} placeholder="Creator, product, video ID" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <label className="check small" title="Hook and hold rates take longer to load"><input type="checkbox" checked={withViews} onChange={(e) => setWithViews(e.target.checked)} />Watch rates</label>
            <button className="btn" onClick={() => csv(rows)} disabled={!rows.length}><Download className="icon" />CSV</button>
          </div>
        )}
      </div>

      {tab === 'finder' && <VideoFinder ws={ws} />}

      {tab === 'videos' && (
        <Card>
          <div className="card-head" style={{ flexWrap: 'wrap' }}>
            <div className="seg">
              {([['all', 'All'], ['pause', 'Pause candidates'], ['scale', 'Scale candidates'], ['watch', 'Wearing out'], ['excluded', 'Excluded']] as [View, string][]).map(([k, l]) => (
                <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}<span className="n">{counts[k]}</span></button>
              ))}
            </div>
            <p className="small">
              {view === 'pause' && rows.length > 0 && <>About <b className="down">{money(wasted / days)}/day</b> above what the target allows</>}
              {view === 'scale' && <>ROAS at least 1.3x target with 3+ orders</>}
              {view === 'watch' && <>Performance dropping vs the prior period</>}
            </p>
          </div>
          {(loading && !r) || partial ? <div className="card-pad stack"><div className="small dim">Reading every video in GMV Max. Large shops take 10 to 20 seconds…</div>{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} h={36} />)}</div> : rows.length === 0 ? <Empty icon={SearchX} title="Nothing here">No videos match this view for the selected dates.</Empty> : (
            <div className="table-wrap">
              <table className="t">
                <thead><tr>
                  <th>Video</th>
                  <Th k="spend">Spend</Th><Th k="revenue">Revenue</Th><Th k="orders">Orders</Th><Th k="roas">ROAS</Th><Th k="cpo" className="hide-md">CPO</Th><Th k="ctr" className="hide-lg">CTR · CVR</Th><Th k="fatigue" className="hide-md">Fatigue</Th>
                  {edit && <th />}
                </tr></thead>
                <tbody>
                  {rows.slice(0, limit).map((c) => {
                    const tag = c.status === 'EXCLUDED' ? 'excluded' : classify(c, roasT, cpoT);
                    return (
                      <tr key={c.campaign_id + ':' + c.item_id + ':' + c.item_group_id} className="clickable" onClick={() => setOpen(c)}>
                        <td>
                          <div className="row" style={{ gap: 10 }}>
                            {c.creator ? <Avatar name={c.creator} src={c.creator_avatar} /> : <span className="thumb" style={{ width: 34, height: 34, borderRadius: '50%' }}>{c.is_card ? <Package className="icon" /> : <Clapperboard className="icon" />}</span>}
                            <div style={{ minWidth: 0, maxWidth: 240 }}>
                              <div className={cls('cell-main trunc', !c.creator && !c.is_card && 'dim')}>{creativeName(c)}</div>
                              <div className="cell-sub trunc" title={c.title || undefined}>{c.product || c.campaign}</div>
                            </div>
                          </div>
                        </td>
                        <td className="num">{money(c.spend)}</td>
                        <td className="num">{money(c.revenue)}</td>
                        <td className="num">{num(c.orders)}</td>
                        <td className="num"><RoasPill v={c.roas} target={roasT} /></td>
                        <td className="num hide-md">{c.orders ? money(c.cpo, { cents: true }) : '—'}</td>
                        <td className="num hide-lg"><div>{(c.ctr * 100).toFixed(2)}%</div><div className="cell-sub">{(c.cvr * 100).toFixed(2)}%</div></td>
                        <td className="num hide-md"><Meter v={c.fatigue} /></td>
                        {edit && (
                          <td className="num" onClick={(e) => e.stopPropagation()}>
                            {c.is_card ? null : tag === 'excluded'
                              ? <button className="btn btn-sm btn-icon" title="Add back to GMV Max" aria-label="Add back" onClick={() => setAct({ kind: 'add_creative', c })}><RotateCcw className="icon" /></button>
                              : <div className="row" style={{ justifyContent: 'flex-end' }}>
                                  <button className="btn btn-sm btn-icon btn-ok" title="Boost" aria-label="Boost" onClick={() => setAct({ kind: 'creative_boost', c })}><Rocket className="icon" /></button>
                                  <button className="btn btn-sm btn-icon btn-danger" title="Exclude from GMV Max" aria-label="Exclude" onClick={() => setAct({ kind: 'remove_creative', c })}><EyeOff className="icon" /></button>
                                </div>}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {rows.length > limit && (
                <div className="row" style={{ justifyContent: 'center', padding: 16, borderTop: '1px solid var(--border)', gap: 12 }}>
                  <span className="small dim">Showing {limit} of {rows.length.toLocaleString()}</span>
                  <button className="btn btn-sm" onClick={() => setLimit(limit + 200)}>Show 200 more</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => setLimit(rows.length)}>Show all</button>
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {tab === 'products' && (
        <Card>
          {!r || partial ? <div className="card-pad"><Skeleton h={200} /></div> : r.products.length === 0 ? <Empty title="No products with spend" /> : (
            <div className="table-wrap"><table className="t">
              <thead><tr><th>Product</th><th className="num">Spend</th><th className="num">Revenue</th><th className="num">Orders</th><th className="num">ROAS</th><th className="num">CPO</th><th className="num">Share of spend</th>{edit && <th />}</tr></thead>
              <tbody>{r.products.map((p) => (
                <tr key={p.item_group_id}>
                  <td><div className="row" style={{ gap: 10 }}>{p.image ? <img className="thumb" src={p.image} alt="" /> : <span className="thumb" />}<div style={{ minWidth: 0, maxWidth: 360 }}><div className="cell-main trunc" title={p.name}>{shortProduct(p.name)}</div><div className="cell-sub mono">{p.item_group_id}</div></div></div></td>
                  <td className="num">{money(p.spend)}</td><td className="num">{money(p.revenue)}</td><td className="num">{num(p.orders)}</td>
                  <td className="num"><RoasPill v={p.roas} target={roasT} /></td>
                  <td className="num">{p.orders ? money(p.cpo, { cents: true }) : '—'}</td>
                  <td className="num">{r.totals.spend ? ((p.spend / r.totals.spend) * 100).toFixed(0) + '%' : '—'}</td>
                  {edit && <td className="num"><button className="btn btn-sm" onClick={() => {
                    const camp = r.creatives.find((c) => c.item_group_id === p.item_group_id);
                    if (camp) setAct({ kind: 'max_delivery', c: { ...camp, item_id: null, creator: '', product: p.name, spend: p.spend, revenue: p.revenue, orders: p.orders, roas: p.roas, cpo: p.cpo } as Creative });
                  }}>Max delivery</button></td>}
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </Card>
      )}

      {tab === 'campaigns' && (
        <Card>
          {rec?.roas_bid ? <div className="card-pad small muted" style={{ borderBottom: '1px solid var(--border)' }}>TikTok&apos;s suggestion for this shop: <b>{rec.roas_bid}x</b> ROI target and <b>{money(rec.budget || 0)}/day</b>, based on your product category&apos;s averages. Use it as a floor check, not a target: your margins decide the right ROI.</div> : null}
          {!r ? <div className="card-pad"><Skeleton h={160} /></div> : (
            <div className="table-wrap"><table className="t">
              <thead><tr><th>Campaign</th><th>Bidding</th><th className="num">Spend</th><th className="num">Revenue</th><th className="num">Orders</th><th className="num">ROAS</th><th className="num">CPO</th>{edit && <th />}</tr></thead>
              <tbody>{r.campaigns.map((c) => (
                <tr key={c.id}>
                  <td><div className="cell-main">{c.type === 'LIVE' && <Badge tone="info">Live</Badge>} {c.name}</div><div className="cell-sub mono">{c.id}{c.type === 'LIVE' ? ' · LIVE sales count in totals; video detail is for product campaigns' : ''}</div></td>
                  <td>{c.bid_type === 'CUSTOM' ? <Badge>Target {c.target_roi}x</Badge> : <Badge>{c.bid_type || 'Max delivery'}</Badge>}</td>
                  <td className="num">{money(c.spend)}</td><td className="num">{money(c.revenue)}</td><td className="num">{num(c.orders)}</td>
                  <td className="num"><RoasPill v={c.roas} target={roasT} /></td>
                  <td className="num hide-md">{c.orders ? money(c.cpo, { cents: true }) : '—'}</td>
                  {edit && <td className="num"><div className="row" style={{ justifyContent: 'flex-end' }}>
                    <button className="btn btn-sm" onClick={() => setAct({ kind: 'update_budget', camp: c })}>Budget</button>
                    {c.bid_type === 'CUSTOM' && <button className="btn btn-sm" onClick={() => setAct({ kind: 'update_roi', camp: c })}>ROI target</button>}
                    <button className="btn btn-sm btn-danger" onClick={() => setAct({ kind: 'pause_campaign', camp: c })}>Pause</button>
                  </div></td>}
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </Card>
      )}

      {open && (
        <Drawer onClose={() => setOpen(null)}>
          <DrawerHero title={creativeName(open)} sub={open.product} avatar={open.creator ? <Avatar name={open.creator} src={open.creator_avatar} size={48} ring /> : <span className="shop-mark"><Clapperboard className="icon" /></span>} actions={<button className="btn btn-sm" onClick={() => setOpen(null)}>Close</button>}>
            <div className="mini-stats">
              <div><div className="l">Spend</div><div className="v">{money(open.spend)}</div></div>
              <div><div className="l">Revenue</div><div className="v">{money(open.revenue)}</div></div>
              <div><div className="l">ROAS</div><div className={cls('v', open.roas >= roasT ? 'up' : 'down')}>{roas(open.roas)}</div></div>
            </div>
          </DrawerHero>
          <div className="drawer-body">
            {open.title && <p className="muted">{open.title}</p>}
            <div className="mini-stats">
              <div><div className="l">Orders</div><div className="v">{num(open.orders)}</div></div>
              <div><div className="l">Cost per order</div><div className="v">{open.orders ? money(open.cpo, { cents: true }) : '—'}</div></div>
              <div><div className="l">Fatigue</div><div className="v">{open.fatigue ?? '—'}</div></div>
            </div>
            <Card icon={Gauge} title="This period vs the one before">
              {!open.prior ? <p className="small dim card-pad">No spend in the prior period, so there is nothing to compare yet.</p> : (
                <table className="t"><thead><tr><th /><th className="num">Before</th><th className="num">Now</th></tr></thead><tbody>
                  {[['ROAS', roas(open.prior.roas), roas(open.roas)], ['CPO', money(open.prior.cpo, { cents: true }), money(open.cpo, { cents: true })], ['CTR', (open.prior.ctr * 100).toFixed(2) + '%', (open.ctr * 100).toFixed(2) + '%'], ['CVR', (open.prior.cvr * 100).toFixed(2) + '%', (open.cvr * 100).toFixed(2) + '%'], ['Spend', money(open.prior.spend), money(open.spend)]].map(([l, a, b]) => (
                    <tr key={l}><td>{l}</td><td className="num">{a}</td><td className="num" style={{ fontWeight: 600 }}>{b}</td></tr>
                  ))}
                </tbody></table>
              )}
            </Card>
            {(open.hook > 0 || open.hold > 0) && (
              <Card icon={Eye} title="Watch rates" pad>
                <div className="grid g3"><div><div className="small dim">2s hook</div><b>{open.hook.toFixed(1)}%</b></div><div><div className="small dim">6s hold</div><b>{open.hold.toFixed(1)}%</b></div><div><div className="small dim">Completion</div><b>{open.completion.toFixed(1)}%</b></div></div>
              </Card>
            )}
            <div className="small dim">Campaign: {open.campaign} · Status: {open.status || 'unknown'} · Video ID <span className="mono">{open.item_id}</span>{open.auth_type ? ` · ${open.auth_type.toLowerCase().replace(/_/g, ' ')}` : ''}</div>
            <div className="row wrap">
              {open.item_id && open.item_id !== '-1' && <a className="btn" href={open.creator ? `https://www.tiktok.com/@${open.creator}/video/${open.item_id}` : `https://www.tiktok.com/embed/v2/${open.item_id}`} target="_blank" rel="noreferrer"><Eye className="icon" />Watch on TikTok<ExternalLink className="icon" /></a>}
              {edit && !open.is_card && open.status !== 'EXCLUDED' && <>
                <button className="btn btn-ok" onClick={() => setAct({ kind: 'creative_boost', c: open })}>Boost</button>
                <button className="btn btn-danger" onClick={() => setAct({ kind: 'remove_creative', c: open })}>Exclude</button>
              </>}
              {edit && open.status === 'EXCLUDED' && <button className="btn" onClick={() => setAct({ kind: 'add_creative', c: open })}>Add back</button>}
            </div>
          </div>
        </Drawer>
      )}

      {act && <ActionModal ws={ws} kind={act.kind} creative={act.c} campaign={act.camp ? { id: act.camp.id, name: act.camp.name, target_roi: act.camp.target_roi, type: act.camp.type, gids: Array.from(new Set((r?.creatives || []).filter((x) => x.campaign_id === act.camp?.id).map((x) => x.item_group_id))).slice(0, 50) } : null} days={days} onClose={() => setAct(null)} onDone={() => { setOpen(null); refresh(); }} />}
    </div>
  );
}

export default function GmvPage({ params }: { params: { ws: string } }) {
  return <Suspense><GmvInner ws={params.ws} /></Suspense>;
}
