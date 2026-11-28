'use client';
import { useState } from 'react';
import { Modal } from './ui';

export type FieldDef = {
  k: string; label: string; type?: 'text' | 'number' | 'date' | 'select' | 'textarea' | 'email' | 'checkbox' | 'tags';
  options?: { v: string; l: string }[]; placeholder?: string; required?: boolean; half?: boolean; hint?: string;
};

/** Modal form driven by a field list. Returns cleaned values (numbers as numbers, empty strings as null). */
export function FormModal({ title, sub, fields, initial, onClose, onSubmit, submitLabel = 'Save', danger }: {
  title: string; sub?: string; fields: FieldDef[]; initial?: Record<string, any>; onClose: () => void;
  onSubmit: (v: Record<string, any>) => Promise<string | null | void>; submitLabel?: string;
  danger?: { label: string; onClick: () => Promise<void> };
}) {
  const [v, setV] = useState<Record<string, any>>(() => {
    const o: Record<string, any> = {};
    fields.forEach((f) => { const x = initial?.[f.k]; o[f.k] = f.type === 'tags' ? (Array.isArray(x) ? x.join(', ') : x || '') : f.type === 'checkbox' ? !!x : x ?? ''; });
    return o;
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [arm, setArm] = useState(false);

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    for (const f of fields) if (f.required && (v[f.k] === '' || v[f.k] === null)) { setErr(`${f.label} is required.`); return; }
    const out: Record<string, any> = {};
    fields.forEach((f) => {
      const x = v[f.k];
      if (f.type === 'number') out[f.k] = x === '' || x === null ? null : Number(x);
      else if (f.type === 'tags') out[f.k] = String(x || '').split(',').map((s) => s.trim()).filter(Boolean);
      else if (f.type === 'checkbox') out[f.k] = !!x;
      else out[f.k] = typeof x === 'string' ? (x.trim() === '' ? null : x.trim()) : x;
    });
    setBusy(true); setErr(null);
    const res = await onSubmit(out);
    setBusy(false);
    if (res) setErr(res);
  }

  return (
    <Modal title={title} sub={sub} onClose={onClose} footer={<>
      {danger && <button className={arm ? 'btn btn-primary' : 'btn btn-danger'} style={{ marginRight: 'auto' }} onBlur={() => setArm(false)} onClick={async () => { if (!arm) { setArm(true); return; } setBusy(true); await danger.onClick(); setBusy(false); }} disabled={busy}>{arm ? 'Click again to confirm' : danger.label}</button>}
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn btn-primary" onClick={() => submit()} disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
    </>}>
      <form onSubmit={submit} className="grid g2" style={{ gap: 12 }}>
        {fields.map((f) => (
          <div key={f.k} className="field" style={{ gridColumn: f.half ? undefined : '1 / -1' }}>
            {f.type !== 'checkbox' && <label htmlFor={'f-' + f.k}>{f.label}{f.required ? ' *' : ''}</label>}
            {f.type === 'select' ? (
              <select id={'f-' + f.k} className="select" value={v[f.k] ?? ''} onChange={(e) => setV({ ...v, [f.k]: e.target.value })}>
                {!f.required && <option value="">—</option>}
                {f.options?.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
              </select>
            ) : f.type === 'textarea' ? (
              <textarea id={'f-' + f.k} className="textarea" value={v[f.k] ?? ''} placeholder={f.placeholder} onChange={(e) => setV({ ...v, [f.k]: e.target.value })} />
            ) : f.type === 'checkbox' ? (
              <label className="check"><input type="checkbox" checked={!!v[f.k]} onChange={(e) => setV({ ...v, [f.k]: e.target.checked })} />{f.label}</label>
            ) : (
              <input id={'f-' + f.k} className="input" type={f.type === 'tags' ? 'text' : f.type || 'text'} step={f.type === 'number' ? 'any' : undefined} value={v[f.k] ?? ''} placeholder={f.placeholder} onChange={(e) => setV({ ...v, [f.k]: e.target.value })} />
            )}
            {f.hint && <span className="hint">{f.hint}</span>}
          </div>
        ))}
        <button type="submit" hidden />
      </form>
      {err && <div className="alert err">{err}</div>}
    </Modal>
  );
}

/** Parses pasted CSV/TSV (first row = headers) into objects with lowercased, underscored keys. */
export function parseTable(text: string): Record<string, string>[] {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (lines.length < 2) return [];
  const delim = lines[0].includes('\t') ? '\t' : ',';
  const split = (line: string) => {
    if (delim === '\t') return line.split('\t');
    const out: string[] = []; let cur = ''; let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (ch === ',' && !q) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  };
  const head = split(lines[0]).map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
  return lines.slice(1).map((l) => { const c = split(l); const o: Record<string, string> = {}; head.forEach((h, i) => (o[h] = (c[i] || '').trim())); return o; });
}
