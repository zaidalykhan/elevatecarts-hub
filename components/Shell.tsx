'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutGrid, Map as MapIcon, Gauge, Award, Trophy, Zap, History, Users, Handshake, Package, CheckSquare, ShieldCheck, FileText,
  Settings, Building2, ListTodo, Crown, ChevronsUpDown, LogOut, Menu, Check, KeyRound, Coins, Landmark } from 'lucide-react';
import { useSession } from '@/lib/session';
import { sb } from '@/lib/supabase';
import { ShopMark } from '@/components/ImageUpload';
import { Avatar } from './ui';
import { cls, initials } from '@/lib/format';

export function Shell({ children }: { children: React.ReactNode }) {
  const { ready, profile, workspaces, isAdmin, isStaff } = useSession();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [wsMenu, setWsMenu] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const [pending, setPending] = useState(0);
  const [pbPct, setPbPct] = useState<number | null>(null);
  const [navigating, setNavigating] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const wsId = path.startsWith('/w/') ? path.split('/')[2] : null;
  const ws = useMemo(() => workspaces.find((w) => w.id === wsId) || null, [workspaces, wsId]);

  useEffect(() => { setOpen(false); setWsMenu(false); setUserMenu(false); setNavigating(false); }, [path]);
  useEffect(() => {
    // Thin gradient bar at the top while the next page loads.
    const h = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest('a');
      if (!a || a.target === '_blank' || e.metaKey || e.ctrlKey) return;
      const href = a.getAttribute('href') || '';
      if (href.startsWith('/') && !href.startsWith('/#') && href.split('#')[0] !== window.location.pathname) setNavigating(true);
    };
    document.addEventListener('click', h);
    return () => document.removeEventListener('click', h);
  }, []);
  useEffect(() => { if (wsId) try { localStorage.setItem('hub:lastWs', wsId); } catch { /* ignore */ } }, [wsId]);
  useEffect(() => {
    if (!wsId) return;
    sb().from('hub_approvals').select('id', { count: 'exact', head: true }).eq('workspace_id', wsId).eq('status', 'pending')
      .then(({ count }) => setPending(count || 0));
    sb().from('hub_playbook_items').select('status').eq('workspace_id', wsId).neq('status', 'skipped')
      .then(({ data }) => setPbPct(data && data.length ? Math.round((data.filter((x: any) => x.status === 'done').length / data.length) * 100) : null));
  }, [wsId, path]);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setWsMenu(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  if (!ready) {
    return <div className="auth-wrap"><img src="/logo.png" alt="" className="loader-logo" /></div>;
  }

  const shopNav: { href: string; label: string; icon: any; exact?: boolean; count?: number; pct?: number | null; section: string }[] = wsId ? [
    { href: `/w/${wsId}`, label: 'Overview', icon: LayoutGrid, exact: true, section: 'Performance' },
    { href: `/w/${wsId}/playbook`, label: 'Growth playbook', icon: MapIcon, pct: pbPct, section: 'Performance' },
    { href: `/w/${wsId}/gmv`, label: 'GMV Max', icon: Gauge, section: 'Performance' },
    ...(isStaff ? [{ href: `/w/${wsId}/pl`, label: 'P&L', icon: Landmark, section: 'Performance' }, { href: `/w/${wsId}/profit`, label: 'Products & profit', icon: Coins, section: 'Performance' }] : []),
    { href: `/w/${wsId}/decisions`, label: 'Decision log', icon: History, section: 'Performance' },
    { href: `/w/${wsId}/report`, label: 'Weekly report', icon: FileText, section: 'Performance' },
    { href: `/w/${wsId}/wins`, label: 'Wins', icon: Trophy, section: 'Performance' },
    { href: `/w/${wsId}/creators`, label: 'Creators', icon: Users, section: 'Creators' },
    ...(isStaff ? [{ href: `/w/${wsId}/scorecards`, label: 'Scorecards', icon: Award, section: 'Creators' }] : []),
    { href: `/w/${wsId}/retainers`, label: 'Retainers', icon: Handshake, section: 'Creators' },
    { href: `/w/${wsId}/samples`, label: 'Samples', icon: Package, section: 'Creators' },
    { href: `/w/${wsId}/tasks`, label: isStaff ? 'Tasks & SOPs' : 'Updates', icon: CheckSquare, section: 'Work' },
    { href: `/w/${wsId}/approvals`, label: 'Approvals', icon: ShieldCheck, count: pending, section: 'Work' },
    ...(isStaff ? [{ href: `/w/${wsId}/settings`, label: 'Shop settings', icon: Settings, section: 'Work' }] : []),
  ] : [];

  const agencyNav = isStaff ? [
    { href: '/', label: 'All shops', icon: Building2, exact: true },
    { href: '/tasks', label: 'My tasks', icon: ListTodo },
    { href: '/wins', label: 'Wins wall', icon: Trophy },
    ...(isAdmin ? [{ href: '/admin', label: 'Admin', icon: Crown }] : []),
  ] : [];

  const today = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'America/New_York' }) + ' · US Eastern';
  const isActive = (href: string, exact?: boolean) => (exact ? path === href : path === href || path.startsWith(href + '/'));
  const roleLabel = profile?.agency_role === 'admin' ? 'Admin' : profile?.agency_role === 'team' ? 'Team' : 'Client';

  async function signOut() {
    await sb().auth.signOut();
    window.location.href = '/login';
  }

  return (
    <div className="app">
      {navigating && <div className="route-bar" />}
      <aside className={cls('side', open && 'open')}>
        <Link href="/" className="side-brand">
          <img src="/logo.png" alt="" />
          <div><b>ElevateCarts</b><span>Hub</span></div>
        </Link>

        {workspaces.length > 0 && (
          <div className="ws-switch" ref={menuRef}>
            <button className="ws-btn" onClick={() => setWsMenu(!wsMenu)} aria-haspopup="listbox" aria-expanded={wsMenu}>
              {ws ? <ShopMark name={ws.name} logo={ws.logo_url} className="ws-mark" /> : <span className="ws-mark"><Building2 className="icon" /></span>}
              <span className="grow" style={{ textAlign: 'left', minWidth: 0 }}>
                <span className="trunc" style={{ display: 'block', fontWeight: 800, fontFamily: 'var(--font-head)', letterSpacing: '-0.01em' }}>{ws?.name || 'Choose a shop'}</span>
                <small>{ws ? (ws.advertiser_id ? 'TikTok connected' : 'TikTok not linked') : `${workspaces.length} shops`}</small>
              </span>
              <ChevronsUpDown className="icon" style={{ color: 'var(--text-dim)' }} />
            </button>
            {wsMenu && (
              <div className="menu" style={{ top: 46, left: 0, right: 0 }} role="listbox">
                {workspaces.map((w) => (
                  <button key={w.id} onClick={() => router.push(`/w/${w.id}`)} role="option" aria-selected={w.id === wsId}>
                    <ShopMark name={w.name} logo={w.logo_url} className="ws-mini" />
                    <span className="grow trunc">{w.name}</span>
                    {w.id === wsId && <Check className="icon" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {agencyNav.length > 0 && <div className="side-section">Agency</div>}
        {agencyNav.map((n) => (
          <Link key={n.href} href={n.href} className={cls('nav-link', isActive(n.href, n.exact) && 'active')}><n.icon className="icon" />{n.label}</Link>
        ))}

        {shopNav.map((n: any, i: number) => (
          <div key={n.href}>
          {(i === 0 || shopNav[i - 1].section !== n.section) && <div className="side-section">{n.section}</div>}
          <Link href={n.href} className={cls('nav-link', isActive(n.href, n.exact) && 'active')}>
            <n.icon className="icon" />{n.label}{n.count ? <span className="count">{n.count}</span> : n.pct !== undefined && n.pct !== null ? <span className="pct">{n.pct}%</span> : null}
          </Link>
          </div>
        ))}

        <div className="side-foot" style={{ position: 'relative' }}>
          <Link href="/account" aria-label="Your account" style={{ lineHeight: 0 }}><Avatar name={profile?.name || profile?.email} src={profile?.avatar_url} ring /></Link>
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="trunc" style={{ fontWeight: 600 }}>{profile?.name || profile?.email}</div>
            <div className="small dim">{roleLabel}</div>
          </div>
          <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setUserMenu(!userMenu)} aria-label="Account menu"><ChevronsUpDown className="icon" /></button>
          {userMenu && (
            <div className="menu" style={{ bottom: 56, left: 12, right: 12 }}>
              <Link href="/account"><KeyRound className="icon" />Account & password</Link>
              <button onClick={signOut}><LogOut className="icon" />Sign out</button>
            </div>
          )}
        </div>
      </aside>

      <div className="main">
        <header className="top">
          <button className="btn btn-ghost btn-icon mobile-bar" onClick={() => setOpen(!open)} aria-label="Menu"><Menu className="icon" /></button>
          <div className="crumbs">
            {ws ? <><span className="trunc">{ws.name}</span><span>/</span><b>{shopNav.find((n) => isActive(n.href, n.exact))?.label || ''}</b></> : <b>{agencyNav.find((n) => isActive(n.href, n.exact))?.label || 'ElevateCarts Hub'}</b>}
          </div>
          <div className="top-actions">
            <span className="live-pill" title="Dates follow US Eastern time">{today}</span>
          </div>
        </header>
        <div className="page-wrap">{children}</div>
      </div>
      {open && <div className="overlay" style={{ zIndex: 55, background: 'rgba(17,17,20,.2)' }} onClick={() => setOpen(false)} />}
    </div>
  );
}

export function PageHead({ kicker, title, highlight, sub, children }: { kicker?: string; title: React.ReactNode; highlight?: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  useEffect(() => {
    const t = [typeof title === 'string' ? title : '', highlight || ''].join(' ').trim();
    if (t) document.title = `${t} · ElevateCarts Hub`;
  }, [title, highlight]);
  return (
    <div className="page-head">
      <div style={{ minWidth: 0 }}>
        {kicker && <div className="kicker">{kicker}</div>}
        <h1 className="page-title">{title}{highlight && <> <span className="grad-text">{highlight}</span></>}</h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {children && <div className="row wrap">{children}</div>}
    </div>
  );
}

export { Zap };
