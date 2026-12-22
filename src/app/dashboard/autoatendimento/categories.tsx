'use client';
/* eslint-disable @next/next/no-img-element -- fotos das categorias e dos produtos */

import { useEffect, useState } from 'react';
import { photoOf } from '../../totem/number-pad';
import { money, type TotemProduct } from '@/lib/totem/rules';
import { CATEGORY_ICONS, CATEGORY_IDEAS, imagePath, type TotemCategory } from '@/lib/totem/self-service';
import { selfServiceCategoryDelete, selfServiceCategorySave, selfServiceCategorySort, selfServiceProducts } from './actions';
import { Panel, Tick } from './manager';
import { Mark } from './marks';
import { ProductPicker } from './product-picker';
import { explain, shrink, type Data, type Run } from './shared';
import css from './manager.module.css';
import old from './self-service.module.css';

const COLORS: [string, string][] = [['green', 'Verde'], ['blue', 'Azul'], ['purple', 'Lilás'], ['amber', 'Amarelo'], ['teal', 'Água'], ['red', 'Vermelho']];
const Thumb = ({ c }: { c: Pick<TotemCategory, 'icon' | 'image_id'> }) => <i className={css.thumb}>{c.image_id ? <img src={imagePath(c.image_id)} alt="" /> : c.icon}</i>;
const NEW = 'nova';

/** Quadro do Início: categorias e uma prévia do que há em cada aba. */
export function CategoriesPanel({ data, onOpen }: { data: Data; onOpen: (id: string) => void }) {
  const all = data.categories ?? [];
  const own = all.filter(c => c.kind === 'normal');
  const first = own[0]; const offers = all.find(c => c.kind === 'offers'); const featured = all.find(c => c.kind === 'featured');
  const [tab, setTab] = useState('');
  const tabs = [['', 'Categorias'], ...(first ? [[first.id, first.name]] : []), ...(offers ? [[offers.id, offers.name]] : []), ...(featured ? [[featured.id, 'Produtos em Destaque']] : [])];
  const open = all.find(c => c.id === tab);
  return <Panel mark="box" title="Produtos e Categorias">
    <div className={css.tabs} role="tablist">{tabs.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id || (!open && !id)} onClick={() => setTab(id)}>{label}</button>)}</div>
    <div className={css.shelfBox}>
      {open ? <Inside key={`${open.id}${open.product_count}`} category={open} /> : own.length ? <div className={css.stack}>{own.map(c => <button key={c.id} type="button" className={css.bar} data-tone={c.color} onClick={() => onOpen(c.id)}><Thumb c={c} /><b>{c.name}</b>{c.active === false && <small>Escondida</small>}<Mark name="next" size={20} /></button>)}</div>
        : <p className={css.empty}>Nenhuma categoria criada ainda. Enquanto isso, o totem mostra os grupos do cadastro de produtos.</p>}
      <div className={css.tip}><p><Mark name="info" size={34} />{open ? `${open.product_count ?? 0} ${open.product_count === 1 ? 'produto aparece' : 'produtos aparecem'} em ${open.name}.` : 'Gerencie as categorias que serão exibidas no totem.'}</p>
        <button type="button" className={css.blue} disabled={!data.manager} onClick={() => onOpen(open ? open.id : NEW)}><Mark name="plus" size={20} />{open ? 'Escolher Produtos' : 'Adicionar Categoria'}</button></div>
    </div>
  </Panel>;
}

function Inside({ category }: { category: TotemCategory }) {
  const [rows, setRows] = useState<(TotemProduct & { price: number })[] | null>(null);
  useEffect(() => {
    let alive = true;
    void selfServiceProducts('', 'in', '', 5, 0, category.id).catch(() => null).then(r => { if (alive) setRows((r?.ok ? r.data : []) as TotemProduct[]); });
    return () => { alive = false; };
  }, [category.id]);
  if (!rows) return <p className={css.empty}>Carregando...</p>;
  if (!rows.length) return <p className={css.empty}>Nenhum produto em {category.name} ainda.</p>;
  return <div className={css.stack}>{rows.map(p => <div key={p.id} className={css.bar} data-tone={category.color}><i className={css.thumb}>{photoOf(p) ? <img src={photoOf(p)} alt="" /> : category.icon}</i><b>{p.name}</b><span>{money(p.price)}</span></div>)}</div>;
}

type Draft = { id: string; name: string; icon: string; color: string; active: boolean; image_id: string | null; image?: string };
const draftOf = (c?: TotemCategory): Draft => c ? { id: c.id, name: c.name, icon: c.icon, color: c.color, active: c.active !== false, image_id: c.image_id } : { id: '', name: '', icon: '🛒', color: 'green', active: true, image_id: null };

