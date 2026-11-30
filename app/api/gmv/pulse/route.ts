import { NextResponse } from 'next/server';
import { access, workspaceToken } from '@/lib/supabase-server';
import { accountToday, dailyTotals } from '@/lib/tiktok';
import { addDays, monthStart } from '@/lib/dates';
import { readCached } from '@/lib/reportCache';
import { unpackReport } from '@/lib/reportPack';
import { buildBrief } from '@/lib/brief';
import { stockAlerts } from '@/lib/stock';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const cache = new Map<string, { at: number; data: unknown }>();

/** Light, fast numbers for the agency home: month to date, last 7 days vs the 7 before, yesterday. */
export async function GET(req: Request) {
  const ws = new URL(req.url).searchParams.get('ws') || '';
  const { user, canView, s } = await access(ws);
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  if (!canView) return NextResponse.json({ error: 'No access' }, { status: 403 });

  const hit = cache.get(ws);
  if (hit && Date.now() - hit.at < 5 * 60 * 1000) return NextResponse.json(hit.data);

  try {
    const conn = await workspaceToken(ws);
    const { today } = await accountToday(conn);
    const ms = monthStart(today);
    const from = [ms, addDays(today, -13)].sort()[0];
    const [rows, t] = await Promise.all([
      dailyTotals(conn, from, today),
      s.from('hub_targets').select('*').eq('workspace_id', ws).eq('month', ms).maybeSingle(),
    ]);
    const sum = (rs: typeof rows) => {
      const spend = rs.reduce((a, r) => a + r.spend, 0), revenue = rs.reduce((a, r) => a + r.revenue, 0), orders = rs.reduce((a, r) => a + r.orders, 0);
      return { spend, revenue, orders, roas: spend ? revenue / spend : 0 };
    };
    const data = {
      today,
      mtd: sum(rows.filter((r) => r.date >= ms)),
      last7: sum(rows.filter((r) => r.date > addDays(today, -7))),
      prev7: sum(rows.filter((r) => r.date <= addDays(today, -7) && r.date > addDays(today, -14))),
      yesterday: sum(rows.filter((r) => r.date === addDays(today, -1))),
      spark: rows.filter((r) => r.date > addDays(today, -14)).map((r) => r.revenue),
      sparkSpend: rows.filter((r) => r.date > addDays(today, -14)).map((r) => r.spend),
      targets: t.data || null,
      urgent: [] as string[],
    };
    // Same brief as the shop's Overview (7 days), so home health and the Overview always agree.
    const saved = await readCached(s, ws, '7d').catch(() => null);
    if (saved) {
      const rep = unpackReport(saved.report);
      const { data: cat } = await s.from('hub_products').select('item_group_id, title, quantity, status, gmv_max_status').eq('workspace_id', ws);
      const brief = buildBrief(rep, t.data, { revenue: data.mtd.revenue, spend: data.mtd.spend, today }, stockAlerts(cat as any, rep));
      data.urgent = brief.filter((b) => b.severity === 'high').map((b) => b.title);
    }
    cache.set(ws, { at: Date.now(), data });
    return NextResponse.json(data);
  } catch (e: any) {
    console.error('[pulse]', ws, e?.message, e?.cause?.code || '');
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
