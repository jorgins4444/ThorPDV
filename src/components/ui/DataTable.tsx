import type { Key, ReactNode } from 'react';

export type Column<T> = {
  key: string;
  header: ReactNode;
  /** Conteúdo da célula; sem render, mostra row[key] como texto. */
  render?: (row: T, index: number) => ReactNode;
  className?: string;
};

export type DataTableProps<T> = {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => Key;
  emptyMessage?: ReactNode;
  className?: string;
};

/** Tabela padrão (`erp-data-table`) com rolagem horizontal e linha de vazio. */
export function DataTable<T>({ columns, rows, rowKey, emptyMessage = 'Nenhum registro encontrado.', className }: DataTableProps<T>) {
  return (
    <div className="erp-table-scroll">
      <table className={['erp-data-table', className].filter(Boolean).join(' ')}>
        <thead>
          <tr>{columns.map(column => <th key={column.key} className={column.className}>{column.header}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td className="erp-empty" colSpan={columns.length}>{emptyMessage}</td></tr>
          ) : rows.map((row, index) => (
            <tr key={rowKey(row, index)}>
              {columns.map(column => (
                <td key={column.key} className={column.className}>
                  {column.render ? column.render(row, index) : String((row as Record<string, unknown>)[column.key] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
