'use client';

import { useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';

/**
 * Peças da tela de lista do ThorGestão (modelo do Contas a Receber):
 * indicadores coloridos, barra de filtros, tabela com totais e paginação.
 * Os estilos estão em src/app/screens.css (classes `lk-`).
 */

export type KitIconName = 'coins' | 'check' | 'clock' | 'calendar' | 'funnel' | 'refresh' | 'plus' | 'eye' | 'pencil' | 'dots' | 'bars' | 'loupe' | 'people' | 'box' | 'tag' | 'layers' | 'stop' | 'wallet' | 'download' | 'printer' | 'down';

const icons: Record<KitIconName, ReactElement> = {
  coins: <><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 7.6c0 1.7 3.6 3 8 3s8-1.3 8-3V10c0 1.7-3.6 3-8 3s-8-1.3-8-3z"/><path d="M4 12.6c0 1.7 3.6 3 8 3s8-1.3 8-3V15c0 1.7-3.6 3-8 3s-8-1.3-8-3z"/><path d="M4 17.6c0 1.7 3.6 3 8 3s8-1.3 8-3V19c0 1.7-3.6 3-8 3s-8-1.3-8-3z"/></>,
  check: <path fillRule="evenodd" d="M12 1.5a10.5 10.5 0 1 0 0 21 10.5 10.5 0 0 0 0-21zm5.7 7.9-6.6 7a1.3 1.3 0 0 1-1.9 0l-3-3.1 1.9-1.8 2 2.1 5.7-6z"/>,
  clock: <path fillRule="evenodd" d="M12 1.5a10.5 10.5 0 1 0 0 21 10.5 10.5 0 0 0 0-21zm0 2.6a7.9 7.9 0 1 1 0 15.8 7.9 7.9 0 0 1 0-15.8zM10.8 6.5v6.1l4.3 2.6 1.2-2-3.1-1.9V6.5z"/>,
  calendar: <path fillRule="evenodd" d="M6 1.8h2.4V4h7.2V1.8H18V4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2zM4.4 9.4v10.2h15.2V9.4zM7 11.4h2.4v2.2H7zm3.8 0h2.4v2.2h-2.4zm3.8 0H17v2.2h-2.4zM7 15.4h2.4v2.2H7zm3.8 0h2.4v2.2h-2.4zm3.8 0H17v2.2h-2.4z"/>,
  funnel: <path d="M2.5 3.5h19l-7.3 8.7v6.3l-4.4 2.5v-8.8z"/>,
  refresh: <path d="M12 4a8 8 0 0 1 6.3 3.1L21 4.5V12h-7.5l2.9-2.9A5.2 5.2 0 0 0 6.9 11H4.1A8 8 0 0 1 12 4zm0 16a8 8 0 0 1-6.3-3.1L3 19.5V12h7.5l-2.9 2.9a5.2 5.2 0 0 0 9.5-1.9h2.8A8 8 0 0 1 12 20z"/>,
  plus: <path d="M10.4 4h3.2v6.4H20v3.2h-6.4V20h-3.2v-6.4H4v-3.2h6.4z"/>,
  eye: <path fillRule="evenodd" d="M12 4.5c5 0 9 3.4 11 7.5-2 4.1-6 7.5-11 7.5S3 16.100 1 12c2-4.100 6-7.500 11-7.500zm0 2.700a4.800 4.800 0 1 0 0 9.600 4.800 4.800 0 0 0 0-9.600zm0 2.400a2.400 2.400 0 1 1 0 4.800 2.400 2.400 0 0 1 0-4.800z"/>,
  pencil: <path d="m15.800 3.800 4.400 4.400L8.400 20 3 21l1-5.400zM17.200 2.400a1.600 1.600 0 0 1 2.300 0l2.100 2.100a1.600 1.600 0 0 1 0 2.300l-.6.600-4.400-4.400z"/>,
  dots: <><circle cx="12" cy="4.500" r="2.100"/><circle cx="12" cy="12" r="2.100"/><circle cx="12" cy="19.500" r="2.100"/></>,
  bars: <path d="M3 12h4.500v9H3zM9.750 3h4.500v18h-4.500zM16.500 8H21v13h-4.500z"/>,
  loupe: <path fillRule="evenodd" d="M10.500 2.500a8 8 0 0 1 6.300 12.900l5 5-1.800 1.800-5-5A8 8 0 1 1 10.500 2.500zm0 2.500a5.500 5.500 0 1 0 0 11 5.500 5.500 0 0 0 0-11z"/>,
  people: <><circle cx="9" cy="7.500" r="4"/><path d="M1.500 20.500c0-4.200 3.300-7 7.500-7s7.500 2.800 7.500 7z"/><path d="M15.500 3.700a4 4 0 0 1 0 7.600 6 6 0 0 0 0-7.600zM17.300 13.700c3 .6 5.200 3.100 5.200 6.800h-4c0-2.800-.300-4.900-1.200-6.800z"/></>,
  box: <path d="m12 1.800 9 4.700-9 4.700-9-4.700zM2.500 8.300l8.400 4.400v9.500l-8.400-4.500zM21.500 8.300v9.400l-8.400 4.500v-9.500z"/>,
  tag: <path fillRule="evenodd" d="M2.500 2.500h9.300l9.700 9.700a2 2 0 0 1 0 2.800l-6.500 6.500a2 2 0 0 1-2.800 0l-9.700-9.700zM7 5.200a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600z"/>,
  layers: <path d="m12 2 10 5-10 5L2 7zM4.300 10.700 12 14.600l7.700-3.900L22 12l-10 5-10-5zM4.300 15.700l7.700 3.900 7.700-3.900L22 17l-10 5-10-5z"/>,
  stop: <path fillRule="evenodd" d="M12 1.500a10.500 10.500 0 1 0 0 21 10.500 10.500 0 0 0 0-21zM6.500 10.500h11v3h-11z"/>,
  wallet: <path fillRule="evenodd" d="M4.500 4H18a2 2 0 0 1 2 2v1H5a.8.8 0 0 0 0 1.600h15a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H4.500A2.500 2.500 0 0 1 2 17.500v-11A2.500 2.500 0 0 1 4.500 4zM17.500 12.700a1.600 1.600 0 1 0 0 3.200 1.600 1.600 0 0 0 0-3.200z"/>,
  download: <path d="M10.500 3h3v8h4L12 16.800 6.500 11h4zM4 18.500h16V21H4z"/>,
  printer: <path fillRule="evenodd" d="M6 2.500h12V7H6zM4 8.500h16a2 2 0 0 1 2 2V17h-4v4.500H6V17H2v-6.500a2 2 0 0 1 2-2zM8 14.500v5h8v-5z"/>,
  down: <path d="m5.500 8 6.500 6.500L18.500 8l2 2L12 18.500 3.500 10z"/>,
};

export function KitIcon({ name, size = 18 }: { name: KitIconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">{icons[name]}</svg>;
}

export type KpiTone = 'blue' | 'green' | 'orange' | 'purple';
export type KpiItem = { label: string; value: ReactNode; hint?: string; icon: KitIconName; tone: KpiTone };

export function KpiCards({ items, label = 'Resumo' }: { items: KpiItem[]; label?: string }) {
  return <section className={items.length === 4 ? 'lk-tiles' : 'lk-tiles lk-fit'} aria-label={label}>
    {items.map(item => <article key={item.label} className={`lk-tile lk-${item.tone}`}>
      <KitIcon name={item.icon} size={46}/>
      <div><span>{item.label}</span><strong>{item.value}</strong>{item.hint && <small>{item.hint}</small>}</div>
    </article>)}
  </section>;
}

export type StateTone = 'ok' | 'warn' | 'bad' | 'info' | 'off';
export function StatePill({ tone, children }: { tone: StateTone; children: ReactNode }) {
  return <span className={`lk-state lk-state-${tone}`}><i aria-hidden="true"/><b>{children}</b></span>;
}

const SIZES = [10, 25, 50, 100];

/** Paginação no navegador; a página é corrigida quando a lista encolhe. */
export function usePaging<T>(rows: T[]) {
  const [wanted, setPage] = useState(1);
  const [size, setSizeState] = useState(SIZES[0]);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(wanted, pages);
  const visible = useMemo(() => rows.slice((page - 1) * size, page * size), [rows, page, size]);
  return { page, pages, size, visible, setPage, setSize: (next: number) => { setSizeState(next); setPage(1); } };
}

/** Páginas mostradas: até cinco em volta da atual. */
export function pageWindow(page: number, pages: number) {
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  return Array.from({ length: Math.min(5, pages) }, (_, index) => start + index);
}

export function Pager({ page, pages, size, onPage, onSize, busy = false }: { page: number; pages: number; size: number; onPage: (page: number) => void; onSize?: (size: number) => void; busy?: boolean }) {
  const shown = pageWindow(page, pages);
  return <nav className="lk-pager" aria-label="Paginação">
    <div>
      <button type="button" disabled={busy || page === 1} onClick={() => onPage(1)} aria-label="Primeira página">«</button>
      <button type="button" disabled={busy || page === 1} onClick={() => onPage(page - 1)} aria-label="Página anterior">‹</button>
      {shown.map(n => <button type="button" key={n} disabled={busy} className={n === page ? 'lk-on' : ''} aria-current={n === page ? 'page' : undefined} onClick={() => onPage(n)}>{n}</button>)}
      {shown[shown.length - 1] < pages && <span>…</span>}
      <button type="button" disabled={busy || page === pages} onClick={() => onPage(page + 1)} aria-label="Próxima página">›</button>
      <button type="button" disabled={busy || page === pages} onClick={() => onPage(pages)} aria-label="Última página">»</button>
    </div>
    {onSize && <label>Itens por página:<select value={size} onChange={e => onSize(Number(e.target.value))}>{SIZES.map(n => <option key={n} value={n}>{n}</option>)}</select></label>}
  </nav>;
}

export type RowMenuItem = { label: string; onSelect: () => void; danger?: boolean };

/** Botão ⋮ da linha. O menu é fixo na tela para não ser cortado pela tabela. */
export function RowMenu({ items, label }: { items: RowMenuItem[]; label: string }) {
  const [spot, setSpot] = useState<{ top: number; right: number } | null>(null);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!spot) return;
    const close = () => setSpot(null);
    const outside = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [spot]);
  if (!items.length) return <span className="lk-act lk-act-none" aria-hidden="true"><KitIcon name="dots"/></span>;
  return <span ref={box} className="lk-more">
    <button type="button" className="lk-act" aria-haspopup="menu" aria-expanded={!!spot} aria-label={label} title="Mais ações" onClick={e => {
      const rect = e.currentTarget.getBoundingClientRect();
      const height = items.length * 40 + 12;
      setSpot(current => current ? null : { top: rect.bottom + height > window.innerHeight ? rect.top - height - 4 : rect.bottom + 4, right: document.documentElement.clientWidth - rect.right });
    }}><KitIcon name="dots"/></button>
    {spot && <span className="lk-pop" role="menu" style={spot}>{items.map(item => <button type="button" role="menuitem" key={item.label} className={item.danger ? 'lk-bad' : ''} onClick={() => { setSpot(null); item.onSelect(); }}>{item.label}</button>)}</span>}
  </span>;
}

export function ActButton({ icon, label, onClick, disabled }: { icon: KitIconName; label: string; onClick: () => void; disabled?: boolean }) {
  return <button type="button" className="lk-act" aria-label={label} title={label} onClick={onClick} disabled={disabled}><KitIcon name={icon} size={20}/></button>;
}

/** Rodapé azul com a quantidade e os totais da consulta. */
export function TotalsBar({ count, noun = 'registros', selected, totals }: { count: number; noun?: string; selected?: string; totals: Array<{ label: string; value: string; tone: 'blue' | 'green' | 'purple' }> }) {
  return <footer className="lk-totals">
    <b><KitIcon name="bars" size={24}/>Totais</b>
    <span role="status">Quantidade de {noun} encontrados: <strong>{count}</strong>{selected && <em>{selected}</em>}</span>
    <div>{totals.map(t => <p key={t.label} className={`lk-sum-${t.tone}`}><strong>{t.value}</strong><small>{t.label}</small></p>)}</div>
  </footer>;
}

/** Data de hoje no fuso da operação, no formato aaaa-mm-dd. */
export const businessToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Fortaleza' }).format(new Date());
export const plain = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
