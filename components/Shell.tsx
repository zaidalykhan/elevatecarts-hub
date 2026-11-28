'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutGrid, Gauge, Zap, History, Users, Handshake, Package, CheckSquare, ShieldCheck, FileText,
  Settings, Building2, ListTodo, Crown, ChevronsUpDown, LogOut, Menu, Check, KeyRound,
} from 'lucide-react';
import { useSession } from '@/lib/session';
import { sb } from '@/lib/supabase';
import { Avatar } from './ui';
import { cls } from '@/lib/format';

export function Shell({ children }: { children: React.ReactNode }) {
  const { ready, profile, workspaces, isAdmin, isStaff } = useSession();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [wsMenu, setWsMenu] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const [pending, setPending] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);

  const wsId = path.startsWith('/w/') ? path.split('/')[2] : null;
  const ws = useMemo(() => workspaces.find((w) => w.id === wsId) || null, [workspaces, wsId]);

  useEffect(() => { setOpen(false); setWsMenu(false); setUserMenu(false); }, [path]);
  useEffect(() => { if (wsId) try { localStorage.setItem('hub:lastWs', wsId); } catch { /* ignore */ } }, [wsId]);
  useEffect(() => {
    if (!wsId) return;
    sb().from('hub_approvals').select('id', { count: 'exact', head: true }).eq('workspace_id', wsId).eq('status', 'pending')
      .then(({ count }) => setPending(count || 0));
  }, [wsId, path]);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setWsMenu(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  if (!ready) {
    return <div className="auth-wrap"><img src="/logo.png" alt="" style={{ height: 40, position: 'relative', opacity: 0.8 }} /></div>;
  }

  const shopNav = wsId ? [
    { href: `/w/${wsId}`, label: 'Overview', icon: LayoutGrid, exact: true },
    { href: `/w/${wsId}/gmv`, label: 'GMV Max', icon: Gauge },
    { href: `/w/${wsId}/decisions`, label: 'Decision log', icon: History },
    { href: `/w/${wsId}/creators`, label: 'Creators', icon: Users },
    { href: `/w/${wsId}/retainers`, label: 'Retainers', icon: Handshake },
    { href: `/w/${wsId}/samples`, label: 'Samples', icon: Package },
    { href: `/w/${wsId}/tasks`, label: isStaff ? 'Tasks & SOPs' : 'Updates', icon: CheckSquare },
    { href: `/w/${wsId}/approvals`, label: 'Approvals', icon: ShieldCheck, count: pending },
    { href: `/w/${wsId}/report`, label: 'Weekly report', icon: FileText },
    ...(isStaff ? [{ href: `/w/${wsId}/settings`, label: 'Shop settings', icon: Settings }] : []),
  ] : [];

  const agencyNav = isStaff ? [
    { href: '/', label: 'All shops', icon: Building2, exact: true },
    { href: '/tasks', label: 'My tasks', icon: ListTodo },
    ...(isAdmin ? [{ href: '/admin', label: 'Admin', icon: Crown }] : []),
  ] : [];

  const isActive = (href: string, exact?: boolean) => (exact ? path === href : path === href || path.startsWith(href + '/'));
  const roleLabel = profile?.agency_role === 'admin' ? 'Admin' : profile?.agency_role === 'team' ? 'Team' : 'Client';

  async function signOut() {
    await sb().auth.signOut();
    window.location.href = '/login';
  }

  return (
    <div className="app">
      <aside className={cls('side', open && 'open')}>
        <Link href="/" className="side-brand">
          <img src="/logo.png" alt="" />
          <div><b>ElevateCarts</b><span>Hub</span></div>
        </Link>

        {workspaces.length > 0 && (
          <div className="ws-switch" ref={menuRef}>
            <button className="ws-btn" onClick={() => setWsMenu(!wsMenu)} aria-haspopup="listbox" aria-expanded={wsMenu}>
              <span className={cls('dot', ws ? 'ok' : 'dim')} />
              <span className="grow trunc" style={{ textAlign: 'left', fontWeight: 600 }}>{ws?.name || 'Choose a shop'}</span>
              <ChevronsUpDown className="icon dim" />
            </button>
            {wsMenu && (
              <div className="menu" style={{ top: 46, left: 0, right: 0 }} role="listbox">
                {workspaces.map((w) => (
                  <button key={w.id} onClick={() => router.push(`/w/${w.id}`)} role="option" aria-selected={w.id === wsId}>
                    <span className={cls('dot', w.advertiser_id ? 'ok' : 'dim')} />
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

        {shopNav.length > 0 && <div className="side-section">{ws?.name ? 'This shop' : 'Shop'}</div>}
        {shopNav.map((n: any) => (
          <Link key={n.href} href={n.href} className={cls('nav-link', isActive(n.href, n.exact) && 'active')}>
            <n.icon className="icon" />{n.label}{n.count ? <span className="count">{n.count}</span> : null}
          </Link>
        ))}

        <div className="side-foot" style={{ position: 'relative' }}>
          <Avatar name={profile?.name || profile?.email} />
          <div className="grow">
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
          <div className="top-actions" id="top-actions" />
        </header>
        {children}
      </div>
      {open && <div className="overlay" style={{ zIndex: 55, background: 'rgba(17,17,20,.2)' }} onClick={() => setOpen(false)} />}
    </div>
  );
}

export function PageHead({ kicker, title, sub, children }: { kicker?: string; title: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="page-head">
      <div>
        {kicker && <div className="kicker">{kicker}</div>}
        <h1 className="page-title">{title}</h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {children && <div className="row wrap">{children}</div>}
    </div>
  );
}

export { Zap };
