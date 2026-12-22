'use client';

import { useMemo,useState,useTransition } from 'react';
import { erpSave } from './actions';
import { DataList, FormCard, Notice } from './data-list';
import { ActButton, KitIcon, KpiCards, RowMenu, StatePill } from './list-kit';
import { setPdvOperatorCommission, setPdvOperatorPin } from './operator-actions';

type Row=Record<string,unknown>;
const text=(v:unknown)=>v==null?'':String(v);
const permission=(value:unknown,section:string,key:string)=>{
  if(!value||typeof value!=='object')return undefined;
  const group=(value as Record<string,unknown>)[section];
  if(!group||typeof group!=='object')return undefined;
  return (group as Record<string,unknown>)[key];
};
const effectiveAccess=(profile?:Row)=>{
  if(!profile)return ['Sem perfil'];
  if(profile.active===false)return ['Perfil inativo'];
  const perms=profile.permissions;
  const labels:string[]=[];
  if(permission(perms,'supervisor','authorize')===true)labels.push('Supervisor');
  if(permission(perms,'sale','create')===true)labels.push('Venda');
  if(permission(perms,'sale','cancel')===true)labels.push('Cancela');
  if(permission(perms,'sale','return')===true)labels.push('Devolve');
  if(permission(perms,'settings','edit')===true)labels.push('Configura PDV');
  if(permission(perms,'fiscal','view')===true)labels.push('Fiscal');
  if(permission(perms,'cash','open')===true)labels.push('Abre caixa');
  if(permission(perms,'cash','close')===true)labels.push('Fecha caixa');
  if(permission(perms,'cash','close_previous')===true)labels.push('Fecha caixas anteriores');
  if(permission(perms,'cash','blind_close')===true)labels.push('Fechamento às cegas');
  if(permission(perms,'cash','movement')===true)labels.push('Sangria/suprimento');
  if(permission(perms,'print','receipt')===true)labels.push('Imprime comprovante');
  if(permission(perms,'print','reprint')===true)labels.push('Reimprime');
  if(permission(perms,'sale','remove_item')===true)labels.push('Remove item');
  if(permission(perms,'discount','apply')===true)labels.push('Desconto');
  if(permission(perms,'discount','override_limit')===true)labels.push('Excede desconto');
  if(permission(perms,'customer','identify')===true)labels.push('Identifica cliente');
  if(permission(perms,'hardware','manual_drawer')===true)labels.push('Abre gaveta');
  if(permission(perms,'hardware','scale')===true)labels.push('Balança');
  if(permission(perms,'fiscal','request_nfce')===true)labels.push('Solicita NFC-e');
  if(permission(perms,'fiscal','reprint')===true)labels.push('Reimprime NFC-e');
  if(permission(perms,'fiscal','cancel_nfce')===true)labels.push('Cancela NFC-e');
  if(permission(perms,'print','nfce')===true)labels.push('Imprime NFC-e');
  if(permission(perms,'sync','manual')===true)labels.push('Sincroniza');
  for(const [key,label] of [['cash','Dinheiro'],['pix','PIX'],['debit_card','Débito'],['credit_card','Crédito'],['voucher','Voucher'],['integrated','TEF']] as const){if(permission(perms,'payment',key)===true)labels.push(label);}
  return labels.length?labels:['Sem operações'];
};

