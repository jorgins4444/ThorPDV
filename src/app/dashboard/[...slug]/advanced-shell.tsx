'use client';

import Link from 'next/link';
import { useEffect, type ReactNode } from 'react';
import { logout } from '../actions';
import { ErpIcon } from './erp-icons';
import { useErpShell } from './erp-shell-frame';
import styles from './erp-shell.module.css';

type AdvancedShellProps = {
  title: string;
  subtitle: string;
  /** Item do menu a destacar quando a rota não tem item próprio. */
  activePath: string;
  children: ReactNode;
  backHref?: string;
  backLabel?: string;
};

function initials(email: string | null | undefined) {
  const local = (email ?? '').split('@')[0].replace(/[^a-zA-Z0-9]+/g, ' ').trim();
  if (!local) return '··';
  const parts = local.split(' ');
  return (parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : local.slice(0, 2)).toUpperCase();
}

/**
 * Cabeçalho e área de conteúdo de uma tela do ThorGestão.
 * O menu lateral fica em `dashboard/layout.tsx` (ErpShellFrame) e persiste entre navegações.
 */
export function AdvancedShell({ title, subtitle, activePath, children, backHref = '/dashboard', backLabel = 'Dashboard' }: AdvancedShellProps) {
  const shell = useErpShell();
  const reportActivePath = shell?.reportActivePath;
  useEffect(() => { reportActivePath?.(activePath); }, [activePath, reportActivePath]);

  const email = shell?.identity?.email ?? null;
  const breadcrumb = shell?.breadcrumb ?? null;
  // Telas com "voltar" próprio (ex.: detalhe → lista) mantêm o link de volta.
  const showBreadcrumb = backHref === '/dashboard';

  return <section className="erp-module-main">
    <header className="erp-module-header">
      <div>
        {showBreadcrumb && breadcrumb ? (
          <nav aria-label="Você está em">
            <ol className={styles.breadcrumb}>
              <li><Link href="/dashboard" prefetch={false}>Dashboard</Link></li>
              <li>{breadcrumb.group}</li>
              {breadcrumb.label === title
                ? <li aria-current="page">{breadcrumb.label}</li>
                : <><li><Link href={breadcrumb.href} prefetch={false}>{breadcrumb.label}</Link></li><li aria-current="page">{title}</li></>}
            </ol>
          </nav>
        ) : <Link href={backHref} className="erp-back" prefetch={false}>← {backLabel}</Link>}
        <div className="lk-title"><span aria-hidden="true"><ErpIcon name={breadcrumb?.icon ?? 'home'} size={34}/></span><div><h1>{title}</h1><p>{subtitle}</p></div></div>
      </div>
      <div className="erp-module-user">
        <div className="erp-user-dot" aria-hidden="true">{initials(email)}</div>
        <span><strong>{email ?? 'Minha conta'}</strong><small>{shell?.identity?.companyName ?? 'Thor Gestão'}</small></span>
        <form action={logout}><button className="erp-ghost" type="submit">Sair</button></form>
      </div>
    </header>
    {children}
  </section>;
}
