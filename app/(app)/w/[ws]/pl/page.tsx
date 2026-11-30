'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Landmark, Wallet, TrendingUp, Percent, RefreshCw, Settings2, Plus, Trash2, Info, ShoppingBag, CalendarDays } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { PageHead } from '@/components/Shell';
import { Card, Empty, Stat, Badge, Skeleton } from '@/components/ui';
import { money, roas, cls } from '@/lib/format';
import { addDays, daysInMonth, fmtDate, monthStart, todayIn } from '@/lib/dates';

type Day = {
  day: string; orders: number; units: number; gross: number; discounts: number; net: number; cogs: number; uncosted: number;
  samples: number; sample_cogs: number; cancelled: number; settled_orders: number; settled_net: number; settlement: number;
  fees: number; affiliate: number; ship_cost: number; other_adj: number; ads_spend: number; ads_revenue: number;
};
type Settings = {
  fixed: { name: string; monthly: number }[]; offsite: { month: string; gmv: number; margin: number }[];
  shipPerOrder: number; sampleShip: number; feeRate: number; affRate: number; refundRate: number; defaultRatio: number;
};
const DEFAULTS: Settings = { fixed: [], offsite: [], shipPerOrder: 0, sampleShip: 0, feeRate: 0.08, affRate: 0.15, refundRate: 0, defaultRatio: 0.25 };
type Period = 'mtd' | 'last_month' | '7d' | '30d' | string; // or 'YYYY-MM'

const n = (v: unknown) => Number(v) || 0;
const sumBy = (rows: Day[], k: keyof Day) => rows.reduce((a, r) => a + n(r[k]), 0);
const pct = (v: number | null) => (v == null || !isFinite(v) ? '—' : `${(v * 100).toFixed(1)}%`);

function periodRange(p: Period, today: string) {
  if (p === 'mtd') return { start: monthStart(today), end: today };
  if (p === '7d') return { start: addDays(today, -6), end: today };
  if (p === '30d') return { start: addDays(today, -29), end: today };
  if (p === 'last_month') { const end = addDays(monthStart(today), -1); return { start: monthStart(end), end }; }
  const start = p + '-01'; const last = addDays(monthStart(addDays(start, 32)), -1);
  return { start, end: last < today ? last : today };
}

/** Rates seen on orders TikTok has already settled. Used to estimate orders not settled yet. */
function observed(rows: Day[]) {
  const sn = sumBy(rows, 'settled_net'), so = sumBy(rows, 'settled_orders');
  if (so < 30 || sn <= 0) return null;
  const aff = sumBy(rows, 'affiliate'), fees = Math.max(0, sumBy(rows, 'fees') - aff), ship = sumBy(rows, 'ship_cost');
  const adj = sumBy(rows, 'settlement') - sn + sumBy(rows, 'fees') + ship;
  return { feeRate: fees / sn, affRate: aff / sn, shipPerOrder: ship / so, adjRate: adj / sn, orders: so };
}

