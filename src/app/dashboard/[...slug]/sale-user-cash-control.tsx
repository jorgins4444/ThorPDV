'use client';

import {useEffect,useState} from 'react';
import {erpUserCashGet} from './actions';
import {CashConference} from './cash-conference';
import styles from './sale-studio.module.css';

type Row=Record<string,unknown>;
async function readCash(){const r=await erpUserCashGet().catch(()=>null);return {unlinked:r?.error==='pdv_operator_not_linked',cash:r?.ok&&r.cash&&typeof r.cash==='object'&&!Array.isArray(r.cash)?r.cash as Row:null};}

export function SaleUserCashControl({onOpenCash,onUnlinked}:{onOpenCash:()=>void;onUnlinked:()=>void}){
 const [cash,setCash]=useState<Row|null>(null);const [loading,setLoading]=useState(true);const [open,setOpen]=useState(false);const [closed,setClosed]=useState('');const [unlinked,setUnlinked]=useState(false);
 useEffect(()=>{
  let active=true;
  const load=()=>{void readCash().then(r=>{if(active){setCash(r.cash);setUnlinked(r.unlinked);if(r.cash)setClosed('');setLoading(false);}})};
  load();
  const askClose=()=>setOpen(true);
  window.addEventListener('thorgestao:cash-close-request',askClose);
  // Vendas, sangrias e suprimentos mudam o valor esperado.
  window.addEventListener('thorgestao:cash-changed',load);
  window.addEventListener('thorgestao:sale-completed',load);
  return()=>{active=false;window.removeEventListener('thorgestao:cash-close-request',askClose);window.removeEventListener('thorgestao:cash-changed',load);window.removeEventListener('thorgestao:sale-completed',load);};
 },[]);
 if(loading)return <span className={styles.cashState}>Caixa: verificando...</span>;
 if(!cash)return <button type="button" className={styles.cashState} onClick={()=>unlinked?onUnlinked():onOpenCash()}>{closed?`${closed} Abrir caixa`:'Caixa fechado · Abrir caixa'}</button>;
 return <>
  <button type="button" className={`${styles.cashState} ${styles.cashOn}`} onClick={()=>setOpen(true)}>● Caixa aberto · Fechar caixa</button>
  {open&&<CashConference cash={cash} onClose={()=>setOpen(false)} onClosed={text=>{setClosed(text);setOpen(false);setCash(null);}}/>}
 </>;
}
