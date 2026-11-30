'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { sb } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { PageHead } from '@/components/Shell';
import { Card, Avatar } from '@/components/ui';
import { Eye, EyeOff } from 'lucide-react';
import { ImageUpload } from '@/components/ImageUpload';
import { McpCard } from '@/components/McpCard';

function AccountInner() {
  const welcome = useSearchParams().get('welcome');
  const { profile, toast, reload, workspaces } = useSession();
  const isTeam = profile?.agency_role === 'admin' || profile?.agency_role === 'team';
  const [name, setName] = useState(profile?.name || '');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);

  async function saveName() {
    const { error } = await sb().rpc('hub_set_my_name', { n: name });
    if (error) toast(error.message, true); else { toast('Saved'); reload(); }
  }
  async function savePw() {
    if (pw.length < 10) { toast('Use at least 10 characters.', true); return; }
    if (pw !== pw2) { toast('Passwords don’t match.', true); return; }
    setBusy(true);
    const { error } = await sb().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) toast(error.message, true); else { toast('Password set. You can sign in with it from now on.'); setPw(''); setPw2(''); }
  }

  return (
    <div className="page" style={{ maxWidth: 720 }}>
      <PageHead kicker="Account" title={welcome ? 'Welcome to ElevateCarts Hub' : 'Your account'} sub={welcome ? `You have access to ${workspaces.map((w) => w.name).join(', ') || 'your shop'}. Set a password so you can sign in directly next time.` : profile?.email} />
      <div className="stack">
        <Card title="Your photo" sub="Shows next to your name across the Hub." pad>
          {profile && (
            <ImageUpload folder={`avatars/${profile.user_id}`} current={profile.avatar_url} onSaved={async (url) => {
              const { error } = await sb().rpc('hub_set_my_avatar', { p_url: url || '' });
              if (error) toast(error.message, true); else { toast(url ? 'Photo updated' : 'Photo removed'); reload(); }
            }}><Avatar name={profile.name || profile.email} src={profile.avatar_url} size={72} /></ImageUpload>
          )}
        </Card>
        <Card title="Set a password" pad>
          <div className="grid g2">
            <div className="field"><label>New password</label><div className="pw-wrap"><input className="input" type={showPw ? 'text' : 'password'} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
              <button type="button" className="pw-eye" onClick={() => setShowPw(!showPw)} aria-label={showPw ? 'Hide password' : 'Show password'}>{showPw ? <EyeOff className="icon" /> : <Eye className="icon" />}</button></div></div>
            <div className="field"><label>Repeat it</label><input className="input" type={showPw ? 'text' : 'password'} autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
          </div>
          <button className="btn btn-primary mt16" onClick={savePw} disabled={busy}>Save password</button>
        </Card>
        <Card title="Display name" pad>
          <div className="row"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn" onClick={saveName}>Save</button></div>
        </Card>
        {isTeam && <McpCard />}
        {welcome && <a className="btn btn-dark" href="/" style={{ alignSelf: 'flex-start' }}>Go to my shop</a>}
      </div>
    </div>
  );
}

export default function Account() { return <Suspense><AccountInner /></Suspense>; }
