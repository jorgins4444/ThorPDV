-- Autoatendimento: cada totem vende com NFC-e ou sem nota. E Fiscal > Caixas x Série passa a listar os mesmos terminais de Caixas e PDVs.
-- Depende de 20261231120000_self_service_own_cash.sql. Pode ser aplicada mais de uma vez.
-- Nada muda na venda até alguém ligar a NFC-e em Autoatendimento > Pagamentos.

alter table private.self_service_kiosks add column if not exists fiscal boolean not null default false;
alter table private.self_service_orders add column if not exists fiscal boolean not null default false;

-- 1) Terminal, série e sessão do totem ---------------------------------------------------

-- Série de NFC-e do terminal do totem. Nulo: sem série, e o totem fiscal não vende.
create or replace function private.kiosk_series(k private.self_service_kiosks)
returns uuid language sql stable security definer set search_path = public, private as $$
  select fs.id from public.fiscal_pos_series m join public.fiscal_series fs on fs.id=m.fiscal_series_id
   where m.tenant_id=k.tenant_id and m.pos_register_id=k.pos_register_id and m.in_use and fs.active and fs.document_type='nfce' and fs.branch_id=k.branch_id limit 1
$$;

create or replace function private.kiosk_can_sell(k private.self_service_kiosks)
returns boolean language sql stable security definer set search_path = public, private as $$
  select private.kiosk_cash_ready(k) and (not k.fiscal or private.kiosk_series(k) is not null)
$$;

-- Cria em Caixas e PDVs o terminal do totem que ainda não tem um: a série é ligada antes da primeira abertura do caixa.
create or replace function private.kiosk_registers(p_token text,p_tenant uuid)
returns void language plpgsql security definer set search_path = public, private as $$
declare k private.self_service_kiosks; v_code text; v_pos uuid;
begin
  if not exists(select 1 from private.self_service_kiosks x where x.tenant_id=p_tenant and x.active and x.pos_register_id is null) then return; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_tenant::text||':kiosk_registers',0));
  for k in select x.* from private.self_service_kiosks x where x.tenant_id=p_tenant and x.active and x.pos_register_id is null order by x.created_at loop
    begin
      v_code:=private.self_service_kiosk_code(k.number); v_pos:=null;
      select p.id into v_pos from public.pos_registers p where p.tenant_id=k.tenant_id and p.branch_id=k.branch_id and p.code=v_code limit 1;
      if v_pos is null then
        perform public.erp_save(p_token,'pos_registers',jsonb_build_object('name','Totem '||k.name,'code',v_code,'branch_id',k.branch_id,'active',true));
        select p.id into v_pos from public.pos_registers p where p.tenant_id=k.tenant_id and p.branch_id=k.branch_id and p.code=v_code limit 1;
      end if;
      if v_pos is not null then update private.self_service_kiosks set pos_register_id=v_pos where id=k.id; end if;
    exception when others then raise warning '[autoatendimento] terminal do totem % não foi criado: %',k.id,sqlerrm;
    end;
  end loop;
end $$;

-- Sessão de quem abriu o caixa do totem. Só existe dentro da transação que a cria: nunca sai do banco.
create or replace function private.kiosk_session_start(k private.self_service_kiosks)
returns text language plpgsql security definer set search_path = public, private, extensions as $$
declare v_token text:=encode(extensions.gen_random_bytes(32),'hex');
begin
  insert into private.temp_sessions(token_hash,user_id,expires_at)
  values(encode(extensions.digest(v_token,'sha256'),'hex'),k.cash_user_id,now()+interval '1 minute');
  return v_token;
end $$;

create or replace function private.kiosk_session_end(p_token text)
returns void language sql security definer set search_path = public, private, extensions as $$
  delete from private.temp_sessions where token_hash=encode(extensions.digest(p_token,'sha256'),'hex')
$$;

-- 2) Caixas x Série: uma lista só --------------------------------------------------------

