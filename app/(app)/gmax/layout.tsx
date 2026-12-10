'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { LayoutDashboard, ListChecks, Clapperboard, Package, Megaphone, History, RefreshCw, Gauge } from 'lucide-react';
import { useSession } from '@/lib/session';
import { GmaxProvider, useGmax, useInView } from '@/lib/gmax';
import { ShopMark } from '@/components/ImageUpload';
import { RangePicker } from '@/components/RangePicker';
import { Card, Empty } from '@/components/ui';
import { cls, ago } from '@/lib/format';

const NAV = [
  { href: '/gmax', label: 'Command center', icon: LayoutDashboard, sub: 'Every shop at a glance' },
  { href: '/gmax/todo', label: 'To do', icon: ListChecks, sub: 'Everything worth doing today, sorted by money at stake' },
  { href: '/gmax/videos', label: 'Videos', icon: Clapperboard, sub: 'Every video in GMV Max. Hover to play' },
  { href: '/gmax/products', label: 'Products', icon: Package, sub: 'Where the money goes, product by product' },
  { href: '/gmax/campaigns', label: 'Campaigns', icon: Megaphone, sub: 'Budgets, pacing and ROI targets' },
  { href: '/gmax/log', label: 'Log & results', icon: History, sub: 'Every change and what it made after 3 and 7 days' },
];

function Head() {
  const path = usePathname() || '/gmax';
  const { shop, setShop, range, setRange, shops, overview, overviewLoading, reloadOverview } = useGmax();
  const view = useInView();
  const cur = NAV.find((n) => n.href === path) || NAV.find((n) => n.href !== '/gmax' && path.startsWith(n.href)) || NAV[0];
  useEffect(() => { document.title = `${cur.label} · GMV Max · ElevateCarts Hub`; }, [cur.label]);
  const todo = (view || []).reduce((a, s) => a + s.brief.filter((b) => b.severity !== 'info').length + s.finder.filter((f) => f.bucket === 'boost' || f.bucket === 'addback').length, 0);
  const at = (overview || []).map((o) => o.fetchedAt).filter(Boolean).sort()[0];
  return (
    <div className="gx-head">
      <div className="gx-top">
        <div style={{ minWidth: 0 }}>
          <div className="kicker"><Gauge className="icon" style={{ width: 13, height: 13, verticalAlign: '-2px' }} /> GMV Max · {shop === 'all' ? `${shops.length} shops` : shops.find((w) => w.id === shop)?.name}</div>
          <h1 className="page-title">{cur.label}</h1>
          <p className="page-sub">{cur.sub}</p>
        </div>
        <div className="row wrap">
          {cur.href !== '/gmax/log' && <RangePicker value={range} onChange={setRange} />}
          {at && <span className="updated">Updated {ago(at)}</span>}
          <button className="btn btn-icon" onClick={reloadOverview} aria-label="Refresh" disabled={overviewLoading}><RefreshCw className={cls('icon', overviewLoading && 'spin')} /></button>
        </div>
      </div>
      <nav className="gx-nav" aria-label="GMV Max">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className={cls(n === cur && 'on')}>
            <n.icon className="icon" />{n.label}{n.href === '/gmax/todo' && todo > 0 && <span className="n">{todo}</span>}
          </Link>
        ))}
      </nav>
      {shops.length > 1 && (
        <div className="gx-shops" role="tablist" aria-label="Shops">
          <button className={cls(shop === 'all' && 'on')} onClick={() => setShop('all')} role="tab" aria-selected={shop === 'all'}>All shops</button>
          {shops.map((w) => {
            const h = overview?.find((o) => o.id === w.id)?.health;
            return (
              <button key={w.id} className={cls(shop === w.id && 'on')} onClick={() => setShop(w.id)} role="tab" aria-selected={shop === w.id}>
                <ShopMark name={w.name} logo={w.logo_url} className="ws-mini" />{w.name}{h && h !== 'idle' && <i className={cls('gx-dot', h)} title={h === 'good' ? 'On target' : h === 'watch' ? 'Watch' : 'Needs attention'} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function GmaxLayout({ children }: { children: React.ReactNode }) {
  const { isStaff, ready } = useSession();
  if (!ready) return null;
  if (!isStaff) return <div className="page"><Card><Empty title="Team only">The GMV Max area is for the ElevateCarts team. Your shop&apos;s GMV Max report is on your shop page.</Empty></Card></div>;
  return (
    <GmaxProvider>
      <div className="page gx">
        <Head />
        {children}
      </div>
    </GmaxProvider>
  );
}
