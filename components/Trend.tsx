'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { money, roas as fmtRoas, num, compact, cls } from '@/lib/format';
import { fmtDate } from '@/lib/dates';

export type TrendFormat = 'money' | 'money2' | 'roas' | 'num';
export type TrendPoint = { date: string; value: number };
/** Everything a stat card needs to open its trend: the daily series, how to show it, and optional extras. */
export type TrendSpec = {
  title: string;
  points: TrendPoint[];
  format: TrendFormat;
  /** Sum for money/counts; ratio metrics (ROAS, CPO) pass the period's real figure instead of an average of days. */
  total?: { label: string; value: number };
  goodWhenUp?: boolean;
  target?: { label: string; value: number };
  overlay?: { label: string; points: TrendPoint[]; format?: TrendFormat };
  sub?: string;
  ranges?: { key: string; label: string }[];
  range?: string;
  onRange?: (k: string) => void;
  loading?: boolean;
};

export const fmtTrend = (v: number, f: TrendFormat) =>
  f === 'money' ? money(v) : f === 'money2' ? money(v, { cents: true }) : f === 'roas' ? fmtRoas(v) : num(Math.round(v));
const axisFmt = (v: number, f: TrendFormat) =>
  f === 'roas' ? v.toFixed(1) + 'x' : f === 'num' ? compact(v) : '$' + (Math.abs(v) >= 1000 ? compact(v) : v.toFixed(f === 'money2' ? 2 : 0));

/** Daily points from parallel arrays, e.g. report.daily. */
export function series<T extends { date: string }>(rows: T[], pick: (r: T) => number | null): TrendPoint[] {
  return rows.map((r) => ({ date: r.date, value: pick(r) })).filter((p): p is TrendPoint => p.value !== null && isFinite(p.value as number));
}

function Chart({ spec }: { spec: TrendSpec }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(760);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width)));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const H = w < 500 ? 240 : 320, padL = 56, padR = 24, padT = 16, padB = 34;
  const pts = spec.points;
  const ov = spec.overlay?.points || [];
  const vals = [...pts.map((p) => p.value), ...(spec.overlay ? ov.map((p) => p.value) : []), ...(spec.target ? [spec.target.value] : [])];
  const max0 = Math.max(...vals, 0), min0 = Math.min(...vals, 0);
  const pad = (max0 - min0) * 0.08 || 1;
  const max = max0 + pad, min = min0 < 0 ? min0 - pad : 0;
  const x = (i: number) => padL + (pts.length <= 1 ? 0 : (i / (pts.length - 1)) * (w - padL - padR));
  const y = (v: number) => padT + (1 - (v - min) / (max - min || 1)) * (H - padT - padB);
  const path = (ps: TrendPoint[]) => ps.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const ticks = Array.from({ length: 5 }, (_, i) => min + ((max - min) * i) / 4);
  const every = Math.max(1, Math.ceil(pts.length / (w < 500 ? 5 : 10)));
  const h = hover !== null ? pts[hover] : null;

  function move(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const i = Math.round(((px - padL) / (w - padL - padR)) * (pts.length - 1));
    setHover(Math.min(pts.length - 1, Math.max(0, i)));
  }

  if (pts.length < 2) return <div className="trend-empty">Not enough days in this range to draw a trend. Pick a longer range.</div>;
  return (
    <div ref={wrap} className="trend-chart">
      <svg width={w} height={H} onPointerMove={move} onPointerLeave={() => setHover(null)} role="img" aria-label={`${spec.title} by day`}>
        <defs>
          <linearGradient id="trend-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ff0a7f" stopOpacity="0.22" /><stop offset="1" stopColor="#ff0a7f" stopOpacity="0" /></linearGradient>
        </defs>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeDasharray={t === 0 ? undefined : '3 4'} />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end" className="trend-axis">{axisFmt(t, spec.format)}</text>
          </g>
        ))}
        {pts.map((p, i) => (i % every === 0 || i === pts.length - 1) && (
          <text key={p.date} x={x(i)} y={H - 10} textAnchor={i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'} className="trend-axis">{fmtDate(p.date)}</text>
        ))}
        {spec.target && (
          <g>
            <line x1={padL} x2={w - padR} y1={y(spec.target.value)} y2={y(spec.target.value)} stroke="#16a34a" strokeWidth="1.5" strokeDasharray="6 5" />
            <text x={w - padR} y={y(spec.target.value) - 6} textAnchor="end" className="trend-axis" style={{ fill: '#16a34a', fontWeight: 600 }}>{spec.target.label} {fmtTrend(spec.target.value, spec.format)}</text>
          </g>
        )}
        <path d={`${path(pts)} L${x(pts.length - 1)},${y(Math.max(min, 0))} L${x(0)},${y(Math.max(min, 0))} Z`} fill="url(#trend-fill)" />
        {spec.overlay && ov.length > 1 && <path d={path(ov)} fill="none" style={{ stroke: 'var(--text)' }} strokeOpacity="0.55" strokeWidth="1.8" strokeDasharray="5 4" />}
        <path d={path(pts)} fill="none" stroke="#ff0a7f" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
        {pts.length <= 45 && pts.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.value)} r={hover === i ? 5 : 2.6} style={{ fill: 'var(--card)' }} stroke="#ff0a7f" strokeWidth="2" />)}
        {h && hover !== null && <line x1={x(hover)} x2={x(hover)} y1={padT} y2={H - padB} stroke="var(--text-dim)" strokeOpacity="0.5" />}
      </svg>
      {h && hover !== null && (
        <div className="trend-tip" style={{ left: Math.min(Math.max(x(hover), 90), w - 90), top: Math.max(y(h.value) - 70, 0) }}>
          <div className="small dim">{fmtDate(h.date, true)}</div>
          <div className="trend-tip-v">{fmtTrend(h.value, spec.format)}</div>
          {spec.overlay && ov[hover] && <div className="small dim">{spec.overlay.label}: {fmtTrend(ov[hover].value, spec.overlay.format || spec.format)}</div>}
        </div>
      )}
    </div>
  );
}

