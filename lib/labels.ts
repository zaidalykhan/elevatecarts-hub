const LABELS: Record<string, string> = {
  remove_creative: 'Excluded video', add_creative: 'Re-added video', creative_boost: 'Boosted video', max_delivery: 'Max delivery',
  update_budget: 'Budget change', update_roi: 'ROI target change', pause_campaign: 'Paused campaign', enable_campaign: 'Turned campaign on', note: 'Note', tiktok_change: 'Change in TikTok',
};
export const actionLabelPlain = (a: string) => LABELS[a] || a;
