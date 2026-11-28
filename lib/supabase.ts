import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const SUPABASE_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

let browser: SupabaseClient | null = null;
export function sb(): SupabaseClient {
  if (!browser) browser = createBrowserClient(SUPABASE_URL, SUPABASE_ANON);
  return browser;
}
