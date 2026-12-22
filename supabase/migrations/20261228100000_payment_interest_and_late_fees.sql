-- Juros e multa nas formas de pagamento.
--   * Cartão de crédito: o percentual já cadastrado por parcela pode ser cobrado do cliente. O valor é somado
--     ao que se passa na maquininha e fica registrado à parte da venda.
--   * Venda a prazo: multa por atraso (uma vez) e juros de mora (% ao mês, por dia) definidos em cada plano.
--     As regras são copiadas para a parcela quando ela nasce: mudar o plano não altera o que já foi vendido.

create table if not exists private.sales_fee_settings (
  company_id uuid primary key references public.companies(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  card_interest_to_customer boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists private.sale_card_interest (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete cascade,
  installments integer not null,
  principal numeric(14,2) not null,
  interest numeric(14,2) not null check (interest > 0),
  created_at timestamptz not null default now()
);
create index if not exists sale_card_interest_sale on private.sale_card_interest (sale_id);

alter table public.sales_payment_terms
  add column if not exists late_fee_percent numeric(6,2) not null default 0 check (late_fee_percent between 0 and 100),
  add column if not exists late_interest_percent numeric(8,4) not null default 0 check (late_interest_percent between 0 and 100),
  add column if not exists late_grace_days integer not null default 0 check (late_grace_days between 0 and 90);

-- 1) Configuração -----------------------------------------------------------------------

create or replace function public.erp_sales_fees_get(p_token text)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record;
begin
  select * into v from private.resolve_temp_context(p_token);
  if v.user_id is null then return jsonb_build_object('ok', false, 'error', 'invalid_session'); end if;
  return jsonb_build_object('ok', true,
    'card_interest_to_customer', coalesce((select card_interest_to_customer from private.sales_fee_settings where company_id = v.company_id), false),
    'terms', coalesce((select jsonb_object_agg(t.id::text, jsonb_build_object('late_fee_percent', t.late_fee_percent,
        'late_interest_percent', t.late_interest_percent, 'late_grace_days', t.late_grace_days))
      from public.sales_payment_terms t where t.tenant_id = v.tenant_id and t.company_id = v.company_id), '{}'::jsonb));
end $$;

create or replace function public.erp_card_interest_mode_set(p_token text, p_charge_customer boolean)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record;
begin
  select * into v from private.resolve_temp_context(p_token);
  if v.user_id is null then return jsonb_build_object('ok', false, 'error', 'invalid_session'); end if;
  insert into private.sales_fee_settings (company_id, tenant_id, card_interest_to_customer) values (v.company_id, v.tenant_id, coalesce(p_charge_customer, false))
  on conflict (company_id) do update set card_interest_to_customer = excluded.card_interest_to_customer, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

-- Salva o plano e as regras de atraso juntos: ou grava tudo, ou nada.
create or replace function public.erp_payment_term_save_v2(p_token text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare
  v record; r jsonb;
  v_fee numeric := coalesce(nullif(p_payload->>'late_fee_percent', '')::numeric, 0);
  v_interest numeric := coalesce(nullif(p_payload->>'late_interest_percent', '')::numeric, 0);
  v_grace integer := coalesce(nullif(p_payload->>'late_grace_days', '')::integer, 0);
begin
  select * into v from private.resolve_temp_context(p_token);
  if v.user_id is null then return jsonb_build_object('ok', false, 'error', 'invalid_session'); end if;
  if v_fee not between 0 and 100 or v_interest not between 0 and 100 or v_grace not between 0 and 90 then
    return jsonb_build_object('ok', false, 'error', 'invalid_late_rules');
  end if;
  r := public.erp_payment_term_save(p_token, p_payload);
  if not coalesce((r->>'ok')::boolean, false) then return r; end if;
  update public.sales_payment_terms set late_fee_percent = v_fee, late_interest_percent = v_interest, late_grace_days = v_grace
   where id = (r->>'id')::uuid and tenant_id = v.tenant_id and company_id = v.company_id;
  return r;
end $$;

-- 2) A parcela guarda as regras do dia da venda (qualquer origem: web, totem ou PDV Desktop) ---

create or replace function private.receivable_copy_late_rules()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare t public.sales_payment_terms;
begin
  if new.entry_type = 'receivable' and new.metadata->>'origin' = 'sale_term' and nullif(new.metadata->>'payment_term_id', '') is not null
     and not new.metadata ? 'late_fee_percent' then
    select * into t from public.sales_payment_terms where id = (new.metadata->>'payment_term_id')::uuid and tenant_id = new.tenant_id;
    if t.id is not null then
      new.metadata := new.metadata || jsonb_build_object('late_fee_percent', t.late_fee_percent, 'late_interest_percent', t.late_interest_percent, 'late_grace_days', t.late_grace_days);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_receivable_copy_late_rules on public.financial_entries;
create trigger trg_receivable_copy_late_rules before insert on public.financial_entries
  for each row execute function private.receivable_copy_late_rules();

-- 3) Recebimento em atraso --------------------------------------------------------------

