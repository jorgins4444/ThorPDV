'use client';

import {useEffect,useRef,useState} from 'react';
import {erpUserCashGet,erpUserCashMovement} from './actions';
import {printText} from './sale-print-control';
import styles from './sale-studio.module.css';

type Row=Record<string,unknown>;
export type CashMovementType='supply'|'withdrawal';
const REASON_MIN=15;
const money=(v:unknown)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(v??0));
const parse=(raw:string)=>{const n=Number(raw.includes(',')?raw.replace(/\./g,'').replace(',','.'):raw);return Number.isFinite(n)?Math.round(Math.max(n,0)*100)/100:0};
const ERRORS:Record<string,string>={
  invalid_session:'Sua sessão expirou. Entre novamente.',
  invalid_amount:'Informe um valor válido.',
  cash_movement_reason_min_15:`Descreva o motivo com pelo menos ${REASON_MIN} caracteres.`,
  pdv_operator_not_linked:'Seu usuário não está vinculado a um operador de caixa. Cadastre o operador com o mesmo e-mail.',
  cash_movement_not_allowed:'Seu perfil não permite sangria e suprimento. Libere em Perfis do PDV ou chame o supervisor.',
  user_cash_not_open:'Você não tem caixa aberto.',
  sale_migration_pending:'O banco de dados ainda não tem esta função. Aplique a migração 20261224100000 no Supabase.',
};
const explain=(r:Row)=>r.error==='cash_insufficient_balance'?`Saldo insuficiente. Há ${money(r.available)} em dinheiro no caixa.`:ERRORS[String(r.error)]??`Não foi possível registrar: ${String(r.error??'erro')}`;

