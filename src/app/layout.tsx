import type { Metadata } from 'next';
import Script from 'next/script';
import './tokens.css';
import './globals.css';
import './form-contrast.css';
import './thor-design-system.css';
import './thor-design-final.css';
import './thor-universal-polish.css';
import './thor-responsive-layout.css';
import './fiscal-compact.css';
import './cash-closure-history.css';
import './cash-closure-practical.css';
// Temas por último: sobrepõem as folhas antigas.
import './themes.css';
// Modelo único das telas (cabeçalho, indicadores, filtros e tabelas).
import './screens.css';
import { ThorFeedbackCenter } from './thor-feedback-center';
import { THEME_BOOT_SCRIPT } from '@/lib/themes';

export const metadata: Metadata = {
  title: 'ThorPDV',
  description: 'ERP e frente de caixa SaaS para o varejo brasileiro',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // data-theme é posto pelo script antes da hidratação.
    <html lang="pt-BR" suppressHydrationWarning>
      <body>
        <Script id="thor-theme" strategy="beforeInteractive">{THEME_BOOT_SCRIPT}</Script>
        {children}
        <ThorFeedbackCenter/>
        <Script src="/fiscal-compact-v1.js" strategy="afterInteractive" />
        <Script src="/admin-permission-hints-v1.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
