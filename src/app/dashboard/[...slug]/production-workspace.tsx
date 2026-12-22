'use client';

import { useMemo, useState, useTransition } from 'react';
import { erpProductionOrderStatus, erpProductionOrders } from './actions';
import { Notice } from './data-list';
import { KitIcon, KpiCards } from './list-kit';

type Row=Record<string,unknown>;
const text=(v:unknown)=>v==null?'':String(v);const num=(v:unknown)=>Number(v||0);
const statusLabel:Record<string,string>={queued:'Na fila',in_progress:'Em preparo',ready:'Pronto',delivered:'Entregue',canceled:'Cancelado',planned:'Planejado',completed:'Concluído'};

export function ProductionWorkspace({initial}:{initial:Row[]}){
 const [orders,setOrders]=useState(initial);const [filter,setFilter]=useState('open');const [message,setMessage]=useState('');const [pending,startTransition]=useTransition();
 const visible=useMemo(()=>orders.filter(o=>filter==='all'?true:filter==='open'?['queued','in_progress','ready'].includes(text(o.status)):text(o.status)===filter),[orders,filter]);
 const refresh=()=>startTransition(async()=>{const r=await erpProductionOrders();if(r.ok)setOrders(r.data);else setMessage(text(r.error));});
 const change=(id:string,status:string)=>startTransition(async()=>{const r=await erpProductionOrderStatus(id,status);if(!r.ok){setMessage(text(r.error));return;}setMessage(`Ordem atualizada para ${statusLabel[status]||status}.`);const list=await erpProductionOrders();if(list.ok)setOrders(list.data);});
 const how=(status:string)=>orders.filter(o=>text(o.status)===status).length;
 return <div className="lk"><Notice text={message} onClose={()=>setMessage('')}/><KpiCards label="Resumo da produção" items={[
  {label:'Hoje',value:orders.filter(o=>new Date(text(o.created_at)).toDateString()===new Date().toDateString()).length,hint:'ordens recebidas',icon:'calendar',tone:'blue'},{label:'Prontos',value:how('ready'),icon:'check',tone:'green'},
  {label:'Na fila',value:how('queued'),icon:'clock',tone:'orange'},{label:'Em preparo',value:how('in_progress'),icon:'layers',tone:'purple'},
 ]}/><section className="lk-bar" aria-label="Filtros da produção"><label className="lk-pick"><span>Situação:</span><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="open">Abertas</option><option value="queued">Na fila</option><option value="in_progress">Em preparo</option><option value="ready">Prontas</option><option value="delivered">Entregues</option><option value="all">Todas</option></select></label><div className="lk-end"><button type="button" className="lk-plain" onClick={refresh}><KitIcon name="refresh"/>Atualizar</button></div></section><section className="production-card"><div className="production-grid">{visible.length===0?<div className="production-empty">Nenhuma ordem de produção neste filtro.</div>:visible.map(o=><article className={`production-ticket st-${text(o.status)}`} key={text(o.id)}><header><div><small>OP #{text(o.number)} • Venda #{text(o.sale_number)||'—'}</small><h3>{num(o.planned_quantity).toLocaleString('pt-BR',{maximumFractionDigits:3})} × {text(o.product_name)}</h3></div><span>{statusLabel[text(o.status)]||text(o.status)}</span></header><div className="production-meta"><span><b>Setor</b>{text(o.production_sector)||'Cozinha'}</span><span><b>Impressora</b>{text(o.printer_name)||'Não definida'}</span><span><b>Entrada</b>{new Date(text(o.created_at)).toLocaleString('pt-BR')}</span><span><b>Impressão</b>{text(o.print_status)||'—'}</span></div>{text(o.notes)&&<p className="production-notes">{text(o.notes)}</p>}<details><summary>Insumos consumidos</summary><table><tbody>{(Array.isArray(o.items)?o.items:[]).map((i:Row)=><tr key={text(i.component_product_id)}><td>{text(i.component_name)}</td><td>{num(i.planned_quantity).toLocaleString('pt-BR',{maximumFractionDigits:4})} {text(i.unit)}</td></tr>)}</tbody></table></details><footer>{text(o.status)==='queued'&&<button onClick={()=>change(text(o.id),'in_progress')}>Iniciar preparo</button>}{text(o.status)==='in_progress'&&<button onClick={()=>change(text(o.id),'ready')}>Marcar pronto</button>}{text(o.status)==='ready'&&<button onClick={()=>change(text(o.id),'delivered')}>Entregue</button>}{['queued','in_progress'].includes(text(o.status))&&<button className="danger" onClick={()=>change(text(o.id),'canceled')}>Cancelar produção</button>}</footer></article>)}</div>{pending&&<div className="production-busy">Atualizando...</div>}</section></div>;
}
