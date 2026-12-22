-- Endereço das bases em qualquer domínio principal, inclusive o da Vercel.
--   domínio próprio:  cliente.minhaempresa.com.br
--   endereço Vercel:  cliente-thorpdv.vercel.app (a Vercel não aceita cliente.thorpdv.vercel.app)
-- O ThorControl cadastra esses endereços na Vercel pela API (src/lib/vercel-domains.ts).

create or replace function private.platform_separator(p_main text)
returns text language sql immutable as $$ select case when p_main ~ '^[a-z0-9-]+[.]vercel[.]app$' then '-' else '.' end $$;

create or replace function private.platform_address(p_sub text, p_main text)
returns text language sql immutable set search_path = private as $$ select p_sub || private.platform_separator(p_main) || p_main $$;

-- Parte do endereço antes do domínio principal; nulo se o endereço não é dele.
create or replace function private.platform_subdomain(p_host text, p_main text)
returns text language sql immutable set search_path = private as $$
  select case when length(p_host) > length(p_main) + 1 and right(p_host, length(p_main) + 1) = private.platform_separator(p_main) || p_main
              then left(p_host, length(p_host) - length(p_main) - 1) end
$$;

create or replace function private.digital_store_from_host(p_host text)
returns private.digital_stores language plpgsql stable security definer set search_path = public, private as $$
declare v_host text; v_main text; s private.digital_stores;
begin
  v_host := trim(both '.' from regexp_replace(lower(trim(coalesce(p_host, ''))), ':\d+$', ''));
  if v_host = '' then return null; end if;
  select * into s from private.digital_stores where custom_domain = v_host or 'www.' || custom_domain = v_host or custom_domain = 'www.' || v_host limit 1;
  if s.tenant_id is null then
    select main_domain into v_main from private.platform_domain_settings where id = 1;
    if v_main is null or private.platform_subdomain(v_host, v_main) is null then return null; end if;
    select * into s from private.digital_stores where slug = private.platform_subdomain(v_host, v_main);
  end if;
  if s.tenant_id is null or not s.published or not private.license_module_enabled(s.tenant_id, 'digital_retail') then return null; end if;
  return s;
end $$;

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
  v_sub := private.platform_subdomain(v_host, v_main);
  if v_sub is null then return jsonb_build_object('kind', 'none'); end if;
  if position('.' in v_sub) > 0 then return jsonb_build_object('kind', 'unknown'); end if;
  select id, name, subdomain into t from public.tenants where subdomain = v_sub;
  if not found then return jsonb_build_object('kind', 'unknown', 'subdomain', v_sub); end if;
  return jsonb_build_object('kind', 'tenant', 'tenant_id', t.id, 'subdomain', t.subdomain, 'name', t.name);
end $$;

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
    'auto_address', case when v_main is null then null else private.platform_address(s.slug, v_main) end,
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
    if v_domain ~ '(^|[.])vercel[.]app$' or (v_main is not null and (v_domain = v_main or right(v_domain, length(v_main) + 1) = '.' || v_main)) then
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

-- Também devolve os endereços das lojas publicadas, para o ThorControl ativar todos juntos.
create or replace function public.platform_domains_get(p_token text)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare a uuid; v_main text; v_list jsonb;
begin
  a := private.resolve_platform_admin(p_token);
  if a is null then return jsonb_build_object('ok', false, 'error', 'invalid_session'); end if;
  select main_domain into v_main from private.platform_domain_settings where id = 1;
  select coalesce(jsonb_agg(jsonb_build_object(
           'tenant_id', t.id,
           'name', t.name,
           'subdomain', t.subdomain,
           'address', case when t.subdomain is not null and v_main is not null then private.platform_address(t.subdomain, v_main) end
         ) order by t.name), '[]'::jsonb)
    into v_list from public.tenants t;
  return jsonb_build_object('ok', true, 'main_domain', v_main, 'tenants', v_list,
    'stores', coalesce((select jsonb_agg(jsonb_build_object('tenant_id', s.tenant_id, 'name', s.store_name,
                'address', case when v_main is not null then private.platform_address(s.slug, v_main) end, 'custom_domain', s.custom_domain) order by s.store_name)
              from private.digital_stores s where s.published), '[]'::jsonb), 'reserved', to_jsonb(private.reserved_subdomains()));
end $$;

-- 'vercel.app' sozinho pegaria o endereço de todos os projetos da Vercel, inclusive o do próprio sistema.
create or replace function public.platform_main_domain_set(p_token text, p_domain text)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare a uuid; v_domain text; v_before text;
begin
  a := private.resolve_platform_admin(p_token);
  if a is null then return jsonb_build_object('ok', false, 'error', 'invalid_session'); end if;
  v_domain := lower(trim(coalesce(p_domain, '')));
  v_domain := regexp_replace(v_domain, '^[a-z]+://', '');
  v_domain := regexp_replace(v_domain, '[/?#].*$', '');
  v_domain := trim(both '.' from v_domain);
  if v_domain = '' then return jsonb_build_object('ok', false, 'error', 'main_domain_required'); end if;
  if v_domain ~ '^(www[.])?vercel[.]app$' or v_domain ~ '[.][a-z0-9-]+[.]vercel[.]app$' then return jsonb_build_object('ok', false, 'error', 'invalid_main_domain'); end if;
  if length(v_domain) > 253 or v_domain !~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_main_domain');
  end if;
  select main_domain into v_before from private.platform_domain_settings where id = 1;
  update private.platform_domain_settings set main_domain = v_domain, updated_at = now(), updated_by = a where id = 1;
  return jsonb_build_object('ok', true, 'main_domain', v_domain, 'previous', v_before);
end $$;

create or replace function public.platform_tenant_subdomain_set(p_token text, p_tenant uuid, p_subdomain text)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare a uuid; v_sub text; v_before text; v_main text;
begin
  a := private.resolve_platform_admin(p_token);
  if a is null then return jsonb_build_object('ok', false, 'error', 'invalid_session'); end if;
  select subdomain into v_before from public.tenants where id = p_tenant;
  if not found then return jsonb_build_object('ok', false, 'error', 'tenant_not_found'); end if;
  v_sub := lower(trim(coalesce(p_subdomain, '')));
  if v_sub = '' then return jsonb_build_object('ok', false, 'error', 'subdomain_required'); end if;
  if v_sub !~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$' then return jsonb_build_object('ok', false, 'error', 'invalid_subdomain'); end if;
  if v_sub = any(private.reserved_subdomains()) then return jsonb_build_object('ok', false, 'error', 'subdomain_reserved'); end if;
  if exists (select 1 from public.tenants where subdomain = v_sub and id <> p_tenant) then
    return jsonb_build_object('ok', false, 'error', 'subdomain_in_use', 'suggestion', private.next_free_subdomain(v_sub, p_tenant));
  end if;
  update public.tenants set subdomain = v_sub, updated_at = now() where id = p_tenant;
  insert into public.license_audit (tenant_id, action, before_data, after_data, actor_admin_id)
    values (p_tenant, 'subdomain_changed', jsonb_build_object('subdomain', v_before), jsonb_build_object('subdomain', v_sub), a);
  select main_domain into v_main from private.platform_domain_settings where id = 1;
  return jsonb_build_object('ok', true, 'subdomain', v_sub, 'address', case when v_main is not null then private.platform_address(v_sub, v_main) end);
end $$;

revoke all on function private.platform_separator(text) from public;
revoke all on function private.platform_address(text, text) from public;
revoke all on function private.platform_subdomain(text, text) from public;

notify pgrst, 'reload schema';
