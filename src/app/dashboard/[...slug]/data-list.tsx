'use client';

import { useState, type ReactNode } from 'react';
import { KitIcon, Pager, TotalsBar, plain, usePaging } from './list-kit';

/**
 * Tela de lista pronta, no modelo do Contas a Receber: barra de filtros com pesquisa,
 * tabela, totais e paginação. As peças avulsas estão em list-kit.tsx.
 */
export type ListColumn<T> = { header: string; cell: (row: T) => ReactNode; align?: 'right' | 'center' };
type Total = { label: string; value: string; tone: 'blue' | 'green' | 'purple' };

export function DataList<T>({ rows, columns, rowKey, find, hint = 'Pesquisar...', query, onQuery, onQueryEnter, filters, buttons, noun = 'registros', totals = [], empty, acts, onOpen, busy = false, printAll = false, label }: {
  rows: T[];
  columns: ListColumn<T>[];
  rowKey: (row: T, index: number) => string;
  /** Texto pesquisado na própria tela. Sem ele e sem `onQuery`, a pesquisa não aparece. */
  find?: (row: T) => string;
  hint?: string;
  /** Pesquisa feita no servidor: quem usa controla o texto e dispara com Enter. */
  query?: string;
  onQuery?: (value: string) => void;
  onQueryEnter?: () => void;
  filters?: ReactNode;
  buttons?: ReactNode;
  noun?: string;
  totals?: Total[] | ((shown: T[]) => Total[]);
  empty: string;
  acts?: (row: T) => ReactNode;
  onOpen?: (row: T) => void;
  busy?: boolean;
  /** Imprime todas as linhas, e não só a página aberta (relatórios). */
  printAll?: boolean;
  label: string;
}) {
  const [typed, setTyped] = useState('');
  const words = find ? plain(typed).split(/\s+/).filter(Boolean) : [];
  const shown = find && words.length ? rows.filter(row => { const base = plain(find(row)); return words.every(word => base.includes(word)); }) : rows;
  const paging = usePaging(shown);
  const first = (paging.page - 1) * paging.size;
  const drawn = printAll ? shown : paging.visible;
  const searchable = !!find || !!onQuery;
  const sideOf = (align?: 'right' | 'center') => align === 'right' ? 'lk-n' : align === 'center' ? 'lk-c' : undefined;

  return <>
    {(searchable || filters || buttons) && <section className="lk-bar" aria-label={`Filtros de ${label}`}>
      {filters}
      {searchable && <label className="lk-find"><KitIcon name="loupe"/><input aria-label={hint} placeholder={hint} value={onQuery ? query ?? '' : typed} onChange={e => { if (onQuery) onQuery(e.target.value); else setTyped(e.target.value); paging.setPage(1); }} onKeyDown={e => { if (e.key === 'Enter' && onQueryEnter) { e.preventDefault(); onQueryEnter(); } }}/></label>}
      {buttons && <div className="lk-end">{buttons}</div>}
    </section>}
    <section className="lk-box" aria-busy={busy} aria-label={label}>
      <div className="lk-scroll"><table className="lk-grid">
        <thead><tr>{columns.map((c, i) => <th key={i} className={sideOf(c.align)}>{c.header}</th>)}{acts && <th className="lk-c lk-line">Ações</th>}</tr></thead>
        <tbody>
          {shown.length === 0 && <tr><td colSpan={columns.length + (acts ? 1 : 0)} className="lk-none"><b>{empty}</b></td></tr>}
          {drawn.map((row, index) => <tr key={rowKey(row, index)} className={printAll && (index < first || index >= first + paging.size) ? 'lk-later' : undefined} onDoubleClick={onOpen ? () => onOpen(row) : undefined}>
            {columns.map((c, i) => <td key={i} className={sideOf(c.align)}>{c.cell(row)}</td>)}
            {acts && <td className="lk-c lk-line"><div className="lk-acts">{acts(row)}</div></td>}
          </tr>)}
        </tbody>
      </table></div>
      <TotalsBar count={shown.length} noun={noun} totals={typeof totals === 'function' ? totals(shown) : totals}/>
    </section>
    <Pager page={paging.page} pages={paging.pages} size={paging.size} onPage={paging.setPage} onSize={paging.setSize}/>
  </>;
}

const failure = /n[ãa]o (foi|p[ôo]de|h[áa]|é)|falh|inv[áa]lid|erro|^(informe|selecione|adicione)|obrigat[óo]ri|deve |maior que/i;

/** Aviso no topo da lista; vermelho quando o texto relata um problema. */
export function Notice({ text, onClose }: { text: string; onClose: () => void }) {
  if (!text) return null;
  const bad = failure.test(text);
  return <div className={bad ? 'lk-alert' : 'lk-note'} role={bad ? 'alert' : 'status'}><span>{text}</span><button type="button" onClick={onClose} aria-label="Fechar aviso">×</button></div>;
}

/** Cartão do formulário, aberto por um botão da lista. */
export function FormCard({ title, hint, onClose, children }: { title: string; hint?: string; onClose: () => void; children: ReactNode }) {
  return <section className="lk-sheet" aria-label={title}>
    <header><div><h2>{title}</h2>{hint && <p>{hint}</p>}</div><button type="button" className="lk-plain" onClick={onClose}>Voltar para a lista</button></header>
    {children}
  </section>;
}
