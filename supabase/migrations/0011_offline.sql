-- Faz 8: BN Offline Mode (sèvè). Vant ki fèt san entènèt la rive isit la lè entènèt tounen.
--  * Sèvè a REVERIFYE tout bagay (pri, stòk, kès ouvè, peman). Li pa fè konfyans telefòn nan.
--  * Idanpotans: yon id operasyon (replay/remember) + yon referans offline inik pa famasi.
--  * Vant offline PA gen dwa: kredi kliyan, apwobasyon (rabè pi wo pase limit, pwodwi reglemante).
--    Si yon bagay konsa rive, sèvè a REFIZE (BN:...) epi vant lan rete nan aparèy la pou revizyon.
--  * Konfli ki pa dwe bloke yon vant ki deja fèt (kliyan te deja peye):
--      stock_short   → pa gen ase stòk: vant lan aksepte, sa ki manke a anrejistre pou revizyon
--      price_changed → total sèvè a ≠ total telefòn nan: vant lan aksepte ak pri sèvè a, diferans lan anrejistre
--      payment_short → lajan resevwa a mwens pase total sèvè a
--    Anyen pa chanje an silans: chak konfli gen yon ranje ki pa ka modifye. Yon manadjè (sales.approve)
--    make li "rezoud" ak yon nòt (tablo apa), ki ale nan jounal odit la.

alter table public.sales add column if not exists offline_at timestamptz;
alter table public.sales add column if not exists offline_ref text check (length(offline_ref) between 3 and 40);
alter table public.sales add column if not exists synced_at timestamptz;
create unique index if not exists sales_offline_ref_once on public.sales (establishment_id, offline_ref) where offline_ref is not null;

create table if not exists public.sync_conflicts (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  sale_id uuid not null,
  kind text not null check (kind in ('stock_short','price_changed','payment_short')),
  detail jsonb not null default '{}',
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  foreign key (establishment_id, sale_id) references public.sales (establishment_id, id)
);
create index if not exists sync_conflicts_sale_idx on public.sync_conflicts (establishment_id, sale_id);

create table if not exists public.sync_conflict_resolutions (
  establishment_id uuid not null,
  conflict_id uuid not null,
  note text not null check (length(btrim(note)) between 3 and 300),
  resolved_by uuid not null,
  resolved_at timestamptz not null default now(),
  primary key (establishment_id, conflict_id),
  foreign key (establishment_id, conflict_id) references public.sync_conflicts (establishment_id, id)
);

