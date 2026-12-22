-- Nova Venda > Ver todos: catálogo paginado, com filtro por nome ou por código.
-- Traz também produtos sem estoque (a tela mostra, mas não deixa vender).
create or replace function public.erp_sale_catalog_page_v1(
  p_token text,
  p_price_table_id uuid default null,
  p_search text default null,
  p_field text default 'all',
  p_page integer default 1,
  p_size integer default 10
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions
as $$
declare
  v record;
  v_table uuid;
  v_data jsonb;
  v_total bigint;
  v_size integer := least(greatest(coalesce(p_size,10),1),50);
  v_page integer := greatest(coalesce(p_page,1),1);
  v_field text := case when p_field in ('name','code') then p_field else 'all' end;
  v_search text := trim(coalesce(p_search,''));
  -- %, _ e \ digitados valem como texto comum.
  q text := '%' || replace(replace(replace(trim(coalesce(p_search,'')),'\','\\'),'%','\%'),'_','\_') || '%';
begin
  select * into v from private.resolve_temp_context(p_token);
  if v.user_id is null then
    return jsonb_build_object('ok',false,'error','invalid_session');
  end if;

  perform private.apply_due_price_adjustments(v.tenant_id);

  if p_price_table_id is not null then
    select id into v_table from public.price_tables
     where id=p_price_table_id and tenant_id=v.tenant_id and active=true
       and (valid_from is null or valid_from<=current_date)
       and (valid_to is null or valid_to>=current_date);
    if v_table is null then
      return jsonb_build_object('ok',false,'error','invalid_price_table');
    end if;
  else
    select id into v_table from public.price_tables
     where tenant_id=v.tenant_id and company_id=v.company_id and is_default=true and active=true
       and (valid_from is null or valid_from<=current_date)
       and (valid_to is null or valid_to>=current_date)
     limit 1;
  end if;

  with matches as materialized (
    select p.id,p.name
      from public.products p
     where p.tenant_id=v.tenant_id
       and p.active=true
       and coalesce(p.product_structure,'simple')<>'grade'
       and (
         v_search=''
         or (v_field in ('all','name') and p.name ilike q)
         or (v_field in ('all','code') and (
              p.product_code::text ilike q
              or coalesce(p.sku,'') ilike q
              or exists(select 1 from public.product_barcodes b where b.product_id=p.id and b.barcode ilike q)
            ))
       )
  ), page as (
    select id from matches order by name,id
    limit v_size offset (v_page-1)::bigint*v_size
  )
  select (select count(*) from matches),
         coalesce((select jsonb_agg(to_jsonb(x) order by x.name,x.id) from (
           select p.id,p.product_code,p.sku,p.name,p.unit,
             p.image_url,p.menu_image_url,p.self_service_image_url,
             (select b.barcode from public.product_barcodes b where b.product_id=p.id order by b.is_primary desc,b.created_at limit 1) barcode,
             private.resolve_effective_price(v.tenant_id,v.company_id,p.id,v_table,1) effective_price,
             coalesce((select sum(i.quantity-i.reserved_quantity) from public.inventory_balances i where i.tenant_id=v.tenant_id and i.branch_id=v.branch_id and i.product_id=p.id),0) stock
           from page join public.products p on p.id=page.id
         ) x),'[]'::jsonb)
    into v_total,v_data;

  return jsonb_build_object('ok',true,'price_table_id',v_table,'total',v_total,'page',v_page,'size',v_size,'data',v_data);
end;
$$;

revoke all on function public.erp_sale_catalog_page_v1(text,uuid,text,text,integer,integer) from public;
grant execute on function public.erp_sale_catalog_page_v1(text,uuid,text,text,integer,integer) to anon, authenticated, service_role;
