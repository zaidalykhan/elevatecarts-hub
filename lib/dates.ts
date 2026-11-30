// Pure calendar-date helpers. Dates are 'YYYY-MM-DD' strings; arithmetic is done in UTC so a
// date never shifts because of the server's or the browser's own time zone.

export function addDays(d: string, n: number): string {
  const t = new Date(d + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

/** Today's date in a given IANA time zone (TikTok reports in the ad account's zone). */
export function todayIn(tz: string, at: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

export function monthStart(d: string): string { return d.slice(0, 8) + '01'; }

export function daysInMonth(d: string): number {
  const [y, m] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export type RangeKey = 'today' | 'yesterday' | '7d' | '14d' | '30d' | 'mtd' | 'last_month';

export const RANGE_LABELS: Record<RangeKey, string> = {
  today: 'Today', yesterday: 'Yesterday', '7d': 'Last 7 days', '14d': 'Last 14 days',
  '30d': 'Last 30 days', mtd: 'Month to date', last_month: 'Last month',
};

export function resolveRange(key: RangeKey, today: string): { start: string; end: string } {
  switch (key) {
    case 'today': return { start: today, end: today };
    case 'yesterday': { const y = addDays(today, -1); return { start: y, end: y }; }
    case '7d': return { start: addDays(today, -6), end: today };
    case '14d': return { start: addDays(today, -13), end: today };
    case '30d': return { start: addDays(today, -29), end: today };
    case 'mtd': return { start: monthStart(today), end: today };
    case 'last_month': {
      const end = addDays(monthStart(today), -1);
      return { start: monthStart(end), end };
    }
  }
}

export function fmtDate(d: string | null | undefined, withYear = false): string {
  if (!d) return '';
  const t = new Date(d.length === 10 ? d + 'T00:00:00Z' : d);
  return t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}), timeZone: d.length === 10 ? 'UTC' : undefined });
}

/** The team's working day. The Karachi night shift (9 PM–6 AM PKT) falls inside one US Eastern day,
 *  so checklists, due dates and "today" use Eastern time rather than the browser clock. */
export function opsToday(): string { return todayIn('America/New_York'); }

/** Ranges offered inside a trend chart (single days don't make a trend). */
export const TREND_RANGES: { key: string; label: string }[] = [{ key: '7d', label: '7D' }, { key: '14d', label: '14D' }, { key: '30d', label: '30D' }, { key: 'mtd', label: 'MTD' }];
