'use client';
import { useEffect, useState } from 'react';
import { UserPlus, Trash2, Target, Users, Link2, Store, AtSign } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { PageHead } from '@/components/Shell';
import { Card, Badge, Empty, Avatar } from '@/components/ui';
import { InviteModal } from '@/components/Invite';
import { ImageUpload, ShopMark } from '@/components/ImageUpload';
import { addDays, monthStart, opsToday, fmtDate } from '@/lib/dates';
import { money } from '@/lib/format';

export default function SettingsPage({ params }: { params: { ws: string } }) {
  const ws = params.ws;
  const { canEdit, isAdmin, toast, workspaces, reload } = useSession();
  const edit = canEdit(ws);
  const shop = workspaces.find((w) => w.id === ws);
  const thisMonth = monthStart(opsToday());
  const nextMonth = monthStart(addDays(thisMonth, 32));
  const [month, setMonth] = useState(thisMonth);
  const [tg, setTg] = useState<Record<string, string>>({});
  const [details, setDetails] = useState({ name: '', advertiser_id: '', store_id: '', notes: '' });
  const [advertisers, setAdvertisers] = useState<any[]>([]);
  const [people, setPeople] = useState<{ members: any[]; invites: any[] }>({ members: [], invites: [] });
  const [invite, setInvite] = useState(false);
  const [brand, setBrand] = useState<any | null | undefined>(undefined);

  // The brand's own TikTok account (for Spark Ads recommendations and mentions).
  useEffect(() => { sb().from('hub_tt_accounts_public').select('*').eq('workspace_id', ws).maybeSingle().then(({ data }) => setBrand(data || null)); }, [ws]);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('tt_account') === 'connected') toast('Brand TikTok account connected');
    if (q.get('tt_account_error')) toast(q.get('tt_account_error') as string, true);
    if (q.get('tt_account') || q.get('tt_account_error')) window.history.replaceState(null, '', window.location.pathname + '#brand-account');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (shop) setDetails({ name: shop.name, advertiser_id: shop.advertiser_id || '', store_id: shop.store_id || '', notes: shop.notes || '' }); }, [shop]);
  useEffect(() => {
    sb().from('hub_targets').select('*').eq('workspace_id', ws).eq('month', month).maybeSingle().then(({ data }) =>
      setTg({ gmv_goal: data?.gmv_goal ?? '', ad_budget: data?.ad_budget ?? '', roas_target: data?.roas_target ?? '', cpo_target: data?.cpo_target ?? '' }));
  }, [ws, month]);
  const loadPeople = async () => {
    const [m, i] = await Promise.all([
      sb().from('hub_members').select('user_id, role, created_at').eq('workspace_id', ws),
      sb().from('hub_invites').select('*').eq('workspace_id', ws).is('accepted_at', null).order('created_at', { ascending: false }),
    ]);
    const ids = (m.data || []).map((x) => x.user_id);
    const { data: profs } = ids.length ? await sb().from('hub_profiles').select('user_id, email, name, avatar_url').in('user_id', ids) : { data: [] as any[] };
    setPeople({ members: (m.data || []).map((x) => ({ ...x, ...(profs || []).find((p: any) => p.user_id === x.user_id) })), invites: i.data || [] });
  };
  useEffect(() => { loadPeople(); if (isAdmin) sb().rpc('hub_connected_advertisers').then(({ data }) => setAdvertisers(data || [])); }, [ws, isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

  async function saveTargets() {
    const n = (v: string) => (v === '' || v === null || v === undefined ? null : Number(v));
    const { error } = await sb().from('hub_targets').upsert({ workspace_id: ws, month, gmv_goal: n(tg.gmv_goal), ad_budget: n(tg.ad_budget), roas_target: n(tg.roas_target), cpo_target: n(tg.cpo_target), updated_at: new Date().toISOString() });
    if (error) toast(error.message, true); else toast('Targets saved');
  }
  async function saveDetails() {
    const { error } = await sb().from('hub_workspaces').update({ name: details.name, advertiser_id: details.advertiser_id || null, store_id: details.store_id || null, notes: details.notes || null }).eq('id', ws);
    if (error) toast(error.message, true); else { toast('Saved'); reload(); }
  }
  async function removeMember(uid: string) {
    if (!confirm('Remove their access to this shop?')) return;
    const { error } = await sb().from('hub_members').delete().eq('workspace_id', ws).eq('user_id', uid);
    if (error) toast(error.message, true); else loadPeople();
  }
  async function cancelInvite(id: string) {
    await sb().from('hub_invites').delete().eq('id', id); loadPeople();
  }

  if (!shop) return null;
  if (!edit) return <div className="page"><Empty title="Team only" /></div>;
  const daily = tg.gmv_goal ? Number(tg.gmv_goal) / 30 : 0;

  return (
    <div className="page" style={{ maxWidth: 980 }}>
      <PageHead kicker="Shop settings" title={shop.name} />
      <div className="stack">
        <Card icon={Target} title="Monthly targets" sub="The brief, pacing bars and shop health all measure against these" pad>
          <div className="row" style={{ marginBottom: 16 }}>
            <div className="seg"><button className={month === thisMonth ? 'on' : ''} onClick={() => setMonth(thisMonth)}>{fmtDate(thisMonth, true).replace(/ 1,/, '')}</button><button className={month === nextMonth ? 'on' : ''} onClick={() => setMonth(nextMonth)}>{fmtDate(nextMonth, true).replace(/ 1,/, '')}</button></div>
          </div>
          <div className="grid g4">
            <div className="field"><label>GMV goal ($)</label><input className="input" type="number" value={tg.gmv_goal ?? ''} onChange={(e) => setTg({ ...tg, gmv_goal: e.target.value })} />{daily > 0 && <span className="hint">About {money(daily)}/day</span>}</div>
            <div className="field"><label>Ad budget ($)</label><input className="input" type="number" value={tg.ad_budget ?? ''} onChange={(e) => setTg({ ...tg, ad_budget: e.target.value })} /></div>
            <div className="field"><label>ROAS target</label><input className="input" type="number" step="0.1" value={tg.roas_target ?? ''} onChange={(e) => setTg({ ...tg, roas_target: e.target.value })} placeholder="e.g. 3.0" /></div>
            <div className="field"><label>CPO target ($)</label><input className="input" type="number" step="0.5" value={tg.cpo_target ?? ''} onChange={(e) => setTg({ ...tg, cpo_target: e.target.value })} placeholder="e.g. 12" /></div>
          </div>
          <button className="btn btn-primary mt16" onClick={saveTargets}>Save targets</button>
        </Card>

        <Card icon={Users} title="People with access" sub="Clients see this shop only, read-only, and can approve requests" action={<button className="btn btn-sm btn-primary" onClick={() => setInvite(true)}><UserPlus className="icon" />Invite</button>}>
          {people.members.length === 0 && people.invites.length === 0 ? <Empty title="Only admins can see this shop" /> : (
            <>
              {people.members.map((m) => (
                <div key={m.user_id} className="list-item center">
                  <Avatar name={m.name || m.email} src={m.avatar_url} /><div className="grow"><div className="brief-title">{m.name || m.email}</div><div className="brief-detail">{m.email}</div></div>
                  <Badge tone={m.role === 'team' ? 'accent' : 'info'}>{m.role === 'team' ? 'Team' : 'Client'}</Badge>
                  {isAdmin && <button className="btn btn-ghost btn-icon btn-sm" onClick={() => removeMember(m.user_id)} aria-label="Remove"><Trash2 className="icon" /></button>}
                </div>
              ))}
              {people.invites.map((i) => (
                <div key={i.id} className="list-item center">
                  <Avatar name={i.email} /><div className="grow"><div className="brief-title">{i.email}</div><div className="brief-detail">Invited {fmtDate(i.created_at)}, hasn&apos;t signed in yet</div></div>
                  <Badge>{i.role === 'team' ? 'Team' : 'Client'} · pending</Badge>
                  {isAdmin && <button className="btn btn-ghost btn-icon btn-sm" onClick={() => cancelInvite(i.id)} aria-label="Cancel invite"><Trash2 className="icon" /></button>}
                </div>
              ))}
            </>
          )}
        </Card>

        <div id="brand-account" />
        <Card icon={AtSign} title="Brand TikTok account" sub="The shop's own TikTok account. Lets the Hub suggest videos worth boosting as Spark Ads and track brand mentions." pad>
          {brand === undefined ? null : brand ? (
            <div className="row" style={{ gap: 12, alignItems: 'center' }}>
              {brand.avatar_url ? <img src={brand.avatar_url} alt="" width={40} height={40} style={{ borderRadius: 999 }} /> : <Avatar name={brand.display_name || 'TikTok'} />}
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="cell-main">{brand.display_name || 'Connected account'}{brand.username ? <span className="muted"> · @{brand.username}</span> : null}</div>
                <div className="cell-sub">{brand.followers != null ? `${brand.followers.toLocaleString()} followers · ` : ''}connected {fmtDate(String(brand.connected_at).slice(0, 10))}</div>
                {brand.last_error && <div className="small down mt8">{brand.last_error}</div>}
              </div>
              <a className="btn btn-sm" href={`/api/tiktok/account-connect?ws=${ws}`}>Reconnect</a>
            </div>
          ) : (
            <div className="row" style={{ gap: 12, alignItems: 'center' }}>
              <p className="muted grow" style={{ margin: 0 }}>Not connected. The person who owns the brand&apos;s TikTok login should click Connect; it opens TikTok and comes back here.</p>
              <a className="btn btn-primary btn-sm" href={`/api/tiktok/account-connect?ws=${ws}`}>Connect TikTok account</a>
            </div>
          )}
        </Card>

        <Card icon={Link2} title="Shop details and TikTok connection" sub={shop.advertiser_id ? 'Linked to a TikTok ad account' : 'Not linked yet'} pad>
          <div className="field" style={{ marginBottom: 18 }}>
            <label>Brand logo</label>
            {edit ? (
              <ImageUpload folder={`logos/${ws}`} current={shop.logo_url} round={false} onSaved={async (url) => {
                const { error } = await sb().rpc('hub_set_shop_logo', { ws, p_url: url || '' });
                if (error) toast(error.message, true); else { toast(url ? 'Logo updated' : 'Logo removed'); reload(); }
              }}><ShopMark name={shop.name} logo={shop.logo_url} /></ImageUpload>
            ) : <ShopMark name={shop.name} logo={shop.logo_url} />}
          </div>
          <div className="grid g2">
            <div className="field"><label>Shop name</label><input className="input" value={details.name} onChange={(e) => setDetails({ ...details, name: e.target.value })} disabled={!isAdmin} /></div>
            <div className="field"><label>TikTok ad account (advertiser ID)</label>
              {isAdmin && advertisers.length ? (
                <select className="select" value={details.advertiser_id} onChange={(e) => { const a = advertisers.find((x) => x.advertiser_id === e.target.value); setDetails({ ...details, advertiser_id: e.target.value, store_id: details.store_id || a?.store_id || '' }); }}>
                  <option value="">Not linked</option>
                  {advertisers.map((a) => <option key={a.advertiser_id} value={a.advertiser_id}>{a.legacy_name ? `${a.legacy_name} · ` : ''}{a.advertiser_id}</option>)}
                </select>
              ) : <input className="input mono" value={details.advertiser_id} disabled={!isAdmin} onChange={(e) => setDetails({ ...details, advertiser_id: e.target.value })} />}
            </div>
            <div className="field"><label>TikTok Shop ID (store ID)</label><input className="input mono" value={details.store_id} onChange={(e) => setDetails({ ...details, store_id: e.target.value })} disabled={!isAdmin} /><span className="hint">Seller Center, Account settings. Needed for GMV Max reports.</span></div>
            <div className="field"><label>Internal notes</label><input className="input" value={details.notes} onChange={(e) => setDetails({ ...details, notes: e.target.value })} /></div>
          </div>
          <div className="row mt16">
            <button className="btn btn-primary" onClick={saveDetails}>Save</button>
          </div>
          {isAdmin && <p className="hint mt8">Ad account not in the list? Connect it in <a href="/admin#tiktok">Admin, TikTok ad accounts</a>.</p>}
        </Card>
      </div>
      {invite && <InviteModal ws={ws} wsName={shop.name} allowTeam={isAdmin} onClose={() => setInvite(false)} onDone={loadPeople} />}
    </div>
  );
}
