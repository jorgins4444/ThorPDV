-- Módulo Varejo Digital: catálogo online da base, com carrinho e pedido finalizado pelo WhatsApp.
-- Depende de 20261221150000_platform_tenant_domains.sql e 20261221160000_tenant_host_resolution.sql.
--
-- Liberação: módulo de licença 'digital_retail' (ThorControl). Fica DESLIGADO por padrão:
-- só funciona quando o ThorControl marca o módulo como ativo para a base.
--
-- Endereço da loja:
--   automático  -> <slug da loja>.<domínio principal>   (slug sugerido: <subdomínio da base>-loja)
--   próprio     -> domínio do cliente (ex.: www.minhaloja.com.br), apontado por DNS para a plataforma
-- Também responde em <domínio principal>/loja/<slug>, útil para testes.
--
-- Pedido: vira um Pedido de Venda (public.sales_orders, origin = 'digital'), com preço e estoque
-- recalculados no servidor. O cliente entra em Pessoas → Clientes, localizado pelo WhatsApp.

-- 1) Tabelas ---------------------------------------------------------------------------

create table if not exists private.digital_stores (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  published boolean not null default false,
  store_name text not null,
  slug text not null check (slug ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'),
  custom_domain text check (custom_domain is null or custom_domain ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'),
  whatsapp text check (whatsapp is null or whatsapp ~ '^[0-9]{10,15}$'),
  template text not null default 'varejo-moderno',
  theme jsonb not null default '{}'::jsonb,       -- cores, fontes e cantos escolhidos pelo lojista
  content jsonb not null default '{}'::jsonb,     -- textos: chamada, subtítulo, sobre, rodapé
  price_table_id uuid references public.price_tables(id) on delete set null,
  show_out_of_stock boolean not null default false,
  delivery_enabled boolean not null default true,
  pickup_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists digital_stores_slug_key on private.digital_stores (slug);
create unique index if not exists digital_stores_domain_key on private.digital_stores (custom_domain) where custom_domain is not null;

create table if not exists private.digital_store_categories (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references private.digital_stores(tenant_id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  sort integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists digital_store_categories_tenant on private.digital_store_categories (tenant_id, sort);

create table if not exists private.digital_store_banners (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references private.digital_stores(tenant_id) on delete cascade,
  title text,
  subtitle text,
  image_url text,
  link_url text,
  background text,
  sort integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists digital_store_banners_tenant on private.digital_store_banners (tenant_id, sort);

create table if not exists private.digital_store_products (
  tenant_id uuid not null references private.digital_stores(tenant_id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  category_id uuid references private.digital_store_categories(id) on delete set null,
  description text,
  image_url text,
  featured boolean not null default false,
  sort integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (tenant_id, product_id)
);
create index if not exists digital_store_products_category on private.digital_store_products (tenant_id, category_id);

alter table public.sales_orders add column if not exists origin text not null default 'erp';
alter table public.sales_orders add column if not exists delivery jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'sales_orders_origin_check') then
    alter table public.sales_orders add constraint sales_orders_origin_check check (origin in ('erp','digital'));
  end if;
end $$;
create index if not exists idx_sales_orders_origin on public.sales_orders (tenant_id, origin, created_at desc);

-- Subdomínio de base e slug de loja dividem o mesmo espaço de nomes.
create or replace function private.tenants_subdomain_not_store()
returns trigger language plpgsql set search_path = public, private as $$
begin
  if new.subdomain is not null and exists (select 1 from private.digital_stores s where s.slug = new.subdomain and s.tenant_id <> new.id) then
    raise exception 'subdomain_in_use_by_store';
  end if;
  return new;
end $$;
drop trigger if exists tenants_subdomain_not_store on public.tenants;
create trigger tenants_subdomain_not_store before insert or update of subdomain on public.tenants
  for each row execute function private.tenants_subdomain_not_store();

-- 2) Funções internas ------------------------------------------------------------------

create or replace function private.digital_only_digits(p text)
returns text language sql immutable as $$ select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') $$;

-- Contexto do usuário do Thor Gestão com o módulo liberado.
create or replace function private.digital_context(p_token text)
returns table (user_id uuid, tenant_id uuid, company_id uuid, branch_id uuid, error text)
language plpgsql stable security definer set search_path = public, private as $$
declare v record;
begin
  select * into v from private.resolve_temp_context(p_token);
  if v.user_id is null then return query select null::uuid, null::uuid, null::uuid, null::uuid, 'invalid_session'::text; return; end if;
  if not private.license_module_enabled(v.tenant_id, 'digital_retail') then
    return query select v.user_id, v.tenant_id, v.company_id, v.branch_id, 'module_disabled'::text; return;
  end if;
  return query select v.user_id, v.tenant_id, v.company_id, v.branch_id, null::text;
end $$;

-- Cria a loja da base na primeira visita, com slug e nome sugeridos.
create or replace function private.digital_store_ensure(p_tenant uuid, p_company uuid, p_branch uuid)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_name text; v_sub text; v_base text; v_slug text; v_n int := 1;
begin
  if exists (select 1 from private.digital_stores where tenant_id = p_tenant) then return; end if;
  select coalesce(nullif(trim(c.trade_name), ''), c.legal_name) into v_name from public.companies c where c.id = p_company;
  select t.subdomain, coalesce(v_name, t.name) into v_sub, v_name from public.tenants t where t.id = p_tenant;
  v_base := left(coalesce(nullif(v_sub, ''), private.subdomain_slug(v_name), 'loja'), 55) || '-loja';
  v_slug := v_base;
  while exists (select 1 from private.digital_stores where slug = v_slug)
     or exists (select 1 from public.tenants where subdomain = v_slug) loop
    v_n := v_n + 1; v_slug := v_base || '-' || v_n;
  end loop;
  insert into private.digital_stores (tenant_id, company_id, branch_id, store_name, slug, content)
  values (p_tenant, p_company, p_branch, coalesce(v_name, 'Minha Loja'), v_slug,
          jsonb_build_object('headline', 'Encontre o que você procura.', 'subtitle', 'Produtos selecionados, ofertas especiais e atendimento rápido pelo WhatsApp.',
                             'about', 'Escolha os produtos, monte seu carrinho e finalize o pedido com a nossa equipe pelo WhatsApp.'))
  on conflict (tenant_id) do nothing;
end $$;

-- Endereço acessado -> loja (só lojas publicadas e com módulo liberado).
create or replace function private.digital_store_from_host(p_host text)
returns private.digital_stores language plpgsql stable security definer set search_path = public, private as $$
declare v_host text; v_main text; s private.digital_stores;
begin
  v_host := trim(both '.' from regexp_replace(lower(trim(coalesce(p_host, ''))), ':\d+$', ''));
  if v_host = '' then return null; end if;
  select * into s from private.digital_stores where custom_domain = v_host or 'www.' || custom_domain = v_host or custom_domain = 'www.' || v_host limit 1;
  if s.tenant_id is null then
    select main_domain into v_main from private.platform_domain_settings where id = 1;
    if v_main is null or right(v_host, length(v_main) + 1) <> '.' || v_main then return null; end if;
    select * into s from private.digital_stores where slug = left(v_host, length(v_host) - length(v_main) - 1);
  end if;
  if s.tenant_id is null or not s.published or not private.license_module_enabled(s.tenant_id, 'digital_retail') then return null; end if;
  return s;
end $$;

-- O proxy passa a reconhecer o endereço de loja antes do subdomínio de base.
create or replace function private.tenant_from_host(p_host text)
returns jsonb language plpgsql stable security definer set search_path = public, private as $$
declare v_host text; v_main text; v_sub text; t record; s private.digital_stores;
begin
  v_host := lower(trim(coalesce(p_host, '')));
  v_host := regexp_replace(v_host, ':\d+$', '');   -- tira a porta
  v_host := trim(both '.' from v_host);
  if v_host = '' then return jsonb_build_object('kind', 'none'); end if;
  s := private.digital_store_from_host(v_host);
  if s.tenant_id is not null then return jsonb_build_object('kind', 'store', 'slug', s.slug, 'name', s.store_name); end if;
  select main_domain into v_main from private.platform_domain_settings where id = 1;
  if v_main is null then return jsonb_build_object('kind', 'none'); end if;
  if v_host = v_main or v_host = 'www.' || v_main then return jsonb_build_object('kind', 'main'); end if;
  if right(v_host, length(v_main) + 1) <> '.' || v_main then return jsonb_build_object('kind', 'none'); end if;
  v_sub := left(v_host, length(v_host) - length(v_main) - 1);
  if position('.' in v_sub) > 0 then return jsonb_build_object('kind', 'unknown'); end if;
  select id, name, subdomain into t from public.tenants where subdomain = v_sub;
  if not found then return jsonb_build_object('kind', 'unknown', 'subdomain', v_sub); end if;
  return jsonb_build_object('kind', 'tenant', 'tenant_id', t.id, 'subdomain', t.subdomain, 'name', t.name);
end $$;

-- Produtos da vitrine com preço da tabela da loja e saldo da filial da loja.
create or replace function private.digital_store_products_json(s private.digital_stores, p_public boolean)
returns jsonb language sql stable security definer set search_path = public, private as $$
  select coalesce(jsonb_agg(x order by x->>'sort_key'), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', p.id, 'name', p.name, 'sku', p.sku, 'unit', p.unit,
      'category_id', dp.category_id,
      'description', coalesce(nullif(dp.description, ''), p.description),
      'image_url', coalesce(nullif(dp.image_url, ''), p.image_url),
      'price', private.resolve_effective_price(s.tenant_id, s.company_id, p.id, coalesce(s.price_table_id,
                 (select pt.id from public.price_tables pt where pt.tenant_id = s.tenant_id and pt.company_id = s.company_id and pt.is_default and pt.active limit 1)), 1),
      'base_price', p.sale_price,
      'stock', coalesce((select sum(i.quantity - i.reserved_quantity) from public.inventory_balances i where i.tenant_id = s.tenant_id and i.branch_id = s.branch_id and i.product_id = p.id), 0),
      'featured', dp.featured, 'active', dp.active, 'sort', dp.sort,
      'sort_key', lpad((case when dp.featured then 0 else 1 end)::text, 1) || lpad(dp.sort::text, 6, '0') || lower(p.name)
    ) x
    from private.digital_store_products dp
    join public.products p on p.id = dp.product_id and p.tenant_id = s.tenant_id
    where dp.tenant_id = s.tenant_id and (not p_public or (dp.active and p.active))
  ) q
  where not p_public or s.show_out_of_stock or (x->>'stock')::numeric > 0
$$;

create or replace function private.digital_store_json(s private.digital_stores, p_public boolean)
returns jsonb language sql stable security definer set search_path = public, private as $$
  select jsonb_build_object(
    'store_name', s.store_name, 'slug', s.slug, 'custom_domain', s.custom_domain, 'whatsapp', s.whatsapp,
    'template', s.template, 'theme', s.theme, 'content', s.content, 'published', s.published,
    'show_out_of_stock', s.show_out_of_stock, 'delivery_enabled', s.delivery_enabled, 'pickup_enabled', s.pickup_enabled,
    'price_table_id', s.price_table_id,
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'sort', c.sort, 'active', c.active) order by c.sort, c.name)
                            from private.digital_store_categories c where c.tenant_id = s.tenant_id and (not p_public or c.active)), '[]'::jsonb),
    'banners', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'subtitle', b.subtitle, 'image_url', b.image_url,
                                  'link_url', b.link_url, 'background', b.background, 'sort', b.sort, 'active', b.active) order by b.sort, b.created_at)
                         from private.digital_store_banners b where b.tenant_id = s.tenant_id and (not p_public or b.active)), '[]'::jsonb),
    'products', private.digital_store_products_json(s, p_public)
  )
