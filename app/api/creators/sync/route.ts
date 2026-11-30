import { NextResponse } from 'next/server';
import { access } from '@/lib/supabase-server';
import { readCached } from '@/lib/reportCache';
import { unpackReport } from '@/lib/reportPack';
import { syncCreators } from '@/lib/creatorSync';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// "Sync from GMV Max now" on the Creators page. Uses the saved 30-day report (refreshed every 30 minutes).
export async function POST(req: Request) {
  const ws = new URL(req.url).searchParams.get('ws') || '';
  const { user, canView, s } = await access(ws);
  if (!user || !canView) return NextResponse.json({ error: 'No access' }, { status: 403 });
  const { data: staff } = await s.rpc('hub_is_staff');
  if (!staff) return NextResponse.json({ error: 'Team only' }, { status: 403 });
  const saved = await readCached(s, ws, '30d');
  if (!saved) return NextResponse.json({ error: 'The 30-day GMV Max report has not synced yet. Try again in a few minutes.' }, { status: 409 });
  try {
    return NextResponse.json(await syncCreators(ws, unpackReport(saved.report)));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
