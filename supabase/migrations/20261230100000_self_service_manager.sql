-- Gerenciador do totem de autoatendimento: categorias próprias com foto, tema da tela, bloqueio,
-- reinício à distância, senha do menu de serviço e relatório.
-- Depende de 20261226100000_totem_and_self_service.sql e 20261229120000_self_service_products.sql.

-- 1) Tabelas ---------------------------------------------------------------------------

alter table private.self_service_settings
  add column if not exists theme text not null default 'verde',
  add column if not exists show_logo boolean not null default true,
  add column if not exists logo_id uuid,
  add column if not exists show_categories boolean not null default true,
  add column if not exists show_promotions boolean not null default true,
  add column if not exists print_ticket boolean not null default false,
  add column if not exists allow_anonymous boolean not null default true;

alter table private.self_service_kiosks
  add column if not exists number integer,
  add column if not exists blocked boolean not null default false,
  add column if not exists ip text,
  add column if not exists screen_version text,
  add column if not exists restart_at timestamptz,
  add column if not exists refresh_at timestamptz,
  add column if not exists pin_failures integer not null default 0,
  add column if not exists pin_locked_until timestamptz;

-- Número do totem na empresa (TMT-001), na ordem em que foram criados.
do $$
declare r record;
begin
  for r in select id,tenant_id from private.self_service_kiosks where number is null order by created_at,id loop
    update private.self_service_kiosks set number=(select coalesce(max(number),0)+1 from private.self_service_kiosks where tenant_id=r.tenant_id) where id=r.id;
  end loop;
end $$;
create unique index if not exists self_service_kiosks_number on private.self_service_kiosks (tenant_id,number);

create or replace function private.self_service_kiosk_number()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if new.number is null then
    perform pg_advisory_xact_lock(hashtextextended(new.tenant_id::text||':self_service_kiosk',0));
    select coalesce(max(number),0)+1 into new.number from private.self_service_kiosks where tenant_id=new.tenant_id;
  end if;
  return new;
end $$;
drop trigger if exists self_service_kiosk_number on private.self_service_kiosks;
create trigger self_service_kiosk_number before insert on private.self_service_kiosks for each row execute function private.self_service_kiosk_number();

create table if not exists private.self_service_images (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  data text not null check (length(data)<=700000 and data ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$'),
  created_at timestamptz not null default now()
);

create table if not exists private.self_service_categories (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  icon text not null default '🛒' check (length(icon)<=16),
  color text not null default 'green' check (color in ('green','blue','purple','amber','teal','red')),
  kind text not null default 'normal' check (kind in ('normal','offers','featured')),
  image_id uuid references private.self_service_images(id) on delete set null,
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists self_service_categories_special on private.self_service_categories (tenant_id,kind) where kind<>'normal';
create unique index if not exists self_service_categories_name on private.self_service_categories (tenant_id,lower(trim(name)));

create table if not exists private.self_service_category_products (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  category_id uuid not null references private.self_service_categories(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (category_id,product_id)
);
create index if not exists self_service_category_products_tenant on private.self_service_category_products (tenant_id,product_id);

create table if not exists private.self_service_pins (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  hash text not null,
  updated_at timestamptz not null default now()
);

alter table private.self_service_images enable row level security;
alter table private.self_service_categories enable row level security;
alter table private.self_service_category_products enable row level security;
alter table private.self_service_pins enable row level security;
revoke all on private.self_service_images,private.self_service_categories,private.self_service_category_products,private.self_service_pins from public;

-- 2) Funções internas ------------------------------------------------------------------

create or replace function private.self_service_kiosk_code(p_number integer)
returns text language sql immutable as $$ select 'TMT-'||lpad(p_number::text,greatest(3,length(p_number::text)),'0') $$;

-- p_kiosk: só as ativas e só com o que o cliente pode comprar.
create or replace function private.self_service_categories_json(p_tenant uuid,p_kiosk boolean)
returns jsonb language sql stable security definer set search_path = public, private as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'icon',c.icon,'color',c.color,'kind',c.kind,'image_id',c.image_id,
      'active',c.active,'product_ids',x.ids,'product_count',cardinality(x.ids)) order by c.sort,c.created_at,c.id),'[]'::jsonb)
    from private.self_service_categories c
    cross join lateral (select coalesce(array_agg(p.id order by p.name),'{}') as ids
      from private.self_service_category_products cp join public.products p on p.id=cp.product_id and p.tenant_id=c.tenant_id
      where cp.category_id=c.id and private.self_service_product_ok(p)) x
   where c.tenant_id=p_tenant and (not p_kiosk or (c.active and cardinality(x.ids)>0))