$$;

-- 3) RPCs do Thor Gestão (usuário logado, módulo liberado) ------------------------------

create or replace function public.erp_digital_store_get(p_token text)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare v record; s private.digital_stores; v_main text;
begin
  select * into v from private.digital_context(p_token);
  if v.error is not null then return jsonb_build_object('ok', false, 'error', v.error); end if;
  perform private.digital_store_ensure(v.tenant_id, v.company_id, v.branch_id);
  select * into s from private.digital_stores where tenant_id = v.tenant_id;
  select main_domain into v_main from private.platform_domain_settings where id = 1;
  return private.digital_store_json(s, false) || jsonb_build_object(
    'ok', true,
    'main_domain', v_main,
    'auto_address', case when v_main is null then null else s.slug || '.' || v_main end,
    'price_tables', coalesce((select jsonb_agg(jsonb_build_object('id', pt.id, 'name', pt.name) order by pt.name)
                              from public.price_tables pt where pt.tenant_id = v.tenant_id and pt.company_id = s.company_id and pt.active), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(o order by o->>'created_at' desc) from (
        select jsonb_build_object('id', so.id, 'number', so.number, 'status', so.status, 'total', so.total, 'created_at', so.created_at,
                                  'customer_name', c.name, 'customer_phone', c.phone, 'delivery', so.delivery,
                                  'items', (select count(*) from public.sales_order_items i where i.order_id = so.id)) o
        from public.sales_orders so join public.customers c on c.id = so.customer_id
        where so.tenant_id = v.tenant_id and so.origin = 'digital' order by so.created_at desc limit 100) q), '[]'::jsonb)
  );
