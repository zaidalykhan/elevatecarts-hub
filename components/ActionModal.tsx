'use client';
import { useState } from 'react';
import { Modal } from './ui';
import type { Creative } from '@/lib/tiktok';
import { money, roas } from '@/lib/format';
import { useSession } from '@/lib/session';
import { invalidateGmv } from '@/lib/useGmv';

export type ActionKind = 'remove_creative' | 'add_creative' | 'creative_boost' | 'max_delivery' | 'update_budget' | 'update_roi' | 'pause_campaign' | 'enable_campaign' | 'note';

const LABEL: Record<ActionKind, string> = {
  remove_creative: 'Exclude video from GMV Max',
  add_creative: 'Add video back to GMV Max',
  creative_boost: 'Boost this video',
  max_delivery: 'Max delivery for this product',
  update_budget: 'Change campaign budget',
  update_roi: 'Change ROI target',
  pause_campaign: 'Pause campaign',
  enable_campaign: 'Turn campaign back on',
  note: 'Log a manual change',
};

export function ActionModal({ ws, kind, creative, campaign, days, onClose, onDone }: {
  ws: string; kind: ActionKind; creative?: Creative | null;
  campaign?: { id: string; name: string; target_roi?: number } | null; days: number;
  onClose: () => void; onDone?: () => void;
}) {
  const { toast } = useSession();
  const [reason, setReason] = useState('');
  const [budget, setBudget] = useState(kind === 'creative_boost' ? '50' : '');
  const [hours, setHours] = useState('24');
  const [roasBid, setRoasBid] = useState(campaign?.target_roi ? String(campaign.target_roi) : '');
  const [clientVisible, setClientVisible] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const name = creative ? (creative.creator ? '@' + creative.creator : 'Video ' + creative.item_id) : campaign?.name || 'Account';

  async function go() {
    if (kind === 'note' && !reason.trim()) { setErr('Describe what you changed.'); return; }
    setBusy(true); setErr(null);
    const before = creative ? { spend: creative.spend, revenue: creative.revenue, orders: creative.orders, roas: creative.roas, cpo: creative.cpo, days } : null;
    const r = await fetch('/api/gmv/action', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ws, action: kind, campaign_id: creative?.campaign_id || campaign?.id, item_id: creative?.item_id, item_group_id: creative?.item_group_id,
        budget: budget ? Number(budget) : undefined, hours: hours ? Number(hours) : undefined, roas_bid: roasBid ? Number(roasBid) : undefined,
        reason: reason.trim() || null, entity_name: creative ? `${name} · ${creative.product}`.slice(0, 200) : campaign?.name, before, client_visible: clientVisible,
      }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(j.error || 'TikTok rejected the change.'); return; }
    invalidateGmv(ws);
    toast(kind === 'note' ? 'Logged' : 'Done. Logged in the decision log.');
    onDone?.();
    onClose();
  }

  const danger = kind === 'remove_creative' || kind === 'pause_campaign';
  return (
    <Modal title={LABEL[kind]} sub={name} onClose={onClose}
      footer={<>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className={danger ? 'btn btn-dark' : 'btn btn-primary'} onClick={go} disabled={busy}>{busy ? 'Working…' : kind === 'note' ? 'Log it' : 'Confirm'}</button>
      </>}>
      {creative && (
        <div className="row" style={{ gap: 12, padding: 12, background: 'var(--bg-alt)', borderRadius: 12 }}>
          {creative.product_image && <img src={creative.product_image} alt="" className="thumb" />}
          <div className="grow small">
            <div className="cell-main trunc">{creative.product || creative.campaign}</div>
            <div className="dim">{days}d: {money(creative.spend)} spend · {money(creative.revenue)} revenue · {creative.orders} orders · {roas(creative.roas)}</div>
          </div>
        </div>
      )}
      {(kind === 'creative_boost' || kind === 'max_delivery') && (
        <div className="grid g2">
          <div className="field"><label>Boost budget ($)</label><input className="input" type="number" min="1" value={budget} onChange={(e) => setBudget(e.target.value)} /></div>
          <div className="field"><label>Run for (hours)</label><input className="input" type="number" min="0" value={hours} onChange={(e) => setHours(e.target.value)} /><span className="hint">0 = until budget is spent</span></div>
        </div>
      )}
      {kind === 'update_budget' && <div className="field"><label>New daily budget ($)</label><input className="input" type="number" min="1" value={budget} onChange={(e) => setBudget(e.target.value)} /></div>}
      {kind === 'update_roi' && <div className="field"><label>New ROI target</label><input className="input" type="number" step="0.1" min="0.1" value={roasBid} onChange={(e) => setRoasBid(e.target.value)} /></div>}
      <div className="field">
        <label>{kind === 'note' ? 'What did you change?' : 'Why (optional, shows in the decision log)'}</label>
        <textarea className="textarea" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={kind === 'note' ? 'e.g. Raised budget to $400/day in TikTok Ads Manager for the BFCM push' : 'e.g. $64 spent, no orders in 7 days'} />
      </div>
      <label className="check small"><input type="checkbox" checked={clientVisible} onChange={(e) => setClientVisible(e.target.checked)} />Show this to the client</label>
      {kind !== 'note' && <p className="hint">This changes the live campaign in TikTok. The app re-checks the result after 3 and 7 days.</p>}
      {err && <div className="alert err">{err}</div>}
    </Modal>
  );
}
