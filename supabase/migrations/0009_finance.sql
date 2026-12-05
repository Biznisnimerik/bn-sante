-- Faz 5C: depans ak rapò finansye.
--  * Depans yo: ajoute sèlman. Yon depans pa janm efase; li anile ak yon rezon (expense_voids).
--  * Rapò a kalkile sou sèvè a (pa sou telefòn nan) epi li make tout bagay kòm ESTIMASYON.
--  * Pwofi brit = vant san taks - retou - pri acha machandiz ki vann (foto pri a nan sale_costs).
--    Lè yon retou retounen nan stock (restock), pri machandiz la retire nan pri kout la.
--  * Pri an USD/DOP konvèti ak to aktyèl la (sales_settings). Si pa gen to, montan an pa konte epi li parèt apa.
--  * Dwa: reports.finance (+ costs.view pou rapò a). Pa gen aksè dirèk sou tablo yo.

create table if not exists public.expenses (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null,
  no bigint not null,
  category text not null check (category in ('rent','salaries','utilities','transport','supplies','taxes','maintenance','other')),
  amount_minor bigint not null check (amount_minor between 1 and 1000000000000),
  currency public.currency_code not null,
  spent_on date not null,
  method text check (method in ('cash','moncash','natcash','bank','check','other')),
  note text check (length(note) <= 300),
  actor_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  unique (establishment_id, no)
);
create index if not exists expenses_day_idx on public.expenses (establishment_id, spent_on);

create table if not exists public.expense_voids (
  establishment_id uuid not null,
  expense_id uuid not null,
  reason text not null check (length(btrim(reason)) between 3 and 300),
  voided_by uuid not null,
  voided_at timestamptz not null default now(),
  primary key (establishment_id, expense_id),
  foreign key (establishment_id, expense_id) references public.expenses (establishment_id, id)
);

