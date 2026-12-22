'use client';

import {useEffect,useRef,useState} from 'react';
import {cnpjValid,cpfValid,digits,documentLabel,documentValid,fmtCep,fmtDocument} from '@/lib/br-document';
import {partyList,partySave} from './party-actions';
import {SaleIcon} from './sale-icons';
import styles from './sale-studio.module.css';

type Row=Record<string,unknown>;
const str=(v:unknown)=>String(v??'');

/** Cliente da venda. Sem `id` é só o CPF/CNPJ na nota, sem cadastro. */
export type SaleCustomer={id:string;name:string;document:string};
export type CustomerSeed={name:string;document:string};
export const customerLabel=(c:SaleCustomer|null)=>!c?'Consumidor não identificado':c.id?c.name:`Consumidor · ${documentLabel(c.document)} ${fmtDocument(c.document)}`;
const toCustomer=(r:Row):SaleCustomer=>({id:str(r.id),name:str(r.name),document:digits(r.document)});

/** Busca por nome ou CPF/CNPJ. Cadastros antigos podem ter o documento com pontuação. */
async function findCustomers(query:string){
  const d=digits(query);
  const isDocument=d.length>=3&&!/[a-zà-ú]/i.test(query);
  let r=await partyList('customers',isDocument?d:query);
  if(r.ok&&isDocument&&!r.data.length)r=await partyList('customers',fmtDocument(d));
  return {ok:r.ok,error:r.error,data:(r.data as Row[]).filter(x=>x.active!==false)};
}

/** Limite disponível para Crediário (saldo "Crédito em loja"). `null` quando não deu para consultar. */
export async function crediarioLimit(c:SaleCustomer):Promise<number|null>{
  const r=await partyList('customers',c.name).catch(()=>null);
  const row=r?.ok?(r.data as Row[]).find(x=>str(x.id)===c.id):undefined;
  const value=row?.store_credit_balance;
  return value===undefined||value===null||!Number.isFinite(Number(value))?null:Number(value);
}

