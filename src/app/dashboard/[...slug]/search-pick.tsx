'use client';

import { useEffect, useId, useRef, useState } from 'react';
import styles from './search-pick.module.css';

type Row = Record<string, unknown>;
export type Option = { id: string; title: string; detail: string; row: Row };
type State = { query: string; options: Option[]; failed: boolean } | null;

/** Campo que pesquisa enquanto a pessoa digita. Setas e Enter escolhem; leitor de código de barras também serve. */
export function SearchPick({ label, placeholder, picked, search, toOption, onPick, onClear }: {
  label: string; placeholder: string; picked: { title: string; detail?: string } | null;
  search: (q: string) => Promise<{ ok: boolean; data: Row[] }>; toOption: (row: Row) => Option;
  onPick: (option: Option) => void; onClear: () => void;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [found, setFound] = useState<State>(null);
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const enter = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const refocus = useRef(false);
  const latest = useRef({ search, toOption, onPick });
  useEffect(() => { latest.current = { search, toOption, onPick }; });
  useEffect(() => { if (!picked && refocus.current) { refocus.current = false; input.current?.focus(); } }, [picked]);

  const query = text.trim();
  useEffect(() => {
    if (!query) return;
    let live = true;
    const timer = window.setTimeout(async () => {
      const r = await latest.current.search(query).catch(() => ({ ok: false, data: [] as Row[] }));
      if (!live) return;
      const options = r.data.map(latest.current.toOption);
      if (enter.current && options.length) { enter.current = false; choose(options[0]); return; }
      enter.current = false;
      setFound({ query, options, failed: !r.ok }); setActive(0);
    }, 250);
    return () => { live = false; window.clearTimeout(timer); };
  }, [query]);

  function choose(o: Option) { setText(''); setFound(null); setOpen(false); latest.current.onPick(o); }

  if (picked) return <div className={styles.pick}><span className={styles.label}>{label}</span><div className={styles.chosen}><span><b>{picked.title}</b>{picked.detail && <small>{picked.detail}</small>}</span><button type="button" onClick={() => { refocus.current = true; onClear(); }}>Trocar</button></div></div>;

  const fresh = found?.query === query ? found : null;
  const show = open && Boolean(query);
  const options = fresh?.options ?? [];
  return <div className={styles.pick}>
    <label className={styles.label} htmlFor={id}>{label}</label>
    <input ref={input} id={id} value={text} placeholder={placeholder} autoComplete="off" role="combobox" aria-expanded={show} aria-controls={`${id}-l`} aria-autocomplete="list" aria-activedescendant={show && options[active] ? `${id}-${active}` : undefined}
      onChange={e => { enter.current = false; setText(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
      onKeyDown={e => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); if (options.length) setActive(a => (a + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length); }
        else if (e.key === 'Enter' && query) { e.preventDefault(); if (fresh) { if (options[active]) choose(options[active]); } else enter.current = true; }
        else if (e.key === 'Escape') setOpen(false);
      }} />
    {show && <div className={styles.list} id={`${id}-l`} role="listbox" aria-label={label}>
      {!fresh && <p role="status">Pesquisando...</p>}
      {fresh && !options.length && <p role="status">{fresh.failed ? 'Não foi possível pesquisar. Tente de novo.' : 'Nada encontrado.'}</p>}
      {options.map((o, i) => <div key={o.id} id={`${id}-${i}`} role="option" aria-selected={i === active} className={i === active ? styles.on : ''} onMouseEnter={() => setActive(i)} onMouseDown={e => { e.preventDefault(); choose(o); }}><b>{o.title}</b><small>{o.detail}</small></div>)}
    </div>}
  </div>;
}