do $do$
declare t text;
begin
  foreach t in array array['sync_conflicts','sync_conflict_resolutions'] loop
    execute format('create or replace trigger %I before update or delete on public.%I for each row execute function private.forbid_change()', t || '_append_only', t);
    execute format('create or replace trigger %I before truncate on public.%I for each statement execute function private.forbid_change()', t || '_no_truncate', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $do$;

-- p_sale = {lines, discount_bp, expected_total_minor, offline_at, offline_ref, payments:[{method, currency, amount_minor, reference}]}
create or replace function public.sync_offline_sale(p_establishment uuid, p_op uuid, p_sale jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','offline_sale','x',p_sale); done jsonb; sid uuid; ses record; q jsonb; needs text[];
  when_at timestamptz; ref text; pay jsonb; method text; cur text; amount bigint; rate bigint; htg bigint; r text;
  total bigint; tendered bigint := 0; cash_htg bigint := 0; mobile_htg bigint := 0; change bigint := 0; client_total bigint;
  sale uuid := gen_random_uuid(); no bigint; line jsonb; need_qty bigint; take bigint; lot record; mop uuid; unit_cost record;
  conflicts jsonb := '[]'; c jsonb;
begin
  perform private.require_write(p_establishment, 'sales.create');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  if jsonb_typeof(p_sale) is distinct from 'object' then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  begin when_at := (p_sale ->> 'offline_at')::timestamptz; exception when others then when_at := null; end;
  if when_at is null or when_at > now() + interval '5 minutes' or when_at < now() - interval '14 days' then
    raise exception 'BN:invalid_date' using errcode = '22023';
  end if;
  ref := btrim(p_sale ->> 'offline_ref');
  if ref is null or length(ref) not between 3 and 40 then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  if coalesce((p_sale ->> 'credit_minor')::bigint, 0) <> 0 or (p_sale ->> 'customer_id') is not null then
    raise exception 'BN:offline_not_allowed' using errcode = 'P0001';
  end if;
  client_total := (p_sale ->> 'expected_total_minor')::bigint;
  if client_total is null or client_total < 0 then raise exception 'BN:invalid_amount' using errcode = '22023'; end if;

  sid := private.my_open_cash(p_establishment);
  select * into ses from public.cash_sessions where establishment_id = p_establishment and id = sid;
  perform 1 from public.lots l where l.establishment_id = p_establishment
    and l.product_id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(case when jsonb_typeof(p_sale -> 'lines') = 'array' then p_sale -> 'lines' else '[]'::jsonb end) e)
    order by l.id for update;
  q := private.quote_sale(p_establishment, p_sale);
  total := (q ->> 'total_minor')::bigint;
  needs := array(select jsonb_array_elements_text(q -> 'needs'));
  if cardinality(needs) > 0 then raise exception 'BN:approval_required' using errcode = '42501'; end if;

  if jsonb_typeof(coalesce(p_sale -> 'payments', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_sale -> 'payments', '[]'::jsonb)) > 6 then
    raise exception 'BN:invalid_payment' using errcode = '22023';
  end if;
  for pay in select * from jsonb_array_elements(coalesce(p_sale -> 'payments', '[]'::jsonb)) loop
    method := pay ->> 'method'; cur := coalesce(pay ->> 'currency', 'HTG'); amount := (pay ->> 'amount_minor')::bigint;
    if method is null or method not in ('cash','moncash','natcash') or cur not in ('HTG','USD','DOP')
       or amount is null or amount < 1 or amount > 100000000000 then raise exception 'BN:invalid_payment' using errcode = '22023'; end if;
    if method <> 'cash' then
      if cur <> 'HTG' then raise exception 'BN:invalid_payment' using errcode = '22023'; end if;
      if length(coalesce(btrim(pay ->> 'reference'), '')) < 3 then raise exception 'BN:reference_required' using errcode = '22023'; end if;
    end if;
    htg := private.to_htg(amount, private.rate_of(p_establishment, cur));
    tendered := tendered + htg;
    if method = 'cash' then cash_htg := cash_htg + htg; else mobile_htg := mobile_htg + htg; end if;
  end loop;
  if tendered >= total then change := tendered - total; end if;
  if mobile_htg > total or change > cash_htg then raise exception 'BN:payment_over' using errcode = 'P0001'; end if;
  if tendered < total then
    conflicts := conflicts || jsonb_build_object('kind', 'payment_short', 'detail', jsonb_build_object('due_minor', total, 'received_minor', tendered));
  end if;
  if client_total is distinct from total then
    conflicts := conflicts || jsonb_build_object('kind', 'price_changed', 'detail', jsonb_build_object('phone_total_minor', client_total, 'server_total_minor', total));
  end if;

  no := private.next_no(p_establishment, 'receipt');
  insert into public.sales (establishment_id, id, receipt_no, session_id, cashier_id, customer_id, subtotal_minor, discount_bp, discount_minor,
    tax_minor, tax_rate_bp, tax_included, total_minor, paid_minor, credit_minor, change_minor, created_at, offline_at, offline_ref, synced_at)
  values (p_establishment, sale, no, sid, auth.uid(), null, (q ->> 'subtotal_minor')::bigint, (q ->> 'discount_bp')::int, (q ->> 'discount_minor')::bigint,
    (q ->> 'tax_minor')::bigint, (q ->> 'tax_rate_bp')::int, (q ->> 'tax_included')::boolean, total, total, 0, change,
    greatest(when_at, ses.opened_at), when_at, ref, clock_timestamp());

  for pay in select * from jsonb_array_elements(coalesce(p_sale -> 'payments', '[]'::jsonb)) loop
    method := pay ->> 'method'; cur := coalesce(pay ->> 'currency', 'HTG'); amount := (pay ->> 'amount_minor')::bigint;
    rate := private.rate_of(p_establishment, cur);
    r := case when method <> 'cash' then btrim(pay ->> 'reference') end;
    insert into public.money_moves (establishment_id, session_id, kind, method, currency, amount_minor, htg_minor, rate, reference, sale_id, customer_id, actor_id)
    values (p_establishment, sid, 'sale', method, cur::public.currency_code, amount, private.to_htg(amount, rate), rate, r, sale, null, auth.uid());
  end loop;
  if change > 0 then
    insert into public.money_moves (establishment_id, session_id, kind, method, currency, amount_minor, htg_minor, rate, sale_id, actor_id)
    values (p_establishment, sid, 'change', 'cash', 'HTG', -change, -change, 1000000, sale, auth.uid());
  end if;

  for line in select * from jsonb_array_elements(q -> 'lines') loop
    insert into public.sale_lines (establishment_id, sale_id, line_no, product_id, product_name, unit_level, unit_label, unit_factor, quantity,
      unit_price_minor, gross_minor, discount_minor, tax_minor, total_minor, is_regulated)
    values (p_establishment, sale, (line ->> 'line_no')::int, (line ->> 'product_id')::uuid, line ->> 'name', line ->> 'level', line ->> 'base_unit',
      (line ->> 'factor')::int, (line ->> 'quantity')::bigint, (line ->> 'unit_price_minor')::bigint, (line ->> 'gross_minor')::bigint,
      (line ->> 'discount_minor')::bigint, (line ->> 'tax_minor')::bigint, (line ->> 'total_minor')::bigint, (line ->> 'regulated')::boolean);
    need_qty := (line ->> 'quantity')::bigint * (line ->> 'factor')::int;
    mop := md5(p_op::text || ':sale:' || (line ->> 'line_no'))::uuid;
    for lot in
      select id, on_hand from public.lots where establishment_id = p_establishment and product_id = (line ->> 'product_id')::uuid and on_hand > 0
        and (expiry_date is null or expiry_date >= private.haiti_today())
      order by expiry_date nulls last, created_at, id
    loop
      exit when need_qty = 0;
      take := least(need_qty, lot.on_hand);
      insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, note, actor_id)
      values (p_establishment, (line ->> 'product_id')::uuid, lot.id, mop, 'sale', -take, line ->> 'level', (line ->> 'factor')::int, '#' || no, auth.uid());
      insert into public.sale_allocations (establishment_id, sale_id, line_no, lot_id, base_qty)
      values (p_establishment, sale, (line ->> 'line_no')::int, lot.id, take);
      select currency, sum(cost_minor)::numeric c, sum(quantity)::numeric n into unit_cost from public.stock_receipt_costs
        where establishment_id = p_establishment and lot_id = lot.id group by currency limit 1;
      insert into public.sale_costs (establishment_id, sale_id, line_no, lot_id, cost_minor, currency)
      values (p_establishment, sale, (line ->> 'line_no')::int, lot.id, round(unit_cost.c * take / unit_cost.n)::bigint, unit_cost.currency);
      need_qty := need_qty - take;
    end loop;
    if need_qty > 0 then
      conflicts := conflicts || jsonb_build_object('kind', 'stock_short', 'detail',
        jsonb_build_object('product_id', line ->> 'product_id', 'product_name', line ->> 'name', 'line_no', (line ->> 'line_no')::int, 'missing_base_qty', need_qty));
    end if;
  end loop;

  for c in select * from jsonb_array_elements(conflicts) loop
    insert into public.sync_conflicts (establishment_id, sale_id, kind, detail) values (p_establishment, sale, c ->> 'kind', c -> 'detail');
  end loop;
  perform private.audit(p_establishment, 'sale.offline_synced', 'sale', sale::text,
    jsonb_build_object('receipt', no, 'total', total, 'offline_at', when_at, 'offline_ref', ref, 'conflicts', jsonb_array_length(conflicts)));
  return private.remember(p_establishment, p_op, request,
    jsonb_build_object('sale_id', sale, 'receipt_no', no, 'change_minor', change, 'conflicts', jsonb_array_length(conflicts)));