$$;

-- 3) Gestão ----------------------------------------------------------------------------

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
  insert into private.self_service_categories(tenant_id,name,icon,color,kind,sort)
  values(v.tenant_id,'Ofertas','🏷️','amber','offers',-2),(v.tenant_id,'Destaques','⭐','blue','featured',-1)
  on conflict do nothing;
  select * into s from private.self_service_settings where tenant_id=v.tenant_id;
  return jsonb_build_object('ok',true,'settings',to_jsonb(s)-'tenant_id','manager',true,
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

-- Cada quadro da tela salva só o que é dele: o que não vier no pedido continua como está.
create or replace function public.erp_self_service_settings_save(p_token text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record; s private.self_service_settings; v_methods jsonb; v_pin text; v_image uuid;
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  insert into private.self_service_settings(tenant_id) values(v.tenant_id) on conflict (tenant_id) do nothing;
  select * into s from private.self_service_settings where tenant_id=v.tenant_id for update;
  if p_payload ? 'title' then s.title:=left(trim(coalesce(p_payload->>'title','')),60); end if;
  if p_payload ? 'welcome' then s.welcome:=left(trim(coalesce(p_payload->>'welcome','')),120); end if;
  if p_payload ? 'finish_message' then s.finish_message:=left(trim(coalesce(p_payload->>'finish_message','')),160); end if;
  s.ask_name:=coalesce((p_payload->>'ask_name')::boolean,s.ask_name);
  s.ask_document:=coalesce((p_payload->>'ask_document')::boolean,s.ask_document);
  s.show_logo:=coalesce((p_payload->>'show_logo')::boolean,s.show_logo);
  s.show_categories:=coalesce((p_payload->>'show_categories')::boolean,s.show_categories);
  s.show_promotions:=coalesce((p_payload->>'show_promotions')::boolean,s.show_promotions);
  s.print_ticket:=coalesce((p_payload->>'print_ticket')::boolean,s.print_ticket);
  s.allow_anonymous:=coalesce((p_payload->>'allow_anonymous')::boolean,s.allow_anonymous);
  s.idle_seconds:=coalesce(nullif(p_payload->>'idle_seconds','')::integer,s.idle_seconds);
  if s.idle_seconds not between 30 and 600 then return jsonb_build_object('ok',false,'error','invalid_idle_seconds'); end if;
  if p_payload ? 'theme' then
    if coalesce(p_payload->>'theme','') not in ('verde','azul','laranja','roxo') then return jsonb_build_object('ok',false,'error','invalid_theme'); end if;
    s.theme:=p_payload->>'theme';
  end if;
  if p_payload ? 'methods' then
    select coalesce(jsonb_agg(distinct m),'[]'::jsonb) into v_methods
      from jsonb_array_elements_text(case when jsonb_typeof(p_payload->'methods')='array' then p_payload->'methods' else '[]'::jsonb end) m
     where m in ('cash','pix','debit_card','credit_card');
    if jsonb_array_length(v_methods)=0 then return jsonb_build_object('ok',false,'error','method_required'); end if;
    s.methods:=v_methods;
  end if;
  -- Senha do menu de serviço: só o resumo é guardado. Vazia remove.
  if p_payload ? 'pin' then
    v_pin:=trim(coalesce(p_payload->>'pin',''));
    if v_pin='' then delete from private.self_service_pins where tenant_id=v.tenant_id;
    elsif v_pin !~ '^[0-9]{4,8}$' then return jsonb_build_object('ok',false,'error','invalid_pin');
    else
      insert into private.self_service_pins(tenant_id,hash) values(v.tenant_id,extensions.crypt(v_pin,extensions.gen_salt('bf',8)))
      on conflict (tenant_id) do update set hash=excluded.hash,updated_at=now();
      update private.self_service_kiosks set pin_failures=0,pin_locked_until=null where tenant_id=v.tenant_id;
    end if;
  end if;
  if p_payload ? 'logo' then
    v_image:=s.logo_id; s.logo_id:=null;
    if coalesce(p_payload->>'logo','')<>'' then
      if not private.self_service_image_ok(p_payload->>'logo') then return jsonb_build_object('ok',false,'error','invalid_image'); end if;
      insert into private.self_service_images(tenant_id,data) values(v.tenant_id,p_payload->>'logo') returning id into s.logo_id;
    end if;
    delete from private.self_service_images where id=v_image and tenant_id=v.tenant_id;
  end if;
  update private.self_service_settings set title=s.title,welcome=s.welcome,finish_message=s.finish_message,ask_name=s.ask_name,ask_document=s.ask_document,
    methods=s.methods,idle_seconds=s.idle_seconds,theme=s.theme,show_logo=s.show_logo,logo_id=s.logo_id,show_categories=s.show_categories,
    show_promotions=s.show_promotions,print_ticket=s.print_ticket,allow_anonymous=s.allow_anonymous,updated_at=now() where tenant_id=v.tenant_id;
  return jsonb_build_object('ok',true);
end $$;

create or replace function private.self_service_image_ok(p text)
returns boolean language sql immutable as $$ select length(p)<=700000 and p ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$' $$;

-- block/unblock: para e volta sem precisar de código novo. restart: recarrega na hora. refresh: recarrega quando ninguém estiver usando.
create or replace function public.erp_self_service_kiosk_command(p_token text,p_kiosk uuid,p_action text)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record;
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  if coalesce(p_action,'') not in ('block','unblock','restart','refresh') then return jsonb_build_object('ok',false,'error','invalid_action'); end if;
  update private.self_service_kiosks set
    blocked=case p_action when 'block' then true when 'unblock' then false else blocked end,
    restart_at=case when p_action='restart' then now() else restart_at end,
    refresh_at=case when p_action='refresh' then now() else refresh_at end
   where id=p_kiosk and tenant_id=v.tenant_id;
  if not found then return jsonb_build_object('ok',false,'error','kiosk_not_found'); end if;
  return jsonb_build_object('ok',true);
end $$;

-- Cria ou altera uma categoria. "image" ausente mantém a foto; vazia remove.
create or replace function public.erp_self_service_category_save(p_token text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record; c private.self_service_categories; v_id uuid:=nullif(p_payload->>'id','')::uuid; v_old uuid;
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  if v_id is not null then
    select * into c from private.self_service_categories where id=v_id and tenant_id=v.tenant_id for update;
    if c.id is null then return jsonb_build_object('ok',false,'error','category_not_found'); end if;
  else
    c.icon:='🛒'; c.color:='green'; c.active:=true;
    if (select count(*) from private.self_service_categories where tenant_id=v.tenant_id)>=60 then return jsonb_build_object('ok',false,'error','too_many_categories'); end if;
  end if;
  c.name:=trim(coalesce(p_payload->>'name',c.name,'')); c.icon:=coalesce(nullif(p_payload->>'icon',''),c.icon); c.color:=coalesce(p_payload->>'color',c.color);
  c.active:=coalesce((p_payload->>'active')::boolean,c.active);
  if length(c.name) not between 1 and 40 then return jsonb_build_object('ok',false,'error','invalid_category_name'); end if;
  if c.color not in ('green','blue','purple','amber','teal','red') or length(c.icon)>16 then return jsonb_build_object('ok',false,'error','invalid_category_style'); end if;
  if exists(select 1 from private.self_service_categories x where x.tenant_id=v.tenant_id and lower(trim(x.name))=lower(c.name) and x.id is distinct from v_id) then
    return jsonb_build_object('ok',false,'error','category_name_in_use');
  end if;
  v_old:=c.image_id;
  if p_payload ? 'image' then
    c.image_id:=null;
    if coalesce(p_payload->>'image','')<>'' then
      if not private.self_service_image_ok(p_payload->>'image') then return jsonb_build_object('ok',false,'error','invalid_image'); end if;
      insert into private.self_service_images(tenant_id,data) values(v.tenant_id,p_payload->>'image') returning id into c.image_id;
    end if;
  end if;
  if v_id is null then
    insert into private.self_service_categories(tenant_id,name,icon,color,image_id,active,sort)
    values(v.tenant_id,c.name,c.icon,c.color,c.image_id,c.active,(select coalesce(max(sort),0)+1 from private.self_service_categories where tenant_id=v.tenant_id)) returning id into v_id;
  else
    update private.self_service_categories set name=c.name,icon=c.icon,color=c.color,image_id=c.image_id,active=c.active where id=v_id;
  end if;
  if v_old is distinct from c.image_id then delete from private.self_service_images where id=v_old and tenant_id=v.tenant_id; end if;
  return jsonb_build_object('ok',true,'id',v_id);
end $$;

-- Apaga só a categoria: os produtos continuam no cadastro e liberados. Ofertas e Destaques são fixas.
create or replace function public.erp_self_service_category_delete(p_token text,p_category uuid)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record; v_image uuid;
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  delete from private.self_service_categories where id=p_category and tenant_id=v.tenant_id and kind='normal' returning image_id into v_image;
  if not found then return jsonb_build_object('ok',false,'error','category_not_found'); end if;
  delete from private.self_service_images where id=v_image and tenant_id=v.tenant_id;
  return jsonb_build_object('ok',true);
end $$;

create or replace function public.erp_self_service_category_sort(p_token text,p_categories uuid[])
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record;
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  update private.self_service_categories c set sort=x.n from unnest(p_categories) with ordinality x(id,n) where c.id=x.id and c.tenant_id=v.tenant_id;
  return jsonb_build_object('ok',true);
end $$;

-- Põe ou tira produtos da categoria. Ao pôr, o produto também é liberado no totem.
create or replace function public.erp_self_service_category_products_set(p_token text,p_category uuid,p_product_ids uuid[],p_add boolean)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record; v_ids uuid[]; r jsonb;
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  if not exists(select 1 from private.self_service_categories where id=p_category and tenant_id=v.tenant_id) then return jsonb_build_object('ok',false,'error','category_not_found'); end if;
  select coalesce(array_agg(id),'{}') into v_ids from public.products
   where tenant_id=v.tenant_id and id=any(p_product_ids) and coalesce(product_structure,'simple')<>'grade';
  if cardinality(v_ids)=0 then return jsonb_build_object('ok',false,'error','no_products_selected'); end if;
  if not coalesce(p_add,false) then
    delete from private.self_service_category_products where tenant_id=v.tenant_id and category_id=p_category and product_id=any(v_ids);
    return jsonb_build_object('ok',true,'selected',cardinality(v_ids),'blocked',0);
  end if;
  insert into private.self_service_category_products(tenant_id,category_id,product_id) select v.tenant_id,p_category,x from unnest(v_ids) x on conflict do nothing;
  r:=public.erp_product_self_service_set(p_token,v_ids,true);
  if not coalesce((r->>'ok')::boolean,false) then raise exception '%',coalesce(r->>'error','self_service_release_failed'); end if;
  return r;
end $$;

drop function if exists public.erp_self_service_products(text,text,text,uuid,integer,integer,boolean);
-- p_show: all | on | off | blocked | in (dentro de p_category). p_ids_only devolve só os códigos do filtro inteiro.
create or replace function public.erp_self_service_products(p_token text,p_search text default null,p_show text default 'all',p_group uuid default null,
  p_limit integer default 20,p_offset integer default 0,p_ids_only boolean default false,p_category uuid default null)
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
           when 'in' then exists(select 1 from private.self_service_category_products c where c.tenant_id=v.tenant_id and c.category_id=p_category and c.product_id=p.id)
           when 'off' then not p.self_service
           when 'blocked' then p.self_service and private.self_service_block_reason(p) is not null
           else true end;
  v_total:=cardinality(v_ids);
  if p_ids_only then return jsonb_build_object('ok',true,'total',v_total,'ids',to_jsonb(v_ids)); end if;
  v_table:=private.totem_default_table(v.tenant_id,v.company_id);
  return jsonb_build_object('ok',true,'total',v_total,
    'data',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'code',p.product_code,'sku',p.sku,'name',p.name,'group',g.name,
        'price',private.resolve_effective_price(v.tenant_id,v.company_id,p.id,v_table,1),
        'allowed',p.self_service,
        'in_category',exists(select 1 from private.self_service_category_products c where c.tenant_id=v.tenant_id and c.category_id=p_category and c.product_id=p.id),
        'image_url',case when private.totem_photo(p,false) ~* '^https://' then private.totem_photo(p,false) end,
        'image_version',case when private.totem_photo(p,false) ~* '^data:image/' then left(md5(private.totem_photo(p,false)),12) end,'blocked',private.self_service_block_reason(p)) order by x.n)
      from unnest(v_ids[v_skip+1:v_skip+v_size]) with ordinality x(id,n)
      join public.products p on p.id=x.id
      left join public.product_groups g on g.id=p.group_id and g.tenant_id=p.tenant_id),'[]'::jsonb),
    'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name) order by g.name)
      from public.product_groups g where g.tenant_id=v.tenant_id),'[]'::jsonb));
