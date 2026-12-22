-- Nova Venda (ThorGestão): CPF/CNPJ na nota sem cadastro, venda vinculada ao caixa aberto
-- do usuário e sangria/suprimento na própria tela.
--
-- NFC-e, Ajuste SINIEF 19/16, cláusula quarta, VII e §4º:
--   * identificação obrigatória a partir de R$ 10.000,00 (inclusive) ou quando o consumidor pedir;
--   * NFC-e vedada a partir de R$ 200.000,00 (usar NF-e modelo 55).

alter table public.sales add column if not exists consumer_document text;

create or replace function public.erp_create_sale_v2(p_token text,p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path='public','private','extensions'
as $$
declare
  v record;
  r jsonb;
  v_doc text:=private.br_digits(p_payload->>'consumer_document');
  v_customer uuid:=nullif(p_payload->>'customer_id','')::uuid;
  v_customer_doc text;
  v_total numeric;
  v_staff uuid;
  v_cash uuid;
  v_day date;
  v_sale uuid;
begin
  select * into v from private.resolve_temp_context(p_token);
  if v.user_id is null then return jsonb_build_object('ok',false,'error','invalid_session'); end if;

  if coalesce(v_doc,'')<>'' and not (
    (length(v_doc)=11 and private.br_valid_cpf(v_doc)) or (length(v_doc)=14 and private.br_valid_cnpj(v_doc))
  ) then
    return jsonb_build_object('ok',false,'error','invalid_consumer_document');
  end if;

  if v_customer is not null then
    select private.br_digits(c.document) into v_customer_doc from public.customers c where c.id=v_customer and c.tenant_id=v.tenant_id;
    if not found then return jsonb_build_object('ok',false,'error','customer_not_found'); end if;
  end if;

  -- Toda venda da web pertence ao caixa aberto do usuário no dia. É esse vínculo que faz a
  -- venda aparecer em Operações do Caixa e entrar no valor esperado do fechamento.
  v_staff:=private.resolve_temp_staff_user(v.user_id,v.tenant_id,v.branch_id);
  if v_staff is null then return jsonb_build_object('ok',false,'error','pdv_operator_not_linked'); end if;
  select cs.id,cs.business_date into v_cash,v_day from public.cash_sessions cs
  where cs.tenant_id=v.tenant_id and cs.staff_user_id=v_staff and cs.status='open'
  order by cs.opened_at desc limit 1 for share;
  if v_cash is null then return jsonb_build_object('ok',false,'error','cash_not_open'); end if;
  if v_day<>private.pdv_business_date(now()) then return jsonb_build_object('ok',false,'error','cash_day_expired'); end if;

  r:=public.erp_create_sale(p_token,p_payload);
  if not coalesce((r->>'ok')::boolean,false) then return r; end if;

  -- O total só é conhecido depois do cálculo do servidor; a exceção desfaz a venda inteira.
  if p_payload->>'document_model'='nfce' then
    v_total:=coalesce(nullif(r->>'total','')::numeric,0);
    if v_total>=200000 then raise exception 'nfce_amount_requires_nfe'; end if;
    if v_total>=10000 and coalesce(nullif(v_doc,''),nullif(v_customer_doc,'')) is null then
      raise exception 'nfce_consumer_document_required';
    end if;
  end if;

  v_sale:=(r->>'sale_id')::uuid;
  -- Venda a prazo só vale com as parcelas em Contas a Receber no nome do cliente.
  if coalesce(p_payload#>>'{term,payment_term_id}','')<>'' and not exists(
    select 1 from public.financial_entries fe
     where fe.tenant_id=v.tenant_id and fe.sale_id=v_sale and fe.customer_id=v_customer and fe.entry_type='receivable' and fe.status<>'cancelled'
  ) then
    raise exception 'term_receivable_not_created';
  end if;
  update public.sales
     set consumer_document=coalesce(nullif(v_doc,''),consumer_document),
         cash_session_id=coalesce(cash_session_id,v_cash),
         staff_user_id=coalesce(staff_user_id,v_staff)
   where id=v_sale and tenant_id=v.tenant_id;
  -- O razão do dinheiro é gravado junto do pagamento, antes do vínculo acima.
  update public.bank_transactions bt set cash_session_id=v_cash
   where bt.tenant_id=v.tenant_id and bt.cash_session_id is null and bt.origin_type='sale_payment'
     and bt.origin_id in (select p.id from public.payments p where p.sale_id=v_sale);
  return r||jsonb_build_object('consumer_document',nullif(v_doc,''),'cash_session_id',v_cash);
end $$;

revoke all on function public.erp_create_sale_v2(text,jsonb) from public;
grant execute on function public.erp_create_sale_v2(text,jsonb) to anon,authenticated,service_role;

-- Sangria/suprimento do caixa aberto do próprio usuário. Mesmas regras do ThorPDV:
-- caixa aberto, permissão cash.movement no perfil, valor > 0 e motivo com 15+ caracteres.
-- Sangria não pode passar do dinheiro que existe no caixa.
create or replace function public.erp_user_cash_movement(p_token text,p_type text,p_amount numeric,p_reason text,p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path='public','private','extensions'
as $$
declare
  v record;
  v_staff uuid;
  v_cash uuid;
  v_opening numeric;
  v_expected numeric;
  v_amount numeric:=round(coalesce(p_amount,0),2);
  v_reason text:=trim(coalesce(p_reason,''));
begin
  select * into v from private.resolve_temp_context(p_token);
  if v.user_id is null then return jsonb_build_object('ok',false,'error','invalid_session'); end if;
  if p_type is null or p_type not in ('supply','withdrawal') then return jsonb_build_object('ok',false,'error','invalid_cash_movement'); end if;
  if v_amount<=0 or v_amount>9999999 then return jsonb_build_object('ok',false,'error','invalid_amount'); end if;
  if length(v_reason)<15 then return jsonb_build_object('ok',false,'error','cash_movement_reason_min_15'); end if;
  if p_request_id is null then return jsonb_build_object('ok',false,'error','request_id_required'); end if;

  v_staff:=private.resolve_temp_staff_user(v.user_id,v.tenant_id,v.branch_id);
  if v_staff is null then return jsonb_build_object('ok',false,'error','pdv_operator_not_linked'); end if;
  if not coalesce((private.pdv_staff_permissions(v.tenant_id,v.branch_id,v_staff)#>>'{permissions,cash,movement}')::boolean,false) then
    return jsonb_build_object('ok',false,'error','cash_movement_not_allowed');
  end if;

  -- A trava no caixa impede duas sangrias simultâneas de usarem o mesmo saldo.
  select cs.id,cs.opening_amount into v_cash,v_opening from public.cash_sessions cs
  where cs.tenant_id=v.tenant_id and cs.staff_user_id=v_staff and cs.status='open'
  order by cs.opened_at desc limit 1 for update;
  if v_cash is null then return jsonb_build_object('ok',false,'error','user_cash_not_open'); end if;

  select v_opening
    +coalesce((select sum(p.amount) from public.payments p join public.sales s on s.id=p.sale_id where s.cash_session_id=v_cash and s.status='completed' and p.status in ('paid','authorized') and p.method='cash'),0)
    +coalesce((select sum(cm.amount) from public.cash_movements cm where cm.cash_session_id=v_cash and cm.movement_type in ('supply','receivable')),0)
    -coalesce((select sum(cm.amount) from public.cash_movements cm where cm.cash_session_id=v_cash and cm.movement_type in ('withdrawal','sangria','expense','refund')),0)
  into v_expected;

  -- Clique duplo ou reenvio: a mesma solicitação não lança duas vezes.
  if exists(select 1 from public.cash_movements where cash_session_id=v_cash and client_event_id=p_request_id) then
    return jsonb_build_object('ok',true,'idempotent',true,'cash_session_id',v_cash,'expected_cash',v_expected);
  end if;

  if p_type='withdrawal' and v_amount>v_expected then
    return jsonb_build_object('ok',false,'error','cash_insufficient_balance','available',greatest(v_expected,0));
  end if;

  insert into public.cash_movements(tenant_id,cash_session_id,movement_type,amount,notes,client_event_id)
  values(v.tenant_id,v_cash,p_type,v_amount,v_reason,p_request_id);

  return jsonb_build_object('ok',true,'cash_session_id',v_cash,'expected_cash',v_expected+case when p_type='supply' then v_amount else -v_amount end);
end $$;

revoke all on function public.erp_user_cash_movement(text,text,numeric,text,uuid) from public;
grant execute on function public.erp_user_cash_movement(text,text,numeric,text,uuid) to anon,authenticated,service_role;

notify pgrst, 'reload schema';
