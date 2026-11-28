import type { FullReport } from './tiktok';
import type { Scorecard } from './scorecard';
import { money } from './format';
import { creativeName } from './creative';
import { fmtDate } from './dates';
import { actionLabelPlain } from './labels';

/** TikTok product titles are SEO soup; keep the first few words for a headline. */
export function shortProduct(name: string) {
  const clean = name.replace(/\s*[-|–].*$/, '').replace(/\s+(with|for)\s.*$/i, '').trim() || name;
  const words = clean.split(/\s+/);
  return words.length > 6 ? words.slice(0, 6).join(' ') + '…' : clean;
}

export type Win = {
  id?: string; workspace_id?: string; kind: string; metric: string; title: string; detail?: string | null; how?: string | null;
  link?: string | null; source_key?: string | null; period?: string | null; client_visible?: boolean; created_at?: string;
};

export const KIND: Record<string, { label: string; color: string }> = {
  video: { label: 'Top video', color: '#ff0a7f' },
  roas: { label: 'Efficiency', color: '#b43bdd' },
  growth: { label: 'Growth', color: '#22c55e' },
  record: { label: 'Record', color: '#f59e0b' },
  revenue: { label: 'Revenue', color: '#00a9e4' },
  decision: { label: 'Optimization', color: '#16a34a' },
  retainer: { label: 'Creator return', color: '#ff0a7f' },
  sample: { label: 'Sample hit', color: '#b43bdd' },
  custom: { label: 'Win', color: '#f7294f' },
};

/** Turns the last 30 days of data into win suggestions worth putting on the wall. */
export function suggestWins(r: FullReport | null, decisions: any[], cards: Scorecard[], samples: any[]): Win[] {
  const out: Win[] = [];
  const month = r ? r.end.slice(0, 7) : new Date().toISOString().slice(0, 7);
  if (r && r.totals.revenue > 0) {
    const vids = r.creatives.filter((c) => !c.is_card && c.item_id && c.orders > 0);
    // A "win" has to pay back: only videos at 2x ROAS or better qualify.
    const top = [...vids].filter((c) => c.roas >= 2).sort((a, b) => b.revenue - a.revenue)[0];
    if (top) out.push({
      kind: 'video', metric: money(top.revenue), title: top.product ? `${creativeName(top)}'s video on ${shortProduct(top.product)}` : `${creativeName(top)}'s video`,
      detail: `${top.orders.toLocaleString()} orders at ${top.roas.toFixed(1)}x ROAS in 30 days`, how: 'A creator video pushed through GMV Max and kept running while it paid back.',
      link: top.creator ? `https://www.tiktok.com/@${top.creator}/video/${top.item_id}` : null, source_key: `video:${top.item_id}:${month}`, period: month,
    });
    // Needs real spend behind it, or a $1 test reads as a 500x miracle.
    const eff = [...vids].filter((c) => c.orders >= 10 && c.spend >= 100 && c.item_id !== top?.item_id).sort((a, b) => b.roas - a.roas)[0];
    if (eff && eff.roas >= 3) out.push({
      kind: 'roas', metric: `${eff.roas.toFixed(1)}x ROAS`, title: eff.product ? `${creativeName(eff)} on ${shortProduct(eff.product)}` : `${creativeName(eff)}'s video`,
      detail: `${money(eff.revenue)} from ${money(eff.spend)} of ad spend, ${eff.orders} orders`, how: 'Kept running in GMV Max while it beat the ROAS target.',
      source_key: `roas:${eff.item_id}:${month}`, period: month,
    });
    const g = r.prevTotals.revenue ? ((r.totals.revenue - r.prevTotals.revenue) / r.prevTotals.revenue) * 100 : null;
    if (g !== null && g >= 10) out.push({
      kind: 'growth', metric: `+${g.toFixed(0)}%`, title: 'GMV Max revenue, last 30 days vs the 30 before',
      detail: `${money(r.totals.revenue)} vs ${money(r.prevTotals.revenue)}`, how: 'Cut the videos burning budget, scaled the ones paying back, fed the campaign new creator content.',
      source_key: `growth:${r.end}`, period: month,
    });
    out.push({
      kind: 'revenue', metric: money(r.totals.revenue), title: 'GMV Max revenue in 30 days',
      detail: `${r.totals.roas.toFixed(2)}x ROAS across ${r.totals.orders.toLocaleString()} orders`, how: null, source_key: `revenue:${r.end}`, period: month,
    });
    const best = [...r.daily].sort((a, b) => b.revenue - a.revenue)[0];
    if (best && r.daily.length >= 7) out.push({
      kind: 'record', metric: money(best.revenue), title: `Best day of the last 30: ${fmtDate(best.date, true)}`,
      detail: `${best.orders.toLocaleString()} orders at ${best.spend ? (best.revenue / best.spend).toFixed(1) : '—'}x ROAS`, source_key: `bestday:${best.date}`, period: month,
    });
  }
  decisions.filter((d) => d.verdict === 'worked' && (d.check_7d || d.check_3d)).slice(0, 4).forEach((d) => {
    const c = d.check_7d || d.check_3d;
    if (!c?.roas_delta || c.roas_delta < 5) return;
    out.push({
      kind: 'decision', metric: `+${c.roas_delta.toFixed(0)}% ROAS`, title: `${actionLabelPlain(d.action)}${d.entity_name ? ': ' + d.entity_name.split(' · ')[0] : ''}`,
      detail: `${c.level === 'campaign' ? 'Campaign' : 'Video'} ROAS ${c.before.roas.toFixed(2)}x to ${c.after.roas.toFixed(2)}x over ${c.days} days`, how: d.reason || null,
      source_key: `decision:${d.id}`, period: d.created_at?.slice(0, 7),
    });
  });
  cards.filter((c) => c.retainerPaid > 0 && c.roi && c.roi >= 4).sort((a, b) => (b.roi || 0) - (a.roi || 0)).slice(0, 2).forEach((c) => out.push({
    kind: 'retainer', metric: `${c.roi!.toFixed(1)}x`, title: `Return on @${c.handle}'s retainer`,
    detail: `${money(c.gmv)} in GMV from ${money(c.retainerPaid)} paid`, how: 'Picked from the sample program on post rate and GMV per sample, then put on a monthly retainer.',
    source_key: `retainer:${c.id}:${month}`, period: month,
  }));
  samples.filter((s) => Number(s.gmv) >= 1000).sort((a, b) => b.gmv - a.gmv).slice(0, 2).forEach((s) => out.push({
    kind: 'sample', metric: money(s.gmv), title: `From one sample to @${s.hub_creators?.handle || 'a creator'}`,
    detail: `${s.product} · about ${money(Number(s.cost) * (s.qty || 1))} in product`, source_key: `sample:${s.id}`, period: (s.shipped_at || s.requested_at || '').slice(0, 7),
  }));
  return out;
}

/** A LinkedIn post in Zaid's style: short lines, real numbers, no hype, no emojis. */
export function toPost(w: Win, brand: string, hideBrand: boolean): string {
  const who = hideBrand ? 'an active client (US market)' : brand;
  const lines = [
    `${w.metric}.`,
    '',
    `${w.title}, for ${who}.`,
  ];
  if (w.detail) lines.push('', `${w.detail}.`.replace('..', '.'));
  if (w.how) lines.push('', `What we did: ${w.how.replace(/\.$/, '')}.`);
  if (w.kind !== 'custom') lines.push('', 'Numbers straight from the TikTok dashboard, not a projection.');
  return lines.join('\n');
}
