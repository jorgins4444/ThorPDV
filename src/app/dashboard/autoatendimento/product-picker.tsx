'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { money } from '@/lib/totem/rules';
import { selfServiceProductIds, selfServiceProducts, selfServiceProductsSet } from './actions';
import styles from './self-service.module.css';

type Show = 'all' | 'on' | 'off' | 'blocked';
type Product = { id: string; code: number | null; sku: string | null; name: string; group: string | null; price: number; allowed: boolean; blocked: 'age' | 'weighable' | 'fractioned' | null };
type Filter = { search: string; show: Show; group: string };
const PAGE = 20;
const SHOW: [Show, string][] = [['all', 'Todos'], ['on', 'No totem'], ['off', 'Fora do totem'], ['blocked', 'Liberados que não aparecem']];
const REASON = { age: 'controle de idade', weighable: 'pesável', fractioned: 'fracionado' };

/** Lista para liberar ou retirar produtos do totem. Grava a mesma marcação do cadastro de produtos. */
export function ProductPicker({ explain, onChanged }: { explain: (code: unknown) => string; onChanged: () => void }) {
  const [filter, setFilter] = useState<Filter>({ search: '', show: 'all', group: '' });
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<Product[] | null>(null);
  const [total, setTotal] = useState(0);
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const last = useRef(0);

  const load = useCallback(async (f: Filter, p: number) => {
    const turn = ++last.current;
    const r = await selfServiceProducts(f.search, f.show, f.group, PAGE, p * PAGE).catch(() => null);
    if (turn !== last.current) return; // chegou depois de uma pesquisa mais nova
    if (!r?.ok) { setRows([]); setTotal(0); setNote({ ok: false, text: explain(r?.error) }); return; }
    const found = Number(r.total);
    if (p > 0 && p * PAGE >= found) { setPage(Math.max(Math.ceil(found / PAGE) - 1, 0)); return; }
    setRows(r.data as Product[]); setTotal(found); setGroups(r.groups as { id: string; name: string }[]);
  }, [explain]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(filter, page), 250);
    return () => window.clearTimeout(timer);
  }, [load, filter, page]);

  const change = (next: Partial<Filter>) => { setFilter(f => ({ ...f, ...next })); setPage(0); setPicked(new Set()); setNote(null); };
  const toggle = (ids: string[], on: boolean) => setPicked(s => { const n = new Set(s); for (const id of ids) if (on) n.add(id); else n.delete(id); return n; });

  async function apply(ids: string[], allow: boolean) {
    setBusy(true); setNote(null);
    const r = await selfServiceProductsSet(ids, allow).catch(() => null);
    setBusy(false);
    if (!r?.ok) { setNote({ ok: false, text: explain(r?.error) }); return; }
    const n = Number(r.selected); const blocked = Number(r.blocked);
    setNote({ ok: true, text: `${n} ${n === 1 ? 'produto' : 'produtos'} ${allow ? (n === 1 ? 'liberado' : 'liberados') : (n === 1 ? 'retirado' : 'retirados')}. Os totens atualizam em até um minuto.${blocked ? ` ${blocked} não aparece(m) no totem: pesável, fracionado ou com controle de idade.` : ''}` });
    setPicked(new Set()); await load(filter, page); onChanged();
  }
  async function pickAll() {
    setBusy(true);
    const r = await selfServiceProductIds(filter.search, filter.show, filter.group).catch(() => null);
    setBusy(false);
    if (!r?.ok) { setNote({ ok: false, text: explain(r?.error) }); return; }
    setPicked(new Set(r.ids as string[]));
  }

  const pages = Math.max(Math.ceil(total / PAGE), 1);
  const wholePage = Boolean(rows?.length) && rows!.every(p => picked.has(p.id));

  return <>
    <div className={styles.filters}>
      <input value={filter.search} onChange={e => change({ search: e.target.value })} placeholder="Nome, código, SKU ou código de barras" aria-label="Pesquisar produto" />
      <select value={filter.group} onChange={e => change({ group: e.target.value })} aria-label="Grupo"><option value="">Todos os grupos</option>{groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
      <select value={filter.show} onChange={e => change({ show: e.target.value as Show })} aria-label="Situação no totem">{SHOW.map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select>
    </div>
    {note && <p className={note.ok ? styles.good : styles.bad} role={note.ok ? 'status' : 'alert'}>{note.text}</p>}
    {picked.size > 0 && <div className={styles.picked}><b>{picked.size} {picked.size === 1 ? 'selecionado' : 'selecionados'}</b>
      {total > picked.size && <button type="button" className={styles.link} disabled={busy} onClick={() => void pickAll()}>Selecionar os {total} da pesquisa</button>}
      <button type="button" className={styles.link} disabled={busy} onClick={() => setPicked(new Set())}>Limpar</button>
      <span />
      <button type="button" className={styles.link} disabled={busy} onClick={() => void apply([...picked], false)}>Retirar do totem</button>
      <button type="button" className={styles.main} disabled={busy} onClick={() => void apply([...picked], true)}>Liberar no totem</button></div>}
    {!rows ? <p className={styles.soft}>Carregando produtos...</p> : !rows.length ? <p className={styles.soft}>Nenhum produto encontrado.</p> : <div className={`${styles.scroll} ${styles.list}`}><table>
      <thead><tr><th><input type="checkbox" checked={wholePage} onChange={e => toggle(rows.map(p => p.id), e.target.checked)} aria-label="Selecionar esta página" /></th><th>Código</th><th>Produto</th><th>Grupo</th><th>Preço</th><th>No totem</th></tr></thead>
      <tbody>{rows.map(p => <tr key={p.id}>
        <td><input type="checkbox" checked={picked.has(p.id)} onChange={e => toggle([p.id], e.target.checked)} aria-label={`Selecionar ${p.name}`} /></td>
        <td>{p.code ?? p.sku ?? '—'}</td><td className={styles.wide}><b>{p.name}</b></td><td>{p.group ?? '—'}</td><td>{money(p.price)}</td>
        <td><button type="button" role="switch" aria-checked={p.allowed} aria-label={`${p.name} no totem`} className={styles.flip} disabled={busy} onClick={() => void apply([p.id], !p.allowed)}><i /></button>{p.allowed && p.blocked && <small>Não aparece: {REASON[p.blocked]}</small>}</td>
      </tr>)}</tbody></table></div>}
    {total > PAGE && <div className={styles.pager}><button type="button" className={styles.link} disabled={page === 0} onClick={() => setPage(p => p - 1)}>Anterior</button><span>Página {page + 1} de {pages} · {total} produtos</span><button type="button" className={styles.link} disabled={page + 1 >= pages} onClick={() => setPage(p => p + 1)}>Próxima</button></div>}
  </>;
}
