import { NextResponse } from 'next/server';
import { sbServer } from '@/lib/supabase-server';

export async function GET(req: Request) {
  const u = new URL(req.url);
  const code = u.searchParams.get('code');
  const next = u.searchParams.get('next') || '/';
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/';
  if (code) {
    const s = sbServer();
    const { error } = await s.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(new URL('/login?error=' + encodeURIComponent('That link has expired. Request a new one.'), u.origin));
    await s.rpc('hub_claim_invites');
  }
  return NextResponse.redirect(new URL(safeNext, u.origin));
}
