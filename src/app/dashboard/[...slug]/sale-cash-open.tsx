'use client';

import Link from 'next/link';
import {useEffect,useState} from 'react';
import {erpCashOpen,erpLoad,erpUserCashGet} from './actions';
import styles from './sale-studio.module.css';

type Row=Record<string,unknown>;
const str=(v:unknown)=>String(v??'');
const parse=(raw:string)=>{const n=Number(raw.includes(',')?raw.replace(/\./g,'').replace(',','.'):raw);return Number.isFinite(n)?Math.round(Math.max(n,0)*100)/100:0};
const ERRORS:Record<string,string>={
  invalid_session:'Sua sessão expirou. Entre novamente.',
  pos_not_found:'Este PDV não está ativo. Escolha outro.',
  cash_already_open:'Este PDV já está com o caixa aberto por outro operador. Escolha outro PDV.',
  cash_user_already_open:'Você já tem um caixa aberto. Feche-o antes de abrir outro.',
  pdv_operator_not_linked:'Seu usuário não está vinculado a um operador de caixa. Cadastre um operador com o mesmo e-mail do seu login.',
};

export type CashState='open'|'expired'|'none'|'unlinked'|'error';
/** Situação do caixa do usuário: a venda só pode seguir com caixa aberto no dia de hoje. */
export async function userCashState():Promise<CashState>{
  const r=await erpUserCashGet().catch(()=>null);
  if(!r)return 'error';
  if(!r.ok)return r.error==='pdv_operator_not_linked'?'unlinked':'error';
  if(!r.cash||typeof r.cash!=='object')return 'none';
  return (r.cash as Row).is_current_business_day===false?'expired':'open';
}

export function SaleCashOpen({state,forSale,onClose,onOpened,onCloseOld}:{state:Exclude<CashState,'open'>;forSale:boolean;onClose:()=>void;onOpened:()=>void;onCloseOld:()=>void}){
  const [registers,setRegisters]=useState<Row[]|null>(null);
  const [register,setRegister]=useState('');
  const [opening,setOpening]=useState('');
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);

  useEffect(()=>{
    if(state!=='none')return;
    let active=true;
    void erpLoad('pos_registers').then(r=>{
      if(!active)return;
      // O terminal do totem de autoatendimento tem caixa próprio, aberto no módulo dele.
      const rows=r.data.filter(x=>x.active!==false&&!/^TMT-\d+$/.test(str(x.code)));
      setRegisters(rows);setRegister(str(rows[0]?.id));
      if(!r.ok)setError('Não foi possível carregar os PDVs.');
    }).catch(()=>{if(active){setRegisters([]);setError('Não foi possível carregar os PDVs.');}});
    return()=>{active=false};
  },[state]);

  async function open(){
    if(!register||saving)return;
    setSaving(true);setError('');
    const r=await erpCashOpen(register,parse(opening)).catch(()=>null);
    setSaving(false);
    if(!r){setError('Falha de conexão ao abrir o caixa.');return;}
    if(!r.ok){setError(ERRORS[str(r.error)]??`Não foi possível abrir o caixa: ${str(r.error)||'erro'}`);return;}
    window.dispatchEvent(new Event('thorgestao:cash-changed'));
    onOpened();
  }

  return <div className={styles.overlay} data-thor-feedback-ui="true" role="presentation">
    <form className={`${styles.sheet} ${styles.sheetSmall}`} role="dialog" aria-modal="true" aria-label="Abrir caixa" onSubmit={e=>{e.preventDefault();void open();}}>
      <header className={styles.sheetHead}><div><small>MEU CAIXA</small><h3>{state==='expired'?'Caixa de outro dia':'Abrir caixa'}</h3></div><button type="button" className={styles.sheetX} onClick={onClose} disabled={saving} aria-label="Fechar">×</button></header>
      {state==='expired'?<>
        <p className={styles.receiptLead}>Seu caixa foi aberto em outro dia. Feche-o para abrir o de hoje e continuar vendendo.</p>
        <footer className={styles.sheetFoot}><button type="button" className={styles.ghostBtn} onClick={onClose}>Voltar</button><button type="button" className={styles.okBtn} onClick={onCloseOld} autoFocus>Fechar caixa anterior</button></footer>
      </>:state==='unlinked'?<>
        <p className={styles.sheetError} role="alert">{ERRORS.pdv_operator_not_linked}</p>
        <footer className={styles.sheetFoot}><button type="button" className={styles.ghostBtn} onClick={onClose}>Voltar</button><Link href="/dashboard/usuarios-pdv" className={styles.sheetLink} prefetch={false}>Ir para Usuários PDV</Link></footer>
      </>:state==='error'?<>
        <p className={styles.sheetError} role="alert">Não foi possível consultar o seu caixa. Verifique a conexão e tente de novo.</p>
        <footer className={styles.sheetFoot}><button type="button" className={styles.ghostBtn} onClick={onClose}>Voltar</button></footer>
      </>:<>
        <p className={styles.receiptLead}>{forSale?'Para registrar a venda, abra o seu caixa. A venda em andamento continua aqui.':'As vendas ficam registradas neste caixa e aparecem em Operações do Caixa.'}</p>
        {registers===null?<p className={styles.receiptLead}>Carregando PDVs...</p>
          :registers.length===0?<p className={styles.sheetError} role="alert">{error||'Nenhum PDV ativo. Cadastre um PDV para abrir o caixa.'}</p>
          :<>
            <label className={styles.selectBox}><span>PDV</span><select value={register} onChange={e=>{setRegister(e.target.value);setError('')}}>{registers.map(p=><option key={str(p.id)} value={str(p.id)}>{str(p.name)}{str(p.code)?` · ${str(p.code)}`:''}</option>)}</select></label>
            <label className={styles.amountBox}><span>Fundo de troco</span><div><em>R$</em><input inputMode="decimal" value={opening} onChange={e=>setOpening(e.target.value.replace(/[^\d,.]/g,''))} placeholder="0,00" autoFocus aria-label="Fundo de troco"/></div></label>
            {error&&<p className={styles.sheetError} role="alert">{error}</p>}
          </>}
        <footer className={styles.sheetFoot}><button type="button" className={styles.ghostBtn} onClick={onClose} disabled={saving}>Cancelar</button><button type="submit" className={styles.okBtn} disabled={!register||saving}>{saving?'Abrindo...':forSale?'Abrir caixa e continuar':'Abrir caixa'}</button></footer>
      </>}
    </form>
  </div>;
}
