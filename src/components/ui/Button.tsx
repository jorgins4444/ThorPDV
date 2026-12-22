import type { ButtonHTMLAttributes } from 'react';

const VARIANT_CLASS = { primary: 'erp-primary', ghost: 'erp-ghost', danger: 'erp-danger-btn' } as const;

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof VARIANT_CLASS;
  /** Mostra este texto e desabilita o botão enquanto true. */
  loading?: boolean;
  loadingLabel?: string;
};

/** Botão padrão. `type` é "button" por padrão; use type="submit" em formulários. */
export function Button({ variant = 'primary', loading = false, loadingLabel = 'Salvando...', type = 'button', className, disabled, children, ...rest }: ButtonProps) {
  return (
    <button {...rest} type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={[VARIANT_CLASS[variant], className].filter(Boolean).join(' ')}>
      {loading ? loadingLabel : children}
    </button>
  );
}
