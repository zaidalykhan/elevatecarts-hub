import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

// Public values (safe to ship to the browser); env vars override them.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://yumyiqbzcokmzzzwsipe.supabase.co';
export const SUPABASE_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_xqS6WcqtrKWzfKQzcsUFUQ_6JK5JZF_';

let browser: SupabaseClient | null = null;
export function sb(): SupabaseClient {
  if (!browser) browser = createBrowserClient(SUPABASE_URL, SUPABASE_ANON);
  return browser;
}
