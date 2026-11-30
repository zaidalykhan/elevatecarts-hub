'use client';
import { Badge } from './ui';
import { EyeOff, Eye, Rocket, Zap, Wallet, Target, PauseCircle, PlayCircle, NotebookPen } from 'lucide-react';
import { money, roas } from '@/lib/format';

const LABELS: Record<string, string> = {
  remove_creative: 'Excluded video', add_creative: 'Re-added video', creative_boost: 'Boosted video', max_delivery: 'Max delivery',
  update_budget: 'Budget change', update_roi: 'ROI target change', pause_campaign: 'Paused campaign', enable_campaign: 'Turned campaign on', note: 'Note', tiktok_change: 'Change in TikTok',
};
export const actionLabel = (a: string) => LABELS[a] || a;

export function VerdictBadge({ d }: { d: any }) {
  if (d.action === 'note') return <Badge>Note</Badge>;
  if (d.api_ok === false) return <Badge tone="no">Failed</Badge>;
  if (d.verdict === 'worked') return <Badge tone="ok">Worked</Badge>;
  if (d.verdict === 'hurt') return <Badge tone="no">Hurt</Badge>;
  if (d.verdict === 'neutral') return <Badge>No clear change</Badge>;
  return <Badge tone="info">Checking</Badge>;
}

export function ImpactLine({ c }: { c: any }) {
  if (!c) return null;
  const arrow = (v: number | null, goodUp: boolean) => v === null || v === undefined ? '—' : <span className={(v >= 0) === goodUp ? 'up' : 'down'} style={{ fontWeight: 600 }}>{v >= 0 ? '+' : ''}{v.toFixed(0)}%</span>;
  return (
    <div className="small">
      <span className="dim">{c.days}d {c.level === 'campaign' ? 'campaign' : 'video'}: </span>
      ROAS {roas(c.before?.roas)} → {roas(c.after?.roas)} ({arrow(c.roas_delta, true)}), CPO {money(c.before?.cpo, { cents: true })} → {money(c.after?.cpo, { cents: true })} ({arrow(c.cpo_delta, false)}), spend {money(c.before?.spend)} → {money(c.after?.spend)}
    </div>
  );
}

const ICONS: Record<string, [any, string]> = {
  remove_creative: [EyeOff, ''], add_creative: [Eye, 'info'], creative_boost: [Rocket, 'ok'], max_delivery: [Zap, 'ok'],
  update_budget: [Wallet, 'warn'], update_roi: [Target, 'warn'], pause_campaign: [PauseCircle, ''], enable_campaign: [PlayCircle, 'ok'], note: [NotebookPen, 'dim'], tiktok_change: [NotebookPen, 'info'],
};
export function ActionIcon({ a }: { a: string }) {
  const [I, tone] = ICONS[a] || [NotebookPen, 'dim'];
  return <span className={'chip-icon ' + tone}><I className="icon" /></span>;
}