end $$;

-- Lis konfli yo (ouvè avan). Sèlman moun ki gen sales.approve.
create or replace function public.list_sync_conflicts(p_establishment uuid, p_open_only boolean default true) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.has_permission(p_establishment, 'sales.approve') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x order by x.created_at desc) from (
    select c.id, c.kind, c.detail, c.created_at, s.receipt_no, s.total_minor, s.offline_at,
      (r.conflict_id is not null) as resolved, r.note as resolution, r.resolved_at
    from public.sync_conflicts c
    join public.sales s on s.establishment_id = c.establishment_id and s.id = c.sale_id
    left join public.sync_conflict_resolutions r on r.establishment_id = c.establishment_id and r.conflict_id = c.id
    where c.establishment_id = p_establishment and (not p_open_only or r.conflict_id is null)
    order by c.created_at desc limit 100) x), '[]'::jsonb);
end $$;

create or replace function public.resolve_sync_conflict(p_establishment uuid, p_op uuid, p_conflict uuid, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','resolve_conflict','c',p_conflict,'n',p_note); done jsonb; cf record;
begin
  perform private.require_write(p_establishment, 'sales.approve');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  select * into cf from public.sync_conflicts where establishment_id = p_establishment and id = p_conflict;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  if exists (select 1 from public.sync_conflict_resolutions where establishment_id = p_establishment and conflict_id = p_conflict) then
    raise exception 'BN:already_resolved' using errcode = 'P0001';
  end if;
  insert into public.sync_conflict_resolutions (establishment_id, conflict_id, note, resolved_by) values (p_establishment, p_conflict, btrim(p_note), auth.uid());
  perform private.audit(p_establishment, 'sync.conflict_resolved', 'sync_conflict', p_conflict::text, jsonb_build_object('kind', cf.kind, 'note', btrim(p_note)));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('ok', true));
end $$;

revoke all on function public.sync_offline_sale(uuid, uuid, jsonb), public.list_sync_conflicts(uuid, boolean), public.resolve_sync_conflict(uuid, uuid, uuid, text) from public, anon;
grant execute on function public.sync_offline_sale(uuid, uuid, jsonb), public.list_sync_conflicts(uuid, boolean), public.resolve_sync_conflict(uuid, uuid, uuid, text) to authenticated;