function compute(rows: Day[], s: Settings, rates: ReturnType<typeof observed>, today: string) {
  const net = sumBy(rows, 'net'), orders = sumBy(rows, 'orders');
  const settledNet = sumBy(rows, 'settled_net'), settledOrders = sumBy(rows, 'settled_orders');
  const openNet = Math.max(0, net - settledNet), openOrders = Math.max(0, orders - settledOrders);
  const aff = sumBy(rows, 'affiliate'), feeAll = sumBy(rows, 'fees'), shipAct = sumBy(rows, 'ship_cost');
  const feeRate = rates?.feeRate ?? n(s.feeRate), affRate = rates?.affRate ?? n(s.affRate);
  const fees = Math.max(0, feeAll - aff) + openNet * feeRate;
  const affiliate = aff + openNet * affRate;
  // TikTok-bought labels show up in settlements; otherwise use the shop's own cost per order.
  const tiktokShip = rates && rates.shipPerOrder > 0.05;
  const shipping = tiktokShip ? shipAct + openOrders * rates!.shipPerOrder : orders * n(s.shipPerOrder);
  // Settled orders: whatever TikTok paid beyond net sales − fees − commissions − shipping (refunds, subsidies, adjustments).
  const adjSettled = sumBy(rows, 'settlement') - settledNet + feeAll + shipAct;
  const adjustments = adjSettled - openNet * n(s.refundRate) + sumBy(rows, 'other_adj');
  const cogs = sumBy(rows, 'cogs');
  const samples = sumBy(rows, 'sample_cogs') + sumBy(rows, 'samples') * n(s.sampleShip);
  const grossProfit = net - cogs - fees - affiliate - shipping + adjustments - samples;
  const ads = sumBy(rows, 'ads_spend'), adsRev = sumBy(rows, 'ads_revenue');
  let fixed = 0, offsiteGmv = 0, offsiteProfit = 0;
  for (const r of rows) {
    const dim = daysInMonth(r.day);
    fixed += s.fixed.reduce((a, f) => a + n(f.monthly), 0) / dim;
    const o = s.offsite.find((x) => x.month === r.day.slice(0, 7));
    if (o) {
      // A month in progress is entered month-to-date, so spread it over the days so far.
      const span = r.day.slice(0, 7) === today.slice(0, 7) ? Number(today.slice(8, 10)) : dim;
      offsiteGmv += n(o.gmv) / span; offsiteProfit += (n(o.gmv) * n(o.margin)) / span;
    }
  }
  const contribution = grossProfit - ads;
  const profit = contribution - fixed + offsiteProfit;
  const keep = net ? grossProfit / net : 0;
  return {
    gross: sumBy(rows, 'gross'), discounts: sumBy(rows, 'discounts'), net, orders, units: sumBy(rows, 'units'), cogs, fees, affiliate, shipping,
    adjustments, samples, sampleCount: sumBy(rows, 'samples'), grossProfit, ads, adsRev, contribution, fixed, offsiteGmv, offsiteProfit, profit,
    margin: net + offsiteGmv ? profit / (net + offsiteGmv) : null, breakEven: keep > 0 ? 1 / keep : null,
    settledShare: net ? settledNet / net : 0, uncosted: sumBy(rows, 'uncosted'), feeRate, affRate, usingObserved: !!rates,
  };
}

