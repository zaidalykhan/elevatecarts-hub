const LABELS: Record<string, string> = {
  remove_creative: 'Excluded video', add_creative: 'Re-added video', creative_boost: 'Boosted video', max_delivery: 'Max delivery',
  update_budget: 'Budget change', update_roi: 'ROI target change', pause_campaign: 'Paused campaign', enable_campaign: 'Turned campaign on', note: 'Note', tiktok_change: 'Change in TikTok',
};
export const actionLabelPlain = (a: string) => LABELS[a] || a;

const usd = (s: string) => '$' + Number(String(s).replace(/,/g, '')).toLocaleString('en-US', { maximumFractionDigits: 2 });

/** Who made a change, in plain words. TikTok only gives a masked login (z***9@gmail.com), so we say where it happened instead. */
export function decisionBy(name: string | null | undefined): { text: string; title?: string } {
  if (!name) return { text: 'Team' };
  if (/^TikTok( ·|$)/.test(name) || name === 'TikTok Ads Manager') return { text: 'in TikTok Ads Manager', title: name.replace(/^TikTok · /, 'TikTok login: ') };
  return { text: name };
}

/** TikTok's change-history wording turned into plain English. */
export function decisionReason(reason: string | null | undefined): string {
  if (!reason) return '';
  let r = reason.replace(/^Changed in TikTok Ads Manager:\s*/i, '');
  const rules: [RegExp, (m: RegExpMatchArray) => string][] = [
    [/^Change campaign budget:\s*([\d.,]+)\s*[A-Z]{3}\s*to\s*([\d.,]+)\s*[A-Z]{3}/i, (m) => `Daily budget ${usd(m[1])} → ${usd(m[2])}`],
    [/^Change target ROI:\s*([\d.,]+)\s*to\s*([\d.,]+)/i, (m) => `ROI target ${m[1]} → ${m[2]}`],
    [/^Change promotion days:\s*On to Off/i, () => 'Turned off the promotion-day budget boost'],
    [/^Change promotion days:\s*Off to On/i, () => 'Turned on the promotion-day budget boost'],
    [/^Change (campaign )?status:\s*\w+\s*to\s*(\w+)/i, (m) => `Campaign ${m[2].toLowerCase() === 'enable' ? 'turned on' : m[2].toLowerCase() === 'disable' ? 'paused' : 'set to ' + m[2].toLowerCase()}`],
    [/^Change campaign name:\s*(.+?)\s+to\s+(.+)$/i, (m) => `Renamed campaign to "${m[2]}"`],
  ];
  for (const [re, f] of rules) { const m = r.match(re); if (m) { r = f(m); break; } }
  return r;
}
