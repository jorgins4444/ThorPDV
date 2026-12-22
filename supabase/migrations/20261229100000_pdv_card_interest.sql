-- Juros do cartão no ThorPDV Desktop, com a mesma regra da venda web:
--   * o caixa recebe se os juros são cobrados do cliente;
--   * os juros vêm no metadata do pagamento e ficam em private.sale_card_interest, fora do total da venda e da nota;
--   * a prévia do fechamento soma os juros ao esperado em cartão de crédito.
-- Depende de 20261228100000_payment_interest_and_late_fees.sql.

create or replace function public.pdv_sales_fees(p_device_token text)
returns jsonb language plpgsql stable security definer set search_path = public, private, extensions as $$
declare v record;
begin
  select * into v from private.resolve_pdv_device(p_device_token);
  if v.device_id is null then return jsonb_build_object('ok', false, 'error', 'invalid_device'); end if;
  return jsonb_build_object('ok', true, 'card_interest_to_customer',
    coalesce((select f.card_interest_to_customer from private.sales_fee_settings f where f.company_id = v.company_id and f.tenant_id = v.tenant_id), false));
end $$;

-- p_sales: [{"id": "<evento da venda>", "payments": [...]}]. Reenviar o mesmo evento não duplica os juros.
create or replace function public.pdv_sale_card_interest_save(p_device_token text, p_sales jsonb)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record; e jsonb; p jsonb; v_sale uuid; v_amount numeric; v_interest numeric; v_saved integer := 0;
begin
  select * into v from private.resolve_pdv_device(p_device_token);
  if v.device_id is null then return jsonb_build_object('ok', false, 'error', 'invalid_device'); end if;
  if jsonb_typeof(p_sales) is distinct from 'array' or jsonb_array_length(p_sales) > 100 then return jsonb_build_object('ok', false, 'error', 'invalid_sales'); end if;
  for e in select * from jsonb_array_elements(p_sales) loop
    if jsonb_typeof(e->'payments') is distinct from 'array' then continue; end if;
    v_sale := null;
    select s.id into v_sale from public.sales s
     where s.tenant_id = v.tenant_id and s.pdv_device_id = v.device_id and s.client_event_id::text = lower(e->>'id') for update;
    if v_sale is null or exists (select 1 from private.sale_card_interest i where i.sale_id = v_sale) then continue; end if;
    for p in select * from jsonb_array_elements(e->'payments') loop
      if p->>'method' is distinct from 'credit_card'
         or coalesce(p->>'amount', '') !~ '^[0-9]{1,11}([.][0-9]+)?$'
         or coalesce(p#>>'{metadata,interest_amount}', '') !~ '^[0-9]{1,11}([.][0-9]+)?$' then continue; end if;
      v_amount := round((p->>'amount')::numeric, 2);
      v_interest := round((p#>>'{metadata,interest_amount}')::numeric, 2);
      if v_interest <= 0 or v_interest > v_amount then continue; end if;
      insert into private.sale_card_interest(tenant_id, sale_id, installments, principal, interest)
      values (v.tenant_id, v_sale,
        case when p#>>'{metadata,card_installments}' ~ '^[1-9][0-9]?$' then (p#>>'{metadata,card_installments}')::integer else 1 end, v_amount, v_interest);
      v_saved := v_saved + 1;
    end loop;
  end loop;
  return jsonb_build_object('ok', true, 'saved', v_saved);
end $$;

create or replace function public.pdv_cash_card_interest(p_device_token text, p_cash_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public, private, extensions as $$
declare v record;
begin
  select * into v from private.resolve_pdv_device(p_device_token);
  if v.device_id is null then return jsonb_build_object('ok', false, 'error', 'invalid_device'); end if;
  return jsonb_build_object('ok', true, 'interest', coalesce((
    select sum(i.interest) from private.sale_card_interest i
      join public.sales s on s.id = i.sale_id
      join public.cash_sessions cs on cs.id = s.cash_session_id
     where cs.id = p_cash_id and cs.tenant_id = v.tenant_id and cs.pos_register_id = v.pos_register_id and s.status <> 'cancelled'), 0));
end $$;

revoke all on function public.pdv_sales_fees(text) from public;
revoke all on function public.pdv_sale_card_interest_save(text, jsonb) from public;
revoke all on function public.pdv_cash_card_interest(text, uuid) from public;
grant execute on function public.pdv_sales_fees(text) to anon, authenticated, service_role;
grant execute on function public.pdv_sale_card_interest_save(text, jsonb) to anon, authenticated, service_role;
grant execute on function public.pdv_cash_card_interest(text, uuid) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