-- Multa: uma vez por parcela. Juros: % ao mês / 30 por dia, contados do vencimento ou do último recebimento
-- que já cobrou atraso. Base: o que falta pagar.
create or replace function private.receivable_late_charges(fe public.financial_entries, p_date date)
returns jsonb language plpgsql stable security definer set search_path = public, private as $$
declare
  v_base numeric := greatest(fe.amount - fe.paid_amount, 0);
  v_fee numeric := coalesce(nullif(fe.metadata->>'late_fee_percent', '')::numeric, 0);
  v_rate numeric := coalesce(nullif(fe.metadata->>'late_interest_percent', '')::numeric, 0);
  v_grace integer := coalesce(nullif(fe.metadata->>'late_grace_days', '')::integer, 0);
  v_from date := greatest(fe.due_date, nullif(fe.metadata->>'late_charged_until', '')::date);
  v_days integer := greatest(p_date - fe.due_date, 0);
  v_open_days integer := greatest(p_date - v_from, 0);
  v_late boolean := v_days > v_grace and v_base > 0 and fe.status in ('open', 'partial');
begin
  return jsonb_build_object('days_late', v_days, 'interest_days', v_open_days, 'base', v_base,
    'late_fee_percent', v_fee, 'late_interest_percent', v_rate, 'late_grace_days', v_grace,
    'fee_already_charged', fe.metadata ? 'late_charged_until',
    'late_fee', case when v_late and not fe.metadata ? 'late_charged_until' then round(v_base * v_fee / 100, 2) else 0 end,
    'late_interest', case when v_late then round(v_base * v_rate / 100 / 30 * v_open_days, 2) else 0 end);
end $$;

create or replace function public.erp_receivable_late_preview(p_token text, p_entry_id uuid, p_date date)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record; fe public.financial_entries;
begin
  select * into v from private.resolve_temp_context(p_token);
  if v.user_id is null then return jsonb_build_object('ok', false, 'error', 'invalid_session'); end if;
  select * into fe from public.financial_entries where id = p_entry_id and tenant_id = v.tenant_id and entry_type = 'receivable';
  if fe.id is null then return jsonb_build_object('ok', false, 'error', 'financial_entry_not_found'); end if;
  return private.receivable_late_charges(fe, coalesce(p_date, private.pdv_business_date(now()))) || jsonb_build_object('ok', true);
end $$;

