'use client';

import { useEffect,useMemo,useState,useTransition } from 'react';
import {
  erpCashClosureHistory,
  erpSalesCashCancelSale,erpSalesCashDashboard,erpSalesCashFiscalXml,erpSalesCashSaleDetail,
} from './actions';
import { erpFiscalCancel } from './fiscal-transmit-actions';
import { CashConference } from './cash-conference';
import { DataList, Notice } from './data-list';
import { ActButton, KitIcon, KpiCards, StatePill, type StateTone } from './list-kit';
import { CashClosureHistoryPanel } from './cash-closure-history-panel';

type Row=Record<string,unknown>;
type Dashboard={sessions:Row[];operations:Row[];operators:Row[];branches:Row[];summary:Row};
type SaleDetail={sale:Row;items:Row[];payments:Row[];fiscal:Row;document_kind:string;fiscal_cancellation_transport_ready:boolean};
const money=(v:unknown)=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const dt=(v:unknown)=>v?new Date(String(v)).toLocaleString('pt-BR'):'—';
const text=(v:unknown)=>v==null?'':String(v);
const num=(v:unknown)=>Number(v||0);
const esc=(v:unknown)=>text(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]||c));
function isoDate(d:Date){const y=d.getFullYear();const m=String(d.getMonth()+1).padStart(2,'0');const day=String(d.getDate()).padStart(2,'0');return `${y}-${m}-${day}`;}
function localDate(){return isoDate(new Date())}
function toRange(date:string,end=false){const d=new Date(`${date}T00:00:00`);if(end)d.setDate(d.getDate()+1);return d.toISOString();}
function periodRange(kind:'day'|'month'|'year'){const now=new Date();let first=new Date(now),last=new Date(now);if(kind==='month'){first=new Date(now.getFullYear(),now.getMonth(),1);last=new Date(now.getFullYear(),now.getMonth()+1,0)}if(kind==='year'){first=new Date(now.getFullYear(),0,1);last=new Date(now.getFullYear(),11,31)}return [isoDate(first),isoDate(last)] as const;}
const operationLabels:Record<string,string>={opening:'Abertura',sale:'Venda',cash_movement:'Movimento'};
const operationState:Record<string,string>={realized:'Realizada',cancelled:'Cancelada',fiscal_pending:'Pendência fiscal'};
const stateTone:Record<string,StateTone>={realized:'ok',cancelled:'off',fiscal_pending:'warn'};
const fiscalLabels:Record<string,string>={authorized:'autorizada',cancelled:'cancelada',rejected:'rejeitada',pending:'pendente',processing:'processando',draft:'rascunho',transmission_error:'falha de envio'};
const paymentLabels:Record<string,string>={cash:'Dinheiro',pix:'Pix',credit_card:'Cartão de crédito',debit_card:'Cartão de débito',voucher:'Voucher',store_credit:'Crédito da loja',other:'Outros'};

