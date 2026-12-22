'use client';

import {useEffect,useState} from 'react';
import {erpFiscalPrepare,erpFiscalSend} from './actions';
import {salesOptionsGet} from './sales-options-actions';
import {nfceBlock} from '@/lib/nfce-rules';
import {documentLabel,fmtDocument} from '@/lib/br-document';
import styles from './sale-studio.module.css';

export type ReceiptItem={name:string;sku:string;quantity:number;price:number;discount:number};
export type ReceiptData={sale_id?:string;number?:string|number;subtotal:number;discount:number;total:number;items:ReceiptItem[];payment?:string;change?:number;customer?:string;document?:string;date?:string;fiscal_status?:string;/** Pedido do operador para esta venda: abre mesmo com a impressão automática desligada. */ask?:boolean};
export type SaleDocumentModel='pre_sale'|'nfce';
type Model=SaleDocumentModel;
type Behavior='ask'|'always'|'never';
const money=(v:number)=>new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(v);
const fit=(s:string,n:number)=>{const x=(s||'').replace(/\s+/g,' ').trim();return x.length>n?x.slice(0,n):x.padEnd(n,' ')};
const right=(s:string,n:number)=>String(s).slice(-n).padStart(n,' ');

/** Pagamento em uma linha ou, quando não cabe (várias formas, juros), quebrado em palavras abaixo do título. */
function paymentLines(payment:string){
 if(payment.length<=30)return [`${fit('PAGAMENTO',14)}${right(payment,30)}`];
 const rows=['PAGAMENTO'];let row='';
 for(const word of payment.replace(/\u00a0/g,' ').split(' ')){if(row&&row.length+word.length+1>44){rows.push(row);row=word;}else row=row?`${row} ${word}`:word;}
 return [...rows,row];
}
export function build44(data:ReceiptData,model:Model){
 const W=44;const line='-'.repeat(W);const out:string[]=[];const center=(s:string)=>{const t=s.slice(0,W);return ' '.repeat(Math.max(0,Math.floor((W-t.length)/2)))+t};
 out.push(center(model==='nfce'?'NFC-e / CUPOM DE VENDA':'PRE-VENDA / CUPOM DE VENDA'));out.push(center('THORGESTAO'));out.push(line);out.push(`Venda: ${String(data.number??'—')}`);out.push(`Data : ${data.date??new Date().toLocaleString('pt-BR')}`);if(data.customer)out.push(`Cliente: ${data.customer}`.slice(0,W));if(data.document)out.push(`${documentLabel(data.document)}: ${fmtDocument(data.document)}`);out.push(line);out.push('ITEM  QTD   V.UNIT      TOTAL');out.push(line);
 data.items.forEach((i,idx)=>{out.push(`${String(idx+1).padStart(3,'0')} ${fit(i.name,40)}`.slice(0,W));const total=i.quantity*i.price-i.discount;out.push(`${right(String(i.quantity),7)} ${right(money(i.price),12)} ${right(money(total),14)}`.slice(0,W));if(i.discount>0)out.push(`    Desc. item: -${money(i.discount)}`.slice(0,W));});
 out.push(line);out.push(`${fit('SUBTOTAL',24)}${right(money(data.subtotal),20)}`);if(data.discount>0)out.push(`${fit('DESCONTO',24)}${right('-'+money(data.discount),20)}`);out.push(`${fit('TOTAL',24)}${right(money(data.total),20)}`);if(data.payment)out.push(...paymentLines(data.payment));if(data.change&&data.change>0)out.push(`${fit('TROCO',24)}${right(money(data.change),20)}`);out.push(line);out.push(center(model==='nfce'?'NFC-e: emissao fiscal validada':'Documento sem valor fiscal'));out.push(center('Obrigado pela preferencia!'));return out.join('\n');
}

export function printText(text:string){
 const w=window.open('','_blank','width=420,height=720');if(!w)return false;
 w.document.write(`<!doctype html><html><head><title>Impressão de venda</title><style>@page{size:80mm auto;margin:3mm}html,body{margin:0;padding:0;background:#fff}pre{font-family:"Courier New",monospace;font-size:10px;line-height:1.15;white-space:pre-wrap;width:44ch;margin:0 auto;color:#000}</style></head><body><pre>${text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</pre><script>window.onload=()=>{window.print();setTimeout(()=>window.close(),800)}<\/script></body></html>`);w.document.close();return true;
}

