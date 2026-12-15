'use client';
import { useEffect, useId, useState } from 'react';
import { X, ArrowUpRight, ArrowDownRight, Inbox, Maximize2 } from 'lucide-react';
import { TrendModal, type TrendSpec } from './Trend';
import { cls, initials } from '@/lib/format';

type IconT = React.ComponentType<{ className?: string; style?: React.CSSProperties }>;

export function Card({ title, sub, action, children, className, pad, icon: I, tone, night, style }: {
  title?: React.ReactNode; sub?: React.ReactNode; action?: React.ReactNode; children?: React.ReactNode; className?: string; pad?: boolean;
  icon?: IconT; tone?: 'ok' | 'warn' | 'info' | 'dim'; night?: boolean; style?: React.CSSProperties;
}) {
  return (
    <section className={cls('card', night && 'night-card', className)} style={style}>
      {(title || action) && (
        <div className="card-head">
          <div className="row" style={{ gap: 12, minWidth: 0 }}>
            {I && <span className={cls('chip-icon', tone)}><I className="icon" /></span>}
            <div style={{ minWidth: 0 }}>{title && <h3>{title}</h3>}{sub && <p>{sub}</p>}</div>
          </div>
          {action}
        </div>
      )}
      {pad ? <div className="card-pad">{children}</div> : children}
    </section>
  );
}

export function Delta({ v, goodWhenUp = true }: { v: number | null | undefined; goodWhenUp?: boolean }) {
  if (v === null || v === undefined || !isFinite(v)) return null;
  const good = goodWhenUp ? v >= 0 : v <= 0;
  return <span className={cls('delta', good ? 'up' : 'down')}>{v >= 0 ? <ArrowUpRight className="icon" /> : <ArrowDownRight className="icon" />}{Math.abs(v).toFixed(0)}%</span>;
}

export function Stat({ label, value, delta, deltaGoodWhenUp = true, foot, icon: I, tone, night, spark, sparkColor, trend }: {
  label: React.ReactNode; value: React.ReactNode; delta?: number | null; deltaGoodWhenUp?: boolean; foot?: React.ReactNode;
  icon?: IconT; tone?: 'ok' | 'no'; night?: boolean; spark?: number[]; sparkColor?: string;
  /** Daily series: makes the card clickable and opens a full trend chart over a blurred page. */
  trend?: TrendSpec | null;
}) {
  const [open, setOpen] = useState(false);
  const clickable = !!trend;
  const inner = (
    <>
      <div className="stat-label"><span>{label}</span>{I && <span className="chip-icon sm"><I className="icon" /></span>}</div>
      <div className={cls('stat-value', tone === 'ok' && 'up', tone === 'no' && 'down')}>{value}</div>
      <div className="stat-foot"><Delta v={delta} goodWhenUp={deltaGoodWhenUp} />{foot}</div>
      {spark && spark.length > 1 && <Area values={spark} className="stat-spark" color={sparkColor || (night ? '#ff4f9a' : '#ff0a7f')} />}
      {clickable && <span className="stat-open"><Maximize2 className="icon" />Trend</span>}
    </>
  );
  if (!clickable) return <div className={cls('card stat', night && 'night-card')}>{inner}</div>;
  return (
    <>
      <button type="button" className={cls('card stat stat-click', night && 'night-card')} onClick={() => setOpen(true)} aria-label={`Open the ${trend!.title} trend`}>{inner}</button>
      {open && <TrendModal spec={trend!} onClose={() => setOpen(false)} />}
    </>
  );
}

export function Badge({ tone, children, plain }: { tone?: 'ok' | 'no' | 'warn' | 'info' | 'accent' | 'grad'; children: React.ReactNode; plain?: boolean }) {
  return <span className={cls('badge', tone, plain && 'plain')}>{children}</span>;
}

export function Modal({ title, sub, onClose, children, footer, wide }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={wide ? { maxWidth: 760 } : undefined} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <div><h3>{title}</h3>{sub && <p className="muted small" style={{ marginTop: 4 }}>{sub}</p>}</div>
          <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Close"><X className="icon" /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Drawer({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="overlay drawer-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="drawer" role="dialog" aria-modal="true">{children}</div>
    </div>
  );
}

export function DrawerHero({ title, sub, avatar, actions, children }: { title: React.ReactNode; sub?: React.ReactNode; avatar?: React.ReactNode; actions?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="drawer-hero">
      <div className="row between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div className="row" style={{ gap: 14, minWidth: 0 }}>{avatar}<div style={{ minWidth: 0 }}><h3 className="trunc">{title}</h3>{sub && <p className="small dim" style={{ marginTop: 4 }}>{sub}</p>}</div></div>
        <div className="row">{actions}</div>
      </div>
      {children}
    </div>
  );
}

