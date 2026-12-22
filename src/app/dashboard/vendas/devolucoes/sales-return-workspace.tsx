'use client';

import { useEffect,useMemo,useState,useTransition } from 'react';
import { salesReturnDetail,salesReturnsDashboard } from './actions';
import { DataList, Notice } from '../../[...slug]/data-list';
import { ActButton, KitIcon, KpiCards, StatePill } from '../../[...slug]/list-kit';

type Row=Record<string,unknown>;
type Detail={return:Row;items:Row[];voucherMovements:Row[]};
const text=(v:unknown)=>v==null?'':String(v);
const num=(v:unknown)=>Number(v||0);
const money=(v:unknown)=>num(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const dt=(v:unknown)=>v?new Date(String(v)).toLocaleString('pt-BR'):'—';
function isoDate(d:Date){const y=d.getFullYear();const m=String(d.getMonth()+1).padStart(2,'0');const day=String(d.getDate()).padStart(2,'0');return `${y}-${m}-${day}`;}
function startOfMonth(){const n=new Date();return isoDate(new Date(n.getFullYear(),n.getMonth(),1));}
function today(){return isoDate(new Date());}
function toRange(value:string,end=false){const d=new Date(`${value}T00:00:00`);if(end)d.setDate(d.getDate()+1);return d.toISOString();}
const statusLabel:Record<string,string>={open:'Em aberto',completed:'Concluída',cancelled:'Cancelada'};
const movementLabel:Record<string,string>={issue:'Emissão do vale',debit:'Utilização em venda',reversal:'Estorno',credit:'Crédito'};

export function SalesReturnWorkspace(){
  const [start,setStart]=useState(startOfMonth());
  const [end,setEnd]=useState(today());
  const [status,setStatus]=useState('');
  const [branchId,setBranchId]=useState('');
  const [search,setSearch]=useState('');
  const [rows,setRows]=useState<Row[]>([]);
  const [branches,setBranches]=useState<Row[]>([]);
  const [summary,setSummary]=useState<Row>({});
  const [message,setMessage]=useState('');
  const [detail,setDetail]=useState<Detail|null>(null);
  const [detailLoading,setDetailLoading]=useState('');
  const [pending,startTransition]=useTransition();

  const filters=useMemo(()=>({start:toRange(start),end:toRange(end,true),status:status||undefined,branchId:branchId||undefined,search:search.trim()||undefined}),[start,end,status,branchId,search]);

  async function load(){
    setMessage('');
    const r=await salesReturnsDashboard(filters);
    if(!r.ok){setMessage(text(r.error||'Não foi possível carregar as devoluções.'));return;}
    setRows(r.data);setSummary(r.summary);setBranches(r.branches);
  }
  useEffect(()=>{startTransition(()=>{void load()})},[]);

  async function openDetail(id:string){
    setDetailLoading(id);setMessage('');
    const r=await salesReturnDetail(id);
    setDetailLoading('');
    if(!r.ok){setMessage(text(r.error||'Não foi possível abrir a devolução.'));return;}
    setDetail({return:r.return,items:r.items,voucherMovements:r.voucherMovements});
  }

  const beneficiary=(row:Row)=>text(row.customer_name)||text(row.guest_name)||text(row.guest_document)||'Pessoa sem cadastro';
  const creditType=(row:Row)=>text(row.credit_type)==='store_credit_voucher'?'Vale Crédito':'Crédito no cliente';

  const reload=()=>startTransition(()=>{void load()});
  return <div className="returns-workspace lk">
    <Notice text={message} onClose={()=>setMessage('')}/>
    <KpiCards label="Resumo das devoluções" items={[
      {label:'Total devolvido',value:money(summary.total_returned),hint:'no período selecionado',icon:'coins',tone:'blue'},
      {label:'Concluídas',value:num(summary.completed),hint:'crédito concluído ou vale utilizado',icon:'check',tone:'green'},
      {label:'Em aberto',value:num(summary.open),hint:'vales ainda com saldo',icon:'clock',tone:'orange'},
      {label:'Saldo de vales',value:money(summary.voucher_open_balance),hint:'Vale Crédito disponível',icon:'wallet',tone:'purple'},
    ]}/>
    <DataList label="devoluções" noun="devoluções" rows={rows} busy={pending} rowKey={row=>text(row.return_id)} empty="Nenhuma devolução encontrada"
      hint="Pesquisar venda, vale, cliente, CPF ou operador e Enter" query={search} onQuery={setSearch} onQueryEnter={reload}
      filters={<>
        <div className="lk-period"><span>Período:</span><input type="date" aria-label="De" value={start} onChange={e=>setStart(e.target.value)}/><span>até</span><input type="date" aria-label="Até" value={end} onChange={e=>setEnd(e.target.value)}/></div>
        <label className="lk-pick"><span>Situação:</span><select value={status} onChange={e=>setStatus(e.target.value)}><option value="">Todas</option><option value="open">Em aberto</option><option value="completed">Concluídas</option><option value="cancelled">Canceladas</option></select></label>
        <label className="lk-pick"><span>Filial:</span><select value={branchId} onChange={e=>setBranchId(e.target.value)}><option value="">Todas</option>{branches.map(b=><option key={text(b.id)} value={text(b.id)}>{text(b.name)}</option>)}</select></label>
      </>}
      buttons={<button type="button" className="lk-main" disabled={pending} onClick={reload}><KitIcon name="funnel"/>{pending?'Atualizando...':'Aplicar filtros'}</button>}
      totals={list=>[{label:'Total devolvido',value:money(list.reduce((sum,r)=>sum+num(r.total),0)),tone:'blue'}]}
      onOpen={row=>void openDetail(text(row.return_id))}
      columns={[
        {header:'Situação',cell:row=>{const st=text(row.operational_status);return <StatePill tone={st==='open'?'warn':st==='completed'?'ok':'off'}>{statusLabel[st]||st||'—'}</StatePill>;}},
        {header:'Data',cell:row=>dt(row.created_at)},
        {header:'Venda',cell:row=><><b>#{text(row.sale_number)||'—'}</b><small>{num(row.items_count)} item(ns)</small></>},
        {header:'Beneficiário',cell:row=><><b>{beneficiary(row)}</b><small>{text(row.customer_document)||text(row.guest_document)}</small></>},
        {header:'Filial / PDV',cell:row=><><b>{text(row.branch)||'—'}</b><small>{text(row.pos)||'PDV não identificado'} · {text(row.operator)||'sem operador'}</small></>},
        {header:'Restituição',cell:row=><><b>{creditType(row)}</b>{text(row.voucher_number)&&<small>{text(row.voucher_number)} · {text(row.operational_status)==='open'?`saldo ${money(row.voucher_remaining)}`:`utilizado ${money(row.voucher_used_amount)}`}</small>}</>},
        {header:'Valor',align:'right',cell:row=>money(row.total)},
      ]}
      acts={row=><ActButton icon="eye" label="Ver detalhes da devolução" disabled={detailLoading===text(row.return_id)} onClick={()=>void openDetail(text(row.return_id))}/>}
    />

    {detail&&<div className="returns-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setDetail(null)}}><aside className="returns-detail">
      <header><div><small>DEVOLUÇÃO</small><h2>Venda #{text(detail.return.sale_number)}</h2><p>{dt(detail.return.created_at)} · {text(detail.return.branch)} · {text(detail.return.pos)}</p></div><button aria-label="Fechar" onClick={()=>setDetail(null)}>×</button></header>
      <section className="returns-detail-summary">
        <article><span>Valor devolvido</span><strong>{money(detail.return.total)}</strong></article>
        <article><span>Situação</span><strong>{statusLabel[text(detail.return.operational_status)]||text(detail.return.operational_status)}</strong></article>
        <article><span>Restituição</span><strong>{creditType(detail.return)}</strong></article>
        <article><span>Operador</span><strong>{text(detail.return.operator)||'—'}</strong></article>
      </section>
      <section className="returns-detail-section"><h3>Beneficiário</h3><div className="returns-beneficiary"><strong>{beneficiary(detail.return)}</strong><span>{text(detail.return.customer_document)||text(detail.return.guest_document)||'Sem documento informado'}</span></div></section>
      {text(detail.return.reason)&&<section className="returns-detail-section"><h3>Motivo</h3><p>{text(detail.return.reason)}</p></section>}
      <section className="returns-detail-section"><div className="returns-title-row"><h3>Produtos devolvidos</h3><span>{detail.items.length} item(ns)</span></div><div className="returns-items"><div className="head"><span>Produto</span><span>Qtd.</span><span>Unitário</span><span>Total</span></div>{detail.items.map((item,i)=><div key={text(item.id)||String(i)}><span><strong>{text(item.description)||'Produto'}</strong><small>{text(item.sku)?`SKU ${text(item.sku)}`:''}</small></span><span>{num(item.quantity).toLocaleString('pt-BR',{maximumFractionDigits:3})} {text(item.unit)}</span><span>{money(item.unit_price)}</span><strong>{money(item.total)}</strong></div>)}</div></section>
      {text(detail.return.voucher_number)&&<section className="returns-detail-section returns-voucher-panel"><div className="returns-title-row"><div><small>VALE CRÉDITO</small><h3>{text(detail.return.voucher_number)}</h3></div><span className={`returns-status status-${num(detail.return.voucher_remaining)>0.001?'open':'completed'}`}>{num(detail.return.voucher_remaining)>0.001?'Em aberto':'Concluído'}</span></div><div className="returns-voucher-numbers"><span>Emitido <b>{dt(detail.return.voucher_issued_at)}</b></span><span>Valor original <b>{money(detail.return.voucher_original_amount)}</b></span><span>Utilizado <b>{money(detail.return.voucher_used_amount)}</b></span><span>Saldo <b>{money(detail.return.voucher_remaining)}</b></span></div></section>}
      {detail.voucherMovements.length>0&&<section className="returns-detail-section"><div className="returns-title-row"><h3>Histórico do Vale Crédito</h3><span>{detail.voucherMovements.length} movimento(s)</span></div><div className="returns-timeline">{detail.voucherMovements.map((m,i)=><article key={text(m.id)||String(i)}><div><strong>{movementLabel[text(m.entry_type)]||text(m.entry_type)}</strong><small>{dt(m.created_at)}{text(m.sale_number)?` · Venda #${text(m.sale_number)}`:''}</small></div><b className={text(m.entry_type)==='debit'?'negative':''}>{text(m.entry_type)==='debit'?'- ':''}{money(m.amount)}</b></article>)}</div></section>}
    </aside></div>}
  </div>;
}
