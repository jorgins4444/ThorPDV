-- Totem em PWA.
--
-- 1) Totem do operador (/totem): usa a sessão do Thor Gestão. A venda feita sem internet fica
--    guardada no aparelho e entra aqui depois, uma única vez (p_request_id).
-- 2) Autoatendimento (/autoatendimento): o cliente usa o totem sozinho. Módulo de licença
--    'self_service', DESLIGADO por padrão: só funciona quando o ThorControl liga para a base.
--    O cliente monta o pedido e recebe um número; o pagamento é confirmado no caixa. Sem desconto,
--    sem venda a prazo e sem crédito da loja, no pedido e no recebimento.
--
-- Depende de 20261224100000_sale_consumer_document_and_cash_movement.sql.

-- 1) Tabelas ---------------------------------------------------------------------------

create table if not exists private.totem_sales (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  request_id uuid not null,
  staff_user_id uuid not null,
  sale_id uuid not null,
  offline boolean not null default false,
  occurred_at timestamptz,
  synced_at timestamptz not null default now(),
  result jsonb not null default '{}'::jsonb,
  primary key (tenant_id, request_id)
);

create table if not exists private.self_service_settings (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  title text not null default '',
  welcome text not null default '',
  finish_message text not null default '',
  ask_name boolean not null default true,
  ask_document boolean not null default true,
  methods jsonb not null default '["cash","pix","debit_card","credit_card"]'::jsonb,
  idle_seconds integer not null default 90 check (idle_seconds between 30 and 600),
  updated_at timestamptz not null default now()
);

create table if not exists private.self_service_kiosks (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  active boolean not null default true,
  code_hash text,
  code_expires_at timestamptz,
  token_hash text,
  activated_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists self_service_kiosks_token on private.self_service_kiosks (token_hash) where token_hash is not null;
create unique index if not exists self_service_kiosks_code on private.self_service_kiosks (code_hash) where code_hash is not null;
create index if not exists self_service_kiosks_tenant on private.self_service_kiosks (tenant_id);

create table if not exists private.self_service_orders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  kiosk_id uuid references private.self_service_kiosks(id) on delete set null,
  request_id uuid not null,
  business_date date not null,
  number integer not null,
  status text not null default 'open' check (status in ('open','paid','cancelled')),
  customer_name text,
  consumer_document text,
  payment_method text not null check (payment_method in ('cash','pix','debit_card','credit_card')),
  items jsonb not null,
  total numeric(15,2) not null,
  sale_id uuid,
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  unique (tenant_id, request_id),
  unique (branch_id, business_date, number)
);
create index if not exists self_service_orders_open on private.self_service_orders (tenant_id, branch_id, business_date, status);

alter table private.totem_sales enable row level security;
alter table private.self_service_settings enable row level security;
alter table private.self_service_kiosks enable row level security;
alter table private.self_service_orders enable row level security;
revoke all on private.totem_sales, private.self_service_settings, private.self_service_kiosks, private.self_service_orders from public;

-- 2) Funções internas ------------------------------------------------------------------

create or replace function private.totem_hash(p text)
returns text language sql immutable set search_path = public, private, extensions as $$
  select encode(extensions.digest(coalesce(p,''),'sha256'),'hex')
$$;

create or replace function private.totem_default_table(p_tenant uuid,p_company uuid)
returns uuid language sql stable security definer set search_path = public, private as $$
  select id from public.price_tables
   where tenant_id=p_tenant and company_id=p_company and is_default=true and active=true
     and (valid_from is null or valid_from<=current_date) and (valid_to is null or valid_to>=current_date)
   limit 1
$$;

-- No autoatendimento só entra produto marcado como "Autoatendimento". Ficam de fora os que
-- dependem do operador: controlados por idade, pesáveis e fracionados.
create or replace function private.self_service_product_ok(p public.products)
returns boolean language sql immutable as $$
  select p.active and coalesce(p.product_structure,'simple')<>'grade' and p.self_service
     and not p.age_restricted and not p.is_weighable and not p.fractioned
$$;

