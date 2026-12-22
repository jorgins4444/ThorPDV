'use client';

import Link from 'next/link';
import { FormEvent, useMemo, useState } from 'react';
import { financialStructureGet, financialStructureSave } from './financial-structure-actions';
import { DataList, Notice } from './data-list';
import { ActButton, KitIcon, KpiCards, StatePill, type KpiItem } from './list-kit';

type Row=Record<string,unknown>;
type Tab='accounts'|'categories'|'cost_centers';
type Modal={resource:'account'|'category'|'cost_center';row?:Row}|null;
const text=(v:unknown)=>v==null?'':String(v);
const yes=(v:unknown)=>v!==false&&v!=='false';
const typeLabel:Record<string,string>={asset:'Ativo',liability:'Passivo',equity:'Patrimônio Líquido',revenue:'Receita',cost:'Custo',expense:'Despesa'};

export function FinancialStructureWorkspace({activeTab,initialAccounts,initialCategories,initialCostCenters,branches}:{activeTab:Tab;initialAccounts:Row[];initialCategories:Row[];initialCostCenters:Row[];branches:Row[]}){
  const [accounts,setAccounts]=useState(initialAccounts);
  const [categories,setCategories]=useState(initialCategories);
  const [costCenters,setCostCenters]=useState(initialCostCenters);
  const [modal,setModal]=useState<Modal>(null);
  const [message,setMessage]=useState('');
  const [saving,setSaving]=useState(false);
  const postingAccounts=useMemo(()=>accounts.filter(a=>yes(a.active)&&yes(a.posting)),[accounts]);

  async function refresh(){
    const r=await financialStructureGet();
    if(r.ok){setAccounts(r.accounts);setCategories(r.categories);setCostCenters(r.cost_centers);}
  }

  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!modal)return;
    const fd=new FormData(e.currentTarget);
    const base={id:text(modal.row?.id)||undefined,code:text(fd.get('code')),name:text(fd.get('name')),active:fd.get('active')==='on'};
    let payload:Row=base;
    if(modal.resource==='account') payload={...base,parent_id:text(fd.get('parent_id'))||null,account_type:text(fd.get('account_type')),nature:text(fd.get('nature')),posting:fd.get('posting')==='on'};
    if(modal.resource==='category') payload={...base,entry_type:text(fd.get('entry_type')),default_chart_account_id:text(fd.get('default_chart_account_id'))||null};
    if(modal.resource==='cost_center') payload={...base,branch_id:text(fd.get('branch_id'))||null,description:text(fd.get('description')),is_default:fd.get('is_default')==='on'};
    setSaving(true);setMessage('');const r=await financialStructureSave(modal.resource,payload);setSaving(false);
    if(!r.ok){setMessage(`Não foi possível salvar: ${text(r.error||'erro')}`);return;}
    await refresh();setModal(null);setMessage('Estrutura financeira atualizada com sucesso.');
  }

  const currentTitle=activeTab==='accounts'?'Plano de Contas':activeTab==='categories'?'Categorias Financeiras':'Centros de Custo';
  const resource=activeTab==='accounts'?'account':activeTab==='categories'?'category':'cost_center';

  const list=activeTab==='accounts'?accounts:activeTab==='categories'?categories:costCenters;
  const how=(test:(r:Row)=>boolean)=>list.filter(test).length;
  const off:KpiItem={label:'Inativos',value:how(r=>!yes(r.active)),icon:'stop',tone:'purple'};
  const cards:KpiItem[]=activeTab==='accounts'?[
    {label:'Contas cadastradas',value:list.length,icon:'layers',tone:'blue'},{label:'Receitas',value:how(r=>text(r.account_type)==='revenue'),icon:'coins',tone:'green'},
    {label:'Custos e despesas',value:how(r=>['cost','expense'].includes(text(r.account_type))),icon:'wallet',tone:'orange'},off,
  ]:activeTab==='categories'?[
    {label:'Categorias',value:list.length,icon:'tag',tone:'blue'},{label:'Entradas',value:how(r=>['receivable','both'].includes(text(r.entry_type))),hint:'usadas em Contas a Receber',icon:'coins',tone:'green'},
    {label:'Saídas',value:how(r=>['payable','both'].includes(text(r.entry_type))),hint:'usadas em Contas a Pagar',icon:'wallet',tone:'orange'},off,
  ]:[
    {label:'Centros de custo',value:list.length,icon:'layers',tone:'blue'},{label:'Ativos',value:how(r=>yes(r.active)),icon:'check',tone:'green'},
    {label:'Ligados a filiais',value:how(r=>Boolean(text(r.branch))),icon:'people',tone:'orange'},off,
  ];
  const state={header:'Situação',cell:(r:Row)=><StatePill tone={yes(r.active)?'ok':'off'}>{yes(r.active)?'Ativo':'Inativo'}</StatePill>};
  const code={header:'Código',cell:(r:Row)=><b>{text(r.code)}</b>};
  const columns=activeTab==='accounts'?[state,code,
    {header:'Conta',cell:(r:Row)=><><b>{text(r.name)}</b>{text(r.parent_name)&&<small>Grupo: {text(r.parent_code)} · {text(r.parent_name)}</small>}</>},
    {header:'Tipo',cell:(r:Row)=>typeLabel[text(r.account_type)]||text(r.account_type)||'—'},
    {header:'Natureza',cell:(r:Row)=>text(r.nature)==='credit'?'Credora':'Devedora'},
    {header:'Recebe lançamento',cell:(r:Row)=>yes(r.posting)?'Sim':'Não, é grupo'},
  ]:activeTab==='categories'?[state,code,
    {header:'Categoria',cell:(r:Row)=><b>{text(r.name)}</b>},
    {header:'Aplicação',cell:(r:Row)=>text(r.entry_type)==='payable'?'Saídas / Pagar':text(r.entry_type)==='receivable'?'Entradas / Receber':'Entradas e saídas'},
    {header:'Conta padrão',cell:(r:Row)=>text(r.account_name)?`${text(r.account_code)} · ${text(r.account_name)}`:'Sem conta'},
  ]:[state,code,
    {header:'Centro de custo',cell:(r:Row)=><><b>{text(r.name)}</b>{text(r.description)&&<small>{text(r.description)}</small>}</>},
    {header:'Filial',cell:(r:Row)=>text(r.branch)||'Corporativo'},
    {header:'Padrão',cell:(r:Row)=>yes(r.is_default)?'Sim':'Não'},
  ];

  return <div className="financial-structure lk">
    <Notice text={message} onClose={()=>setMessage('')}/>
    <KpiCards label={`Resumo de ${currentTitle}`} items={cards}/>
    <DataList key={activeTab} label={currentTitle} noun="cadastros" rows={list} columns={columns} rowKey={(r,i)=>text(r.id)||String(i)} empty="Nenhum cadastro encontrado" hint="Pesquisar por código ou nome..." find={r=>`${text(r.code)} ${text(r.name)} ${text(r.parent_name)} ${text(r.branch)}`}
      filters={<nav className="lk-seg" aria-label="Estrutura financeira"><Link aria-current={activeTab==='accounts'?'page':undefined} href="/dashboard/financeiro/plano-contas">Plano de Contas</Link><Link aria-current={activeTab==='categories'?'page':undefined} href="/dashboard/financeiro/categorias">Categorias</Link><Link aria-current={activeTab==='cost_centers'?'page':undefined} href="/dashboard/financeiro/centros-custo">Centros de Custo</Link></nav>}
      buttons={<button type="button" className="lk-main" onClick={()=>setModal({resource})}><KitIcon name="plus"/>Novo Cadastro</button>}
      acts={r=><ActButton icon="pencil" label={`Editar ${text(r.name)}`} onClick={()=>setModal({resource,row:r})}/>}
    />

    {modal&&<div className="financial-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setModal(null)}}><section className="financial-modal"><header><div><small>{modal.row?'EDIÇÃO':'NOVO CADASTRO'}</small><h2>{modal.resource==='account'?'Conta gerencial':modal.resource==='category'?'Categoria financeira':'Centro de custo'}</h2></div><button onClick={()=>setModal(null)}>×</button></header><form onSubmit={submit}>
      <label>Código<input required name="code" defaultValue={text(modal.row?.code)} placeholder={modal.resource==='account'?'5.1.06':'EXEMPLO'}/></label>
      <label className="wide">Nome<input required name="name" defaultValue={text(modal.row?.name)}/></label>
      {modal.resource==='account'&&<><label className="wide">Conta superior<select name="parent_id" defaultValue={text(modal.row?.parent_id)}><option value="">Sem conta superior</option>{accounts.filter(a=>text(a.id)!==text(modal.row?.id)&&!yes(a.posting)).map(a=><option key={text(a.id)} value={text(a.id)}>{text(a.code)} · {text(a.name)}</option>)}</select></label><label>Tipo<select name="account_type" defaultValue={text(modal.row?.account_type)||'expense'}><option value="asset">Ativo</option><option value="liability">Passivo</option><option value="equity">Patrimônio Líquido</option><option value="revenue">Receita</option><option value="cost">Custo</option><option value="expense">Despesa</option></select></label><label>Natureza<select name="nature" defaultValue={text(modal.row?.nature)||'debit'}><option value="debit">Devedora</option><option value="credit">Credora</option></select></label><label className="check"><input type="checkbox" name="posting" defaultChecked={modal.row?yes(modal.row.posting):true}/> Conta de movimentação</label></>}
      {modal.resource==='category'&&<><label>Aplicação<select name="entry_type" defaultValue={text(modal.row?.entry_type)||'payable'}><option value="payable">Contas a pagar</option><option value="receivable">Contas a receber</option><option value="both">Ambos</option></select></label><label className="wide">Conta gerencial padrão<select required name="default_chart_account_id" defaultValue={text(modal.row?.default_chart_account_id)}><option value="">Selecione...</option>{postingAccounts.map(a=><option key={text(a.id)} value={text(a.id)}>{text(a.code)} · {text(a.name)}</option>)}</select></label></>}
      {modal.resource==='cost_center'&&<><label className="wide">Filial<select name="branch_id" defaultValue={text(modal.row?.branch_id)}><option value="">Corporativo / todas as filiais</option>{branches.map(b=><option key={text(b.id)} value={text(b.id)}>{text(b.name)}</option>)}</select></label><label className="wide">Descrição<textarea name="description" defaultValue={text(modal.row?.description)}/></label><label className="check"><input type="checkbox" name="is_default" defaultChecked={yes(modal.row?.is_default)}/> Centro padrão neste escopo</label></>}
      <label className="check"><input type="checkbox" name="active" defaultChecked={modal.row?yes(modal.row.active):true}/> Ativo</label>
      <div className="financial-modal-actions"><button type="button" onClick={()=>setModal(null)}>Cancelar</button><button className="primary" disabled={saving}>{saving?'Salvando...':'Salvar'}</button></div>
    </form></section></div>}
  </div>;
}
