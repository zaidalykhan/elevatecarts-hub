'use client';
import { useEffect, useState } from 'react';
import { TTS_LIVE } from '@/lib/flags';
import { UserPlus, Trash2, Target, Users, Link2, Store, AtSign, ShoppingBag, Copy } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { PageHead } from '@/components/Shell';
import { EukaCard } from '@/components/EukaCard';
import { Card, Badge, Empty, Avatar } from '@/components/ui';
import { InviteModal, sendInviteEmail } from '@/components/Invite';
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
  const [tshop, setTshop] = useState<any | null | undefined>(undefined);
  const loadTshop = () => sb().from('hub_tts_shops_public').select('*').eq('workspace_id', ws).maybeSingle().then(({ data }) => setTshop(data || null));
  useEffect(() => { loadTshop(); }, [ws]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('tts_error')) { toast(q.get('tts_error') as string, true); window.history.replaceState(null, '', window.location.pathname + '#tiktok-shop'); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  async function copyShopLink() {
    const r = await fetch(`/api/tts/connect?ws=${ws}&format=json`).then((x) => x.json()).catch(() => ({ error: 'Could not make the link' }));
    if (r.error) return toast(r.error, true);
    try { await navigator.clipboard.writeText(r.url); toast('Link copied. Send it to the brand owner; it works for 14 days.'); }
    catch { window.prompt('Copy this link for the brand owner:', r.url); }
  }
  async function disconnectShop() {
    if (!window.confirm('Disconnect TikTok Shop for this shop? The P&L stops updating until it is connected again. Synced orders stay.')) return;
    const { error } = await sb().rpc('hub_tts_disconnect', { ws });
    if (error) toast(error.message, true); else { toast('Disconnected'); loadTshop(); }
  }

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
    <div className="page narrow">
      <PageHead title={shop.name} />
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
                  {edit && <button className="btn btn-sm" onClick={async () => { const err = await sendInviteEmail(i.email); toast(err ? `Couldn't send: ${err}` : `Sign-in email sent to ${i.email}`, !!err); }}>Resend</button>}
                  {isAdmin && <button className="btn btn-ghost btn-icon btn-sm" onClick={() => cancelInvite(i.id)} aria-label="Cancel invite"><Trash2 className="icon" /></button>}
                </div>
              ))}
            </>
          )}
        </Card>

        <div id="tiktok-shop" />
        <Card icon={ShoppingBag} title="TikTok Shop (orders & settlements)" sub="Powers the P&L: real orders, TikTok fees, creator commissions and payouts. Needs the shop's main Seller Center login to authorize once." pad>
          {tshop === undefined ? null : tshop ? (
            <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="cell-main">{tshop.shop_name || 'Connected shop'}{tshop.region ? <span className="muted"> · {tshop.region}</span> : null}</div>
                <div className="cell-sub">
                  Connected {fmtDate(String(tshop.connected_at).slice(0, 10))}
                  {tshop.sync_mode === 'live' ? ` · orders up to date${tshop.orders_synced_at ? ' ' + new Date(tshop.orders_synced_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''}` : ' · loading order history (runs in the background)'}
                  {tshop.fin_synced_at ? ' · settlements synced' : ''}
                </div>
                {tshop.last_error && <div className="small down mt8">{tshop.last_error}</div>}
              </div>
              <button className="btn btn-sm" onClick={copyShopLink}><Copy className="icon" />Link for owner</button>
              {isAdmin && <button className="btn btn-ghost btn-sm" onClick={disconnectShop}>Disconnect</button>}
            </div>
          ) : !TTS_LIVE ? (
            <p className="muted" style={{ margin: 0 }}>Not available yet. ElevateCarts&apos; TikTok Shop API access is still being approved, so there&apos;s nothing for the brand to authorize. This card will turn on once it&apos;s approved.</p>
          ) : (
            <div>
              <p className="muted" style={{ margin: '0 0 12px' }}>Not connected. If you&apos;re logged in to this shop&apos;s <b>main</b> Seller Center account in this browser, click Connect. Otherwise copy the link and send it to the brand owner; it brings them to TikTok and back.</p>
              <div className="row" style={{ gap: 8 }}>
                <a className="btn btn-primary btn-sm" href={`/api/tts/connect?ws=${ws}`}>Connect TikTok Shop</a>
                <button className="btn btn-sm" onClick={copyShopLink}><Copy className="icon" />Copy link for brand owner</button>
              </div>
            </div>
          )}
        </Card>

        <EukaCard ws={ws} />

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
                  {advertisers.map((a) => {
                    // Accounts already linked to another shop are shown but can't be picked by mistake.
                    const other = workspaces.find((w) => w.id !== ws && w.advertiser_id === a.advertiser_id);
                    return <option key={a.advertiser_id} value={a.advertiser_id} disabled={!!other}>{a.legacy_name ? `${a.legacy_name} · ` : ''}{a.advertiser_id}{other ? ` (used by ${other.name})` : ''}</option>;
                  })}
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
