'use client';

import { useMemo, useState } from 'react';
import {
  salesCardAcquirerSave,
  salesCardBrandAcquirerSave,
  salesCardBrandSave,
  salesCardInterestModeSave,
  salesCreditInstallmentSave,
  salesOptionsGet,
  salesPaymentMethodSave,
  salesPaymentTermSave,
} from './sales-options-actions';
import { cardInterest, lateCharges } from '@/lib/payment-fees';

type Row=Record<string,unknown>;
type SalesOptions={payment_methods:Row[];payment_terms:Row[];card_brands:Row[];card_acquirers:Row[];credit_installments:Row[];card_interest_to_customer:boolean;fees_ready:boolean};
const s=(v:unknown)=>String(v??'');
const n=(v:unknown)=>{const x=Number(v??0);return Number.isFinite(x)?x:0};
const money=(v:number)=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const lateText=(row:Row)=>{const fee=n(row.late_fee_percent),rate=n(row.late_interest_percent),grace=n(row.late_grace_days);return fee||rate?`multa ${pct(fee)}% + juros ${pct(rate)}% ao mês${grace?` após ${grace} dia(s)`:''}`:'sem multa nem juros por atraso';};
const pct=(v:unknown)=>n(v).toLocaleString('pt-BR',{minimumFractionDigits:0,maximumFractionDigits:4});

