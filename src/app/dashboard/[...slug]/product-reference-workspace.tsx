'use client';
import { useState,useTransition } from 'react';
import { productBrandSave,productCategorySave,productReferenceList,productUnitSave,productAttributeSave } from './product-reference-actions';
import { DataList, Notice, type ListColumn } from './data-list';
import { ActButton, KitIcon, KpiCards, RowMenu, StatePill } from './list-kit';
import { ProductReferenceModal } from './product-reference-modal';
type Row=Record<string,unknown>;export type ReferenceKind='brands'|'categories'|'units'|'attributes';
const text=(v:unknown)=>v==null?'':String(v);const num=(v:unknown)=>Number(v||0)||0;
const info={brands:['Marcas','Nova'],categories:['Categorias','Nova categoria'],units:['Unidades de Medida','Nova unidade'],attributes:['Atributos','Novo']} as const;
const status:ListColumn<Row>={header:'Situação',cell:r=><StatePill tone={r.active===false?'off':'ok'}>{r.active===false?'Inativo':'Ativo'}</StatePill>};
const label:ListColumn<Row>={header:'Descrição',cell:r=><b>{text(r.name)}</b>};
const used:ListColumn<Row>={header:'Produtos',align:'right',cell:r=>num(r.product_count).toLocaleString('pt-BR')};
const columns:Record<ReferenceKind,ListColumn<Row>[]>={
 brands:[status,label,used],
 categories:[status,{header:'Referência',cell:r=>text(r.code)||'—'},label,used],
 units:[status,{header:'Código',cell:r=><b>{text(r.code)}</b>},{header:'Descrição',cell:r=>text(r.name)},{header:'Casas decimais',align:'right',cell:r=>num(r.decimal_places)},used],
 attributes:[status,label,{header:'Tipo',cell:r=>text(r.attribute_type)==='color'?'Cor':text(r.attribute_type)==='size'?'Tamanho':'Texto'},{header:'Valores',align:'right',cell:r=>num(r.value_count)}],
};
function friendly(v:unknown){const s=text(v);if(s.includes('unique')||s.includes('duplicate'))return 'Já existe um cadastro com essa informação.';return s||'Não foi possível concluir a operação.'}
export function ProductReferenceWorkspace({kind,initial}:{kind:ReferenceKind;initial:Row[]}){const [data,setData]=useState(initial);const [search,setSearch]=useState('');const [editing,setEditing]=useState<Row|null|undefined>(undefined);const [message,setMessage]=useState('');const [pending,startTransition]=useTransition();
 async function refresh(){const r=await productReferenceList(kind,search);if(r.ok)setData(r.data);else setMessage(friendly(r.error))}
 async function save(payload:Row){let r:Record<string,unknown>;if(kind==='brands')r=await productBrandSave(payload);else if(kind==='categories')r=await productCategorySave(payload);else if(kind==='units')r=await productUnitSave(payload);else r=await productAttributeSave(payload);if(!r.ok){setMessage(friendly(r.error));return false}await refresh();setMessage('Cadastro salvo com sucesso.');return true}
 function toggle(row:Row){startTransition(async()=>{await save({...row,active:row.active===false})})}
 const on=data.filter(r=>r.active!==false).length;const count=kind==='attributes'?'value_count':'product_count';
 return <div className="lk"><Notice text={message} onClose={()=>setMessage('')}/><KpiCards label={`Resumo de ${info[kind][0]}`} items={[
  {label:info[kind][0],value:data.length,icon:'layers',tone:'blue'},{label:'Ativos',value:on,icon:'check',tone:'green'},{label:'Inativos',value:data.length-on,icon:'stop',tone:'orange'},
  {label:kind==='attributes'?'Valores cadastrados':'Produtos vinculados',value:data.reduce((sum,r)=>sum+num(r[count]),0).toLocaleString('pt-BR'),icon:'box',tone:'purple'},
 ]}/><DataList label={info[kind][0]} noun="cadastros" rows={data} busy={pending} columns={columns[kind]} rowKey={r=>text(r.id)} empty="Nenhum cadastro encontrado" hint="Pesquisar e Enter" query={search} onQuery={setSearch} onQueryEnter={()=>startTransition(refresh)}
  buttons={<><button type="button" className="lk-plain" onClick={()=>startTransition(refresh)}><KitIcon name="refresh"/>Atualizar</button><button type="button" className="lk-main" onClick={()=>setEditing(null)}><KitIcon name="plus"/>{info[kind][1]}</button></>}
  acts={r=><><ActButton icon="pencil" label={`Editar ${text(r.name)}`} onClick={()=>setEditing(r)}/><RowMenu label={`Mais ações de ${text(r.name)}`} items={[{label:r.active===false?'Ativar':'Desativar',onSelect:()=>toggle(r)}]}/></>}
 />{editing!==undefined&&<ProductReferenceModal kind={kind} row={editing} suggestedCode={Math.max(0,...data.map(x=>num(x.code)))+1} onClose={()=>setEditing(undefined)} onSave={async p=>{const ok=await save(p);if(ok)setEditing(undefined);return ok}}/>}</div>}


