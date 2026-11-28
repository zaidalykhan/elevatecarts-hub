'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { sb } from '@/lib/supabase';

function LoginForm() {
  const params = useSearchParams();
  const next = params.get('next') || '/';
  const [mode, setMode] = useState<'password' | 'link'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ t: 'ok' | 'err'; m: string } | null>(params.get('error') ? { t: 'err', m: params.get('error')! } : null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const s = sb();
    if (mode === 'password') {
      const { error } = await s.auth.signInWithPassword({ email: email.trim(), password });
      if (error) { setMsg({ t: 'err', m: error.message === 'Invalid login credentials' ? 'Email or password is wrong.' : error.message }); setBusy(false); return; }
      await s.rpc('hub_claim_invites');
      window.location.href = next;
    } else {
      const { error } = await s.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` } });
      setBusy(false);
      setMsg(error ? { t: 'err', m: error.message } : { t: 'ok', m: 'Check your inbox. We sent you a sign-in link.' });
    }
  }

  async function reset() {
    if (!email) { setMsg({ t: 'err', m: 'Enter your email first.' }); return; }
    const { error } = await sb().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/auth/callback?next=/account` });
    setMsg(error ? { t: 'err', m: error.message } : { t: 'ok', m: 'Password reset link sent.' });
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <img src="/logo.png" alt="ElevateCarts" style={{ height: 44, margin: '0 auto 14px', display: 'block' }} />
          <div className="kicker">ElevateCarts Hub</div>
          <h1 className="page-title" style={{ fontSize: 28 }}>Sign in</h1>
          <p className="page-sub">Your TikTok Shop, GMV Max and creators in one place.</p>
        </div>
        <form className="card card-pad stack" onSubmit={submit}>
          <div className="seg" style={{ alignSelf: 'center' }}>
            <button type="button" className={mode === 'password' ? 'on' : ''} onClick={() => setMode('password')}>Password</button>
            <button type="button" className={mode === 'link' ? 'on' : ''} onClick={() => setMode('link')}>Email me a link</button>
          </div>
          <div className="field">
            <label htmlFor="email">Work email</label>
            <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@brand.com" />
          </div>
          {mode === 'password' && (
            <div className="field">
              <label htmlFor="pw">Password</label>
              <input id="pw" className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
          )}
          {msg && <div className={`alert ${msg.t}`}>{msg.m}</div>}
          <button className="btn btn-primary" style={{ height: 42 }} disabled={busy}>{busy ? 'One moment…' : mode === 'password' ? 'Sign in' : 'Send sign-in link'}</button>
          {mode === 'password' && <button type="button" className="btn btn-ghost btn-sm" onClick={reset}>Forgot password?</button>}
          <p className="hint" style={{ textAlign: 'center' }}>Clients: use the email your ElevateCarts manager invited.</p>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
