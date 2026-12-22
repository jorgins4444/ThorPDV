'use client';

import { FormEvent, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { erpSave } from './actions';
import { DataList, FormCard, Notice } from './data-list';
import { KitIcon, KpiCards } from './list-kit';
import { MovementPill, stockUnits } from './stock-movement';

type Row=Record<string,unknown>;
const dt=(v:unknown)=>v?new Date(String(v)).toLocaleString('pt-BR'):'—';
const num=(v:unknown)=>{const n=Number(v??0);return Number.isFinite(n)?n:0};

export function StockTransferLocations({products,locations,balances,history}:{products:Row[];locations:Row[];balances:Row[];history:Row[]}){
  const active=locations.filter(l=>l.active!==false);
  const defaultId=String(active.find(l=>Boolean(l.is_default))?.id??active[0]?.id??'');
  const [source,setSource]=useState(defaultId);
  const [destination,setDestination]=useState('');
  const [productId,setProductId]=useState('');
  const [quantity,setQuantity]=useState(1);
  const [notes,setNotes]=useState('');
  const [message,setMessage]=useState('');
  const [saving,setSaving]=useState(false);
  const [formOpen,setFormOpen]=useState(false);
  const router=useRouter();
  const localBalances=useMemo(()=>new Map(balances.filter(b=>String(b.stock_location_id)===source).map(b=>[String(b.product_id),num(b.available)])),[balances,source]);
  const transferRows=history.filter(r=>String(r.movement_type).startsWith('transfer_'));

  async function submit(e:FormEvent){
    e.preventDefault();
    if(source===destination){setMessage('Origem e destino precisam ser locais diferentes.');return;}
    setSaving(true);
    const r=await erpSave('stock',{product_id:productId,stock_location_id:source,destination_stock_location_id:destination,movement_type:'transfer',quantity,notes});
    setSaving(false);
    if(r.ok){setMessage('Transferência concluída entre os locais de estoque.');setFormOpen(false);setProductId('');setQuantity(1);setNotes('');router.refresh();}
    else setMessage(`Não foi possível transferir: ${String(r.error??'erro')}`);
  }

  return <div className="lk">
    <Notice text={message} onClose={()=>setMessage('')}/>
    <KpiCards label="Resumo das transferências" items={[
      {label:'Lançamentos',value:transferRows.length,icon:'layers',tone:'blue'},{label:'Entradas',value:transferRows.filter(r=>r.movement_type==='transfer_in').length,icon:'plus',tone:'green'},
      {label:'Saídas',value:transferRows.filter(r=>r.movement_type==='transfer_out').length,icon:'box',tone:'orange'},{label:'Locais ativos',value:active.length,icon:'people',tone:'purple'},
    ]}/>
    {formOpen&&<FormCard title="Nova transferência" hint="Move a quantidade do local de origem para o destino sem alterar o total geral quando os dois pertencem à mesma filial." onClose={()=>setFormOpen(false)}>
    <form className="erp-form-grid erp-advanced-form" onSubmit={submit}>
      <label>Local de origem<select required value={source} onChange={e=>{setSource(e.target.value);setProductId('');}}><option value="">Selecione...</option>{active.map(l=><option key={String(l.id)} value={String(l.id)}>{String(l.name)} — {String(l.branch_name??'')}</option>)}</select></label>
      <label>Local de destino<select required value={destination} onChange={e=>setDestination(e.target.value)}><option value="">Selecione...</option>{active.filter(l=>String(l.id)!==source).map(l=><option key={String(l.id)} value={String(l.id)}>{String(l.name)} — {String(l.branch_name??'')}</option>)}</select></label>
      <label>Produto<select required value={productId} onChange={e=>setProductId(e.target.value)}><option value="">Selecione...</option>{products.filter(p=>p.active!==false).map(p=><option key={String(p.id)} value={String(p.id)}>{String(p.name)} — saldo origem {String(localBalances.get(String(p.id))??0)}</option>)}</select></label>
      <label>Quantidade<input required type="number" min="0.001" step="0.001" value={quantity} onChange={e=>setQuantity(Number(e.target.value))}/></label>
      <label className="wide">Observação<input value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Motivo, documento ou responsável"/></label>
      <button className="erp-primary" disabled={saving||!source||!destination||!productId}>{saving?'Transferindo...':'Confirmar transferência'}</button>
    </form>
    </FormCard>}
    <DataList label="transferências" noun="lançamentos" rows={transferRows} rowKey={(r,i)=>String(r.id??i)} empty="Nenhuma transferência encontrada" hint="Pesquisar por produto, local ou observação..." find={r=>`${String(r.product??'')} ${String(r.stock_location??'')} ${String(r.branch??'')} ${String(r.notes??'')}`}
      buttons={!formOpen&&<button type="button" className="lk-main" onClick={()=>{setMessage('');setFormOpen(true);}}><KitIcon name="plus"/>Nova Transferência</button>}
      columns={[
        {header:'Tipo',cell:r=><MovementPill type={r.movement_type}/>},{header:'Data',cell:r=>dt(r.created_at)},{header:'Produto',cell:r=><b>{String(r.product??'—')}</b>},
        {header:'Local / Filial',cell:r=><><b>{String(r.stock_location??'—')}</b><small>{String(r.branch??'')}</small></>},{header:'Observação',cell:r=>String(r.notes??'—')},{header:'Quantidade',align:'right',cell:r=>stockUnits(r.quantity)},
      ]}
    />
  </div>;
}
