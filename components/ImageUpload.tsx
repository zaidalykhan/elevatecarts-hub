'use client';
import { useRef, useState } from 'react';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import { sb } from '@/lib/supabase';

/** Square-crop and shrink an image in the browser so uploads stay small and sharp. */
async function toSquare(file: File, size = 320): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const s = Math.min(img.width, img.height);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
    return await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/webp', 0.9));
  } finally { URL.revokeObjectURL(url); }
}

/**
 * Click the picture to change it. Uploads to the hub-assets bucket at `folder/` and calls onSaved with the public URL.
 * `folder` must be avatars/<user id> or logos/<shop id> (storage rules check it).
 */
export function ImageUpload({ folder, current, onSaved, children, round = true }: {
  folder: string; current?: string | null; onSaved: (url: string | null) => Promise<void> | void; children: React.ReactNode; round?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function pick(f?: File | null) {
    if (!f) return;
    if (!/^image\//.test(f.type)) { setErr('Choose an image file'); return; }
    if (f.size > 10 * 1024 * 1024) { setErr('That image is over 10 MB'); return; }
    setBusy(true); setErr(null);
    try {
      const blob = await toSquare(f);
      const path = `${folder}/${Date.now()}.webp`;
      const { error } = await sb().storage.from('hub-assets').upload(path, blob, { contentType: 'image/webp', upsert: true });
      if (error) throw error;
      await onSaved(sb().storage.from('hub-assets').getPublicUrl(path).data.publicUrl);
    } catch (e: any) { setErr(e.message || 'Upload failed'); }
    setBusy(false);
    if (input.current) input.current.value = '';
  }

  return (
    <div className="img-upload">
      <button type="button" className={`img-upload-btn ${round ? 'round' : ''}`} onClick={() => input.current?.click()} disabled={busy} aria-label="Change picture">
        {children}
        <span className="img-upload-over">{busy ? <Loader2 className="icon spin" /> : <Camera className="icon" />}</span>
      </button>
      <div className="stack" style={{ gap: 6 }}>
        <button type="button" className="btn btn-sm" onClick={() => input.current?.click()} disabled={busy}>{current ? 'Change picture' : 'Upload picture'}</button>
        {current && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onSaved(null)} disabled={busy}><Trash2 className="icon" />Remove</button>}
        <span className="small dim">PNG, JPG or WebP. Cropped to a square.</span>
        {err && <span className="small down">{err}</span>}
      </div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}

/** A shop's logo, or its initials on the brand gradient. */
export function ShopMark({ name, logo, className = 'shop-mark' }: { name: string; logo?: string | null; className?: string }) {
  const [bad, setBad] = useState(false);
  const ini = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
  return logo && !bad
    ? <span className={`${className} has-logo`}><img src={logo} alt="" onError={() => setBad(true)} /></span>
    : <span className={className}>{ini}</span>;
}