export function SalesCashWorkspace(){
  const [tab,setTab]=useState<'operations'|'closures'>('operations');
  const [start,setStart]=useState(localDate());const [end,setEnd]=useState(localDate());
  const [operatorId,setOperatorId]=useState('');const [branchId,setBranchId]=useState('');const [operationFilter,setOperationFilter]=useState('');
  const [data,setData]=useState<Dashboard>({sessions:[],operations:[],operators:[],branches:[],summary:{}});
  const [closures,setClosures]=useState<Row[]>([]);
  const [message,setMessage]=useState('');const [pending,startTransition]=useTransition();
  const [cashModal,setCashModal]=useState<Row|null>(null);const [reason,setReason]=useState('');
  const [detail,setDetail]=useState<SaleDetail|null>(null);const [detailLoading,setDetailLoading]=useState(false);

  const filterPayload=useMemo(()=>({start:toRange(start),end:toRange(end,true),operatorId:operatorId||undefined,branchId:branchId||undefined,operationFilter:operationFilter||undefined}),[start,end,operatorId,branchId,operationFilter]);
  async function load(filters=filterPayload){
    setMessage('');
    const [dashboard,history]=await Promise.all([
      erpSalesCashDashboard(filters),
      erpCashClosureHistory({start:filters.start,end:filters.end,operatorId:filters.operatorId,branchId:filters.branchId}),
    ]);
    if(!dashboard.ok){setMessage(text(dashboard.error||'Não foi possível carregar as operações.'));return;}
    setData({sessions:dashboard.sessions,operations:dashboard.operations,operators:dashboard.operators,branches:dashboard.branches,summary:dashboard.summary});
    if(history.ok)setClosures(history.data);else setMessage(text(history.error||'Não foi possível carregar os fechamentos.'));
  }
  useEffect(()=>{startTransition(()=>{void load()})},[]);
  function applyFilters(){startTransition(()=>{void load()})}
  function preset(kind:'day'|'month'|'year'){const [a,b]=periodRange(kind);setStart(a);setEnd(b);startTransition(()=>{void load({...filterPayload,start:toRange(a),end:toRange(b,true)})})}
  function openClose(session:Row){setCashModal(session);}

  async function openSale(saleId:string){setDetailLoading(true);setMessage('');const r=await erpSalesCashSaleDetail(saleId);setDetailLoading(false);if(!r.ok){setMessage(text(r.error||'Não foi possível abrir a venda.'));return;}setDetail({sale:(r.sale||{}) as Row,items:Array.isArray(r.items)?r.items as Row[]:[],payments:Array.isArray(r.payments)?r.payments as Row[]:[],fiscal:(r.fiscal&&typeof r.fiscal==='object'&&!Array.isArray(r.fiscal)?r.fiscal:{}) as Row,document_kind:text(r.document_kind),fiscal_cancellation_transport_ready:Boolean(r.fiscal_cancellation_transport_ready)});}
  function printOperation(){if(!detail)return;const s=detail.sale;const f=detail.fiscal;const win=window.open('','_blank','width=820,height=900');if(!win){setMessage('O navegador bloqueou a janela de impressão.');return;}const items=detail.items.map(i=>`<tr><td>${esc(i.sku||'')}</td><td>${esc(i.description)}</td><td>${num(i.quantity).toLocaleString('pt-BR',{maximumFractionDigits:3})}</td><td>${money(i.unit_price)}</td><td>${money(i.total)}</td></tr>`).join('');const pays=detail.payments.map(p=>`<li>${esc(paymentLabels[text(p.method)]||p.method)} — ${money(p.amount)}</li>`).join('');win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Venda ${esc(s.number)}</title><style>body{font:14px Arial;color:#111;padding:28px}h1{font-size:22px;margin:0}small{color:#666}table{width:100%;border-collapse:collapse;margin-top:18px}th,td{padding:8px;border-bottom:1px solid #ddd;text-align:left}.total{font-size:20px;font-weight:bold;text-align:right;margin-top:18px}.warn{border:1px solid #aaa;padding:10px;margin:15px 0}</style></head><body><h1>ThorPDV — Operação de Venda #${esc(s.number)}</h1><p>${esc(s.branch)} · ${esc(s.pos)} · Operador: ${esc(s.operator||'—')}</p><p>Data: ${esc(dt(s.completed_at||s.created_at))}</p>${text(f.status)==='authorized'?`<p>NFC-e ${esc(f.number)} série ${esc(f.series)} · Chave ${esc(f.access_key)}</p>`:'<div class="warn">Comprovante/espelho da operação — NÃO substitui documento fiscal.</div>'}<table><thead><tr><th>Cód.</th><th>Produto</th><th>Qtd.</th><th>Unit.</th><th>Total</th></tr></thead><tbody>${items}</tbody></table><div class="total">Total: ${money(s.total)}</div><h3>Pagamentos</h3><ul>${pays}</ul><script>window.onload=()=>window.print()<\/script></body></html>`);win.document.close();}
  async function downloadXml(){if(!detail?.fiscal?.id)return;const r=await erpSalesCashFiscalXml(text(detail.fiscal.id));if(!r.ok){setMessage(text(r.error==='xml_not_available'?'XML autorizado ainda não está disponível.':r.error||'Não foi possível obter o XML.'));return;}if(text(r.xml)){const blob=new Blob([text(r.xml)],{type:'application/xml;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=text(r.filename)||'NFCe.xml';a.click();URL.revokeObjectURL(url);return;}if(text(r.xml_path)){const a=document.createElement('a');a.href=text(r.xml_path);a.target='_blank';a.rel='noopener';a.download=text(r.filename)||'NFCe.xml';a.click();return;}setMessage('XML não disponível.');}
  async function cancelSale(){if(!detail)return;const why=window.prompt('Informe o motivo do cancelamento da operação:','');if(!why)return;if(why.trim().length<3){setMessage('Informe um motivo com pelo menos 3 caracteres.');return;}if(!window.confirm(`Confirmar cancelamento da venda #${text(detail.sale.number)}?`))return;const r=await erpSalesCashCancelSale(text(detail.sale.id),why.trim());if(!r.ok){setMessage(text(r.error||'Não foi possível cancelar a venda.'));return;}setMessage(r.warning==='production_already_started_components_not_returned'?'Venda cancelada. Atenção: havia produção já iniciada; os insumos não foram devolvidos ao estoque.':'Venda cancelada com sucesso.');setDetail(null);await load();}
  async function cancelNfce(){if(!detail)return;const why=window.prompt('Justificativa do cancelamento da NFC-e (mínimo 15 caracteres):','');if(!why)return;if(why.trim().length<15){setMessage('A justificativa da NFC-e deve ter pelo menos 15 caracteres.');return;}const r=await erpFiscalCancel(text(detail.fiscal.id),why.trim());if(!r.ok){if(r.error==='nfce_cancellation_window_expired')setMessage('Prazo fiscal de 30 minutos expirado para esta NFC-e.');else if(r.error==='nfce_cancellation_rejected')setMessage(`SEFAZ rejeitou o cancelamento${r.cStat?` (${String(r.cStat)})`:''}: ${text(r.message||r.detail||'verifique o retorno fiscal')}`);else setMessage(text(r.error||'Não foi possível cancelar a NFC-e.'));return;}setDetail(null);await load();}

  const openSessions=data.sessions.filter(s=>text(s.status)==='open');
  const negativeOp=(o:Row)=>/Sangria|Despesa|Devolução/.test(text(o.description));
  const filterControls=<>
    <div className="lk-period"><span>Período:</span><input type="date" aria-label="De" value={start} onChange={e=>setStart(e.target.value)}/><span>até</span><input type="date" aria-label="Até" value={end} onChange={e=>setEnd(e.target.value)}/></div>
    <label className="lk-pick"><span>Operador:</span><select value={operatorId} onChange={e=>setOperatorId(e.target.value)}><option value="">Todos</option>{data.operators.map(o=><option key={text(o.id)} value={text(o.id)}>{text(o.name)}</option>)}</select></label>
    <label className="lk-pick"><span>Filial:</span><select value={branchId} onChange={e=>setBranchId(e.target.value)}><option value="">Todas</option>{data.branches.map(b=><option key={text(b.id)} value={text(b.id)}>{text(b.name)}</option>)}</select></label>
    {tab==='operations'&&<label className="lk-pick"><span>Situação:</span><select value={operationFilter} onChange={e=>setOperationFilter(e.target.value)}><option value="">Todas</option><option value="realized">Realizadas</option><option value="cancelled">Canceladas</option><option value="fiscal_pending">Pendências fiscais</option></select></label>}
    <button type="button" className="lk-main" disabled={pending} onClick={applyFilters}><KitIcon name="funnel"/>{pending?'Atualizando...':'Aplicar filtros'}</button>
  </>;
  return <div className="sales-cash-workspace lk">
    <Notice text={message} onClose={()=>setMessage('')}/>
    <KpiCards label="Resumo do caixa" items={[
      {label:'Vendas no período',value:money(data.summary.sales_total),hint:'vendas concluídas',icon:'coins',tone:'blue'},
      {label:'Caixas abertos',value:num(data.summary.open_cash),hint:'em operação',icon:'wallet',tone:'green'},
      {label:'Caixas fechados',value:num(data.summary.closed_cash),hint:'sessões registradas',icon:'check',tone:'orange'},
      {label:'Operações',value:data.operations.length,hint:'no filtro atual',icon:'layers',tone:'purple'},
    ]}/>
    <section className="lk-bar" aria-label="Visão e período">
      <div className="lk-seg"><button type="button" aria-pressed={tab==='operations'} onClick={()=>setTab('operations')}>Operações do Caixa</button><button type="button" aria-pressed={tab==='closures'} onClick={()=>setTab('closures')}>Fechamentos de Caixa</button></div>
      <div className="lk-end"><button type="button" className="lk-plain" onClick={()=>preset('day')}>Hoje</button><button type="button" className="lk-plain" onClick={()=>preset('month')}>Este mês</button><button type="button" className="lk-plain" onClick={()=>preset('year')}>Este ano</button></div>
    </section>

    {tab==='operations'?<DataList label="operações do caixa" noun="operações" rows={data.operations} busy={pending} rowKey={(o,i)=>text(o.op_key)||String(i)} filters={filterControls} empty="Nenhuma operação encontrada"
      hint="Pesquisar por operador, PDV ou descrição..." find={o=>`${text(o.operator)} ${text(o.pos)} ${text(o.branch)} ${text(o.description)}`}
      onOpen={o=>{if(o.sale_id)void openSale(text(o.sale_id))}}
      columns={[
        {header:'Situação',cell:o=><StatePill tone={stateTone[text(o.operation_state)]??'info'}>{operationState[text(o.operation_state)]||text(o.operation_state)||'—'}</StatePill>},
        {header:'Data / hora',cell:o=>dt(o.occurred_at)},
        {header:'Operação',cell:o=><><b>{operationLabels[text(o.op_type)]||text(o.op_type)}</b><span>{text(o.description)}</span></>},
        {header:'PDV / Filial',cell:o=><><b>{text(o.pos)||'—'}</b><small>{text(o.branch)}</small></>},
        {header:'Operador',cell:o=>text(o.operator)||'—'},
        {header:'Documento',cell:o=>o.sale_id?(o.document_type==='nfce'?`NFC-e ${fiscalLabels[text(o.fiscal_status)]||text(o.fiscal_status)||'pendente'}`:'Pré-venda'):'—'},
        {header:'Valor',align:'right',cell:o=><span className={negativeOp(o)?'lk-minus':undefined}>{negativeOp(o)?'− ':''}{money(o.amount)}</span>},
      ]}
      acts={o=>o.sale_id?<ActButton icon="eye" label="Ver detalhes da venda" disabled={detailLoading} onClick={()=>void openSale(text(o.sale_id))}/>:<span>—</span>}
    />:<>
      <section className="lk-bar" aria-label="Filtros dos fechamentos">{filterControls}</section>
      <section className="sales-cash-card"><div className="sales-cash-section-head"><div><h2>Caixas abertos</h2><p>Confira o esperado e feche pelo Gestão quando necessário.</p></div><span>{openSessions.length} aberto(s)</span></div>{openSessions.length===0?<div className="sales-cash-empty">Nenhum caixa aberto.</div>:<div className="sales-cash-open-grid">{openSessions.map(s=><article key={text(s.id)}><div className="cash-session-title"><div><strong>{text(s.pos)||'PDV'}</strong><small>{text(s.branch)}</small></div><span className="cash-state open">ABERTO</span></div><dl><div><dt>Operador</dt><dd>{text(s.operator)||'Não identificado'}</dd></div><div><dt>Aberto em</dt><dd>{dt(s.opened_at)}</dd></div><div><dt>Fundo</dt><dd>{money(s.opening_amount)}</dd></div><div><dt>Vendas</dt><dd>{num(s.sales_count)} · {money(s.sales_total)}</dd></div><div><dt>Dinheiro</dt><dd>{money(s.cash_received)}</dd></div><div><dt>Esperado</dt><dd><strong>{money(s.expected_cash)}</strong></dd></div></dl><button className="cash-close-management" onClick={()=>openClose(s)}>Fechar pelo Gestão</button></article>)}</div>}</section>
      <CashClosureHistoryPanel rows={closures} onReload={load} onMessage={setMessage}/>
    </>}

    {detail&&<div className="sale-detail-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setDetail(null)}}><aside className="sale-detail-drawer"><header><div><small>OPERAÇÃO DE VENDA</small><h2>Venda #{text(detail.sale.number)}</h2><p>{dt(detail.sale.completed_at||detail.sale.created_at)} · {text(detail.sale.pos)} · {text(detail.sale.operator)||'—'}</p></div><button onClick={()=>setDetail(null)}>×</button></header><div className="sale-detail-status"><span className={`sale-status ${text(detail.sale.status)}`}>{text(detail.sale.status)==='cancelled'?'CANCELADA':'REALIZADA'}</span>{detail.document_kind==='nfce'?<span className={`fiscal-chip ${text(detail.fiscal.status)}`}>NFC-e {text(detail.fiscal.status)||'pendente'}</span>:<span className="fiscal-chip pre">PRÉ-VENDA / NÃO FISCAL</span>}</div>
      <section className="sale-detail-summary"><div><span>Subtotal</span><strong>{money(detail.sale.subtotal)}</strong></div><div><span>Desconto</span><strong>{money(detail.sale.discount)}</strong></div><div><span>Acréscimo</span><strong>{money(detail.sale.surcharge)}</strong></div><div><span>Total</span><strong>{money(detail.sale.total)}</strong></div></section>
      <section><h3>Itens</h3><div className="detail-table"><table><thead><tr><th>Produto</th><th>Qtd.</th><th>Unit.</th><th>Total</th></tr></thead><tbody>{detail.items.map((i,n)=><tr key={text(i.id)||String(n)}><td><strong>{text(i.description)}</strong><small>{text(i.sku)}</small></td><td>{num(i.quantity).toLocaleString('pt-BR',{maximumFractionDigits:3})} {text(i.unit)}</td><td>{money(i.unit_price)}</td><td>{money(i.total)}</td></tr>)}</tbody></table></div></section>
      <section><h3>Pagamentos</h3><div className="payment-detail-list">{detail.payments.map((p,n)=><div key={text(p.id)||String(n)}><span>{paymentLabels[text(p.method)]||text(p.method)}</span><strong>{money(p.amount)}</strong><small>{text(p.status)}</small></div>)}</div></section>
      {detail.document_kind==='nfce'&&<section className="fiscal-detail"><h3>NFC-e</h3><dl><div><dt>Status</dt><dd>{text(detail.fiscal.status)||'—'}</dd></div><div><dt>Número / série</dt><dd>{text(detail.fiscal.number)||'—'} / {text(detail.fiscal.series)||'—'}</dd></div><div><dt>Autorização</dt><dd>{dt(detail.fiscal.authorization_at)}</dd></div><div><dt>Protocolo</dt><dd>{text(detail.fiscal.protocol)||'—'}</dd></div><div className="wide"><dt>Chave de acesso</dt><dd className="mono">{text(detail.fiscal.access_key)||'—'}</dd></div>{detail.fiscal.cancel_deadline?<div className="wide"><dt>Prazo normal para cancelamento</dt><dd>{dt(detail.fiscal.cancel_deadline)} {detail.fiscal.can_cancel_window?'· dentro da janela':'· prazo expirado'}</dd></div>:null}</dl></section>}
      <footer className="sale-detail-actions"><button onClick={printOperation}>Imprimir operação</button>{detail.fiscal.pdf_path?<button onClick={()=>window.open(text(detail.fiscal.pdf_path),'_blank','noopener')}>Abrir DANFE</button>:null}{detail.fiscal.xml_available?<button onClick={()=>void downloadXml()}>Baixar XML</button>:null}{text(detail.sale.status)==='completed'&&text(detail.fiscal.status)!=='authorized'?<button className="danger" onClick={()=>void cancelSale()}>Cancelar operação</button>:null}{text(detail.sale.status)==='completed'&&text(detail.fiscal.status)==='authorized'&&detail.fiscal.can_cancel_window?<button className="danger" onClick={()=>void cancelNfce()}>Cancelar NFC-e</button>:null}{text(detail.fiscal.status)==='authorized'&&!detail.fiscal.can_cancel_window?<span className="deadline-expired">Cancelamento normal: prazo de 30 min expirado</span>:null}</footer>
    </aside></div>}

    {cashModal&&<CashConference cashId={text(cashModal.id)} cash={cashModal} onClose={()=>setCashModal(null)} onClosed={async result=>{setCashModal(null);await load();setMessage(result);}}/>}
  </div>;
}