end $$;

create or replace function public.erp_self_service_report(p_token text,p_from date,p_to date)
returns jsonb language plpgsql stable security definer set search_path = public, private, extensions as $$
declare v record;
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then return jsonb_build_object('ok',false,'error','invalid_period'); end if;
  return (with o as (select * from private.self_service_orders where tenant_id=v.tenant_id and branch_id=v.branch_id and business_date between p_from and p_to)
    select jsonb_build_object('ok',true,
      'orders',(select count(*) from o),'paid',(select count(*) from o where status='paid'),'cancelled',(select count(*) from o where status='cancelled'),
      'total',(select coalesce(sum(total),0) from o where status='paid'),
      'methods',(select coalesce(jsonb_agg(jsonb_build_object('method',m.payment_method,'count',m.n,'total',m.t) order by m.t desc),'[]'::jsonb)
        from (select payment_method,count(*) n,sum(total) t from o where status='paid' group by 1) m),
      'products',(select coalesce(jsonb_agg(jsonb_build_object('name',q.name,'quantity',q.n,'total',q.t) order by q.n desc,q.name),'[]'::jsonb)
        from (select i->>'name' as name,sum((i->>'quantity')::numeric) n,sum((i->>'total')::numeric) t from o,jsonb_array_elements(o.items) i where o.status='paid' group by 1 order by 2 desc,1 limit 10) q)));
