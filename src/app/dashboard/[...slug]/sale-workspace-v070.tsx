'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { dashboardLoad } from '../actions';
import { PaymentGlyph, SaleIcon } from './sale-icons';
import styles from './sale-studio.module.css';
import { erpCreateSale } from './actions';
import { erpSaleCatalogSearch } from './sale-catalog-actions';
import { SaleUserCashControl } from './sale-user-cash-control';
import { SalePrintControl } from './sale-print-control';

type Row=Record<string,unknown>;
type CartItem={product_id:string;name:string;sku:string;unit:string;quantity:number;price:number;discount:number;stock:number;image?:string};
type DayStats={total:number;count:number;ticket:number;change:number|null};
const RECENT_KEY='thor:sale:recent:v1';
const localDay=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
type SalesOptions={payment_methods:Row[];payment_terms:Row[];card_brands:Row[];card_acquirers:Row[];credit_installments:Row[]};
type DiscountTarget={scope:'item'|'sale';index?:number}|null;
const money=(v:unknown)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(v??0));
const num=(v:unknown)=>{const n=Number(v??0);return Number.isFinite(n)?n:0};
const str=(v:unknown)=>String(v??'');
const productImage=(p:Row)=>str(p.image_url||p.menu_image_url||p.self_service_image_url||'');

