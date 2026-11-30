'use client';
import { unpackReport } from './reportPack';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FullReport } from './tiktok';
import type { Targets } from './brief';
import type { RangeKey } from './dates';

export type GmvPayload = { report: FullReport; targets: Targets | null; fetchedAt: string; partial?: boolean };
const memo = new Map<string, { at: number; data: GmvPayload }>();

export function useGmv(ws: string, range: RangeKey, opts: { views?: boolean; enabled?: boolean } = {}) {
  const key = `${ws}:${range}:${opts.views ? 1 : 0}`;
  const [data, setData] = useState<GmvPayload | null>(memo.get(key)?.data || null);
  const [loading, setLoading] = useState(!memo.has(key));
  const [error, setError] = useState<string | null>(null);
  const gen = useRef(0); // drop stale responses when the range changes mid-flight

  const load = useCallback(async (fresh = false) => {
    if (opts.enabled === false) return;
    const my = ++gen.current;
    const m = memo.get(key);
    if (!fresh && m && Date.now() - m.at < 3 * 60 * 1000) { setData(m.data); setLoading(false); return; }
    setLoading(true); setError(null);
    let full = false;
    // Headline numbers first (2 TikTok calls), the per-video detail right after.
    if (!m) fetch(`/api/gmv/report?ws=${ws}&range=${range}&lite=1${fresh ? '&fresh=1' : ''}`).then((x) => x.json()).then((j) => {
      if (j?.report) j.report = unpackReport(j.report);
      if (my === gen.current && !full && j?.report) setData(j);
    }).catch(() => {});
    try {
      const r = await fetch(`/api/gmv/report?ws=${ws}&range=${range}${opts.views ? '&views=1' : ''}${fresh ? '&fresh=1' : ''}`);
      // A platform timeout comes back as plain text, not JSON: turn it into a readable message.
      const txt = await r.text();
      let j: any;
      try { j = JSON.parse(txt); } catch { j = { error: r.status === 504 || /timed? ?out|error occurred/i.test(txt) ? 'TikTok is slow right now, so the video detail didn\'t finish loading. The headline numbers above are current. Try refresh in a minute.' : 'Could not load data' }; }
      if (my !== gen.current) return;
      if (!r.ok) throw new Error(j.error || 'Could not load data');
      if (j.report) j.report = unpackReport(j.report);
      full = true;
      memo.set(key, { at: Date.now(), data: j });
      setData(j);
    } catch (e: any) {
      if (my === gen.current) {
        setError(e.message);
        // Keep the headline numbers on screen, but stop the "loading" state.
        setData((d: any) => (d?.partial ? { ...d, partial: false } : d));
      }
    } finally {
      if (my === gen.current) setLoading(false);
    }
  }, [key, ws, range, opts.views, opts.enabled]);

  // Switching range keeps the current numbers on screen (dimmed by the loading state) until the new range arrives,
  // so anything open on top of them, like a trend chart, stays open. A different shop starts clean.
  const lastWs = useRef(ws);
  useEffect(() => {
    const cached = memo.get(key)?.data;
    setData((d) => cached || (lastWs.current === ws ? d : null));
    lastWs.current = ws;
    load();
  }, [key, load]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, loading: loading || !!data?.partial, partial: !!data?.partial, error, refresh: () => load(true) };
}

export function invalidateGmv(ws: string) {
  Array.from(memo.keys()).filter((k) => k.startsWith(ws + ':')).forEach((k) => memo.delete(k));
}
