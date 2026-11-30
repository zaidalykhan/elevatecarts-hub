import { NextResponse } from 'next/server';
import { access, SERVER_SECRET } from '@/lib/supabase-server';
import { TT_APP_SECRET, signPayload } from '@/lib/tiktok-oauth';
import { accountAuthUrl } from '@/lib/ttAccount';

export const dynamic = 'force-dynamic';

// Starts the brand's TikTok account sign-in. Anyone with access to the shop can do it,
// so a client can connect their own account.
export async function GET(req: Request) {
  const u = new URL(req.url);
  const ws = u.searchParams.get('ws') || '';
  const { user, canView } = await access(ws);
  if (!user) return NextResponse.redirect(`${u.origin}/login`);
  if (!canView) return NextResponse.redirect(`${u.origin}/`);
  if (!TT_APP_SECRET || !SERVER_SECRET) return NextResponse.redirect(`${u.origin}/w/${ws}/settings?tt_account_error=${encodeURIComponent('TikTok is not set up yet.')}`);
  return NextResponse.redirect(accountAuthUrl(signPayload({ ws, uid: user.id })));
}
