'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { syncDomains, vercelConfig } from '@/lib/vercel-domains';

const CONTROL_COOKIE='thor_control_session';
type RpcResult={ok?:boolean;error?:string;[key:string]:unknown};

async function token(){const c=await cookies();const t=c.get(CONTROL_COOKIE)?.value;if(!t)redirect('/control/login');return t;}
async function rpc(name:string,args:Record<string,unknown>){const supabase=await createClient();const {data,error}=await supabase.rpc(name,args);if(error)return {ok:false,error:error.message} as RpcResult;return (data??{ok:false}) as RpcResult;}

export async function controlDashboard(){const t=await token();return rpc('platform_dashboard',{p_token:t});}
export async function controlCreateCustomer(payload:Record<string,unknown>){const t=await token();const r=await rpc('platform_customer_create',{p_token:t,p_payload:payload});if(r.ok)await activateDomains(t,String(r.tenant_id??''));return r;}
export async function controlUpdateLicense(tenantId:string,payload:Record<string,unknown>){const t=await token();return rpc('platform_license_update',{p_token:t,p_tenant:tenantId,p_payload:payload});}
export async function controlSetLicenseBlocked(tenantId:string,blocked:boolean,reason=''){const t=await token();return rpc('platform_license_block',{p_token:t,p_tenant:tenantId,p_blocked:blocked,p_reason:reason});}
export async function controlSavePricing(payload:Record<string,unknown>){const t=await token();return rpc('platform_pricing_save',{p_token:t,p_payload:payload});}
export async function controlFiscalDetail(documentId:string){const t=await token();return rpc('platform_fiscal_detail',{p_token:t,p_document:documentId});}
export async function controlUpdateDashboard(){const t=await token();return rpc('platform_update_dashboard',{p_token:t});}
export async function controlReleaseSave(payload:Record<string,unknown>){const t=await token();return rpc('platform_release_save',{p_token:t,p_payload:payload});}
export async function controlUpdatePolicySet(payload:Record<string,unknown>){const t=await token();return rpc('platform_update_policy_set',{p_token:t,p_payload:payload});}
export async function controlUpdatePolicyClear(payload:Record<string,unknown>){const t=await token();return rpc('platform_update_policy_clear',{p_token:t,p_payload:payload});}
export async function controlLogout(){const c=await cookies();const t=c.get(CONTROL_COOKIE)?.value;if(t)await rpc('platform_logout',{p_token:t});c.delete(CONTROL_COOKIE);redirect('/control/login');}

export async function controlResetCustomerPassword(tenantId:string,email:string){
 const t=await token();
 if(!tenantId||!email)return {ok:false,error:'Informe empresa e e-mail.'};
 return rpc('platform_customer_password_reset',{p_token:t,p_tenant:tenantId,p_email:email.trim().toLowerCase()});
}

type DomainRow={tenant_id?:string;address?:string|null;custom_domain?:string|null};
// Os nomes vêm sempre do banco e só depois de ele aceitar a sessão do ThorControl. Falha aqui não desfaz o que foi salvo.
async function activateDomains(t:string,tenantId='',activate=true):Promise<RpcResult>{
 const config=vercelConfig();
 const r=await rpc('platform_domains_get',{p_token:t});
 if(!r.ok)return r;
 if(!config)return {ok:true,configured:false,domains:[],remaining:0};
 const rows=[...((r.tenants as DomainRow[])??[]),...((r.stores as DomainRow[])??[])].filter(x=>!tenantId||x.tenant_id===tenantId);
 const names=[tenantId?'':String(r.main_domain??''),...rows.flatMap(x=>[x.address??'',x.custom_domain??''])];
 return {ok:true,configured:true,...await syncDomains(config,names,activate)};
}

// Domínios: principal da plataforma e subdomínio de cada base.
export async function controlDomainsGet(){const t=await token();return rpc('platform_domains_get',{p_token:t});}
export async function controlMainDomainSet(domain:string){const t=await token();const r=await rpc('platform_main_domain_set',{p_token:t,p_domain:domain});if(r.ok)await activateDomains(t);return r;}
export async function controlTenantSubdomainSet(tenantId:string,subdomain:string){const t=await token();const r=await rpc('platform_tenant_subdomain_set',{p_token:t,p_tenant:tenantId,p_subdomain:subdomain});if(r.ok)await activateDomains(t,tenantId);return r;}
// Situação dos endereços na Vercel; com activate, cadastra os que faltam.
export async function controlDomainsSync(activate:boolean){const t=await token();return activateDomains(t,'',activate);}
export async function controlTenantNichesGet(){const t=await token();return rpc('platform_tenant_niches_get',{p_token:t});}
export async function controlTenantNicheSet(tenantId:string,niche:string,segment:string,storeTemplate:string|null){const t=await token();return rpc('platform_tenant_niche_set',{p_token:t,p_tenant:tenantId,p_niche:niche,p_segment:segment,p_store_template:storeTemplate});}