export function Empty({ title, children, action, icon: I = Inbox }: { title: string; children?: React.ReactNode; action?: React.ReactNode; icon?: IconT }) {
  return (
    <div className="empty">
      <div className="empty-art"><I className="icon" /></div>
      <h4>{title}</h4>
      {children && <p>{children}</p>}
      {action && <div className="mt16">{action}</div>}
    </div>
  );
}

// Each name gets a stable gradient drawn from the brand palette.
const AV = [
  ['#ff0a7f', '#b43bdd'], ['#00a9e4', '#b43bdd'], ['#fb102f', '#ff0a7f'], ['#00e1f8', '#00a9e4'],
  ['#b43bdd', '#4f46e5'], ['#f97316', '#ff0a7f'], ['#111114', '#3f3f46'], ['#16a34a', '#00a9e4'],
];
function hash(s: string) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }

export function Avatar({ name, src, size = 34, ring }: { name?: string | null; src?: string | null; size?: number; ring?: boolean }) {
  const [bad, setBad] = useState(false);
  const [a, b] = AV[hash(name || '?') % AV.length];
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: Math.max(10, size * 0.36), background: `linear-gradient(135deg, ${a}, ${b})`, boxShadow: ring ? '0 0 0 2px #fff, 0 0 0 3.5px rgba(255,10,127,.5)' : undefined }}>
      {src && !bad ? <img src={src} alt="" onError={() => setBad(true)} referrerPolicy="no-referrer" /> : initials(name)}
    </span>
  );
}

/** Smooth area sparkline with a brand gradient fill. */
export function Area({ values, color = '#ff0a7f', className, height = 40 }: { values: number[]; color?: string; className?: string; height?: number }) {
  const id = useId().replace(/:/g, '');
  if (!values || values.length < 2) return null;
  const W = 300, H = height;
  const max = Math.max(...values), min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * W, H - 4 - ((v - min) / span) * (H - 10)]);
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    const cx = (x0 + x1) / 2;
    d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`;
  }
  return (
    <svg className={className} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" width="100%" height={H} aria-hidden="true">
      <defs><linearGradient id={'a' + id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity="0.28" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <path d={d + ` L${W},${H} L0,${H} Z`} fill={`url(#a${id})`} />
      <path d={d} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
    </svg>
  );
}

export function Spark({ values, w = 120, h = 36, color = '#ff0a7f' }: { values: number[]; w?: number; h?: number; color?: string }) {
  return <div style={{ width: w }}><Area values={values} height={h} color={color} /></div>;
}

