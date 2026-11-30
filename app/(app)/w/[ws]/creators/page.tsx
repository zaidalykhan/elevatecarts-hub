'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Plus, Upload, Search, LayoutGrid, List, Download, ExternalLink, Users, Zap, DollarSign, PieChart, UserPlus } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { PageHead, CreatorTabs } from '@/components/Shell';
import { Card, Empty, Stat, Avatar, Badge, Drawer, DrawerHero, Modal, Skeleton, useLocal } from '@/components/ui';
import { FormModal, parseTable, type FieldDef } from '@/components/Form';
import { STAGES, stageLabel, RETAINER_STATUS, SAMPLE_STATUS, label } from '@/lib/constants';
import { money, compact, cls, ago } from '@/lib/format';
import { fmtDate } from '@/lib/dates';
import { useGmv } from '@/lib/useGmv';

const STAGE_COLOR: Record<string, string> = { prospect: '#a1a1aa', contacted: '#00a9e4', sample_sent: '#f59e0b', posted: '#b43bdd', active: '#22c55e', retainer: '#ff0a7f', paused: '#71717a', dropped: '#e11d48' };

const FIELDS: FieldDef[] = [
  { k: 'handle', label: 'TikTok handle', required: true, placeholder: 'without @', half: true },
  { k: 'name', label: 'Name', half: true },
  { k: 'stage', label: 'Stage', type: 'select', options: STAGES, required: true, half: true },
  { k: 'owner_name', label: 'Owner on our team', half: true },
  { k: 'followers', label: 'Followers', type: 'number', half: true },
  { k: 'commission_rate', label: 'Commission %', type: 'number', half: true },
  { k: 'gmv', label: 'Lifetime GMV ($)', type: 'number', half: true },
  { k: 'videos', label: 'Videos posted', type: 'number', half: true },
  { k: 'email', label: 'Email', type: 'email', half: true },
  { k: 'phone', label: 'Phone / WhatsApp', half: true },
  { k: 'last_contact', label: 'Last contact', type: 'date', half: true },
  { k: 'tags', label: 'Tags', type: 'tags', placeholder: 'beauty, top-10, spanish', half: true },
  { k: 'notes', label: 'Notes', type: 'textarea' },
];

/** GMV Max gives display names (often with emoji), not @handles: only real handles get an @. */
const who = (c: any) => (c.source === 'gmv_max' && c.handle === c.tiktok_name ? c.handle : '@' + c.handle);
const adRoas = (c: any) => (Number(c.ads_spend_30d) > 0 ? Number(c.ads_revenue_30d) / Number(c.ads_spend_30d) : null);
const profileUrl = (c: any) => (c.source === 'gmv_max' && c.handle === c.tiktok_name
  ? `https://www.tiktok.com/search/user?q=${encodeURIComponent(c.handle)}` : `https://www.tiktok.com/@${c.handle}`);

