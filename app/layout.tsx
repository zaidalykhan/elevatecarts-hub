import type { Metadata, Viewport } from 'next';
// Same typefaces as elevatecarts.com, self-hosted so they load instantly and never depend on Google.
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import '@fontsource/plus-jakarta-sans/latin-800.css';
import './globals.css';
import { Analytics } from '@vercel/analytics/next';

export const metadata: Metadata = {
  title: 'ElevateCarts Hub',
  description: 'TikTok Shop operations for the ElevateCarts team and clients.',
  icons: { icon: '/favicon.png' },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: '#0b0b0e' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}<Analytics /></body>
    </html>
  );
}
