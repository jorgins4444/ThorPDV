-- Autoatendimento: o totem tem o próprio caixa e finaliza a venda na hora, sem passar por pedidos.
-- Depende de 20261227100000_cash_payment_conference.sql e 20261231110000_self_service_split_three.sql. Pode ser aplicada mais de uma vez.
-- Depois de aplicar, o totem só vende com o caixa aberto em Autoatendimento > Caixa.

alter table private.self_service_kiosks add column if not exists pos_register_id uuid references public.pos_registers(id) on delete set null;
alter table private.self_service_kiosks add column if not exists cash_user_id uuid;

update private.self_service_settings set finish_message='Obrigado pela compra!' where finish_message='Leve este número ao caixa para pagar e retirar.';

-- 1) Caixa do totem --------------------------------------------------------------------

-- Último caixa do totem. Sem operador: um caixa aberto por uma pessoa neste terminal não vale para o totem.
create or replace function private.kiosk_cash_last(k private.self_service_kiosks)
returns public.cash_sessions language sql stable security definer set search_path = public, private as $$
  select cs.* from public.cash_sessions cs
   where cs.tenant_id=k.tenant_id and cs.pos_register_id=k.pos_register_id and cs.staff_user_id is null
   order by cs.business_date desc,cs.opened_at desc limit 1
$$;

create or replace function private.kiosk_cash_ready(k private.self_service_kiosks)
returns boolean language sql stable security definer set search_path = public, private as $$
  select coalesce((private.kiosk_cash_last(k)).status='open',false) and exists(select 1 from private.temp_users u where u.id=k.cash_user_id and u.active)
$$;

-- Virou o dia com o caixa aberto: abre o de hoje sozinho. O de ontem continua aberto, esperando a conferência.
-- Quem chama segura a trava da filial. Devolve nulo com o caixa fechado.
create or replace function private.kiosk_cash_today(k private.self_service_kiosks)
returns uuid language plpgsql security definer set search_path = public, private as $$
declare c public.cash_sessions; v_id uuid;
begin
  c:=private.kiosk_cash_last(k);
  if c.id is null then return null; end if;
  -- Quem está fechando este caixa termina primeiro.
  perform 1 from public.cash_sessions x where x.id=c.id and x.status='open' for share;
  if not found then return null; end if;
  if c.business_date>=private.pdv_business_date(now()) then return c.id; end if;
  insert into public.cash_sessions(tenant_id,pos_register_id,status,opening_amount,notes)
  values(k.tenant_id,k.pos_register_id,'open',0,'Aberto sozinho na virada do dia') returning id into v_id;
  return v_id;
end $$;

create or replace function public.erp_self_service_cash(p_token text)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record; k private.self_service_kiosks; v_rows jsonb:='[]'::jsonb; v_open jsonb; v_closed jsonb; v_today date:=private.pdv_business_date(now());
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  for k in select x.* from private.self_service_kiosks x where x.tenant_id=v.tenant_id order by x.created_at loop
    if (private.kiosk_cash_last(k)).business_date<v_today and private.kiosk_cash_ready(k) then
      perform pg_advisory_xact_lock(hashtextextended(k.branch_id::text||':self_service',0));
      perform private.kiosk_cash_today(k);
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'business_date',c.business_date,'today',c.business_date>=v_today,'opened_at',c.opened_at,'opening',c.opening_amount,
        'sales_count',c.snap->'sales_count','sales_total',c.snap->'sales_total','expected_cash',c.snap->'expected_cash','payments',c.snap->'payments') order by c.business_date desc,c.opened_at desc),'[]'::jsonb)
      into v_open from (select cs.*,private.cash_closure_snapshot(cs.id,now()) snap from public.cash_sessions cs
        where cs.tenant_id=k.tenant_id and cs.pos_register_id=k.pos_register_id and cs.staff_user_id is null and cs.status='open') c;
    select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'business_date',c.business_date,'opened_at',c.opened_at,'closed_at',c.closed_at,
        'sales_count',c.snap->'sales_count','sales_total',c.snap->'sales_total') order by c.closed_at desc),'[]'::jsonb)
      into v_closed from (select cs.*,private.cash_closure_snapshot(cs.id,cs.closed_at) snap from public.cash_sessions cs
        where cs.tenant_id=k.tenant_id and cs.pos_register_id=k.pos_register_id and cs.staff_user_id is null and cs.status='closed' order by cs.closed_at desc limit 7) c;
    continue when not k.active and v_open='[]'::jsonb;
    v_rows:=v_rows||jsonb_build_object('id',k.id,'name',k.name,'code',private.self_service_kiosk_code(k.number),'active',k.active,
      'branch',(select b.name from public.branches b where b.id=k.branch_id),'same_branch',k.branch_id=v.branch_id,
      'ready',private.kiosk_cash_ready(k),'open',v_open,'closed',v_closed);
  end loop;
  return jsonb_build_object('ok',true,'kiosks',v_rows);
