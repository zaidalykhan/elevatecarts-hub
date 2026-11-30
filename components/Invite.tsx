'use client';
import { useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { Copy } from 'lucide-react';
import { sb, SUPABASE_URL, SUPABASE_ANON } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { Modal } from './ui';

/** Creates the invite, then emails a one-time sign-in link that works on any device. */
/** Send (or re-send) the sign-in email for an invite. Same branded email as the first invite. */
export async function sendInviteEmail(email: string) {
  const c = createClient(SUPABASE_URL, SUPABASE_ANON, { auth: { flowType: 'implicit', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const r = await c.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: `${window.location.origin}/auth/welcome` } });
  return r.error?.message || null;
}

export function InviteModal({ ws, wsName, allowTeam, onClose, onDone }: { ws: string | null; wsName?: string; allowTeam: boolean; onClose: () => void; onDone: () => void }) {
  const { toast, profile } = useSession();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'client' | 'team'>(allowTeam ? 'team' : 'client');
  const [sendLink, setSendLink] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ sent: boolean; err?: string } | null>(null);
  const url = typeof window !== 'undefined' ? window.location.origin : '';
  const msg = `Hi, I've set you up on ElevateCarts Hub${wsName ? ` for ${wsName}` : ''}. Sign in at ${url}/login with ${email || 'your email'} using "Email me a link", then set a password.`;

  async function go() {
    const em = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(em)) { toast('Enter a valid email', true); return; }
    setBusy(true);
    const { error } = await sb().from('hub_invites').insert({ email: em, workspace_id: ws, role, invited_by: profile?.user_id });
    if (error) { setBusy(false); toast(error.message, true); return; }
    let sent = false, err: string | undefined;
    if (sendLink) {
      // Separate client in implicit mode so the link works on the invitee's device and doesn't touch our session.
      const c = createClient(SUPABASE_URL, SUPABASE_ANON, { auth: { flowType: 'implicit', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
      const r = await c.auth.signInWithOtp({ email: em, options: { shouldCreateUser: true, emailRedirectTo: `${url}/auth/welcome` } });
      sent = !r.error; err = r.error?.message;
    }
    setBusy(false);
    setDone({ sent, err });
    onDone();
  }

  return (
    <Modal title={`Invite to ${wsName || 'the agency'}`} onClose={onClose} footer={done ? <button className="btn btn-primary" onClick={onClose}>Done</button> : <><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={go} disabled={busy}>{busy ? 'Inviting…' : 'Invite'}</button></>}>
      {!done ? (
        <>
          <div className="field"><label>Email</label><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@brand.com" autoFocus /></div>
          {allowTeam && (
            <div className="field"><label>Access</label>
              <select className="select" value={role} onChange={(e) => setRole(e.target.value as any)}>
                <option value="team">ElevateCarts team: can make changes</option>
                <option value="client">Client: read-only, can approve</option>
              </select>
            </div>
          )}
          <label className="check small"><input type="checkbox" checked={sendLink} onChange={(e) => setSendLink(e.target.checked)} />Email them a sign-in link now</label>
          <p className="hint">Access is tied to this email. They only ever see the shops they&apos;re invited to.</p>
        </>
      ) : (
        <>
          <div className={`alert ${done.sent ? 'ok' : ''}`}>{done.sent ? `Invite created and a sign-in link was emailed to ${email}.` : `Invite created.${done.err ? ` The email didn't send (${done.err}).` : ''} Send them this message:`}</div>
          <div className="small" style={{ background: 'var(--bg-alt)', padding: 12, borderRadius: 12 }}>{msg}</div>
          <button className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => { navigator.clipboard.writeText(msg); toast('Copied'); }}><Copy className="icon" />Copy message</button>
        </>
      )}
    </Modal>
  );
}
