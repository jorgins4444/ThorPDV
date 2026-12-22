import type { ReactNode } from 'react';

/** Linha de indicadores (`erp-module-kpis`). */
export function KpiGrid({ children }: { children: ReactNode }) {
  return <div className="erp-module-kpis">{children}</div>;
}

/** Um indicador: rótulo, valor e observação. */
export function KpiCard({ label, value, hint }: { label: ReactNode; value: ReactNode; hint?: ReactNode }) {
  return (
    <article>
      <span>{label}</span>
      <strong>{value}</strong>
      {hint != null && <small>{hint}</small>}
    </article>
  );
}

/** Barra de filtros e ações acima de uma tabela (`erp-module-toolbar`). */
export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="erp-module-toolbar">{children}</div>;
}