end $$;

-- 4) Aparelho --------------------------------------------------------------------------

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
    r:=r||jsonb_build_object('kiosk',k.name,'categories',private.self_service_categories_json(k.tenant_id,true),
      'has_pin',exists(select 1 from private.self_service_pins x where x.tenant_id=k.tenant_id),'methods',private.self_service_methods(k.tenant_id,k.company_id),
      'settings',(select to_jsonb(s)-'tenant_id'-'methods'-'updated_at' from private.self_service_settings s where s.tenant_id=k.tenant_id));
  end if;
  return r-'price_table_id';
end $$;

-- Sinal de vida: diz de onde o totem fala e recebe os comandos do gerenciador.
create or replace function public.kiosk_ping(p_kiosk text,p_info jsonb)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare k private.self_service_kiosks;
begin
  k:=private.kiosk_from_token(p_kiosk);
  if k.id is null then return jsonb_build_object('ok',false,'error','kiosk_not_found'); end if;
  update private.self_service_kiosks set last_seen_at=now(),ip=left(coalesce(p_info->>'ip',''),45),screen_version=left(coalesce(p_info->>'version',''),20) where id=k.id;
  return jsonb_build_object('ok',true,'blocked',k.blocked,'restart_at',k.restart_at,'refresh_at',k.refresh_at);