-- Todos os terminais de Caixas e PDVs, de todas as filiais, com a série de NFC-e de cada um.
create or replace function public.erp_fiscal_terminals(p_token text)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record;
begin
  select * into v from private.resolve_temp_context(p_token);
  if v.user_id is null then return jsonb_build_object('ok',false,'error','invalid_session'); end if;
  if private.license_module_enabled(v.tenant_id,'self_service') then perform private.kiosk_registers(p_token,v.tenant_id); end if;
  return jsonb_build_object('ok',true,'branch_id',v.branch_id,
    'terminals',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'code',p.code,'active',p.active,'branch_id',p.branch_id,'branch',b.name,'series_id',m.fiscal_series_id,
        'kiosk',k.id is not null,'kiosk_fiscal',coalesce(k.fiscal and k.active,false)) order by b.name,p.name)
      from public.pos_registers p join public.branches b on b.id=p.branch_id
      left join lateral (select x.fiscal_series_id from public.fiscal_pos_series x where x.tenant_id=p.tenant_id and x.pos_register_id=p.id and x.in_use order by x.updated_at desc limit 1) m on true
      left join lateral (select y.id,y.fiscal,y.active from private.self_service_kiosks y where y.tenant_id=p.tenant_id and y.pos_register_id=p.id order by y.active desc limit 1) k on true
      where p.tenant_id=v.tenant_id),'[]'::jsonb),
    'series',coalesce((select jsonb_agg(jsonb_build_object('id',fs.id,'series',fs.series,'label',fs.label,'branch_id',fs.branch_id,'active',fs.active) order by fs.series)
      from public.fiscal_series fs where fs.tenant_id=v.tenant_id and fs.document_type='nfce'),'[]'::jsonb));
end $$;

-- Liga o terminal a uma série, ou desliga com série nula. O número do caixa vem do próprio cadastro do terminal.
create or replace function public.erp_fiscal_terminal_series_set(p_token text,p_terminal uuid,p_series uuid)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record; pr public.pos_registers; fs public.fiscal_series; v_cash text; v_map uuid;
begin
  select * into v from private.resolve_temp_context(p_token);
  if v.user_id is null then return jsonb_build_object('ok',false,'error','invalid_session'); end if;
  select * into pr from public.pos_registers where id=p_terminal and tenant_id=v.tenant_id;
  if pr.id is null then return jsonb_build_object('ok',false,'error','cash_register_not_found'); end if;
  if p_series is null then
    update public.fiscal_pos_series set in_use=false,updated_at=now() where tenant_id=v.tenant_id and pos_register_id=pr.id and in_use;
    return jsonb_build_object('ok',true);
  end if;
  if not coalesce(pr.active,true) then return jsonb_build_object('ok',false,'error','cash_register_inactive'); end if;
  select * into fs from public.fiscal_series x where x.id=p_series and x.tenant_id=v.tenant_id and x.branch_id=pr.branch_id and x.document_type='nfce' and x.active;
  if fs.id is null then return jsonb_build_object('ok',false,'error','nfce_series_not_found'); end if;
  if exists(select 1 from public.fiscal_pos_series m where m.tenant_id=v.tenant_id and m.in_use and m.fiscal_series_id=fs.id and m.pos_register_id<>pr.id) then
    return jsonb_build_object('ok',false,'error','fiscal_series_already_in_use');
  end if;
  v_cash:=coalesce(nullif(trim(pr.code),''),pr.name);
  if exists(select 1 from public.fiscal_pos_series m where m.tenant_id=v.tenant_id and m.branch_id=pr.branch_id and m.in_use and m.cash_number=v_cash and m.pos_register_id<>pr.id) then
    v_cash:=v_cash||'-'||left(pr.id::text,8);
  end if;
  select m.id into v_map from public.fiscal_pos_series m where m.tenant_id=v.tenant_id and m.pos_register_id=pr.id and m.in_use limit 1;
  if v_map is null then
    insert into public.fiscal_pos_series(tenant_id,company_id,branch_id,pos_register_id,fiscal_series_id,cash_number,in_use)
    values(v.tenant_id,fs.company_id,pr.branch_id,pr.id,fs.id,v_cash,true);
  else
    update public.fiscal_pos_series set fiscal_series_id=fs.id,cash_number=v_cash,updated_at=now() where id=v_map;
  end if;
  return jsonb_build_object('ok',true,'series',fs.series);
exception when unique_violation then return jsonb_build_object('ok',false,'error','fiscal_series_already_in_use');
end $$;

-- 3) Totem fiscal ou não fiscal ----------------------------------------------------------

