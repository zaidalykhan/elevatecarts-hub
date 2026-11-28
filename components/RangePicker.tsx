'use client';
import type { RangeKey } from '@/lib/dates';

const OPTS: { k: RangeKey; l: string }[] = [
  { k: 'today', l: 'Today' }, { k: 'yesterday', l: 'Yesterday' }, { k: '7d', l: '7D' },
  { k: '14d', l: '14D' }, { k: '30d', l: '30D' }, { k: 'mtd', l: 'MTD' },
];

export function RangePicker({ value, onChange }: { value: RangeKey; onChange: (k: RangeKey) => void }) {
  return (
    <div className="seg" role="tablist" aria-label="Date range">
      {OPTS.map((o) => <button key={o.k} className={value === o.k ? 'on' : ''} onClick={() => onChange(o.k)} role="tab" aria-selected={value === o.k}>{o.l}</button>)}
    </div>
  );
}
