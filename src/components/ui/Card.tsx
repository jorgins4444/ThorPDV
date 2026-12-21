import type { ReactNode } from 'react';

export type CardProps = {
  title?: ReactNode;
  description?: ReactNode;
  /** Botões à direita do título. */
  actions?: ReactNode;
  className?: string;
  children?: ReactNode;
};

/** Bloco branco do shell (`erp-module-card`) com cabeçalho opcional. */
export function Card({ title, description, actions, className, children }: CardProps) {
  const hasHead = title != null || description != null || actions != null;
  return (
    <section className={['erp-module-card', className].filter(Boolean).join(' ')}>
      {hasHead && (
        actions != null ? (
          <div className="erp-advanced-head" style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--space-3)', alignItems: 'flex-start' }}>
            <div>
              {title != null && <h2>{title}</h2>}
              {description != null && <p>{description}</p>}
            </div>
            {actions}
          </div>
        ) : (
          // Sem ações, mantém exatamente a marcação antiga (h2 e p direto no cabeçalho).
          <div className="erp-advanced-head">
            {title != null && <h2>{title}</h2>}
            {description != null && <p>{description}</p>}
          </div>
        )
      )}
      {children}
    </section>
  );
}