create or replace function public.erp_self_service_kiosk_fiscal(p_token text,p_kiosk uuid,p_fiscal boolean)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record; k private.self_service_kiosks;
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  select * into k from private.self_service_kiosks where id=p_kiosk and tenant_id=v.tenant_id;
  if k.id is null then return jsonb_build_object('ok',false,'error','kiosk_not_found'); end if;
  if coalesce(p_fiscal,false) then
    if private.kiosk_series(k) is null then return jsonb_build_object('ok',false,'error','kiosk_series_missing'); end if;
    if not exists(select 1 from private.fiscal_certificates c where c.tenant_id=k.tenant_id and c.company_id=k.company_id and (c.valid_to is null or c.valid_to>now())) then
      return jsonb_build_object('ok',false,'error','fiscal_certificate_missing');
    end if;
  end if;
  update private.self_service_kiosks set fiscal=coalesce(p_fiscal,false) where id=k.id;
  return jsonb_build_object('ok',true);
end $$;

-- Vendas do totem que deviam ter NFC-e e ainda não têm. A tela oferece emitir de novo.
create or replace function private.kiosk_nfce_pending(k private.self_service_kiosks)
returns jsonb language sql stable security definer set search_path = public, private as $$
  select coalesce(jsonb_agg(jsonb_build_object('order_id',q.id,'sale_number',q.number,'total',q.total,'created_at',q.created_at,'status',q.status,'reason',q.reason) order by q.created_at desc),'[]'::jsonb)
    from (select o.id,s.number,o.total,o.created_at,d.status,coalesce(d.rejection_message,d.last_error_message) reason
            from private.self_service_orders o join public.sales s on s.id=o.sale_id and s.status='completed'
            left join lateral (select f.status,f.rejection_message,f.last_error_message,f.updated_at from public.fiscal_documents f where f.sale_id=o.sale_id and f.document_type='nfce' order by f.created_at desc limit 1) d on true
           where o.kiosk_id=k.id and o.fiscal and o.status='paid' and o.created_at>now()-interval '60 days' and o.created_at<now()-interval '90 seconds'
             and coalesce(d.status,'') not in ('authorized','cancelled') and not (coalesce(d.status,'')='processing' and d.updated_at>now()-interval '2 minutes')
           order by o.created_at desc limit 50) q
$$;

-- Prepara a NFC-e da venda do totem uma vez só. Chamado de novo, devolve o mesmo documento, com o mesmo número.
create or replace function private.kiosk_nfce(p_order uuid,p_token text)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare o private.self_service_orders; k private.self_service_kiosks; d record; r jsonb; v_series uuid;
begin
  select * into o from private.self_service_orders where id=p_order for update;
  if o.id is null or not o.fiscal or o.sale_id is null then return jsonb_build_object('ok',false,'error','nfce_not_required'); end if;
  if not exists(select 1 from public.sales s where s.id=o.sale_id and s.status='completed') then return jsonb_build_object('ok',false,'error','sale_not_completed'); end if;
  select f.id,f.status into d from public.fiscal_documents f where f.sale_id=o.sale_id and f.document_type='nfce' order by f.created_at desc limit 1;
  if d.status='cancelled' then return jsonb_build_object('ok',false,'error','nfce_cancelled'); end if;
  if d.id is not null then return jsonb_build_object('ok',true,'document_id',d.id,'status',d.status,'ready',true); end if;
  select * into k from private.self_service_kiosks where id=o.kiosk_id;
  v_series:=private.kiosk_series(k);
  if v_series is null then return jsonb_build_object('ok',false,'error','kiosk_series_missing'); end if;
  r:=public.erp_fiscal_prepare_v2(p_token,o.sale_id,'nfce',v_series);
  if not coalesce((r->>'ok')::boolean,false) then return jsonb_build_object('ok',false,'error',coalesce(r->>'error','nfce_prepare_failed')); end if;
  return jsonb_build_object('ok',true,'document_id',r->>'id','status','draft','ready',coalesce((r->>'ready_to_send')::boolean,true),'validation_errors',r->'validation_errors');
end $$;

