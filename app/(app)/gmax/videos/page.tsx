'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Search, Rocket, EyeOff, RotateCcw, ExternalLink, SearchX, Eye } from 'lucide-react';
import { useGmax, useReports, postedAt, daysAgo, playerUrl, type ShopSummary } from '@/lib/gmax';
import { classify, effectiveRoasTarget, effectiveCpoTarget } from '@/lib/brief';
import { useSession } from '@/lib/session';
import { sb } from '@/lib/supabase';
import { ShopMark } from '@/components/ImageUpload';
import { VideoFrame } from '@/components/Gmax';
import { VideoFinder } from '@/components/VideoFinder';
import { ActionModal, type ActionKind } from '@/components/ActionModal';
import { Card, Empty, Skeleton, Avatar, Drawer, RoasPill, Meter } from '@/components/ui';
import { creativeName } from '@/lib/creative';
import { shortProduct } from '@/lib/productName';
import { money, roas, num, cls } from '@/lib/format';
import type { Creative } from '@/lib/tiktok';

type F = 'all' | 'scale' | 'pause' | 'watch' | 'excluded' | 'new';
type Sort = 'spend' | 'revenue' | 'roas' | 'newest';
type Row = { c: Creative; ws: string; shop: string; logo: string | null; tag: 'scale' | 'pause' | 'watch' | 'excluded' | null; roasT: number; cover: string | null; rank: number | null; posted: Date | null };
const TAG: Record<string, { l: string; tone: string }> = { scale: { l: 'Scale', tone: 'ok' }, pause: { l: 'Pause', tone: 'no' }, watch: { l: 'Wearing out', tone: 'warn' }, excluded: { l: 'Excluded', tone: 'dim' } };

