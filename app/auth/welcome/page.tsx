'use client';
import { useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';

// Landing page for invite links (implicit flow: tokens arrive in the URL hash, so they work on any device).
export default function Welcome() {
  const [msg, setMsg] = useState('Signing you in…');
  useEffect(() => {
    (async () => {
      const h = new URLSearchParams(window.location.hash.slice(1));
      const access_token = h.get('access_token'), refresh_token = h.get('refresh_token');
      const err = h.get('error_description');
      if (err) { setMsg(err.replace(/\+/g, ' ') + '. Ask for a new invite or sign in with your email.'); return; }
      if (access_token && refresh_token) {
        const { error } = await sb().auth.setSession({ access_token, refresh_token });
        if (error) { setMsg(error.message); return; }
      }
      await sb().rpc('hub_claim_invites');
      window.location.replace('/account?welcome=1');
    })();
  }, []);
  return (
    <div className="auth-wrap"><div className="auth-card" style={{ textAlign: 'center' }}>
      <img src="/logo.png" alt="" style={{ height: 40, margin: '0 auto 16px', display: 'block' }} />
      <p className="muted">{msg}</p>
      <a className="link small" href="/login">Go to sign in</a>
    </div></div>
  );
}
