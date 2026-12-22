-- Autoatendimento: pedido pago em duas formas (ex.: parte no PIX e parte no cartão) e
-- comprovante de 44 colunas ligado por padrão.
-- Depende de 20261230100000_self_service_manager.sql. Pode ser aplicada mais de uma vez.

-- O comprovante é ligado uma vez só: quem desligar depois não é religado se isto rodar de novo.
do $$
begin
  if not exists(select 1 from information_schema.columns where table_schema='private' and table_name='self_service_orders' and column_name='payments') then
    alter table private.self_service_orders add column payments jsonb;
    update private.self_service_settings set print_ticket=true;
  end if;
end $$;
alter table private.self_service_settings alter column print_ticket set default true;

create or replace function private.self_service_order_json(o private.self_service_orders)
returns jsonb language sql stable security definer set search_path = public, private as $$
  select jsonb_build_object('id',o.id,'number',o.number,'status',o.status,'customer_name',o.customer_name,'consumer_document',o.consumer_document,
    'payment_method',o.payment_method,'payments',o.payments,'items',o.items,'total',o.total,'created_at',o.created_at,'closed_at',o.closed_at,
    'kiosk',(select k.name from private.self_service_kiosks k where k.id=o.kiosk_id),
    'sale_number',(select s.number from public.sales s where s.id=o.sale_id))
$$;

create or replace function public.erp_self_service_report(p_token text,p_from date,p_to date)
returns jsonb language plpgsql stable security definer set search_path = public, private, extensions as $$
declare v record;
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then return jsonb_build_object('ok',false,'error','invalid_period'); end if;
  return (with o as (select * from private.self_service_orders where tenant_id=v.tenant_id and branch_id=v.branch_id and business_date between p_from and p_to),
    w as (select x->>'method' as method,(x->>'amount')::numeric as amount
            from o,jsonb_array_elements(coalesce(o.payments,jsonb_build_array(jsonb_build_object('method',o.payment_method,'amount',o.total)))) x where o.status='paid')
    select jsonb_build_object('ok',true,
      'orders',(select count(*) from o),'paid',(select count(*) from o where status='paid'),'cancelled',(select count(*) from o where status='cancelled'),
      'total',(select coalesce(sum(total),0) from o where status='paid'),
      'methods',(select coalesce(jsonb_agg(jsonb_build_object('method',m.method,'count',m.n,'total',m.t) order by m.t desc),'[]'::jsonb)
        from (select method,count(*) n,sum(amount) t from w group by 1) m),
      'products',(select coalesce(jsonb_agg(jsonb_build_object('name',q.name,'quantity',q.n,'total',q.t) order by q.n desc,q.name),'[]'::jsonb)
        from (select i->>'name' as name,sum((i->>'quantity')::numeric) n,sum((i->>'total')::numeric) t from o,jsonb_array_elements(o.items) i where o.status='paid' group by 1 order by 2 desc,1 limit 10) q)));
end $$;

-- `split` avisa o aparelho de que este banco aceita duas formas.
create or replace function public.kiosk_catalog(p_kiosk text,p_after uuid default null)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare k private.self_service_kiosks; r jsonb;
begin
  k:=private.kiosk_from_token(p_kiosk);
  if k.id is null then return jsonb_build_object('ok',false,'error','kiosk_not_found'); end if;
  if not private.license_module_enabled(k.tenant_id,'self_service') then return jsonb_build_object('ok',false,'error','module_disabled'); end if;
  if k.blocked then return jsonb_build_object('ok',false,'error','kiosk_blocked'); end if;
  r:=private.totem_products(k.tenant_id,k.company_id,k.branch_id,true,p_after,300);
  if p_after is null then
    update private.self_service_kiosks set last_seen_at=now() where id=k.id;
    r:=r||jsonb_build_object('split',true,'kiosk',k.name,'categories',private.self_service_categories_json(k.tenant_id,true),
      'has_pin',exists(select 1 from private.self_service_pins x where x.tenant_id=k.tenant_id),'methods',private.self_service_methods(k.tenant_id,k.company_id),
      'settings',(select to_jsonb(s)-'tenant_id'-'methods'-'updated_at' from private.self_service_settings s where s.tenant_id=k.tenant_id));
  end if;
  return r-'price_table_id';
end $$;

