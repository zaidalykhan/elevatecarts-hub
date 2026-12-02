import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { SUPABASE_URL, SUPABASE_ANON } from './lib/supabase';

const PUBLIC = ['/login', '/auth', '/api/cron', '/api/tiktok/account-callback', '/api/tts/callback', '/connected', '/api/mcp'];

// Small per-instance cache: shop slugs and ids rarely change.
const WS_CACHE = new Map<string, { id: string; slug: string; at: number }>();
async function wsLookup(supabase: any, by: 'id' | 'slug', v: string) {
  const k = by + ':' + v.toLowerCase(), c = WS_CACHE.get(k);
  if (c && Date.now() - c.at < 5 * 60_000) return c;
  const { data } = await supabase.from('hub_workspaces').select('id, slug').eq(by, by === 'slug' ? v.toLowerCase() : v).maybeSingle();
  if (!data?.slug) return null;
  const hit = { id: data.id, slug: data.slug, at: Date.now() };
  WS_CACHE.set('id:' + data.id, hit); WS_CACHE.set('slug:' + data.slug, hit);
  return hit;
}

export async function middleware(req: NextRequest) {
  // Local design preview only (never set on Vercel): skip the server-side auth check.
  if (process.env.HUB_PREVIEW === '1') return NextResponse.next();
  let res = NextResponse.next({ request: req });
  const supabase = createServerClient(
    SUPABASE_URL,
    SUPABASE_ANON,
    {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (list: { name: string; value: string; options?: any }[]) => {
          list.forEach(({ name, value }) => req.cookies.set(name, value));
          res = NextResponse.next({ request: req });
          list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
        },
      },
    },
  );
  const { data: { user } } = await supabase.auth.getUser();
  const path = req.nextUrl.pathname;
  const isPublic = PUBLIC.some((p) => path.startsWith(p));

  if (!user && !isPublic) {
    if (path.startsWith('/api/')) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = path === '/' ? '' : `?next=${encodeURIComponent(path)}`;
    return NextResponse.redirect(url);
  }
  // Readable shop links: /w/glo-melanin/... is served by /w/<id>/...; old /w/<id>/... links redirect to the readable one.
  const m = user && !path.startsWith('/api/') ? path.match(/^\/w\/([^/]+)(\/.*)?$/) : null;
  if (m) {
    const seg = decodeURIComponent(m[1]), rest = m[2] || '';
    const isId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(seg);
    const hit = await wsLookup(supabase, isId ? 'id' : 'slug', seg);
    if (hit) {
      const url = req.nextUrl.clone();
      if (isId) { url.pathname = `/w/${hit.slug}${rest}`; const r = NextResponse.redirect(url, 308); res.cookies.getAll().forEach((c) => r.cookies.set(c)); return r; }
      url.pathname = `/w/${hit.id}${rest}`;
      const r = NextResponse.rewrite(url, { request: req }); res.cookies.getAll().forEach((c) => r.cookies.set(c)); return r;
    }
  }
  if (user && path === '/login') {
    const url = req.nextUrl.clone();
    url.pathname = '/';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return res;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.png|logo.png|robots.txt).*)'],
};
