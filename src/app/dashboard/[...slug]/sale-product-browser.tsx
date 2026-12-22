'use client';

import {useEffect,useRef,useState} from 'react';
import {pageWindow} from './list-kit';
import {erpSaleCatalogPage,type CatalogField} from './sale-catalog-actions';
import {SaleIcon} from './sale-icons';
import styles from './sale-studio.module.css';

type Row=Record<string,unknown>;
const str=(v:unknown)=>String(v??'');
const num=(v:unknown)=>{const n=Number(v??0);return Number.isFinite(n)?n:0};
const money=(v:unknown)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(num(v));
const PAGE_SIZE=10;
const FIELDS:{id:CatalogField;label:string;hint:string}[]=[
  {id:'all',label:'Nome ou código',hint:'Digite o nome ou o código do produto...'},
  {id:'name',label:'Nome',hint:'Digite o nome do produto...'},
  {id:'code',label:'Código',hint:'Código interno, SKU ou código de barras...'},
];

export const productCodes=(p:Row)=>[str(p.product_code)&&`Cód. ${str(p.product_code)}`,str(p.sku)&&`SKU ${str(p.sku)}`,str(p.barcode)].filter(Boolean).join(' · ');

/** "Ver todos": pesquisa do catálogo inteiro sem sair da venda. Fica aberta para incluir vários itens. */
export function SaleProductBrowser({tableId,quantityOf,onAdd,onClose}:{tableId:string;quantityOf:(id:string)=>number;onAdd:(p:Row)=>string;onClose:()=>void}){
  const [query,setQuery]=useState('');
  const [field,setField]=useState<CatalogField>('all');
  const [page,setPage]=useState(1);
  const [rows,setRows]=useState<Row[]>([]);
  const [total,setTotal]=useState(0);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [attempt,setAttempt]=useState(0);
  const request=useRef(0);
  const input=useRef<HTMLInputElement>(null);
  const q=query.trim();
  const pages=Math.max(1,Math.ceil(total/PAGE_SIZE));

  useEffect(()=>{
    const current=++request.current;
    const timer=window.setTimeout(()=>{
      void erpSaleCatalogPage({priceTableId:tableId||undefined,search:q,field,page,size:PAGE_SIZE}).then(r=>{
        if(current!==request.current)return;
        setLoading(false);
        if(!r.ok){setRows([]);setTotal(0);setError('Não foi possível carregar os produtos.');return;}
        setRows(r.data);setTotal(r.total);
      }).catch(()=>{if(current===request.current){setLoading(false);setRows([]);setTotal(0);setError('Não foi possível carregar os produtos.');}});
    },q?250:0);
    return()=>window.clearTimeout(timer);
  },[q,field,page,tableId,attempt]);

  function restart(){setLoading(true);setError('');}
  function type(next:string){setQuery(next);if(next.trim()!==q){setPage(1);restart();}}
  function choose(next:CatalogField){if(next!==field){setField(next);if(q){setPage(1);restart();}}input.current?.focus();}
  function go(next:number){if(next!==page){setPage(next);restart();}}
  function add(p:Row){setError(onAdd(p));}

  return <div className={styles.overlay} data-thor-feedback-ui="true" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
    <section className={`${styles.sheet} ${styles.sheetWide}`} role="dialog" aria-modal="true" aria-label="Todos os produtos">
      <header className={styles.sheetHead}><div><small>PRODUTOS</small><h3>Todos os produtos</h3></div><button type="button" className={styles.sheetX} onClick={onClose} aria-label="Fechar">×</button></header>
      <div className={styles.browseBar}>
        <label className={styles.browseBox}><SaleIcon.search size={20}/><input ref={input} value={query} onChange={e=>type(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(!loading&&rows.length===1&&num(rows[0].stock)>0)add(rows[0]);}}} placeholder={FIELDS.find(f=>f.id===field)?.hint} autoComplete="off" autoFocus aria-label="Pesquisar em todos os produtos"/></label>
        <div className={styles.segmented} role="group" aria-label="Pesquisar por">{FIELDS.map(f=><button type="button" key={f.id} className={field===f.id?styles.segOn:''} aria-pressed={field===f.id} onClick={()=>choose(f.id)}>{f.label}</button>)}</div>
      </div>
      {error&&<p className={styles.sheetError} role="alert">{error}{!loading&&!rows.length&&<> <button type="button" className={styles.linkBtn} onClick={()=>{restart();setAttempt(n=>n+1)}}>Tentar de novo</button></>}</p>}
      <div className={styles.browseRows} aria-busy={loading}>
        {loading&&!rows.length?<p className={styles.browseNote}>Carregando produtos...</p>
          :!rows.length?!error&&<p className={styles.browseNote}>{q?'Nenhum produto encontrado. Confira o que foi digitado ou troque o filtro.':'Nenhum produto ativo cadastrado.'}</p>
          :rows.map(p=><ProductLine key={str(p.id)} product={p} inSale={quantityOf(str(p.id))} onAdd={()=>add(p)} disabled={loading}/>)}
      </div>
      <footer className={styles.browseFoot}>
        <span>{total?`${((page-1)*PAGE_SIZE+1).toLocaleString('pt-BR')} a ${Math.min(page*PAGE_SIZE,total).toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')}`:''}</span>
        <nav className={styles.pages} aria-label="Páginas de produtos">
          <button type="button" disabled={loading||page<=1} onClick={()=>go(page-1)} aria-label="Página anterior">‹</button>
          {pageWindow(page,pages).map(n=><button type="button" key={n} disabled={loading} className={n===page?styles.pageOn:''} aria-current={n===page?'page':undefined} onClick={()=>go(n)}>{n}</button>)}
          <button type="button" disabled={loading||page>=pages} onClick={()=>go(page+1)} aria-label="Próxima página">›</button>
        </nav>
        <button type="button" className={styles.okBtn} onClick={onClose}>Voltar à venda</button>
      </footer>
    </section>
  </div>;
}

/** Produto em linha, usado na listagem da venda e em "Ver todos". */
export function ProductLine({product:p,inSale=0,onAdd,disabled=false}:{product:Row;inSale?:number;onAdd:()=>void;disabled?:boolean}){
  const image=str(p.image_url||p.menu_image_url||p.self_service_image_url||'');
  const stock=num(p.stock);
  const out=stock<=0;
  return <button type="button" className={styles.line} onClick={onAdd} disabled={disabled||out} title={out?'Sem estoque':`Adicionar ${str(p.name)} à venda`}>
    <span className={styles.lineThumb}>{image?<img src={image} alt="" loading="lazy" onError={e=>{e.currentTarget.style.display='none'}}/>:<SaleIcon.box size={22}/>}</span>
    <span className={styles.lineText}><b>{str(p.name)}</b><small>{productCodes(p)||'Sem código'}</small></span>
    <span className={`${styles.lineStock} ${out?styles.lineOut:''}`}>{out?'Sem estoque':`Estoque ${stock.toLocaleString('pt-BR')}`}{inSale>0&&<em>{inSale.toLocaleString('pt-BR')} na venda</em>}</span>
    <strong>{money(p.effective_price)}</strong>
    <span className={styles.linePlus}><SaleIcon.cartPlus size={18}/></span>
  </button>;
}