do $do$
declare t text;
begin
  foreach t in array array['expenses','expense_voids'] loop
    execute format('create or replace trigger %I before update or delete on public.%I for each row execute function private.forbid_change()', t || '_append_only', t);
    execute format('create or replace trigger %I before truncate on public.%I for each statement execute function private.forbid_change()', t || '_no_truncate', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $do$;

create or replace function private.require_fin_read(p uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not (private.has_permission(p, 'reports.finance') and private.has_permission(p, 'costs.view')) then raise exception 'BN:forbidden' using errcode = '42501'; end if;
end $$;

-- Konvèti nan HTG ak to aktyèl la. Retounen null si pa gen to.
create or replace function private.to_htg(p uuid, cur public.currency_code, amount bigint) returns bigint
language sql stable security definer set search_path = '' as $$
  select case when amount is null then null when cur = 'HTG' then amount
    else (select round(amount::numeric * case cur when 'USD' then s.usd_rate when 'DOP' then s.dop_rate end / 1000000)::bigint
          from public.sales_settings s where s.establishment_id = p) end;
$$;

create or replace function public.add_expense(p_establishment uuid, p_op uuid, p_expense jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','expense','x',p_expense); done jsonb; cat text := p_expense ->> 'category'; amt bigint; cur public.currency_code;
  day date; meth text := p_expense ->> 'method'; n bigint;
begin
  perform private.require_write(p_establishment, 'reports.finance');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  if cat is null or cat not in ('rent','salaries','utilities','transport','supplies','taxes','maintenance','other') then raise exception 'BN:invalid_category' using errcode = '22023'; end if;
  if meth is not null and meth not in ('cash','moncash','natcash','bank','check','other') then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  amt := private.nat(p_expense -> 'amount_minor', 1, 1000000000000, 'invalid_amount');
  cur := private.valid_currency(p_expense ->> 'currency');
  day := (p_expense ->> 'spent_on')::date;
  if day is null or day > private.haiti_today() or day < private.haiti_today() - 400 then raise exception 'BN:invalid_date' using errcode = '22023'; end if;
  n := private.next_no(p_establishment, 'expense');
  insert into public.expenses (establishment_id, id, no, category, amount_minor, currency, spent_on, method, note, actor_id)
  values (p_establishment, p_op, n, cat, amt, cur, day, meth, private.text_or_null(p_expense ->> 'note'), auth.uid());
  perform private.audit(p_establishment, 'expense.added', 'expense', p_op::text, jsonb_build_object('no', n, 'category', cat, 'amount_minor', amt, 'currency', cur));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('id', p_op, 'no', n));
end $$;

create or replace function public.void_expense(p_establishment uuid, p_op uuid, p_expense uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','expense_void','x',jsonb_build_object('e',p_expense,'r',p_reason)); done jsonb; e public.expenses%rowtype;
begin
  perform private.require_write(p_establishment, 'reports.finance');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  if p_reason is null or length(btrim(p_reason)) < 3 or length(btrim(p_reason)) > 300 then raise exception 'BN:invalid_reason' using errcode = '22023'; end if;
  select * into e from public.expenses where establishment_id = p_establishment and id = p_expense for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if exists (select 1 from public.expense_voids where establishment_id = p_establishment and expense_id = p_expense) then raise exception 'BN:already_voided' using errcode = 'P0001'; end if;
  insert into public.expense_voids (establishment_id, expense_id, reason, voided_by) values (p_establishment, p_expense, btrim(p_reason), auth.uid());
  perform private.audit(p_establishment, 'expense.voided', 'expense', p_expense::text, jsonb_build_object('no', e.no, 'reason', left(btrim(p_reason), 200)));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('id', p_expense));
end $$;

create or replace function public.list_expenses(p_establishment uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_fin_read(p_establishment);
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 400 then raise exception 'BN:invalid_range' using errcode = '22023'; end if;
  return coalesce((select jsonb_agg(x order by x.spent_on desc, x.no desc) from (
    select e.id, e.no, e.category, e.amount_minor, e.currency, e.spent_on, e.method, e.note, e.created_at,
      (v.expense_id is not null) as voided, v.reason as void_reason
    from public.expenses e left join public.expense_voids v on v.establishment_id = e.establishment_id and v.expense_id = e.id
    where e.establishment_id = p_establishment and e.spent_on between p_from and p_to order by e.spent_on desc, e.no desc limit 500) x), '[]'::jsonb);
end $$;

-- Rapò finansye (ESTIMASYON). Jou yo se jou Ayiti.
create or replace function public.finance_report(p_establishment uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare res jsonb; tz constant text := 'America/Port-au-Prince';
begin
  perform private.require_fin_read(p_establishment);
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 400 then raise exception 'BN:invalid_range' using errcode = '22023'; end if;
  with
  sl as (
    select s.id, (s.created_at at time zone tz)::date as d, s.total_minor, s.tax_minor, s.discount_minor, s.credit_minor
    from public.sales s
    where s.establishment_id = p_establishment and (s.created_at at time zone tz)::date between p_from and p_to
      and not exists (select 1 from public.sale_voids v where v.establishment_id = s.establishment_id and v.sale_id = s.id)),
  sc as (
    select sl.d, c.currency, c.cost_minor from public.sale_costs c join sl on sl.id = c.sale_id where c.establishment_id = p_establishment),
  rt as (
    select (r.created_at at time zone tz)::date as d, r.id, r.refund_minor, s.total_minor, s.tax_minor
    from public.sale_returns r join public.sales s on s.establishment_id = r.establishment_id and s.id = r.sale_id
    where r.establishment_id = p_establishment and (r.created_at at time zone tz)::date between p_from and p_to),
  lc as (
    select sale_id, line_no, currency, sum(cost_minor) as cost_sum from public.sale_costs where establishment_id = p_establishment and cost_minor is not null group by 1, 2, 3),
  rc as (
    select rt.d, lc.currency, round(lc.cost_sum * rl.quantity::numeric / sll.quantity)::bigint as cost_minor
    from rt
    join public.return_lines rl on rl.establishment_id = p_establishment and rl.return_id = rt.id
    join public.return_decisions dd on dd.establishment_id = p_establishment and dd.return_line_id = rl.id and dd.decision = 'restock'
    join public.sale_lines sll on sll.establishment_id = p_establishment and sll.sale_id = rl.sale_id and sll.line_no = rl.line_no
    join lc on lc.sale_id = rl.sale_id and lc.line_no = rl.line_no),
  ex as (
    select e.spent_on as d, e.category, e.currency, e.amount_minor from public.expenses e
    where e.establishment_id = p_establishment and e.spent_on between p_from and p_to
      and not exists (select 1 from public.expense_voids v where v.establishment_id = e.establishment_id and v.expense_id = e.id)),
  days as (select d::date as d from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d),
  sd as (select d, count(*)::int as n, sum(total_minor - tax_minor)::bigint as rev from sl group by d),
  rd as (select d, sum(round(refund_minor * (total_minor - tax_minor)::numeric / nullif(total_minor, 0)))::bigint as ref from rt group by d),
  cd as (select d, sum(v)::bigint as cogs from (
      select d, private.to_htg(p_establishment, currency, cost_minor) as v from sc where cost_minor is not null
      union all select d, -private.to_htg(p_establishment, currency, cost_minor) from rc) q group by d),
  ed as (select d, sum(private.to_htg(p_establishment, currency, amount_minor))::bigint as exp from ex group by d),
  daily as (
    select days.d, coalesce(sd.n, 0) as n, coalesce(sd.rev, 0) as rev, coalesce(rd.ref, 0) as ref, coalesce(cd.cogs, 0) as cogs, coalesce(ed.exp, 0) as exp
    from days left join sd using (d) left join rd using (d) left join cd using (d) left join ed using (d))
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'estimate', true,
    'sales_count', (select coalesce(sum(n), 0) from daily),
    'sales_minor', (select coalesce(sum(rev), 0) from daily),
    'refunds_minor', (select coalesce(sum(ref), 0) from daily),
    'cogs_minor', (select coalesce(sum(cogs), 0) from daily),
    'expenses_minor', (select coalesce(sum(exp), 0) from daily),
    'gross_profit_minor', (select coalesce(sum(rev - ref - cogs), 0) from daily),
    'net_minor', (select coalesce(sum(rev - ref - cogs - exp), 0) from daily),
    'discount_minor', (select coalesce(sum(discount_minor), 0) from sl),
    'tax_minor', (select coalesce(sum(tax_minor), 0) from sl),
    'credit_minor', (select coalesce(sum(credit_minor), 0) from sl),
    'unknown_cost_lines', (select count(*)::int from public.sale_costs c join sl on sl.id = c.sale_id where c.establishment_id = p_establishment and c.cost_minor is null),
    'unconverted', jsonb_build_object(
      'cogs', coalesce((select jsonb_object_agg(currency::text, v) from (select currency, sum(cost_minor)::bigint v from sc where cost_minor is not null and private.to_htg(p_establishment, currency, cost_minor) is null group by currency) q), '{}'::jsonb),
      'expenses', coalesce((select jsonb_object_agg(currency::text, v) from (select currency, sum(amount_minor)::bigint v from ex where private.to_htg(p_establishment, currency, amount_minor) is null group by currency) q), '{}'::jsonb)),
    'expenses_by_category', coalesce((select jsonb_object_agg(category, v) from (select category, sum(private.to_htg(p_establishment, currency, amount_minor))::bigint v from ex group by category having sum(private.to_htg(p_establishment, currency, amount_minor)) is not null) q), '{}'::jsonb),
    'collected', coalesce((select jsonb_object_agg(method, v) from (
        select m.method, sum(m.htg_minor)::bigint v from public.money_moves m
        where m.establishment_id = p_establishment and (m.created_at at time zone tz)::date between p_from and p_to group by m.method) q), '{}'::jsonb),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'count', n, 'sales_minor', rev, 'refunds_minor', ref, 'cogs_minor', cogs, 'expenses_minor', exp) order by d) from daily), '[]'::jsonb)
  ) into res;
  return res;
end $$;

do $do$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname in ('require_fin_read','to_htg') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('add_expense','void_expense','list_expenses','finance_report') loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $do$;
