'use client';
import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

type Theme = 'light' | 'dark';
const KEY = 'hub:theme';

/** Sun/moon switch. Your choice is remembered on this device; until you pick one, the Hub follows your computer's setting. */
export function ThemeToggle() {
  const [t, setT] = useState<Theme | null>(null);
  useEffect(() => {
    setT((document.documentElement.dataset.theme as Theme) || 'light');
    // No saved choice yet: keep following the computer's light/dark setting as it changes.
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => { try { if (!localStorage.getItem(KEY)) apply(mq.matches ? 'dark' : 'light'); } catch { /* ignore */ } };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const apply = (v: Theme) => { document.documentElement.dataset.theme = v; setT(v); };
  const flip = () => {
    const v: Theme = t === 'dark' ? 'light' : 'dark';
    document.documentElement.classList.add('theme-anim');
    apply(v);
    try { localStorage.setItem(KEY, v); } catch { /* ignore */ }
    setTimeout(() => document.documentElement.classList.remove('theme-anim'), 400);
  };
  const dark = t === 'dark';
  return (
    <button className="theme-toggle" onClick={flip} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} title={dark ? 'Light theme' : 'Dark theme'} data-on={dark ? 'dark' : 'light'}>
      <span className="theme-knob">{dark ? <Moon className="icon" /> : <Sun className="icon" />}</span>
    </button>
  );
}

/** Runs before the page paints, so there is no white flash when dark is chosen. */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem('${KEY}');if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t}catch(e){}})()`;