end $$;

create or replace function public.erp_digital_store_save(p_token text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare v record; v_slug text; v_domain text; v_phone text; v_main text; v_table uuid;
begin
  select * into v from private.digital_context(p_token);
  if v.error is not null then return jsonb_build_object('ok', false, 'error', v.error); end if;
  perform private.digital_store_ensure(v.tenant_id, v.company_id, v.branch_id);

  v_slug := lower(trim(coalesce(p_payload->>'slug', '')));
  if v_slug !~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$' then return jsonb_build_object('ok', false, 'error', 'invalid_slug'); end if;
  if v_slug = any(private.reserved_subdomains()) then return jsonb_build_object('ok', false, 'error', 'reserved_slug'); end if;
  if exists (select 1 from private.digital_stores where slug = v_slug and tenant_id <> v.tenant_id)
     or exists (select 1 from public.tenants where subdomain = v_slug) then
    return jsonb_build_object('ok', false, 'error', 'slug_in_use');
  end if;

  v_domain := nullif(regexp_replace(lower(trim(coalesce(p_payload->>'custom_domain', ''))), '^(https?://)?([^/]+).*$', '\2'), '');
  if v_domain is not null then
    if v_domain !~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$' then return jsonb_build_object('ok', false, 'error', 'invalid_domain'); end if;
    select main_domain into v_main from private.platform_domain_settings where id = 1;
    if v_main is not null and (v_domain = v_main or right(v_domain, length(v_main) + 1) = '.' || v_main) then
      return jsonb_build_object('ok', false, 'error', 'domain_is_platform');
    end if;
    if exists (select 1 from private.digital_stores where (custom_domain = v_domain or custom_domain = regexp_replace(v_domain, '^www\.', '') or 'www.' || custom_domain = v_domain) and tenant_id <> v.tenant_id) then
      return jsonb_build_object('ok', false, 'error', 'domain_in_use');
    end if;
  end if;

  v_phone := nullif(private.digital_only_digits(p_payload->>'whatsapp'), '');
  if v_phone is not null and length(v_phone) between 10 and 11 then v_phone := '55' || v_phone; end if;
  if v_phone is not null and v_phone !~ '^[0-9]{12,15}$' then return jsonb_build_object('ok', false, 'error', 'invalid_whatsapp'); end if;
  if coalesce((p_payload->>'published')::boolean, false) and v_phone is null then return jsonb_build_object('ok', false, 'error', 'whatsapp_required'); end if;

  v_table := nullif(p_payload->>'price_table_id', '')::uuid;
  if v_table is not null and not exists (select 1 from public.price_tables where id = v_table and tenant_id = v.tenant_id and active) then
    return jsonb_build_object('ok', false, 'error', 'invalid_price_table');
  end if;

  update private.digital_stores set
    store_name = coalesce(nullif(trim(p_payload->>'store_name'), ''), store_name),
    slug = v_slug, custom_domain = v_domain, whatsapp = v_phone,
    published = coalesce((p_payload->>'published')::boolean, published),
    template = coalesce(nullif(p_payload->>'template', ''), template),
    theme = case when jsonb_typeof(p_payload->'theme') = 'object' then p_payload->'theme' else theme end,
    content = case when jsonb_typeof(p_payload->'content') = 'object' then p_payload->'content' else content end,
    price_table_id = v_table,
    show_out_of_stock = coalesce((p_payload->>'show_out_of_stock')::boolean, show_out_of_stock),
    delivery_enabled = coalesce((p_payload->>'delivery_enabled')::boolean, delivery_enabled),
    pickup_enabled = coalesce((p_payload->>'pickup_enabled')::boolean, pickup_enabled),
    updated_at = now()
  where tenant_id = v.tenant_id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.erp_digital_category_save(p_token text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare v record; v_id uuid;
begin
  select * into v from private.digital_context(p_token);
  if v.error is not null then return jsonb_build_object('ok', false, 'error', v.error); end if;
  perform private.digital_store_ensure(v.tenant_id, v.company_id, v.branch_id);
  if length(trim(coalesce(p_payload->>'name', ''))) not between 1 and 60 then return jsonb_build_object('ok', false, 'error', 'invalid_name'); end if;
  v_id := nullif(p_payload->>'id', '')::uuid;
  if coalesce((p_payload->>'delete')::boolean, false) then
    delete from private.digital_store_categories where id = v_id and tenant_id = v.tenant_id;
    return jsonb_build_object('ok', true);
  end if;
  if v_id is null then
    insert into private.digital_store_categories (tenant_id, name, sort, active)
    values (v.tenant_id, trim(p_payload->>'name'), coalesce((p_payload->>'sort')::int, 0), coalesce((p_payload->>'active')::boolean, true))
    returning id into v_id;
  else
    update private.digital_store_categories set name = trim(p_payload->>'name'), sort = coalesce((p_payload->>'sort')::int, sort),
      active = coalesce((p_payload->>'active')::boolean, active)
    where id = v_id and tenant_id = v.tenant_id;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.erp_digital_banner_save(p_token text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare v record; v_id uuid; v_image text; v_link text;
begin
  select * into v from private.digital_context(p_token);
  if v.error is not null then return jsonb_build_object('ok', false, 'error', v.error); end if;
  perform private.digital_store_ensure(v.tenant_id, v.company_id, v.branch_id);
  v_id := nullif(p_payload->>'id', '')::uuid;
  if coalesce((p_payload->>'delete')::boolean, false) then
    delete from private.digital_store_banners where id = v_id and tenant_id = v.tenant_id;
    return jsonb_build_object('ok', true);
  end if;
  v_image := nullif(trim(coalesce(p_payload->>'image_url', '')), '');
  v_link := nullif(trim(coalesce(p_payload->>'link_url', '')), '');
  if v_image is not null and v_image !~* '^https://' then return jsonb_build_object('ok', false, 'error', 'invalid_image_url'); end if;
  if v_link is not null and v_link !~* '^(https://|#)' then return jsonb_build_object('ok', false, 'error', 'invalid_link_url'); end if;
  if v_image is null and nullif(trim(coalesce(p_payload->>'title', '')), '') is null then return jsonb_build_object('ok', false, 'error', 'banner_empty'); end if;
  if v_id is null then
    insert into private.digital_store_banners (tenant_id, title, subtitle, image_url, link_url, background, sort, active)
    values (v.tenant_id, nullif(trim(p_payload->>'title'), ''), nullif(trim(p_payload->>'subtitle'), ''), v_image, v_link,
            nullif(p_payload->>'background', ''), coalesce((p_payload->>'sort')::int, 0), coalesce((p_payload->>'active')::boolean, true))
    returning id into v_id;
  else
    update private.digital_store_banners set title = nullif(trim(p_payload->>'title'), ''), subtitle = nullif(trim(p_payload->>'subtitle'), ''),
      image_url = v_image, link_url = v_link, background = nullif(p_payload->>'background', ''),
      sort = coalesce((p_payload->>'sort')::int, sort), active = coalesce((p_payload->>'active')::boolean, active)
    where id = v_id and tenant_id = v.tenant_id;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- Inclui, altera ou retira um produto da vitrine.
create or replace function public.erp_digital_product_set(p_token text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare v record; v_product uuid; v_category uuid; v_image text;
begin
  select * into v from private.digital_context(p_token);
  if v.error is not null then return jsonb_build_object('ok', false, 'error', v.error); end if;
  perform private.digital_store_ensure(v.tenant_id, v.company_id, v.branch_id);
  v_product := nullif(p_payload->>'product_id', '')::uuid;
  if not exists (select 1 from public.products where id = v_product and tenant_id = v.tenant_id) then return jsonb_build_object('ok', false, 'error', 'product_not_found'); end if;
  if coalesce((p_payload->>'remove')::boolean, false) then
    delete from private.digital_store_products where tenant_id = v.tenant_id and product_id = v_product;
    return jsonb_build_object('ok', true);
  end if;
  v_category := nullif(p_payload->>'category_id', '')::uuid;
  if v_category is not null and not exists (select 1 from private.digital_store_categories where id = v_category and tenant_id = v.tenant_id) then
    return jsonb_build_object('ok', false, 'error', 'invalid_category');
  end if;
  v_image := nullif(trim(coalesce(p_payload->>'image_url', '')), '');
  if v_image is not null and v_image !~* '^https://' then return jsonb_build_object('ok', false, 'error', 'invalid_image_url'); end if;
  insert into private.digital_store_products (tenant_id, product_id, category_id, description, image_url, featured, sort, active)
  values (v.tenant_id, v_product, v_category, nullif(trim(p_payload->>'description'), ''), v_image,
          coalesce((p_payload->>'featured')::boolean, false), coalesce((p_payload->>'sort')::int, 0), coalesce((p_payload->>'active')::boolean, true))
  on conflict (tenant_id, product_id) do update set
    category_id = excluded.category_id, description = excluded.description, image_url = excluded.image_url,
    featured = excluded.featured, sort = excluded.sort, active = excluded.active;
  return jsonb_build_object('ok', true);
end $$;

-- Busca no cadastro de produtos para incluir na vitrine.
create or replace function public.erp_digital_product_search(p_token text, p_search text)
returns jsonb language plpgsql stable security definer set search_path = public, private as $$
declare v record; q text;
begin
  select * into v from private.digital_context(p_token);
  if v.error is not null then return jsonb_build_object('ok', false, 'error', v.error); end if;
  q := trim(coalesce(p_search, ''));
  if length(q) < 2 then return jsonb_build_object('ok', true, 'data', '[]'::jsonb); end if;
  return jsonb_build_object('ok', true, 'data', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'sku', p.sku, 'sale_price', p.sale_price, 'image_url', p.image_url,
      'in_store', exists (select 1 from private.digital_store_products d where d.tenant_id = v.tenant_id and d.product_id = p.id)) order by p.name)
    from (select * from public.products p where p.tenant_id = v.tenant_id and p.active and coalesce(p.product_structure, 'simple') <> 'grade'
            and (p.name ilike '%' || q || '%' or p.sku ilike q || '%' or exists (select 1 from public.product_barcodes b where b.product_id = p.id and b.barcode = q))
          order by p.name limit 30) p), '[]'::jsonb));
