-- Nicho de mercado (e subcategoria) de cada base.
-- O catálogo de nichos vive em src/lib/niches.ts; aqui só guardamos a escolha.
-- Sem linha = "Completo" (comportamento de sempre).

create table if not exists private.tenant_niches (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  niche text not null check (niche ~ '^[a-z0-9-]{1,60}$'),
  segment text check (segment is null or segment ~ '^[a-z0-9-]{1,60}$'),
  store_template text check (store_template is null or store_template ~ '^[a-z0-9-]{1,60}$'),
  updated_at timestamptz not null default now()
);

-- Lista para o ThorControl: { "<tenant_id>": { niche, segment } }.
create or replace function public.platform_tenant_niches_get(p_token text)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare a uuid;
begin
  a := private.resolve_platform_admin(p_token);
  if a is null then return jsonb_build_object('ok', false, 'error', 'invalid_session'); end if;
  return jsonb_build_object('ok', true, 'niches', coalesce((
    select jsonb_object_agg(tenant_id::text, jsonb_build_object('niche', niche, 'segment', segment))
    from private.tenant_niches), '{}'::jsonb));
end $$;

-- Define (ou limpa, com p_niche vazio) o nicho da base.
create or replace function public.platform_tenant_niche_set(p_token text, p_tenant uuid, p_niche text, p_segment text, p_store_template text default null)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare a uuid; v_niche text; v_segment text; v_template text; v_before jsonb;
begin
  a := private.resolve_platform_admin(p_token);
  if a is null then return jsonb_build_object('ok', false, 'error', 'invalid_session'); end if;
  if not exists (select 1 from public.tenants where id = p_tenant) then
    return jsonb_build_object('ok', false, 'error', 'tenant_not_found');
  end if;
  v_niche := nullif(lower(trim(coalesce(p_niche, ''))), '');
  v_segment := nullif(lower(trim(coalesce(p_segment, ''))), '');
  v_template := nullif(lower(trim(coalesce(p_store_template, ''))), '');
  if v_niche is not null and v_niche !~ '^[a-z0-9-]{1,60}$' then return jsonb_build_object('ok', false, 'error', 'invalid_niche'); end if;
  if v_segment is not null and v_segment !~ '^[a-z0-9-]{1,60}$' then return jsonb_build_object('ok', false, 'error', 'invalid_segment'); end if;
  if v_template is not null and v_template !~ '^[a-z0-9-]{1,60}$' then v_template := null; end if;

  select jsonb_build_object('niche', niche, 'segment', segment) into v_before from private.tenant_niches where tenant_id = p_tenant;

  if v_niche is null then
    delete from private.tenant_niches where tenant_id = p_tenant;
  else
    insert into private.tenant_niches (tenant_id, niche, segment, store_template, updated_at)
    values (p_tenant, v_niche, v_segment, v_template, now())
    on conflict (tenant_id) do update set niche = excluded.niche, segment = excluded.segment,
      store_template = excluded.store_template, updated_at = now();
  end if;

  insert into public.license_audit (tenant_id, action, before_data, after_data, actor_admin_id)
  values (p_tenant, 'niche_changed', v_before, jsonb_build_object('niche', v_niche, 'segment', v_segment), a);

  return jsonb_build_object('ok', true, 'niche', v_niche, 'segment', v_segment);
end $$;

-- Para o menu do Thor Gestão.
create or replace function public.erp_niche_get(p_token text)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v_tenant uuid; r record;
begin
  select tenant_id into v_tenant from private.resolve_temp_context(p_token);
  if v_tenant is null then return jsonb_build_object('ok', false, 'error', 'invalid_session'); end if;
  select niche, segment into r from private.tenant_niches where tenant_id = v_tenant;
  return jsonb_build_object('ok', true, 'niche', r.niche, 'segment', r.segment);
end $$;

-- A loja online nasce com o template sugerido pelo nicho.
create or replace function private.digital_store_niche_template()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare v_template text;
begin
  select store_template into v_template from private.tenant_niches where tenant_id = new.tenant_id;
  if v_template is not null then new.template := v_template; end if;
  return new;
end $$;

do $$ begin
  if to_regclass('private.digital_stores') is not null then
    drop trigger if exists digital_stores_niche_template on private.digital_stores;
    create trigger digital_stores_niche_template before insert on private.digital_stores
      for each row execute function private.digital_store_niche_template();
  end if;
end $$;

revoke all on function public.platform_tenant_niches_get(text) from public;
revoke all on function public.platform_tenant_niche_set(text, uuid, text, text, text) from public;
revoke all on function public.erp_niche_get(text) from public;
grant execute on function public.platform_tenant_niches_get(text) to anon, authenticated;
grant execute on function public.platform_tenant_niche_set(text, uuid, text, text, text) to anon, authenticated;
grant execute on function public.erp_niche_get(text) to anon, authenticated;
