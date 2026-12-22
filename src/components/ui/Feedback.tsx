import type { ReactNode } from 'react';
import styles from './ui.module.css';

const TONE_CLASS = {
  success: '',
  danger: `danger ${styles.toneDanger}`,
  warning: styles.toneWarning,
  info: styles.toneInfo,
  neutral: styles.toneNeutral,
} as const;

export type StatusTone = keyof typeof TONE_CLASS;

/** Etiqueta de status (`erp-pill`). Verde por padrão. */
export function StatusBadge({ tone = 'success', children }: { tone?: StatusTone; children: ReactNode }) {
  return <span className={['erp-pill', TONE_CLASS[tone]].filter(Boolean).join(' ')}>{children}</span>;
}

/** Mensagem de retorno de uma ação (`erp-message`). Não renderiza nada se vazia. */
export function Message({ children }: { children?: ReactNode }) {
  if (children == null || children === '' || children === false) return null;
  return <p className="erp-message" role="status">{children}</p>;
}

/** Estado vazio de uma seção inteira, com ação opcional. */
export function EmptyState({ title, description, action }: { title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className={styles.empty}>
      <strong>{title}</strong>
      {description != null && <p>{description}</p>}
      {action}
    </div>
  );
}