-- Foto do produto: endereço https vai direto; foto gravada no cadastro (data:) vira só um código
-- de versão, e o aparelho baixa a imagem à parte.
create or replace function private.totem_photo(p public.products,p_self boolean)
returns text language sql immutable as $$
  select case when p_self then coalesce(nullif(p.self_service_image_url,''),nullif(p.image_url,''),nullif(p.menu_image_url,''))
              else coalesce(nullif(p.image_url,''),nullif(p.menu_image_url,''),nullif(p.self_service_image_url,'')) end
$$;

create or replace function private.totem_products(p_tenant uuid,p_company uuid,p_branch uuid,p_self boolean,p_after uuid,p_size integer)
returns jsonb language plpgsql stable security definer set search_path = public, private as $$
declare v_table uuid:=private.totem_default_table(p_tenant,p_company); v_size integer:=least(greatest(coalesce(p_size,300),1),500); v_data jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]'::jsonb) into v_data from (
    select p.id,p.product_code,p.sku,p.name,p.unit,(p.is_weighable or p.fractioned) as fractional,
      g.name as category,
      case when f.photo ~* '^https://' then f.photo end as image_url,
      case when f.photo ~* '^data:image/' then left(md5(f.photo),12) end as image_version,
      coalesce((select jsonb_agg(b.barcode order by b.is_primary desc,b.created_at) from public.product_barcodes b where b.product_id=p.id),'[]'::jsonb) as barcodes,
      private.resolve_effective_price(p_tenant,p_company,p.id,v_table,1) as price,
      coalesce((select sum(i.quantity-i.reserved_quantity) from public.inventory_balances i where i.tenant_id=p_tenant and i.branch_id=p_branch and i.product_id=p.id),0) as stock
    from public.products p
    left join public.product_groups g on g.id=p.group_id and g.tenant_id=p.tenant_id
    cross join lateral (select private.totem_photo(p,p_self) as photo) f
    where p.tenant_id=p_tenant and p.active and coalesce(p.product_structure,'simple')<>'grade'
      and (not p_self or private.self_service_product_ok(p))
      and (p_after is null or p.id>p_after)
    order by p.id limit v_size
  ) x;
  return jsonb_build_object('ok',true,'price_table_id',v_table,'data',v_data,
    'next',case when jsonb_array_length(v_data)=v_size then v_data->(v_size-1)->>'id' end);
end $$;

create or replace function private.kiosk_from_token(p_token text)
returns private.self_service_kiosks language sql stable security definer set search_path = public, private as $$
  select k.* from private.self_service_kiosks k
   where length(coalesce(p_token,''))>=32 and k.token_hash=private.totem_hash(p_token) and k.active
$$;

create or replace function private.self_service_context(p_token text)
returns table (user_id uuid,tenant_id uuid,company_id uuid,branch_id uuid,error text)
language plpgsql security definer set search_path = public, private as $$
declare v record;
begin
  select * into v from private.resolve_temp_context(p_token);
  if v.user_id is null then return query select null::uuid,null::uuid,null::uuid,null::uuid,'invalid_session'::text; return; end if;
  return query select v.user_id,v.tenant_id,v.company_id,v.branch_id,
    case when private.license_module_enabled(v.tenant_id,'self_service') then null::text else 'module_disabled' end;
end $$;

-- Formas aceitas: só as quatro permitidas, ativas em Opções de Vendas e marcadas na configuração.
create or replace function private.self_service_methods(p_tenant uuid,p_company uuid)
returns jsonb language sql stable security definer set search_path = public, private as $$
  select coalesce(jsonb_agg(jsonb_build_object('code',m.code,'name',m.name) order by array_position(array['pix','debit_card','credit_card','cash'],m.code::text)),'[]'::jsonb)
    from public.sales_payment_methods m
   where m.tenant_id=p_tenant and m.company_id=p_company and m.active and m.code in ('cash','pix','debit_card','credit_card')
     and coalesce((select s.methods ? m.code::text from private.self_service_settings s where s.tenant_id=p_tenant),true)
$$;

create or replace function private.self_service_order_json(o private.self_service_orders)
returns jsonb language sql stable security definer set search_path = public, private as $$
  select jsonb_build_object('id',o.id,'number',o.number,'status',o.status,'customer_name',o.customer_name,'consumer_document',o.consumer_document,
    'payment_method',o.payment_method,'items',o.items,'total',o.total,'created_at',o.created_at,'closed_at',o.closed_at,
    'kiosk',(select k.name from private.self_service_kiosks k where k.id=o.kiosk_id),
    'sale_number',(select s.number from public.sales s where s.id=o.sale_id))