export function SaleCashMovement({type,onClose,onOpenCash}:{type:CashMovementType;onClose:()=>void;onOpenCash:()=>void}){
  const supply=type==='supply';
  const name=supply?'Suprimento':'Sangria';
  const [cash,setCash]=useState<Row|null>(null);
  const [loading,setLoading]=useState(true);
  const [blocked,setBlocked]=useState('');
  const [amount,setAmount]=useState('');
  const [reason,setReason]=useState('');
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);
  const [done,setDone]=useState<{amount:number;reason:string;at:string}|null>(null);
  // Mesmo identificador em uma nova tentativa: o servidor não lança em dobro.
  const requestId=useRef('');

  useEffect(()=>{
    let active=true;
    void erpUserCashGet().then(r=>{
      if(!active)return;
      setLoading(false);
      if(r.ok&&r.cash&&typeof r.cash==='object')setCash(r.cash as Row);
      else setBlocked(r.ok?ERRORS.user_cash_not_open:explain(r));
    }).catch(()=>{if(active){setLoading(false);setBlocked('Não foi possível consultar o caixa.');}});
    return()=>{active=false};
  },[]);

  const value=parse(amount);
  const available=Number(cash?.expected_cash??0);
  const over=!supply&&value>available;
  const after=supply?available+value:available-value;
  const ready=!!cash&&value>0&&!over&&reason.trim().length>=REASON_MIN&&!saving;

  async function confirm(){
    if(!ready)return;
    setSaving(true);setError('');
    if(!requestId.current)requestId.current=crypto.randomUUID();
    const r=await erpUserCashMovement(type,value,reason.trim(),requestId.current).catch(()=>null);
    setSaving(false);
    if(!r){setError('Falha de conexão. Tente de novo: o lançamento não será duplicado.');return;}
    if(!r.ok){setError(explain(r));return;}
    window.dispatchEvent(new Event('thorgestao:cash-changed'));
    setDone({amount:value,reason:reason.trim(),at:new Date().toLocaleString('pt-BR')});
  }
  function print(){
    if(!done)return;
    const line='-'.repeat(44);
    const opened=printText([`COMPROVANTE DE ${name.toUpperCase()}`,'DOCUMENTO NAO FISCAL',line,`Valor: ${money(done.amount)}`,`Data: ${done.at}`,`Operador: ${String(cash?.operator??'')}`,`Caixa: ${String(cash?.pos??'')}`,line,'MOTIVO:',done.reason,line,'','','____________________________________________','Assinatura'].join('\n'));
    if(!opened)setError('O navegador bloqueou a impressão. Libere pop-ups para o ThorGestão.');
  }

  return <div className={styles.overlay} data-thor-feedback-ui="true" role="presentation">
    <form className={`${styles.sheet} ${styles.sheetReceipt}`} role="dialog" aria-modal="true" aria-label={name} onSubmit={e=>{e.preventDefault();void confirm();}}>
      <header className={styles.sheetHead}><div><small>{supply?'ENTRADA DE DINHEIRO':'RETIRADA DE DINHEIRO'}</small><h3>{done?`${name} registrad${supply?'o':'a'}`:name}</h3></div><button type="button" className={styles.sheetX} onClick={onClose} disabled={saving} aria-label="Fechar">×</button></header>
      {loading?<p className={styles.receiptLead}>Consultando o caixa...</p>
        :blocked?<><p className={styles.sheetError} role="alert">{blocked}</p><footer className={styles.sheetFoot}><button type="button" className={styles.ghostBtn} onClick={onClose}>Voltar à venda</button>{blocked===ERRORS.user_cash_not_open&&<button type="button" className={styles.okBtn} onClick={onOpenCash}>Abrir caixa</button>}</footer></>
        :done?<>
          <dl className={styles.sumList}><div><dt>Valor</dt><dd>{money(done.amount)}</dd></div><div><dt>Motivo</dt><dd>{done.reason}</dd></div><div className={styles.sumStrong}><dt>Dinheiro no caixa</dt><dd>{money(after)}</dd></div></dl>
          {error&&<p className={styles.sheetError} role="alert">{error}</p>}
          <footer className={styles.sheetFoot}><button type="button" className={styles.ghostBtn} onClick={print}>Imprimir comprovante</button><button type="button" className={styles.okBtn} onClick={onClose} autoFocus>Voltar à venda</button></footer>
        </>:<>
          <p className={styles.receiptLead}>Caixa <b>{String(cash?.pos??'—')}</b> · {String(cash?.operator??'Operador')}</p>
          {cash?.is_current_business_day===false&&<p className={styles.partialLine}>Este caixa foi aberto em outro dia. Feche-o e abra um novo antes de continuar as vendas.</p>}
          <label className={styles.amountBox}><span>Valor</span><div><em>R$</em><input inputMode="decimal" value={amount} onChange={e=>{setAmount(e.target.value.replace(/[^\d,.]/g,''));setError('');requestId.current='';}} placeholder="0,00" autoFocus aria-label={`Valor da operação de ${name}`}/></div></label>
          <label className={styles.reasonBox}><span>Motivo <i>{Math.min(reason.trim().length,REASON_MIN)}/{REASON_MIN} mínimo</i></span><textarea value={reason} maxLength={240} rows={2} onChange={e=>{setReason(e.target.value);setError('');requestId.current='';}} placeholder={supply?'Ex.: reforço de troco para o caixa':'Ex.: retirada para depósito no banco'}/></label>
          <dl className={styles.sumList}><div><dt>Dinheiro no caixa agora</dt><dd>{money(available)}</dd></div><div className={styles.sumStrong}><dt>Depois {supply?'do suprimento':'da sangria'}</dt><dd>{over?'—':money(after)}</dd></div></dl>
          {over&&<p className={styles.sheetError} role="alert">A sangria não pode passar do dinheiro que há no caixa.</p>}
          {error&&<p className={styles.sheetError} role="alert">{error}</p>}
          <footer className={styles.sheetFoot}><button type="button" className={styles.ghostBtn} onClick={onClose} disabled={saving}>Cancelar</button><button type="submit" className={styles.okBtn} disabled={!ready}>{saving?'Registrando...':`Confirmar ${name.toLowerCase()}`}</button></footer>
        </>}
    </form>
  </div>;
}
