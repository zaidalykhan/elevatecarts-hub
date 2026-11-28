import { NextResponse } from 'next/server';
import { access, workspaceToken } from '@/lib/supabase-server';
import { ttPost } from '@/lib/tiktok';

export const dynamic = 'force-dynamic';

const ACTIONS = ['remove_creative', 'add_creative', 'creative_boost', 'max_delivery', 'update_budget', 'update_roi', 'pause_campaign', 'enable_campaign', 'note'] as const;
type Action = (typeof ACTIONS)[number];

function scheduleEnd(hours: number) {
  // TikTok expects 'YYYY-MM-DD HH:mm:ss' (UTC)
  return new Date(Date.now() + hours * 3600000).toISOString().replace('T', ' ').slice(0, 19);
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const ws: string = b.ws;
  const action: Action = b.action;
  if (!ws || !ACTIONS.includes(action)) return NextResponse.json({ error: 'Bad request' }, { status: 400 });

  const { user, canEdit, s } = await access(ws);
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  if (!canEdit) return NextResponse.json({ error: 'Only the ElevateCarts team can make changes' }, { status: 403 });

  const campaign_id = b.campaign_id ? String(b.campaign_id) : '';
  const item_id = b.item_id ? String(b.item_id) : '';
  const spu = b.item_group_id ? String(b.item_group_id) : '';
  let result: { code: number; message?: string; data?: any } = { code: 0 };

  try {
    if (action !== 'note') {
      const conn = await workspaceToken(ws);
      const adv = conn.advertiser_id;
      switch (action) {
        case 'remove_creative':
        case 'add_creative':
          if (!campaign_id || !item_id || !spu) return NextResponse.json({ error: 'campaign, video and product are required' }, { status: 400 });
          result = await ttPost(conn, '/campaign/gmv_max/creative/update/', { advertiser_id: adv, campaign_id, action: action === 'remove_creative' ? 'REMOVE' : 'ADD', item_list: [{ item_id, spu_id_list: [spu] }] });
          break;
        case 'creative_boost':
        case 'max_delivery': {
          const budget = Number(b.budget);
          if (!(budget > 0)) return NextResponse.json({ error: 'Budget is required' }, { status: 400 });
          const session: Record<string, unknown> = { bid_type: action === 'creative_boost' ? 'CREATIVE_NO_BID' : 'NO_BID', product_list: [{ spu_id: spu }], budget };
          if (action === 'creative_boost') session.item_id = item_id;
          if (Number(b.hours) > 0) { session.schedule_type = 'SCHEDULE_START_END'; session.schedule_end_time = scheduleEnd(Number(b.hours)); }
          else session.schedule_type = 'SCHEDULE_FROM_NOW';
          result = await ttPost(conn, '/campaign/gmv_max/session/create/', { advertiser_id: adv, store_id: conn.store_id, campaign_id, session });
          break;
        }
        case 'update_budget':
          result = await ttPost(conn, '/campaign/gmv_max/update/', { advertiser_id: adv, campaign_id, budget: Number(b.budget) });
          break;
        case 'update_roi':
          result = await ttPost(conn, '/campaign/gmv_max/update/', { advertiser_id: adv, campaign_id, roas_bid: Number(b.roas_bid) });
          break;
        case 'pause_campaign':
        case 'enable_campaign':
          result = await ttPost(conn, '/campaign/status/update/', { advertiser_id: adv, campaign_ids: [campaign_id], operation_status: action === 'pause_campaign' ? 'DISABLE' : 'ENABLE' });
          break;
      }
    }
  } catch (e: any) {
    result = { code: -1, message: e.message };
  }

  const ok = result.code === 0;
  const { data: prof } = await s.from('hub_profiles').select('name,email').eq('user_id', user.id).maybeSingle();
  const { data: decision, error: logErr } = await s.from('hub_decisions').insert({
    workspace_id: ws, action,
    entity_type: item_id ? 'creative' : campaign_id ? 'campaign' : 'account',
    entity_id: item_id || campaign_id || null, entity_name: b.entity_name || null,
    campaign_id: campaign_id || null, item_group_id: spu || null,
    reason: b.reason || null,
    params: { budget: b.budget ?? null, hours: b.hours ?? null, roas_bid: b.roas_bid ?? null },
    api_ok: ok, api_error: ok ? null : result.message || 'TikTok error ' + result.code,
    before: b.before || null, verdict: ok && action !== 'note' ? 'pending' : null,
    client_visible: b.client_visible !== false,
    created_by: user.id, created_by_name: prof?.name || prof?.email || user.email,
  }).select().single();

  if (!ok) return NextResponse.json({ error: result.message || 'TikTok rejected the change', decision }, { status: 400 });
  return NextResponse.json({ ok: true, decision, logged: !logErr, data: result.data ?? null });
}