$$;

-- 3) Totem do operador -----------------------------------------------------------------

create or replace function public.erp_totem_context(p_token text)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record; v_staff uuid; v_cash record; v_self boolean;
begin
  select * into v from private.resolve_temp_context(p_token);
  if v.user_id is null then return jsonb_build_object('ok',false,'error','invalid_session'); end if;
  v_staff:=private.resolve_temp_staff_user(v.user_id,v.tenant_id,v.branch_id);
  if v_staff is null then return jsonb_build_object('ok',false,'error','pdv_operator_not_linked'); end if;
  select cs.id,cs.business_date,p.name as pos into v_cash
    from public.cash_sessions cs left join public.pos_registers p on p.id=cs.pos_register_id
   where cs.tenant_id=v.tenant_id and cs.staff_user_id=v_staff and cs.status='open' order by cs.opened_at desc limit 1;
  v_self:=private.license_module_enabled(v.tenant_id,'self_service');
  return jsonb_build_object('ok',true,'staff_id',v_staff,
    'operator',(select su.name from public.staff_users su where su.id=v_staff),
    'branch',(select b.name from public.branches b where b.id=v.branch_id),
    'business_date',private.pdv_business_date(now()),
    'cash',case when v_cash.id is null then null else jsonb_build_object('business_date',v_cash.business_date,'pos',v_cash.pos) end,
    'self_service',v_self,
    'orders',case when v_self then coalesce((select jsonb_agg(private.self_service_order_json(o) order by o.number)
        from private.self_service_orders o where o.tenant_id=v.tenant_id and o.branch_id=v.branch_id
         and o.business_date=private.pdv_business_date(now()) and o.status='open'),'[]'::jsonb) else '[]'::jsonb end);
end $$;

create or replace function public.erp_totem_catalog(p_token text,p_after uuid default null,p_size integer default 300)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record;
begin
  select * into v from private.resolve_temp_context(p_token);
  if v.user_id is null then return jsonb_build_object('ok',false,'error','invalid_session'); end if;
  if p_after is null then perform private.apply_due_price_adjustments(v.tenant_id); end if;
  return private.totem_products(v.tenant_id,v.company_id,v.branch_id,false,p_after,p_size);
end $$;

