import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Thor Totem',
  description: 'Venda no totem, com ou sem internet.',
  manifest: '/totem.webmanifest',
  icons: { icon: '/icons/totem-192.png', apple: '/icons/totem-192.png' },
  appleWebApp: { capable: true, title: 'Thor Totem', statusBarStyle: 'black-translucent' },
  robots: { index: false },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0a4f34' };

export default function Layout({ children }: { children: ReactNode }) { return children; }