/** Daily revenue (gradient bars) with spend (line) and a hover readout. */
export function DailyChart({ days, height = 230 }: { days: { date: string; spend: number; revenue: number }[]; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const id = useId().replace(/:/g, '');
  if (!days.length) return <Empty title="No daily data for this period" />;
  const W = 800, H = height, PL = 46, PR = 12, PT = 12, PB = 28;
  const max = Math.max(...days.map((d) => Math.max(d.revenue, d.spend)), 1) * 1.08;
  const bw = (W - PL - PR) / days.length;
  const y = (v: number) => PT + (H - PT - PB) * (1 - v / max);
  const sx = (i: number) => PL + bw * i + bw / 2;
  let line = `M${sx(0)},${y(days[0].spend)}`;
  for (let i = 1; i < days.length; i++) { const cx = (sx(i - 1) + sx(i)) / 2; line += ` C${cx},${y(days[i - 1].spend)} ${cx},${y(days[i].spend)} ${sx(i)},${y(days[i].spend)}`; }
  const ticks = [0.25, 0.5, 0.75, 1].map((g) => (max / 1.08) * g);
  const fmt = (v: number) => (v >= 1000 ? '$' + (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k' : '$' + v.toFixed(0));
  const h = hover !== null ? days[hover] : null;
  return (
    <div>
      <div className="row between" style={{ marginBottom: 10, minHeight: 34 }}>
        <div className="row small" style={{ gap: 16 }}>
          <span className="row" style={{ gap: 6 }}><i style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--grad-cta)' }} />Revenue</span>
          <span className="row" style={{ gap: 6 }}><i style={{ width: 14, height: 2.5, borderRadius: 2, background: 'var(--text)' }} />Ad spend</span>
        </div>
        {h ? (
          <div className="row small" style={{ gap: 14 }}>
            <b>{new Date(h.date + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })}</b>
            <span>Revenue <b>${h.revenue.toLocaleString('en-US', { maximumFractionDigits: 0 })}</b></span>
            <span>Spend <b>${h.spend.toLocaleString('en-US', { maximumFractionDigits: 0 })}</b></span>
            <span className="metric-pill none">{h.spend ? (h.revenue / h.spend).toFixed(2) + 'x' : '—'}</span>
          </div>
        ) : <span className="small dim">Hover a day for details</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="Daily revenue and spend" onMouseLeave={() => setHover(null)} style={{ overflow: 'visible' }}>
        <defs>
          <linearGradient id={'g' + id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ff0a7f" /><stop offset="1" stopColor="#b43bdd" stopOpacity="0.8" /></linearGradient>
          <linearGradient id={'gs' + id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ff0a7f" stopOpacity="0.28" /><stop offset="1" stopColor="#b43bdd" stopOpacity="0.12" /></linearGradient>
        </defs>
        {ticks.map((t) => <g key={t}><line x1={PL} x2={W - PR} y1={y(t)} y2={y(t)} style={{ stroke: 'var(--border)' }} strokeDasharray="3 4" /><text x={PL - 8} y={y(t) + 4} textAnchor="end" fontSize="11" style={{ fill: 'var(--text-dim)' }}>{fmt(t)}</text></g>)}
        <line x1={PL} x2={W - PR} y1={y(0)} y2={y(0)} style={{ stroke: 'var(--border-strong)' }} />
        {days.map((d, i) => {
          const bwInner = Math.min(38, bw * 0.62);
          const on = hover === null || hover === i;
          return (
            <g key={d.date} onMouseEnter={() => setHover(i)}>
              <rect x={PL + bw * i} y={PT} width={bw} height={H - PT - PB} fill={hover === i ? 'rgba(255,10,127,.05)' : 'transparent'} rx="8" />
              <rect x={sx(i) - bwInner / 2} y={y(d.revenue)} width={bwInner} height={Math.max(2, y(0) - y(d.revenue))} rx={Math.min(8, bwInner / 3)} fill={on ? `url(#g${id})` : `url(#gs${id})`} />
            </g>
          );
        })}
        <path d={line} fill="none" style={{ stroke: 'var(--text)' }} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        {days.map((d, i) => <circle key={d.date} cx={sx(i)} cy={y(d.spend)} r={hover === i ? 5 : 3} style={{ fill: 'var(--card)', stroke: 'var(--text)' }} strokeWidth="2" />)}
        {days.map((d, i) => (days.length <= 16 || i % Math.ceil(days.length / 10) === 0 || i === days.length - 1) && (
          <text key={'t' + d.date} x={sx(i)} y={H - 8} textAnchor="middle" fontSize="11" style={{ fill: hover === i ? 'var(--text)' : 'var(--text-dim)' }} fontWeight={hover === i ? 700 : 500}>
            {new Date(d.date + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}
          </text>
        ))}
      </svg>
    </div>
  );
}

/** Circular progress ring, used for checklists and goal progress. */
export function Ring({ value, size = 40, stroke = 4, label, track = 'var(--border)' }: { value: number; size?: number; stroke?: number; label?: React.ReactNode; track?: string }) {
  const id = useId().replace(/:/g, '');
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flexShrink: 0 }}>
      <defs><linearGradient id={'r' + id} x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#ff0a7f" /><stop offset="1" stopColor="#b43bdd" /></linearGradient></defs>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: track }} strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#r${id})`} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      {label !== undefined && <text x="50%" y="52%" textAnchor="middle" dominantBaseline="middle" fontSize={size * 0.27} fontWeight="800" style={{ fill: 'var(--text)' }} fontFamily="Plus Jakarta Sans, sans-serif">{label}</text>}
    </svg>
  );
}

export function RoasPill({ v, target }: { v: number; target: number }) {
  if (!v) return <span className="metric-pill none">—</span>;
  const tone = v >= target ? 'ok' : v >= target * 0.75 ? 'mid' : 'no';
  return <span className={cls('metric-pill', tone)}>{v.toFixed(2)}x</span>;
}

export function Meter({ v }: { v: number | null }) {
  if (v === null || v === undefined) return <span className="dim">—</span>;
  const c = v >= 70 ? 'var(--accent)' : v >= 40 ? '#f59e0b' : '#22c55e';
  return <span className="row" style={{ gap: 8, justifyContent: 'flex-end' }}><span className="meter"><i style={{ width: v + '%', background: c }} /></span><b style={{ fontSize: 12, width: 20, textAlign: 'right' }}>{v}</b></span>;
}

export function Skeleton({ h = 16, w = '100%' }: { h?: number; w?: number | string }) {
  return <div className="skeleton" style={{ height: h, width: w }} />;
}

export function useLocal<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(init);
  useEffect(() => {
    try { const s = localStorage.getItem(key); if (s) setV(JSON.parse(s)); } catch { /* storage unavailable */ }
  }, [key]);
  const set = (x: T) => { setV(x); try { localStorage.setItem(key, JSON.stringify(x)); } catch { /* ignore */ } };
  return [v, set];
}