create or replace function public.kiosk_nfce_prepare(p_kiosk text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare k private.self_service_kiosks; v_order uuid; v_token text; r jsonb;
begin
  k:=private.kiosk_from_token(p_kiosk);
  if k.id is null then return jsonb_build_object('ok',false,'error','kiosk_not_found'); end if;
  select o.id into v_order from private.self_service_orders o where o.kiosk_id=k.id and o.request_id=p_request_id and o.created_at>now()-interval '30 minutes';
  if v_order is null then return jsonb_build_object('ok',false,'error','sale_not_found'); end if;
  begin
    v_token:=private.kiosk_session_start(k);
    r:=private.kiosk_nfce(v_order,v_token);
    perform private.kiosk_session_end(v_token);
  exception when others then
    raise warning '[autoatendimento] NFC-e não preparada no totem %: %',k.id,sqlerrm;
    return jsonb_build_object('ok',false,'error','nfce_prepare_failed');
  end;
  -- O totem mostra só que a nota ficou pendente. O motivo aparece para o lojista.
  return r-'validation_errors';
end $$;

create or replace function public.erp_self_service_nfce(p_token text,p_order uuid)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record;
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  if not exists(select 1 from private.self_service_orders o where o.id=p_order and o.tenant_id=v.tenant_id) then return jsonb_build_object('ok',false,'error','sale_not_found'); end if;
  return private.kiosk_nfce(p_order,p_token);
end $$;

-- 4) O emissor de NFC-e aceita o totem ---------------------------------------------------

-- As funções atuais ficam como estão, só mudam de nome. Na frente delas, a chave do totem vale apenas para as notas dele.
do $$ begin
  if to_regprocedure('private.thorfiscal_claim_document_base(text,text,uuid)') is null then
    alter function public.thorfiscal_claim_document(text,text,uuid) rename to thorfiscal_claim_document_base;
    alter function public.thorfiscal_claim_document_base(text,text,uuid) set schema private;
  end if;
  if to_regprocedure('private.fiscal_document_delivery_base(text,text,uuid)') is null then
    alter function public.fiscal_document_delivery(text,text,uuid) rename to fiscal_document_delivery_base;
    alter function public.fiscal_document_delivery_base(text,text,uuid) set schema private;
  end if;
end $$;

create or replace function private.kiosk_owns_nfce(k private.self_service_kiosks,p_document uuid)
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists(select 1 from public.fiscal_documents f join private.self_service_orders o on o.sale_id=f.sale_id
                 where f.id=p_document and f.tenant_id=k.tenant_id and f.document_type='nfce' and o.kiosk_id=k.id and o.fiscal and o.created_at>now()-interval '30 minutes')
$$;

create or replace function public.thorfiscal_claim_document(p_access_token text,p_access_kind text,p_document_id uuid)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare k private.self_service_kiosks; v_token text; r jsonb;
begin
  if p_access_kind='session' then k:=private.kiosk_from_token(p_access_token); end if;
  if k.id is null then return private.thorfiscal_claim_document_base(p_access_token,p_access_kind,p_document_id); end if;
  if not private.kiosk_owns_nfce(k,p_document_id) then return jsonb_build_object('ok',false,'error','document_not_found'); end if;
  v_token:=private.kiosk_session_start(k);
  r:=private.thorfiscal_claim_document_base(v_token,'session',p_document_id);
  perform private.kiosk_session_end(v_token);
  return r;
end $$;

create or replace function public.fiscal_document_delivery(p_access_token text,p_access_kind text,p_document uuid)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare k private.self_service_kiosks; v_token text; r jsonb;
begin
  if p_access_kind='session' then k:=private.kiosk_from_token(p_access_token); end if;
  if k.id is null then return private.fiscal_document_delivery_base(p_access_token,p_access_kind,p_document); end if;
  if not private.kiosk_owns_nfce(k,p_document) then return jsonb_build_object('ok',false,'error','document_not_found'); end if;
  v_token:=private.kiosk_session_start(k);
  r:=private.fiscal_document_delivery_base(v_token,'session',p_document);
  perform private.kiosk_session_end(v_token);
  return r-'xml';
end $$;

-- 5) Caixa, catálogo e venda do totem com a escolha fiscal --------------------------------