export function CategoriesPage({ start, data, run, busy, onChanged }: { start: string; data: Data; run: Run; busy: boolean; onChanged: () => void }) {
  const all = data.categories ?? [];
  const [picked, setPicked] = useState(start || all.find(c => c.kind === 'normal')?.id || NEW);
  const current = all.find(c => c.id === picked);
  const [draft, setDraft] = useState<Draft>(() => draftOf(all.find(c => c.id === picked)));
  const [bad, setBad] = useState('');
  if (!data.manager) return null;
  const choose = (id: string) => { setPicked(id); setDraft(draftOf(all.find(c => c.id === id))); setBad(''); };
  const put = (next: Partial<Draft>) => setDraft(d => ({ ...d, ...next }));
  const move = (index: number, by: number) => { const ids = all.map(c => c.id); [ids[index], ids[index + by]] = [ids[index + by], ids[index]]; void run(() => selfServiceCategorySort(ids), 'Ordem salva.'); };
  async function photo(file: File | undefined) {
    if (!file) return;
    try { put({ image: await shrink(file) }); setBad(''); } catch { setBad(explain('invalid_image')); }
  }
  async function save() {
    const { id, name, icon, color, active, image } = draft;
    const r = await run(() => selfServiceCategorySave({ ...(id ? { id } : {}), name, icon, color, active, ...(image === undefined ? {} : { image }) }), id ? 'Categoria salva. Os totens atualizam em até um minuto.' : 'Categoria criada. Agora escolha os produtos dela.');
    if (r) { setPicked(String(r.id)); setDraft(d => ({ ...d, id: String(r.id), image: undefined, image_id: d.image === undefined ? d.image_id : null })); }
  }
  // Depois de salvar, a foto passa a ser a do banco.
  const stored = current?.image_id ?? draft.image_id;
  const shown = draft.image === undefined ? (stored ? imagePath(stored) : '') : draft.image;
  const fixed = current && current.kind !== 'normal';
  const ideas = CATEGORY_IDEAS.filter(([name]) => !all.some(c => c.name.toLowerCase() === name.toLowerCase()));

  return <div className={css.cats}>
    <Panel mark="list" title="Categorias do totem">
      <div className={css.stack}>{all.map((c, i) => <div key={c.id} className={css.bar} data-tone={c.color} data-on={c.id === picked || undefined}>
        <button type="button" className={css.pickRow} aria-current={c.id === picked || undefined} onClick={() => choose(c.id)}><Thumb c={c} /><span><b>{c.name}</b><small>{c.active === false ? 'Escondida' : `${c.product_count ?? 0} ${c.product_count === 1 ? 'produto' : 'produtos'}`}</small></span></button>
        <button type="button" className={css.arrow} disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`Subir ${c.name}`}><Mark name="up" size={16} /></button>
        <button type="button" className={css.arrow} disabled={busy || i === all.length - 1} onClick={() => move(i, 1)} aria-label={`Descer ${c.name}`}><Mark name="down" size={16} /></button></div>)}</div>
      <button type="button" className={css.blue} onClick={() => choose(NEW)}><Mark name="plus" size={20} />Adicionar Categoria</button>
      <p className={css.lead}>Categoria sem produto não aparece para o cliente. Produto liberado sem categoria aparece em &quot;Outros&quot;.</p>
    </Panel>

    <div className={css.pile}>
      <Panel mark="pencil" title={current ? current.name : 'Nova categoria'}><form className={css.edit} onSubmit={e => { e.preventDefault(); void save(); }}>
        {!current && ideas.length > 0 && <div className={css.ideas}><span>Sugestões:</span>{ideas.map(([name, icon, color]) => <button key={name} type="button" onClick={() => put({ name, icon, color })}>{icon} {name}</button>)}</div>}
        <div className={css.cover} data-tone={draft.color}>{shown ? <img src={shown} alt="Foto da categoria" /> : <i>{draft.icon}</i>}</div>
        <div className={css.opts}>
          <label className={css.which}>Nome da categoria<input className={css.entry} value={draft.name} maxLength={40} onChange={e => put({ name: e.target.value })} placeholder="Ex.: Hortifruti" /></label>
          <div className={css.ends}><label className={css.plain}>{shown ? 'Trocar foto' : 'Escolher foto'}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { void photo(e.target.files?.[0]); e.target.value = ''; }} /></label>{shown && <button type="button" className={css.plain} onClick={() => put({ image: '', image_id: null })}>Tirar foto</button>}</div>
          {!shown && <small>Sem foto, o totem usa a de um produto da categoria. Se nenhum tiver, usa o desenho.</small>}
          {bad && <p className={css.bad} role="alert">{bad}</p>}
          <Tick checked={draft.active} onChange={v => put({ active: v })}>Mostrar no totem</Tick>
        </div>
        <fieldset><legend>Desenho</legend><div className={css.signs}>{CATEGORY_ICONS.map(x => <button key={x} type="button" aria-pressed={draft.icon === x} onClick={() => put({ icon: x })}>{x}</button>)}</div></fieldset>
        <fieldset><legend>Cor</legend><div className={css.signs}>{COLORS.map(([c, label]) => <button key={c} type="button" className={css.color} data-tone={c} aria-pressed={draft.color === c} aria-label={label} title={label} onClick={() => put({ color: c })} />)}</div></fieldset>
        <div className={css.ends}>{current && !fixed && <button type="button" className={css.plain} disabled={busy} onClick={() => { if (window.confirm(`Apagar a categoria ${current.name}? Os produtos continuam no cadastro e no totem.`)) void run(() => selfServiceCategoryDelete(current.id), 'Categoria apagada.').then(r => { if (r) choose(NEW); }); }}>Apagar categoria</button>}
          <button className={css.blue} disabled={busy || !draft.name.trim()}><Mark name="save" size={21} />{current ? 'Salvar categoria' : 'Criar categoria'}</button></div>
      </form></Panel>
      {current && <Panel mark="box" title={`Produtos em ${current.name}`}>
        <p className={css.lead}>Ao entrar na categoria, o produto também é liberado no totem.{fixed && ' O preço não muda: esta lista só dá destaque.'}</p>
        <div className={old.page}><ProductPicker key={current.id} category={{ id: current.id, name: current.name, empty: !current.product_count }} explain={explain} onChanged={onChanged} /></div></Panel>}
    </div>
  </div>;
}
