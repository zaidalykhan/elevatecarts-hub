'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Gauge, History, Users, Mail, Lock, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { sb } from '@/lib/supabase';

function LoginForm() {
  const params = useSearchParams();
  const next = params.get('next') || '/';
  const [mode, setMode] = useState<'password' | 'link'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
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
      // Only people already in the Hub (invited) get a link. Unknown emails never create an account here.
      const { error } = await s.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` } });
      setBusy(false);
      const unknown = error && /signups not allowed|not found|user not found/i.test(error.message);
      setMsg(error ? { t: 'err', m: unknown ? 'No account found for this email. Ask your ElevateCarts manager for an invite.' : error.message } : { t: 'ok', m: 'Check your inbox. We sent you a sign-in link.' });
    }
  }

  async function reset() {
    if (!email) { setMsg({ t: 'err', m: 'Enter your email first.' }); return; }
    const { error } = await sb().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/auth/callback?next=/account` });
    setMsg(error ? { t: 'err', m: error.message } : { t: 'ok', m: 'Password reset link sent.' });
  }

  return (
    <div className="auth-split">
      <aside className="auth-night">
        <div className="row" style={{ gap: 11 }}>
          <img src="/logo.png" alt="" style={{ height: 32 }} />
          <div><b style={{ fontFamily: 'var(--font-head)', fontSize: 18, fontWeight: 800, letterSpacing: '-0.03em' }}>ElevateCarts</b><div style={{ fontSize: 10, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--text-dim)', fontWeight: 700 }}>Hub</div></div>
        </div>
        <div className="auth-hero">
        <h2>Every shop, creator and dollar of <span className="grad-text">GMV Max</span> in one place.</h2>
        <p>The tool the ElevateCarts team runs your TikTok Shop on. Clients see the same numbers we do.</p>
        <div className="auth-chips">
          <div><span className="chip-icon"><Gauge className="icon" /></span>Live GMV Max data straight from TikTok</div>
          <div><span className="chip-icon"><History className="icon" /></span>Every change logged, and checked for results</div>
          <div><span className="chip-icon"><Users className="icon" /></span>Creators, retainers and samples in one pipeline</div>
        </div>
        </div>
        <div className="auth-foot">© {new Date().getFullYear()} ElevateCarts · <a href="https://elevatecarts.com" target="_blank" rel="noreferrer">elevatecarts.com</a></div>
      </aside>
      <main className="auth-form">
        <div className="auth-card">
          <div className="kicker">ElevateCarts Hub</div>
          <h1 className="page-title" style={{ fontSize: 32 }}>Welcome <span className="grad-text">back</span></h1>
          <p className="page-sub" style={{ marginBottom: 24 }}>Sign in to see how your shop is doing.</p>
          <form className="stack" onSubmit={submit}>
            <div className="seg" style={{ alignSelf: 'flex-start' }}>
              <button type="button" className={mode === 'password' ? 'on' : ''} onClick={() => setMode('password')}>Password</button>
              <button type="button" className={mode === 'link' ? 'on' : ''} onClick={() => setMode('link')}>Email me a link</button>
            </div>
            <div className="field">
              <label htmlFor="email">Work email</label>
              <div className="input-icon"><Mail className="icon" /><input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@brand.com" /></div>
            </div>
            {mode === 'password' && (
              <div className="field">
                <div className="row between"><label htmlFor="pw">Password</label><button type="button" className="link" style={{ fontSize: 12 }} onClick={reset}>Forgot password?</button></div>
                <div className="input-icon pw-wrap"><Lock className="icon" /><input id="pw" className="input" type={showPw ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
                  <button type="button" className="pw-eye" onClick={() => setShowPw(!showPw)} aria-label={showPw ? 'Hide password' : 'Show password'} aria-pressed={showPw}>{showPw ? <EyeOff className="icon" /> : <Eye className="icon" />}</button></div>
              </div>
            )}
            {msg && <div className={`alert ${msg.t}`}>{msg.m}</div>}
            <button className="btn btn-primary" style={{ height: 48, fontSize: 15 }} disabled={busy}>{busy ? 'One moment…' : mode === 'password' ? 'Sign in' : 'Send sign-in link'}<ArrowRight className="icon" /></button>
            <p className="hint" style={{ textAlign: 'center' }}>Clients: use the email your ElevateCarts manager invited.</p>
          </form>
        </div>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
