import { Rocket, Search, Users, Gauge, TrendingUp } from 'lucide-react';

export const PHASES = [
  { n: 1, name: 'Kickoff & access', short: 'Kickoff', days: 'Days 0–3', icon: Rocket, goal: 'Access, targets and a weekly rhythm agreed with the client.' },
  { n: 2, name: 'Audit & shop foundation', short: 'Foundation', days: 'Days 2–10', icon: Search, goal: 'A healthy shop, hero products picked, affiliate and sample rules set.' },
  { n: 3, name: 'Creator engine', short: 'Creators', days: 'Days 5–25', icon: Users, goal: 'Brief approved, outreach live, first samples shipped, retainers lined up.' },
  { n: 4, name: 'GMV Max launch', short: 'GMV Max', days: 'Days 10–30', icon: Gauge, goal: 'Campaigns live on hero products, fed with creator content, checked daily.' },
  { n: 5, name: 'Scale & report', short: 'Scale', days: 'Day 28 onward', icon: TrendingUp, goal: 'Weekly reports, winners scaled, creative refreshed, next month planned.' },
];

export type PlaybookItem = {
  id: string; workspace_id: string; phase: number; sort: number; title: string; description: string | null;
  owner_role: string | null; owner_name: string | null; due_date: string | null; status: 'todo' | 'doing' | 'done' | 'skipped';
  done_at: string | null; done_by_name: string | null; notes: string | null; link: string | null; client_visible: boolean;
};

export const LINK_LABEL: Record<string, string> = {
  settings: 'Shop settings', overview: 'Overview', samples: 'Samples', approvals: 'Approvals', creators: 'Creators',
  retainers: 'Retainers', gmv: 'GMV Max', tasks: 'Tasks', decisions: 'Decision log', report: 'Weekly report',
};
export const linkHref = (ws: string, link: string) => (link === 'overview' ? `/w/${ws}` : `/w/${ws}/${link}`);

export function summarize(items: Pick<PlaybookItem, 'phase' | 'status' | 'due_date'>[], today: string) {
  const counted = items.filter((i) => i.status !== 'skipped');
  const done = counted.filter((i) => i.status === 'done').length;
  const overdue = counted.filter((i) => i.status !== 'done' && i.due_date && i.due_date < today).length;
  const byPhase = PHASES.map((p) => {
    const ps = counted.filter((i) => i.phase === p.n);
    const d = ps.filter((i) => i.status === 'done').length;
    return { ...p, total: ps.length, done: d, pct: ps.length ? d / ps.length : 0 };
  });
  const current = byPhase.find((p) => p.total && p.done < p.total) || byPhase[byPhase.length - 1];
  return { total: counted.length, done, pct: counted.length ? done / counted.length : 0, overdue, byPhase, current };
}
