'use client';
import { cls, roas } from '@/lib/format';
import type { ShopSummary } from '@/lib/gmax';
import { useEffect, useRef, useState } from 'react';
import { Clapperboard, Package as PackageIcon } from 'lucide-react';
import { playerUrl } from '@/lib/gmax';

export const HEALTH: Record<ShopSummary['health'], { label: string; tone: 'ok' | 'warn' | 'no' | undefined }> = {
  good: { label: 'On target', tone: 'ok' }, watch: { label: 'Watch', tone: 'warn' }, bad: { label: 'Needs attention', tone: 'no' }, idle: { label: 'No spend', tone: undefined },
};
export const SHOP_COLORS = ['#ff0a7f', '#b43bdd', '#00a9e4', '#f59e0b', '#16a34a', '#64748b', '#e11d48', '#0ea5e9'];

/** ROAS on a track, with the target marked: green past the line, amber close, red far under. */
export function RoasBar({ v, target, night }: { v: number; target: number; night?: boolean }) {
  const max = Math.max(target * 1.8, v * 1.05, 1);
  const tone = v >= target ? 'ok' : v >= target * 0.85 ? 'warn' : 'no';
  return (
    <div className={cls('gx-roas', night && 'night')}>
      <div className="gx-roas-track"><i className={tone} style={{ width: `${Math.min(100, (v / max) * 100)}%` }} /><b style={{ left: `${(target / max) * 100}%` }} title={`Target ${target.toFixed(2)}x`} /></div>
      <div className="gx-roas-l"><span className={tone}>{roas(v)}</span><span>target {target.toFixed(2)}x</span></div>
    </div>
  );
}



/** 9:16 video tile: the cover (or product photo), and the real video playing muted while hovered. */
export function VideoFrame({ id, cover, fallback, children, play = true }: { id: string | null; cover?: string | null; fallback?: string | null; children?: React.ReactNode; play?: boolean }) {
  const [hover, setHover] = useState(false);
  const [bad, setBad] = useState(false);
  const t = useRef<any>(null);
  useEffect(() => () => clearTimeout(t.current), []);
  const canPlay = play && !!id && id !== '-1';
  const img = !bad && cover ? cover : null;
  return (
    <div className="gx-frame" onMouseEnter={() => { if (canPlay) t.current = setTimeout(() => setHover(true), 280); }} onMouseLeave={() => { clearTimeout(t.current); setHover(false); }}>
      {img ? <img src={img} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} />
        : fallback ? <><img className="gx-frame-blur" src={fallback} alt="" loading="lazy" referrerPolicy="no-referrer" /><img className="gx-frame-prod" src={fallback} alt="" loading="lazy" referrerPolicy="no-referrer" /></>
        : <span className="gx-frame-none">{id ? <Clapperboard className="icon" /> : <PackageIcon className="icon" />}</span>}
      {hover && canPlay && <iframe src={playerUrl(id!)} title="Video preview" allow="autoplay; encrypted-media" loading="lazy" />}
      {children}
    </div>
  );
}
