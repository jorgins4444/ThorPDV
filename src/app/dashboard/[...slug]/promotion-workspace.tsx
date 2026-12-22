'use client';

import { FormEvent, useState } from 'react';
import { erpLoad, erpSave } from './actions';
import { DataList, FormCard, Notice } from './data-list';
import { ActButton, KitIcon, KpiCards, StatePill, businessToday } from './list-kit';

type Row=Record<string,unknown>;
const date=(v:unknown)=>v?new Date(String(v)).toLocaleString('pt-BR'):'—';

export function PromotionWorkspace({initial,products,groups}:{initial:Row[];products:Row[];groups:Row[]}){
  const [rows,setRows]=useState(initial);const [editing,setEditing]=useState<Row|null>(null);const [formOpen,setFormOpen]=useState(false);const [message,setMessage]=useState('');const [saving,setSaving]=useState(false);
  const rules=(editing?.rules??{}) as Record<string,unknown>;
  async function refresh(){const r=await erpLoad('promotions');if(r.ok)setRows(r.data);}
  async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();setSaving(true);const fd=new FormData(e.currentTarget);const payload:Record<string,unknown>={name:String(fd.get('name')??''),valid_from:String(fd.get('valid_from')??''),valid_to:String(fd.get('valid_to')??''),active:String(fd.get('active'))==='true',rules:{discount_type:String(fd.get('discount_type')??'percent'),discount_value:Number(fd.get('discount_value')??0),product_id:String(fd.get('product_id')??''),group_id:String(fd.get('group_id')??''),min_qty:Number(fd.get('min_qty')??1)}};if(editing?.id)payload.id=editing.id;const r=await erpSave('promotions',payload);setSaving(false);if(r.ok){setMessage('Promoção salva. O preço é calculado no servidor durante a venda.');setEditing(null);setFormOpen(false);await refresh();}else setMessage(String(r.error??'Falha ao salvar promoção'));}
  const today=businessToday();
  const stateOf=(r:Row)=>r.active===false?'off':r.valid_to&&String(r.valid_to).slice(0,10)<today?'ended':r.valid_from&&String(r.valid_from).slice(0,10)>today?'soon':'on';
  const stateText={on:'Ativa',off:'Inativa',ended:'Encerrada',soon:'Programada'} as const;const stateTone={on:'ok',off:'off',ended:'bad',soon:'info'} as const;
  const how=(st:string)=>rows.filter(r=>stateOf(r)===st).length;
  const ruleOf=(r:Row)=>(r.rules??{}) as Record<string,unknown>;
  const scopeOf=(r:Row)=>{const rule=ruleOf(r);const prod=products.find(p=>String(p.id)===String(rule.product_id??''));const group=groups.find(g=>String(g.id)===String(rule.group_id??''));return prod?String(prod.name):group?`Grupo: ${String(group.name)}`:'Todos os produtos';};
  const close=()=>{setEditing(null);setFormOpen(false);setMessage('');};
  if(formOpen)return <div className="lk"><FormCard title={editing?'Editar promoção':'Nova promoção'} hint="Se produto e grupo ficarem vazios, a promoção vale para todos os produtos." onClose={close}><form className="erp-form-grid" onSubmit={submit} key={String(editing?.id??'new')}><label>Nome<input name="name" required defaultValue={String(editing?.name??'')}/></label><label>Tipo de desconto<select name="discount_type" defaultValue={String(rules.discount_type??'percent')}><option value="percent">Percentual (%)</option><option value="fixed">Valor fixo (R$)</option></select></label><label>Desconto<input name="discount_value" type="number" min="0" step="0.01" required defaultValue={String(rules.discount_value??0)}/></label><label>Quantidade mínima<input name="min_qty" type="number" min="1" step="1" defaultValue={String(rules.min_qty??1)}/></label><label>Produto<select name="product_id" defaultValue={String(rules.product_id??'')}><option value="">Todos / filtrar por grupo</option>{products.map(p=><option key={String(p.id)} value={String(p.id)}>{String(p.name)}</option>)}</select></label><label>Grupo<select name="group_id" defaultValue={String(rules.group_id??'')}><option value="">Todos os grupos</option>{groups.map(g=><option key={String(g.id)} value={String(g.id)}>{String(g.name)}</option>)}</select></label><label>Início<input name="valid_from" type="datetime-local" defaultValue={editing?.valid_from?String(editing.valid_from).slice(0,16):''}/></label><label>Fim<input name="valid_to" type="datetime-local" defaultValue={editing?.valid_to?String(editing.valid_to).slice(0,16):''}/></label><label>Status<select name="active" defaultValue={editing?.active===false?'false':'true'}><option value="true">Ativa</option><option value="false">Inativa</option></select></label><div className="erp-promo-actions"><button className="erp-primary" disabled={saving}>{saving?'Salvando...':'Salvar promoção'}</button></div></form>{message&&<p className="erp-message">{message}</p>}</FormCard></div>;
  return <div className="lk">
    <Notice text={message} onClose={()=>setMessage('')}/>
    <KpiCards label="Resumo das promoções" items={[
      {label:'Cadastradas',value:rows.length,icon:'tag',tone:'blue'},{label:'Ativas agora',value:how('on'),icon:'check',tone:'green'},
      {label:'Programadas',value:how('soon'),icon:'clock',tone:'orange'},{label:'Encerradas ou inativas',value:how('ended')+how('off'),icon:'stop',tone:'purple'},
    ]}/>
    <DataList label="promoções" noun="promoções" rows={rows} rowKey={(r,i)=>String(r.id??i)} empty="Nenhuma promoção encontrada" hint="Pesquisar por nome, produto ou grupo..." find={r=>`${String(r.name)} ${scopeOf(r)}`}
      buttons={<><button type="button" className="lk-plain" onClick={()=>void refresh()}><KitIcon name="refresh"/>Atualizar</button><button type="button" className="lk-main" onClick={()=>{setMessage('');setEditing(null);setFormOpen(true);}}><KitIcon name="plus"/>Nova Promoção</button></>}
      columns={[
        {header:'Situação',cell:r=><StatePill tone={stateTone[stateOf(r)]}>{stateText[stateOf(r)]}</StatePill>},
        {header:'Promoção',cell:r=><b>{String(r.name)}</b>},
        {header:'Aplica em',cell:r=>scopeOf(r)},
        {header:'Desconto',cell:r=>{const rule=ruleOf(r);const v=Number(rule.discount_value??0);return <><b>{String(rule.discount_type)==='fixed'?v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):`${v.toLocaleString('pt-BR')}%`}</b><small>a partir de {String(rule.min_qty??1)} un.</small></>;}},
        {header:'Início',cell:r=>date(r.valid_from)},{header:'Fim',cell:r=>date(r.valid_to)},
      ]}
      acts={r=><ActButton icon="pencil" label={`Editar ${String(r.name)}`} onClick={()=>{setMessage('');setEditing(r);setFormOpen(true);}}/>}
    />
  </div>;
}