end $$;

-- 4) RPCs públicas da loja (visitante, sem login) ---------------------------------------

create or replace function private.digital_store_public_by_slug(p_slug text)
returns private.digital_stores language sql stable security definer set search_path = public, private as $$
  select s.* from private.digital_stores s
  where s.slug = lower(trim(coalesce(p_slug, ''))) and s.published and private.license_module_enabled(s.tenant_id, 'digital_retail')
$$;

create or replace function public.digital_store_public(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = public, private as $$
declare s private.digital_stores;
begin
  s := private.digital_store_public_by_slug(p_slug);
  if s.tenant_id is null then return jsonb_build_object('ok', false, 'error', 'store_not_found'); end if;
  return (private.digital_store_json(s, true) - 'price_table_id' - 'published') || jsonb_build_object('ok', true);
end $$;

-- Registra o pedido do carrinho. Preço e estoque são recalculados aqui; o valor do navegador é ignorado.
create or replace function public.digital_store_order_create(p_slug text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare
  s private.digital_stores; c jsonb; d jsonb; it jsonb; v_phone text; v_doc text; v_name text; v_customer uuid;
  v_table uuid; v_pid uuid; v_qty numeric; v_price numeric; v_stock numeric; v_sub numeric := 0; v_order uuid; v_number bigint;
  v_mode text; v_lines jsonb := '[]'::jsonb; v_prod record;
begin
  s := private.digital_store_public_by_slug(p_slug);
  if s.tenant_id is null then return jsonb_build_object('ok', false, 'error', 'store_not_found'); end if;
  if s.whatsapp is null then return jsonb_build_object('ok', false, 'error', 'store_without_whatsapp'); end if;

  c := coalesce(p_payload->'customer', '{}'::jsonb);
  d := coalesce(p_payload->'delivery', '{}'::jsonb);
  v_name := left(trim(coalesce(c->>'name', '')), 120);
  v_phone := private.digital_only_digits(c->>'phone');
  if length(v_phone) between 10 and 11 then v_phone := '55' || v_phone; end if;
  v_doc := nullif(private.digital_only_digits(c->>'document'), '');
  if length(v_name) < 3 then return jsonb_build_object('ok', false, 'error', 'customer_name_required'); end if;
  if v_phone !~ '^[0-9]{12,15}$' then return jsonb_build_object('ok', false, 'error', 'customer_phone_invalid'); end if;
  if v_doc is not null and length(v_doc) not in (11, 14) then return jsonb_build_object('ok', false, 'error', 'customer_document_invalid'); end if;

  v_mode := coalesce(nullif(d->>'mode', ''), case when s.delivery_enabled then 'delivery' else 'pickup' end);
  if v_mode not in ('delivery', 'pickup') or (v_mode = 'delivery' and not s.delivery_enabled) or (v_mode = 'pickup' and not s.pickup_enabled) then
    return jsonb_build_object('ok', false, 'error', 'invalid_delivery_mode');
  end if;
  if v_mode = 'delivery' and (length(trim(coalesce(d->>'street', ''))) < 3 or length(trim(coalesce(d->>'number', ''))) < 1
     or length(trim(coalesce(d->>'district', ''))) < 2 or length(trim(coalesce(d->>'city', ''))) < 2) then
    return jsonb_build_object('ok', false, 'error', 'delivery_address_required');
  end if;

  if jsonb_typeof(p_payload->'items') <> 'array' or jsonb_array_length(p_payload->'items') = 0 then return jsonb_build_object('ok', false, 'error', 'cart_empty'); end if;
  if jsonb_array_length(p_payload->'items') > 60 then return jsonb_build_object('ok', false, 'error', 'cart_too_large'); end if;

  v_table := coalesce(s.price_table_id, (select pt.id from public.price_tables pt where pt.tenant_id = s.tenant_id and pt.company_id = s.company_id and pt.is_default and pt.active limit 1));

  for it in select * from jsonb_array_elements(p_payload->'items') loop
    begin v_pid := (it->>'product_id')::uuid; exception when others then return jsonb_build_object('ok', false, 'error', 'invalid_item'); end;
    v_qty := coalesce(nullif(it->>'quantity', '')::numeric, 0);
    if v_qty <= 0 or v_qty > 9999 then return jsonb_build_object('ok', false, 'error', 'invalid_quantity'); end if;
    select p.id, p.name, p.sku, p.unit into v_prod from public.products p
      join private.digital_store_products dp on dp.product_id = p.id and dp.tenant_id = s.tenant_id and dp.active
      where p.id = v_pid and p.tenant_id = s.tenant_id and p.active;
    if v_prod.id is null then return jsonb_build_object('ok', false, 'error', 'product_unavailable', 'product_id', v_pid); end if;
    v_price := private.resolve_effective_price(s.tenant_id, s.company_id, v_pid, v_table, v_qty);
    if v_price is null then return jsonb_build_object('ok', false, 'error', 'product_unavailable', 'product_id', v_pid); end if;
    select coalesce(sum(i.quantity - i.reserved_quantity), 0) into v_stock from public.inventory_balances i
      where i.tenant_id = s.tenant_id and i.branch_id = s.branch_id and i.product_id = v_pid;
    if v_stock < v_qty then return jsonb_build_object('ok', false, 'error', 'insufficient_stock', 'product_id', v_pid, 'name', v_prod.name, 'available', greatest(v_stock, 0)); end if;
    v_sub := v_sub + round(v_qty * v_price, 2);
    v_lines := v_lines || jsonb_build_object('product_id', v_pid, 'name', v_prod.name, 'sku', v_prod.sku, 'unit', v_prod.unit, 'quantity', v_qty, 'price', v_price, 'total', round(v_qty * v_price, 2));
  end loop;

  -- Cliente: mesmo WhatsApp na base = mesmo cadastro.
  select cu.id into v_customer from public.customers cu
    where cu.tenant_id = s.tenant_id and cu.active and private.digital_only_digits(cu.phone) in (v_phone, substr(v_phone, 3))
    order by cu.created_at limit 1;
  if v_customer is null then
    insert into public.customers (tenant_id, company_id, type, name, document, phone, street, number, complement, district, city, state, postal_code)
    values (s.tenant_id, s.company_id, case when length(v_doc) = 14 then 'company' else 'individual' end, v_name, v_doc, v_phone,
            nullif(left(trim(d->>'street'), 120), ''), nullif(left(trim(d->>'number'), 20), ''), nullif(left(trim(d->>'complement'), 80), ''),
            nullif(left(trim(d->>'district'), 80), ''), nullif(left(trim(d->>'city'), 80), ''),
            case when upper(trim(coalesce(d->>'state', ''))) ~ '^[A-Z]{2}$' then upper(trim(d->>'state')) else null end,
            nullif(left(private.digital_only_digits(d->>'postal_code'), 8), ''))
    returning id into v_customer;
  else
    -- Limite simples contra abuso: até 5 pedidos do mesmo cliente em 10 minutos.
    if (select count(*) from public.sales_orders so where so.customer_id = v_customer and so.origin = 'digital' and so.created_at > now() - interval '10 minutes') >= 5 then
      return jsonb_build_object('ok', false, 'error', 'too_many_orders');
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtext(s.tenant_id::text || ':sales_order'));
  select coalesce(max(number), 0) + 1 into v_number from public.sales_orders where tenant_id = s.tenant_id;
  insert into public.sales_orders (tenant_id, company_id, branch_id, number, customer_id, price_table_id, payment_condition, payment_method,
                                   subtotal, discount, surcharge, total, notes, origin, delivery)
  values (s.tenant_id, s.company_id, s.branch_id, v_number, v_customer, v_table, 'immediate', nullif(left(p_payload->>'payment_method', 40), ''),
          v_sub, 0, 0, v_sub, nullif(left(trim(coalesce(p_payload->>'notes', '')), 500), ''), 'digital',
          jsonb_build_object('mode', v_mode, 'customer_name', v_name, 'phone', v_phone,
                             'street', d->>'street', 'number', d->>'number', 'complement', d->>'complement', 'district', d->>'district',
                             'city', d->>'city', 'state', d->>'state', 'postal_code', d->>'postal_code', 'reference', d->>'reference'))
  returning id into v_order;

  insert into public.sales_order_items (tenant_id, order_id, product_id, sku, description, unit, quantity, unit_price, discount, total)
  select s.tenant_id, v_order, (l->>'product_id')::uuid, l->>'sku', l->>'name', coalesce(l->>'unit', 'UN'), (l->>'quantity')::numeric, (l->>'price')::numeric, 0, (l->>'total')::numeric
  from jsonb_array_elements(v_lines) l;

  return jsonb_build_object('ok', true, 'number', v_number, 'total', v_sub, 'whatsapp', s.whatsapp, 'items', v_lines, 'mode', v_mode);
end $$;

-- 5) Permissões ------------------------------------------------------------------------

