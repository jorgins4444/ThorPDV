-- Resolve a base de cliente a partir do endereço acessado (host).
-- Depende de 20261221150000_platform_tenant_domains.sql.
--
--   kind = 'tenant'  -> <subdomínio>.<domínio principal> de uma base existente
--   kind = 'unknown' -> parece subdomínio do domínio principal, mas não há base
--   kind = 'main'    -> o próprio domínio principal (ou www.)
--   kind = 'none'    -> outro endereço (localhost, preview da Vercel…) ou domínio principal não definido

create or replace function private.tenant_from_host(p_host text)
returns jsonb language plpgsql stable security definer set search_path = public, private as $$
declare v_host text; v_main text; v_sub text; t record;
begin
  v_host := lower(trim(coalesce(p_host, '')));
  v_host := regexp_replace(v_host, ':\d+$', '');   -- tira a porta
  v_host := trim(both '.' from v_host);
  select main_domain into v_main from private.platform_domain_settings where id = 1;
  if v_host = '' or v_main is null then return jsonb_build_object('kind', 'none'); end if;
  if v_host = v_main or v_host = 'www.' || v_main then return jsonb_build_object('kind', 'main'); end if;
  if right(v_host, length(v_main) + 1) <> '.' || v_main then return jsonb_build_object('kind', 'none'); end if;
  v_sub := left(v_host, length(v_host) - length(v_main) - 1);
  if position('.' in v_sub) > 0 then return jsonb_build_object('kind', 'unknown'); end if;
  select id, name, subdomain into t from public.tenants where subdomain = v_sub;
  if not found then return jsonb_build_object('kind', 'unknown', 'subdomain', v_sub); end if;
  return jsonb_build_object('kind', 'tenant', 'tenant_id', t.id, 'subdomain', t.subdomain, 'name', t.name);
end $$;

-- Pública: usada pelo proxy e pela tela de login. Devolve só nome e subdomínio (já visíveis no endereço).
create or replace function public.tenant_resolve_host(p_host text)
returns jsonb language sql stable security definer set search_path = public, private as $$
  select (private.tenant_from_host(p_host) - 'tenant_id') || jsonb_build_object('ok', true)
$$;

-- A sessão pertence à base do endereço? Se o endereço não é de uma base, qualquer sessão vale.
create or replace function public.erp_session_host_check(p_token text, p_host text)
returns jsonb language plpgsql stable security definer set search_path = public, private, extensions as $$
declare v_host jsonb; v_tenant uuid;
begin
  v_host := private.tenant_from_host(p_host);
  if v_host->>'kind' in ('none', 'main') then return jsonb_build_object('ok', true, 'allowed', true); end if;
  if v_host->>'kind' = 'unknown' then return jsonb_build_object('ok', true, 'allowed', false, 'reason', 'unknown_subdomain'); end if;
  select c.tenant_id into v_tenant from private.resolve_temp_context(p_token) c limit 1;
  if v_tenant is null then return jsonb_build_object('ok', false, 'error', 'invalid_session'); end if;
  if v_tenant <> (v_host->>'tenant_id')::uuid then return jsonb_build_object('ok', true, 'allowed', false, 'reason', 'other_tenant'); end if;
  return jsonb_build_object('ok', true, 'allowed', true);
end $$;

revoke all on function private.tenant_from_host(text) from public;
revoke all on function public.tenant_resolve_host(text) from public;
revoke all on function public.erp_session_host_check(text, text) from public;
grant execute on function public.tenant_resolve_host(text) to anon, authenticated;
grant execute on function public.erp_session_host_check(text, text) to anon, authenticated;
