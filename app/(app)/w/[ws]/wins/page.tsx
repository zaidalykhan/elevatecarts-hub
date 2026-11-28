'use client';
import { useEffect, useMemo, useState } from 'react';
import { Plus, Sparkles, Trophy, Wand2 } from 'lucide-react';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { useGmv } from '@/lib/useGmv';
import { PageHead } from '@/components/Shell';
import { Card, Empty, Skeleton } from '@/components/ui';
import { FormModal } from '@/components/Form';
import { WinCard } from '@/components/Wins';
import { suggestWins, KIND, type Win } from '@/lib/wins';
import { buildScorecards } from '@/lib/scorecard';
import { opsToday } from '@/lib/dates';

export default function WinsPage({ params }: { params: { ws: string } }) {
  const ws = params.ws;
  const { workspaces, canEdit, toast, profile } = useSession();
  const edit = canEdit(ws);
  const shop = workspaces.find((w) => w.id === ws);
  const [saved, setSaved] = useState<Win[] | null>(null);
  const [src, setSrc] = useState<{ decisions: any[]; creators: any[]; samples: any[]; retainers: any[] } | null>(null);
  const [adding, setAdding] = useState(false);
  const { data: gmv, partial } = useGmv(ws, '30d', { enabled: !!shop?.advertiser_id && edit });

  const load = () => sb().from('hub_wins').select('*').eq('workspace_id', ws).order('created_at', { ascending: false }).then(({ data }) => setSaved((data || []) as Win[]));
  useEffect(() => {
    load();
    if (!edit) return;
    Promise.all([
      sb().from('hub_decisions').select('*').eq('workspace_id', ws).eq('verdict', 'worked').order('created_at', { ascending: false }).limit(20),
      sb().from('hub_creators').select('*').eq('workspace_id', ws),
      sb().from('hub_samples').select('*, hub_creators(handle)').eq('workspace_id', ws),
      sb().from('hub_retainers').select('id, creator_id, status, hub_payments(*), hub_deliverables(*)').eq('workspace_id', ws),
    ]).then(([d, c, s, r]) => setSrc({ decisions: d.data || [], creators: c.data || [], samples: s.data || [], retainers: r.data || [] }));
  }, [ws, edit]); // eslint-disable-line react-hooks/exhaustive-deps

  const suggestions = useMemo(() => {
    if (!src) return [];
    const cards = buildScorecards(src.creators, src.samples, src.retainers, {}, opsToday());
    const have = new Set((saved || []).map((w) => w.source_key));
    return suggestWins(gmv && !partial ? gmv.report : null, src.decisions, cards, src.samples).filter((w) => !have.has(w.source_key));
  }, [src, gmv, partial, saved]);

  async function save(w: Win) {
    const { error } = await sb().from('hub_wins').insert({ ...w, workspace_id: ws, created_by: profile?.user_id });
    if (error) toast(error.message, true); else { toast('Saved to the wins wall'); load(); }
  }
  async function remove(id: string) {
    const { error } = await sb().from('hub_wins').delete().eq('id', id);
    if (error) toast(error.message, true); else load();
  }

  return (
    <div className="page">
      <PageHead kicker="Wins" title={shop?.name || 'Shop'} highlight="wins" sub="The results worth showing: in client calls, on LinkedIn, in case studies. Every number comes from live data.">
        {edit && <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus className="icon" />Add a win</button>}
      </PageHead>

      {!saved ? <Skeleton h={260} /> : saved.length === 0 ? (
        <Card><Empty icon={Trophy} title="No wins on the wall yet">{edit ? 'Save one of the suggestions below, or add your own.' : 'Your team will post wins here as they happen.'}</Empty></Card>
      ) : (
        <div className="wins">
          {saved.map((w, i) => <WinCard key={w.id} w={w} brand={shop?.name || ''} featured={i === 0} edit={edit} onDelete={() => remove(w.id!)} />)}
        </div>
      )}

      {edit && (
        <>
          <div className="row between" style={{ margin: '28px 0 14px' }}>
            <div className="row" style={{ gap: 10 }}><span className="chip-icon"><Wand2 className="icon" /></span><div><h2 style={{ fontSize: 19, fontWeight: 800, letterSpacing: '-0.03em' }}>Suggested from the last 30 days</h2><div className="small dim">Found in GMV Max, the decision log, retainers and samples. Save the ones worth showing.</div></div></div>
          </div>
          {!src || (shop?.advertiser_id && (!gmv || partial)) ? (
            <div className="wins">{[0, 1, 2].map((i) => <div key={i} className="card win suggest"><Skeleton h={14} w="40%" /><Skeleton h={38} w="60%" /><Skeleton h={14} /><Skeleton h={14} w="80%" /></div>)}</div>
          ) : suggestions.length === 0 ? (
            <Card><Empty icon={Sparkles} title="Nothing new to suggest">Everything worth saving is already on the wall.</Empty></Card>
          ) : (
            <div className="wins">{suggestions.map((w) => <WinCard key={w.source_key} w={w} brand={shop?.name || ''} suggested edit={edit} onSave={() => save(w)} />)}</div>
          )}
        </>
      )}

      {adding && (
        <FormModal title="Add a win" sub="Anything worth showing: a launch, a record day, a creator who took off." initial={{ kind: 'custom', client_visible: true, period: opsToday().slice(0, 7) }}
          fields={[
            { k: 'metric', label: 'The number', required: true, half: true, placeholder: '$11.5M, 4.8x, #1 in Beauty' },
            { k: 'kind', label: 'Type', type: 'select', required: true, half: true, options: Object.entries(KIND).map(([v, k]) => ({ v, l: k.label })) },
            { k: 'title', label: 'What it is', required: true, placeholder: 'Sea Moss Mask launch, first 7 days' },
            { k: 'detail', label: 'Context', placeholder: '1,200 orders from 40 creators' },
            { k: 'how', label: 'What we did', type: 'textarea' },
            { k: 'link', label: 'Link (video, screenshot)', half: true },
            { k: 'period', label: 'Month (YYYY-MM)', half: true },
            { k: 'client_visible', label: 'Client can see this win', type: 'checkbox' },
          ]}
          onClose={() => setAdding(false)}
          onSubmit={async (v) => {
            const { error } = await sb().from('hub_wins').insert({ ...v, workspace_id: ws, source_key: null, created_by: profile?.user_id });
            if (error) return error.message;
            setAdding(false); toast('Win added'); load();
          }} />
      )}
    </div>
  );
}
