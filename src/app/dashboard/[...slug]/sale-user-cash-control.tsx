'use client';

import {useEffect,useState} from 'react';
import {erpUserCashClose,erpUserCashGet} from './actions';
import styles from './sale-studio.module.css';

type Row=Record<string,unknown>;
const money=(v:unknown)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(v??0));
const dt=(v:unknown)=>v?new Date(String(v)).toLocaleString('pt-BR'):'—';
const parse=(raw:string)=>{const n=Number(raw.includes(',')?raw.replace(/\./g,'').replace(',','.'):raw);return Number.isFinite(n)?n:0};
async function readCash(){const r=await erpUserCashGet().catch(()=>null);return {unlinked:r?.error==='pdv_operator_not_linked',cash:r?.ok&&r.cash&&typeof r.cash==='object'&&!Array.isArray(r.cash)?r.cash as Row:null};}

export function SaleUserCashControl({onOpenCash,onUnlinked}:{onOpenCash:()=>void;onUnlinked:()=>void}){
 const [cash,setCash]=useState<Row|null>(null);const [loading,setLoading]=useState(true);const [open,setOpen]=useState(false);const [counted,setCounted]=useState('');const [notes,setNotes]=useState('');const [message,setMessage]=useState('');const [closing,setClosing]=useState(false);const [closed,setClosed]=useState('');const [unlinked,setUnlinked]=useState(false);
 useEffect(()=>{
  let active=true;
  const load=()=>{void readCash().then(r=>{if(active){setCash(r.cash);setUnlinked(r.unlinked);if(r.cash)setClosed('');setLoading(false);}})};
  load();
  const askClose=()=>{setMessage('');setOpen(true)};
  window.addEventListener('thorgestao:cash-close-request',askClose);
  // Vendas, sangrias e suprimentos mudam o valor esperado.
  window.addEventListener('thorgestao:cash-changed',load);
  window.addEventListener('thorgestao:sale-completed',load);
  return()=>{active=false;window.removeEventListener('thorgestao:cash-close-request',askClose);window.removeEventListener('thorgestao:cash-changed',load);window.removeEventListener('thorgestao:sale-completed',load);};
 },[]);
 useEffect(()=>{
  if(!open)return;
  const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)};
  window.addEventListener('keydown',onKey);
  return()=>window.removeEventListener('keydown',onKey);
 },[open]);
 async function closeCash(){
  if(counted.trim()===''){setMessage('Informe o valor contado em dinheiro.');return}
  setClosing(true);
  const r=await erpUserCashClose(parse(counted),notes||'Fechamento pelo ThorGestão').catch(()=>({ok:false,error:'Falha de conexão ao fechar o caixa.'} as Row));
  setClosing(false);
  if(r.ok){setClosed(`Caixa fechado. Esperado ${money(r.expected)} · contado ${money(r.closing)} · diferença ${money(r.difference)}.`);setOpen(false);setCash(null);setCounted('');setNotes('');setMessage('');}
  else setMessage(String(r.error??'Não foi possível fechar o caixa.'));
 }
 if(loading)return <span className={styles.cashState}>Caixa: verificando...</span>;
 if(!cash)return <button type="button" className={styles.cashState} onClick={()=>unlinked?onUnlinked():onOpenCash()}>{closed?`${closed} Abrir caixa`:'Caixa fechado · Abrir caixa'}</button>;
 return <>
  <button type="button" className={`${styles.cashState} ${styles.cashOn}`} onClick={()=>{setMessage('');setOpen(true)}}>● Caixa aberto · Fechar caixa</button>
  {open&&<div className={styles.overlay} data-thor-feedback-ui="true" role="presentation">
   <section className={`${styles.sheet} ${styles.sheetReceipt}`} role="dialog" aria-modal="true" aria-label="Fechar meu caixa">
    <header className={styles.sheetHead}><div><small>MEU CAIXA</small><h3>{String(cash.operator??'Operador')}</h3></div><button type="button" className={styles.sheetX} onClick={()=>setOpen(false)} disabled={closing} aria-label="Fechar">×</button></header>
    <dl className={styles.sumList}>
     <div><dt>PDV</dt><dd>{String(cash.pos??'—')} · {String(cash.branch??'—')}</dd></div>
     <div><dt>Abertura</dt><dd>{dt(cash.opened_at)}</dd></div>
     <div><dt>Fundo inicial</dt><dd>{money(cash.opening_amount)}</dd></div>
     <div><dt>Vendas</dt><dd>{money(cash.sales_total)}</dd></div>
     <div><dt>Recebido</dt><dd>{money(cash.received_total)}</dd></div>
     <div><dt>Dinheiro recebido</dt><dd>{money(cash.cash_received)}</dd></div>
     <div className={styles.sumStrong}><dt>Esperado em dinheiro</dt><dd>{money(cash.expected_cash)}</dd></div>
    </dl>
    <label className={styles.amountBox}><span>Valor contado</span><div><em>R$</em><input inputMode="decimal" value={counted} onChange={e=>setCounted(e.target.value.replace(/[^\d,.]/g,''))} placeholder="0,00" autoFocus/></div></label>
    <label className={styles.reasonBox}><span>Observação</span><textarea rows={2} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Opcional"/></label>
    {message&&<p className={styles.sheetError} role="alert">{message}</p>}
    <footer className={styles.sheetFoot}><button type="button" className={styles.ghostBtn} onClick={()=>setOpen(false)} disabled={closing}>Cancelar</button><button type="button" className={styles.okBtn} disabled={closing} onClick={()=>void closeCash()}>{closing?'Fechando...':'Fechar meu caixa'}</button></footer>
   </section>
  </div>}
 </>;
}
