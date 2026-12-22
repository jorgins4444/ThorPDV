'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { dashboardLoad } from '../actions';
import { cardInterest } from '@/lib/payment-fees';
import { PaymentGlyph, SaleIcon } from './sale-icons';
import styles from './sale-studio.module.css';
import { erpCreateSale } from './actions';
import { erpSaleCatalogSearch } from './sale-catalog-actions';
import { SaleUserCashControl } from './sale-user-cash-control';
import { SalePrintControl, type SaleDocumentModel } from './sale-print-control';
import { SaleCashMovement, type CashMovementType } from './sale-cash-movement';
import { SaleCashOpen, userCashState, type CashState } from './sale-cash-open';
import { crediarioLimit, SaleCustomerPicker, SaleCustomerRegister, type CustomerSeed, type SaleCustomer } from './sale-customer';
import { nfceBlock } from '@/lib/nfce-rules';
import { documentValid } from '@/lib/br-document';
import { defaultPrefs, parsePrefs, PDV_FONTS, PDV_PREFS_KEY, shortcutFromEvent, type PdvPart, type PdvPrefs } from '@/lib/pdv-prefs';
import { ProductLine, SaleProductBrowser } from './sale-product-browser';
import { SaleSettings, type ShortcutMethod } from './sale-settings';

type Row=Record<string,unknown>;
type CartItem={product_id:string;name:string;sku:string;unit:string;quantity:number;price:number;discount:number;stock:number;image?:string};
type DayStats={total:number;count:number;ticket:number;change:number|null};
const RECENT_KEY='thor:sale:recent:v1';
const localDay=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
type SalesOptions={payment_methods:Row[];payment_terms:Row[];card_brands:Row[];card_acquirers:Row[];credit_installments:Row[];card_interest_to_customer?:boolean};
type DiscountTarget={scope:'item'|'sale';index?:number}|null;
type Payment={method:string;amount:number;brand:string;acquirer:string;installments:number};
const DRAFT_KEY='thor:sale:draft:v1';
const round2=(v:number)=>Math.round(v*100)/100;
/** Aceita "10,50", "1.234,56" ou "10.5". */
const parseMoney=(raw:string)=>{const t=raw.replace(/\s|R\$/g,'');if(!t)return 0;const n=Number(t.includes(',')?t.replace(/\./g,'').replace(',','.'):t);return Number.isFinite(n)?Math.max(n,0):0};
const moneyInput=(v:number)=>v>0?v.toFixed(2).replace('.',','):'';
const money=(v:unknown)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(v??0));
const num=(v:unknown)=>{const n=Number(v??0);return Number.isFinite(n)?n:0};
const str=(v:unknown)=>String(v??'');
const sizeOf=(text:string)=>({'--len':text.length} as React.CSSProperties);
const SALE_ERRORS:Record<string,string>={
  cash_not_open:'seu caixa não está aberto. Volte à venda e clique em Finalizar para abrir.',
  cash_day_expired:'seu caixa é de outro dia. Feche-o e abra o de hoje.',
  pdv_operator_not_linked:'seu usuário não está vinculado a um operador de caixa.',
  sale_migration_pending:'o CPF na nota precisa da migração 20261224100000 no Supabase. Para vender agora, remova o CPF.',
  invalid_consumer_document:'CPF ou CNPJ inválido.',
  nfce_consumer_document_required:'NFC-e a partir de R$ 10.000,00 exige o CPF ou CNPJ do consumidor.',
  nfce_amount_requires_nfe:'NFC-e não é permitida a partir de R$ 200.000,00. Emita uma NF-e.',
  term_sale_requires_customer:'venda a prazo exige um cliente cadastrado.',
  payment_term_not_found_or_inactive:'este plano a prazo não está mais ativo. Escolha outro.',
  payment_term_not_available:'este plano a prazo não está mais ativo. Escolha outro.',
  term_installment_exceeds_config:'o número de parcelas passa do limite do plano.',
  term_receivable_not_created:'as parcelas não foram geradas em Contas a Receber. A venda não foi gravada.',
  store_credit_requires_customer:'crédito da loja exige um cliente cadastrado.',
  insufficient_store_credit:'o cliente não tem crédito da loja suficiente.',
};
function saleError(raw:unknown){
  const code=str(raw);
  const limit=/insufficient_crediario_credit:available=([\d.-]+),required=([\d.-]+)/.exec(code);
  if(limit)return `limite de crediário insuficiente. Disponível: ${money(num(limit[1]))}. Necessário: ${money(num(limit[2]))}.`;
  return SALE_ERRORS[code]??(code||'erro');
}
const termKind=(t?:Row)=>str(t?.method)==='boleto'?'Boleto':'Crediário';
const productImage=(p:Row)=>str(p.image_url||p.menu_image_url||p.self_service_image_url||'');