create or replace function public.erp_self_service_cash(p_token text)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare v record; k private.self_service_kiosks; v_rows jsonb:='[]'::jsonb; v_open jsonb; v_closed jsonb; v_today date:=private.pdv_business_date(now());
begin
  select * into v from private.self_service_context(p_token);
  if v.error is not null then return jsonb_build_object('ok',false,'error',v.error); end if;
  perform private.kiosk_registers(p_token,v.tenant_id);
  for k in select x.* from private.self_service_kiosks x where x.tenant_id=v.tenant_id order by x.created_at loop
    if (private.kiosk_cash_last(k)).business_date<v_today and private.kiosk_cash_ready(k) then
      perform pg_advisory_xact_lock(hashtextextended(k.branch_id::text||':self_service',0));
      perform private.kiosk_cash_today(k);
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'business_date',c.business_date,'today',c.business_date>=v_today,'opened_at',c.opened_at,'opening',c.opening_amount,
        'sales_count',c.snap->'sales_count','sales_total',c.snap->'sales_total','expected_cash',c.snap->'expected_cash','payments',c.snap->'payments') order by c.business_date desc,c.opened_at desc),'[]'::jsonb)
      into v_open from (select cs.*,private.cash_closure_snapshot(cs.id,now()) snap from public.cash_sessions cs
        where cs.tenant_id=k.tenant_id and cs.pos_register_id=k.pos_register_id and cs.staff_user_id is null and cs.status='open') c;
    select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'business_date',c.business_date,'opened_at',c.opened_at,'closed_at',c.closed_at,
        'sales_count',c.snap->'sales_count','sales_total',c.snap->'sales_total') order by c.closed_at desc),'[]'::jsonb)
      into v_closed from (select cs.*,private.cash_closure_snapshot(cs.id,cs.closed_at) snap from public.cash_sessions cs
        where cs.tenant_id=k.tenant_id and cs.pos_register_id=k.pos_register_id and cs.staff_user_id is null and cs.status='closed' order by cs.closed_at desc limit 7) c;
    continue when not k.active and v_open='[]'::jsonb;
    v_rows:=v_rows||jsonb_build_object('id',k.id,'name',k.name,'code',private.self_service_kiosk_code(k.number),'active',k.active,
      'branch',(select b.name from public.branches b where b.id=k.branch_id),'same_branch',k.branch_id=v.branch_id,
      'ready',private.kiosk_can_sell(k),'cash_ready',private.kiosk_cash_ready(k),'fiscal',k.fiscal,
      'series',(select fs.series::text from public.fiscal_series fs where fs.id=private.kiosk_series(k)),'pending',private.kiosk_nfce_pending(k),'open',v_open,'closed',v_closed);
  end loop;
  return jsonb_build_object('ok',true,'kiosks',v_rows);
end $$;

create or replace function public.kiosk_catalog(p_kiosk text,p_after uuid default null)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare k private.self_service_kiosks; r jsonb;
begin
  k:=private.kiosk_from_token(p_kiosk);
  if k.id is null then return jsonb_build_object('ok',false,'error','kiosk_not_found'); end if;
  if not private.license_module_enabled(k.tenant_id,'self_service') then return jsonb_build_object('ok',false,'error','module_disabled'); end if;
  if k.blocked then return jsonb_build_object('ok',false,'error','kiosk_blocked'); end if;
  r:=private.totem_products(k.tenant_id,k.company_id,k.branch_id,true,p_after,300);
  if p_after is null then
    update private.self_service_kiosks set last_seen_at=now() where id=k.id;
    r:=r||jsonb_build_object('direct',true,'cash_open',private.kiosk_can_sell(k),'fiscal',k.fiscal,'split',true,'split_max',3,'kiosk',k.name,'categories',private.self_service_categories_json(k.tenant_id,true),
      'has_pin',exists(select 1 from private.self_service_pins x where x.tenant_id=k.tenant_id),'methods',private.self_service_methods(k.tenant_id,k.company_id),
      'settings',(select to_jsonb(s)-'tenant_id'-'methods'-'updated_at' from private.self_service_settings s where s.tenant_id=k.tenant_id));
  end if;
  return r-'price_table_id';
end $$;

