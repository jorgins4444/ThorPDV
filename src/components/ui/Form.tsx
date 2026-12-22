import type { FormHTMLAttributes, ReactNode } from 'react';

export type FormGridProps = FormHTMLAttributes<HTMLFormElement> & {
  /** Adiciona o espaçamento interno usado dentro de um Card. */
  padded?: boolean;
};

/** Formulário em grade (`erp-form-grid`). */
export function FormGrid({ padded = false, className, ...rest }: FormGridProps) {
  return <form {...rest} className={['erp-form-grid', padded && 'erp-advanced-form', className].filter(Boolean).join(' ')} />;
}

export type FieldProps = {
  label: ReactNode;
  /** Ocupa a linha inteira da grade. */
  wide?: boolean;
  hint?: ReactNode;
  children: ReactNode;
};

/** Rótulo + campo. Coloque o <input>/<select> como filho. */
export function Field({ label, wide = false, hint, children }: FieldProps) {
  return (
    <label className={wide ? 'wide' : undefined}>
      {label}
      {children}
      {hint != null && <small>{hint}</small>}
    </label>
  );
}