export function SaleWorkspaceV070({priceTables,salesOptions}:{priceTables:Row[];salesOptions:SalesOptions}){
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
  const [customer,setCustomer]=useState<SaleCustomer|null>(null);
  const [registerSeed,setRegisterSeed]=useState<CustomerSeed|null>(null);
  const [cashMovement,setCashMovement]=useState<CashMovementType|null>(null);
  const [cashGate,setCashGate]=useState<{state:Exclude<CashState,'open'>;forSale:boolean}|null>(null);
  const [checkingCash,setCheckingCash]=useState(false);
  const [documentModel,setDocumentModel]=useState<SaleDocumentModel>('nfce');
  const [search,setSearch]=useState('');
  const [qty,setQty]=useState(1);
  const [cart,setCart]=useState<CartItem[]>([]);
  const [saleDiscount,setSaleDiscount]=useState(0);
  const [discountTarget,setDiscountTarget]=useState<DiscountTarget>(null);
  const [discountMode,setDiscountMode]=useState<'percent'|'value'>('percent');
  const [discountInput,setDiscountInput]=useState(0);
  const [condition,setCondition]=useState<'immediate'|'term'>('immediate');
  const [termId,setTermId]=useState('');
  const [termCount,setTermCount]=useState(0);
  const [limitInfo,setLimitInfo]=useState<{id:string;value:number}|null>(null);
  const [checkoutOpen,setCheckoutOpen]=useState(false);
  const [payments,setPayments]=useState<Payment[]>([]);
  const [draftMethod,setDraftMethod]=useState(str(defaultMethod?.code||''));
  const [draftAmount,setDraftAmount]=useState('');
  const [draftBrand,setDraftBrand]=useState(str(defaultBrand?.code||''));
  const [draftAcquirer,setDraftAcquirer]=useState(str(defaultAcquirer?.cnpj||''));
  const [draftInstallments,setDraftInstallments]=useState(Math.max(num(defaultInst?.installments),1));
  const [lastChange,setLastChange]=useState(0);
  const amountRef=useRef<HTMLInputElement>(null);
  const [message,setMessage]=useState('');
  const [saving,setSaving]=useState(false);
  const [recent,setRecent]=useState<Row[]>([]);
  const [stats,setStats]=useState<DayStats|null>(null);
  const searchRef=useRef<HTMLInputElement>(null);
  const finishRef=useRef<()=>void>(()=>{});
  const escapeRef=useRef<()=>void>(()=>{});
  const shortcutRef=useRef<(key:string)=>boolean>(()=>false);
  const [prefs,setPrefs]=useState<PdvPrefs>(defaultPrefs);
  const [browsing,setBrowsing]=useState(false);
  const [settingsOpen,setSettingsOpen]=useState(false);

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

  useEffect(()=>{if(!draftMethod&&defaultMethod)setDraftMethod(str(defaultMethod.code));},[defaultMethod,draftMethod]);

  // Venda em andamento sobrevive a sair e voltar para a tela (mesma aba).
  const draftLoaded=useRef(false);
  useEffect(()=>{
    try{
      const raw=sessionStorage.getItem(DRAFT_KEY);
      if(raw){const d=JSON.parse(raw) as {cart?:CartItem[];saleDiscount?:number;customer?:SaleCustomer|null;tableId?:string};
        if(Array.isArray(d.cart)&&d.cart.length){setCart(d.cart);setSaleDiscount(num(d.saleDiscount));const c=d.customer;if(c&&typeof c==='object'&&(c.id||documentValid(c.document)))setCustomer({id:str(c.id),name:str(c.name),document:str(c.document)});if(priceTables.some(t=>str(t.id)===str(d.tableId)))setTableId(str(d.tableId));}}
    }catch{}
    draftLoaded.current=true;
  },[]);
  useEffect(()=>{
    if(!draftLoaded.current)return;
    try{if(cart.length)sessionStorage.setItem(DRAFT_KEY,JSON.stringify({cart,saleDiscount,customer,tableId}));else sessionStorage.removeItem(DRAFT_KEY);}catch{}
  },[cart,saleDiscount,customer,tableId]);

  useEffect(()=>{
    try{const saved=JSON.parse(localStorage.getItem(RECENT_KEY)||'[]');if(Array.isArray(saved))setRecent(saved.slice(0,8));}catch{}
  },[]);

  useEffect(()=>{try{setPrefs(parsePrefs(localStorage.getItem(PDV_PREFS_KEY)));}catch{}},[]);
  function savePrefs(next:PdvPrefs){setPrefs(next);try{localStorage.setItem(PDV_PREFS_KEY,JSON.stringify(next));}catch{}}
  const part=(id:PdvPart)=>({'--pdv-zoom':prefs.look[id].size/100,'--pdv-font':PDV_FONTS.find(f=>f.id===prefs.look[id].font)?.stack} as React.CSSProperties);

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
    const onKey=(e:KeyboardEvent)=>{if(e.key==='F10'){e.preventDefault();finishRef.current();}else if(e.key==='Escape'){escapeRef.current();}else{const key=shortcutFromEvent(e);if(key&&shortcutRef.current(key))e.preventDefault();}};
    window.addEventListener('keydown',onKey);
    return()=>window.removeEventListener('keydown',onKey);
  },[]);

  const subtotal=useMemo(()=>cart.reduce((s,i)=>s+(i.quantity*i.price-i.discount),0),[cart]);
  const total=round2(Math.max(subtotal-saleDiscount,0));
  const paid=round2(payments.reduce((sum,p)=>sum+p.amount,0));
  const remaining=round2(Math.max(total-paid,0));
  const selectedTerm=terms.find(x=>str(x.id)===termId);
  const interest=num(selectedTerm?.interest_percent);
  const maxInstallments=Math.max(num(selectedTerm?.installments),1);
  const installments=termCount>0?Math.min(termCount,maxInstallments):maxInstallments;
  const interestAmount=condition==='term'?round2(remaining*interest/100):0;
  const financed=round2(remaining+interestAmount);
  // Crediário usa o limite "Crédito em loja" do cadastro do cliente; o servidor confere de novo.
  const isCrediario=condition==='term'&&!!selectedTerm&&str(selectedTerm.method)!=='boleto';
  const limit=isCrediario&&limitInfo&&limitInfo.id===customer?.id?limitInfo.value:null;
  const overLimit=limit!==null&&limit+0.001<financed;
  const isDraftCard=draftMethod==='credit_card'||draftMethod==='debit_card';
  const draftValue=parseMoney(draftAmount);
  const draftApplied=round2(Math.min(draftValue,remaining));
  const draftInterest=interestOf({method:draftMethod,amount:draftApplied,brand:'',acquirer:'',installments:draftInstallments});
  const draftChange=draftMethod==='cash'?round2(Math.max(draftValue-remaining,0)):0;
  const methodName=(code:string)=>str(methods.find(m=>str(m.code)===code)?.name||code);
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

  /** Inclui o produto na venda. Devolve o motivo quando não dá, ou ''. */
  function putInCart(p:Row){
    const available=num(p.stock);
    if(qty<=0)return 'Quantidade inválida.';
    const id=str(p.id);
    const inCart=cart.filter(i=>i.product_id===id).reduce((sum,i)=>sum+i.quantity,0);
    if(inCart+qty>available)return `Estoque insuficiente. Disponível: ${available}${inCart?` (${inCart} já na venda)`:''}.`;
    const price=num(p.effective_price);
    setCart(current=>{
      const index=current.findIndex(i=>i.product_id===id&&i.discount===0);
      if(index<0)return [...current,{product_id:id,name:str(p.name),sku:str(p.sku??''),unit:str(p.unit??'UN'),quantity:qty,price,discount:0,stock:available,image:productImage(p)}];
      return current.map((item,n)=>n===index?{...item,quantity:item.quantity+qty,stock:available}:item);
    });
    setQty(1);setMessage('');rememberProduct(p);
    return '';
  }
  function addProduct(p:Row|null|undefined){
    if(!p)return;
    const problem=putInCart(p);
    if(problem){setMessage(problem);return;}
    setSearch('');setCatalog([]);
    searchRef.current?.focus();
  }
  function closeBrowser(){setBrowsing(false);searchRef.current?.focus();}
  function rememberProduct(p:Row){
    const item={id:str(p.id),name:str(p.name),sku:str(p.sku??''),product_code:str(p.product_code??''),barcode:str(p.barcode??''),unit:str(p.unit??'UN'),effective_price:num(p.effective_price),stock:num(p.stock),image_url:productImage(p)};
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
    if(!Number.isFinite(quantity))return;
    if(quantity<=0){setCart(current=>current.filter((_,n)=>n!==index));return;}
    const others=cart.filter((x,n)=>n!==index&&x.product_id===item.product_id).reduce((sum,x)=>sum+x.quantity,0);
    if(quantity+others>item.stock){setMessage(`Estoque insuficiente. Disponível: ${item.stock}.`);return;}
    setMessage('');
    setCart(current=>current.map((x,n)=>n===index?{...x,quantity,discount:Math.min(x.discount,round2(quantity*x.price))}:x));
  }
  function resetSale(){
    setCart([]);setSaleDiscount(0);setPayments([]);setDraftAmount('');setCondition('immediate');setTermId('');setCustomer(null);setSearch('');setCatalog([]);setCheckoutOpen(false);
  }
  function cancelSale(){
    if(!cart.length&&saleDiscount===0)return;
    if(!window.confirm('Cancelar a venda em andamento? Todos os itens serão removidos.'))return;
    resetSale();setMessage('Venda cancelada.');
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
    else{
      const newSubtotal=cart.reduce((sum,i,n)=>sum+i.quantity*i.price-(n===discountTarget.index?rounded:i.discount),0);
      setCart(current=>current.map((i,n)=>n===discountTarget.index?{...i,discount:rounded}:i));
      if(saleDiscount>newSubtotal)setSaleDiscount(round2(Math.max(newSubtotal,0)));
    }
    setDiscountTarget(null);setDiscountInput(0);setMessage('');
  }
  function clearDiscount(){
    if(!discountTarget)return;
    if(discountTarget.scope==='sale')setSaleDiscount(0);
    else setCart(current=>current.map((i,n)=>n===discountTarget.index?{...i,discount:0}:i));
    setDiscountTarget(null);setDiscountInput(0);
  }

  /** Juros do parcelamento pagos pelo cliente: somados na maquininha, fora do total da venda. */
  function interestOf(p:Payment){
    if(!salesOptions.card_interest_to_customer||p.method!=='credit_card')return 0;
    return cardInterest(p.amount,creditInstallments.find(x=>num(x.installments)===p.installments)?.interest_percent);
  }
  function paymentPayload(p:Payment){
    const card=p.method==='credit_card'||p.method==='debit_card';
    const interestAmount=interestOf(p);
    return {method:p.method,amount:p.amount,...(interestAmount>0?{interest_amount:interestAmount}:{}),...(card?{provider:p.acquirer,card_brand_code:p.brand,card_acquirer_cnpj:p.acquirer,card_installments:p.method==='credit_card'?p.installments:1}:{})};
  }
  function validateCard(paymentMethod:string,brand:string,acquirer:string,inst:number){
    if(paymentMethod!=='credit_card'&&paymentMethod!=='debit_card')return '';
    if(!brand)return 'Selecione a bandeira do cartão.';
    if(!acquirer)return 'Selecione a credenciadora do cartão em Opções de Vendas.';
    if(paymentMethod==='credit_card'&&!creditInstallments.some(x=>num(x.installments)===inst))return 'Selecione uma quantidade de parcelas habilitada em Opções de Vendas.';
    return '';
  }
  /** Finalizar Venda (F10): confere a venda e abre o checkout de pagamento. */
  async function openCheckout(){
    if(!cart.length||checkingCash)return;
    if(total<=0){setMessage('O total da venda precisa ser maior que zero.');return;}
    if(saleDiscount>subtotal){setMessage('Desconto da venda maior que o subtotal. Ajuste o desconto.');return;}
    if(!methods.length){setMessage('Nenhuma forma de pagamento ativa. Configure em Opções de Vendas.');return;}
    // Toda venda pertence a um caixa: sem caixa aberto hoje, abre antes de receber.
    setCheckingCash(true);
    const state=await userCashState();
    setCheckingCash(false);
    if(state!=='open'){setCashGate({state,forSale:true});return;}
    startCheckout();
  }
  function startCheckout(){
    setMessage('');
    setPayments([]);setCheckoutError('');setDraftAmount(moneyInput(total));
    if(!draftMethod&&defaultMethod)setDraftMethod(str(defaultMethod.code));
    setCheckoutOpen(true);
  }
  const [checkoutError,setCheckoutError]=useState('');
  useEffect(()=>{if(checkoutOpen)window.setTimeout(()=>{amountRef.current?.focus();amountRef.current?.select();},30);},[checkoutOpen,draftMethod,condition]);
  useEffect(()=>{
    if(!checkoutOpen||!isCrediario||!customer?.id)return;
    let active=true;
    const id=customer.id;
    void crediarioLimit(customer).then(value=>{if(active)setLimitInfo(value===null?null:{id,value});});
    return()=>{active=false};
  },[checkoutOpen,isCrediario,customer]);
  function startTerm(method?:string){
    const pick=method?terms.find(t=>str(t.method)===method):selectedTerm??terms[0];
    if(!pick)return;
    if(str(pick.id)!==termId){setTermId(str(pick.id));setTermCount(0);}
    setCondition('term');setCheckoutError('');setDraftAmount('');
  }
  function addPayment(){
    if(condition==='term')return;
    setCheckoutError('');
    if(!draftMethod){setCheckoutError('Selecione a forma de pagamento.');return;}
    if(remaining<=0.009){setCheckoutError('O valor da venda já está coberto.');return;}
    if(draftValue<=0){setCheckoutError('Informe o valor recebido.');return;}
    if(draftMethod!=='cash'&&draftValue>remaining+0.009){setCheckoutError(`Em ${methodName(draftMethod)} o valor não pode passar do restante (${money(remaining)}). Troco só no dinheiro.`);return;}
    if(draftMethod==='store_credit'&&!customer?.id){setCheckoutError('Crédito da loja exige um cliente cadastrado.');return;}
    if(draftMethod==='store_credit_voucher'){setCheckoutError('O Vale Crédito precisa do número do vale e só pode ser usado no ThorPDV.');return;}
    const cardError=validateCard(draftMethod,draftBrand,draftAcquirer,draftInstallments);
    if(cardError){setCheckoutError(cardError);return;}
    const applied=round2(Math.min(draftValue,remaining));
    setLastChange(draftChange);
    setPayments(current=>[...current,{method:draftMethod,amount:applied,brand:draftBrand,acquirer:draftAcquirer,installments:draftInstallments}]);
    const left=round2(remaining-applied);
    setDraftAmount(moneyInput(left));
  }
  function removePayment(index:number){setPayments(current=>current.filter((_,n)=>n!==index));setLastChange(0);setDraftAmount(moneyInput(round2(remaining+(payments[index]?.amount??0))));}
  const fiscalBlock=documentModel==='nfce'?nfceBlock(total,customer?.document??''):'';
  const canConfirm=!saving&&!fiscalBlock&&(condition==='immediate'?remaining<=0.009&&payments.length>0:(!!customer?.id&&!!selectedTerm&&!overLimit&&remaining>0.009));
  async function confirmSale(){
    if(!canConfirm)return;
    if(condition==='term'&&!customer?.id){setCheckoutError('Venda a prazo exige cliente identificado.');return;}
    if(condition==='term'&&!selectedTerm){setCheckoutError('Selecione um plano de venda a prazo.');return;}
    setSaving(true);setCheckoutError('');
    const term=condition==='term'?{payment_term_id:termId,installments}:null;
    const r=await erpCreateSale({customer_id:customer?.id||null,consumer_document:customer&&!customer.id?customer.document:null,document_model:documentModel,price_table_id:tableId||resolvedTable||null,channel:'pdv',discount:saleDiscount,items:cart.map(i=>({product_id:i.product_id,quantity:i.quantity,discount:i.discount})),payments:payments.map(paymentPayload),term}).catch(error=>({ok:false,error:error instanceof Error?error.message:'erro'} as Row));
    setSaving(false);
    if(!r.ok){setCheckoutError(`Não foi possível finalizar: ${saleError(r.error)}`);return;}
    const termInfo=r.term as Row|undefined;
    const buyer=customer?.id?customer.name:customer?'Consumidor':'Consumidor não identificado';
    const paymentLabel=condition==='term'?[...payments.map(p=>methodName(p.method)),`${termKind(selectedTerm)} (${installments}x)`].filter((v,i,a)=>a.indexOf(v)===i).join(' + '):payments.map(p=>methodName(p.method)).filter((v,i,a)=>a.indexOf(v)===i).join(' + ');
    const cardExtra=round2(payments.reduce((sum,p)=>sum+interestOf(p),0));
    const change=lastChange;
    window.dispatchEvent(new CustomEvent('thorgestao:sale-completed',{detail:{sale_id:str(r.sale_id??''),number:r.number,subtotal,discount:saleDiscount,total:num(r.total??total),items:cart.map(i=>({name:i.name,sku:i.sku,quantity:i.quantity,price:i.price,discount:i.discount})),payment:cardExtra>0?`${paymentLabel} (+ ${money(cardExtra)} de juros do cartão)`:paymentLabel,change,customer:buyer,document:customer?.document??'',date:new Date().toLocaleString('pt-BR')}}));
    setMessage(condition==='term'?`Venda nº ${String(r.number)} concluída. ${String(termInfo?.installments??installments)} parcela(s) de ${termKind(selectedTerm)} em Contas a Receber de ${buyer}.`:`Venda nº ${String(r.number)} concluída: ${money(r.total??total)}${change>0?` · troco ${money(change)}`:''}.`);
    resetSale();setLastChange(0);
    void loadStats();
    searchRef.current?.focus();
  }

  const cardFields=<div className={styles.cardRow}>
    <label>Bandeira<select value={draftBrand} onChange={e=>setDraftBrand(e.target.value)}><option value="">Selecione...</option>{brands.map(x=><option key={str(x.code)} value={str(x.code)}>{str(x.name)}</option>)}</select></label>
    <label>Credenciadora<select value={draftAcquirer} onChange={e=>setDraftAcquirer(e.target.value)}><option value="">Selecione...</option>{acquirers.map(x=><option key={str(x.cnpj)} value={str(x.cnpj)}>{str(x.name)}</option>)}</select></label>
    {draftMethod==='credit_card'&&<label>Parcelas<select value={draftInstallments} onChange={e=>setDraftInstallments(Math.max(num(e.target.value),1))}>{creditInstallments.map(x=><option key={num(x.installments)} value={num(x.installments)}>{num(x.installments)}x{num(x.interest_percent)>0?` · ${salesOptions.card_interest_to_customer?'juros':'taxa da loja'} ${num(x.interest_percent).toLocaleString('pt-BR')}%`:''}</option>)}</select></label>}
  </div>;

  const termMethods=(['crediario','boleto'] as const).filter(k=>terms.some(t=>str(t.method)===k)).map(k=>({code:k as string,name:k==='boleto'?'Boleto a prazo':'Crediário'}));
  const shortcutMethods:ShortcutMethod[]=[...methods.map(m=>({code:str(m.code),name:str(m.name)})),...termMethods];
  const methodKey=(code:string)=>prefs.shortcuts[code]?<span className={styles.methodKey}>{prefs.shortcuts[code]}</span>:null;
  const canFinish=cart.length>0&&!saving&&!checkingCash&&methods.length>0;
  // Atalhos: a função mais recente fica na ref, atualizada depois de cada render.
  useEffect(()=>{
    finishRef.current=()=>{if(settingsOpen||browsing||registerSeed||cashMovement||discountTarget||cashGate)return;if(checkoutOpen){if(canConfirm)void confirmSale();else if(remaining>0.009&&condition==='immediate')addPayment();}else if(canFinish)void openCheckout();};
    escapeRef.current=()=>{if(settingsOpen)setSettingsOpen(false);else if(browsing)closeBrowser();else if(registerSeed)setRegisterSeed(null);else if(cashGate)setCashGate(null);else if(cashMovement)setCashMovement(null);else if(discountTarget)setDiscountTarget(null);else if(checkoutOpen&&!saving)setCheckoutOpen(false);};
    // Atalho de forma de pagamento: abre o pagamento, se preciso, já na forma escolhida.
    shortcutRef.current=key=>{
      const method=shortcutMethods.find(m=>prefs.shortcuts[m.code]===key);
      if(!method)return false;
      if(settingsOpen||browsing||registerSeed||cashMovement||discountTarget||cashGate||saving)return true;
      if(checkoutOpen?remaining<=0.009:!canFinish||document.querySelector('[role="dialog"]'))return true;
      if(termMethods.some(m=>m.code===method.code))startTerm(method.code);
      else{if(condition==='term'){setCondition('immediate');setDraftAmount(moneyInput(remaining));}setDraftMethod(method.code);setCheckoutError('');}
      if(!checkoutOpen)void openCheckout();
      return true;
    };
  });

  const modalBase=discountTarget?.scope==='sale'?subtotal:(discountTarget?.scope==='item'&&discountTarget.index!==undefined?((cart[discountTarget.index]?.quantity??0)*(cart[discountTarget.index]?.price??0)):0);
  const modalPreview=discountMode==='percent'?modalBase*Math.min(Math.max(discountInput,0),100)/100:Math.min(Math.max(discountInput,0),modalBase);

  const shownProducts=hasSearch?filteredCatalog:recent;
  const itemCount=cart.reduce((s,i)=>s+i.quantity,0);
  const tableName=tableId?str(priceTables.find(t=>str(t.id)===tableId)?.name):'Tabela padrão vigente';

  return <div className={styles.studio} data-own-style="">
    <div className={`${styles.actions} ${styles.part}`} style={part('top')}>
      <Link href="/dashboard/vendas/pedidos" className={styles.action} prefetch={false}><SaleIcon.document size={18}/>Pré-venda</Link>
      <button type="button" className={styles.action} onClick={()=>setCashMovement('withdrawal')} title="Retirar dinheiro do caixa"><SaleIcon.minusCircle size={18}/>Sangria</button>
      <button type="button" className={styles.action} onClick={()=>setCashMovement('supply')} title="Colocar dinheiro no caixa"><SaleIcon.plusCircle size={18}/>Suprimento</button>
      <button type="button" className={`${styles.action} ${styles.cancel}`} onClick={cancelSale} disabled={!cart.length&&saleDiscount===0}><SaleIcon.trash size={18}/>Cancelar Venda</button>
      <button type="button" className={`${styles.action} ${styles.gear}`} onClick={()=>setSettingsOpen(true)} title="Configurações do PDV: atalhos e aparência" aria-label="Configurações do PDV"><SaleIcon.gear size={20}/></button>
    </div>
    <div className={`${styles.controls} ${styles.part}`} style={part('top')}><SalePrintControl onModelChange={setDocumentModel}/><SaleUserCashControl onOpenCash={()=>setCashGate({state:'none',forSale:false})} onUnlinked={()=>setCashGate({state:'unlinked',forSale:false})}/></div>

    <div className={`${styles.topRow} ${styles.part}`} style={part('find')}>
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
        <select value={tableId} onChange={e=>{if(cart.length&&!window.confirm('Trocar a tabela de preços limpa os itens da venda. Continuar?'))return;setTableId(e.target.value);setCart([]);setSaleDiscount(0)}} aria-label="Tabela de preços"><option value="">Tabela padrão vigente</option>{priceTables.filter(t=>t.active!==false).map(t=><option key={str(t.id)} value={str(t.id)}>{str(t.name)}</option>)}</select>
      </label>
      <SaleCustomerPicker value={customer} onChange={setCustomer} onRegister={setRegisterSeed}/>
    </div>

    <div className={styles.columns}>
      <section className={`${styles.panel} ${styles.part}`} style={part('products')}>
        <header className={styles.panelHead}>
          <span className={styles.panelGlyph}><SaleIcon.box size={22}/></span>
          <h3>Produtos</h3>
          <small className={styles.panelHint}>{catalogLoading?'Buscando...':hasSearch?`${filteredCatalog.length} encontrado(s)`:recent.length?'Usados recentemente':''}</small>
          <span className={styles.viewSwitch} role="group" aria-label="Visualização dos produtos">
            <button type="button" className={prefs.view==='grid'?styles.viewOn:''} aria-pressed={prefs.view==='grid'} onClick={()=>savePrefs({...prefs,view:'grid'})} title="Ver em cartões" aria-label="Ver em cartões"><SaleIcon.grid size={17}/></button>
            <button type="button" className={prefs.view==='list'?styles.viewOn:''} aria-pressed={prefs.view==='list'} onClick={()=>savePrefs({...prefs,view:'list'})} title="Ver em lista" aria-label="Ver em lista"><SaleIcon.list size={18}/></button>
          </span>
          <button type="button" className={styles.seeAll} onClick={()=>setBrowsing(true)}>Ver todos <SaleIcon.chevronRight size={16}/></button>
        </header>
        {catalogLoading&&hasSearch?<div className={styles.empty}><SaleIcon.search size={34}/><b>Buscando produtos...</b><span>Consultando só os itens compatíveis com a pesquisa.</span></div>
          :shownProducts.length===0?<div className={styles.empty}><SaleIcon.search size={34}/><b>{hasSearch?'Nenhum produto encontrado':'Pesquise para localizar um produto'}</b><span>{hasSearch?'Confira o código ou o nome digitado e o estoque disponível.':'Digite o nome, o código interno ou o código de barras. Os produtos vendidos aparecem aqui para adicionar com um clique.'}</span></div>
          :prefs.view==='list'?<div className={styles.lineList}>{shownProducts.map(p=><ProductLine key={str(p.id)} product={p} onAdd={()=>hasSearch?addProduct(p):void addRecent(p)}/>)}</div>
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

      <aside className={`${styles.panel} ${styles.salePanel} ${styles.part}`} style={part('cart')}>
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
                <input type="number" min="0" step="1" value={i.quantity} onChange={e=>{if(e.target.value!=='')changeQuantity(n,num(e.target.value))}} aria-label={`Quantidade de ${i.name}`}/>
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
            <span><small>Desconto Total</small><b style={sizeOf(money(saleDiscount))}>{money(saleDiscount)}</b></span>
            <button type="button" onClick={()=>openDiscount({scope:'sale'})} disabled={!cart.length} title="Aplicar desconto na venda" aria-label="Aplicar desconto na venda"><SaleIcon.pencil size={20}/></button>
          </div>
          <div className={styles.totalCard}>
            <span className={styles.squareGlyph}><SaleIcon.calculator size={22}/></span>
            <span><small>Total da Venda</small><strong style={sizeOf(money(total))}>{money(total)}</strong>{saleDiscount>0&&<span className={styles.subNote}>Subtotal {money(subtotal)} · desconto {money(saleDiscount)}</span>}</span>
          </div>
        </div>

        <p className={styles.payHint}><SaleIcon.card size={18}/>Forma de pagamento e valor recebido são informados ao finalizar.</p>
      </aside>
    </div>

    <div className={`${styles.bottomRow} ${styles.part}`} style={part('bottom')}>
      <div className={styles.stats}>
        <div><span className={styles.statGlyph}><SaleIcon.trendUp size={30}/></span><span><small>Venda de Hoje</small><b>{stats?money(stats.total):'—'}{stats?.change!=null&&<em className={stats.change<0?styles.down:''}>{stats.change<0?'▼':'▲'} {Math.abs(stats.change).toLocaleString('pt-BR',{maximumFractionDigits:1})}%</em>}</b></span></div>
        <div><span className={styles.statGlyph}><SaleIcon.bag size={28}/></span><span><small>Vendas Realizadas</small><b>{stats?stats.count.toLocaleString('pt-BR'):'—'}</b></span></div>
        <div><span className={styles.statGlyph}><SaleIcon.clock size={28}/></span><span><small>Ticket Médio</small><b>{stats?money(stats.ticket):'—'}</b></span></div>
      </div>
      <div className={styles.closeArea}>
        {message&&<p className={styles.notice} role="status">{message}</p>}
        <button type="button" className={styles.closeSale} disabled={!canFinish} onClick={()=>void openCheckout()}>
          <SaleIcon.checkCircle size={28}/><span>{checkingCash?'Verificando caixa...':'Finalizar Venda'}</span><small>(F10)</small><SaleIcon.chevronRight size={24}/>
        </button>
      </div>
    </div>

    {discountTarget&&<div className={styles.overlay} data-thor-feedback-ui="true" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setDiscountTarget(null)}}>
      <section className={`${styles.sheet} ${styles.sheetSmall}`} role="dialog" aria-modal="true" aria-label="Aplicar desconto">
        <header className={styles.sheetHead}><div><small>DESCONTO</small><h3>{discountTarget.scope==='sale'?'Desconto total da venda':`Desconto em ${cart[discountTarget.index??-1]?.name??'item'}`}</h3></div><button type="button" className={styles.sheetX} onClick={()=>setDiscountTarget(null)} aria-label="Fechar">×</button></header>
        <div className={styles.segmented}><button type="button" className={discountMode==='percent'?styles.segOn:''} onClick={()=>{setDiscountMode('percent');setDiscountInput(0)}}>Percentual (%)</button><button type="button" className={discountMode==='value'?styles.segOn:''} onClick={()=>{setDiscountMode('value');setDiscountInput(0)}}>Valor (R$)</button></div>
        <label className={styles.amountBox}><span>{discountMode==='percent'?'Percentual de desconto':'Valor do desconto'}</span><div><em>{discountMode==='percent'?'%':'R$'}</em><input type="number" min="0" max={discountMode==='percent'?100:modalBase} step="0.01" value={discountInput||''} onChange={e=>setDiscountInput(num(e.target.value))} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();applyDiscount();}}} autoFocus/></div></label>
        <dl className={styles.sumList}><div><dt>Base</dt><dd>{money(modalBase)}</dd></div><div><dt>Desconto</dt><dd>- {money(modalPreview)}</dd></div><div className={styles.sumStrong}><dt>Resultado</dt><dd>{money(Math.max(modalBase-modalPreview,0))}</dd></div></dl>
        <footer className={styles.sheetFoot}><button type="button" className={styles.ghostBtn} onClick={clearDiscount}>Remover desconto</button><button type="button" className={styles.okBtn} onClick={applyDiscount}>Aplicar desconto</button></footer>
      </section>
    </div>}

    {checkoutOpen&&<div className={`${styles.overlay} ${styles.part}`} style={part('checkout')} data-thor-feedback-ui="true" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)setCheckoutOpen(false)}}>
      <section className={styles.sheet} role="dialog" aria-modal="true" aria-label="Pagamento da venda">
        <header className={styles.sheetHead}><div><small>FINALIZAR VENDA</small><h3>Pagamento</h3></div><button type="button" className={styles.sheetX} onClick={()=>setCheckoutOpen(false)} disabled={saving} aria-label="Fechar">×</button></header>
        <div className={styles.payTotals}>
          <div><small>Total da venda</small><b>{money(total)}</b></div>
          <div><small>Recebido</small><b>{money(paid)}</b></div>
          <div className={remaining>0.009?styles.payDue:styles.payDone}><small>{remaining<=0.009?'Situação':condition==='term'?'Saldo a prazo':'Falta receber'}</small><b>{remaining>0.009?money(remaining):'Tudo pago ✓'}</b></div>
        </div>
        <div className={styles.segmented} role="group" aria-label="Condição de pagamento">
          <button type="button" className={condition==='immediate'?styles.segOn:''} onClick={()=>{setCondition('immediate');setCheckoutError('');setDraftAmount(moneyInput(remaining))}}>À vista</button>
          <button type="button" className={condition==='term'?styles.segOn:''} onClick={()=>startTerm()} disabled={!terms.length||remaining<=0.009} title={terms.length?'':'Nenhum plano a prazo em Opções de Vendas'}>A prazo</button>
        </div>
        <SaleCustomerPicker inline value={customer} onChange={c=>{setCustomer(c);setCheckoutError('')}} onRegister={setRegisterSeed} registeredOnly={condition==='term'}/>
        {condition==='term'&&!customer?.id&&<p className={styles.partialLine}>Venda a prazo exige um cliente cadastrado.</p>}
        {fiscalBlock&&<p className={styles.sheetError} role="alert">{fiscalBlock}</p>}
        {payments.length>0&&<ul className={styles.payList}>{payments.map((p,n)=><li key={n}><PaymentGlyph code={p.method}/><span><b>{methodName(p.method)}</b>{(p.method==='credit_card'||p.method==='debit_card')&&<small>{str(brands.find(b=>str(b.code)===p.brand)?.name||p.brand)}{p.method==='credit_card'?` · ${p.installments}x`:''}{interestOf(p)>0?` · juros ${money(interestOf(p))} · passar ${money(p.amount+interestOf(p))}`:''}</small>}</span><strong>{money(p.amount)}</strong><button type="button" onClick={()=>removePayment(n)} aria-label={`Remover pagamento ${methodName(p.method)}`}><SaleIcon.trash size={16}/></button></li>)}</ul>}
        {lastChange>0&&remaining<=0.009&&<p className={styles.changeLine}>Troco: <b>{money(lastChange)}</b></p>}
        {remaining>0.009&&condition==='immediate'&&<>
          <p className={styles.sheetLabel}>Forma de pagamento</p>
          <div className={styles.methods}>{methods.map(x=>{const code=str(x.code);const active=draftMethod===code;return <button type="button" key={code} className={`${styles.method} ${active?styles.methodActive:''}`} aria-pressed={active} onClick={()=>{setDraftMethod(code);setCheckoutError('')}}>{active&&<span className={styles.methodCheck}><SaleIcon.check size={12}/></span>}{methodKey(code)}<PaymentGlyph code={code}/><span>{str(x.name)}</span></button>})}
            {termMethods.map(m=><button type="button" key={m.code} className={styles.method} aria-pressed={false} onClick={()=>startTerm(m.code)}>{methodKey(m.code)}<PaymentGlyph code={m.code}/><span>{m.name}</span></button>)}
          </div>
          {isDraftCard&&cardFields}
          {isDraftCard&&!acquirers.length&&<p className={styles.warning}>Habilite uma credenciadora em <Link href="/dashboard/configuracoes/opcoes-vendas">Opções de Vendas →</Link></p>}
          <div className={styles.receiveRow}>
            <label className={styles.amountBox}><span>Valor recebido</span><div><em>R$</em><input ref={amountRef} inputMode="decimal" value={draftAmount} onChange={e=>setDraftAmount(e.target.value.replace(/[^\d,.]/g,''))} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addPayment();}}} placeholder="0,00" aria-label="Valor recebido"/></div></label>
            <button type="button" className={styles.fillBtn} onClick={()=>setDraftAmount(moneyInput(remaining))}>Valor total<br/><b>{money(remaining)}</b></button>
            <button type="button" className={styles.addPayBtn} onClick={addPayment}><SaleIcon.plus size={18}/>Receber</button>
          </div>
          {draftInterest>0&&<p className={styles.changeLine}>Passe na maquininha: <b>{money(draftApplied+draftInterest)}</b> em {draftInstallments}x de {money((draftApplied+draftInterest)/draftInstallments)} (juros de {money(draftInterest)}).</p>}
          {draftChange>0&&<p className={styles.changeLine}>Troco a devolver: <b>{money(draftChange)}</b></p>}
          {draftValue>0&&draftValue<remaining-0.009&&<p className={styles.partialLine}>Recebimento parcial: depois de {money(draftValue)} ainda faltarão {money(round2(remaining-draftValue))}, que podem ser pagos com outra forma ou a prazo.</p>}
        </>}
        {condition==='term'&&<div className={styles.termBox}>
          <label>Plano a prazo<select value={termId} onChange={e=>{setTermId(e.target.value);setTermCount(0);setCheckoutError('')}}>{terms.map(t=><option key={str(t.id)} value={str(t.id)}>{str(t.name)}</option>)}</select></label>
          <label>Parcelas<select value={installments} onChange={e=>setTermCount(num(e.target.value))}>{Array.from({length:maxInstallments},(_,n)=>n+1).map(n=><option key={n} value={n}>{n}x de {money(financed/n)}</option>)}</select></label>
          {selectedTerm&&<p>{interestAmount>0&&<>Saldo {money(remaining)} + taxa {money(interestAmount)} = </>}<b>{money(financed)}</b> em {installments}x. Nada é recebido agora: as parcelas ficam em Contas a Receber{customer?.id?<> no nome de <b>{customer.name}</b></>:' no nome do cliente'}.</p>}
          {limit!==null&&!overLimit&&<p>Limite de crediário disponível: <b>{money(limit)}</b></p>}
        </div>}
        {overLimit&&<p className={styles.sheetError} role="alert">Limite de crediário insuficiente. Disponível: {money(limit??0)}. Necessário: {money(financed)}. Aumente o “Crédito em loja” no cadastro do cliente.</p>}
        {checkoutError&&<p className={styles.sheetError} role="alert">{checkoutError}</p>}
        <footer className={styles.sheetFoot}>
          <button type="button" className={styles.ghostBtn} onClick={()=>setCheckoutOpen(false)} disabled={saving}>Voltar à venda</button>
          <button type="button" className={styles.okBtn} onClick={()=>void confirmSale()} disabled={!canConfirm}><SaleIcon.checkCircle size={20}/>{saving?'Finalizando...':condition==='term'?'Finalizar venda a prazo':'Confirmar venda'} <small>(F10)</small></button>
        </footer>
      </section>
    </div>}

    {browsing&&<div className={styles.part} style={part('products')}><SaleProductBrowser tableId={tableId} quantityOf={id=>cart.filter(i=>i.product_id===id).reduce((sum,i)=>sum+i.quantity,0)} onAdd={putInCart} onClose={closeBrowser}/></div>}
    {settingsOpen&&<SaleSettings prefs={prefs} methods={shortcutMethods} onChange={savePrefs} onClose={()=>setSettingsOpen(false)}/>}
    {registerSeed&&<SaleCustomerRegister seed={registerSeed} onClose={()=>setRegisterSeed(null)} onDone={c=>{setCustomer(c);setRegisterSeed(null);setCheckoutError('')}}/>}
    {cashMovement&&<SaleCashMovement key={cashMovement} type={cashMovement} onClose={()=>setCashMovement(null)} onOpenCash={()=>{setCashMovement(null);setCashGate({state:'none',forSale:false})}}/>}
    {cashGate&&<SaleCashOpen {...cashGate} onClose={()=>setCashGate(null)} onOpened={()=>{const next=cashGate.forSale;setCashGate(null);if(next)startCheckout();else setMessage('Caixa aberto.')}} onCloseOld={()=>{setCashGate(null);window.dispatchEvent(new Event('thorgestao:cash-close-request'))}}/>}
  </div>;
}
