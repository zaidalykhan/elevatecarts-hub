import { NextResponse } from 'next/server';
import { sbServer } from '@/lib/supabase-server';
import { creditBalance, kalodataReady } from '@/lib/kalodata';

export const dynamic = 'force-dynamic';

export async function GET() {
  const s = sbServer();
  const { data: staff } = await s.rpc('hub_is_staff');
  if (!staff) return NextResponse.json({ error: 'Team only' }, { status: 403 });
  if (!kalodataReady()) return NextResponse.json({ connected: false });
  try {
    const d: any = await creditBalance();
    const bal = typeof d === 'number' ? d : Number(d?.totalRemain ?? d?.mainRemain ?? d?.balance ?? d?.credit ?? d?.credits ?? d?.remaining ?? d?.available ?? NaN);
    return NextResponse.json({ connected: true, balance: isFinite(bal) ? bal : null, raw: isFinite(bal) ? undefined : d });
  } catch (e: any) { return NextResponse.json({ connected: true, error: e.message }); }
}