-- "amount" é tudo o que o cliente pagou. Primeiro cobre multa e juros; o resto abate a parcela.
-- O operador pode reduzir ou dispensar a multa e os juros sugeridos.
create or replace function public.erp_receivable_settle_late(p_token text, p_entry_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare
  v record; r jsonb; fe public.financial_entries; st public.financial_settlements; ba_type text;
  v_total numeric := round(coalesce(nullif(p_payload->>'amount', '')::numeric, 0), 2);
  v_fee numeric := round(coalesce(nullif(p_payload->>'late_fee', '')::numeric, 0), 2);
  v_interest numeric := round(coalesce(nullif(p_payload->>'late_interest', '')::numeric, 0), 2);
  v_charges numeric := v_fee + v_interest;
  v_at timestamptz := coalesce(nullif(p_payload->>'settled_at', '')::timestamptz, now());
  v_day date := private.pdv_business_date(v_at);
  v_id uuid := gen_random_uuid(); v_tx uuid;
begin
  select * into v from private.resolve_temp_context(p_token);
  if v.user_id is null then return jsonb_build_object('ok', false, 'error', 'invalid_session'); end if;
  if v_charges = 0 then return public.erp_term_receivable_settle(p_token, p_entry_id, p_payload); end if;
  if v_fee < 0 or v_interest < 0 then return jsonb_build_object('ok', false, 'error', 'invalid_late_charges'); end if;
  select * into fe from public.financial_entries where id = p_entry_id and tenant_id = v.tenant_id for update;
  if fe.id is null then return jsonb_build_object('ok', false, 'error', 'financial_entry_not_found'); end if;
  if v_day <= fe.due_date then return jsonb_build_object('ok', false, 'error', 'receivable_not_late'); end if;
  if v_total <= v_charges then return jsonb_build_object('ok', false, 'error', 'amount_below_late_charges', 'charges', v_charges); end if;

  r := public.erp_term_receivable_settle(p_token, p_entry_id, p_payload || jsonb_build_object('amount', v_total - v_charges));
  if not coalesce((r->>'ok')::boolean, false) then return r; end if;
  select * into st from public.financial_settlements where id = (r->>'settlement_id')::uuid;
  select account_type into ba_type from public.bank_accounts where id = st.bank_account_id;

  -- Multa e juros entram como recebimento próprio, na mesma conta: o estorno desfaz os dois.
  insert into public.financial_settlements (id, tenant_id, company_id, branch_id, financial_entry_id, amount, settled_at, payment_method, destination_type, bank_account_id, notes, metadata)
  values (v_id, st.tenant_id, st.company_id, st.branch_id, fe.id, v_charges, st.settled_at, st.payment_method, st.destination_type, st.bank_account_id,
    concat_ws(' · ', 'Multa e juros por atraso', st.notes), coalesce(st.metadata, '{}'::jsonb) || jsonb_build_object('late_fee', v_fee, 'late_interest', v_interest, 'principal_settlement_id', st.id));
  insert into public.bank_transactions (tenant_id, bank_account_id, transaction_date, description, amount, direction, reconciled, financial_entry_id, payment_method, origin_type, origin_id, notes)
  values (st.tenant_id, st.bank_account_id, st.settled_at::date, 'Multa e juros: ' || fe.description, v_charges, 'credit', coalesce(ba_type = 'internal_cash', false), fe.id, st.payment_method, 'financial_settlement', v_id,
    'Encargos por atraso do recebimento.') returning id into v_tx;
  update public.financial_settlements set bank_transaction_id = v_tx where id = v_id;
  -- Valor e pago sobem juntos: o saldo e o limite de crédito do cliente não mudam por causa dos encargos.
  update public.financial_entries set amount = amount + v_charges, paid_amount = paid_amount + v_charges,
    metadata = metadata || jsonb_build_object('late_charged_until', v_day,
      'late_fee_total', coalesce((metadata->>'late_fee_total')::numeric, 0) + v_fee,
      'late_interest_total', coalesce((metadata->>'late_interest_total')::numeric, 0) + v_interest)
   where id = fe.id;
  return r || jsonb_build_object('amount', v_total, 'late_fee', v_fee, 'late_interest', v_interest);
end $$;

-- 4) Juros do cartão na venda e na conferência do caixa -----------------------------------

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
  v_pay jsonb;
  v_interest numeric;
  v_card_interest numeric:=0;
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
  -- Juros do cartão pagos pelo cliente: ficam fora do total da venda (e da nota), como os do prazo.
  for v_pay in select * from jsonb_array_elements(coalesce(p_payload->'payments','[]'::jsonb)) loop
    v_interest:=round(coalesce(nullif(v_pay->>'interest_amount','')::numeric,0),2);
    if v_interest=0 then continue; end if;
    if v_pay->>'method' is distinct from 'credit_card' or v_interest<0 or v_interest>coalesce((v_pay->>'amount')::numeric,0) then raise exception 'invalid_card_interest'; end if;
    insert into private.sale_card_interest(tenant_id,sale_id,installments,principal,interest)
    values(v.tenant_id,v_sale,greatest(coalesce(nullif(v_pay->>'card_installments','')::int,1),1),(v_pay->>'amount')::numeric,v_interest);
    v_card_interest:=v_card_interest+v_interest;
  end loop;
  return r||jsonb_build_object('consumer_document',nullif(v_doc,''),'cash_session_id',v_cash,'card_interest',v_card_interest);