end $$;

-- Senha do menu de serviço. Cinco erros travam por cinco minutos.
create or replace function public.kiosk_unlock(p_kiosk text,p_pin text)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare k private.self_service_kiosks; v_hash text; v_fail integer;
begin
  k:=private.kiosk_from_token(p_kiosk);
  if k.id is null then return jsonb_build_object('ok',false,'error','kiosk_not_found'); end if;
  select * into k from private.self_service_kiosks where id=k.id for update;
  if k.pin_locked_until>now() then return jsonb_build_object('ok',false,'error','pin_locked'); end if;
  select hash into v_hash from private.self_service_pins where tenant_id=k.tenant_id;
  if v_hash is null then return jsonb_build_object('ok',false,'error','pin_not_set'); end if;
  if extensions.crypt(coalesce(p_pin,''),v_hash)=v_hash then
    update private.self_service_kiosks set pin_failures=0,pin_locked_until=null where id=k.id;
    return jsonb_build_object('ok',true);
  end if;
  v_fail:=k.pin_failures+1;
  update private.self_service_kiosks set pin_failures=case when v_fail>=5 then 0 else v_fail end,
    pin_locked_until=case when v_fail>=5 then now()+interval '5 minutes' end where id=k.id;
  return jsonb_build_object('ok',false,'error',case when v_fail>=5 then 'pin_locked' else 'invalid_pin' end);
