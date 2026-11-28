'use client';
import { useState } from 'react';
import { Copy, Linkedin, Trash2, BookmarkPlus, ExternalLink, EyeOff } from 'lucide-react';
import { Modal } from './ui';
import { KIND, toPost, type Win } from '@/lib/wins';
import { useSession } from '@/lib/session';
import { cls } from '@/lib/format';

export function WinCard({ w, brand, featured, suggested, edit, onSave, onDelete }: {
  w: Win; brand: string; featured?: boolean; suggested?: boolean; edit?: boolean; onSave?: () => void; onDelete?: () => void;
}) {
  const [post, setPost] = useState(false);
  const k = KIND[w.kind] || KIND.custom;
  return (
    <article className={cls('card win', featured && 'featured night-card', suggested && 'suggest')} style={{ ['--tag' as any]: k.color }}>
      <div className="row between">
        <span className="win-tag">{k.label}{w.period ? ` · ${new Date(w.period + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })}` : ''}</span>
        {!w.client_visible && w.id && <EyeOff className="icon dim" style={{ width: 14 }} aria-label="Hidden from client" />}
      </div>
      <div className="win-metric">{w.metric}</div>
      <div className="win-title">{w.title}</div>
      {w.detail && <div className="win-detail">{w.detail}</div>}
      {w.how && <div className="win-how"><b>What we did:</b> {w.how}</div>}
      <div className="win-foot">
        {suggested ? (
          edit && <button className="btn btn-sm btn-primary" onClick={onSave}><BookmarkPlus className="icon" />Save to wall</button>
        ) : (
          <button className="btn btn-sm" onClick={() => setPost(true)}><Linkedin className="icon" />LinkedIn post</button>
        )}
        {w.link && <a className="btn btn-sm btn-ghost" href={w.link} target="_blank" rel="noreferrer">Video<ExternalLink className="icon" /></a>}
        {!suggested && edit && onDelete && <button className="btn btn-sm btn-ghost btn-icon" style={{ marginLeft: 'auto' }} onClick={onDelete} aria-label="Remove from wall"><Trash2 className="icon" /></button>}
      </div>
      {post && <PostModal w={w} brand={brand} onClose={() => setPost(false)} />}
    </article>
  );
}

function PostModal({ w, brand, onClose }: { w: Win; brand: string; onClose: () => void }) {
  const { toast } = useSession();
  const [hide, setHide] = useState(true);
  const [text, setText] = useState(toPost(w, brand, true));
  return (
    <Modal title="LinkedIn post" sub="Edit it here, then copy. Short lines and real numbers, no hype." onClose={onClose} wide
      footer={<><button className="btn" onClick={onClose}>Close</button><button className="btn btn-primary" onClick={() => { navigator.clipboard.writeText(text); toast('Copied. Paste it into LinkedIn.'); }}><Copy className="icon" />Copy post</button></>}>
      <label className="check small"><input type="checkbox" checked={hide} onChange={(e) => { setHide(e.target.checked); setText(toPost(w, brand, e.target.checked)); }} />Hide the brand name (&quot;active client, US market&quot;)</label>
      <textarea className="textarea post-preview" style={{ minHeight: 260 }} value={text} onChange={(e) => setText(e.target.value)} />
      <p className="hint">Keep strategy details out of public posts. Add a screenshot from the Hub for proof.</p>
    </Modal>
  );
}
