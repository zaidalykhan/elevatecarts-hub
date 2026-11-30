import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { SUPABASE_URL, SUPABASE_ANON } from './supabase';

// Next.js caches fetch() responses on the server by default, POSTs included. Database reads
// must always be live, so every Supabase call opts out.
const noStore: typeof fetch = (input, init) => fetch(input, { ...init, cache: 'no-store' });

/** Supabase client acting as the signed-in user (RLS applies). */
export function sbServer(): SupabaseClient {
  const store = cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON, {
    global: { fetch: noStore },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list: { name: string; value: string; options?: any }[]) => {
        try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch { /* read-only in RSC */ }
      },
    },
  });
}

/** Anonymous client for server-secret RPCs (cron + token lookup). Never exposed to the browser. */
export function sbAnon(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON, { auth: { persistSession: false }, global: { fetch: noStore } });
}

export const SERVER_SECRET = process.env.HUB_SERVER_SECRET || '';

export async function workspaceToken(ws: string) {
  const { data, error } = await sbAnon().rpc('hub_server_token', { p_secret: SERVER_SECRET, ws });
  if (error) throw new Error('Token lookup failed: ' + error.message);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.access_token) throw new Error('This shop is not connected to TikTok yet.');
  if (!row.store_id) throw new Error('This shop has no TikTok Shop ID set. Add it in Settings.');
  return row as { advertiser_id: string; store_id: string; access_token: string };
}

/** Returns the signed-in user and what they can do in a workspace. */
export async function access(ws: string) {
  const s = sbServer();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return { user: null, canView: false, canEdit: false, s };
  const [{ data: canView }, { data: canEdit }] = await Promise.all([
    s.rpc('hub_can_view', { ws }),
    s.rpc('hub_can_edit', { ws }),
  ]);
  return { user, canView: !!canView, canEdit: !!canEdit, s };
}
