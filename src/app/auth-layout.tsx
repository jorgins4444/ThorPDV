import Link from 'next/link';
import type { ReactNode } from 'react';
import styles from './auth.module.css';

/** Moldura do login e da troca de senha, com a identidade visual do ThorGestão. */
export function AuthLayout({ title, lead, error, notice, children }: { title: string; lead: ReactNode; error?: string; notice?: string; children: ReactNode }) {
  return (
    <main className={styles.page}>
      <aside className={styles.brandPanel}>
        <Link href="/" className={styles.logo}><span>ϟ</span> THOR<b>PDV</b></Link>
        <div className={styles.pitch}>
          <h2>Gestão, PDV e fiscal no mesmo lugar.</h2>
          <p>O ThorGestão reúne vendas, estoque, financeiro e notas fiscais da sua empresa, integrado ao ThorPDV.</p>
          <ul>
            <li>Vendas e estoque em tempo real</li>
            <li>Financeiro e boletos</li>
            <li>NF-e e NFC-e centralizadas</li>
          </ul>
        </div>
        <p className={styles.footnote}>Thor Gestão</p>
      </aside>
      <div className={styles.formSide}>
        <section className={styles.card}>
          <h1>{title}</h1>
          <p className={styles.lead}>{lead}</p>
          {error ? <p className={styles.error} role="alert">{error}</p> : null}
          {notice ? <p className={styles.notice} role="status">{notice}</p> : null}
          {children}
        </section>
      </div>
    </main>
  );
}

export const authStyles = styles;
