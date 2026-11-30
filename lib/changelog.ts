import { ttGet, campaigns, type Conn } from './tiktok';
import { addDays } from './dates';
import { sbAnon, SERVER_SECRET } from './supabase-server';

/** "2026-11-29 19:24:06" in an IANA zone → UTC ISO string. */
export function zonedToUtc(local: string, tz: string) {
  const [d, t = '00:00:00'] = local.trim().split(' ');
  const [y, mo, da] = d.split('-').map(Number), [h, mi, se] = t.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, da, h, mi, se || 0);
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(guess)).reduce((a, p) => ({ ...a, [p.type]: p.value }), {} as Record<string, string>);
  const asTz = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return new Date(guess - (asTz - guess)).toISOString();
}

const num = (s: string) => Number(String(s).replace(/,/g, ''));

/** Turn one TikTok change-history entry into a Decision log row. */
function toDecision(e: any, camp: { id: string; name: string }, tz: string) {
  const values: string[] = (e.activity_details || []).map((a: any) => a.value).filter(Boolean);
  const text = values.join(' · ');
  const desc = (e.activity_details || []).map((a: any) => a.description).filter(Boolean).join(' ');
  let action = 'tiktok_change', params: Record<string, unknown> = {}, extra = '';
  let m: RegExpMatchArray | null;
  if ((m = text.match(/target ROI:\s*([\d.,]+)\s*to\s*([\d.,]+)/i))) { action = 'update_roi'; params = { roas_bid_from: num(m[1]), roas_bid: num(m[2]) }; }
  else if ((m = text.match(/budget:\s*([\d.,]+)\s*[A-Z]{3}\s*to\s*([\d.,]+)/i))) { action = 'update_budget'; params = { budget_from: num(m[1]), budget: num(m[2]) }; }
  else if (/max delivery/i.test(text)) action = 'max_delivery';
  else if (/boost/i.test(text)) {
    action = 'creative_boost';
    const b = desc.match(/Daily budget:\s*([\d.,]+)/i), ids = desc.match(/Creative IDs:\s*([\d,]+)/i);
    if (b) params.budget = num(b[1]);
    if (ids) extra = ` (${ids[1].split(',').filter(Boolean).length} videos)`;
  }
  else if (/(pause|disable)/i.test(text)) action = 'pause_campaign';
  else if (/(enable|resume|turn on)/i.test(text)) action = 'enable_campaign';
  else if (/(exclude|remove)/i.test(text)) action = 'remove_creative';
  else if (/(add back|restore)/i.test(text)) action = 'add_creative';
  // Product lists are long ID dumps: summarise them.
  const prod = (values[0] || '').match(/^Change products:\s*(added|removed)\s*([\d,\s]+)/i);
  if (prod) values[0] = `${prod[1][0].toUpperCase() + prod[1].slice(1)} ${prod[2].split(',').filter((x) => x.trim()).length} products`;
  const creative = e.object_type === 'CREATIVE' && action !== 'creative_boost';
  return {
    action, campaign_id: camp.id, entity_type: creative ? 'creative' : 'campaign', entity_id: creative ? String(e.object_id) : camp.id,
    entity_name: camp.name, params, created_at: zonedToUtc(e.operation_time, tz),
    reason: `Changed in TikTok Ads Manager: ${values[0] || 'change'}${extra}`.slice(0, 500),
    created_by_name: e.operator ? `TikTok · ${e.operator}` : 'TikTok Ads Manager',
    external_key: `${e.object_id}|${e.operation_time}|${values[0] || ''}`.slice(0, 300),
  };
}

/** Pull GMV Max change history for every campaign and add new entries to the Decision log. */
export async function importChangelog(conn: Conn, ws: string, tz: string, today: string, days: number) {
  const start = addDays(today, -days);
  const camps = await campaigns(conn, addDays(today, -30), today);
  const rows: any[] = [];
  for (const c of camps) {
    for (let page = 1; page <= 15; page++) {
      const d = await ttGet(conn, '/gmv_max/campaign/changelog/get/', { advertiser_id: conn.advertiser_id, campaign_id: c.id, start_date: start, end_date: today, page, page_size: 20 }, 'v2.0');
      (d?.list || []).forEach((e: any) => rows.push(toDecision(e, c, tz)));
      if (page >= (d?.page_info?.total_page || 1)) break;
    }
  }
  if (!rows.length) return 0;
  const { data, error } = await sbAnon().rpc('hub_server_import_decisions', { p_secret: SERVER_SECRET, ws, p_rows: rows });
  if (error) throw new Error(error.message);
  return (data as number) || 0;
}