end $$;

-- Foto de categoria ou logo, para o totem ou para o gerenciador.
create or replace function public.self_service_image(p_token text,p_kiosk text,p_image uuid)
returns text language plpgsql security definer set search_path = public, private, extensions as $$
declare v record; k private.self_service_kiosks; v_tenant uuid;
begin
  if coalesce(p_kiosk,'')<>'' then
    k:=private.kiosk_from_token(p_kiosk); v_tenant:=k.tenant_id;
  else
    select * into v from private.resolve_temp_context(p_token); v_tenant:=v.tenant_id;
  end if;
  return (select data from private.self_service_images where id=p_image and tenant_id=v_tenant);
end $$;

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
  if k.blocked then return jsonb_build_object('ok',false,'error','kiosk_blocked'); end if;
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

  select coalesce(max(number),0)+1 into v_number from private.self_service_orders where branch_id=k.branch_id and business_date=v_day;
  insert into private.self_service_orders(tenant_id,branch_id,kiosk_id,request_id,business_date,number,customer_name,consumer_document,payment_method,items,total)
  values(k.tenant_id,k.branch_id,k.id,p_request_id,v_day,v_number,v_name,v_doc,v_method,v_lines,v_total);
  update private.self_service_kiosks set last_seen_at=now() where id=k.id;
  return jsonb_build_object('ok',true,'number',v_number,'total',v_total);
end $$;

-- 5) Permissões ------------------------------------------------------------------------

revoke all on function private.self_service_kiosk_number() from public;
revoke all on function private.self_service_kiosk_code(integer) from public;
revoke all on function private.self_service_categories_json(uuid,boolean) from public;
revoke all on function private.self_service_image_ok(text) from public;
revoke all on function public.erp_self_service_get(text) from public;
revoke all on function public.erp_self_service_settings_save(text,jsonb) from public;
revoke all on function public.erp_self_service_kiosk_command(text,uuid,text) from public;
revoke all on function public.erp_self_service_category_save(text,jsonb) from public;
revoke all on function public.erp_self_service_category_delete(text,uuid) from public;
revoke all on function public.erp_self_service_category_sort(text,uuid[]) from public;
revoke all on function public.erp_self_service_category_products_set(text,uuid,uuid[],boolean) from public;
revoke all on function public.erp_self_service_products(text,text,text,uuid,integer,integer,boolean,uuid) from public;
revoke all on function public.erp_self_service_report(text,date,date) from public;
revoke all on function public.kiosk_catalog(text,uuid) from public;
revoke all on function public.kiosk_ping(text,jsonb) from public;
revoke all on function public.kiosk_unlock(text,text) from public;
revoke all on function public.self_service_image(text,text,uuid) from public;
revoke all on function public.kiosk_order_create(text,uuid,jsonb) from public;
grant execute on function public.erp_self_service_get(text) to anon,authenticated,service_role;
grant execute on function public.erp_self_service_settings_save(text,jsonb) to anon,authenticated,service_role;
grant execute on function public.erp_self_service_kiosk_command(text,uuid,text) to anon,authenticated,service_role;
grant execute on function public.erp_self_service_category_save(text,jsonb) to anon,authenticated,service_role;
grant execute on function public.erp_self_service_category_delete(text,uuid) to anon,authenticated,service_role;
grant execute on function public.erp_self_service_category_sort(text,uuid[]) to anon,authenticated,service_role;
grant execute on function public.erp_self_service_category_products_set(text,uuid,uuid[],boolean) to anon,authenticated,service_role;
grant execute on function public.erp_self_service_products(text,text,text,uuid,integer,integer,boolean,uuid) to anon,authenticated,service_role;
grant execute on function public.erp_self_service_report(text,date,date) to anon,authenticated,service_role;
grant execute on function public.kiosk_catalog(text,uuid) to anon,authenticated,service_role;
grant execute on function public.kiosk_ping(text,jsonb) to anon,authenticated,service_role;
grant execute on function public.kiosk_unlock(text,text) to anon,authenticated,service_role;
grant execute on function public.self_service_image(text,text,uuid) to anon,authenticated,service_role;
grant execute on function public.kiosk_order_create(text,uuid,jsonb) to anon,authenticated,service_role;

notify pgrst, 'reload schema';