export function SalesOptionsWorkspace({initial}:{initial:SalesOptions}){
  const [methods,setMethods]=useState(initial.payment_methods);
  const [terms,setTerms]=useState(initial.payment_terms);
  const [brands,setBrands]=useState(initial.card_brands);
  const [acquirers,setAcquirers]=useState(initial.card_acquirers);
  const [installments,setInstallments]=useState(initial.credit_installments);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState('');
  const [acquirerSearch,setAcquirerSearch]=useState('');
  const [showEnabledAcquirers,setShowEnabledAcquirers]=useState(false);
  const [termId,setTermId]=useState('');
  const [termName,setTermName]=useState('');
  const [termMethod,setTermMethod]=useState<'crediario'|'boleto'>('crediario');
  const [termInstallments,setTermInstallments]=useState(1);
  const [termFirstDue,setTermFirstDue]=useState(30);
  const [termInterval,setTermInterval]=useState(30);
  const [termInterest,setTermInterest]=useState(0);
  const [termActive,setTermActive]=useState(true);
  const [termFee,setTermFee]=useState(0);
  const [termLate,setTermLate]=useState(0);
  const [termGrace,setTermGrace]=useState(0);
  const [chargeInterest,setChargeInterest]=useState(initial.card_interest_to_customer);
  const feesReady=initial.fees_ready;

  async function reload(){const r=await salesOptionsGet();if(r.ok){setMethods(r.payment_methods);setTerms(r.payment_terms);setBrands(r.card_brands);setAcquirers(r.card_acquirers);setInstallments(r.credit_installments);setChargeInterest(r.card_interest_to_customer);}return r;}
  async function saveInterestMode(value:boolean){setChargeInterest(value);await run('card-interest',()=>salesCardInterestModeSave(value),value?'Os juros do parcelamento passam a ser cobrados do cliente na venda.':'Os juros do parcelamento ficam por conta da loja.');}
  async function run(key:string,fn:()=>Promise<Record<string,unknown>>,success:string){setBusy(key);setMessage('');try{const r=await fn();if(r.ok){await reload();setMessage(success);}else setMessage(`Não foi possível salvar: ${s(r.error||'erro')}`);}catch(e){setMessage(`Não foi possível salvar: ${e instanceof Error?e.message:'erro'}`);}finally{setBusy('');}}

  function patchMethod(code:string,field:string,value:unknown){setMethods(rows=>rows.map(x=>s(x.code)===code?{...x,[field]:value}:x));}
  async function saveMethod(row:Row){const code=s(row.code);await run(`method:${code}`,()=>salesPaymentMethodSave({code,name:s(row.name),active:row.active!==false}),`${s(row.name)} atualizado.`);}

  async function toggleBrand(row:Row){const code=s(row.code),active=row.active===false;setBrands(rows=>rows.map(x=>s(x.code)===code?{...x,active}:x));await run(`brand:${code}`,()=>salesCardBrandSave({code,active}),`${s(row.name)} ${active?'ativada':'desativada'}.`);}
  const activeAcquirers=useMemo(()=>acquirers.filter(a=>a.active!==false),[acquirers]);
  const defaultAcquirer=useMemo(()=>activeAcquirers.find(a=>Boolean(a.preferred))||activeAcquirers[0]||null,[activeAcquirers]);
  async function routeBrand(row:Row,cnpj:string){const code=s(row.code);setBrands(rows=>rows.map(x=>s(x.code)===code?{...x,acquirer_cnpj:cnpj,acquirer_name:s(activeAcquirers.find(a=>s(a.cnpj)===cnpj)?.name)}:x));const label=cnpj?s(activeAcquirers.find(a=>s(a.cnpj)===cnpj)?.name):'padrão da filial';await run(`brand-acq:${code}`,()=>salesCardBrandAcquirerSave({code,acquirer_cnpj:cnpj}),`${s(row.name)} direcionada para ${label}.`);}

  const filteredAcquirers=useMemo(()=>{const q=acquirerSearch.trim().toLowerCase();return acquirers.filter(a=>(!showEnabledAcquirers||a.active!==false)&&(q===''||s(a.name).toLowerCase().includes(q)||s(a.cnpj).replace(/\D/g,'').includes(q.replace(/\D/g,''))));},[acquirers,acquirerSearch,showEnabledAcquirers]);
  async function toggleAcquirer(row:Row){const cnpj=s(row.cnpj),active=row.active===false;setAcquirers(rows=>rows.map(x=>s(x.cnpj)===cnpj?{...x,active,preferred:active?x.preferred:false}:x));await run(`acq:${cnpj}`,()=>salesCardAcquirerSave({cnpj,active,preferred:active?Boolean(row.preferred):false}),`${s(row.name)} ${active?'habilitada':'desabilitada'}.`);}
  async function preferAcquirer(row:Row){const cnpj=s(row.cnpj);setAcquirers(rows=>rows.map(x=>({...x,active:s(x.cnpj)===cnpj?true:x.active,preferred:s(x.cnpj)===cnpj})));await run(`pref:${cnpj}`,()=>salesCardAcquirerSave({cnpj,active:true,preferred:true}),`${s(row.name)} definida como padrão da filial.`);}

  function patchInstallment(count:number,field:string,value:unknown){setInstallments(rows=>rows.map(x=>n(x.installments)===count?{...x,[field]:value}:x));}
  async function saveInstallment(row:Row){const count=n(row.installments);await run(`installment:${count}`,()=>salesCreditInstallmentSave({installments:count,active:row.active!==false,interest_percent:n(row.interest_percent)}),`Crédito ${count}x atualizado.`);}

  function clearTerm(){setTermId('');setTermName('');setTermMethod('crediario');setTermInstallments(1);setTermFirstDue(30);setTermInterval(30);setTermInterest(0);setTermFee(0);setTermLate(0);setTermGrace(0);setTermActive(true);}
  function editTerm(row:Row){setTermId(s(row.id));setTermName(s(row.name));setTermMethod(s(row.method)==='boleto'?'boleto':'crediario');setTermInstallments(Math.max(n(row.installments),1));setTermFirstDue(Math.max(n(row.first_due_days),0));setTermInterval(Math.max(n(row.interval_days),1));setTermInterest(Math.max(n(row.interest_percent),0));setTermFee(n(row.late_fee_percent));setTermLate(n(row.late_interest_percent));setTermGrace(n(row.late_grace_days));setTermActive(row.active!==false);document.getElementById('sales-term-editor')?.scrollIntoView({behavior:'smooth',block:'center'});}
  async function saveTerm(){if(!termName.trim()){setMessage('Informe o nome do plano de venda a prazo.');return;}await run('term-save',()=>salesPaymentTermSave({id:termId||null,name:termName.trim(),method:termMethod,installments:Math.max(termInstallments,1),first_due_days:Math.max(termFirstDue,0),interval_days:Math.max(termInterval,1),interest_percent:Math.max(termInterest,0),late_fee_percent:termFee,late_interest_percent:termLate,late_grace_days:termGrace,active:termActive},feesReady),termId?'Plano de venda a prazo atualizado.':'Plano de venda a prazo criado.');clearTerm();}
  async function toggleTerm(row:Row){await run(`term:${s(row.id)}`,()=>salesPaymentTermSave({id:s(row.id),name:s(row.name),method:s(row.method),installments:n(row.installments)||1,first_due_days:n(row.first_due_days),interval_days:n(row.interval_days)||30,interest_percent:n(row.interest_percent),late_fee_percent:n(row.late_fee_percent),late_interest_percent:n(row.late_interest_percent),late_grace_days:n(row.late_grace_days),active:row.active===false},feesReady),`Plano ${row.active===false?'ativado':'desativado'}.`);}

  const example=lateCharges(100,{feePercent:termFee,interestPercent:termLate,graceDays:termGrace},termGrace+30);

  return <div className="erp-sales-options-shell">
    {!feesReady&&<div className="erp-sales-routing-warning">Juros do cartão e multa por atraso ficam disponíveis depois de aplicar a migração 20261228100000 no Supabase.</div>}
    <section className="erp-module-card erp-sales-options-intro">
      <div><small>CENTRAL DE VENDAS</small><h2>Opções de Vendas</h2><p>Defina aqui o que estará disponível nas vendas do Gestão e do ThorPDV: meios de pagamento, cartões, parcelamentos e condições de venda a prazo.</p></div>
      <span className="erp-sales-options-badge">Configuração central</span>
    </section>

    <section className="erp-module-card erp-sales-options-section">
      <div className="erp-sales-options-head"><div><small>FORMAS DE PAGAMENTO</small><h2>Meios aceitos pela empresa</h2><p>Ative apenas as formas utilizadas na operação. A opção Venda a Prazo usa os planos configurados mais abaixo.</p></div></div>
      <div className="erp-payment-method-grid">{methods.map(row=>{const code=s(row.code);return <article className={`erp-payment-method-card ${row.active===false?'off':''}`} key={code}><div><strong>{s(row.name)}</strong><small>{code}</small></div><label className="erp-switch"><input type="checkbox" checked={row.active!==false} onChange={e=>patchMethod(code,'active',e.target.checked)}/><span/></label><input value={s(row.name)} onChange={e=>patchMethod(code,'name',e.target.value)} aria-label={`Nome de ${code}`}/><button className="erp-ghost" disabled={busy===`method:${code}`} onClick={()=>saveMethod(row)}>{busy===`method:${code}`?'Salvando...':'Salvar'}</button></article>})}</div>
    </section>

    <section className="erp-module-card erp-sales-options-section">
      <div className="erp-sales-options-head"><div><small>CARTÕES</small><h2>Bandeiras e roteamento por credenciadora</h2><p>Ative as bandeiras aceitas e escolha, dentro de cada bandeira, qual credenciadora deve ser usada nesta filial. Você pode usar credenciadoras diferentes por bandeira.</p></div></div>
      <div className="erp-brand-routing-grid">{brands.map(row=>{const code=s(row.code),active=row.active!==false,current=s(row.acquirer_cnpj);return <article className={`erp-brand-route ${active?'on':'off'}`} key={code}><div className="erp-brand-route-head"><div><b>{s(row.name)}</b><small>{active?'Bandeira ativa':'Bandeira desativada'}</small></div><label className="erp-switch"><input type="checkbox" checked={active} disabled={busy===`brand:${code}`} onChange={()=>toggleBrand(row)}/><span/></label></div><label><span>Credenciadora desta bandeira</span><select value={current} disabled={!active||busy===`brand-acq:${code}`} onChange={e=>void routeBrand(row,e.target.value)}><option value="">Padrão da filial{defaultAcquirer?` — ${s(defaultAcquirer.name)}`:''}</option>{activeAcquirers.map(a=><option key={s(a.cnpj)} value={s(a.cnpj)}>{s(a.name)}</option>)}</select></label><div className="erp-brand-route-foot"><span>{current?'Roteamento específico':'Usando roteamento padrão'}</span>{current&&<strong>{s(row.acquirer_name)||s(activeAcquirers.find(a=>s(a.cnpj)===current)?.name)}</strong>}</div></article>})}</div>
      {!activeAcquirers.length&&<div className="erp-sales-routing-warning">Habilite ao menos uma credenciadora na seção abaixo para poder vinculá-la às bandeiras.</div>}
    </section>

    <section className="erp-module-card erp-sales-options-section">
      <div className="erp-sales-options-head"><div><small>CARTÕES</small><h2>Credenciadoras disponíveis</h2><p>Habilite aqui as adquirentes com as quais a filial trabalha. A marcada como padrão será usada somente quando uma bandeira não tiver credenciadora específica.</p></div><div className="erp-acquirer-filters"><input value={acquirerSearch} onChange={e=>setAcquirerSearch(e.target.value)} placeholder="Buscar por nome ou CNPJ"/><label><input type="checkbox" checked={showEnabledAcquirers} onChange={e=>setShowEnabledAcquirers(e.target.checked)}/> Somente habilitadas</label></div></div>
      <div className="erp-acquirer-list">{filteredAcquirers.map(row=>{const cnpj=s(row.cnpj),active=row.active!==false,preferred=Boolean(row.preferred);return <article className={`erp-acquirer-row ${active?'enabled':''}`} key={cnpj}><label className="erp-switch"><input type="checkbox" checked={active} onChange={()=>toggleAcquirer(row)}/><span/></label><div><strong>{s(row.name)}</strong><small>CNPJ {cnpj} · Status {s(row.status||'Ativo')}</small></div><button type="button" className={`erp-preferred ${preferred?'active':''}`} disabled={!active||busy===`pref:${cnpj}`} onClick={()=>preferAcquirer(row)}>{preferred?'★ Padrão da filial':'☆ Usar como padrão'}</button></article>})}{!filteredAcquirers.length&&<div className="erp-empty">Nenhuma credenciadora encontrada para o filtro.</div>}</div>
    </section>

    <section className="erp-module-card erp-sales-options-section">
      <div className="erp-sales-options-head"><div><small>CARTÃO DE CRÉDITO</small><h2>Parcelamento e juros de 1x a 12x</h2><p>Defina quantas vezes a loja aceita e os juros de cada opção. No Crédito, o operador escolhe somente a quantidade de parcelas.</p></div></div>
      <div className="erp-fee-choice" role="radiogroup" aria-label="Quem paga os juros do parcelamento">
        <label className={chargeInterest?'':'on'}><input type="radio" name="card-interest" checked={!chargeInterest} disabled={!feesReady||busy==='card-interest'} onChange={()=>void saveInterestMode(false)}/><span><b>A loja absorve</b><small>O cliente paga o valor da venda. O percentual é só informativo.</small></span></label>
        <label className={chargeInterest?'on':''}><input type="radio" name="card-interest" checked={chargeInterest} disabled={!feesReady||busy==='card-interest'} onChange={()=>void saveInterestMode(true)}/><span><b>O cliente paga</b><small>Os juros são somados ao valor passado na maquininha, na Nova Venda e no totem.</small></span></label>
      </div>
      <div className="erp-installment-grid">{installments.map(row=>{const count=n(row.installments);return <article key={count} className={row.active===false?'off':''}><div><strong>{count}x</strong><label className="erp-switch"><input type="checkbox" checked={row.active!==false} onChange={e=>patchInstallment(count,'active',e.target.checked)}/><span/></label></div><label>Juros %<input type="number" min="0" max="100" step="0.01" value={n(row.interest_percent)} onChange={e=>patchInstallment(count,'interest_percent',Math.max(n(e.target.value),0))}/></label>{chargeInterest&&<small className="erp-fee-example">R$ 100 vira {money(100+cardInterest(100,row.interest_percent))}</small>}<button className="erp-ghost" disabled={busy===`installment:${count}`} onClick={()=>saveInstallment(row)}>Salvar</button></article>})}</div>
      <p className="erp-fee-note">No cartão não existe multa por atraso para a loja configurar: quem recebe do cliente é o banco do cartão, e a loja recebe da credenciadora.</p>
    </section>

    <section id="sales-term-editor" className="erp-module-card erp-sales-options-section">
      <div className="erp-sales-options-head"><div><small>VENDA A PRAZO</small><h2>Boleto e Crediário</h2><p>Estas condições são usadas pelos Pedidos de Venda e pelo ThorPDV. O acréscimo é somado na venda; a multa e os juros só entram quando a parcela é recebida em atraso.</p></div><button className="erp-ghost" onClick={clearTerm}>Novo plano</button></div>
      <div className="erp-term-config-grid"><label>Nome do plano<input value={termName} onChange={e=>setTermName(e.target.value)} placeholder="Ex.: Crediário 3x 30/60/90"/></label><label>Modalidade<select value={termMethod} onChange={e=>setTermMethod(e.target.value as 'crediario'|'boleto')}><option value="crediario">Crediário</option><option value="boleto">Boleto</option></select></label><label>Parcelas<input type="number" min="1" max="60" value={termInstallments} onChange={e=>setTermInstallments(Math.max(n(e.target.value),1))}/></label><label>1º vencimento<input type="number" min="0" value={termFirstDue} onChange={e=>setTermFirstDue(Math.max(n(e.target.value),0))}/><small>dias</small></label><label>Intervalo<input type="number" min="1" value={termInterval} onChange={e=>setTermInterval(Math.max(n(e.target.value),1))}/><small>dias</small></label><label>Acréscimo do plano %<input type="number" min="0" step="0.01" value={termInterest} onChange={e=>setTermInterest(Math.max(n(e.target.value),0))}/></label><label>Multa por atraso %<input type="number" min="0" max="100" step="0.01" value={termFee} disabled={!feesReady} onChange={e=>setTermFee(Math.min(Math.max(n(e.target.value),0),100))}/><small>uma vez</small></label><label>Juros de mora %<input type="number" min="0" max="100" step="0.01" value={termLate} disabled={!feesReady} onChange={e=>setTermLate(Math.min(Math.max(n(e.target.value),0),100))}/><small>ao mês, por dia</small></label><label>Carência<input type="number" min="0" max="90" value={termGrace} disabled={!feesReady} onChange={e=>setTermGrace(Math.min(Math.max(Math.trunc(n(e.target.value)),0),90))}/><small>dias</small></label><label className="erp-term-active"><input type="checkbox" checked={termActive} onChange={e=>setTermActive(e.target.checked)}/> Plano ativo</label><button className="erp-primary" disabled={busy==='term-save'} onClick={saveTerm}>{busy==='term-save'?'Salvando...':termId?'Atualizar plano':'Adicionar plano'}</button></div>
      <p className="erp-fee-note">{termFee||termLate?<>Exemplo: uma parcela de R$ 100,00 com {termGrace+30} dias de atraso cobra {money(example.fee)} de multa e {money(example.interest)} de juros, total <b>{money(100+example.fee+example.interest)}</b>. </>:<>Use os campos de multa e juros para cobrar o atraso. <button type="button" className="erp-link" disabled={!feesReady} onClick={()=>{setTermFee(2);setTermLate(1);}}>Usar 2% de multa e 1% ao mês</button> </>}{termFee>2&&<strong>Em venda ao consumidor, a lei limita a multa a 2%. </strong>}Vale para as vendas feitas depois de salvar.</p>
      <div className="erp-term-list">{terms.map(row=><article key={s(row.id)} className={row.active===false?'off':''}><div><strong>{s(row.name)}</strong><span>{s(row.method)==='boleto'?'Boleto':'Crediário'} · {n(row.installments)}x · 1º em {n(row.first_due_days)} dias · intervalo {n(row.interval_days)} dias · acréscimo {pct(row.interest_percent)}% · {lateText(row)}</span></div><div><button className="erp-ghost" onClick={()=>editTerm(row)}>Editar</button><button className="erp-ghost" disabled={busy===`term:${s(row.id)}`} onClick={()=>toggleTerm(row)}>{row.active===false?'Ativar':'Desativar'}</button></div></article>)}</div>
    </section>

    {message&&<div className="erp-sales-options-message">{message}</div>}
  </div>;
}