export function SalePrintControl({onModelChange}:{onModelChange?:(model:SaleDocumentModel)=>void}){
 const [model,setModel]=useState<Model>('nfce');
 const [defaultModel,setDefaultModel]=useState<Model>('nfce');
 const [behavior,setBehavior]=useState<Behavior>('ask');
 const [receipt,setReceipt]=useState<ReceiptData|null>(null);
 const [ask,setAsk]=useState(false);
 const [printing,setPrinting]=useState(false);
 const [error,setError]=useState('');
 const [autoPrint,setAutoPrint]=useState(false);

 useEffect(()=>{onModelChange?.(model)},[model,onModelChange]);
 useEffect(()=>{
   let active=true;
   void salesOptionsGet().then(r=>{
     if(!active||!r.ok)return;
     const rules=(r.session_rules&&typeof r.session_rules==='object'&&!Array.isArray(r.session_rules)?r.session_rules:{}) as Record<string,unknown>;
     const centralModel=String(rules.print_document??'');
     const centralBehavior=String(rules.print_behavior??'');
     if(centralModel==='nfce'||centralModel==='pre_sale'){
       setDefaultModel(centralModel);
       setModel(centralModel);
     }
     if(centralBehavior==='ask'||centralBehavior==='always'||centralBehavior==='never')setBehavior(centralBehavior);
   }).catch(()=>{});
   return()=>{active=false};
 },[]);

 useEffect(()=>{
   const handler=(e:Event)=>{
     const detail=(e as CustomEvent<ReceiptData>).detail;
     if(!detail)return;
     setReceipt(detail);setError('');
     if(detail.ask){setAutoPrint(false);setModel('nfce');setAsk(true);return;}
     if(behavior==='never'){setAsk(false);setAutoPrint(false);return;}
     if(behavior==='always'){setAsk(false);setAutoPrint(true);return;}
     setAutoPrint(false);setAsk(true);
   };
   window.addEventListener('thorgestao:sale-completed',handler);
   return()=>window.removeEventListener('thorgestao:sale-completed',handler);
 },[behavior]);

 useEffect(()=>{if(autoPrint&&receipt&&!printing){setAutoPrint(false);void doPrint();}},[autoPrint,receipt]);

 async function doPrint(){
   if(!receipt)return;setPrinting(true);setError('');
   if(model==='nfce'){
     const block=nfceBlock(receipt.total,receipt.document??'');
     if(block){setPrinting(false);setError(block);setAsk(true);return}
     if(!receipt.sale_id){setPrinting(false);setError('A venda não retornou um identificador fiscal válido.');setAsk(true);return}
     const prepared=await erpFiscalPrepare(receipt.sale_id,'nfce');
     if(!prepared.ok){setPrinting(false);setError(prepared.error==='nfce_series_not_assigned_to_cash_register'?'Este PDV não tem série de NFC-e. Vincule uma série a ele em Fiscal.':`Não foi possível preparar a NFC-e: ${String(prepared.error??'erro')}`);setAsk(true);return}
     if(Array.isArray(prepared.validation_errors)&&prepared.validation_errors.length){setPrinting(false);setError(`NFC-e com pendências: ${prepared.validation_errors.map(String).join(' · ')}`);setAsk(true);return}
     const documentId=String(prepared.id??'');
     if(!documentId){setPrinting(false);setError('A NFC-e foi preparada, mas o documento fiscal não retornou ID.');setAsk(true);return}
     const sent=await erpFiscalSend(documentId);
     if(!sent.ok){setPrinting(false);setError(String(sent.message??`Não foi possível autorizar a NFC-e: ${String(sent.error??'erro')}`));setAsk(true);return}
   }
   const opened=printText(build44(receipt,model));setPrinting(false);
   if(!opened){setError('O navegador bloqueou a janela de impressão. Libere pop-ups para o ThorGestão.');setAsk(true);return;}
   setAsk(false);
   setModel(defaultModel);
 }

 return <>
  <div className="erp-sale-document-choice" role="group" aria-label="Documento desta venda" style={{display:'flex',alignItems:'center',gap:6,padding:'4px',border:'1px solid #dfe6e3',borderRadius:10,background:'#ffffff',color:'#334155'}}>
    <span style={{fontSize:10,fontWeight:800,opacity:.72,padding:'0 4px'}}>DOCUMENTO</span>
    <button type="button" onClick={()=>setModel('pre_sale')} aria-pressed={model==='pre_sale'} style={{height:30,padding:'0 10px',borderRadius:7,border:'1px solid transparent',background:model==='pre_sale'?'#16a34a':'transparent',color:model==='pre_sale'?'#fff':'#334155',fontSize:11,fontWeight:850,cursor:'pointer'}}>Pré-venda</button>
    <button type="button" onClick={()=>setModel('nfce')} aria-pressed={model==='nfce'} style={{height:30,padding:'0 10px',borderRadius:7,border:'1px solid transparent',background:model==='nfce'?'#16a34a':'transparent',color:model==='nfce'?'#fff':'#334155',fontSize:11,fontWeight:850,cursor:'pointer'}}>NFC-e</button>
  </div>

  {ask&&receipt&&<div className={styles.overlay} data-thor-feedback-ui="true" role="presentation">
   <section className={`${styles.sheet} ${styles.sheetReceipt}`} role="dialog" aria-modal="true" aria-label="Venda concluída">
    <header className={styles.sheetHead}><div><small>VENDA CONCLUÍDA</small><h3>{model==='nfce'?'Deseja imprimir a NFC-e?':'Deseja imprimir a pré-venda?'}</h3></div><button type="button" className={styles.sheetX} disabled={printing} onClick={()=>{setAsk(false);setModel(defaultModel)}} aria-label="Fechar">×</button></header>
    <p className={styles.receiptLead}>Venda nº <b>{String(receipt.number??'')}</b> concluída por <b>R$ {money(receipt.total)}</b>{receipt.change&&receipt.change>0?<> · troco <b>R$ {money(receipt.change)}</b></>:null}.</p>
    <div className={styles.segmented}><button type="button" className={model==='pre_sale'?styles.segOn:''} onClick={()=>setModel('pre_sale')}>Pré-venda</button><button type="button" className={model==='nfce'?styles.segOn:''} onClick={()=>setModel('nfce')}>NFC-e</button></div>
    <pre className={styles.receiptPaper}>{build44(receipt,model)}</pre>
    {error&&<p className={styles.sheetError} role="alert">{error}</p>}
    <footer className={styles.sheetFoot}><button type="button" className={styles.ghostBtn} disabled={printing} onClick={()=>{setAsk(false);setModel(defaultModel)}}>Não imprimir</button><button type="button" className={styles.okBtn} disabled={printing} onClick={doPrint}>{printing?(model==='nfce'?'Processando NFC-e...':'Preparando impressão...'):'Imprimir'}</button></footer>
   </section>
  </div>}
 </>;
}
