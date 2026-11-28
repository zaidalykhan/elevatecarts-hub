import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'ElevateCarts Hub',
  description: 'TikTok Shop operations for the ElevateCarts team and clients.',
  icons: { icon: '/favicon.png' },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* Same font request as elevatecarts.com */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" />
      </head>
      <body>{children}</body>
    </html>
  );
}
