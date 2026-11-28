export function money(n: number | null | undefined, opts: { cents?: boolean } = {}): string {
  const v = Number(n || 0);
  const abs = Math.abs(v);
  if (!opts.cents && abs >= 100000) return (v < 0 ? '-$' : '$') + (abs / 1000).toFixed(abs >= 1e6 ? 0 : 1).replace(/\.0$/, '') + 'k';
  return v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: opts.cents || abs < 100 ? 2 : 0, minimumFractionDigits: opts.cents || (abs < 100 && abs % 1 !== 0) ? 2 : 0 });
}

export function num(n: number | null | undefined): string {
  return Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
}

export function compact(n: number | null | undefined): string {
  const v = Number(n || 0);
  if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (Math.abs(v) >= 1e3) return (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
  return num(v);
}

export function roas(n: number | null | undefined): string {
  const v = Number(n || 0);
  return v ? v.toFixed(2) + 'x' : '—';
}

export function pct(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || !isFinite(n)) return '—';
  return (n > 0 ? '+' : '') + n.toFixed(digits) + '%';
}

export function change(cur: number, prev: number): number | null {
  if (!prev) return null;
  return ((cur - prev) / Math.abs(prev)) * 100;
}

export function initials(name?: string | null): string {
  const s = (name || '?').trim();
  const parts = s.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] || '?') + (parts[1]?.[0] || '')).toUpperCase();
}

export function cls(...xs: (string | false | null | undefined)[]): string {
  return xs.filter(Boolean).join(' ');
}

/** 'Etc/GMT+5' means UTC-5 (the sign is inverted in IANA names). Show something people recognise. */
export function tzLabel(tz: string): string {
  const m = tz.match(/^Etc\/GMT([+-])(\d+)$/);
  if (m) return `UTC${m[1] === '+' ? '−' : '+'}${m[2]}`;
  return tz.replace(/_/g, ' ').replace('America/', '').replace('New York', 'New York (ET)');
}

export function ago(iso?: string | null): string {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return `${Math.floor(s / 3600)} h ago`;
}