export function SaleWorkspaceV070({customers,priceTables,salesOptions}:{customers:Row[];priceTables:Row[];salesOptions:SalesOptions}){
  const methods=salesOptions.payment_methods.filter(x=>x.active!==false&&str(x.code)!=='term_sale');
  const terms=salesOptions.payment_terms.filter(x=>x.active!==false);
  const brands=salesOptions.card_brands.filter(x=>x.active!==false);
  const acquirers=salesOptions.card_acquirers.filter(x=>x.active!==false);
  const creditInstallments=salesOptions.credit_installments.filter(x=>x.active!==false).sort((a,b)=>num(a.installments)-num(b.installments));
  const defaultMethod=methods.find(x=>str(x.code)==='pix')??methods[0];
  const defaultBrand=brands[0];
  const defaultAcquirer=acquirers.find(x=>Boolean(x.preferred))??acquirers[0];
  const defaultInst=creditInstallments[0];

  const [tableId,setTableId]=useState('');
  const [catalog,setCatalog]=useState<Row[]>([]);
  const [catalogLoading,setCatalogLoading]=useState(false);
  const catalogRequest=useRef(0);
  const [resolvedTable,setResolvedTable]=useState('');
  const [customer,setCustomer]=useState('');
  const [search,setSearch]=useState('');
  const [qty,setQty]=useState(1);
  const [cart,setCart]=useState<CartItem[]>([]);
  const [saleDiscount,setSaleDiscount]=useState(0);
  const [discountTarget,setDiscountTarget]=useState<DiscountTarget>(null);
  const [discountMode,setDiscountMode]=useState<'percent'|'value'>('percent');
  const [discountInput,setDiscountInput]=useState(0);
  const [condition,setCondition]=useState<'immediate'|'term'>('immediate');
  const [method,setMethod]=useState(str(defaultMethod?.code||''));
  const [entryMethod,setEntryMethod]=useState(str(defaultMethod?.code||''));
  const [entryAmount,setEntryAmount]=useState(0);
  const [termId,setTermId]=useState('');
  const [cardBrand,setCardBrand]=useState(str(defaultBrand?.code||''));
  const [cardAcquirer,setCardAcquirer]=useState(str(defaultAcquirer?.cnpj||''));
  const [cardInstallments,setCardInstallments]=useState(Math.max(num(defaultInst?.installments),1));
  const [entryCardBrand,setEntryCardBrand]=useState(str(defaultBrand?.code||''));
  const [entryCardAcquirer,setEntryCardAcquirer]=useState(str(defaultAcquirer?.cnpj||''));
  const [entryCardInstallments,setEntryCardInstallments]=useState(Math.max(num(defaultInst?.installments),1));
  const [message,setMessage]=useState('');
  const [saving,setSaving]=useState(false);
  const [recent,setRecent]=useState<Row[]>([]);
  const [stats,setStats]=useState<DayStats|null>(null);
  const searchRef=useRef<HTMLInputElement>(null);
  const finishRef=useRef<()=>void>(()=>{});

  useEffect(()=>{
    const q=search.trim();
    const request=++catalogRequest.current;
    if(!q){
      setCatalog([]);
      setCatalogLoading(false);
      return;
    }
    setCatalog([]);
    setCatalogLoading(true);
    const timer=window.setTimeout(()=>{
      void erpSaleCatalogSearch(tableId||undefined,q,40).then(r=>{
        if(request!==catalogRequest.current)return;
        setCatalogLoading(false);
        if(r.ok){
          setCatalog(r.data);
          setResolvedTable(String(r.price_table_id??''));
        }else{
          setCatalog([]);
          setMessage(String(r.error??'Falha ao pesquisar catálogo'));
        }
      }).catch(error=>{
        if(request!==catalogRequest.current)return;
        setCatalogLoading(false);
        setCatalog([]);
        setMessage(error instanceof Error?error.message:'Falha ao pesquisar catálogo');
      });
    },180);
    return()=>window.clearTimeout(timer);
  },[search,tableId]);

  useEffect(()=>{
    if(!method&&defaultMethod)setMethod(str(defaultMethod.code));
    if(!entryMethod&&defaultMethod)setEntryMethod(str(defaultMethod.code));
  },[defaultMethod,entryMethod,method]);

  useEffect(()=>{
    try{const saved=JSON.parse(localStorage.getItem(RECENT_KEY)||'[]');if(Array.isArray(saved))setRecent(saved.slice(0,8));}catch{}
  },[]);

  async function loadStats(){
    const today=new Date();const yesterday=new Date(today);yesterday.setDate(today.getDate()-1);
    const r=await dashboardLoad(localDay(yesterday),localDay(today)).catch(()=>null);
    if(!r||r.ok===false){setStats(null);return;}
    const rows=Array.isArray(r.daily_evolution)?r.daily_evolution as Row[]:[];
    const day=(d:Date)=>rows.find(x=>str(x.report_day).slice(0,10)===localDay(d));
    const t=day(today),y=day(yesterday);
    const total=num(t?.net_revenue),count=num(t?.sales_count),before=num(y?.net_revenue);
    setStats({total,count,ticket:count>0?total/count:0,change:before>0?(total-before)/before*100:null});
  }
  useEffect(()=>{void loadStats()},[]);

  useEffect(()=>{
    const onKey=(e:KeyboardEvent)=>{if(e.key==='F10'){e.preventDefault();finishRef.current();}};
    window.addEventListener('keydown',onKey);
    return()=>window.removeEventListener('keydown',onKey);
  },[]);

  const subtotal=useMemo(()=>cart.reduce((s,i)=>s+(i.quantity*i.price-i.discount),0),[cart]);
  const total=Math.max(subtotal-saleDiscount,0);
  const remaining=Math.max(total-entryAmount,0);
  const selectedTerm=terms.find(x=>str(x.id)===termId);
  const interest=num(selectedTerm?.interest_percent);
  const installments=Math.max(num(selectedTerm?.installments),1);
  const interestAmount=condition==='term'?remaining*interest/100:0;
  const financed=remaining+interestAmount;
  const isImmediateCard=method==='credit_card'||method==='debit_card';
  const isEntryCard=entryMethod==='credit_card'||entryMethod==='debit_card';
  const hasSearch=search.trim().length>0;

  const filteredCatalog=useMemo(()=>catalog.filter(p=>num(p.stock)>0).slice(0,40),[catalog]);

  async function searchCatalogNow(){
    const q=search.trim();
    if(!q)return [] as Row[];
    const request=++catalogRequest.current;
    setCatalogLoading(true);
    const r=await erpSaleCatalogSearch(tableId||undefined,q,40);
    if(request!==catalogRequest.current)return [] as Row[];
    setCatalogLoading(false);
    if(!r.ok){setCatalog([]);setMessage(String(r.error??'Falha ao pesquisar catálogo'));return [] as Row[];}
    setCatalog(r.data);
    setResolvedTable(String(r.price_table_id??''));
    return r.data.filter(p=>num(p.stock)>0).slice(0,40);
  }

  function addProduct(p:Row|null|undefined){
    if(!p)return;
    const available=num(p.stock);
    if(qty<=0){setMessage('Quantidade inválida.');return;}
    if(qty>available){setMessage(`Estoque insuficiente. Disponível: ${available}.`);return;}
    const price=num(p.effective_price);
    const id=str(p.id);
    let added=true;
    setCart(current=>{
      const index=current.findIndex(i=>i.product_id===id&&i.discount===0);
      if(index<0)return [...current,{product_id:id,name:str(p.name),sku:str(p.sku??''),unit:str(p.unit??'UN'),quantity:qty,price,discount:0,stock:available,image:productImage(p)}];
      const next=[...current];
      const merged=next[index].quantity+qty;
      if(merged>available){setMessage(`Estoque insuficiente. Disponível: ${available}.`);added=false;return current;}
      next[index]={...next[index],quantity:merged};
      return next;
    });
    if(added){setQty(1);setSearch('');setCatalog([]);setMessage('');rememberProduct(p);}
  }
  function rememberProduct(p:Row){
    const item={id:str(p.id),name:str(p.name),sku:str(p.sku??''),barcode:str(p.barcode??''),unit:str(p.unit??'UN'),effective_price:num(p.effective_price),stock:num(p.stock),image_url:productImage(p)};
    setRecent(current=>{const next=[item,...current.filter(x=>str(x.id)!==item.id)].slice(0,8);try{localStorage.setItem(RECENT_KEY,JSON.stringify(next));}catch{}return next;});
  }
  /** Produto da lista de recentes: consulta preço e estoque atuais antes de adicionar. */
  async function addRecent(p:Row){
    const r=await erpSaleCatalogSearch(tableId||undefined,str(p.barcode||p.sku||p.name),20);
    if(!r.ok){setMessage(String(r.error??'Falha ao consultar o produto'));return;}
    const fresh=r.data.find(x=>str(x.id)===str(p.id));
    if(!fresh||num(fresh.stock)<=0){setMessage(`${str(p.name)} está sem estoque ou indisponível nesta tabela.`);return;}
    addProduct(fresh);
  }
  function changeQuantity(index:number,quantity:number){
    const item=cart[index];if(!item)return;
    if(quantity<=0){setCart(current=>current.filter((_,n)=>n!==index));return;}
    if(quantity>item.stock){setMessage(`Estoque insuficiente. Disponível: ${item.stock}.`);return;}
    setCart(current=>current.map((x,n)=>n===index?{...x,quantity,discount:Math.min(x.discount,quantity*x.price)}:x));
  }
  function cancelSale(){
    if(!cart.length&&saleDiscount===0)return;
    if(!window.confirm('Cancelar a venda em andamento? Todos os itens serão removidos.'))return;
    setCart([]);setSaleDiscount(0);setEntryAmount(0);setSearch('');setCatalog([]);setMessage('Venda cancelada.');
    searchRef.current?.focus();
  }
  async function searchKeyDown(e:React.KeyboardEvent<HTMLInputElement>){
    if(e.key!=='Enter'||!hasSearch)return;
    e.preventDefault();
    const matches=filteredCatalog.length?filteredCatalog:await searchCatalogNow();
    if(matches.length===1)addProduct(matches[0]);
  }

  function openDiscount(target:DiscountTarget){
    if(!target)return;
    const current=target.scope==='sale'?saleDiscount:cart[target.index??-1]?.discount??0;
    setDiscountTarget(target);setDiscountMode(current>0?'value':'percent');setDiscountInput(current>0?current:0);
  }
  function applyDiscount(){
    if(!discountTarget)return;
    const targetBase=discountTarget.scope==='sale'?subtotal:(()=>{const i=cart[discountTarget.index??-1];return i?i.quantity*i.price:0})();
    const raw=Math.max(discountInput,0);
    const value=discountMode==='percent'?targetBase*Math.min(raw,100)/100:Math.min(raw,targetBase);
    const rounded=Math.round(value*100)/100;
    if(discountTarget.scope==='sale')setSaleDiscount(rounded);
    else setCart(current=>current.map((i,n)=>n===discountTarget.index?{...i,discount:rounded}:i));
    setDiscountTarget(null);setDiscountInput(0);setMessage('');
  }
  function clearDiscount(){
    if(!discountTarget)return;
    if(discountTarget.scope==='sale')setSaleDiscount(0);
    else setCart(current=>current.map((i,n)=>n===discountTarget.index?{...i,discount:0}:i));
    setDiscountTarget(null);setDiscountInput(0);
  }

  function paymentPayload(paymentMethod:string,amount:number,brand:string,acquirer:string,inst:number){
    const card=paymentMethod==='credit_card'||paymentMethod==='debit_card';
    return {method:paymentMethod,amount,...(card?{provider:acquirer,card_brand_code:brand,card_acquirer_cnpj:acquirer,card_installments:paymentMethod==='credit_card'?inst:1}:{})};
  }
  function validateCard(paymentMethod:string,brand:string,acquirer:string,inst:number){
    if(paymentMethod!=='credit_card'&&paymentMethod!=='debit_card')return '';
    if(!brand)return 'Selecione a bandeira do cartão.';
    if(!acquirer)return 'Selecione a credenciadora do cartão em Opções de Vendas.';
    if(paymentMethod==='credit_card'&&!creditInstallments.some(x=>num(x.installments)===inst))return 'Selecione uma quantidade de parcelas habilitada em Opções de Vendas.';
    return '';
  }
  async function finish(){
    if(!cart.length)return;
    if(total<=0){setMessage('O total da venda precisa ser maior que zero.');return;}
    if(saleDiscount>subtotal){setMessage('Desconto da venda maior que o subtotal.');return;}
    if(condition==='immediate'&&!method){setMessage('Selecione uma forma de pagamento.');return;}
    if(condition==='term'&&!customer){setMessage('Venda a prazo exige cliente identificado.');return;}
    if(condition==='term'&&!selectedTerm){setMessage('Selecione um plano de venda a prazo configurado em Opções de Vendas.');return;}
    if(condition==='term'&&remaining<=0.009){setMessage('Não há saldo para financiar. Reduza a entrada ou use venda à vista.');return;}
    if(condition==='term'&&entryAmount>0&&!entryMethod){setMessage('Selecione a forma de pagamento da entrada.');return;}
    const cardError=condition==='immediate'?validateCard(method,cardBrand,cardAcquirer,cardInstallments):(entryAmount>0?validateCard(entryMethod,entryCardBrand,entryCardAcquirer,entryCardInstallments):'');
    if(cardError){setMessage(cardError);return;}
    setSaving(true);setMessage('');
    const payments=condition==='immediate'?[paymentPayload(method,total,cardBrand,cardAcquirer,cardInstallments)]:(entryAmount>0?[paymentPayload(entryMethod,entryAmount,entryCardBrand,entryCardAcquirer,entryCardInstallments)]:[]);
    const term=condition==='term'?{payment_term_id:termId}:null;
    const r=await erpCreateSale({customer_id:customer||null,price_table_id:tableId||resolvedTable||null,channel:'pdv',discount:saleDiscount,items:cart.map(i=>({product_id:i.product_id,quantity:i.quantity,discount:i.discount})),payments,term});
    setSaving(false);
    if(r.ok){
      const termInfo=r.term as Row|undefined;
      const customerName=customer?str(customers.find(c=>str(c.id)===customer)?.name):'Consumidor não identificado';
      window.dispatchEvent(new CustomEvent('thorgestao:sale-completed',{detail:{sale_id:str(r.sale_id??''),number:r.number,subtotal,discount:saleDiscount,total:num(r.total??total),items:cart.map(i=>({name:i.name,sku:i.sku,quantity:i.quantity,price:i.price,discount:i.discount})),payment:condition==='immediate'?str(method):'Venda a prazo',customer:customerName,date:new Date().toLocaleString('pt-BR')}}));
      setMessage(condition==='term'?`Venda nº ${String(r.number)} concluída. ${String(termInfo?.installments??installments)} parcela(s) de ${str(selectedTerm?.method)==='boleto'?'Boleto':'Crediário'} foram enviadas para Contas a Receber.`:`Venda nº ${String(r.number)} concluída e quitada por ${money(r.total)}.`);
      setCart([]);setSaleDiscount(0);setEntryAmount(0);setSearch('');setCatalog([]);
      void loadStats();
    }else setMessage(`Não foi possível finalizar: ${String(r.error??'erro')}`);
  }

  const paymentOptions=<><option value="">Selecione...</option>{methods.map(x=><option key={str(x.code)} value={str(x.code)}>{str(x.name)}</option>)}</>;
  const cardFields=(entry=false)=>{
    const payMethod=entry?entryMethod:method;
    const brand=entry?entryCardBrand:cardBrand;
    const acquirer=entry?entryCardAcquirer:cardAcquirer;
    const inst=entry?entryCardInstallments:cardInstallments;
    const setBrand=entry?setEntryCardBrand:setCardBrand;
    const setAcquirer=entry?setEntryCardAcquirer:setCardAcquirer;
    const setInst=entry?setEntryCardInstallments:setCardInstallments;
    return <div className="erp-so-card-options erp-sale-card-options"><label>Bandeira<select value={brand} onChange={e=>setBrand(e.target.value)}><option value="">Selecione...</option>{brands.map(x=><option key={str(x.code)} value={str(x.code)}>{str(x.name)}</option>)}</select></label><label>Credenciadora<select value={acquirer} onChange={e=>setAcquirer(e.target.value)}><option value="">Selecione...</option>{acquirers.map(x=><option key={str(x.cnpj)} value={str(x.cnpj)}>{str(x.name)} — {str(x.cnpj)}</option>)}</select></label>{payMethod==='credit_card'&&<label>Parcelas<select value={inst} onChange={e=>setInst(Math.max(num(e.target.value),1))}>{creditInstallments.map(x=><option key={num(x.installments)} value={num(x.installments)}>{num(x.installments)}x{num(x.interest_percent)>0?` · taxa ${num(x.interest_percent).toLocaleString('pt-BR')}%`:''}</option>)}</select></label>}</div>;
  };

  const canFinish=cart.length>0&&!saving&&!(condition==='term'&&!customer)&&methods.length>0;
  // Atalho F10: a função mais recente fica na ref, atualizada depois de cada render.
  useEffect(()=>{finishRef.current=()=>{if(canFinish)void finish();};});

  const modalBase=discountTarget?.scope==='sale'?subtotal:(discountTarget?.scope==='item'&&discountTarget.index!==undefined?((cart[discountTarget.index]?.quantity??0)*(cart[discountTarget.index]?.price??0)):0);
  const modalPreview=discountMode==='percent'?modalBase*Math.min(Math.max(discountInput,0),100)/100:Math.min(Math.max(discountInput,0),modalBase);

  const shownProducts=hasSearch?filteredCatalog:recent;
  const itemCount=cart.reduce((s,i)=>s+i.quantity,0);
  const tableName=tableId?str(priceTables.find(t=>str(t.id)===tableId)?.name):'Tabela padrão vigente';
  const customerName=customer?str(customers.find(c=>str(c.id)===customer)?.name):'Consumidor não identificado';

  return <div className={styles.studio}>
    <div className={styles.actions}>
      <Link href="/dashboard/vendas/pedidos" className={styles.action} prefetch={false}><SaleIcon.document size={18}/>Pré-venda</Link>
      <Link href="/dashboard/vendas" className={styles.action} prefetch={false} title="Sangrias são registradas no ThorPDV; aqui você consulta as operações do caixa."><SaleIcon.minusCircle size={18}/>Sangria</Link>
      <Link href="/dashboard/vendas" className={styles.action} prefetch={false} title="Suprimentos são registrados no ThorPDV; aqui você consulta as operações do caixa."><SaleIcon.plusCircle size={18}/>Suprimento</Link>
      <button type="button" className={`${styles.action} ${styles.cancel}`} onClick={cancelSale} disabled={!cart.length&&saleDiscount===0}><SaleIcon.trash size={18}/>Cancelar Venda</button>
    </div>
    <div className={styles.controls}><SalePrintControl/><SaleUserCashControl/></div>

    <div className={styles.topRow}>
      <div className={styles.findBar}>
        <label className={styles.findBox}>
          <SaleIcon.search size={22}/>
          <input ref={searchRef} value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={searchKeyDown} placeholder="Digite o código, nome ou código de barras do produto..." autoComplete="off" autoFocus aria-label="Pesquisar produto"/>
        </label>
        <button type="button" className={styles.scanButton} title="Leitor de código de barras: aponte o leitor com o campo de busca selecionado" onClick={()=>searchRef.current?.focus()}><SaleIcon.barcode size={30}/></button>
      </div>
      <label className={styles.picker}>
        <span className={styles.pickerGlyph}><SaleIcon.grid size={20}/></span>
        <span className={styles.pickerText}><small>Tabela</small><b>{tableName}</b></span>
        <SaleIcon.chevronDown size={20} className={styles.pickerChevron}/>
        <select value={tableId} onChange={e=>{setTableId(e.target.value);setCart([]);setSaleDiscount(0)}} aria-label="Tabela de preços"><option value="">Tabela padrão vigente</option>{priceTables.filter(t=>t.active!==false).map(t=><option key={str(t.id)} value={str(t.id)}>{str(t.name)}</option>)}</select>
      </label>
      <label className={styles.picker}>
        <span className={styles.pickerGlyph}><SaleIcon.user size={20}/></span>
        <span className={styles.pickerText}><small>Cliente{condition==='term'&&<em> • obrigatório no prazo</em>}</small><b>{customerName}</b></span>
        <SaleIcon.chevronDown size={20} className={styles.pickerChevron}/>
        <select value={customer} onChange={e=>setCustomer(e.target.value)} aria-label="Cliente"><option value="">Consumidor não identificado</option>{customers.filter(c=>c.active!==false).map(c=><option key={str(c.id)} value={str(c.id)}>{str(c.name)}</option>)}</select>
      </label>
    </div>

    <div className={styles.columns}>
      <section className={styles.panel}>
        <header className={styles.panelHead}>
          <span className={styles.panelGlyph}><SaleIcon.box size={22}/></span>
          <h3>Produtos</h3>
          <small className={styles.panelHint}>{catalogLoading?'Buscando...':hasSearch?`${filteredCatalog.length} encontrado(s)`:recent.length?'Usados recentemente':''}</small>
          <Link href="/dashboard/produtos" className={styles.seeAll} prefetch={false}>Ver todos <SaleIcon.chevronRight size={16}/></Link>
        </header>
        {catalogLoading&&hasSearch?<div className={styles.empty}><SaleIcon.search size={34}/><b>Buscando produtos...</b><span>Consultando só os itens compatíveis com a pesquisa.</span></div>
          :shownProducts.length===0?<div className={styles.empty}><SaleIcon.search size={34}/><b>{hasSearch?'Nenhum produto encontrado':'Pesquise para localizar um produto'}</b><span>{hasSearch?'Confira o código ou o nome digitado e o estoque disponível.':'Digite o nome, o código interno ou o código de barras. Os produtos vendidos aparecem aqui para adicionar com um clique.'}</span></div>
          :<div className={styles.productList}>
            {shownProducts.map(p=>{
              const image=productImage(p);
              const add=()=>hasSearch?addProduct(p):void addRecent(p);
              return <article key={str(p.id)} className={styles.product}>
                <button type="button" className={styles.productBody} onClick={add} title={`Adicionar ${str(p.name)} à venda`}>
                  <span className={styles.productImage}>{image?<img src={image} alt="" loading="lazy" onError={e=>{e.currentTarget.style.display='none'}}/>:<SaleIcon.box size={40}/>}</span>
                  <span className={styles.productName}>{str(p.name)}</span>
                </button>
                <footer><strong>{money(p.effective_price)}</strong><button type="button" className={styles.addButton} onClick={add} aria-label={`Adicionar ${str(p.name)}`}><SaleIcon.cartPlus size={18}/></button></footer>
              </article>;
            })}
          </div>}
      </section>

      <aside className={`${styles.panel} ${styles.salePanel}`}>
        <header className={styles.panelHead}>
          <span className={styles.panelGlyphPlain}><SaleIcon.cart size={30}/></span>
          <h3>Venda</h3>
          <span className={styles.itemsBadge}>Itens: {Number.isInteger(itemCount)?itemCount:itemCount.toLocaleString('pt-BR')}</span>
        </header>
        <div className={styles.cartList}>
          {cart.length===0?<div className={styles.emptyCart}><SaleIcon.cart size={30}/><b>Nenhum item na venda</b><small>Pesquise um produto e clique para adicionar.</small></div>
            :cart.map((i,n)=><article className={styles.cartItem} key={`${i.product_id}-${n}`}>
              <span className={styles.cartThumb}>{i.image?<img src={i.image} alt="" onError={e=>{e.currentTarget.style.display='none'}}/>:<SaleIcon.box size={22}/>}</span>
              <span className={styles.cartName}><b>{i.name}</b><small>{money(i.price)}{i.discount>0&&<em> · desconto {money(i.discount)}</em>}</small></span>
              <span className={styles.stepper}>
                <button type="button" onClick={()=>changeQuantity(n,Math.round((i.quantity-1)*1000)/1000)} aria-label={`Diminuir ${i.name}`}><SaleIcon.minus size={16}/></button>
                <input type="number" min="0" step="1" value={i.quantity} onChange={e=>changeQuantity(n,num(e.target.value))} aria-label={`Quantidade de ${i.name}`}/>
                <button type="button" onClick={()=>changeQuantity(n,Math.round((i.quantity+1)*1000)/1000)} aria-label={`Aumentar ${i.name}`}><SaleIcon.plus size={16}/></button>
              </span>
              <strong className={styles.cartTotal}>{money(i.quantity*i.price-i.discount)}</strong>
              <span className={styles.cartTools}>
                <button type="button" className={styles.itemDiscount} onClick={()=>openDiscount({scope:'item',index:n})} title="Desconto no item" aria-label={`Desconto em ${i.name}`}><SaleIcon.percent size={16}/></button>
                <button type="button" className={styles.remove} onClick={()=>setCart(c=>c.filter((_,x)=>x!==n))} title="Remover item" aria-label={`Remover ${i.name}`}><SaleIcon.trash size={20}/></button>
              </span>
            </article>)}
        </div>

        <div className={styles.totals}>
          <div className={styles.discountCard}>
            <span className={styles.roundGlyph}><SaleIcon.percent size={20}/></span>
            <span><small>Desconto Total</small><b>{money(saleDiscount)}</b></span>
            <button type="button" onClick={()=>openDiscount({scope:'sale'})} disabled={!cart.length} title="Aplicar desconto na venda" aria-label="Aplicar desconto na venda"><SaleIcon.pencil size={20}/></button>
          </div>
          <div className={styles.totalCard}>
            <span className={styles.squareGlyph}><SaleIcon.calculator size={22}/></span>
            <span><small>Total da Venda{saleDiscount>0&&<em> · subtotal {money(subtotal)}</em>}</small><strong>{money(total)}</strong></span>
          </div>
        </div>

        <div className={styles.payments}>
          <header>
            <span className={styles.paymentsTitle}><SaleIcon.card size={20}/>Formas de pagamento</span>
            <span className={styles.condition} role="group" aria-label="Condição de pagamento">
              <button type="button" className={condition==='immediate'?styles.conditionActive:''} onClick={()=>{setCondition('immediate');setEntryAmount(0)}}>À vista</button>
              <button type="button" className={condition==='term'?styles.conditionActive:''} onClick={()=>setCondition('term')}>A prazo</button>
            </span>
          </header>
          {condition==='immediate'?<>
            {methods.length?<div className={styles.methods}>{methods.map(x=>{const code=str(x.code);const active=method===code;return <button type="button" key={code} className={`${styles.method} ${active?styles.methodActive:''}`} aria-pressed={active} onClick={()=>{setMethod(code);setMessage('')}}>{active&&<span className={styles.methodCheck}><SaleIcon.check size={12}/></span>}<PaymentGlyph code={code}/><span>{str(x.name)}</span></button>})}</div>:<p className={styles.warning}>Nenhuma forma de pagamento ativa. Configure em <Link href="/dashboard/configuracoes/opcoes-vendas">Opções de Vendas</Link>.</p>}
            {isImmediateCard&&<div className={styles.extra}>{cardFields(false)}</div>}
            {isImmediateCard&&!acquirers.length&&<p className={styles.warning}>Habilite uma credenciadora em <Link href="/dashboard/configuracoes/opcoes-vendas">Opções de Vendas →</Link></p>}
          </>:<div className={styles.extra}>
            <label className="erp-sale-term-field">Plano de venda a prazo<select value={termId} onChange={e=>setTermId(e.target.value)}><option value="">Selecione um plano...</option>{terms.map(t=><option key={str(t.id)} value={str(t.id)}>{str(t.name)}</option>)}</select></label>
            {selectedTerm&&<div className="erp-so-finance-preview"><b>{str(selectedTerm.method)==='boleto'?'Boleto':'Crediário'}</b> · {installments}x · primeiro vencimento em {num(selectedTerm.first_due_days)} dias · intervalo {num(selectedTerm.interval_days)} dias · taxa {interest.toLocaleString('pt-BR')}%.</div>}
            <div className="erp-so-grid erp-sale-entry-grid"><label>Entrada agora<input type="number" min="0" max={total} step="0.01" value={entryAmount} onChange={e=>setEntryAmount(Math.min(Math.max(num(e.target.value),0),total))}/></label><label>Forma da entrada<select value={entryMethod} onChange={e=>setEntryMethod(e.target.value)}>{paymentOptions}</select></label></div>
            {entryAmount>0&&isEntryCard&&cardFields(true)}
            <div className="erp-so-finance-preview">Saldo {money(remaining)} + taxa {money(interestAmount)} = <strong>{money(financed)}</strong> em {installments}x de aprox. {money(financed/Math.max(installments,1))}. Só esse saldo vai para Contas a Receber.</div>
          </div>}
        </div>
      </aside>
    </div>

    <div className={styles.bottomRow}>
      <div className={styles.stats}>
        <div><span className={styles.statGlyph}><SaleIcon.trendUp size={30}/></span><span><small>Venda de Hoje</small><b>{stats?money(stats.total):'—'}{stats?.change!=null&&<em className={stats.change<0?styles.down:''}>{stats.change<0?'▼':'▲'} {Math.abs(stats.change).toLocaleString('pt-BR',{maximumFractionDigits:1})}%</em>}</b></span></div>
        <div><span className={styles.statGlyph}><SaleIcon.bag size={28}/></span><span><small>Vendas Realizadas</small><b>{stats?stats.count.toLocaleString('pt-BR'):'—'}</b></span></div>
        <div><span className={styles.statGlyph}><SaleIcon.clock size={28}/></span><span><small>Ticket Médio</small><b>{stats?money(stats.ticket):'—'}</b></span></div>
      </div>
      <div className={styles.closeArea}>
        {message&&<p className={styles.notice} role="status">{message}</p>}
        <button type="button" className={styles.closeSale} disabled={!canFinish} onClick={()=>void finish()}>
          <SaleIcon.checkCircle size={28}/><span>{saving?'Finalizando...':'Finalizar Venda'}</span><small>(F10)</small><SaleIcon.chevronRight size={24}/>
        </button>
      </div>
    </div>

    {discountTarget&&<div className="erp-sale-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setDiscountTarget(null)}}><section className="erp-sale-discount-modal" role="dialog" aria-modal="true" aria-label="Aplicar desconto"><header><div><small>DESCONTO</small><h3>{discountTarget.scope==='sale'?'Desconto total da venda':'Desconto do item'}</h3></div><button type="button" onClick={()=>setDiscountTarget(null)}>×</button></header><div className="erp-sale-discount-modes"><button type="button" className={discountMode==='percent'?'active':''} onClick={()=>{setDiscountMode('percent');setDiscountInput(0)}}>Percentual (%)</button><button type="button" className={discountMode==='value'?'active':''} onClick={()=>{setDiscountMode('value');setDiscountInput(0)}}>Valor (R$)</button></div><label>{discountMode==='percent'?'Percentual de desconto':'Valor do desconto'}<div className="erp-sale-discount-input"><span>{discountMode==='percent'?'%':'R$'}</span><input type="number" min="0" max={discountMode==='percent'?100:modalBase} step="0.01" value={discountInput} onChange={e=>setDiscountInput(num(e.target.value))} autoFocus/></div></label><div className="erp-sale-discount-preview"><span>Base</span><b>{money(modalBase)}</b><span>Desconto</span><b>- {money(modalPreview)}</b><span>Resultado</span><strong>{money(Math.max(modalBase-modalPreview,0))}</strong></div><footer><button type="button" className="clear" onClick={clearDiscount}>Remover desconto</button><button type="button" className="apply" onClick={applyDiscount}>Aplicar desconto</button></footer></section></div>}
  </div>;
}
