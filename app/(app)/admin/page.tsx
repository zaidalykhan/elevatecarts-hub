'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Plus, UserPlus, Store, ShieldCheck, Users, Mail, Map as MapIcon, Link2, RefreshCw, Trash2 } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession, wsPath } from '@/lib/session';
import { PageHead } from '@/components/Shell';
import { Card, Empty, Badge, Avatar } from '@/components/ui';
import { FormModal } from '@/components/Form';
import { InviteModal, sendInviteEmail } from '@/components/Invite';
import { fmtDate } from '@/lib/dates';

export default function AdminPage() {
  const { isAdmin, workspaces, reload, toast } = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const [advertisers, setAdvertisers] = useState<any[]>([]);
  const [profiles, setProfiles] = useState<any[]>([]);
  const [members, setMembers] = useState<any[]>([]);
  const [invites, setInvites] = useState<any[]>([]);
  const [addShop, setAddShop] = useState(false);
  const [invite, setInvite] = useState(false);

  const load = async () => {
    const [a, p, m, i] = await Promise.all([
      sb().rpc('hub_connected_advertisers'),
      sb().from('hub_profiles').select('*').order('agency_role').order('email'),
      sb().from('hub_members').select('*'),
      sb().from('hub_invites').select('*').is('accepted_at', null).order('created_at', { ascending: false }),
    ]);
    setAdvertisers(a.data || []); setProfiles(p.data || []); setMembers(m.data || []); setInvites(i.data || []);
  };
  useEffect(() => { if (isAdmin) load(); }, [isAdmin]);
  // Result of a TikTok connection coming back from the callback.
  useEffect(() => {
    const ok = params.get('tt_connected'), err = params.get('tt_error');
    if (!ok && !err) return;
    if (ok) toast(`TikTok connected: ${ok} ad account${ok === '1' ? '' : 's'} ready to link to a shop.`);
    if (err) toast(err, true);
    router.replace('/admin#tiktok');
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isAdmin) return <div className="page"><Empty title="Admins only" /></div>;

  const linked = new Set(workspaces.map((w) => w.advertiser_id).filter(Boolean));

  async function createShop(v: Record<string, any>) {
    const a = advertisers.find((x) => x.advertiser_id === v.advertiser_id);
    const { data: created, error } = await sb().from('hub_workspaces').insert({ name: v.name, advertiser_id: v.advertiser_id || null, store_id: v.store_id || a?.store_id || null }).select('id').single();
    if (error) return error.message;
    toast('Shop added. Start its growth playbook next.'); setAddShop(false); await reload();
    if (created?.id) router.push(`/w/${created.id}/playbook`);
  }
  async function setRole(p: any, agency_role: string) {
    const { error } = await sb().from('hub_profiles').update({ agency_role }).eq('user_id', p.user_id);
    if (error) toast(error.message, true); else load();
  }
  async function toggleMember(uid: string, ws: string, role: 'team' | 'client') {
    const has = members.find((m) => m.user_id === uid && m.workspace_id === ws);
    const { error } = has
      ? await sb().from('hub_members').delete().eq('user_id', uid).eq('workspace_id', ws)
      : await sb().from('hub_members').insert({ user_id: uid, workspace_id: ws, role });
    if (error) toast(error.message, true); else load();
  }

  const staff = profiles.filter((p) => p.agency_role !== 'client');
  const clients = profiles.filter((p) => p.agency_role === 'client');

  return (
    <div className="page">
      <PageHead title="Shops and people" sub="Add shops, link TikTok ad accounts and decide who sees what.">
        <Link href="/admin/playbook" className="btn"><MapIcon className="icon" />Playbook template</Link>
        <button className="btn" onClick={() => setInvite(true)}><UserPlus className="icon" />Invite team member</button>
        <button className="btn btn-primary" onClick={() => setAddShop(true)}><Plus className="icon" />Add shop</button>
      </PageHead>

      <Card icon={Store} title="Shops" sub={`${workspaces.length} shops · ${advertisers.length} TikTok ad accounts connected`}>
        {workspaces.length === 0 ? <Empty title="No shops yet" /> : (
          <div className="table-wrap"><table className="t">
            <thead><tr><th>Shop</th><th>Ad account</th><th>Shop ID</th><th>Team</th><th>Clients</th><th /></tr></thead>
            <tbody>{workspaces.map((w) => {
              const ms = members.filter((m) => m.workspace_id === w.id);
              return (
                <tr key={w.id}>
                  <td><div className="row" style={{ gap: 10 }}><span className="shop-mark" style={{ width: 32, height: 32, fontSize: 11, borderRadius: 10 }}>{w.name.split(' ').map((x) => x[0]).slice(0, 2).join('').toUpperCase()}</span><span className="cell-main">{w.name}</span></div></td>
                  <td>{w.advertiser_id ? <span className="mono">{w.advertiser_id}</span> : <Badge tone="warn">Not linked</Badge>}</td>
                  <td>{w.store_id ? <span className="mono">{w.store_id}</span> : <span className="dim">—</span>}</td>
                  <td>{ms.filter((m) => m.role === 'team').length}</td>
                  <td>{ms.filter((m) => m.role === 'client').length}</td>
                  <td className="num"><Link className="btn btn-sm" href={wsPath(w, '/settings')}>Settings</Link></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </Card>


      <div id="tiktok" />
      <Card icon={Link2} title="TikTok ad accounts" sub="Connect an ad account once, then link it to a shop in Add shop or Shop settings." className="mt16"
        action={<a className="btn btn-primary btn-sm" href="/api/tiktok/connect"><Plus className="icon" />Connect TikTok ad account</a>}>
        {advertisers.length === 0 ? <Empty title="No ad accounts connected yet" /> : (
          <div className="table-wrap"><table className="t">
            <thead><tr><th>Ad account</th><th>Advertiser ID</th><th>Shop ID</th><th>Linked to</th><th>Connected</th><th /></tr></thead>
            <tbody>{advertisers.map((a) => {
              const shop = workspaces.find((w) => w.advertiser_id === a.advertiser_id);
              return (
                <tr key={a.advertiser_id}>
                  <td className="cell-main">{a.legacy_name || 'Unnamed account'}</td>
                  <td><span className="mono">{a.advertiser_id}</span></td>
                  <td>{a.store_id ? <span className="mono">{a.store_id}</span> : <span className="dim">—</span>}</td>
                  <td>{shop ? <Link href={`/w/${shop.id}/settings`}>{shop.name}</Link> : <Badge tone="warn">Not linked</Badge>}</td>
                  <td className="dim">{a.updated_at ? fmtDate(String(a.updated_at).slice(0, 10)) : '—'}</td>
                  <td className="num"><a className="btn btn-ghost btn-sm" href="/api/tiktok/connect" title="Reconnect if TikTok data stops loading"><RefreshCw className="icon" />Reconnect</a></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
        <p className="hint mt8">Connecting opens TikTok&apos;s sign-in. Tick every ad account you want the Hub to read, then you come back here. One connection can add several accounts.</p>
      </Card>

      <Card icon={ShieldCheck} title="Team access" sub="Tick the shops each person works on. Admins see everything." className="mt16">
        {staff.length === 0 ? <Empty title="No team members yet" /> : (
          <div className="table-wrap"><table className="t">
            <thead><tr><th>Person</th><th>Role</th>{workspaces.map((w) => <th key={w.id} style={{ textAlign: 'center' }}>{w.name}</th>)}</tr></thead>
            <tbody>{staff.map((p) => (
              <tr key={p.user_id}>
                <td><div className="row" style={{ gap: 10 }}><Avatar name={p.name || p.email} /><div><div className="cell-main">{p.name || p.email}</div><div className="cell-sub">{p.email}</div></div></div></td>
                <td><select className="select" style={{ height: 30, width: 110, fontSize: 12 }} value={p.agency_role} onChange={(e) => setRole(p, e.target.value)}><option value="admin">Admin</option><option value="team">Team</option><option value="client">Client</option></select></td>
                {workspaces.map((w) => (
                  <td key={w.id} style={{ textAlign: 'center' }}>
                    {p.agency_role === 'admin' ? <span className="dim small">all</span> :
                      <input type="checkbox" style={{ width: 16, height: 16, accentColor: 'var(--accent)' }} checked={members.some((m) => m.user_id === p.user_id && m.workspace_id === w.id)} onChange={() => toggleMember(p.user_id, w.id, 'team')} aria-label={`${p.email} on ${w.name}`} />}
                  </td>
                ))}
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>

      <div className="grid g2 mt16">
        <Card icon={Users} tone="info" title="Client logins" sub="Change shop access in Shop settings, or delete a login here">
          {clients.length === 0 ? <Empty title="No clients have signed in yet" /> : clients.map((p) => (
            <div key={p.user_id} className="list-item center"><Avatar name={p.email} /><div className="grow"><div className="brief-title">{p.email}</div><div className="brief-detail">{members.filter((m) => m.user_id === p.user_id).map((m) => workspaces.find((w) => w.id === m.workspace_id)?.name).filter(Boolean).join(', ') || 'No shop'}</div></div>
              <button className="btn btn-sm btn-ghost" style={{ color: 'var(--accent)' }} onClick={async () => {
                if (!confirm(`Delete the login for ${p.email}?\n\nThey lose access to every shop straight away and can't sign in again unless you invite them again. This can't be undone.`)) return;
                const { error } = await sb().rpc('hub_admin_delete_login', { p_uid: p.user_id });
                toast(error ? error.message : `Deleted the login for ${p.email}`, !!error); if (!error) load();
              }}><Trash2 className="icon" />Delete login</button></div>
          ))}
        </Card>
        <Card icon={Mail} tone="warn" title="Pending invites">
          {(() => {
            // One row per person: an invite can cover several shops. Archived shops are left out.
            const live = invites.filter((i) => !i.workspace_id || workspaces.some((w) => w.id === i.workspace_id));
            const by: Record<string, any[]> = {};
            live.forEach((i) => (by[i.email] ||= []).push(i));
            const people = Object.entries(by);
            if (!people.length) return <Empty title="None" />;
            return people.map(([email, rows]) => {
              const shops = rows.map((i) => workspaces.find((w) => w.id === i.workspace_id)?.name).filter(Boolean);
              const days = Math.floor((Date.now() - new Date(rows[rows.length - 1].created_at).getTime()) / 86400000);
              return (
                <div key={email} className="list-item center">
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="brief-title">{email}</div>
                    <div className="brief-detail">{rows[0].role === 'team' ? 'Team' : 'Client'}{shops.length ? ' · ' + shops.join(', ') : ''} · invited {fmtDate(rows[rows.length - 1].created_at)}{days >= 2 ? <span className="down"> · not signed in after {days} days</span> : null}</div>
                  </div>
                  <button className="btn btn-sm" onClick={async () => { const err = await sendInviteEmail(email); toast(err ? `Couldn't send: ${err}` : `Sign-in email sent to ${email}`, !!err); }}><Mail className="icon" />Resend email</button>
                  <button className="btn btn-sm btn-ghost" onClick={async () => { await sb().from('hub_invites').delete().in('id', rows.map((r) => r.id)); load(); }}>Cancel</button>
                </div>
              );
            });
          })()}
        </Card>
      </div>

      {addShop && <FormModal title="Add shop" fields={[
        { k: 'name', label: 'Shop / brand name', required: true },
        { k: 'advertiser_id', label: 'TikTok ad account', type: 'select', options: advertisers.map((a) => ({ v: a.advertiser_id, l: `${a.legacy_name ? a.legacy_name + ' · ' : ''}${a.advertiser_id}${linked.has(a.advertiser_id) ? ' (already linked)' : ''}` })), hint: 'Not listed? Connect it under TikTok ad accounts on this page first.' },
        { k: 'store_id', label: 'TikTok Shop ID', hint: 'Filled in automatically when we already know it' },
      ]} onClose={() => setAddShop(false)} onSubmit={createShop} submitLabel="Add shop" />}
      {invite && <InviteModal ws={null} allowTeam onClose={() => setInvite(false)} onDone={load} />}
    </div>
  );
}
