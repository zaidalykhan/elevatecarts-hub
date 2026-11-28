'use client';
import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { RefreshCw, Search, Download, ExternalLink, ArrowDown, ArrowUp, Eye } from 'lucide-react';
import { useSession } from '@/lib/session';
import { useGmv } from '@/lib/useGmv';
import { classify, effectiveRoasTarget, effectiveCpoTarget } from '@/lib/brief';
import { PageHead } from '@/components/Shell';
import { Card, Empty, Skeleton, Avatar, Badge, Drawer, useLocal } from '@/components/ui';
import { RangePicker } from '@/components/RangePicker';
import { ActionModal, type ActionKind } from '@/components/ActionModal';
import { money, roas, num, cls } from '@/lib/format';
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

function Fatigue({ v }: { v: number | null }) {
  if (v === null) return <span className="dim">—</span>;
  return <Badge tone={v >= 70 ? 'no' : v >= 40 ? 'warn' : 'ok'}>{v}</Badge>;
}

function GmvInner({ ws }: { ws: string }) {
  const params = useSearchParams();
  const { canEdit, workspaces } = useSession();
  const shop = workspaces.find((w) => w.id === ws);
  const edit = canEdit(ws);
  const [range, setRange] = useLocal<RangeKey>('hub:range', '7d');
  const [withViews, setWithViews] = useState(false);
  const { data, loading, error, refresh } = useGmv(ws, range, { views: withViews, enabled: !!shop?.advertiser_id });
  const [tab, setTab] = useState<'videos' | 'products' | 'campaigns'>('videos');
  const [view, setView] = useState<View>((params.get('view') as View) || 'all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ k: SortKey; d: 1 | -1 }>({ k: 'spend', d: -1 });
  const [open, setOpen] = useState<Creative | null>(null);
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

  const rows = useMemo(() => {
    const ql = q.toLowerCase();
    return tagged
      .filter((x) => view === 'all' || x.tag === view)
      .map((x) => x.c)
      .filter((c) => !ql || [c.creator, c.product, c.campaign, c.item_id, c.title].some((v) => String(v || '').toLowerCase().includes(ql)))
      .sort((a, b) => ((a[sort.k] ?? -1) as number) > ((b[sort.k] ?? -1) as number) ? sort.d : -sort.d);
  }, [tagged, view, q, sort]);

  const Th = ({ k, children }: { k: SortKey; children: React.ReactNode }) => (
    <th className="num sortable" onClick={() => setSort({ k, d: sort.k === k ? (sort.d === 1 ? -1 : 1) : -1 })}>
      {children}{sort.k === k && (sort.d === -1 ? <ArrowDown className="icon" style={{ width: 12, display: 'inline', verticalAlign: '-2px' }} /> : <ArrowUp className="icon" style={{ width: 12, display: 'inline', verticalAlign: '-2px' }} />)}
    </th>
  );

  if (!shop) return null;
  if (!shop.advertiser_id) return <div className="page"><Card><Empty title="No TikTok ad account linked">Link one in Shop settings to see GMV Max.</Empty></Card></div>;

  const wasted = rows.length && view === 'pause' ? rows.reduce((a, c) => a + Math.max(0, c.spend - c.revenue / roasT), 0) : 0;

  return (
    <div className="page">
      <PageHead kicker="GMV Max" title="Campaign performance" sub={r ? `${RANGE_LABELS[range]} · ${fmtDate(r.start)} to ${fmtDate(r.end)} · targets ${roasT.toFixed(2)}x ROAS, ${money(cpoT, { cents: true })} CPO` : 'Loading TikTok data…'}>
        <RangePicker value={range} onChange={setRange} />
        <button className="btn btn-icon" onClick={refresh} aria-label="Refresh"><RefreshCw className={cls('icon')} /></button>
      </PageHead>

      {error && <div className="alert err" style={{ marginBottom: 16 }}>{error}</div>}
      {r && r.warnings.length > 0 && <div className="alert" style={{ marginBottom: 16 }}>Some data was incomplete: {r.warnings.slice(0, 2).join('; ')}</div>}

      <div className="row between wrap" style={{ marginBottom: 12 }}>
        <div className="seg">
          <button className={tab === 'videos' ? 'on' : ''} onClick={() => setTab('videos')}>Videos<span className="n">{r?.creatives.length ?? ''}</span></button>
          <button className={tab === 'products' ? 'on' : ''} onClick={() => setTab('products')}>Products<span className="n">{r?.products.length ?? ''}</span></button>
          <button className={tab === 'campaigns' ? 'on' : ''} onClick={() => setTab('campaigns')}>Campaigns<span className="n">{r?.campaigns.length ?? ''}</span></button>
        </div>
        {tab === 'videos' && (
          <div className="row wrap">
            <div style={{ position: 'relative' }}>
              <Search className="icon dim" style={{ position: 'absolute', left: 10, top: 11 }} />
              <input className="input" style={{ paddingLeft: 32, width: 220 }} placeholder="Creator, product, video ID" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <label className="check small" title="Hook and hold rates take longer to load"><input type="checkbox" checked={withViews} onChange={(e) => setWithViews(e.target.checked)} />Watch rates</label>
            <button className="btn" onClick={() => csv(rows)} disabled={!rows.length}><Download className="icon" />CSV</button>
          </div>
        )}
      </div>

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
          {loading && !r ? <div className="card-pad stack">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} h={36} />)}</div> : rows.length === 0 ? <Empty title="Nothing here">No videos match this view for the selected dates.</Empty> : (
            <div className="table-wrap">
              <table className="t">
                <thead><tr>
                  <th>Video</th><th>Product</th>
                  <Th k="spend">Spend</Th><Th k="revenue">Revenue</Th><Th k="orders">Orders</Th><Th k="roas">ROAS</Th><Th k="cpo">CPO</Th><Th k="ctr">CTR</Th><Th k="cvr">CVR</Th><Th k="fatigue">Fatigue</Th>
                  {edit && <th />}
                </tr></thead>
                <tbody>
                  {rows.slice(0, 300).map((c) => {
                    const tag = c.status === 'EXCLUDED' ? 'excluded' : classify(c, roasT, cpoT);
                    return (
                      <tr key={c.campaign_id + ':' + c.item_id + ':' + c.item_group_id} className="clickable" onClick={() => setOpen(c)}>
                        <td>
                          <div className="row" style={{ gap: 10 }}>
                            <Avatar name={c.creator || (c.is_card ? 'PC' : 'V')} src={c.creator_avatar} />
                            <div style={{ minWidth: 0, maxWidth: 220 }}>
                              <div className="cell-main trunc">{c.is_card ? 'Product card' : c.creator ? '@' + c.creator : 'Video ' + c.item_id}</div>
                              <div className="cell-sub trunc">{c.title || c.campaign}</div>
                            </div>
                          </div>
                        </td>
                        <td><div className="cell-sub trunc" style={{ maxWidth: 180 }}>{c.product}</div></td>
                        <td className="num">{money(c.spend)}</td>
                        <td className="num">{money(c.revenue)}</td>
                        <td className="num">{num(c.orders)}</td>
                        <td className={cls('num', c.spend > 0 && (c.roas >= roasT ? 'up' : 'down'))} style={{ fontWeight: 600 }}>{roas(c.roas)}</td>
                        <td className="num">{c.orders ? money(c.cpo, { cents: true }) : '—'}</td>
                        <td className="num">{(c.ctr * 100).toFixed(2)}%</td>
                        <td className="num">{(c.cvr * 100).toFixed(2)}%</td>
                        <td className="num"><Fatigue v={c.fatigue} /></td>
                        {edit && (
                          <td className="num" onClick={(e) => e.stopPropagation()}>
                            {c.is_card ? null : tag === 'excluded'
                              ? <button className="btn btn-sm" onClick={() => setAct({ kind: 'add_creative', c })}>Add back</button>
                              : <div className="row" style={{ justifyContent: 'flex-end' }}>
                                  <button className="btn btn-sm btn-ok" onClick={() => setAct({ kind: 'creative_boost', c })}>Boost</button>
                                  <button className="btn btn-sm btn-danger" onClick={() => setAct({ kind: 'remove_creative', c })}>Exclude</button>
                                </div>}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {rows.length > 300 && <p className="small dim card-pad">Showing the top 300 by your sort. Use search or CSV for the rest.</p>}
            </div>
          )}
        </Card>
      )}

      {tab === 'products' && (
        <Card>
          {!r ? <div className="card-pad"><Skeleton h={200} /></div> : r.products.length === 0 ? <Empty title="No products with spend" /> : (
            <div className="table-wrap"><table className="t">
              <thead><tr><th>Product</th><th className="num">Spend</th><th className="num">Revenue</th><th className="num">Orders</th><th className="num">ROAS</th><th className="num">CPO</th><th className="num">Share of spend</th>{edit && <th />}</tr></thead>
              <tbody>{r.products.map((p) => (
                <tr key={p.item_group_id}>
                  <td><div className="row" style={{ gap: 10 }}>{p.image ? <img className="thumb" src={p.image} alt="" /> : <span className="thumb" />}<div style={{ minWidth: 0, maxWidth: 360 }}><div className="cell-main trunc">{p.name}</div><div className="cell-sub mono">{p.item_group_id}</div></div></div></td>
                  <td className="num">{money(p.spend)}</td><td className="num">{money(p.revenue)}</td><td className="num">{num(p.orders)}</td>
                  <td className={cls('num', p.roas >= roasT ? 'up' : 'down')} style={{ fontWeight: 600 }}>{roas(p.roas)}</td>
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
          {!r ? <div className="card-pad"><Skeleton h={160} /></div> : (
            <div className="table-wrap"><table className="t">
              <thead><tr><th>Campaign</th><th>Bidding</th><th className="num">Spend</th><th className="num">Revenue</th><th className="num">Orders</th><th className="num">ROAS</th><th className="num">CPO</th>{edit && <th />}</tr></thead>
              <tbody>{r.campaigns.map((c) => (
                <tr key={c.id}>
                  <td><div className="cell-main">{c.name}</div><div className="cell-sub mono">{c.id}</div></td>
                  <td>{c.bid_type === 'CUSTOM' ? <Badge>Target {c.target_roi}x</Badge> : <Badge>{c.bid_type || 'Max delivery'}</Badge>}</td>
                  <td className="num">{money(c.spend)}</td><td className="num">{money(c.revenue)}</td><td className="num">{num(c.orders)}</td>
                  <td className={cls('num', c.roas >= roasT ? 'up' : 'down')} style={{ fontWeight: 600 }}>{roas(c.roas)}</td>
                  <td className="num">{c.orders ? money(c.cpo, { cents: true }) : '—'}</td>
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
          <div className="modal-head" style={{ padding: 24 }}>
            <div className="row" style={{ gap: 12 }}>
              <Avatar name={open.creator || 'V'} src={open.creator_avatar} size={44} />
              <div><h3>{open.creator ? '@' + open.creator : 'Video ' + open.item_id}</h3><p className="small dim">{open.product}</p></div>
            </div>
            <button className="btn btn-sm" onClick={() => setOpen(null)}>Close</button>
          </div>
          <div style={{ padding: '0 24px 24px' }} className="stack">
            {open.title && <p className="muted">{open.title}</p>}
            <div className="grid g3">
              {[['Spend', money(open.spend)], ['Revenue', money(open.revenue)], ['ROAS', roas(open.roas)], ['Orders', num(open.orders)], ['CPO', open.orders ? money(open.cpo, { cents: true }) : '—'], ['Fatigue', open.fatigue ?? '—']].map(([l, v]) => (
                <div key={l as string} className="card stat" style={{ padding: 14 }}><div className="stat-label">{l}</div><div className="stat-value" style={{ fontSize: 20 }}>{v}</div></div>
              ))}
            </div>
            <Card title="This period vs the one before" pad>
              {!open.prior ? <p className="small dim">No spend in the prior period, so there is nothing to compare yet.</p> : (
                <table className="t"><thead><tr><th /><th className="num">Before</th><th className="num">Now</th></tr></thead><tbody>
                  {[['ROAS', roas(open.prior.roas), roas(open.roas)], ['CPO', money(open.prior.cpo, { cents: true }), money(open.cpo, { cents: true })], ['CTR', (open.prior.ctr * 100).toFixed(2) + '%', (open.ctr * 100).toFixed(2) + '%'], ['CVR', (open.prior.cvr * 100).toFixed(2) + '%', (open.cvr * 100).toFixed(2) + '%'], ['Spend', money(open.prior.spend), money(open.spend)]].map(([l, a, b]) => (
                    <tr key={l}><td>{l}</td><td className="num">{a}</td><td className="num" style={{ fontWeight: 600 }}>{b}</td></tr>
                  ))}
                </tbody></table>
              )}
            </Card>
            {(open.hook > 0 || open.hold > 0) && (
              <Card title="Watch rates" pad>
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

      {act && <ActionModal ws={ws} kind={act.kind} creative={act.c} campaign={act.camp ? { id: act.camp.id, name: act.camp.name, target_roi: act.camp.target_roi } : null} days={days} onClose={() => setAct(null)} onDone={() => { setOpen(null); refresh(); }} />}
    </div>
  );
}

export default function GmvPage({ params }: { params: { ws: string } }) {
  return <Suspense><GmvInner ws={params.ws} /></Suspense>;
}
