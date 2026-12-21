-- Identidade da sessão do ThorGestão para o shell (cabeçalho e rodapé do menu).
-- Devolve só dados do próprio usuário da sessão: e-mail, empresa e filial do contexto.

create or replace function public.erp_session_identity(p_token text)
returns jsonb
language plpgsql
security definer
set search_path to 'public','private','extensions'
as $$
declare
  v_ctx record;
  v_email text;
  v_company record;
  v_branch record;
begin
  if p_token is null or length(p_token) < 32 then
    return jsonb_build_object('ok', false, 'error', 'invalid_session');
  end if;

  select * into v_ctx from private.resolve_temp_context(p_token);
  if v_ctx.user_id is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_session');
  end if;

  select u.email into v_email
    from private.temp_users u
   where u.id = v_ctx.user_id;

  select c.legal_name, c.trade_name into v_company
    from public.companies c
   where c.id = v_ctx.company_id and c.tenant_id = v_ctx.tenant_id;

  select b.name, b.is_headquarters into v_branch
    from public.branches b
   where b.id = v_ctx.branch_id and b.tenant_id = v_ctx.tenant_id;

  return jsonb_build_object(
    'ok', true,
    'email', v_email,
    'company_name', coalesce(nullif(v_company.trade_name, ''), v_company.legal_name),
    'branch_name', v_branch.name,
    'is_headquarters', coalesce(v_branch.is_headquarters, false)
  );
end
$$;

revoke all on function public.erp_session_identity(text) from public;
grant execute on function public.erp_session_identity(text) to anon, authenticated;