export function OperatorWorkspace({initialUsers,profiles,branches}:{initialUsers:Row[];profiles:Row[];branches:Row[]}){
  const [users,setUsers]=useState(initialUsers);const [pending,startTransition]=useTransition();const [message,setMessage]=useState('');
  const emptyForm=()=>({id:'',name:'',email:'',profile_id:text(profiles.find(p=>p.active!==false)?.id),branch_id:text(branches[0]?.id),active:true,pin:'',commission_percent:'0'});
  const [form,setForm]=useState(emptyForm);const [formOpen,setFormOpen]=useState(false);
  const profileMap=useMemo(()=>new Map(profiles.map(p=>[text(p.id),p])),[profiles]);
  const selectedProfile=profileMap.get(form.profile_id);
  const reset=()=>setForm(emptyForm());
  const save=()=>startTransition(async()=>{
    setMessage('');
    if(!form.name.trim())return setMessage('Informe o nome do operador.');
    if(!form.profile_id||!selectedProfile)return setMessage('Selecione um perfil PDV válido. O perfil vinculado pode ter sido removido.');
    if(selectedProfile?.active===false)return setMessage('O perfil selecionado está inativo. Ative o perfil ou escolha outro.');
    const commission=Number(form.commission_percent||0);
    if(!Number.isFinite(commission)||commission<0||commission>100)return setMessage('A comissão deve ficar entre 0% e 100%.');
    const payload:Record<string,unknown>={id:form.id||undefined,name:form.name,email:form.email||undefined,profile_id:form.profile_id,branch_id:form.branch_id||undefined,active:form.active};
    const r=await erpSave('users_pdv',payload);
    if(!r.ok)return setMessage(text(r.error||'Falha ao salvar usuário.'));
    const id=text(r.id||form.id);
    const commissionResult=await setPdvOperatorCommission(id,commission);
    if(!commissionResult.ok)return setMessage(`Usuário salvo, mas a comissão falhou: ${text(commissionResult.error)}`);
    if(form.pin){const pin=await setPdvOperatorPin(id,form.pin);if(!pin.ok)return setMessage(`Usuário salvo, mas o PIN falhou: ${text(pin.error)}`);}
    setUsers(prev=>{const profile=profileMap.get(form.profile_id);const branch=branches.find(b=>text(b.id)===form.branch_id);const next={id,name:form.name,email:form.email,profile_id:form.profile_id,profile:text(profile?.name),branch_id:form.branch_id,branch:text(branch?.name),active:form.active,commission_percent:commission};return form.id?prev.map(u=>text(u.id)===form.id?{...u,...next}:u):[next,...prev];});
    reset();setFormOpen(false);setMessage('Operador salvo. O perfil e as permissões serão aplicados no próximo sync/login do ThorPDV Desktop.');
  });
  const edit=(u:Row)=>{setMessage('');setFormOpen(true);setForm({id:text(u.id),name:text(u.name),email:text(u.email),profile_id:text(u.profile_id),branch_id:text(u.branch_id),active:u.active!==false,pin:'',commission_percent:text(u.commission_percent||0)});};
  const quickPin=(u:Row)=>{const value=window.prompt(`Novo PIN para ${text(u.name)} (4 a 8 dígitos):`,'');if(value==null)return;startTransition(async()=>{const r=await setPdvOperatorPin(text(u.id),value);setMessage(r.ok?`PIN de ${text(u.name)} atualizado. Sincronize o PDV Desktop.`:text(r.error||'Falha ao alterar PIN.'));});};
  const supervisors=users.filter(u=>effectiveAccess(profileMap.get(text(u.profile_id))).includes('Supervisor')).length;
  const activeCount=users.filter(u=>u.active!==false).length;
  if(formOpen)return <div className="lk">
    <FormCard title={form.id?'Editar operador':'Novo operador'} hint="Usuários sincronizados com os caixas Windows para identificação por PIN." onClose={()=>{reset();setMessage('');setFormOpen(false);}}>
      <div className="operator-form-grid">
        <label><span>Nome</span><input value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Ex.: João - Caixa"/></label>
        <label><span>E-mail / identificador</span><input value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="operador@empresa.local"/></label>
        <label><span>Perfil</span><select value={form.profile_id} onChange={e=>setForm({...form,profile_id:e.target.value})}>{profiles.map(p=><option key={text(p.id)} value={text(p.id)} disabled={p.active===false}>{text(p.name)}{p.active===false?' (inativo)':''}</option>)}</select></label>
        <label><span>Filial</span><select value={form.branch_id} onChange={e=>setForm({...form,branch_id:e.target.value})}>{branches.map(b=><option value={text(b.id)} key={text(b.id)}>{text(b.name)}</option>)}</select></label>
        <label><span>Comissão sobre vendas (%)</span><input type="number" min="0" max="100" step="0.01" value={form.commission_percent} onChange={e=>setForm({...form,commission_percent:e.target.value})} placeholder="Ex.: 2,00"/></label>
        <label><span>PIN {form.id?'(deixe vazio para manter)':''}</span><input type="password" inputMode="numeric" maxLength={8} value={form.pin} onChange={e=>setForm({...form,pin:e.target.value.replace(/\D/g,'')})} placeholder="4 a 8 dígitos"/></label>
        <label className="operator-check"><input type="checkbox" checked={form.active} onChange={e=>setForm({...form,active:e.target.checked})}/><span>Usuário ativo</span></label>
      </div>
      <div className={`operator-effective-access ${permission(selectedProfile?.permissions,'supervisor','authorize')===true?'supervisor':''}`}><div><span>ACESSO EFETIVO DO PERFIL</span><strong>{text(selectedProfile?.name)||'Nenhum perfil selecionado'}</strong></div><div>{effectiveAccess(selectedProfile).map(label=><b key={label}>{label}</b>)}</div><small>Estas são as permissões cadastradas no perfil. A aplicação efetiva no ThorPDV depende da sincronização do servidor; o nome do usuário não altera permissões.</small></div>
      <div className="operator-actions"><button className="primary" disabled={pending} onClick={save}>{pending?'Salvando...':'Salvar operador'}</button></div>{message?<div className="operator-message">{message}</div>:null}
    </FormCard>
  </div>;

  return <div className="lk">
    <Notice text={message} onClose={()=>setMessage('')}/>
    <KpiCards label="Resumo dos operadores" items={[
      {label:'Operadores',value:users.length,icon:'people',tone:'blue'},{label:'Ativos',value:activeCount,icon:'check',tone:'green'},
      {label:'Inativos',value:users.length-activeCount,icon:'stop',tone:'orange'},{label:'Supervisores',value:supervisors,hint:'autorizam outros operadores',icon:'people',tone:'purple'},
    ]}/>
    <DataList label="operadores" noun="operadores" rows={users} busy={pending} rowKey={u=>text(u.id)} empty="Nenhum operador encontrado" hint="Pesquisar por nome, e-mail ou perfil..." find={u=>`${text(u.name)} ${text(u.email)} ${text(profileMap.get(text(u.profile_id))?.name)} ${text(u.branch)}`}
      buttons={<button type="button" className="lk-main" onClick={()=>{reset();setMessage('');setFormOpen(true);}}><KitIcon name="plus"/>Novo Operador</button>}
      columns={[
        {header:'Situação',cell:u=><StatePill tone={u.active===false?'off':'ok'}>{u.active===false?'Inativo':'Ativo'}</StatePill>},
        {header:'Nome',cell:u=><><b>{text(u.name)}</b><small>{text(u.email)||'—'}</small></>},
        {header:'Perfil',cell:u=>{const p=profileMap.get(text(u.profile_id));return <><b>{text(p?.name)||'Perfil não encontrado'}</b>{!p?<small>Confira o perfil cadastrado</small>:p.active===false?<small>Perfil inativo</small>:null}</>;}},
        {header:'Acesso efetivo',cell:u=>effectiveAccess(profileMap.get(text(u.profile_id))).join(' · ')},
        {header:'Filial',cell:u=>text(u.branch)||'Todas'},
        {header:'Comissão',align:'right',cell:u=>`${Number(u.commission_percent||0).toLocaleString('pt-BR',{maximumFractionDigits:2})}%`},
      ]}
      acts={u=><><ActButton icon="pencil" label={`Editar ${text(u.name)}`} onClick={()=>edit(u)}/><RowMenu label={`Mais ações de ${text(u.name)}`} items={[{label:'Definir PIN',onSelect:()=>quickPin(u)}]}/></>}
    />
    <section className="operator-admin-card operator-permissions-card"><h3>Alçadas dos perfis</h3><div className="permission-cards">{profiles.map(p=>{const perms=p.permissions;return <article key={text(p.id)}><strong>{text(p.name)}</strong><span>Desconto até {Number(permission(perms,'discount','max_percent')??0)}%</span><span>Acréscimo até {Number(permission(perms,'surcharge','max_percent')??0)}%</span><span>Cancelar venda: {permission(perms,'sale','cancel')===true?'Sim':'Não'}</span><span>Devolver: {permission(perms,'sale','return')===true?'Sim':'Não'}</span><span>Configurar PDV: {permission(perms,'settings','edit')===true?'Sim':'Não'}</span><span>Supervisor: {permission(perms,'supervisor','authorize')===true?'Sim':'Não'}</span></article>})}</div></section>
  </div>;
}