-- Grava a venda do totem uma única vez. Se algo mudou enquanto o totem estava sem internet (preço,
-- estoque, caixa), nada é gravado e o erro volta para o operador resolver.
create or replace function public.erp_totem_sale_push(p_token text,p_request_id uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare
  v record; r jsonb; v_staff uuid; v_sale jsonb:=coalesce(p_payload->'sale','{}'::jsonb); v_old private.totem_sales;
  v_expected numeric:=nullif(p_payload->>'expected_total','')::numeric; v_total numeric;
  v_order_id uuid:=nullif(p_payload->>'self_service_order_id','')::uuid; o private.self_service_orders;
begin
  select * into v from private.resolve_temp_context(p_token);
  if v.user_id is null then return jsonb_build_object('ok',false,'error','invalid_session'); end if;
  if p_request_id is null then return jsonb_build_object('ok',false,'error','request_id_required'); end if;
  if v_expected is null then return jsonb_build_object('ok',false,'error','expected_total_required'); end if;

  -- Dois envios ao mesmo tempo da mesma venda: o segundo espera e recebe o resultado do primeiro.
  perform pg_advisory_xact_lock(hashtextextended(v.tenant_id::text||':'||p_request_id::text,0));
  select * into v_old from private.totem_sales where tenant_id=v.tenant_id and request_id=p_request_id;
  if found then return v_old.result||jsonb_build_object('idempotent',true); end if;

  v_staff:=private.resolve_temp_staff_user(v.user_id,v.tenant_id,v.branch_id);
  if v_staff is null then return jsonb_build_object('ok',false,'error','pdv_operator_not_linked'); end if;
  if v_staff::text is distinct from p_payload->>'staff_id' then return jsonb_build_object('ok',false,'error','totem_other_operator'); end if;

  if v_order_id is not null then
    if not private.license_module_enabled(v.tenant_id,'self_service') then return jsonb_build_object('ok',false,'error','module_disabled'); end if;
    select * into o from private.self_service_orders where id=v_order_id and tenant_id=v.tenant_id and branch_id=v.branch_id for update;
    if o.id is null or o.status<>'open' then return jsonb_build_object('ok',false,'error','self_service_order_not_open'); end if;
    if coalesce(nullif(v_sale->>'discount','')::numeric,0)<>0
       or exists(select 1 from jsonb_array_elements(coalesce(v_sale->'items','[]'::jsonb)) i where coalesce(nullif(i->>'discount','')::numeric,0)<>0)
       or coalesce(v_sale->'term','null'::jsonb) not in ('null'::jsonb,'{}'::jsonb)
       or exists(select 1 from jsonb_array_elements(coalesce(v_sale->'payments','[]'::jsonb)) p
                  where coalesce(p->>'method','') not in ('cash','pix','debit_card','credit_card')) then
      return jsonb_build_object('ok',false,'error','self_service_payment_not_allowed');
    end if;
  end if;

  r:=public.erp_create_sale_v2(p_token,v_sale);
  if not coalesce((r->>'ok')::boolean,false) then return r; end if;
  v_total:=coalesce(nullif(r->>'total','')::numeric,0);
  -- Tolera só o arredondamento de centavo por item (produtos pesados).
  if abs(v_total-v_expected)>0.009+0.01*(select count(*) from jsonb_array_elements(coalesce(v_sale->'items','[]'::jsonb)) i where nullif(i->>'quantity','')::numeric%1<>0) then
    raise exception 'totem_total_changed:server=%,totem=%',v_total,v_expected;
  end if;

  if v_order_id is not null then
    update private.self_service_orders set status='paid',sale_id=(r->>'sale_id')::uuid,closed_at=now() where id=v_order_id;
  end if;
  insert into private.totem_sales(tenant_id,request_id,staff_user_id,sale_id,offline,occurred_at,result)
  values(v.tenant_id,p_request_id,v_staff,(r->>'sale_id')::uuid,coalesce((p_payload->>'offline')::boolean,false),
         nullif(p_payload->>'occurred_at','')::timestamptz,r);
  return r;
end $$;

-- 4) Autoatendimento: gestão (usuário do Thor Gestão, módulo ligado) ---------------------

create or replace function public.erp_self_service_get(p_token text)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record; s private.self_service_settings;
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  insert into private.self_service_settings(tenant_id,title,welcome,finish_message)
  values(v.tenant_id,coalesce((select coalesce(nullif(trim(c.trade_name),''),c.legal_name) from public.companies c where c.id=v.company_id),''),
         'Toque para começar seu pedido','Leve este número ao caixa para pagar e retirar.')
  on conflict (tenant_id) do nothing;
  select * into s from private.self_service_settings where tenant_id=v.tenant_id;
  return jsonb_build_object('ok',true,'settings',to_jsonb(s)-'tenant_id',
    'available_methods',coalesce((select jsonb_agg(jsonb_build_object('code',m.code,'name',m.name) order by m.name) from public.sales_payment_methods m
        where m.tenant_id=v.tenant_id and m.company_id=v.company_id and m.active and m.code in ('cash','pix','debit_card','credit_card')),'[]'::jsonb),
    'product_count',(select count(*) from public.products p where p.tenant_id=v.tenant_id and private.self_service_product_ok(p)),
    'blocked_count',(select count(*) from public.products p where p.tenant_id=v.tenant_id and p.active and p.self_service and not private.self_service_product_ok(p)),
    'kiosks',coalesce((select jsonb_agg(jsonb_build_object('id',k.id,'name',k.name,'active',k.active,'activated',k.token_hash is not null,
        'activated_at',k.activated_at,'last_seen_at',k.last_seen_at,'branch',b.name,
        'waiting_code',k.code_hash is not null and k.code_expires_at>now()) order by k.created_at)
        from private.self_service_kiosks k join public.branches b on b.id=k.branch_id where k.tenant_id=v.tenant_id),'[]'::jsonb),
    'orders',coalesce((select jsonb_agg(private.self_service_order_json(q) order by q.number desc) from (
        select * from private.self_service_orders o where o.tenant_id=v.tenant_id and o.branch_id=v.branch_id
          and o.business_date=private.pdv_business_date(now()) order by o.number desc limit 200) q),'[]'::jsonb));