end $$;

create or replace function private.cash_conference_rows(p_cash_id uuid, p_snapshot jsonb)
returns table(method text, name text, expected numeric, cnt integer, sort_order integer)
language sql
stable
security definer
set search_path = public, private, extensions
as $$
  with actual as (
    select x->>'method' as method, round(coalesce((x->>'amount')::numeric, 0) + case when x->>'method' = 'credit_card' then coalesce((
             select sum(ci.interest) from private.sale_card_interest ci join public.sales s on s.id = ci.sale_id
              where s.cash_session_id = p_cash_id and s.status = 'completed'), 0) else 0 end, 2) as amount, coalesce((x->>'count')::int, 0) as cnt
      from jsonb_array_elements(coalesce(p_snapshot->'payments', '[]'::jsonb)) x
  ), configured as (
    select distinct on (spm.code) spm.code, spm.name, spm.sort_order
      from public.cash_sessions cs
      join public.pos_registers pr on pr.id = cs.pos_register_id
      join public.branches b on b.id = pr.branch_id
      join public.sales_payment_methods spm on spm.tenant_id = cs.tenant_id and spm.company_id = b.company_id and spm.active = true
     where cs.id = p_cash_id
     order by spm.code, spm.sort_order
  ), codes as (
    select 'cash'::text as code
    union select c.code from configured c where c.code <> 'term_sale'
    union select a.method from actual a
  )
  select k.code,
         coalesce(c.name, case k.code
           when 'cash' then 'Dinheiro' when 'pix' then 'PIX' when 'debit_card' then 'Cartão de débito'
           when 'credit_card' then 'Cartão de crédito' when 'voucher' then 'Voucher' when 'store_credit' then 'Crédito da loja'
           when 'store_credit_voucher' then 'Vale Crédito' when 'term_sale' then 'Venda a prazo' when 'other' then 'Outros'
           else initcap(replace(k.code, '_', ' ')) end),
         case when k.code = 'cash' then round(coalesce((p_snapshot->>'expected_cash')::numeric, 0), 2) else coalesce(a.amount, 0) end,
         coalesce(a.cnt, 0),
         case k.code when 'cash' then -1 when 'term_sale' then 100000 else coalesce(c.sort_order, 999) end
    from codes k
    left join configured c on c.code = k.code
    left join actual a on a.method = k.code
$$;

revoke all on function public.erp_sales_fees_get(text) from public;
revoke all on function public.erp_card_interest_mode_set(text, boolean) from public;
revoke all on function public.erp_payment_term_save_v2(text, jsonb) from public;
revoke all on function public.erp_receivable_late_preview(text, uuid, date) from public;
revoke all on function public.erp_receivable_settle_late(text, uuid, jsonb) from public;
grant execute on function public.erp_sales_fees_get(text) to anon, authenticated, service_role;
grant execute on function public.erp_card_interest_mode_set(text, boolean) to anon, authenticated, service_role;
grant execute on function public.erp_payment_term_save_v2(text, jsonb) to anon, authenticated, service_role;
grant execute on function public.erp_receivable_late_preview(text, uuid, date) to anon, authenticated, service_role;
grant execute on function public.erp_receivable_settle_late(text, uuid, jsonb) to anon, authenticated, service_role;
