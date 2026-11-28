'use client';
import { useEffect, useState } from 'react';
import { X, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { cls, initials } from '@/lib/format';

export function Card({ title, sub, action, children, className, pad }: { title?: React.ReactNode; sub?: React.ReactNode; action?: React.ReactNode; children?: React.ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cls('card', className)}>
      {(title || action) && (
        <div className="card-head">
          <div>{title && <h3>{title}</h3>}{sub && <p>{sub}</p>}</div>
          {action}
        </div>
      )}
      {pad ? <div className="card-pad">{children}</div> : children}
    </section>
  );
}

export function Stat({ label, value, delta, deltaGoodWhenUp = true, foot, icon, tone }: { label: string; value: React.ReactNode; delta?: number | null; deltaGoodWhenUp?: boolean; foot?: React.ReactNode; icon?: React.ReactNode; tone?: 'ok' | 'no' }) {
  const good = delta === null || delta === undefined ? null : deltaGoodWhenUp ? delta >= 0 : delta <= 0;
  return (
    <div className="card stat">
      <div className="stat-label"><span>{label}</span>{icon}</div>
      <div className={cls('stat-value', tone === 'ok' && 'up', tone === 'no' && 'down')}>{value}</div>
      <div className="stat-foot">
        {delta !== null && delta !== undefined && isFinite(delta) && (
          <span className={good ? 'up' : 'down'} style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontWeight: 600 }}>
            {delta >= 0 ? <ArrowUpRight className="icon" /> : <ArrowDownRight className="icon" />}{Math.abs(delta).toFixed(0)}%
          </span>
        )}
        {foot}
      </div>
    </div>
  );
}

export function Badge({ tone, children }: { tone?: 'ok' | 'no' | 'warn' | 'info' | 'accent'; children: React.ReactNode }) {
  return <span className={cls('badge', tone)}>{children}</span>;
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

export function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="empty">
      <h4>{title}</h4>
      {children && <p>{children}</p>}
      {action && <div className="mt16">{action}</div>}
    </div>
  );
}

export function Avatar({ name, src, size = 32 }: { name?: string | null; src?: string | null; size?: number }) {
  const [bad, setBad] = useState(false);
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {src && !bad ? <img src={src} alt="" onError={() => setBad(true)} referrerPolicy="no-referrer" /> : initials(name)}
    </span>
  );
}

export function Spark({ values, w = 120, h = 32, color = 'var(--accent)' }: { values: number[]; w?: number; h?: number; color?: string }) {
  if (!values || values.length < 2) return <svg width={w} height={h} />;
  const max = Math.max(...values), min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 3 - ((v - min) / span) * (h - 6)]);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <path d={d + ` L${w},${h} L0,${h} Z`} fill={color} opacity="0.08" />
      <path d={d} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Simple bar + line chart for daily revenue vs spend. */
export function DailyChart({ days, height = 200 }: { days: { date: string; spend: number; revenue: number }[]; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!days.length) return <div className="empty small">No daily data for this period.</div>;
  const W = 760, H = height, P = 28;
  const max = Math.max(...days.map((d) => Math.max(d.revenue, d.spend)), 1);
  const bw = (W - P * 2) / days.length;
  const y = (v: number) => H - P - (v / max) * (H - P * 2);
  const line = days.map((d, i) => (i ? 'L' : 'M') + (P + bw * i + bw / 2).toFixed(1) + ',' + y(d.spend).toFixed(1)).join(' ');
  const h = hover !== null ? days[hover] : null;
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="Daily revenue and spend" onMouseLeave={() => setHover(null)}>
        {[0.25, 0.5, 0.75, 1].map((g) => <line key={g} x1={P} x2={W - P} y1={y(max * g)} y2={y(max * g)} stroke="rgba(16,16,24,.06)" />)}
        {days.map((d, i) => (
          <g key={d.date} onMouseEnter={() => setHover(i)}>
            <rect x={P + bw * i} y={P / 2} width={bw} height={H - P} fill="transparent" />
            <rect x={P + bw * i + bw * 0.18} y={y(d.revenue)} width={bw * 0.64} height={Math.max(0, H - P - y(d.revenue))} rx={Math.min(6, bw * 0.2)} fill={hover === i ? '#e8175d' : 'url(#g)'} opacity={hover === null || hover === i ? 1 : 0.55} />
          </g>
        ))}
        <path d={line} fill="none" stroke="#111114" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {days.map((d, i) => (i % Math.ceil(days.length / 8) === 0 || i === days.length - 1) && (
          <text key={d.date} x={P + bw * i + bw / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="#71717a">{d.date.slice(5).replace('-', '/')}</text>
        ))}
        <defs><linearGradient id="g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ff0a7f" /><stop offset="1" stopColor="#b43bdd" stopOpacity="0.75" /></linearGradient></defs>
      </svg>
      <div className="row small dim" style={{ gap: 16, paddingLeft: P }}>
        <span className="row" style={{ gap: 6 }}><i style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--grad-cta)' }} />Revenue</span>
        <span className="row" style={{ gap: 6 }}><i style={{ width: 12, height: 2, background: '#111114' }} />Spend</span>
        {h && <span style={{ marginLeft: 'auto', color: 'var(--text)' }}><b>{h.date}</b> · Revenue ${h.revenue.toFixed(0)} · Spend ${h.spend.toFixed(0)} · {h.spend ? (h.revenue / h.spend).toFixed(2) + 'x' : '—'}</span>}
      </div>
    </div>
  );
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