export default function CreatorsPage({ params }: { params: { ws: string } }) {
  const ws = params.ws;
  const { canEdit, toast, workspaces } = useSession();
  const edit = canEdit(ws);
  const shop = workspaces.find((w) => w.id === ws);
  const [rows, setRows] = useState<any[] | null>(null);
  const [mode, setMode] = useLocal<'board' | 'table'>('hub:creatorsMode', 'table');
  const [q, setQ] = useState('');
  const [form, setForm] = useState<any | null>(null);
  const [open, setOpen] = useState<any | null>(null);
  const [importing, setImporting] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const load = () => sb().from('hub_creators').select('*').eq('workspace_id', ws).order('ads_revenue_30d', { ascending: false }).order('gmv', { ascending: false }).then(({ data }) => setRows(data || []));
  const [syncing, setSyncing] = useState(false);
  async function syncNow() {
    setSyncing(true);
    const r = await fetch(`/api/creators/sync?ws=${ws}`, { method: 'POST' }).then((x) => x.json()).catch(() => ({ error: 'Sync failed' }));
    setSyncing(false);
    if (r.error) toast(r.error, true); else { toast(r.added ? `${r.added} new creators added from GMV Max` : 'Up to date: no new sellers in GMV Max'); load(); }
  }
  const lastSync = useMemo(() => (rows || []).reduce((a: string | null, c: any) => (c.ads_synced_at && (!a || c.ads_synced_at > a) ? c.ads_synced_at : a), null), [rows]);
  useEffect(() => { load(); }, [ws]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(() => {
    const ql = q.toLowerCase().replace('@', '');
    return (rows || []).filter((c) => !ql || [c.handle, c.name, c.owner_name, ...(c.tags || [])].some((v) => String(v || '').toLowerCase().includes(ql)));
  }, [rows, q]);

  const stats = useMemo(() => {
    const r = rows || [];
    const active = r.filter((c) => ['active', 'retainer'].includes(c.stage));
    const gmv = r.reduce((a, c) => a + Number(c.gmv || 0), 0);
    const top = [...r].sort((a, b) => b.gmv - a.gmv)[0];
    return { total: r.length, active: active.length, gmv, topShare: gmv && top ? (Number(top.gmv) / gmv) * 100 : 0, top };
  }, [rows]);

  async function save(v: Record<string, any>) {
    v.handle = String(v.handle || '').replace(/^@/, '').trim();
    const payload = { ...v, workspace_id: ws, gmv: v.gmv ?? 0, videos: v.videos ?? 0 };
    const { error } = form?.id ? await sb().from('hub_creators').update(payload).eq('id', form.id) : await sb().from('hub_creators').insert(payload);
    if (error) return error.message.includes('duplicate') ? 'That handle is already in this shop.' : error.message;
    toast(form?.id ? 'Saved' : 'Creator added');
    setForm(null); load();
  }

  async function moveStage(id: string, stage: string) {
    setRows((rs) => (rs || []).map((c) => (c.id === id ? { ...c, stage } : c)));
    const { error } = await sb().from('hub_creators').update({ stage }).eq('id', id);
    if (error) { toast(error.message, true); load(); }
  }

  function exportCsv() {
    const head = ['handle', 'name', 'stage', 'owner_name', 'followers', 'gmv', 'videos', 'commission_rate', 'email', 'phone', 'last_contact', 'tags', 'notes'];
    const body = (rows || []).map((c) => head.map((h) => `"${String(Array.isArray(c[h]) ? c[h].join(', ') : c[h] ?? '').replace(/"/g, '""')}"`).join(','));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([[head.join(','), ...body].join('\n')], { type: 'text/csv' }));
    a.download = `${shop?.name || 'shop'}-creators.csv`; a.click();
  }

  return (
    <div className="page">
      <CreatorTabs ws={ws} />
      <PageHead title="Creator pipeline" sub={<>Every creator from first message to retainer, with who owns them. Creators who sell through GMV Max are added automatically{lastSync ? <> · updated {ago(lastSync)}</> : null}.</>}>
        <div className="input-icon"><Search className="icon" /><input className="input" style={{ width: 210 }} placeholder="Search handle, tag, owner" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="seg"><button className={mode === 'board' ? 'on' : ''} onClick={() => setMode('board')} aria-label="Board"><LayoutGrid className="icon" /></button><button className={mode === 'table' ? 'on' : ''} onClick={() => setMode('table')} aria-label="Table"><List className="icon" /></button></div>
        <button className="btn" onClick={exportCsv} disabled={!rows?.length}><Download className="icon" />CSV</button>
        {edit && shop?.advertiser_id && <button className="btn" onClick={syncNow} disabled={syncing}><RefreshCw className={cls('icon', syncing && 'spin')} />{syncing ? 'Syncing…' : 'Sync from GMV Max'}</button>}
        {edit && <button className="btn" onClick={() => setImporting(true)}><Upload className="icon" />Import</button>}
        {edit && <button className="btn btn-primary" onClick={() => setForm({ stage: 'prospect' })}><Plus className="icon" />Add creator</button>}
      </PageHead>

      {rows && rows.length > 0 && <div className="grid g4">
        <Stat night icon={Users} label="Creators" value={stats.total} foot="in this shop's pipeline" />
        <Stat icon={Zap} label="Selling now" value={stats.active} foot="active or on retainer" />
        <Stat icon={DollarSign} label="Creator GMV" value={money(stats.gmv)} foot="as recorded here" />
        <Stat icon={PieChart} label="Top creator share" value={stats.topShare ? stats.topShare.toFixed(0) + '%' : '—'} tone={stats.topShare > 40 ? 'no' : undefined} foot={stats.top ? `@${stats.top.handle}${stats.topShare > 40 ? ' · concentration risk' : ''}` : ''} />
      </div>}

      <div className="mt16">
        {!rows ? <Skeleton h={320} /> : rows.length === 0 ? (
          <Card><Empty icon={UserPlus} title="No creators yet" action={edit ? <div className="row" style={{ justifyContent: 'center' }}>{shop?.advertiser_id && <button className="btn btn-primary" onClick={syncNow} disabled={syncing}>{syncing ? 'Syncing…' : 'Add sellers from GMV Max'}</button>}<button className="btn" onClick={() => setImporting(true)}>Import a sheet</button><button className="btn" onClick={() => setForm({ stage: 'prospect' })}>Add creator</button></div> : null}>Creators whose videos sell through GMV Max are added automatically every 30 minutes. You can also paste your Google Sheet or add creators one by one.</Empty></Card>
        ) : mode === 'board' ? (
          <div className="board">
            {STAGES.map((s) => {
              const col = list.filter((c) => c.stage === s.v);
              return (
                <div key={s.v} className={cls('col', over === s.v && 'drop')}
                  onDragOver={(e) => { if (edit) { e.preventDefault(); setOver(s.v); } }} onDragLeave={() => setOver(null)}
                  onDrop={() => { if (drag) moveStage(drag, s.v); setDrag(null); setOver(null); }}>
                  <div className="col-head"><span className="row" style={{ gap: 0 }}><i className="stage-dot" style={{ background: STAGE_COLOR[s.v] }} />{s.l}</span><span className="n">{col.length}</span></div>
                  <div className="col-body">
                    {col.slice(0, 60).map((c) => (
                      <div key={c.id} className="kcard" draggable={edit} onDragStart={() => setDrag(c.id)} onClick={() => setOpen(c)}>
                        <div className="row" style={{ gap: 10 }}><Avatar name={c.handle} src={c.avatar_url} size={30} /><div className="grow" style={{ minWidth: 0 }}><div className="trunc" style={{ fontWeight: 700 }}>{who(c)}</div><div className="small dim">{Number(c.ads_revenue_30d) > 0 ? `${money(c.ads_revenue_30d)} ad sales · 30d` : c.followers ? compact(c.followers) + ' followers' : 'followers unknown'}</div></div></div>
                        <div className="row between mt8" style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}><span className="small dim">{c.owner_name || 'No owner'}</span>{Number(c.gmv) > 0 ? <span className="metric-pill ok">{money(c.gmv)}</span> : <span className="metric-pill none">$0</span>}</div>
                      </div>
                    ))}
                    {col.length > 60 && <p className="small dim">+{col.length - 60} more (use table view)</p>}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <Card>
            <div className="table-wrap"><table className="t">
              <thead><tr><th>Creator</th><th>Stage</th><th className="hide-md">Owner</th><th className="num" title="GMV Max sales from their videos, last 30 days">Ad sales 30d</th><th className="num">Ad ROAS</th><th className="num hide-lg">Followers</th><th className="num hide-md">GMV</th><th className="num hide-lg">Commission</th><th className="hide-lg">Last contact</th></tr></thead>
              <tbody>{list.map((c) => (
                <tr key={c.id} className="clickable" onClick={() => setOpen(c)}>
                  <td><div className="row" style={{ gap: 10 }}><Avatar name={c.handle} src={c.avatar_url} /><div style={{ minWidth: 0 }}><div className="cell-main trunc" style={{ maxWidth: 220 }}>{who(c)}</div><div className="cell-sub">{c.name || (c.source === 'gmv_max' ? 'Added from GMV Max' : '')}</div></div></div></td>
                  <td><Badge tone={c.stage === 'retainer' ? 'accent' : c.stage === 'active' ? 'ok' : c.stage === 'dropped' ? 'no' : undefined}>{stageLabel(c.stage)}</Badge></td>
                  <td className="hide-md">{c.owner_name || <span className="dim">—</span>}</td>
                  <td className="num">{Number(c.ads_revenue_30d) > 0 ? money(c.ads_revenue_30d) : <span className="dim">—</span>}{Number(c.ads_orders_30d) > 0 && <div className="cell-sub">{c.ads_orders_30d} orders · {c.ads_videos_30d} videos</div>}</td>
                  <td className="num">{adRoas(c) == null ? <span className="dim">—</span> : <span className={cls(adRoas(c)! < 1.5 && 'down')}>{adRoas(c)!.toFixed(2)}x</span>}</td>
                  <td className="num hide-lg">{c.followers ? compact(c.followers) : '—'}</td>
                  <td className="num hide-md">{money(c.gmv)}</td>
                  <td className="num hide-lg">{c.commission_rate ? c.commission_rate + '%' : '—'}</td>
                  <td className="hide-lg">{fmtDate(c.last_contact) || <span className="dim">—</span>}</td>
                </tr>
              ))}</tbody>
            </table></div>
          </Card>
        )}
      </div>

      {open && <CreatorDrawer ws={ws} c={open} edit={edit} onClose={() => setOpen(null)} onEdit={() => { setForm(open); setOpen(null); }} />}
      {form && <FormModal title={form.id ? 'Edit creator' : 'Add creator'} fields={FIELDS} initial={form} onClose={() => setForm(null)} onSubmit={save}
        danger={form.id ? { label: 'Delete', onClick: async () => { await sb().from('hub_creators').delete().eq('id', form.id); setForm(null); load(); toast('Deleted'); } } : undefined} />}
      {importing && <ImportModal ws={ws} existing={new Set((rows || []).map((c) => c.handle.toLowerCase()))} onClose={() => setImporting(false)} onDone={() => { setImporting(false); load(); }} />}
    </div>
  );
}

function CreatorDrawer({ ws, c, edit, onClose, onEdit }: { ws: string; c: any; edit: boolean; onClose: () => void; onEdit: () => void }) {
  const [rel, setRel] = useState<{ retainers: any[]; samples: any[] } | null>(null);
  useEffect(() => {
    Promise.all([
      sb().from('hub_retainers').select('*').eq('creator_id', c.id).order('created_at', { ascending: false }),
      sb().from('hub_samples').select('*').eq('creator_id', c.id).order('requested_at', { ascending: false }),
    ]).then(([r, s]) => setRel({ retainers: r.data || [], samples: s.data || [] }));
  }, [c.id]);
  const sampleCost = (rel?.samples || []).reduce((a, s) => a + Number(s.cost || 0) * (s.qty || 1), 0);
  const retainerCost = (rel?.retainers || []).filter((r) => r.status !== 'cancelled').reduce((a, r) => a + Number(r.fee || 0), 0);
  return (
    <Drawer onClose={onClose}>
      <DrawerHero title={who(c)} sub={`${c.name ? c.name + ' · ' : ''}${stageLabel(c.stage)}${c.source === 'gmv_max' ? ' · added from GMV Max' : ''}`} avatar={<Avatar name={c.handle} src={c.avatar_url} size={52} ring />}
        actions={<>{edit && <button className="btn btn-sm" onClick={onEdit}>Edit</button>}<button className="btn btn-sm" onClick={onClose}>Close</button></>}>
        <div className="mini-stats">
          <div><div className="l">GMV</div><div className="v">{money(c.gmv)}</div></div>
          <div><div className="l">Spent on them</div><div className="v">{money(sampleCost + retainerCost)}</div></div>
          <div><div className="l">Return</div><div className="v">{sampleCost + retainerCost ? (Number(c.gmv) / (sampleCost + retainerCost)).toFixed(1) + 'x' : '—'}</div></div>
        </div>
        {(Number(c.ads_revenue_30d) > 0 || Number(c.ads_spend_30d) > 0) && (
          <div className="mini-stats" style={{ marginTop: 10 }}>
            <div><div className="l">Ad sales · 30d</div><div className="v">{money(c.ads_revenue_30d)}</div></div>
            <div><div className="l">Ad spend · 30d</div><div className="v">{money(c.ads_spend_30d)}</div></div>
            <div><div className="l">Ad ROAS</div><div className="v">{adRoas(c) == null ? '—' : adRoas(c)!.toFixed(2) + 'x'}</div></div>
          </div>
        )}
      </DrawerHero>
      <div className="drawer-body">
        <div className="kv">
          <span className="dim">Owner</span><span>{c.owner_name || '—'}</span>
          <span className="dim">Followers</span><span>{c.followers ? compact(c.followers) : '—'}</span>
          <span className="dim">Commission</span><span>{c.commission_rate ? c.commission_rate + '%' : '—'}</span>
          <span className="dim">Email</span><span>{c.email || '—'}</span>
          <span className="dim">Phone</span><span>{c.phone || '—'}</span>
          <span className="dim">Last contact</span><span>{fmtDate(c.last_contact, true) || '—'}</span>
          <span className="dim">Tags</span><span className="chip-list">{(c.tags || []).map((t: string) => <Badge key={t}>{t}</Badge>)}</span>
        </div>
        {c.notes && <div className="note-box">{c.notes}</div>}
        <Card title="Retainers" action={<Link className="link small" href={`/w/${ws}/retainers`}>Open</Link>}>
          {!rel ? <div className="card-pad"><Skeleton /></div> : rel.retainers.length === 0 ? <p className="card-pad small dim">None</p> : rel.retainers.map((r) => (
            <div key={r.id} className="brief-item"><div className="grow"><div className="brief-title">{r.title}</div><div className="brief-detail">{money(r.fee)} {r.period === 'monthly' ? '/ month' : r.period === 'per_video' ? '/ video' : ''} · {r.videos_per_period} videos</div></div><Badge>{label(RETAINER_STATUS, r.status)}</Badge></div>
          ))}
        </Card>
        <Card title="Samples" action={<Link className="link small" href={`/w/${ws}/samples`}>Open</Link>}>
          {!rel ? <div className="card-pad"><Skeleton /></div> : rel.samples.length === 0 ? <p className="card-pad small dim">None</p> : rel.samples.map((s) => (
            <div key={s.id} className="brief-item"><div className="grow"><div className="brief-title">{s.product}</div><div className="brief-detail">{fmtDate(s.requested_at)} · {money(Number(s.cost) * (s.qty || 1))}</div></div><Badge>{label(SAMPLE_STATUS, s.status)}</Badge></div>
          ))}
        </Card>
        <div className="row wrap">
          <a className="btn" href={profileUrl(c)} target="_blank" rel="noreferrer">{c.source === 'gmv_max' && c.handle === c.tiktok_name ? 'Find on TikTok' : 'TikTok profile'}<ExternalLink className="icon" /></a>
          <Link className="btn" href={`/w/${ws}/gmv`}>Find in GMV Max</Link>
        </div>
      </div>
    </Drawer>
  );
}

function ImportModal({ ws, existing, onClose, onDone }: { ws: string; existing: Set<string>; onClose: () => void; onDone: () => void }) {
  const { toast, workspaces } = useSession();
  const shop = workspaces.find((w) => w.id === ws);
  const [tab, setTab] = useState<'sheet' | 'gmv'>('sheet');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const { data, loading } = useGmv(ws, '30d', { enabled: tab === 'gmv' && !!shop?.advertiser_id });

  const parsed = useMemo(() => parseTable(text).map((r) => ({
    handle: (r.handle || r.tiktok || r.username || r.creator || r.tiktok_handle || '').replace(/^@/, '').trim(),
    name: r.name || r.full_name || null,
    stage: STAGES.some((s) => s.v === r.stage) ? r.stage : (STAGES.find((s) => s.l.toLowerCase() === (r.stage || r.status || '').toLowerCase())?.v || 'prospect'),
    owner_name: r.owner || r.owner_name || r.assigned_to || null,
    followers: Number(String(r.followers || '').replace(/[^0-9.]/g, '')) || null,
    gmv: Number(String(r.gmv || r.revenue || '').replace(/[^0-9.]/g, '')) || 0,
    videos: Number(r.videos || r.video_count || 0) || 0,
    commission_rate: Number(String(r.commission || r.commission_rate || '').replace(/[^0-9.]/g, '')) || null,
    email: r.email || null, phone: r.phone || r.whatsapp || null, notes: r.notes || null,
  })).filter((r) => r.handle), [text]);

  const fromGmv = useMemo(() => {
    const m: Record<string, { handle: string; gmv: number; videos: number }> = {};
    (data?.report.creatives || []).forEach((c) => { if (!c.creator) return; const k = c.creator.toLowerCase(); (m[k] ||= { handle: c.creator, gmv: 0, videos: 0 }); m[k].gmv += c.revenue; m[k].videos += 1; });
    return Object.values(m).filter((x) => !existing.has(x.handle.toLowerCase())).sort((a, b) => b.gmv - a.gmv);
  }, [data, existing]);

  async function run(items: any[]) {
    setBusy(true);
    const payload = items.map((x) => ({ ...x, workspace_id: ws }));
    const { error } = await sb().from('hub_creators').upsert(payload, { onConflict: 'workspace_id,handle', ignoreDuplicates: false });
    setBusy(false);
    if (error) { toast(error.message, true); return; }
    toast(`${items.length} creators imported`);
    onDone();
  }

  return (
    <Modal title="Import creators" onClose={onClose} wide footer={<>
      <button className="btn" onClick={onClose}>Cancel</button>
      {tab === 'sheet'
        ? <button className="btn btn-primary" disabled={!parsed.length || busy} onClick={() => run(parsed)}>{busy ? 'Importing…' : `Import ${parsed.length}`}</button>
        : <button className="btn btn-primary" disabled={!fromGmv.length || busy} onClick={() => run(fromGmv.map((x) => ({ handle: x.handle, stage: 'active', gmv: Math.round(x.gmv), videos: x.videos })))}>{busy ? 'Importing…' : `Add ${fromGmv.length} creators`}</button>}
    </>}>
      <div className="seg" style={{ alignSelf: 'flex-start' }}>
        <button className={tab === 'sheet' ? 'on' : ''} onClick={() => setTab('sheet')}>From a Google Sheet</button>
        <button className={tab === 'gmv' ? 'on' : ''} onClick={() => setTab('gmv')}>From GMV Max</button>
      </div>
      {tab === 'sheet' ? (
        <>
          <p className="small muted">Copy the rows from your sheet, including the header row, and paste them here. Columns we read: handle, name, stage, owner, followers, gmv, videos, commission, email, phone, notes. Existing handles are updated.</p>
          <textarea className="textarea" style={{ minHeight: 180, fontFamily: 'var(--mono)', fontSize: 12 }} value={text} onChange={(e) => setText(e.target.value)} placeholder={'handle\tname\tstage\towner\tfollowers\tgmv\njanedoe\tJane\tactive\tJasir\t45000\t1200'} />
          {parsed.length > 0 && <p className="small"><b>{parsed.length}</b> rows ready. First: @{parsed[0].handle}{parsed[0].owner_name ? `, owner ${parsed[0].owner_name}` : ''}, stage {stageLabel(parsed[0].stage)}.</p>}
        </>
      ) : !shop?.advertiser_id ? <p className="small dim">Link a TikTok ad account first.</p> : loading ? <Skeleton h={120} /> : (
        <>
          <p className="small muted">Creators whose videos ran in GMV Max in the last 30 days and aren&apos;t in your pipeline yet. They&apos;re added as Active with their GMV Max revenue.</p>
          <div style={{ maxHeight: 260, overflowY: 'auto' }}>
            {fromGmv.length === 0 ? <p className="small dim">Everyone is already in the pipeline.</p> : fromGmv.slice(0, 200).map((x) => (
              <div key={x.handle} className="row between small" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}><span>@{x.handle}</span><span>{money(x.gmv)} · {x.videos} videos</span></div>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}