export function TrendModal({ spec, onClose }: { spec: TrendSpec; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    document.body.classList.add('trend-open');
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('trend-open'); };
  }, [onClose]);
  const stats = useMemo(() => {
    const p = spec.points;
    if (!p.length) return null;
    const best = p.reduce((a, b) => (b.value > a.value ? b : a)), low = p.reduce((a, b) => (b.value < a.value ? b : a));
    const avg = p.reduce((a, b) => a + b.value, 0) / p.length;
    const half = Math.floor(p.length / 2);
    const a1 = half ? p.slice(0, half).reduce((a, b) => a + b.value, 0) / half : 0;
    const a2 = p.length - half ? p.slice(half).reduce((a, b) => a + b.value, 0) / (p.length - half) : 0;
    const dir = a1 ? ((a2 - a1) / Math.abs(a1)) * 100 : null;
    return { best, low, avg, dir };
  }, [spec.points]);
  const good = (d: number) => ((spec.goodWhenUp ?? true) ? d >= 0 : d <= 0);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="overlay trend-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal trend-modal" role="dialog" aria-modal="true" aria-label={`${spec.title} trend`}>
        <div className="modal-head">
          <div style={{ minWidth: 0 }}>
            <h3>{spec.title}</h3>
            {spec.sub && <p className="muted small" style={{ marginTop: 4 }}>{spec.sub}</p>}
          </div>
          <div className="row" style={{ gap: 8 }}>
            {spec.ranges && spec.onRange && (
              <div className="seg">{spec.ranges.map((r) => <button key={r.key} className={cls(spec.range === r.key && 'on')} onClick={() => spec.onRange!(r.key)}>{r.label}</button>)}</div>
            )}
            <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Close"><X className="icon" /></button>
          </div>
        </div>
        <div className="modal-body">
          {stats && (
            <div className="trend-stats">
              {spec.total && <div><div className="l">{spec.total.label}</div><div className="v">{fmtTrend(spec.total.value, spec.format)}</div></div>}
              <div><div className="l">Daily average</div><div className="v">{fmtTrend(stats.avg, spec.format)}</div></div>
              <div><div className="l">Best day</div><div className="v">{fmtTrend(stats.best.value, spec.format)}</div><div className="s">{fmtDate(stats.best.date)}</div></div>
              <div><div className="l">Lowest day</div><div className="v">{fmtTrend(stats.low.value, spec.format)}</div><div className="s">{fmtDate(stats.low.date)}</div></div>
              <div><div className="l">Direction</div>
                <div className={cls('v', stats.dir !== null && Math.abs(stats.dir) >= 3 && (good(stats.dir) ? 'up' : 'down'))}>
                  {stats.dir === null || Math.abs(stats.dir) < 3 ? <><Minus className="icon" />Flat</> : stats.dir > 0 ? <><TrendingUp className="icon" />{Math.round(stats.dir)}%</> : <><TrendingDown className="icon" />{Math.round(Math.abs(stats.dir))}%</>}
                </div><div className="s">second half vs first half</div></div>
            </div>
          )}
          <div style={{ position: 'relative', opacity: spec.loading ? 0.45 : 1, transition: 'opacity .2s' }}><Chart spec={spec} /></div>
          <div className="row wrap small dim" style={{ gap: 16 }}>
            <span className="row" style={{ gap: 6 }}><i className="trend-key" style={{ background: '#ff0a7f' }} />{spec.title}</span>
            {spec.overlay && <span className="row" style={{ gap: 6 }}><i className="trend-key dashed" />{spec.overlay.label}</span>}
            {spec.target && <span className="row" style={{ gap: 6 }}><i className="trend-key dashed green" />{spec.target.label}</span>}
            <span>Hover the chart for each day. Esc or click outside to close.</span>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