create or replace function public.kiosk_order_create(p_kiosk text,p_request_id uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare
  k private.self_service_kiosks; o private.self_service_orders; it record; p public.products; v_table uuid; v_price numeric; v_stock numeric;
  v_total numeric:=0; v_lines jsonb:='[]'::jsonb; v_day date:=private.pdv_business_date(now()); v_number integer; v_method text:=coalesce(p_payload->>'payment_method','');
  v_split jsonb:=nullif(p_payload->'payments','null'::jsonb);
  v_doc text:=nullif(private.br_digits(p_payload->>'consumer_document'),''); v_name text:=nullif(left(trim(coalesce(p_payload->>'customer_name','')),60),'');
begin
  k:=private.kiosk_from_token(p_kiosk);
  if k.id is null then return jsonb_build_object('ok',false,'error','kiosk_not_found'); end if;
  if not private.license_module_enabled(k.tenant_id,'self_service') then return jsonb_build_object('ok',false,'error','module_disabled'); end if;
  if k.blocked then return jsonb_build_object('ok',false,'error','kiosk_blocked'); end if;
  if p_request_id is null then return jsonb_build_object('ok',false,'error','request_id_required'); end if;

  -- A trava da filial numera os pedidos do dia e segura o reenvio do mesmo pedido.
  perform pg_advisory_xact_lock(hashtextextended(k.branch_id::text||':self_service',0));
  select * into o from private.self_service_orders where tenant_id=k.tenant_id and request_id=p_request_id;
  if found then return jsonb_build_object('ok',true,'number',o.number,'total',o.total,'items',o.items,'idempotent',true); end if;

  if p_payload ? 'discount' or p_payload ? 'term' then return jsonb_build_object('ok',false,'error','not_allowed_in_self_service'); end if;
  if v_split is not null then
    if jsonb_typeof(v_split)<>'array' or jsonb_array_length(v_split)<>2
       or exists(select 1 from jsonb_array_elements(v_split) x where jsonb_typeof(x)<>'object' or coalesce(x->>'method','')='' or coalesce(x->>'amount','')!~'^[0-9]{1,9}([.][0-9]{1,2})?$')
       or v_split->0->>'method'=v_split->1->>'method' then
      return jsonb_build_object('ok',false,'error','invalid_payments');
    end if;
    if exists(select 1 from jsonb_array_elements(v_split) x where (x->>'amount')::numeric<=0) then return jsonb_build_object('ok',false,'error','invalid_payments'); end if;
    -- Guarda só forma e valor. A primeira também fica em payment_method.
    select jsonb_agg(jsonb_build_object('method',x->>'method','amount',(x->>'amount')::numeric) order by i) into v_split from jsonb_array_elements(v_split) with ordinality t(x,i);
    v_method:=v_split->0->>'method';
  end if;
  if exists(select 1 from (select v_method as code union all select x->>'method' from jsonb_array_elements(coalesce(v_split,'[]'::jsonb)) x) w
             where not exists(select 1 from jsonb_array_elements(private.self_service_methods(k.tenant_id,k.company_id)) m where m->>'code'=w.code)) then
    return jsonb_build_object('ok',false,'error','payment_method_not_allowed');
  end if;
  if v_doc is not null and not ((length(v_doc)=11 and private.br_valid_cpf(v_doc)) or (length(v_doc)=14 and private.br_valid_cnpj(v_doc))) then
    return jsonb_build_object('ok',false,'error','invalid_consumer_document');
  end if;
  if v_doc is null and not coalesce((select s.allow_anonymous from private.self_service_settings s where s.tenant_id=k.tenant_id),true) then
    return jsonb_build_object('ok',false,'error','consumer_document_required');
  end if;
  if jsonb_typeof(p_payload->'items') is distinct from 'array' or jsonb_array_length(p_payload->'items')=0 then return jsonb_build_object('ok',false,'error','cart_empty'); end if;
  if jsonb_array_length(p_payload->'items')>60 then return jsonb_build_object('ok',false,'error','cart_too_large'); end if;
  if (select count(*) from private.self_service_orders x where x.kiosk_id=k.id and x.created_at>now()-interval '10 minutes')>=40 then
    return jsonb_build_object('ok',false,'error','too_many_orders');
  end if;

  v_table:=private.totem_default_table(k.tenant_id,k.company_id);
  for it in select i->>'product_id' as pid,sum(coalesce(nullif(i->>'quantity','')::numeric,0)) as qty,bool_or(coalesce(nullif(i->>'quantity','')::numeric,0)<=0) as bad
              from jsonb_array_elements(p_payload->'items') i group by 1 loop
    if it.bad or it.qty<>trunc(it.qty) or it.qty>99 then return jsonb_build_object('ok',false,'error','invalid_quantity'); end if;
    select * into p from public.products x where x.id::text=it.pid and x.tenant_id=k.tenant_id;
    if p.id is null or not private.self_service_product_ok(p) then return jsonb_build_object('ok',false,'error','product_unavailable','product_id',it.pid); end if;
    v_price:=private.resolve_effective_price(k.tenant_id,k.company_id,p.id,v_table,1);
    if coalesce(v_price,0)<=0 then return jsonb_build_object('ok',false,'error','product_unavailable','product_id',p.id,'name',p.name); end if;
    select coalesce(sum(b.quantity-b.reserved_quantity),0) into v_stock from public.inventory_balances b where b.tenant_id=k.tenant_id and b.branch_id=k.branch_id and b.product_id=p.id;
    if v_stock<it.qty then return jsonb_build_object('ok',false,'error','insufficient_stock','product_id',p.id,'name',p.name,'available',greatest(v_stock,0)); end if;
    v_total:=v_total+round(it.qty*v_price,2);
    v_lines:=v_lines||jsonb_build_object('product_id',p.id,'name',p.name,'unit',p.unit,'quantity',it.qty,'price',v_price,'total',round(it.qty*v_price,2));
  end loop;

  -- O preço pode ter mudado depois da divisão: o cliente divide de novo com o total certo.
  if v_split is not null and (select sum((x->>'amount')::numeric) from jsonb_array_elements(v_split) x)<>v_total then
    return jsonb_build_object('ok',false,'error','payments_total_changed','total',v_total);
  end if;

  select coalesce(max(number),0)+1 into v_number from private.self_service_orders where branch_id=k.branch_id and business_date=v_day;
  insert into private.self_service_orders(tenant_id,branch_id,kiosk_id,request_id,business_date,number,customer_name,consumer_document,payment_method,payments,items,total)
  values(k.tenant_id,k.branch_id,k.id,p_request_id,v_day,v_number,v_name,v_doc,v_method,v_split,v_lines,v_total);
  update private.self_service_kiosks set last_seen_at=now() where id=k.id;
  return jsonb_build_object('ok',true,'number',v_number,'total',v_total,'items',v_lines);
end $$;

notify pgrst, 'reload schema';
