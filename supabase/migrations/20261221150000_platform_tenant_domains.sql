-- ThorControl: domínio principal da plataforma e subdomínio de cada base de cliente.
--
-- Regra:
--   endereço da base = <subdomínio da base>.<domínio principal>
--   ex.: lojaexemplo.thorgestao.com.br
-- O domínio principal e o subdomínio de cada base podem ser trocados a qualquer momento
-- pelo ThorControl. Toda base nova recebe um subdomínio sugerido a partir do nome.

-- 1) Domínio principal (linha única) -------------------------------------------------
create table if not exists private.platform_domain_settings (
  id int primary key default 1 check (id = 1),
  main_domain text check (main_domain is null or main_domain ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into private.platform_domain_settings (id) values (1) on conflict (id) do nothing;

-- 2) Subdomínio por base -------------------------------------------------------------
alter table public.tenants add column if not exists subdomain text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tenants_subdomain_format') then
    alter table public.tenants add constraint tenants_subdomain_format
      check (subdomain is null or subdomain ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$');
  end if;
end $$;

create unique index if not exists tenants_subdomain_key on public.tenants (subdomain) where subdomain is not null;

-- Nomes que não podem ser usados por clientes (infraestrutura e áreas internas).
create or replace function private.reserved_subdomains()
returns text[] language sql immutable as $$
  select array['www','app','api','admin','control','thorcontrol','painel','dashboard','login',
               'mail','email','smtp','imap','pop','ftp','cdn','static','assets','img','status',
               'suporte','support','ajuda','help','blog','docs','pdv','thorpdv','gestao','thorgestao',
               'staging','homolog','homologacao','dev','test','teste','sandbox','preview','ns1','ns2']::text[]
$$;

-- "Loja São João & Cia" -> "loja-sao-joao-cia"
create or replace function private.subdomain_slug(p_text text)
returns text language sql immutable as $$
  select left(
    trim(both '-' from regexp_replace(
      lower(translate(coalesce(p_text, ''),
        'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
        'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn')),
      '[^a-z0-9]+', '-', 'g')),
    50)
$$;

-- Primeiro subdomínio livre a partir de um texto: "loja", "loja-2", "loja-3"…
create or replace function private.next_free_subdomain(p_text text, p_ignore_tenant uuid default null)
returns text language plpgsql stable set search_path = public, private as $$
declare
  v_base text := trim(both '-' from private.subdomain_slug(p_text));
  v_candidate text;
  v_n int := 1;
begin
  if v_base = '' or v_base is null then v_base := 'cliente'; end if;
  if v_base = any(private.reserved_subdomains()) then v_base := v_base || '-cliente'; end if;
  v_candidate := v_base;
  while exists (select 1 from public.tenants t where t.subdomain = v_candidate and t.id is distinct from p_ignore_tenant) loop
    v_n := v_n + 1;
    v_candidate := left(v_base, 50) || '-' || v_n;
  end loop;
  return v_candidate;
end $$;

-- Toda base nova ganha um subdomínio sugerido, se não vier um.
create or replace function private.tenants_assign_subdomain()
returns trigger language plpgsql set search_path = public, private as $$
begin
  if new.subdomain is null or new.subdomain = '' then
    new.subdomain := private.next_free_subdomain(new.name, new.id);
  end if;
  return new;
end $$;

drop trigger if exists tenants_assign_subdomain on public.tenants;
create trigger tenants_assign_subdomain before insert on public.tenants
  for each row execute function private.tenants_assign_subdomain();

-- Bases que já existem recebem um subdomínio, em ordem de criação.
do $$
declare r record;
begin
  for r in select id, name from public.tenants where subdomain is null order by created_at, id loop
    update public.tenants set subdomain = private.next_free_subdomain(r.name, r.id) where id = r.id;
  end loop;
end $$;

-- 3) RPCs do ThorControl ---------------------------------------------------------------

-- Domínio principal + subdomínio e endereço completo de cada base.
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
           'address', case when t.subdomain is not null and v_main is not null then t.subdomain || '.' || v_main end
         ) order by t.name), '[]'::jsonb)
    into v_list from public.tenants t;
  return jsonb_build_object('ok', true, 'main_domain', v_main, 'tenants', v_list, 'reserved', to_jsonb(private.reserved_subdomains()));
end $$;

-- Troca o domínio principal. Aceita "https://Exemplo.com.br/" e grava "exemplo.com.br".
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
  if length(v_domain) > 253 or v_domain !~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_main_domain');
  end if;
  select main_domain into v_before from private.platform_domain_settings where id = 1;
  update private.platform_domain_settings set main_domain = v_domain, updated_at = now(), updated_by = a where id = 1;
  return jsonb_build_object('ok', true, 'main_domain', v_domain, 'previous', v_before);
end $$;

-- Troca o subdomínio de uma base. Valida formato, nomes reservados e duplicidade.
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
  return jsonb_build_object('ok', true, 'subdomain', v_sub, 'address', case when v_main is not null then v_sub || '.' || v_main end);
end $$;

revoke all on function public.platform_domains_get(text) from public;
revoke all on function public.platform_main_domain_set(text, text) from public;
revoke all on function public.platform_tenant_subdomain_set(text, uuid, text) from public;
grant execute on function public.platform_domains_get(text) to anon, authenticated;
grant execute on function public.platform_main_domain_set(text, text) to anon, authenticated;
grant execute on function public.platform_tenant_subdomain_set(text, uuid, text) to anon, authenticated;
