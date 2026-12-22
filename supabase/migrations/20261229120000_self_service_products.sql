-- Produtos do autoatendimento: lista para escolher no próprio módulo e liberação em lote.
-- Usa a mesma marcação do cadastro (products.self_service).

-- Por que um produto marcado não aparece no totem; nulo quando pode aparecer. Mesmas regras de private.self_service_product_ok.
create or replace function private.self_service_block_reason(p public.products)
returns text language sql immutable as $$
  select case when p.age_restricted then 'age' when p.is_weighable then 'weighable' when p.fractioned then 'fractioned' end
$$;

-- p_show: all | on | off | blocked. p_ids_only devolve só os códigos do filtro inteiro, para liberar todos de uma vez.
create or replace function public.erp_self_service_products(p_token text,p_search text default null,p_show text default 'all',p_group uuid default null,
  p_limit integer default 20,p_offset integer default 0,p_ids_only boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public, private, extensions as $$
declare
  v record; v_table uuid; v_ids uuid[]; v_total integer; v_term text:=trim(coalesce(p_search,'')); v_like text;
  v_size integer:=least(greatest(coalesce(p_limit,20),1),100); v_skip integer:=greatest(coalesce(p_offset,0),0);
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  -- % e _ digitados valem como texto.
  v_like:='%'||replace(replace(replace(v_term,'\','\\'),'%','\%'),'_','\_')||'%';
  select coalesce(array_agg(p.id order by p.name,p.id),'{}') into v_ids
    from public.products p
   where p.tenant_id=v.tenant_id and p.active and coalesce(p.product_structure,'simple')<>'grade'
     and (p_group is null or p.group_id=p_group)
     and (v_term='' or p.name ilike v_like or coalesce(p.sku,'') ilike v_like or p.product_code::text=v_term
          or exists(select 1 from public.product_barcodes b where b.product_id=p.id and b.barcode=v_term))
     and case coalesce(p_show,'all')
           when 'on' then p.self_service and private.self_service_block_reason(p) is null
           when 'off' then not p.self_service
           when 'blocked' then p.self_service and private.self_service_block_reason(p) is not null
           else true end;
  v_total:=cardinality(v_ids);
  if p_ids_only then return jsonb_build_object('ok',true,'total',v_total,'ids',to_jsonb(v_ids)); end if;
  v_table:=private.totem_default_table(v.tenant_id,v.company_id);
  return jsonb_build_object('ok',true,'total',v_total,
    'data',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'code',p.product_code,'sku',p.sku,'name',p.name,'group',g.name,
        'price',private.resolve_effective_price(v.tenant_id,v.company_id,p.id,v_table,1),
        'allowed',p.self_service,'blocked',private.self_service_block_reason(p)) order by x.n)
      from unnest(v_ids[v_skip+1:v_skip+v_size]) with ordinality x(id,n)
      join public.products p on p.id=x.id
      left join public.product_groups g on g.id=p.group_id and g.tenant_id=p.tenant_id),'[]'::jsonb),
    'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name) order by g.name)
      from public.product_groups g where g.tenant_id=v.tenant_id),'[]'::jsonb));
end $$;

-- Libera ou retira produtos do totem. Usada pelo Autoatendimento e pela alteração em massa de Produtos.
-- Produto com grade leva junto as variações, que são o que aparece no totem.
create or replace function public.erp_product_self_service_set(p_token text,p_product_ids uuid[],p_allow boolean)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare v record; v_changed uuid[]; v_selected integer; v_blocked integer;
begin
  select * into v from private.resolve_temp_context(p_token);
  if v.user_id is null then return jsonb_build_object('ok',false,'error','invalid_session'); end if;
  if p_allow is null then return jsonb_build_object('ok',false,'error','no_changes'); end if;
  select count(*) into v_selected from public.products where tenant_id=v.tenant_id and id=any(p_product_ids);
  if v_selected=0 then return jsonb_build_object('ok',false,'error','no_products_selected'); end if;
  with changed as (
    update public.products p set self_service=p_allow,updated_at=now()
     where p.tenant_id=v.tenant_id and (p.id=any(p_product_ids) or p.parent_product_id=any(p_product_ids))
       and p.self_service is distinct from p_allow
    returning p.id)
  select coalesce(array_agg(id),'{}') into v_changed from changed;
  insert into public.product_history(tenant_id,product_id,event_type,description,created_by,after_data)
  select v.tenant_id,x,'bulk_update',case when p_allow then 'Liberado no autoatendimento' else 'Retirado do autoatendimento' end,
         v.user_id,jsonb_build_object('self_service',p_allow)
    from unnest(v_changed) x;
  select count(*) into v_blocked from public.products p
   where p_allow and p.tenant_id=v.tenant_id and (p.id=any(p_product_ids) or p.parent_product_id=any(p_product_ids))
     and private.self_service_block_reason(p) is not null;
  return jsonb_build_object('ok',true,'selected',v_selected,'changed',cardinality(v_changed),'blocked',v_blocked);
end $$;

revoke all on function private.self_service_block_reason(public.products) from public;
revoke all on function public.erp_self_service_products(text,text,text,uuid,integer,integer,boolean) from public;
revoke all on function public.erp_product_self_service_set(text,uuid[],boolean) from public;
grant execute on function public.erp_self_service_products(text,text,text,uuid,integer,integer,boolean) to anon,authenticated,service_role;
grant execute on function public.erp_product_self_service_set(text,uuid[],boolean) to anon,authenticated,service_role;

notify pgrst, 'reload schema';