end $$;

create or replace function public.erp_self_service_settings_save(p_token text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record; v_methods jsonb; v_idle integer:=coalesce(nullif(p_payload->>'idle_seconds','')::integer,90);
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  if v_idle not between 30 and 600 then return jsonb_build_object('ok',false,'error','invalid_idle_seconds'); end if;
  select coalesce(jsonb_agg(distinct m),'[]'::jsonb) into v_methods
    from jsonb_array_elements_text(case when jsonb_typeof(p_payload->'methods')='array' then p_payload->'methods' else '[]'::jsonb end) m
   where m in ('cash','pix','debit_card','credit_card');
  if jsonb_array_length(v_methods)=0 then return jsonb_build_object('ok',false,'error','method_required'); end if;
  insert into private.self_service_settings(tenant_id,title,welcome,finish_message,ask_name,ask_document,methods,idle_seconds)
  values(v.tenant_id,left(trim(coalesce(p_payload->>'title','')),60),left(trim(coalesce(p_payload->>'welcome','')),120),left(trim(coalesce(p_payload->>'finish_message','')),160),
         coalesce((p_payload->>'ask_name')::boolean,true),coalesce((p_payload->>'ask_document')::boolean,true),v_methods,v_idle)
  on conflict (tenant_id) do update set title=excluded.title,welcome=excluded.welcome,finish_message=excluded.finish_message,
    ask_name=excluded.ask_name,ask_document=excluded.ask_document,methods=excluded.methods,idle_seconds=excluded.idle_seconds,updated_at=now();
  return jsonb_build_object('ok',true);
end $$;

-- Cria, renomeia, desliga ou gera novo código de um totem. O código vale 30 minutos e uma vez só.
create or replace function public.erp_self_service_kiosk_save(p_token text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare
  v record; v_id uuid:=nullif(p_payload->>'id','')::uuid; v_action text:=coalesce(p_payload->>'action','create');
  v_name text:=trim(coalesce(p_payload->>'name','')); v_code text:=''; v_bytes bytea;
  c_letters constant text:='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  if v_action in ('create','rename') and length(v_name) not between 1 and 60 then return jsonb_build_object('ok',false,'error','invalid_name'); end if;

  if v_action='create' then
    insert into private.self_service_kiosks(tenant_id,company_id,branch_id,name) values(v.tenant_id,v.company_id,v.branch_id,v_name) returning id into v_id;
  elsif not exists(select 1 from private.self_service_kiosks where id=v_id and tenant_id=v.tenant_id) then
    return jsonb_build_object('ok',false,'error','kiosk_not_found');
  elsif v_action='rename' then
    update private.self_service_kiosks set name=v_name where id=v_id;
    return jsonb_build_object('ok',true,'id',v_id);
  elsif v_action='disable' then
    -- Desligar derruba o aparelho na hora; para voltar é preciso um código novo.
    update private.self_service_kiosks set active=false,token_hash=null,code_hash=null,code_expires_at=null where id=v_id;
    return jsonb_build_object('ok',true,'id',v_id);
  elsif v_action<>'code' then
    return jsonb_build_object('ok',false,'error','invalid_action');
  end if;

  v_bytes:=extensions.gen_random_bytes(8);
  for i in 0..7 loop v_code:=v_code||substr(c_letters,get_byte(v_bytes,i)%length(c_letters)+1,1); end loop;
  update private.self_service_kiosks set active=true,code_hash=private.totem_hash(v_code),code_expires_at=now()+interval '30 minutes' where id=v_id;
  return jsonb_build_object('ok',true,'id',v_id,'code',v_code);
end $$;

create or replace function public.erp_self_service_order_cancel(p_token text,p_order uuid)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record;
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  update private.self_service_orders set status='cancelled',closed_at=now() where id=p_order and tenant_id=v.tenant_id and status='open';
  if not found then return jsonb_build_object('ok',false,'error','self_service_order_not_open'); end if;
  return jsonb_build_object('ok',true);
end $$;

-- 5) Autoatendimento: aparelho (sem login, só com a chave do totem) ----------------------

create or replace function public.kiosk_activate(p_code text)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare k private.self_service_kiosks; v_token text;
begin
  select * into k from private.self_service_kiosks
   where code_hash=private.totem_hash(upper(regexp_replace(coalesce(p_code,''),'[^A-Za-z0-9]','','g'))) and code_expires_at>now() and active for update;
  if k.id is null then return jsonb_build_object('ok',false,'error','invalid_code'); end if;
  if not private.license_module_enabled(k.tenant_id,'self_service') then return jsonb_build_object('ok',false,'error','module_disabled'); end if;
  v_token:=encode(extensions.gen_random_bytes(32),'hex');
  update private.self_service_kiosks set token_hash=private.totem_hash(v_token),code_hash=null,code_expires_at=null,activated_at=now(),last_seen_at=now() where id=k.id;
  return jsonb_build_object('ok',true,'token',v_token,'name',k.name);
end $$;

create or replace function public.kiosk_catalog(p_kiosk text,p_after uuid default null)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare k private.self_service_kiosks; r jsonb;
begin
  k:=private.kiosk_from_token(p_kiosk);
  if k.id is null then return jsonb_build_object('ok',false,'error','kiosk_not_found'); end if;
  if not private.license_module_enabled(k.tenant_id,'self_service') then return jsonb_build_object('ok',false,'error','module_disabled'); end if;
  r:=private.totem_products(k.tenant_id,k.company_id,k.branch_id,true,p_after,300);
  if p_after is null then
    update private.self_service_kiosks set last_seen_at=now() where id=k.id;
    r:=r||jsonb_build_object('kiosk',k.name,'methods',private.self_service_methods(k.tenant_id,k.company_id),
      'settings',(select to_jsonb(s)-'tenant_id'-'methods'-'updated_at' from private.self_service_settings s where s.tenant_id=k.tenant_id));
  end if;
  return r-'price_table_id';
end $$;

-- Pedido do cliente. Preço e estoque são calculados aqui; nenhum valor do aparelho é aceito.
create or replace function public.kiosk_order_create(p_kiosk text,p_request_id uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare
  k private.self_service_kiosks; o private.self_service_orders; it record; p public.products; v_table uuid; v_price numeric; v_stock numeric;
  v_total numeric:=0; v_lines jsonb:='[]'::jsonb; v_day date:=private.pdv_business_date(now()); v_number integer; v_method text:=coalesce(p_payload->>'payment_method','');
  v_doc text:=nullif(private.br_digits(p_payload->>'consumer_document'),''); v_name text:=nullif(left(trim(coalesce(p_payload->>'customer_name','')),60),'');
begin
  k:=private.kiosk_from_token(p_kiosk);
  if k.id is null then return jsonb_build_object('ok',false,'error','kiosk_not_found'); end if;
  if not private.license_module_enabled(k.tenant_id,'self_service') then return jsonb_build_object('ok',false,'error','module_disabled'); end if;
  if p_request_id is null then return jsonb_build_object('ok',false,'error','request_id_required'); end if;

  -- A trava da filial numera os pedidos do dia e segura o reenvio do mesmo pedido.
  perform pg_advisory_xact_lock(hashtextextended(k.branch_id::text||':self_service',0));
  select * into o from private.self_service_orders where tenant_id=k.tenant_id and request_id=p_request_id;
  if found then return jsonb_build_object('ok',true,'number',o.number,'total',o.total,'idempotent',true); end if;

  if p_payload ? 'discount' or p_payload ? 'term' then return jsonb_build_object('ok',false,'error','not_allowed_in_self_service'); end if;
  if not exists(select 1 from jsonb_array_elements(private.self_service_methods(k.tenant_id,k.company_id)) m where m->>'code'=v_method) then
    return jsonb_build_object('ok',false,'error','payment_method_not_allowed');
  end if;
  if v_doc is not null and not ((length(v_doc)=11 and private.br_valid_cpf(v_doc)) or (length(v_doc)=14 and private.br_valid_cnpj(v_doc))) then
    return jsonb_build_object('ok',false,'error','invalid_consumer_document');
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

  select coalesce(max(number),0)+1 into v_number from private.self_service_orders where branch_id=k.branch_id and business_date=v_day;
  insert into private.self_service_orders(tenant_id,branch_id,kiosk_id,request_id,business_date,number,customer_name,consumer_document,payment_method,items,total)
  values(k.tenant_id,k.branch_id,k.id,p_request_id,v_day,v_number,v_name,v_doc,v_method,v_lines,v_total);
  update private.self_service_kiosks set last_seen_at=now() where id=k.id;
  return jsonb_build_object('ok',true,'number',v_number,'total',v_total);
end $$;

-- Foto gravada no cadastro, para o totem do operador ou para o aparelho de autoatendimento.
create or replace function public.totem_product_photo(p_token text,p_kiosk text,p_product uuid)
returns text language plpgsql security definer set search_path = public, private, extensions as $$
declare v record; k private.self_service_kiosks; p public.products; v_photo text;
begin
  if coalesce(p_kiosk,'')<>'' then
    k:=private.kiosk_from_token(p_kiosk);
    if k.id is null or not private.license_module_enabled(k.tenant_id,'self_service') then return null; end if;
    select * into p from public.products x where x.id=p_product and x.tenant_id=k.tenant_id;
    if p.id is null or not private.self_service_product_ok(p) then return null; end if;
    v_photo:=private.totem_photo(p,true);
  else
    select * into v from private.resolve_temp_context(p_token);
    if v.user_id is null then return null; end if;
    select * into p from public.products x where x.id=p_product and x.tenant_id=v.tenant_id;
    if p.id is null then return null; end if;
    v_photo:=private.totem_photo(p,false);
  end if;
  return case when v_photo ~* '^data:image/' then v_photo end;
end $$;

-- 6) Permissões ------------------------------------------------------------------------

revoke all on function private.totem_hash(text) from public;
revoke all on function private.totem_default_table(uuid,uuid) from public;
revoke all on function private.self_service_product_ok(public.products) from public;
revoke all on function private.totem_photo(public.products,boolean) from public;
revoke all on function private.totem_products(uuid,uuid,uuid,boolean,uuid,integer) from public;
revoke all on function private.kiosk_from_token(text) from public;
revoke all on function private.self_service_context(text) from public;
revoke all on function private.self_service_methods(uuid,uuid) from public;
revoke all on function private.self_service_order_json(private.self_service_orders) from public;

revoke all on function public.erp_totem_context(text) from public;
revoke all on function public.erp_totem_catalog(text,uuid,integer) from public;
revoke all on function public.erp_totem_sale_push(text,uuid,jsonb) from public;
revoke all on function public.erp_self_service_get(text) from public;
revoke all on function public.erp_self_service_settings_save(text,jsonb) from public;
revoke all on function public.erp_self_service_kiosk_save(text,jsonb) from public;
revoke all on function public.erp_self_service_order_cancel(text,uuid) from public;
revoke all on function public.kiosk_activate(text) from public;
revoke all on function public.kiosk_catalog(text,uuid) from public;
revoke all on function public.kiosk_order_create(text,uuid,jsonb) from public;
revoke all on function public.totem_product_photo(text,text,uuid) from public;

grant execute on function public.erp_totem_context(text) to anon,authenticated,service_role;
grant execute on function public.erp_totem_catalog(text,uuid,integer) to anon,authenticated,service_role;
grant execute on function public.erp_totem_sale_push(text,uuid,jsonb) to anon,authenticated,service_role;
grant execute on function public.erp_self_service_get(text) to anon,authenticated,service_role;
grant execute on function public.erp_self_service_settings_save(text,jsonb) to anon,authenticated,service_role;
grant execute on function public.erp_self_service_kiosk_save(text,jsonb) to anon,authenticated,service_role;
grant execute on function public.erp_self_service_order_cancel(text,uuid) to anon,authenticated,service_role;
grant execute on function public.kiosk_activate(text) to anon,authenticated,service_role;
grant execute on function public.kiosk_catalog(text,uuid) to anon,authenticated,service_role;
grant execute on function public.kiosk_order_create(text,uuid,jsonb) to anon,authenticated,service_role;
grant execute on function public.totem_product_photo(text,text,uuid) to anon,authenticated,service_role;

notify pgrst, 'reload schema';