end $$;

create or replace function public.erp_self_service_cash_open(p_token text,p_kiosk uuid,p_opening numeric default 0)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record; k private.self_service_kiosks; r jsonb; v_code text; v_pos uuid; v_id uuid;
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  if coalesce(p_opening,0)<0 or coalesce(p_opening,0)>999999 then return jsonb_build_object('ok',false,'error','invalid_opening_amount'); end if;
  select * into k from private.self_service_kiosks where id=p_kiosk and tenant_id=v.tenant_id and active;
  if k.id is null then return jsonb_build_object('ok',false,'error','kiosk_not_found'); end if;
  if k.branch_id is distinct from v.branch_id then return jsonb_build_object('ok',false,'error','kiosk_other_branch'); end if;
  perform pg_advisory_xact_lock(hashtextextended(k.branch_id::text||':self_service',0));

  -- O terminal do totem é criado pelo mesmo caminho do cadastro de Caixas e PDVs.
  v_code:=private.self_service_kiosk_code(k.number);
  select p.id into v_pos from public.pos_registers p where p.id=k.pos_register_id and p.tenant_id=k.tenant_id and p.active;
  if v_pos is null then
    select p.id into v_pos from public.pos_registers p where p.tenant_id=k.tenant_id and p.branch_id=k.branch_id and p.code=v_code and p.active limit 1;
  end if;
  if v_pos is null then
    r:=public.erp_save(p_token,'pos_registers',jsonb_build_object('name','Totem '||k.name,'code',v_code,'branch_id',k.branch_id,'active',true));
    if not coalesce((r->>'ok')::boolean,false) then return jsonb_build_object('ok',false,'error','kiosk_register_failed','detail',r->>'error'); end if;
    select p.id into v_pos from public.pos_registers p where p.tenant_id=k.tenant_id and p.branch_id=k.branch_id and (p.id::text=coalesce(r->>'id',r#>>'{data,id}') or p.code=v_code) limit 1;
    if v_pos is null then raise exception 'kiosk_register_failed'; end if;
  end if;
  if exists(select 1 from public.cash_sessions cs where cs.tenant_id=k.tenant_id and cs.pos_register_id=v_pos and cs.status='open'
             and (cs.staff_user_id is not null or cs.business_date>=private.pdv_business_date(now()))) then
    -- Mesmo com o caixa já aberto, quem confirma aqui passa a responder por ele.
    if not private.kiosk_cash_ready(k) and k.pos_register_id=v_pos and (private.kiosk_cash_last(k)).status='open' then
      update private.self_service_kiosks set cash_user_id=v.user_id where id=k.id;
      return jsonb_build_object('ok',true,'resumed',true);
    end if;
    return jsonb_build_object('ok',false,'error','cash_already_open');
  end if;
  update private.self_service_kiosks set pos_register_id=v_pos,cash_user_id=v.user_id where id=k.id;
  insert into public.cash_sessions(tenant_id,pos_register_id,status,opening_amount) values(k.tenant_id,v_pos,'open',round(coalesce(p_opening,0),2)) returning id into v_id;
  return jsonb_build_object('ok',true,'id',v_id);
end $$;

-- 2) Venda direta ----------------------------------------------------------------------

-- Venda cancelada em Operações do Caixa deixa de contar nos relatórios do totem.
create or replace function private.self_service_order_status(o private.self_service_orders)
returns text language sql stable security definer set search_path = public, private as $$
  select case when o.status='paid' and exists(select 1 from public.sales s where s.id=o.sale_id and s.status='cancelled') then 'cancelled' else o.status end
$$;

create or replace function private.self_service_order_json(o private.self_service_orders)
returns jsonb language sql stable security definer set search_path = public, private as $$
  select jsonb_build_object('id',o.id,'number',o.number,'status',private.self_service_order_status(o),'customer_name',o.customer_name,'consumer_document',o.consumer_document,
    'payment_method',o.payment_method,'payments',o.payments,'items',o.items,'total',o.total,'created_at',o.created_at,'closed_at',o.closed_at,
    'kiosk',(select k.name from private.self_service_kiosks k where k.id=o.kiosk_id),
    'sale_number',(select s.number from public.sales s where s.id=o.sale_id))
$$;

create or replace function public.erp_self_service_get(p_token text)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record; s private.self_service_settings;
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  insert into private.self_service_settings(tenant_id,title,welcome,finish_message)
  values(v.tenant_id,coalesce((select coalesce(nullif(trim(c.trade_name),''),c.legal_name) from public.companies c where c.id=v.company_id),''),
         'Toque para começar seu pedido','Obrigado pela compra!')
  on conflict (tenant_id) do nothing;
  insert into private.self_service_categories(tenant_id,name,icon,color,kind,sort)
  values(v.tenant_id,'Ofertas','🏷️','amber','offers',-2),(v.tenant_id,'Destaques','⭐','blue','featured',-1)
  on conflict do nothing;
  select * into s from private.self_service_settings where tenant_id=v.tenant_id;
  return jsonb_build_object('ok',true,'settings',to_jsonb(s)-'tenant_id','manager',true,'direct',true,
    'has_pin',exists(select 1 from private.self_service_pins x where x.tenant_id=v.tenant_id),
    'categories',private.self_service_categories_json(v.tenant_id,false),
    'available_methods',coalesce((select jsonb_agg(jsonb_build_object('code',m.code,'name',m.name) order by m.name) from public.sales_payment_methods m
        where m.tenant_id=v.tenant_id and m.company_id=v.company_id and m.active and m.code in ('cash','pix','debit_card','credit_card')),'[]'::jsonb),
    'product_count',(select count(*) from public.products p where p.tenant_id=v.tenant_id and private.self_service_product_ok(p)),
    'blocked_count',(select count(*) from public.products p where p.tenant_id=v.tenant_id and p.active and p.self_service and not private.self_service_product_ok(p)),
    'kiosks',coalesce((select jsonb_agg(jsonb_build_object('id',k.id,'name',k.name,'active',k.active,'activated',k.token_hash is not null,
        'activated_at',k.activated_at,'last_seen_at',k.last_seen_at,'branch',b.name,
        'code',private.self_service_kiosk_code(k.number),'blocked',k.blocked,'ip',k.ip,'screen_version',k.screen_version,
        'online',k.active and k.token_hash is not null and coalesce(k.last_seen_at>now()-interval '150 seconds',false),
        'last_sale_at',(select max(o.closed_at) from private.self_service_orders o where o.kiosk_id=k.id and o.status='paid'),
        'waiting_code',k.code_hash is not null and k.code_expires_at>now()) order by k.created_at)
        from private.self_service_kiosks k join public.branches b on b.id=k.branch_id where k.tenant_id=v.tenant_id),'[]'::jsonb),
    'orders',coalesce((select jsonb_agg(private.self_service_order_json(q) order by q.number desc) from (
        select * from private.self_service_orders o where o.tenant_id=v.tenant_id and o.branch_id=v.branch_id
          and o.business_date=private.pdv_business_date(now()) order by o.number desc limit 200) q),'[]'::jsonb));
end $$;

create or replace function public.erp_self_service_report(p_token text,p_from date,p_to date)
returns jsonb language plpgsql stable security definer set search_path = public, private, extensions as $$
declare v record;
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then return jsonb_build_object('ok',false,'error','invalid_period'); end if;
  return (with o as (select so.payments,so.payment_method,so.total,so.items,private.self_service_order_status(so) as status from private.self_service_orders so where tenant_id=v.tenant_id and branch_id=v.branch_id and business_date between p_from and p_to),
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
    r:=r||jsonb_build_object('direct',true,'cash_open',private.kiosk_cash_ready(k),'split',true,'split_max',3,'kiosk',k.name,'categories',private.self_service_categories_json(k.tenant_id,true),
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
  v_cash uuid; v_pays jsonb; v_sale uuid; v_sale_number bigint; v_token text; v_user record; r jsonb; v_code text;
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
  if found then return jsonb_build_object('ok',true,'number',o.number,'total',o.total,'items',o.items,'sale_number',(select s.number from public.sales s where s.id=o.sale_id),'idempotent',true); end if;

  if not private.kiosk_cash_ready(k) then return jsonb_build_object('ok',false,'error','kiosk_cash_closed'); end if;
  if p_payload ? 'discount' or p_payload ? 'term' then return jsonb_build_object('ok',false,'error','not_allowed_in_self_service'); end if;
  if v_split is not null then
    if jsonb_typeof(v_split)<>'array' or jsonb_array_length(v_split) not between 2 and 3
       or exists(select 1 from jsonb_array_elements(v_split) x where jsonb_typeof(x)<>'object' or coalesce(x->>'method','')='' or coalesce(x->>'amount','')!~'^[0-9]{1,9}([.][0-9]{1,2})?$')
       or (select count(distinct x->>'method') from jsonb_array_elements(v_split) x)<>jsonb_array_length(v_split) then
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

  v_pays:=coalesce(v_split,jsonb_build_array(jsonb_build_object('method',v_method,'amount',v_total)));

  -- Venda e registro do totem são gravados juntos: qualquer erro daqui para baixo desfaz tudo.
  begin
    v_cash:=private.kiosk_cash_today(k);
    if v_cash is null then raise exception 'kiosk_cash_closed'; end if;
    -- A venda sai em nome de quem abriu o caixa do totem. A chave só existe dentro desta transação.
    v_token:=encode(extensions.gen_random_bytes(32),'hex');
    insert into private.temp_sessions(token_hash,user_id,expires_at)
    values(encode(extensions.digest(v_token,'sha256'),'hex'),k.cash_user_id,now()+interval '1 minute');
    select * into v_user from private.resolve_temp_context(v_token);
    if v_user.user_id is null or v_user.tenant_id<>k.tenant_id or v_user.branch_id is distinct from k.branch_id then raise exception 'kiosk_cash_closed'; end if;
    -- Direto na função de base: a camada de cima exige bandeira e credenciadora, que o cliente não informa.
    r:=public.erp_create_sale_legacy_v070(v_token,jsonb_build_object('customer_id',null,'consumer_document',v_doc,'document_model','pre_sale','price_table_id',v_table,
      'channel','pdv','discount',0,'term',null,'payments',v_pays,
      'items',(select jsonb_agg(jsonb_build_object('product_id',l->>'product_id','quantity',(l->>'quantity')::numeric,'discount',0) order by i) from jsonb_array_elements(v_lines) with ordinality t(l,i))));
    if not coalesce((r->>'ok')::boolean,false) then raise exception '%',coalesce(r->>'error','sale_failed'); end if;
    v_sale:=(r->>'sale_id')::uuid;
    if v_sale is null or round(coalesce(nullif(r->>'total','')::numeric,-1),2)<>v_total or round(coalesce(nullif(r->>'paid','')::numeric,v_total),2)<>v_total then
      raise exception 'kiosk_total_changed:server=%,kiosk=%',r->>'total',v_total;
    end if;
    delete from public.financial_entries where sale_id=v_sale and entry_type='receivable';
    update public.sales set payment_condition='immediate',consumer_document=coalesce(v_doc,consumer_document),cash_session_id=v_cash,staff_user_id=null,
           notes=coalesce(nullif(notes,''),'Autoatendimento: '||k.name) where id=v_sale and tenant_id=k.tenant_id returning number into v_sale_number;
    update public.payments set metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('origin','self_service','kiosk_id',k.id) where sale_id=v_sale;
    update public.bank_transactions bt set cash_session_id=v_cash where bt.tenant_id=k.tenant_id and bt.origin_type='sale_payment'
       and bt.origin_id in (select x.id from public.payments x where x.sale_id=v_sale);
    delete from private.temp_sessions where token_hash=encode(extensions.digest(v_token,'sha256'),'hex');

    select coalesce(max(number),0)+1 into v_number from private.self_service_orders where branch_id=k.branch_id and business_date=v_day;
    insert into private.self_service_orders(tenant_id,branch_id,kiosk_id,request_id,business_date,number,customer_name,consumer_document,payment_method,payments,items,total,status,sale_id,closed_at)
    values(k.tenant_id,k.branch_id,k.id,p_request_id,v_day,v_number,v_name,v_doc,v_method,v_split,v_lines,v_total,'paid',v_sale,now());
  exception when others then
    v_code:=sqlerrm;
    if v_code='kiosk_cash_closed' then return jsonb_build_object('ok',false,'error',v_code); end if;
    raise warning '[autoatendimento] venda recusada no totem %: % (%)',k.id,v_code,sqlstate;
    return jsonb_build_object('ok',false,'error','kiosk_sale_failed','detail',left(v_code,200));
  end;
  update private.self_service_kiosks set last_seen_at=now() where id=k.id;
  return jsonb_build_object('ok',true,'number',v_number,'sale_number',v_sale_number,'total',v_total,'items',v_lines);
end $$;

revoke all on function private.kiosk_cash_last(private.self_service_kiosks) from public;
revoke all on function private.kiosk_cash_ready(private.self_service_kiosks) from public;
revoke all on function private.kiosk_cash_today(private.self_service_kiosks) from public;
revoke all on function private.self_service_order_status(private.self_service_orders) from public;
revoke all on function public.erp_self_service_cash(text) from public;
revoke all on function public.erp_self_service_cash_open(text,uuid,numeric) from public;
grant execute on function public.erp_self_service_cash(text) to anon,authenticated,service_role;
grant execute on function public.erp_self_service_cash_open(text,uuid,numeric) to anon,authenticated,service_role;

notify pgrst, 'reload schema';
