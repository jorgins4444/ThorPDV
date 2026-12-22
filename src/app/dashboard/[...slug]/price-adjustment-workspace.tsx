'use client';

import { FormEvent, useState } from 'react';
import { erpLoad, erpSave } from './actions';
import { DataList, FormCard, Notice } from './data-list';
import { KitIcon, KpiCards, RowMenu, StatePill, type StateTone } from './list-kit';
import { executePriceAdjustment } from './price-adjustment-actions';

type Row=Record<string,unknown>;
const dt=(v:unknown)=>v?new Date(String(v)).toLocaleString('pt-BR'):'—';
const states:Record<string,[string,StateTone]>={scheduled:['Agendado','info'],draft:['Rascunho','warn'],executed:['Executado','ok'],completed:['Executado','ok'],cancelled:['Cancelado','off'],failed:['Falhou','bad']};
const change=(r:Row)=>{const v=Number(r.adjustment_value??0);const sign=v>0?'+':'';return r.adjustment_type==='fixed'?`${sign}${v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}`:`${sign}${v.toLocaleString('pt-BR')}%`;};

export function PriceAdjustmentWorkspace({initial,priceTables}:{initial:Row[];priceTables:Row[]}){
 const [rows,setRows]=useState(initial);const [message,setMessage]=useState('');const [formOpen,setFormOpen]=useState(false);
 async function refresh(){const r=await erpLoad('price_adjustments');if(r.ok)setRows(r.data)}
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const fd=new FormData(e.currentTarget);const r=await erpSave('price_adjustments',{name:String(fd.get('name')??''),price_table_id:String(fd.get('price_table_id')??''),adjustment_type:String(fd.get('adjustment_type')??'percent'),adjustment_value:Number(fd.get('adjustment_value')??0),execute_at:String(fd.get('execute_at')??''),status:'scheduled'});if(r.ok){setMessage('Ajuste agendado. Quando a data vencer, o catálogo aplica automaticamente antes da próxima venda.');setFormOpen(false);await refresh()}else setMessage(String(r.error??'Falha ao agendar'))}
 async function execute(id:string){if(!confirm('Executar este ajuste agora sobre todos os itens da tabela?'))return;const r=await executePriceAdjustment(id);if(r.ok){setMessage('Ajuste executado e preços da tabela atualizados.');await refresh()}else setMessage(String(r.error??'Falha ao executar'))}
 const waiting=(r:Row)=>['scheduled','draft'].includes(String(r.status));
 const how=(...list:string[])=>rows.filter(r=>list.includes(String(r.status))).length;
 if(formOpen)return <div className="lk"><FormCard title="Novo ajuste programado" hint="Use valor positivo para aumento e negativo para redução." onClose={()=>{setMessage('');setFormOpen(false);}}><form className="erp-form-grid" onSubmit={submit}><label>Descrição<input required name="name"/></label><label>Tabela<select required name="price_table_id"><option value="">Selecione...</option>{priceTables.map(t=><option value={String(t.id)} key={String(t.id)}>{String(t.name)}</option>)}</select></label><label>Tipo<select name="adjustment_type"><option value="percent">Percentual</option><option value="fixed">Valor fixo</option></select></label><label>Valor<input required name="adjustment_value" type="number" step="0.01"/></label><label>Executar em<input required name="execute_at" type="datetime-local"/></label><button className="erp-primary">Agendar ajuste</button></form>{message&&<p className="erp-message">{message}</p>}</FormCard></div>;
 return <div className="lk">
  <Notice text={message} onClose={()=>setMessage('')}/>
  <KpiCards label="Resumo dos ajustes" items={[
   {label:'Ajustes',value:rows.length,icon:'tag',tone:'blue'},{label:'Executados',value:how('executed','completed'),icon:'check',tone:'green'},
   {label:'Agendados',value:how('scheduled','draft'),icon:'clock',tone:'orange'},{label:'Cancelados ou com falha',value:how('cancelled','failed'),icon:'stop',tone:'purple'},
  ]}/>
  <DataList label="ajustes de preço" noun="ajustes" rows={rows} rowKey={(r,i)=>String(r.id??i)} empty="Nenhum ajuste programado" hint="Pesquisar por ajuste ou tabela..." find={r=>`${String(r.name)} ${String(r.price_table??'')}`}
   buttons={<><button type="button" className="lk-plain" onClick={()=>void refresh()}><KitIcon name="refresh"/>Atualizar</button><button type="button" className="lk-main" onClick={()=>{setMessage('');setFormOpen(true);}}><KitIcon name="plus"/>Novo Ajuste</button></>}
   columns={[
    {header:'Situação',cell:r=>{const [name,tone]=states[String(r.status)]??[String(r.status??'—'),'info' as StateTone];return <StatePill tone={tone}>{name}</StatePill>;}},
    {header:'Ajuste',cell:r=><b>{String(r.name)}</b>},{header:'Tabela',cell:r=>String(r.price_table??'—')},
    {header:'Tipo',cell:r=>r.adjustment_type==='fixed'?'Valor fixo':'Percentual'},{header:'Valor',align:'right',cell:r=>change(r)},{header:'Execução',cell:r=>dt(r.execute_at)},
   ]}
   acts={r=><RowMenu label={`Ações do ajuste ${String(r.name)}`} items={waiting(r)?[{label:'Executar agora',onSelect:()=>void execute(String(r.id))}]:[]}/>}
  />
 </div>;
}
