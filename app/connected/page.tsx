import Link from 'next/link';

export const dynamic = 'force-dynamic';

// Landing page after a brand owner authorizes TikTok Shop. Public (they may not have a Hub login).
export default function Connected({ searchParams }: { searchParams: { ok?: string; msg?: string; ws?: string } }) {
  const ok = searchParams.ok === '1';
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, background: 'var(--bg, #f7f7fb)' }}>
      <div className="card" style={{ maxWidth: 460, width: '100%', padding: 32, textAlign: 'center' }}>
        <img src="/logo.png" alt="ElevateCarts" style={{ height: 34, marginBottom: 20 }} />
        <div style={{ fontSize: 44, lineHeight: 1, marginBottom: 12 }}>{ok ? '✓' : '!'}</div>
        <h1 style={{ fontSize: 22, margin: '0 0 10px' }}>{ok ? 'TikTok Shop connected' : 'Not connected'}</h1>
        <p className="muted" style={{ margin: '0 0 22px' }}>{searchParams.msg || (ok ? 'All set.' : 'Something went wrong.')}</p>
        {searchParams.ws ? <Link className="btn btn-primary" href={`/w/${searchParams.ws}/settings#tiktok-shop`}>Open the Hub</Link> : <Link className="btn" href="/">Open the Hub</Link>}
        <p className="hint" style={{ marginTop: 16 }}>You can close this tab.</p>
      </div>
    </div>
  );
}
