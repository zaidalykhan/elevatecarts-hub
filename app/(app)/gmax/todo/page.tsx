'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, X, Rocket, EyeOff, RotateCcw, ArrowRight, PartyPopper, KeyRound } from 'lucide-react';
import { useGmax, useInView, type FinderRow } from '@/lib/gmax';
import { todoItems, KIND_ICON, finderCreative, type TodoItem, type TodoGroup } from '@/lib/gmaxTodo';
import { useSession } from '@/lib/session';
import { sb } from '@/lib/supabase';
import { ShopMark } from '@/components/ImageUpload';
import { ActionModal, type ActionKind } from '@/components/ActionModal';
import { Card, Empty, Skeleton, Avatar } from '@/components/ui';
import { money, cls } from '@/lib/format';
import { opsToday } from '@/lib/dates';
import type { Creative } from '@/lib/tiktok';

const GROUPS: { k: TodoGroup; title: string; sub: string }[] = [
  { k: 'now', title: 'Fix now', sub: 'Money is being lost or a target is slipping' },
  { k: 'today', title: 'Do today', sub: 'Clear wins: scale what works, cut what doesn\'t, test strong new videos' },
  { k: 'later', title: 'When you can', sub: 'Worth a look, nothing urgent' },
];

function useHidden() {
  const day = opsToday();
  const [h, setH] = useState<Record<string, string>>({});
  useEffect(() => { try { setH(JSON.parse(localStorage.getItem('hub:gmax:done') || '{}')); } catch { /* ignore */ } }, []);
  const hide = (k: string) => setH((cur) => {
    const next = Object.fromEntries(Object.entries({ ...cur, [k]: day }).filter(([, d]) => d === day));
    try { localStorage.setItem('hub:gmax:done', JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });
  return { isHidden: (k: string) => h[k] === day, hide };
}

export default function TodoPage() {
  const { shop, setShop, reloadOverview } = useGmax();
  const view = useInView();
  const { canEdit, profile, toast } = useSession();
  const { isHidden, hide } = useHidden();
  const [act, setAct] = useState<{ item: TodoItem; kind: ActionKind; c: Creative } | null>(null);
  const items = useMemo(() => (view ? todoItems(view) : []), [view]);
  const shown = items.filter((i) => !isHidden(i.key));
  const doneToday = items.length - shown.length;

  const markFinder = async (i: TodoItem, patch: Record<string, unknown>) => {
    const f = i.finder!;
    const { error } = await sb().from('hub_video_candidates').update(patch).eq('workspace_id', i.shop.id).eq('item_id', f.item_id).eq('campaign_id', f.campaign_id);
    if (error) toast(error.message, true);
    hide(i.key);
  };

  if (!view) return <div className="stack">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} h={64} />)}</div>;
  if (!shown.length) return <Card><Empty icon={PartyPopper} title="All clear">{doneToday ? `You cleared ${doneToday} item${doneToday > 1 ? 's' : ''} today.` : 'Nothing needs doing in these shops right now.'} New items show up as the numbers refresh.</Empty></Card>;

  const actions = (i: TodoItem) => {
    const edit = canEdit(i.shop.id);
    const f = i.finder;
    const btns: React.ReactNode[] = [];
    if (edit && f) {
      if (f.delivery_status === 'AUTHORIZATION_NEEDED') btns.push(<span key="k" className="gx-note"><KeyRound className="icon" />Needs the creator&apos;s Spark code</span>);
      else btns.push(<button key="a" className="btn btn-sm btn-primary" onClick={() => setAct({ item: i, kind: f.bucket === 'addback' ? 'add_creative' : 'creative_boost', c: finderCreative(f) })}>{f.bucket === 'addback' ? <><RotateCcw className="icon" />Add back</> : <><Rocket className="icon" />Boost</>}</button>);
      btns.push(<button key="x" className="btn btn-sm btn-ghost btn-icon" title="Not interested" aria-label="Not interested" onClick={() => markFinder(i, { dismissed_at: new Date().toISOString(), dismissed_by_name: profile?.name || null })}><X className="icon" /></button>);
      return btns;
    }
    if (edit && i.creative?.item_id && !i.creative.is_card) {
      if (i.kind === 'pause') btns.push(<button key="e" className="btn btn-sm btn-danger" onClick={() => setAct({ item: i, kind: 'remove_creative', c: i.creative! })}><EyeOff className="icon" />Exclude</button>);
      if (i.kind === 'scale') btns.push(<button key="b" className="btn btn-sm btn-ok" onClick={() => setAct({ item: i, kind: 'creative_boost', c: i.creative! })}><Rocket className="icon" />Boost</button>);
    }
    const link = i.kind === 'fatigue' ? '/gmax/videos?f=new' : i.kind === 'pause' && !i.creative ? '/gmax/videos?f=pause' : i.kind === 'stock' || i.kind === 'product' ? '/gmax/products' : i.kind === 'account' || i.kind === 'pacing' ? '/gmax/campaigns' : null;
    if (link) btns.push(<Link key="l" href={link} className="btn btn-sm" onClick={() => setShop(i.shop.id)}>{i.kind === 'fatigue' ? 'Find replacement' : 'Open'}<ArrowRight className="icon" /></Link>);
    btns.push(<button key="d" className="btn btn-sm btn-ghost btn-icon" title="Done, hide for today" aria-label="Done" onClick={() => hide(i.key)}><Check className="icon" /></button>);
    return btns;
  };

  return (
    <div className="stack" style={{ gap: 18 }}>
      {GROUPS.map((g) => {
        const list = shown.filter((i) => i.group === g.k);
        if (!list.length) return null;
        const stake = list.reduce((a, i) => a + (i.impact || 0), 0);
        return (
          <Card key={g.k} className={cls('gx-todo', g.k)} title={<>{g.title} <span className="gx-count">{list.length}</span></>} sub={g.sub} action={stake > 0 ? <span className="gx-stake">about {money(stake)}/day at stake</span> : undefined}>
            {list.map((i) => {
              const I = KIND_ICON[i.kind] || AlertTriangle;
              const thumb = i.finder?.cover_url || null;
              return (
                <div key={i.key} className="gx-todo-row">
                  {thumb ? <img className="gx-todo-thumb" src={thumb} alt="" referrerPolicy="no-referrer" onError={(e) => { (e.target as HTMLImageElement).style.visibility = 'hidden'; }} />
                    : i.creative?.creator ? <Avatar name={i.creative.creator} src={i.creative.creator_avatar} size={40} />
                    : <span className={cls('chip-icon', i.tone)}><I className="icon" /></span>}
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="row" style={{ gap: 8, minWidth: 0 }}>
                      {shop === 'all' && <span className="gx-shop-tag"><ShopMark name={i.shop.name} logo={i.shop.logo} className="ws-mini" />{i.shop.name}</span>}
                      <b className="trunc">{i.title}</b>
                    </div>
                    <div className="small muted" style={{ marginTop: 2 }}>{i.detail}</div>
                    {i.reasons && i.reasons.length > 1 && <div className="small dim" style={{ marginTop: 2 }}>{i.reasons.slice(1, 3).join(' · ')}</div>}
                  </div>
                  {i.impact ? <span className="gx-stake hide-sm">{money(i.impact)}/day</span> : null}
                  <div className="row" style={{ gap: 6, flexShrink: 0 }}>{actions(i)}</div>
                </div>
              );
            })}
          </Card>
        );
      })}
      {doneToday > 0 && <p className="small dim" style={{ textAlign: 'center' }}>{doneToday} done today</p>}

      {act && (
        <ActionModal ws={act.item.shop.id} kind={act.kind} creative={act.c} days={7} onClose={() => setAct(null)}
          onDone={() => {
            if (act.item.finder) markFinder(act.item, { action: act.kind, action_at: new Date().toISOString(), action_by_name: profile?.name || null, baseline: { spend: act.item.finder.ad_spend_7d, revenue: act.item.finder.ad_revenue_7d, orders: act.item.finder.ad_orders_7d } });
            else hide(act.item.key);
            setTimeout(reloadOverview, 1500);
          }} />
      )}
    </div>
  );
}
