import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Noto_Sans } from 'next/font/google';

// Baixada na publicação e servida pelo próprio sistema: funciona sem internet.
const noto = Noto_Sans({ subsets: ['latin'], style: ['normal', 'italic'], axes: ['wdth'], variable: '--font-totem' });

export const metadata: Metadata = {
  title: 'Autoatendimento',
  description: 'Faça seu pedido no totem.',
  manifest: '/autoatendimento.webmanifest',
  icons: { icon: '/icons/autoatendimento-192.png', apple: '/icons/autoatendimento-192.png' },
  appleWebApp: { capable: true, title: 'Autoatendimento', statusBarStyle: 'black-translucent' },
  robots: { index: false },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#00591f' };

export default function Layout({ children }: { children: ReactNode }) { return <div className={noto.variable}>{children}</div>; }
