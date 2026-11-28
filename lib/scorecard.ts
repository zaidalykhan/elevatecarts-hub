// Creator scorecards: what each creator cost us, what they sold, and whether they deliver.
export type Scorecard = {
  id: string; handle: string; name: string | null; stage: string; owner: string | null; followers: number | null;
  gmv: number; adGmv: number; cost: number; sampleCost: number; retainerPaid: number;
  samplesShipped: number; samplesPosted: number; postRate: number | null;
  due: number; onTime: number; late: number; onTimeRate: number | null;
  roi: number | null; gmvPerSample: number | null;
  score: number; grade: 'A' | 'B' | 'C' | 'D' | 'New';
  verdict: { label: string; tone: 'ok' | 'warn' | 'no' | 'info' | 'accent'; why: string };
};

const norm = (s: string) => s.toLowerCase().replace(/^@/, '').replace(/[^a-z0-9]/g, '');

export function buildScorecards(creators: any[], samples: any[], retainers: any[], adGmvByName: Record<string, number>, today: string): Scorecard[] {
  return creators.map((c) => {
    const ss = samples.filter((s) => s.creator_id === c.id);
    const shipped = ss.filter((s) => ['shipped', 'delivered', 'posted', 'ghosted'].includes(s.status));
    const posted = ss.filter((s) => s.status === 'posted');
    const sampleCost = shipped.reduce((a, s) => a + Number(s.cost || 0) * (s.qty || 1), 0);
    const sampleGmv = ss.reduce((a, s) => a + Number(s.gmv || 0), 0);
    const rs = retainers.filter((r) => r.creator_id === c.id && r.status !== 'cancelled');
    const pays = rs.flatMap((r) => r.hub_payments || []);
    const retainerPaid = pays.filter((p: any) => p.status === 'paid').reduce((a: number, p: any) => a + Number(p.amount), 0);
    const dels = rs.flatMap((r) => r.hub_deliverables || []);
    const dueSoFar = dels.filter((d: any) => d.due_date && d.due_date <= today);
    const onTime = dueSoFar.filter((d: any) => d.status === 'posted' && (!d.posted_at || d.posted_at <= d.due_date)).length;
    const late = dueSoFar.filter((d: any) => d.status !== 'posted' || (d.posted_at && d.posted_at > d.due_date)).length;
    const delGmv = dels.reduce((a: number, d: any) => a + Number(d.gmv || 0), 0);
    const adGmv = adGmvByName[norm(c.handle)] || (c.name ? adGmvByName[norm(c.name)] || 0 : 0);
    const gmv = Math.max(Number(c.gmv || 0), sampleGmv + delGmv);
    const cost = sampleCost + retainerPaid;
    const roi = cost > 0 ? gmv / cost : null;
    const postRate = shipped.length ? posted.length / shipped.length : null;
    const onTimeRate = dueSoFar.length ? onTime / dueSoFar.length : null;
    const gmvPerSample = shipped.length ? gmv / shipped.length : null;

    const hasData = cost > 0 || gmv > 0 || shipped.length > 0;
    let score = 0;
    if (hasData) {
      score += roi === null ? (gmv > 0 ? 35 : 0) : Math.min(roi / 8, 1) * 50;
      score += (postRate ?? (gmv > 0 ? 1 : 0.5)) * 20;
      score += (onTimeRate ?? 0.75) * 20;
      score += Math.min(gmv / 5000, 1) * 10;
    }
    score = Math.round(score);
    const grade: Scorecard['grade'] = !hasData ? 'New' : score >= 75 ? 'A' : score >= 55 ? 'B' : score >= 35 ? 'C' : 'D';
    const onRetainer = rs.some((r) => r.status === 'active');
    const ghosted = ss.filter((s) => s.status === 'ghosted').length;

    let verdict: Scorecard['verdict'];
    if (!hasData) verdict = { label: 'No data yet', tone: 'info', why: 'Send a sample to start tracking' };
    else if (onRetainer && (grade === 'A' || grade === 'B')) verdict = { label: 'Renew', tone: 'ok', why: roi ? `${roi >= 100 ? '100x+' : roi.toFixed(1) + 'x'} return on what we paid` : 'Delivering well' };
    else if (onRetainer && grade === 'D') verdict = { label: "Don't renew", tone: 'no', why: roi !== null ? `Only ${roi.toFixed(1)}x return` : 'Not delivering' };
    else if (onRetainer && onTimeRate !== null && onTimeRate < 0.6) verdict = { label: 'Fix delivery', tone: 'warn', why: `${late} videos late or missed` };
    else if (!onRetainer && grade === 'A') verdict = { label: 'Offer a retainer', tone: 'accent', why: `${gmvPerSample ? '$' + Math.round(gmvPerSample).toLocaleString() + ' GMV per sample' : 'Strong seller'}` };
    else if (ghosted >= 2 || (shipped.length >= 2 && posted.length === 0)) verdict = { label: 'Stop samples', tone: 'no', why: `${ghosted || shipped.length} samples, no posts` };
    else if (grade === 'C' || grade === 'D') verdict = { label: 'Watch', tone: 'warn', why: 'Low return so far' };
    else verdict = { label: 'Keep going', tone: 'info', why: 'Solid, keep working with them' };

    return {
      id: c.id, handle: c.handle, name: c.name, stage: c.stage, owner: c.owner_name, followers: c.followers,
      gmv, adGmv, cost, sampleCost, retainerPaid, samplesShipped: shipped.length, samplesPosted: posted.length, postRate,
      due: dueSoFar.length, onTime, late, onTimeRate, roi, gmvPerSample, score, grade, verdict,
    };
  });
}

export function adGmvIndex(creatives: { creator: string; revenue: number }[]): Record<string, number> {
  const m: Record<string, number> = {};
  creatives.forEach((c) => { if (!c.creator) return; const k = norm(c.creator); m[k] = (m[k] || 0) + c.revenue; });
  return m;
}