export function SaleCustomerPicker({value,onChange,onRegister,registeredOnly=false,inline=false}:{
  value:SaleCustomer|null;onChange:(c:SaleCustomer|null)=>void;onRegister:(seed:CustomerSeed)=>void;registeredOnly?:boolean;inline?:boolean;
}){
  const [query,setQuery]=useState('');
  const [open,setOpen]=useState(false);
  const [rows,setRows]=useState<Row[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const request=useRef(0);
  const box=useRef<HTMLDivElement>(null);
  const q=query.trim();
  const typedDigits=digits(q);
  const onlyDigits=typedDigits.length>0&&!/[a-zà-ú]/i.test(q);
  const isValidDocument=onlyDigits&&documentValid(typedDigits);
  const wrongDocument=onlyDigits&&(typedDigits.length===11||typedDigits.length===14)&&!isValidDocument;

  useEffect(()=>{
    const current=++request.current;
    if(q.length<2)return;
    const timer=window.setTimeout(()=>{
      void findCustomers(q).then(r=>{
        if(current!==request.current)return;
        setLoading(false);setRows(r.data.slice(0,8));
        setError(r.ok?'':'Não foi possível pesquisar os clientes.');
      }).catch(()=>{if(current===request.current){setLoading(false);setRows([]);setError('Não foi possível pesquisar os clientes.');}});
    },250);
    return()=>window.clearTimeout(timer);
  },[q]);

  useEffect(()=>{
    if(!open)return;
    const away=(e:MouseEvent)=>{if(!box.current?.contains(e.target as Node))setOpen(false)};
    document.addEventListener('mousedown',away);
    return()=>document.removeEventListener('mousedown',away);
  },[open]);

  function type(next:string){
    const raw=/^[\d.\-/\s]+$/.test(next)?fmtDocument(next):next;
    setQuery(raw);setOpen(true);setRows([]);setError('');setLoading(raw.trim().length>=2);
  }
  function choose(c:SaleCustomer){onChange(c);setQuery('');setRows([]);setOpen(false);}
  function register(){setOpen(false);onRegister({name:onlyDigits?'':q,document:isValidDocument?typedDigits:''});setQuery('');}
  function applyDocument(){if(isValidDocument)choose({id:'',name:'',document:typedDigits});}
  function keyDown(e:React.KeyboardEvent){
    if(e.key==='Escape'&&open){e.stopPropagation();setOpen(false);return;}
    if(e.key!=='Enter')return;
    e.preventDefault();
    if(loading)return;
    if(rows.length===1)choose(toCustomer(rows[0]));
    else if(!rows.length&&isValidDocument&&!registeredOnly)applyDocument();
  }

  return <div ref={box} data-thor-feedback-ui="true" className={`${styles.cust} ${inline?styles.custInline:''}`}>
    <span className={styles.pickerGlyph}><SaleIcon.user size={20}/></span>
    {value?<>
      <span className={styles.custText}><small>{value.id?'Cliente':`${documentLabel(value.document)} na nota`}</small><b title={customerLabel(value)}>{value.id?value.name:fmtDocument(value.document)}</b>{value.id&&<em>{value.document?`${documentLabel(value.document)} ${fmtDocument(value.document)}`:'Sem CPF no cadastro'}</em>}</span>
      <button type="button" className={styles.custClear} onClick={()=>{onChange(null);setQuery('')}} aria-label="Remover cliente da venda" title="Remover cliente">×</button>
    </>:<label className={styles.custText}><small>Cliente</small>
      <input value={query} onChange={e=>type(e.target.value)} onFocus={()=>setOpen(true)} onClick={()=>setOpen(true)} onKeyDown={keyDown} placeholder="Nome ou CPF" autoComplete="off" aria-label="Pesquisar cliente por nome ou CPF"/>
    </label>}

    {open&&!value&&<div className={styles.custPop}>
      {q.length<2?<p>{registeredOnly?'Digite o nome ou o CPF para localizar o cliente.':'Digite o nome ou o CPF. Para só incluir o CPF na nota, digite o número completo.'}</p>
        :loading?<p>Pesquisando...</p>
        :error?<p className={styles.custWarn}>{error}</p>
        :rows.length?<ul>{rows.map(r=><li key={str(r.id)}><button type="button" onClick={()=>choose(toCustomer(r))}><b>{str(r.name)}</b><span>{digits(r.document)?fmtDocument(r.document):'Sem CPF'}{str(r.city)?` · ${str(r.city)}`:''}</span></button></li>)}</ul>
        :<p>Nenhum cliente encontrado.</p>}
      {wrongDocument&&<p className={styles.custWarn}>{typedDigits.length===14?'CNPJ':'CPF'} inválido. Confira os números.</p>}
      {isValidDocument&&!registeredOnly&&<button type="button" className={styles.custUse} onClick={applyDocument}><SaleIcon.document size={17}/>Usar só o {documentLabel(typedDigits)} na nota</button>}
      <button type="button" className={styles.custNew} onClick={register}><SaleIcon.plusCircle size={17}/>Cadastrar cliente</button>
    </div>}
  </div>;
}

const EMPTY={name:'',document:'',phone:'',postal_code:'',street:'',number:'',complement:'',district:'',city:'',state:'',ibge_city_code:''};
type Form=typeof EMPTY;

export function SaleCustomerRegister({seed,onClose,onDone}:{seed:CustomerSeed;onClose:()=>void;onDone:(c:SaleCustomer)=>void}){
  const [form,setForm]=useState<Form>({...EMPTY,name:seed.name,document:fmtDocument(seed.document)});
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [existing,setExisting]=useState<SaleCustomer|null>(null);
  const [cepHint,setCepHint]=useState('');
  const lastCep=useRef('');
  const set=(key:keyof Form,value:string)=>{setForm(f=>({...f,[key]:value}));setError('');if(key==='document')setExisting(null);};

  async function lookupCep(raw:string){
    const cep=digits(raw);
    if(cep.length!==8||lastCep.current===cep)return;
    lastCep.current=cep;setCepHint('Consultando CEP...');
    try{
      const res=await fetch(`/api/lookup/cep?cep=${cep}`);
      const body=await res.json() as {ok?:boolean;data?:Partial<Form>};
      if(lastCep.current!==cep)return;
      if(!res.ok||!body.ok||!body.data)throw new Error('cep');
      const d=body.data;
      setForm(f=>({...f,street:d.street||f.street,district:d.district||f.district,city:d.city||f.city,state:d.state||f.state,ibge_city_code:d.ibge_city_code||''}));
      setCepHint('');
    }catch{if(lastCep.current===cep){lastCep.current='';setCepHint('CEP não localizado. Preencha o endereço.');}}
  }

  async function save(){
    if(saving)return;
    const name=form.name.trim();
    const doc=digits(form.document);
    const cep=digits(form.postal_code);
    if(name.length<3){setError('Informe o nome do cliente.');return;}
    if(!cpfValid(doc)&&!cnpjValid(doc)){setError(doc?'CPF ou CNPJ inválido. Confira os números.':'Informe o CPF do cliente.');return;}
    if(cep&&cep.length!==8){setError('O CEP deve ter 8 números.');return;}
    setSaving(true);setError('');
    try{
      // Evita dois cadastros com o mesmo CPF.
      const found=await findCustomers(doc);
      if(!found.ok){setError('Não foi possível verificar se o CPF já está cadastrado. Tente de novo.');return;}
      const same=found.data.find(r=>digits(r.document)===doc);
      if(same){setExisting(toCustomer(same));return;}
      const r=await partySave('customers',{...form,name,document:doc,postal_code:cep,type:doc.length===14?'PJ':'PF',active:true});
      if(!r.ok||!r.id){setError(`Não foi possível cadastrar: ${str(r.error||'tente novamente')}`);return;}
      onDone({id:str(r.id),name,document:doc});
    }catch{setError('Falha de conexão ao cadastrar o cliente.');}
    finally{setSaving(false);}
  }

  const input=(key:keyof Form,label:string,extra:React.InputHTMLAttributes<HTMLInputElement>={},size='')=><label className={size}><span>{label}</span><input value={form[key]} onChange={e=>set(key,e.target.value)} autoComplete="off" {...extra}/></label>;

  return <div className={styles.overlay} data-thor-feedback-ui="true" role="presentation">
    <form className={styles.sheet} role="dialog" aria-modal="true" aria-label="Cadastrar cliente" onSubmit={e=>{e.preventDefault();void save();}}>
      <header className={styles.sheetHead}><div><small>CLIENTE</small><h3>Cadastrar cliente</h3></div><button type="button" className={styles.sheetX} onClick={onClose} disabled={saving} aria-label="Fechar">×</button></header>
      <div className={styles.regForm}>
        {input('name','Nome *',{autoFocus:true,maxLength:120},styles.regWide)}
        {input('document','CPF ou CNPJ *',{inputMode:'numeric',onChange:e=>set('document',fmtDocument(e.target.value))},styles.regHalf)}
        {input('phone','Telefone',{inputMode:'tel',maxLength:20},styles.regHalf)}
        {input('postal_code','CEP',{inputMode:'numeric',onChange:e=>{const v=fmtCep(e.target.value);set('postal_code',v);void lookupCep(v);}})}
        {input('street','Endereço',{maxLength:120},styles.regRest)}
        {input('number','Número',{maxLength:20})}
        {input('complement','Complemento',{maxLength:60})}
        {input('district','Bairro',{maxLength:60},styles.regHalf)}
        {input('city','Cidade',{maxLength:60,onChange:e=>{set('city',e.target.value);set('ibge_city_code','');}},styles.regRest)}
        {input('state','UF',{maxLength:2,onChange:e=>set('state',e.target.value.replace(/[^a-z]/gi,'').toUpperCase())})}
      </div>
      {cepHint&&<p className={styles.receiptLead}>{cepHint}</p>}
      {existing&&<div className={styles.custExists}><span>Já existe cadastro com este documento: <b>{existing.name}</b></span><button type="button" className={styles.okBtn} onClick={()=>onDone(existing)}>Usar este cliente</button></div>}
      {error&&<p className={styles.sheetError} role="alert">{error}</p>}
      <footer className={styles.sheetFoot}><button type="button" className={styles.ghostBtn} onClick={onClose} disabled={saving}>Cancelar</button><button type="submit" className={styles.okBtn} disabled={saving||!!existing}>{saving?'Salvando...':'Cadastrar e usar na venda'}</button></footer>
    </form>
  </div>;
}
