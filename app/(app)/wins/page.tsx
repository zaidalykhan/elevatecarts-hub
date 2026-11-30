'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Trophy, ArrowRight } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { PageHead } from '@/components/Shell';
import { Card, Empty, Skeleton, Stat } from '@/components/ui';
import { WinCard } from '@/components/Wins';
import type { Win } from '@/lib/wins';

export default function AgencyWins() {
  const { workspaces, isStaff, canEdit, toast } = useSession();
  const [rows, setRows] = useState<(Win & { workspace_id: string })[] | null>(null);
  const [shop, setShop] = useState<string>('all');
  const load = () => sb().from('hub_wins').select('*').order('created_at', { ascending: false }).limit(300).then(({ data }) => setRows((data || []) as any));
  useEffect(() => { if (isStaff) load(); }, [isStaff]);
  if (!isStaff) return <div className="page"><Empty title="Team only" /></div>;

  const name = (id: string) => workspaces.find((w) => w.id === id)?.name || 'Shop';
  const list = (rows || []).filter((w) => shop === 'all' || w.workspace_id === shop);
  const month = new Date().toISOString().slice(0, 7);

  return (
    <div className="page">
      <PageHead title="Wins" highlight="wall" sub="Every result the team saved, across all shops. Use them for LinkedIn, pitches and case studies.">
        <select className="select" style={{ width: 200 }} value={shop} onChange={(e) => setShop(e.target.value)}>
          <option value="all">All shops</option>
          {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </PageHead>
      {rows && rows.length > 0 && <div className="grid g3" style={{ marginBottom: 18 }}>
        <Stat night icon={Trophy} label="Wins saved" value={rows?.length ?? '…'} foot="across all shops" />
        <Stat icon={Trophy} label="This month" value={(rows || []).filter((w) => (w.period || w.created_at || '').startsWith(month)).length} foot="new wins" />
        <Stat icon={Trophy} label="Shops with wins" value={new Set((rows || []).map((w) => w.workspace_id)).size} foot={`of ${workspaces.length}`} />
      </div>}
      {!rows ? <Skeleton h={260} /> : list.length === 0 ? (
        <Card><Empty icon={Trophy} title="No wins saved yet" action={workspaces[0] ? <Link href={`/w/${workspaces[0].id}/wins`} className="btn btn-primary">See suggestions for {workspaces[0].name}<ArrowRight className="icon" /></Link> : null}>Each shop&apos;s Wins page suggests results from the last 30 days.</Empty></Card>
      ) : (
        <div className="wins">
          {list.map((w, i) => (
            <div key={w.id} style={{ breakInside: 'avoid' }}>
              <Link href={`/w/${w.workspace_id}/wins`} className="small dim" style={{ display: 'block', margin: '0 4px 6px', fontWeight: 600 }}>{name(w.workspace_id)}</Link>
              <WinCard w={w} brand={name(w.workspace_id)} featured={i === 0} edit={canEdit(w.workspace_id)} onDelete={async () => { await sb().from('hub_wins').delete().eq('id', w.id!); toast('Removed'); load(); }} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