create or replace function public.kiosk_order_create(p_kiosk text,p_request_id uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, private, extensions as $$
declare
  k private.self_service_kiosks; o private.self_service_orders; it record; p public.products; v_table uuid; v_price numeric; v_stock numeric;
  v_total numeric:=0; v_lines jsonb:='[]'::jsonb; v_day date:=private.pdv_business_date(now()); v_number integer; v_method text:=coalesce(p_payload->>'payment_method','');
  v_cash uuid; v_pays jsonb; v_sale uuid; v_sale_number bigint; v_token text; v_user record; r jsonb; v_code text;
  v_split jsonb:=nullif(p_payload->'payments','null'::jsonb);
  v_doc text:=nullif(private.br_digits(p_payload->>'consumer_document'),''); v_name text:=nullif(left(trim(coalesce(p_payload->>'customer_name','')),60),'');
begin
  k:=private.kiosk_from_token(p_kiosk);
  if k.id is null then return jsonb_build_object('ok',false,'error','kiosk_not_found'); end if;
  if not private.license_module_enabled(k.tenant_id,'self_service') then return jsonb_build_object('ok',false,'error','module_disabled'); end if;
  if k.blocked then return jsonb_build_object('ok',false,'error','kiosk_blocked'); end if;
  if p_request_id is null then return jsonb_build_object('ok',false,'error','request_id_required'); end if;

  -- A trava da filial numera os pedidos do dia e segura o reenvio do mesmo pedido.
  perform pg_advisory_xact_lock(hashtextextended(k.branch_id::text||':self_service',0));
  select * into o from private.self_service_orders where tenant_id=k.tenant_id and request_id=p_request_id;
  if found then return jsonb_build_object('ok',true,'number',o.number,'total',o.total,'items',o.items,'sale_number',(select s.number from public.sales s where s.id=o.sale_id),'fiscal',o.fiscal,'idempotent',true); end if;

  if not private.kiosk_cash_ready(k) then return jsonb_build_object('ok',false,'error','kiosk_cash_closed'); end if;
  if k.fiscal and private.kiosk_series(k) is null then return jsonb_build_object('ok',false,'error','kiosk_series_missing'); end if;
  if p_payload ? 'discount' or p_payload ? 'term' then return jsonb_build_object('ok',false,'error','not_allowed_in_self_service'); end if;
  if v_split is not null then
    if jsonb_typeof(v_split)<>'array' or jsonb_array_length(v_split) not between 2 and 3
       or exists(select 1 from jsonb_array_elements(v_split) x where jsonb_typeof(x)<>'object' or coalesce(x->>'method','')='' or coalesce(x->>'amount','')!~'^[0-9]{1,9}([.][0-9]{1,2})?$')
       or (select count(distinct x->>'method') from jsonb_array_elements(v_split) x)<>jsonb_array_length(v_split) then
      return jsonb_build_object('ok',false,'error','invalid_payments');
    end if;
    if exists(select 1 from jsonb_array_elements(v_split) x where (x->>'amount')::numeric<=0) then return jsonb_build_object('ok',false,'error','invalid_payments'); end if;
    -- Guarda só forma e valor. A primeira também fica em payment_method.
    select jsonb_agg(jsonb_build_object('method',x->>'method','amount',(x->>'amount')::numeric) order by i) into v_split from jsonb_array_elements(v_split) with ordinality t(x,i);
    v_method:=v_split->0->>'method';
  end if;
  if exists(select 1 from (select v_method as code union all select x->>'method' from jsonb_array_elements(coalesce(v_split,'[]'::jsonb)) x) w
             where not exists(select 1 from jsonb_array_elements(private.self_service_methods(k.tenant_id,k.company_id)) m where m->>'code'=w.code)) then
    return jsonb_build_object('ok',false,'error','payment_method_not_allowed');
  end if;
  if v_doc is not null and not ((length(v_doc)=11 and private.br_valid_cpf(v_doc)) or (length(v_doc)=14 and private.br_valid_cnpj(v_doc))) then
    return jsonb_build_object('ok',false,'error','invalid_consumer_document');
  end if;
  if v_doc is null and not coalesce((select s.allow_anonymous from private.self_service_settings s where s.tenant_id=k.tenant_id),true) then
    return jsonb_build_object('ok',false,'error','consumer_document_required');
  end if;
  if jsonb_typeof(p_payload->'items') is distinct from 'array' or jsonb_array_length(p_payload->'items')=0 then return jsonb_build_object('ok',false,'error','cart_empty'); end if;
  if jsonb_array_length(p_payload->'items')>60 then return jsonb_build_object('ok',false,'error','cart_too_large'); end if;
  if (select count(*) from private.self_service_orders x where x.kiosk_id=k.id and x.created_at>now()-interval '10 minutes')>=40 then
    return jsonb_build_object('ok',false,'error','too_many_orders');
  end if;

  v_table:=private.totem_default_table(k.tenant_id,k.company_id);
  for it in select i->>'product_id' as pid,sum(coalesce(nullif(i->>'quantity','')::numeric,0)) as qty,bool_or(coalesce(nullif(i->>'quantity','')::numeric,0)<=0) as bad
              from jsonb_array_elements(p_payload->'items') i group by 1 loop
    if it.bad or it.qty<>trunc(it.qty) or it.qty>99 then return jsonb_build_object('ok',false,'error','invalid_quantity'); end if;
    select * into p from public.products x where x.id::text=it.pid and x.tenant_id=k.tenant_id;
    if p.id is null or not private.self_service_product_ok(p) then return jsonb_build_object('ok',false,'error','product_unavailable','product_id',it.pid); end if;
    v_price:=private.resolve_effective_price(k.tenant_id,k.company_id,p.id,v_table,1);
    if coalesce(v_price,0)<=0 then return jsonb_build_object('ok',false,'error','product_unavailable','product_id',p.id,'name',p.name); end if;
    select coalesce(sum(b.quantity-b.reserved_quantity),0) into v_stock from public.inventory_balances b where b.tenant_id=k.tenant_id and b.branch_id=k.branch_id and b.product_id=p.id;
    if v_stock<it.qty then return jsonb_build_object('ok',false,'error','insufficient_stock','product_id',p.id,'name',p.name,'available',greatest(v_stock,0)); end if;
    v_total:=v_total+round(it.qty*v_price,2);
    v_lines:=v_lines||jsonb_build_object('product_id',p.id,'name',p.name,'unit',p.unit,'quantity',it.qty,'price',v_price,'total',round(it.qty*v_price,2));
  end loop;

  -- O preço pode ter mudado depois da divisão: o cliente divide de novo com o total certo.
  if v_split is not null and (select sum((x->>'amount')::numeric) from jsonb_array_elements(v_split) x)<>v_total then
    return jsonb_build_object('ok',false,'error','payments_total_changed','total',v_total);
  end if;

  -- Limites da NFC-e: os mesmos de erp_create_sale_v2.
  if k.fiscal and v_total>=200000 then return jsonb_build_object('ok',false,'error','nfce_amount_requires_nfe'); end if;
  if k.fiscal and v_total>=10000 and v_doc is null then return jsonb_build_object('ok',false,'error','nfce_consumer_document_required'); end if;

  v_pays:=coalesce(v_split,jsonb_build_array(jsonb_build_object('method',v_method,'amount',v_total)));

  -- Venda e registro do totem são gravados juntos: qualquer erro daqui para baixo desfaz tudo.
  begin
    v_cash:=private.kiosk_cash_today(k);
    if v_cash is null then raise exception 'kiosk_cash_closed'; end if;
    -- A venda sai em nome de quem abriu o caixa do totem. A chave só existe dentro desta transação.
    v_token:=private.kiosk_session_start(k);
    select * into v_user from private.resolve_temp_context(v_token);
    if v_user.user_id is null or v_user.tenant_id<>k.tenant_id or v_user.branch_id is distinct from k.branch_id then raise exception 'kiosk_cash_closed'; end if;
    -- Direto na função de base: a camada de cima exige bandeira e credenciadora, que o cliente não informa.
    r:=public.erp_create_sale_legacy_v070(v_token,jsonb_build_object('customer_id',null,'consumer_document',v_doc,'document_model',case when k.fiscal then 'nfce' else 'pre_sale' end,'price_table_id',v_table,
      'channel','pdv','discount',0,'term',null,'payments',v_pays,
      'items',(select jsonb_agg(jsonb_build_object('product_id',l->>'product_id','quantity',(l->>'quantity')::numeric,'discount',0) order by i) from jsonb_array_elements(v_lines) with ordinality t(l,i))));
    if not coalesce((r->>'ok')::boolean,false) then raise exception '%',coalesce(r->>'error','sale_failed'); end if;
    v_sale:=(r->>'sale_id')::uuid;
    if v_sale is null or round(coalesce(nullif(r->>'total','')::numeric,-1),2)<>v_total or round(coalesce(nullif(r->>'paid','')::numeric,v_total),2)<>v_total then
      raise exception 'kiosk_total_changed:server=%,kiosk=%',r->>'total',v_total;
    end if;
    delete from public.financial_entries where sale_id=v_sale and entry_type='receivable';
    update public.sales set payment_condition='immediate',consumer_document=coalesce(v_doc,consumer_document),cash_session_id=v_cash,staff_user_id=null,
           notes=coalesce(nullif(notes,''),'Autoatendimento: '||k.name) where id=v_sale and tenant_id=k.tenant_id returning number into v_sale_number;
    update public.payments set metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('origin','self_service','kiosk_id',k.id,'integrated',false) where sale_id=v_sale;
    update public.bank_transactions bt set cash_session_id=v_cash where bt.tenant_id=k.tenant_id and bt.origin_type='sale_payment'
       and bt.origin_id in (select x.id from public.payments x where x.sale_id=v_sale);
    perform private.kiosk_session_end(v_token);

    select coalesce(max(number),0)+1 into v_number from private.self_service_orders where branch_id=k.branch_id and business_date=v_day;
    insert into private.self_service_orders(tenant_id,branch_id,kiosk_id,request_id,business_date,number,customer_name,consumer_document,payment_method,payments,items,total,status,sale_id,closed_at,fiscal)
    values(k.tenant_id,k.branch_id,k.id,p_request_id,v_day,v_number,v_name,v_doc,v_method,v_split,v_lines,v_total,'paid',v_sale,now(),k.fiscal);
  exception when others then
    v_code:=sqlerrm;
    if v_code='kiosk_cash_closed' then return jsonb_build_object('ok',false,'error',v_code); end if;
    raise warning '[autoatendimento] venda recusada no totem %: % (%)',k.id,v_code,sqlstate;
    return jsonb_build_object('ok',false,'error','kiosk_sale_failed','detail',left(v_code,200));
  end;
  update private.self_service_kiosks set last_seen_at=now() where id=k.id;
  return jsonb_build_object('ok',true,'number',v_number,'sale_number',v_sale_number,'total',v_total,'items',v_lines,'fiscal',k.fiscal);
end $$;

revoke all on function private.kiosk_series(private.self_service_kiosks) from public;
revoke all on function private.kiosk_can_sell(private.self_service_kiosks) from public;
revoke all on function private.kiosk_registers(text,uuid) from public;
revoke all on function private.kiosk_session_start(private.self_service_kiosks) from public;
revoke all on function private.kiosk_session_end(text) from public;
revoke all on function private.kiosk_nfce_pending(private.self_service_kiosks) from public;
revoke all on function private.kiosk_nfce(uuid,text) from public;
revoke all on function private.kiosk_owns_nfce(private.self_service_kiosks,uuid) from public;
revoke all on function private.thorfiscal_claim_document_base(text,text,uuid) from public,anon,authenticated;
revoke all on function private.fiscal_document_delivery_base(text,text,uuid) from public,anon,authenticated;
revoke all on function public.thorfiscal_claim_document(text,text,uuid) from public,anon,authenticated;
grant execute on function public.thorfiscal_claim_document(text,text,uuid) to service_role;
revoke all on function public.fiscal_document_delivery(text,text,uuid) from public;
grant execute on function public.fiscal_document_delivery(text,text,uuid) to anon,authenticated,service_role;
revoke all on function public.erp_fiscal_terminals(text) from public;
revoke all on function public.erp_fiscal_terminal_series_set(text,uuid,uuid) from public;
revoke all on function public.erp_self_service_kiosk_fiscal(text,uuid,boolean) from public;
revoke all on function public.erp_self_service_nfce(text,uuid) from public;
revoke all on function public.kiosk_nfce_prepare(text,uuid) from public;
grant execute on function public.erp_fiscal_terminals(text) to anon,authenticated,service_role;
grant execute on function public.erp_fiscal_terminal_series_set(text,uuid,uuid) to anon,authenticated,service_role;
grant execute on function public.erp_self_service_kiosk_fiscal(text,uuid,boolean) to anon,authenticated,service_role;
grant execute on function public.erp_self_service_nfce(text,uuid) to anon,authenticated,service_role;
grant execute on function public.kiosk_nfce_prepare(text,uuid) to anon,authenticated,service_role;

notify pgrst, 'reload schema';
