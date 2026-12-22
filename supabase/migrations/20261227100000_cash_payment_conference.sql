-- Fechamento de caixa no ThorGestão com conferência por forma de pagamento.
-- O resultado fica em cash_session_audit.snapshot->'counted_payments', o mesmo lugar usado pelo PDV Desktop.
-- Na web, a linha "cash" é a gaveta inteira: fundo + vendas em dinheiro + entradas - saídas.

create or replace function private.cash_conference_rows(p_cash_id uuid, p_snapshot jsonb)
returns table(method text, name text, expected numeric, cnt integer, sort_order integer)
language sql
stable
security definer
set search_path = public, private, extensions
as $$
  with actual as (
    select x->>'method' as method, round(coalesce((x->>'amount')::numeric, 0), 2) as amount, coalesce((x->>'count')::int, 0) as cnt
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

-- Caixa aberto a conferir: o informado ou, sem ele, o do próprio operador.
create or replace function private.cash_conference_target(p_user uuid, p_tenant uuid, p_branch uuid, p_cash_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public, private, extensions
as $$
  select cs.id from public.cash_sessions cs
   where cs.tenant_id = p_tenant and cs.status = 'open'
     and case when p_cash_id is not null then cs.id = p_cash_id
              else cs.staff_user_id = private.resolve_temp_staff_user(p_user, p_tenant, p_branch) end
   order by cs.opened_at desc limit 1
$$;

create or replace function public.erp_cash_conference(p_token text, p_cash_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions
as $$
declare
  v record;
  v_id uuid;
  v_snap jsonb;
  v_session jsonb;
  v_rows jsonb;
begin
  select * into v from private.resolve_temp_context(p_token);
  if v.user_id is null then return jsonb_build_object('ok', false, 'error', 'invalid_session'); end if;
  v_id := private.cash_conference_target(v.user_id, v.tenant_id, v.branch_id, p_cash_id);
  if v_id is null then return jsonb_build_object('ok', false, 'error', 'cash_not_open'); end if;

  v_snap := private.cash_closure_snapshot(v_id, now());
  select jsonb_build_object('id', cs.id, 'pos', pr.name, 'branch', b.name, 'operator', su.name, 'opened_at', cs.opened_at, 'business_date', cs.business_date)
    into v_session
    from public.cash_sessions cs
    join public.pos_registers pr on pr.id = cs.pos_register_id
    join public.branches b on b.id = pr.branch_id
    left join public.staff_users su on su.id = cs.staff_user_id
   where cs.id = v_id;
  select jsonb_agg(jsonb_build_object('method', r.method, 'name', r.name, 'expected', r.expected, 'count', r.cnt) order by r.sort_order, r.name)
    into v_rows from private.cash_conference_rows(v_id, v_snap) r;

  return jsonb_build_object('ok', true, 'session', v_session, 'payments', coalesce(v_rows, '[]'::jsonb),
    'drawer', jsonb_build_object(
      'opening', coalesce((v_snap->>'opening_amount')::numeric, 0), 'sales', coalesce((v_snap->>'cash_received')::numeric, 0),
      'supply', coalesce((v_snap->>'supply')::numeric, 0), 'receivable', coalesce((v_snap->>'receivable_received')::numeric, 0),
      'withdrawal', coalesce((v_snap->>'withdrawal')::numeric, 0), 'expense', coalesce((v_snap->>'expense')::numeric, 0),
      'refund', coalesce((v_snap->>'refund')::numeric, 0)),
    'sales_count', coalesce((v_snap->>'sales_count')::int, 0), 'sales_total', coalesce((v_snap->>'sales_total')::numeric, 0));
end;
$$;

-- p_counted: [{"method","counted","expected"}]. "expected" é o valor que estava na tela: se mudou, nada é fechado.
create or replace function public.erp_cash_conference_close(p_token text, p_cash_id uuid, p_counted jsonb, p_notes text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions
as $$
declare
  v record;
  r record;
  v_id uuid;
  v_item jsonb;
  v_counted numeric;
  v_cash numeric;
  v_expected numeric;
  v_result jsonb;
  v_rows jsonb := '[]'::jsonb;
  v_other numeric := 0;
begin
  select * into v from private.resolve_temp_context(p_token);
  if v.user_id is null then return jsonb_build_object('ok', false, 'error', 'invalid_session'); end if;
  if jsonb_typeof(p_counted) is distinct from 'array' then return jsonb_build_object('ok', false, 'error', 'cash_count_required', 'method', 'cash'); end if;
  v_id := private.cash_conference_target(v.user_id, v.tenant_id, v.branch_id, p_cash_id);
  if v_id is null then return jsonb_build_object('ok', false, 'error', 'cash_not_open'); end if;
  perform 1 from public.cash_sessions where id = v_id and status = 'open' for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'cash_not_open'); end if;

  if exists (select 1 from jsonb_array_elements(p_counted) x group by x->>'method' having count(*) > 1) then
    return jsonb_build_object('ok', false, 'error', 'invalid_cash_count');
  end if;

  for r in select * from private.cash_conference_rows(v_id, private.cash_closure_snapshot(v_id, clock_timestamp())) order by 5, 2 loop
    -- Venda a prazo não é recebimento: vai para Contas a Receber e não se conta no caixa.
    continue when r.method = 'term_sale';
    select x into v_item from jsonb_array_elements(p_counted) x where x->>'method' = r.method;
    if v_item is null or jsonb_typeof(v_item->'counted') is distinct from 'number' then
      if r.method = 'cash' or r.expected <> 0 then
        return jsonb_build_object('ok', false, 'error', 'cash_count_required', 'method', r.method, 'name', r.name);
      end if;
      continue;
    end if;
    v_counted := round((v_item->>'counted')::numeric, 2);
    if v_counted < 0 then return jsonb_build_object('ok', false, 'error', 'invalid_cash_count', 'method', r.method, 'name', r.name); end if;
    if jsonb_typeof(v_item->'expected') = 'number' and round((v_item->>'expected')::numeric, 2) <> r.expected then
      return jsonb_build_object('ok', false, 'error', 'cash_changed', 'method', r.method, 'name', r.name);
    end if;
    if r.method = 'cash' then v_cash := v_counted; else v_other := v_other + v_counted - r.expected; end if;
    v_rows := v_rows || jsonb_build_object('method', r.method, 'name', r.name, 'expected', r.expected, 'counted', v_counted, 'difference', v_counted - r.expected);
  end loop;

  v_result := public.erp_cash_management_close(p_token, v_id, v_cash, nullif(btrim(coalesce(p_notes, '')), ''));
  if not coalesce((v_result->>'ok')::boolean, false) then return v_result; end if;
  v_expected := (v_result->>'expected')::numeric;

  update public.cash_session_audit a
     set snapshot = coalesce(a.snapshot, '{}'::jsonb) || jsonb_build_object('counted_payments', v_rows, 'conference_source', 'management', 'other_difference', v_other)
   where a.id = (select x.id from public.cash_session_audit x where x.cash_session_id = v_id and x.action = 'management_close' order by x.created_at desc, x.new_closed_at desc limit 1);

  return v_result || jsonb_build_object('cash_id', v_id, 'counted_payments', v_rows, 'difference', v_cash - v_expected, 'other_difference', v_other);
end;
$$;

-- "Corrigir valor" muda o dinheiro contado; a linha Dinheiro da conferência acompanha.
create or replace function private.cash_conference_follow_correction()
returns trigger
language plpgsql
security definer
set search_path = public, private, extensions
as $$
begin
  if new.action = 'management_correct' and new.new_closing_amount is not null
     and new.snapshot->>'conference_source' = 'management' and jsonb_typeof(new.snapshot->'counted_payments') = 'array' then
    new.snapshot := jsonb_set(new.snapshot, '{counted_payments}', (
      select coalesce(jsonb_agg(case when x->>'method' = 'cash'
        then x || jsonb_build_object('counted', new.new_closing_amount, 'difference', new.new_closing_amount - (x->>'expected')::numeric)
        else x end order by o), '[]'::jsonb)
      from jsonb_array_elements(new.snapshot->'counted_payments') with ordinality t(x, o)));
  end if;
  return new;
end;
$$;

-- O nome vem depois de trg_cash_session_audit_fill_snapshot: os gatilhos rodam em ordem alfabética.
drop trigger if exists trg_cash_session_audit_follow_correction on public.cash_session_audit;
create trigger trg_cash_session_audit_follow_correction
before insert on public.cash_session_audit
for each row execute function private.cash_conference_follow_correction();

revoke all on function private.cash_conference_rows(uuid, jsonb) from public;
revoke all on function private.cash_conference_target(uuid, uuid, uuid, uuid) from public;
revoke all on function public.erp_cash_conference(text, uuid) from public;
revoke all on function public.erp_cash_conference_close(text, uuid, jsonb, text) from public;
grant execute on function public.erp_cash_conference(text, uuid) to anon, authenticated, service_role;
grant execute on function public.erp_cash_conference_close(text, uuid, jsonb, text) to anon, authenticated, service_role;
notify pgrst, 'reload schema';
