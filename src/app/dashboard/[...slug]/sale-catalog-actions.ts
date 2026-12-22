'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

const SESSION_COOKIE='thorpdv_test_session';
type Row=Record<string,unknown>;
type RpcResult={ok?:boolean;error?:string;data?:Row[];price_table_id?:unknown;[key:string]:unknown};
type CatalogResult={ok:boolean;error?:string;data:Row[];price_table_id?:unknown};

async function token(){
  const store=await cookies();
  const value=store.get(SESSION_COOKIE)?.value;
  if(!value)redirect('/login');
  return value;
}

export async function erpSaleCatalogSearch(priceTableId?:string,search?:string,limit=40):Promise<CatalogResult>{
  const pToken=await token();
  const supabase=await createClient();
  const {data,error}=await supabase.rpc('erp_sale_catalog_v2',{
    p_token:pToken,
    p_price_table_id:priceTableId||null,
    p_search:search?.trim()||null,
    p_limit:Math.min(Math.max(limit,1),80),
  });
  if(error)return {ok:false,error:error.message,data:[]};
  const result=(data??{ok:false,data:[]}) as RpcResult;
  return {
    ok:Boolean(result.ok),
    error:result.error,
    price_table_id:result.price_table_id,
    data:Array.isArray(result.data)?result.data:[],
  };
}

export type CatalogField='all'|'name'|'code';
type CatalogPage={ok:boolean;error?:string;data:Row[];total:number;price_table_id?:unknown};
const plainText=(v:unknown)=>String(v??'').toLowerCase();

/** "Ver todos" da Nova Venda: uma página do catálogo, com filtro por nome e/ou código. */
export async function erpSaleCatalogPage(input:{priceTableId?:string;search?:string;field?:CatalogField;page?:number;size?:number}):Promise<CatalogPage>{
  const pToken=await token();
  const supabase=await createClient();
  const table=input.priceTableId||null;
  const search=String(input.search??'').trim().slice(0,120);
  const field:CatalogField=input.field==='name'||input.field==='code'?input.field:'all';
  const size=Math.min(Math.max(Math.trunc(Number(input.size)||10),1),50);
  const page=Math.max(Math.trunc(Number(input.page)||1),1);
  const paged=await supabase.rpc('erp_sale_catalog_page_v1',{p_token:pToken,p_price_table_id:table,p_search:search||null,p_field:field,p_page:page,p_size:size});
  if(!paged.error){
    const r=(paged.data??{}) as RpcResult;
    return {ok:Boolean(r.ok),error:r.error,data:Array.isArray(r.data)?r.data:[],total:Number(r.total??0),price_table_id:r.price_table_id};
  }
  // Sem a migração 20261225100000: lê o catálogo completo e pagina aqui no servidor.
  if(paged.error.code!=='PGRST202'&&paged.error.code!=='42883')return {ok:false,error:paged.error.message,data:[],total:0};
  const full=await supabase.rpc('erp_sale_catalog',{p_token:pToken,p_price_table_id:table});
  if(full.error)return {ok:false,error:full.error.message,data:[],total:0};
  const r=(full.data??{}) as RpcResult;
  const q=plainText(search);
  const has=(v:unknown)=>plainText(v).includes(q);
  const rows=(Array.isArray(r.data)?r.data:[]).filter(p=>!q||(field!=='code'&&has(p.name))||(field!=='name'&&(has(p.product_code)||has(p.sku)||has(p.barcode))));
  return {ok:Boolean(r.ok),error:r.error,data:rows.slice((page-1)*size,page*size),total:rows.length,price_table_id:r.price_table_id};
}
