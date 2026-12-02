'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { sb } from './supabase';

export type Workspace = { id: string; slug?: string | null; name: string; advertiser_id: string | null; store_id: string | null; status: string; notes: string | null; created_at: string; other_cost_pct?: number | null; commission_pct?: number | null; shipping_per_order?: number | null; logo_url?: string | null };
export type Profile = { user_id: string; email: string; name: string | null; agency_role: 'admin' | 'team' | 'client'; avatar_url?: string | null };
export type Member = { workspace_id: string; role: 'team' | 'client' };

type Ctx = {
  ready: boolean;
  profile: Profile | null;
  workspaces: Workspace[];
  memberships: Member[];
  isAdmin: boolean;
  isStaff: boolean;
  canEdit: (ws: string) => boolean;
  reload: () => Promise<void>;
  toast: (m: string, err?: boolean) => void;
};

const SessionCtx = createContext<Ctx | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [memberships, setMemberships] = useState<Member[]>([]);
  const [t, setT] = useState<{ m: string; err?: boolean } | null>(null);

  const load = useCallback(async () => {
    const s = sb();
    const { data: { user } } = await s.auth.getUser();
    if (!user) { window.location.href = '/login'; return; }
    await s.rpc('hub_claim_invites');
    const [p, w, m] = await Promise.all([
      s.from('hub_profiles').select('*').eq('user_id', user.id).maybeSingle(),
      s.from('hub_workspaces').select('*').neq('status', 'archived').order('name'),
      s.from('hub_members').select('workspace_id,role').eq('user_id', user.id),
    ]);
    setProfile(p.data as Profile);
    setWorkspaces((w.data || []) as Workspace[]);
    setMemberships((m.data || []) as Member[]);
    setReady(true);
  }, []);

  useEffect(() => { load(); }, [load]);

  const toast = useCallback((m: string, err?: boolean) => {
    setT({ m, err });
    setTimeout(() => setT(null), 3200);
  }, []);

  const isAdmin = profile?.agency_role === 'admin';
  const isStaff = isAdmin || profile?.agency_role === 'team';
  const canEdit = useCallback((ws: string) => isAdmin || memberships.some((m) => m.workspace_id === ws && m.role === 'team'), [isAdmin, memberships]);

  return (
    <SessionCtx.Provider value={{ ready, profile, workspaces, memberships, isAdmin, isStaff, canEdit, reload: load, toast }}>
      {children}
      {t && <div className={`toast ${t.err ? 'err' : ''}`} role="status">{t.m}</div>}
    </SessionCtx.Provider>
  );
}

export function useSession(): Ctx {
  const c = useContext(SessionCtx);
  if (!c) throw new Error('useSession outside provider');
  return c;
}

/** Readable link for a shop page: wsPath(w, '/gmv') -> /w/glo-melanin/gmv */
export const wsPath = (w: { id: string; slug?: string | null }, rest = '') => `/w/${w.slug || w.id}${rest}`;
