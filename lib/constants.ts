export const STAGES = [
  { v: 'prospect', l: 'Prospect' },
  { v: 'contacted', l: 'Contacted' },
  { v: 'sample_sent', l: 'Sample sent' },
  { v: 'posted', l: 'Posted' },
  { v: 'active', l: 'Active seller' },
  { v: 'retainer', l: 'On retainer' },
  { v: 'paused', l: 'Paused' },
  { v: 'dropped', l: 'Dropped' },
];
export const stageLabel = (v: string) => STAGES.find((s) => s.v === v)?.l || v;

export const RETAINER_STATUS = [
  { v: 'draft', l: 'Draft' }, { v: 'pending_approval', l: 'Waiting for client' }, { v: 'active', l: 'Active' },
  { v: 'completed', l: 'Completed' }, { v: 'cancelled', l: 'Cancelled' },
];
export const SAMPLE_STATUS = [
  { v: 'requested', l: 'Requested' }, { v: 'approved', l: 'Approved' }, { v: 'shipped', l: 'Shipped' },
  { v: 'delivered', l: 'Delivered' }, { v: 'posted', l: 'Posted' }, { v: 'ghosted', l: 'No post' }, { v: 'rejected', l: 'Rejected' },
];
export const label = (list: { v: string; l: string }[], v: string) => list.find((x) => x.v === v)?.l || v;