function VideosInner() {
  const params = useSearchParams();
  const { inView, range, shop, overview } = useGmax();
  const { canEdit } = useSession();
  const ids = useMemo(() => inView.map((w) => w.id), [inView]);
  const { data, loading, errors } = useReports(ids, range);
  const [f, setF] = useState<F>((params.get('f') as F) || 'all');
  const [sort, setSort] = useState<Sort>('spend');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(48);
  const [open, setOpen] = useState<Row | null>(null);
  const [act, setAct] = useState<{ kind: ActionKind; r: Row } | null>(null);
  const [covers, setCovers] = useState<Record<string, { cover: string | null; rank: number | null }>>({});

  useEffect(() => {
    if (!ids.length) return;
    sb().from('hub_video_covers').select('item_id, cover_url, gmv_rank').in('workspace_id', ids).then(({ data: rows }) => {
      const m: Record<string, { cover: string | null; rank: number | null }> = {};
      (rows || []).forEach((r: any) => { m[r.item_id] = { cover: r.cover_url, rank: r.gmv_rank }; });
      (overview || []).forEach((o) => o.finder.forEach((x) => { if (x.cover_url && !m[x.item_id]) m[x.item_id] = { cover: x.cover_url, rank: x.gmv_rank }; }));
      setCovers(m);
    });
  }, [ids.join(','), overview]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => {
    const out: Row[] = [];
    inView.forEach((w) => {
      const d = data[w.id];
      if (!d) return;
      const r = d.report, roasT = effectiveRoasTarget(d.targets, r), cpoT = effectiveCpoTarget(d.targets, r);
      r.creatives.forEach((c) => {
        if (c.is_card || !c.item_id || c.item_id === '-1') return;
        const tag = c.status === 'EXCLUDED' ? 'excluded' : classify(c, roasT, cpoT);
        out.push({ c, ws: w.id, shop: w.name, logo: w.logo_url || null, tag, roasT, cover: covers[c.item_id]?.cover || null, rank: covers[c.item_id]?.rank ?? null, posted: postedAt(c.item_id) });
      });
    });
    return out;
  }, [data, inView, covers]);

  const counts = useMemo(() => ({
    all: rows.filter((r) => r.tag !== 'excluded' && r.c.spend > 0).length, scale: rows.filter((r) => r.tag === 'scale').length, pause: rows.filter((r) => r.tag === 'pause').length,
    watch: rows.filter((r) => r.tag === 'watch').length, excluded: rows.filter((r) => r.tag === 'excluded').length,
    new: (overview || []).filter((o) => ids.includes(o.id)).reduce((a, o: ShopSummary) => a + o.finder.length, 0),
  }), [rows, overview, ids]);

  useEffect(() => setLimit(48), [f, sort, q, range, shop]);
  const list = useMemo(() => {
    const ql = q.toLowerCase();
    const key = (r: Row) => sort === 'newest' ? (r.posted?.getTime() || 0) : sort === 'roas' ? (r.c.spend >= 10 ? r.c.roas : -1) : r.c[sort];
    return rows
      .filter((r) => (f === 'all' ? r.tag !== 'excluded' && r.c.spend > 0 : r.tag === f))
      .filter((r) => !ql || [r.c.creator, r.c.product, r.c.title, r.c.item_id, r.shop].some((v) => String(v || '').toLowerCase().includes(ql)))
      .sort((a, b) => key(b) - key(a));
  }, [rows, f, sort, q]);

  const FILTERS: [F, string][] = [['all', 'Running'], ['scale', 'Scale'], ['pause', 'Pause'], ['watch', 'Wearing out'], ['excluded', 'Excluded'], ['new', 'New picks']];

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row between wrap" style={{ gap: 10 }}>
        <div className="seg">{FILTERS.map(([k, l]) => <button key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{l}<span className="n">{counts[k] || ''}</span></button>)}</div>
        {f !== 'new' && (
          <div className="row wrap">
            <div className="input-icon"><Search className="icon" /><input className="input" style={{ width: 220 }} placeholder="Creator, product, video ID" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <select className="input" style={{ width: 'auto' }} value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
              <option value="spend">Most spend</option><option value="revenue">Most revenue</option><option value="roas">Best ROAS</option><option value="newest">Newest</option>
            </select>
          </div>
        )}
      </div>
      {Object.keys(errors).length > 0 && <div className="alert">{Object.entries(errors).map(([id, e]) => `${inView.find((w) => w.id === id)?.name}: ${e}`).join(' · ')}</div>}

      {f !== 'new' && loading && rows.length > 0 && <p className="small dim">Loading {inView.filter((w) => !data[w.id]).map((w) => w.name).join(', ')}…</p>}
      {f === 'new' ? (
        <div className="stack" style={{ gap: 22 }}>
          {inView.map((w) => (
            <div key={w.id}>
              {inView.length > 1 && <div className="gx-sec"><ShopMark name={w.name} logo={w.logo_url} className="ws-mini" />{w.name}</div>}
              <VideoFinder ws={w.id} />
            </div>
          ))}
        </div>
      ) : loading && !rows.length ? (
        <div className="gx-vgrid">{Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} h={420} />)}</div>
      ) : !list.length ? (
        <Card><Empty icon={SearchX} title="Nothing here">No videos match this view for the selected dates.</Empty></Card>
      ) : (
        <>
          <div className="gx-vgrid">
            {list.slice(0, limit).map((r) => {
              const c = r.c;
              return (
                <button type="button" key={r.ws + c.campaign_id + c.item_id} className="card gx-vcard" onClick={() => setOpen(r)}>
                  <VideoFrame id={c.item_id} cover={r.cover} fallback={c.product_image}>
                    <div className="gx-frame-top">
                      {r.tag ? <span className={cls('gx-tag', TAG[r.tag].tone)}>{TAG[r.tag].l}</span> : <span />}
                      {shop === 'all' && <span title={r.shop}><ShopMark name={r.shop} logo={r.logo} className="ws-mini" /></span>}
                    </div>
                    <div className="gx-frame-bot">
                      <RoasPill v={c.roas} target={r.roasT} />
                      <span>{money(c.revenue)} <small>on {money(c.spend)}</small></span>
                    </div>
                  </VideoFrame>
                  <div className="gx-vbody">
                    <div className="row" style={{ gap: 8, minWidth: 0 }}>
                      <Avatar name={c.creator || '?'} src={c.creator_avatar} size={26} />
                      <div style={{ minWidth: 0, textAlign: 'left' }}><div className="trunc gx-vname">{creativeName(c)}</div><div className="trunc small dim">{shortProduct(c.product)}</div></div>
                    </div>
                    <div className="gx-vstats">
                      <span><b>{num(c.orders)}</b> orders</span>
                      <span>{c.orders ? <><b>{money(c.cpo, { cents: true })}</b> CPO</> : '—'}</span>
                      {c.fatigue !== null && <span title="Fatigue score: higher means it's wearing out"><Meter v={c.fatigue} /></span>}
                    </div>
                    <div className="small dim trunc" style={{ textAlign: 'left' }}>{r.posted ? `Posted ${daysAgo(r.posted)}` : ''}{r.rank ? ` · #${r.rank} organic seller` : ''}</div>
                  </div>
                </button>
              );
            })}
          </div>
          {list.length > limit && <div className="row" style={{ justifyContent: 'center', gap: 12 }}><span className="small dim">Showing {limit} of {list.length}</span><button className="btn btn-sm" onClick={() => setLimit(limit + 48)}>Show more</button></div>}
        </>
      )}

      {open && (
        <Drawer onClose={() => setOpen(null)}>
          <div className="gx-drawer">
            <div className="gx-player"><iframe src={playerUrl(open.c.item_id!, true)} title="Video" allow="autoplay; encrypted-media; fullscreen" /></div>
            <div className="stack" style={{ gap: 14, minWidth: 0 }}>
              <div className="row" style={{ gap: 10 }}>
                <Avatar name={open.c.creator} src={open.c.creator_avatar} size={42} ring />
                <div style={{ minWidth: 0 }}><h3 className="trunc">{creativeName(open.c)}</h3><div className="small dim">{open.shop} · {shortProduct(open.c.product)}</div></div>
              </div>
              {open.c.title && <p className="small muted">{open.c.title}</p>}
              <div className="mini-stats">
                <div><div className="l">Spend</div><div className="v">{money(open.c.spend)}</div></div>
                <div><div className="l">Revenue</div><div className="v">{money(open.c.revenue)}</div></div>
                <div><div className="l">ROAS</div><div className={cls('v', open.c.roas >= open.roasT ? 'up' : 'down')}>{roas(open.c.roas)}</div></div>
              </div>
              <div className="mini-stats">
                <div><div className="l">Orders</div><div className="v">{num(open.c.orders)}</div></div>
                <div><div className="l">CTR · CVR</div><div className="v" style={{ fontSize: 15 }}>{(open.c.ctr * 100).toFixed(2)}% · {(open.c.cvr * 100).toFixed(2)}%</div></div>
                <div><div className="l">Fatigue</div><div className="v">{open.c.fatigue ?? '—'}</div></div>
              </div>
              {open.c.prior && <p className="small">Previous period: <b>{roas(open.c.prior.roas)}</b> ROAS on {money(open.c.prior.spend)} · now <b>{roas(open.c.roas)}</b></p>}
              <div className="small dim">Campaign: {open.c.campaign} · {open.c.status || 'status unknown'}{open.posted ? ` · posted ${daysAgo(open.posted)}` : ''}{open.rank ? ` · #${open.rank} organic seller` : ''}</div>
              <div className="row wrap">
                {canEdit(open.ws) && open.tag !== 'excluded' && <>
                  <button className="btn btn-ok" onClick={() => setAct({ kind: 'creative_boost', r: open })}><Rocket className="icon" />Boost</button>
                  <button className="btn btn-danger" onClick={() => setAct({ kind: 'remove_creative', r: open })}><EyeOff className="icon" />Exclude</button>
                </>}
                {canEdit(open.ws) && open.tag === 'excluded' && <button className="btn" onClick={() => setAct({ kind: 'add_creative', r: open })}><RotateCcw className="icon" />Add back</button>}
                <a className="btn btn-ghost" href={open.c.creator ? `https://www.tiktok.com/@${open.c.creator}/video/${open.c.item_id}` : `https://www.tiktok.com/embed/v2/${open.c.item_id}`} target="_blank" rel="noreferrer"><Eye className="icon" />TikTok<ExternalLink className="icon" /></a>
              </div>
            </div>
          </div>
        </Drawer>
      )}
      {act && <ActionModal ws={act.r.ws} kind={act.kind} creative={act.r.c} days={data[act.r.ws]?.report.daily.length || 7} onClose={() => setAct(null)} onDone={() => setOpen(null)} />}
    </div>
  );
}

export default function VideosPage() {
  return <Suspense><VideosInner /></Suspense>;
}