export default function PlPage({ params }: { params: { ws: string } }) {
  const ws = params.ws;
  const { workspaces, canEdit, toast } = useSession();
  const shop = workspaces.find((w) => w.id === ws);
  const edit = canEdit(ws);
  const [tshop, setTshop] = useState<any | null | undefined>(undefined);
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [period, setPeriod] = useState<Period>('mtd');
  const [rows, setRows] = useState<Day[] | null>(null);
  const [rateRows, setRateRows] = useState<Day[] | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [tick, setTick] = useState(0);
  const tz = tshop?.tz || 'America/Los_Angeles';
  const today = todayIn(tz);
  const { start, end } = periodRange(period, today);

  useEffect(() => {
    sb().from('hub_tts_shops_public').select('*').eq('workspace_id', ws).maybeSingle().then(({ data }) => setTshop(data || null));
    sb().from('hub_pl_settings').select('data').eq('workspace_id', ws).maybeSingle().then(({ data }) => setSettings({ ...DEFAULTS, ...(data?.data || {}) }));
  }, [ws, tick]);

  useEffect(() => {
    if (!tshop) return;
    setRows(null);
    sb().rpc('hub_pl_daily', { ws, d1: start, d2: end, default_ratio: settings.defaultRatio }).then(({ data, error }) => {
      if (error) toast(error.message, true);
      setRows((data as Day[]) || []);
    });
  }, [ws, tshop, start, end, settings.defaultRatio, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  // Fee and commission rates come from the last 60 days of settled orders, whatever period is shown.
  useEffect(() => {
    if (!tshop) return;
    sb().rpc('hub_pl_daily', { ws, d1: addDays(today, -60), d2: today, default_ratio: settings.defaultRatio }).then(({ data }) => setRateRows((data as Day[]) || []));
  }, [ws, tshop, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const rates = useMemo(() => (rateRows ? observed(rateRows) : null), [rateRows]);
  const t = useMemo(() => (rows ? compute(rows, settings, rates, today) : null), [rows, settings, rates, today]);
  const daily = useMemo(() => (rows || []).filter((r) => r.day <= today).map((r) => ({ ...r, c: compute([r], settings, rates, today) })).reverse(), [rows, settings, rates, today]);
  const months = useMemo(() => {
    const out: string[] = []; let m = monthStart(today);
    for (let i = 0; i < 6; i++) { m = monthStart(addDays(m, -1)); out.push(m.slice(0, 7)); }
    return out.slice(1);
  }, [today]);

  async function syncNow() {
    setSyncing(true);
    const r = await fetch(`/api/tts/sync?ws=${ws}`, { method: 'POST' }).then((x) => x.json()).catch(() => ({ error: 'Sync failed' }));
    setSyncing(false);
    if (r.error) toast(r.error, true); else if (r.busy) toast(r.message); else toast(r.orders?.mode === 'backfill' ? `Loaded ${r.orders.saved} more orders. History is still loading.` : 'Synced');
    setTick((x) => x + 1);
  }
  async function saveSettings() {
    if (!draft) return;
    const clean: Settings = {
      ...draft, shipPerOrder: n(draft.shipPerOrder), sampleShip: n(draft.sampleShip),
      fixed: draft.fixed.filter((f) => f.name.trim()).map((f) => ({ name: f.name.trim(), monthly: n(f.monthly) })),
      offsite: draft.offsite.filter((o) => /^\d{4}-\d{2}$/.test(o.month)).map((o) => ({ month: o.month, gmv: n(o.gmv), margin: n(o.margin) })).sort((a, b) => a.month.localeCompare(b.month)),
    };
    const { error } = await sb().from('hub_pl_settings').upsert({ workspace_id: ws, data: clean, updated_at: new Date().toISOString() });
    if (error) return toast(error.message, true);
    setSettings(clean); setDraft(null); toast('P&L settings saved');
  }

  if (tshop === undefined) return <div className="page"><Skeleton h={300} /></div>;
  if (!tshop) {
    return (
      <div className="page">
        <PageHead kicker={shop?.name} title="P&L" sub="Profit and loss from real TikTok Shop orders and settlements." />
        <Card pad><Empty icon={ShoppingBag} title="Connect TikTok Shop first" action={<Link className="btn btn-primary" href={`/w/${ws}/settings#tiktok-shop`}>Go to Shop settings</Link>}>
          The P&L reads orders, TikTok fees, creator commissions and payouts straight from TikTok Shop. The shop owner authorizes it once from their main Seller Center account.
        </Empty></Card>
      </div>
    );
  }

  const loading = !t;
  const lines: { label: string; v: number; sub?: string; strong?: boolean; tone?: 'up' | 'down'; indent?: boolean }[] = t ? [
    { label: 'Gross sales', v: t.gross, sub: `${t.orders.toLocaleString()} orders · ${t.units.toLocaleString()} units` },
    { label: 'Seller discounts', v: -t.discounts, indent: true },
    { label: 'Net sales', v: t.net, strong: true },
    { label: 'Product cost (COGS)', v: -t.cogs, indent: true, sub: t.uncosted > 0 ? `${money(t.uncosted)} of sales has no product cost, estimated at ${Math.round(settings.defaultRatio * 100)}%` : undefined },
    { label: 'TikTok fees', v: -t.fees, indent: true, sub: `${pct(t.feeRate)} on orders not settled yet${t.usingObserved ? ' (rate from settled orders)' : ' (from settings)'}` },
    { label: 'Creator commissions', v: -t.affiliate, indent: true, sub: `${pct(t.affRate)} on orders not settled yet` },
    { label: 'Shipping', v: -t.shipping, indent: true },
    { label: 'Refunds & TikTok adjustments', v: t.adjustments, indent: true, sub: 'From settlements: refunds, platform discount reimbursements, other adjustments' },
    { label: 'Samples', v: -t.samples, indent: true, sub: t.sampleCount ? `${t.sampleCount} sample orders (product + shipping)` : undefined },
    { label: 'Gross profit before ads', v: t.grossProfit, strong: true, sub: t.net ? `${pct(t.grossProfit / t.net)} of net sales` : undefined },
    { label: 'GMV Max ad spend', v: -t.ads, indent: true, sub: t.ads ? `${roas(t.adsRev / t.ads)} ROAS · break-even ${t.breakEven ? roas(t.breakEven) : '—'}` : undefined },
    { label: 'Profit after ads', v: t.contribution, strong: true },
    ...(t.fixed ? [{ label: 'Fixed costs', v: -t.fixed, indent: true, sub: settings.fixed.filter((f) => n(f.monthly)).map((f) => f.name).join(', ') }] : []),
    ...(t.offsiteProfit ? [{ label: 'Off-TikTok profit', v: t.offsiteProfit, indent: true, sub: `${money(t.offsiteGmv)} sales off TikTok` }] : []),
    { label: 'Net profit', v: t.profit, strong: true, tone: t.profit >= 0 ? 'up' : 'down' },
  ] : [];
  const maxAbs = Math.max(1, ...daily.map((d) => Math.abs(d.c.contribution)));
  const D = draft;

  return (
    <div className="page">
      <PageHead kicker={shop?.name} title="P&L" sub={`Real orders and TikTok settlements, ${fmtDate(start)} to ${fmtDate(end, true)}`}>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <div className="seg">
            {(['mtd', 'last_month', '7d', '30d'] as Period[]).map((p) => (
              <button key={p} className={cls(period === p && 'on')} onClick={() => setPeriod(p)}>{({ mtd: 'This month', last_month: 'Last month', '7d': '7 days', '30d': '30 days' } as any)[p]}</button>
            ))}
          </div>
          <select className="select" style={{ width: 130, height: 36 }} value={/^\d{4}-\d{2}$/.test(period) ? period : ''} onChange={(e) => e.target.value && setPeriod(e.target.value)}>
            <option value="">Earlier…</option>
            {months.map((m) => <option key={m} value={m}>{new Date(m + '-15').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</option>)}
          </select>
          <button className="btn btn-sm" onClick={syncNow} disabled={syncing}><RefreshCw className={cls('icon', syncing && 'spin')} />{syncing ? 'Syncing…' : 'Sync now'}</button>
        </div>
      </PageHead>

      {tshop.sync_mode !== 'live' && (
        <Card className="mb16" pad tone="warn"><div className="row" style={{ gap: 10 }}><Badge tone="warn">Loading history</Badge>
          <span className="small">Order history is still loading in the background (it can take an hour for a big shop). Numbers below fill in as it goes.</span></div></Card>
      )}
      {tshop.last_error && <Card className="mb16" pad><span className="small down">Last sync problem: {tshop.last_error}</span></Card>}

      <div className="grid g4">
        <Stat night icon={Landmark} label="Net profit" value={loading ? '…' : money(t!.profit)} tone={t && t.profit < 0 ? 'no' : undefined}
          foot={t ? `${pct(t.margin)} margin${t.offsiteProfit || t.fixed ? ' · after fixed costs & off-TikTok' : ''}` : ''} />
        <Stat icon={Wallet} label="Net sales" value={loading ? '…' : money(t!.net)} foot={t ? `${t.orders.toLocaleString()} orders · ${money(t.orders ? t.net / t.orders : 0, { cents: true })} AOV` : ''} />
        <Stat icon={TrendingUp} label="Profit before ads" value={loading ? '…' : money(t!.grossProfit)} foot={t ? `break-even ROAS ${t.breakEven ? roas(t.breakEven) : '—'}` : ''} />
        <Stat icon={Percent} label="Ad spend" value={loading ? '…' : money(t!.ads)} foot={t && t.ads ? `${roas(t.adsRev / t.ads)} ROAS · ${pct(t.ads / (t.net || 1))} of sales` : 'GMV Max'} />
      </div>

      <div className="grid g2 mt16" style={{ alignItems: 'start' }}>
        <Card icon={Landmark} title="Profit & loss" sub={t ? `${pct(t.settledShare)} of sales already settled by TikTok (actual fees); the rest is estimated` : ''}>
          {loading ? <div className="card-pad stack"><Skeleton h={30} /><Skeleton h={30} /><Skeleton h={30} /><Skeleton h={30} /></div> : (
            <table className="t">
              <tbody>{lines.map((l) => (
                <tr key={l.label} style={l.strong ? { background: 'var(--bg-alt)' } : undefined}>
                  <td style={{ paddingLeft: l.indent ? 28 : undefined }}>
                    <div className={l.strong ? 'cell-main' : undefined} style={l.strong ? { fontWeight: 700 } : undefined}>{l.label}</div>
                    {l.sub && <div className="cell-sub">{l.sub}</div>}
                  </td>
                  <td className={cls('num', l.tone, l.strong && l.v < 0 && 'down')} style={{ fontWeight: l.strong ? 700 : 500, whiteSpace: 'nowrap' }}>{money(l.v)}</td>
                  <td className="num dim small" style={{ width: 64 }}>{t!.net && l.label !== 'Gross sales' ? pct(l.v / t!.net) : ''}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </Card>

        <Card icon={CalendarDays} title="By day" sub="Profit after ads (before fixed costs)">
          {loading ? <div className="card-pad stack"><Skeleton h={30} /><Skeleton h={30} /></div> : daily.length === 0 ? <Empty title="No days yet" /> : (
            <div className="table-wrap" style={{ maxHeight: 620, overflowY: 'auto' }}><table className="t">
              <thead><tr><th>Day</th><th className="num">Orders</th><th className="num">Net sales</th><th className="num">Ads</th><th className="num">Profit</th><th style={{ width: 90 }} /></tr></thead>
              <tbody>{daily.map((d) => (
                <tr key={d.day}>
                  <td>{fmtDate(d.day)}{d.day === today && <span className="cell-sub"> today</span>}</td>
                  <td className="num">{d.orders.toLocaleString()}</td>
                  <td className="num">{money(n(d.net))}</td>
                  <td className="num">{money(n(d.ads_spend))}</td>
                  <td className={cls('num', d.c.contribution < 0 ? 'down' : 'up')} style={{ fontWeight: 600 }}>{money(d.c.contribution)}</td>
                  <td><div style={{ height: 8, borderRadius: 4, width: `${Math.max(3, (Math.abs(d.c.contribution) / maxAbs) * 100)}%`, background: d.c.contribution < 0 ? 'var(--down, #e5484d)' : 'var(--ok, #12a150)', opacity: 0.75 }} /></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </Card>
      </div>

      <Card className="mt16" icon={Settings2} title="P&L settings" sub="Costs TikTok doesn't know about. Product costs are set per product on Products & profit."
        action={edit && !D ? <button className="btn btn-sm" onClick={() => setDraft(JSON.parse(JSON.stringify(settings)))}>Edit</button> : undefined} pad>
        {!D ? (
          <div className="grid g3 small">
            <div><div className="muted">Fixed costs / month</div><div className="cell-main">{money(settings.fixed.reduce((a, f) => a + n(f.monthly), 0))}</div>
              <div className="cell-sub">{settings.fixed.filter((f) => n(f.monthly)).map((f) => `${f.name} ${money(n(f.monthly))}`).join(' · ') || 'None'}</div></div>
            <div><div className="muted">Shipping</div><div className="cell-main">{money(settings.shipPerOrder, { cents: true })} per order</div>
              <div className="cell-sub">{money(settings.sampleShip, { cents: true })} per sample{rates && rates.shipPerOrder > 0.05 ? ` · TikTok labels detected, using ${money(rates.shipPerOrder, { cents: true })}/order from settlements` : ''}</div></div>
            <div><div className="muted">Off-TikTok sales</div><div className="cell-main">{settings.offsite.length ? `${settings.offsite.length} months entered` : 'None'}</div>
              <div className="cell-sub">{settings.offsite.slice(-2).map((o) => `${o.month}: ${money(n(o.gmv))} at ${Math.round(n(o.margin) * 100)}%`).join(' · ')}</div></div>
          </div>
        ) : (
          <div className="stack">
            <div className="grid g3">
              <div className="field"><label>Shipping per order ($)</label><input className="input" inputMode="decimal" value={D.shipPerOrder} onChange={(e) => setDraft({ ...D, shipPerOrder: e.target.value as any })} /><span className="hint">Ignored when TikTok buys the labels (taken from settlements).</span></div>
              <div className="field"><label>Shipping per sample ($)</label><input className="input" inputMode="decimal" value={D.sampleShip} onChange={(e) => setDraft({ ...D, sampleShip: e.target.value as any })} /></div>
              <div className="field"><label>Product cost when unknown (% of price)</label><input className="input" inputMode="decimal" value={Math.round(n(D.defaultRatio) * 1000) / 10} onChange={(e) => setDraft({ ...D, defaultRatio: n(e.target.value) / 100 })} /></div>
              <div className="field"><label>TikTok fee % before settlement data</label><input className="input" inputMode="decimal" value={Math.round(n(D.feeRate) * 1000) / 10} onChange={(e) => setDraft({ ...D, feeRate: n(e.target.value) / 100 })} /><span className="hint">Replaced automatically once 30+ orders have settled.</span></div>
              <div className="field"><label>Creator commission % before settlement data</label><input className="input" inputMode="decimal" value={Math.round(n(D.affRate) * 1000) / 10} onChange={(e) => setDraft({ ...D, affRate: n(e.target.value) / 100 })} /></div>
              <div className="field"><label>Expected refunds % (unsettled orders)</label><input className="input" inputMode="decimal" value={Math.round(n(D.refundRate) * 1000) / 10} onChange={(e) => setDraft({ ...D, refundRate: n(e.target.value) / 100 })} /></div>
            </div>
            <div>
              <div className="row" style={{ justifyContent: 'space-between' }}><b className="small">Fixed costs (monthly)</b>
                <button className="btn btn-ghost btn-sm" onClick={() => setDraft({ ...D, fixed: [...D.fixed, { name: '', monthly: 0 }] })}><Plus className="icon" />Add</button></div>
              {D.fixed.map((f, i) => (
                <div key={i} className="row mt8" style={{ gap: 8 }}>
                  <input className="input" placeholder="e.g. Creator retainers" value={f.name} onChange={(e) => { const x = [...D.fixed]; x[i] = { ...f, name: e.target.value }; setDraft({ ...D, fixed: x }); }} />
                  <input className="input num" style={{ width: 130 }} inputMode="decimal" placeholder="$ / month" value={f.monthly} onChange={(e) => { const x = [...D.fixed]; x[i] = { ...f, monthly: e.target.value as any }; setDraft({ ...D, fixed: x }); }} />
                  <button className="btn btn-ghost btn-icon btn-sm" aria-label="Remove" onClick={() => setDraft({ ...D, fixed: D.fixed.filter((_, j) => j !== i) })}><Trash2 className="icon" /></button>
                </div>
              ))}
            </div>
            <div>
              <div className="row" style={{ justifyContent: 'space-between' }}><b className="small">Off-TikTok sales (website, Amazon…) by month</b>
                <button className="btn btn-ghost btn-sm" onClick={() => setDraft({ ...D, offsite: [...D.offsite, { month: today.slice(0, 7), gmv: 0, margin: 0.5 }] })}><Plus className="icon" />Add month</button></div>
              {D.offsite.map((o, i) => (
                <div key={i} className="row mt8" style={{ gap: 8 }}>
                  <input className="input" type="month" style={{ width: 170 }} value={o.month} onChange={(e) => { const x = [...D.offsite]; x[i] = { ...o, month: e.target.value }; setDraft({ ...D, offsite: x }); }} />
                  <input className="input num" style={{ width: 140 }} inputMode="decimal" placeholder="Sales $" value={o.gmv} onChange={(e) => { const x = [...D.offsite]; x[i] = { ...o, gmv: e.target.value as any }; setDraft({ ...D, offsite: x }); }} />
                  <input className="input num" style={{ width: 110 }} inputMode="decimal" placeholder="Margin %" value={Math.round(n(o.margin) * 100)} onChange={(e) => { const x = [...D.offsite]; x[i] = { ...o, margin: n(e.target.value) / 100 }; setDraft({ ...D, offsite: x }); }} />
                  <span className="small muted">% margin</span>
                  <button className="btn btn-ghost btn-icon btn-sm" aria-label="Remove" onClick={() => setDraft({ ...D, offsite: D.offsite.filter((_, j) => j !== i) })}><Trash2 className="icon" /></button>
                </div>
              ))}
              <p className="hint">For the current month, enter sales so far; it's spread over the days elapsed.</p>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn btn-primary" onClick={() => saveSettings()}>Save</button>
              <button className="btn" onClick={() => setDraft(null)}>Cancel</button>
            </div>
          </div>
        )}
      </Card>

      <Card className="mt16" icon={Info} title="Where the numbers come from" pad>
        <p className="small muted" style={{ margin: 0 }}>
          Orders and settlements come straight from TikTok Shop; ad spend from GMV Max. TikTok settles an order a few days after delivery. Settled orders use the actual fees, creator commissions, shipping labels and refunds TikTok charged; newer orders use the rates seen on the last 60 days of settled orders. Product cost uses the costs on <Link href={`/w/${ws}/profit`}>Products & profit</Link>. Cancelled orders are left out; free samples are counted as a cost. Days follow the shop&apos;s time zone ({tz}).
        </p>
      </Card>
    </div>
  );
}