alter table private.digital_stores enable row level security;
alter table private.digital_store_categories enable row level security;
alter table private.digital_store_banners enable row level security;
alter table private.digital_store_products enable row level security;

revoke all on function private.digital_context(text) from public;
revoke all on function private.digital_store_ensure(uuid, uuid, uuid) from public;
revoke all on function private.digital_store_from_host(text) from public;
revoke all on function private.tenant_from_host(text) from public;
revoke all on function private.digital_store_products_json(private.digital_stores, boolean) from public;
revoke all on function private.digital_store_json(private.digital_stores, boolean) from public;
revoke all on function private.digital_store_public_by_slug(text) from public;

revoke all on function public.erp_digital_store_get(text) from public;
revoke all on function public.erp_digital_store_save(text, jsonb) from public;
revoke all on function public.erp_digital_category_save(text, jsonb) from public;
revoke all on function public.erp_digital_banner_save(text, jsonb) from public;
revoke all on function public.erp_digital_product_set(text, jsonb) from public;
revoke all on function public.erp_digital_product_search(text, text) from public;
revoke all on function public.digital_store_public(text) from public;
revoke all on function public.digital_store_order_create(text, jsonb) from public;

grant execute on function public.erp_digital_store_get(text) to anon, authenticated;
grant execute on function public.erp_digital_store_save(text, jsonb) to anon, authenticated;
grant execute on function public.erp_digital_category_save(text, jsonb) to anon, authenticated;
grant execute on function public.erp_digital_banner_save(text, jsonb) to anon, authenticated;
grant execute on function public.erp_digital_product_set(text, jsonb) to anon, authenticated;
grant execute on function public.erp_digital_product_search(text, text) to anon, authenticated;
grant execute on function public.digital_store_public(text) to anon, authenticated;
grant execute on function public.digital_store_order_create(text, jsonb) to anon, authenticated;
