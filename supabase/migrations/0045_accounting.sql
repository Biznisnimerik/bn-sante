-- Kontablite doub ekriti.
--  * Jounal la SOTI nan operasyon yo menm (vant, retou, acha, stock, depans, fakti klinik, kès). Tablo sa yo se ajoute sèlman:
--    menm operasyon = menm ekriti, pa gen anyen pou « senkwonize » epi pèsonn pa ka bliye pase yon ekriti.
--  * Tout montan an HTG, ak to jou operasyon an (private.rate_log), pou yon ansyen rapò pa chanje lè to a chanje.
--  * Sa app la pa ka konnen (apò, prè, ekipman, amòtisman, lajan ki ale labank) antre ak yon ekriti alamen, ki dwe balanse.
--  * Yon koreksyon se yon ekriti envès; anyen pa efase. Yon peryòd fèmen pa aksepte ekriti ni depans nan dat li.
--  * Dwa: menm ak finans yo (reports.finance + costs.view).

-- ---------- To chanj nan tan ----------
create table if not exists private.rate_log (
  id bigint generated always as identity primary key,
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  usd_rate bigint, dop_rate bigint,
  at timestamptz not null default now()
);
create index if not exists rate_log_idx on private.rate_log (establishment_id, at desc, id desc);
revoke all on private.rate_log from public, anon, authenticated;
alter table private.rate_log enable row level security;
create or replace function private.log_rate() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.usd_rate is not null or new.dop_rate is not null) and (tg_op = 'INSERT' or (old.usd_rate, old.dop_rate) is distinct from (new.usd_rate, new.dop_rate)) then
    insert into private.rate_log (establishment_id, usd_rate, dop_rate) values (new.establishment_id, new.usd_rate, new.dop_rate);
  end if;
  return new;
end $$;
create or replace trigger settings_rate_log after insert or update on public.sales_settings for each row execute function private.log_rate();
insert into private.rate_log (establishment_id, usd_rate, dop_rate)
  select establishment_id, usd_rate, dop_rate from public.sales_settings s
  where (usd_rate is not null or dop_rate is not null) and not exists (select 1 from private.rate_log l where l.establishment_id = s.establishment_id);

-- To ki te valab lè operasyon an fèt; si pa t gen to ankò, premye to yo te mete a. Null = pa janm gen to.
create or replace function private.htg_at(p uuid, cur public.currency_code, amount bigint, t timestamptz) returns bigint
language sql stable security definer set search_path = '' as $$
  select case when amount is null or cur = 'HTG' then amount else round(amount::numeric * coalesce(
    (select case cur when 'USD' then usd_rate else dop_rate end from private.rate_log where establishment_id = p and at <= t
      and case cur when 'USD' then usd_rate else dop_rate end is not null order by at desc, id desc limit 1),
    (select case cur when 'USD' then usd_rate else dop_rate end from private.rate_log where establishment_id = p
      and case cur when 'USD' then usd_rate else dop_rate end is not null order by at, id limit 1)) / 1000000)::bigint end;
$$;

-- ---------- Dat ki te manke sou fakti yo ----------
alter table public.invoices add column if not exists voided_at timestamptz;
alter table public.invoices add column if not exists insurer_paid_at timestamptz;
update public.invoices set voided_at = updated_at where status = 'void' and voided_at is null;
update public.invoices set insurer_paid_at = updated_at where insurer_status = 'paid' and insurer_paid_at is null;
create or replace function private.invoice_dates() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'void' and old.status <> 'void' then new.voided_at := now(); end if;
  if new.insurer_status is distinct from old.insurer_status then new.insurer_paid_at := case when new.insurer_status = 'paid' then now() end; end if;
  return new;
end $$;
create or replace trigger invoices_dates before update on public.invoices for each row execute function private.invoice_dates();

-- ---------- Plan kontab: yon modèl, chak etablisman ka chanje kòd ak non yo oswa ajoute kont ----------
create table if not exists public.acc_accounts (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  key text not null check (key ~ '^[a-z0-9_]{2,40}$'),
  code text not null check (code ~ '^[0-9]{1,8}$'),
  name text check (length(btrim(name)) between 2 and 80),
  type text not null check (type in ('asset','liability','equity','income','expense')),
  updated_by uuid, updated_at timestamptz not null default now(),
  primary key (establishment_id, key)
);
create table if not exists public.acc_settings (
  establishment_id uuid primary key references public.establishments(id) on delete restrict,
  fy_month int not null default 10 check (fy_month between 1 and 12),
  updated_at timestamptz not null default now()
);
create table if not exists public.acc_entries (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null, no bigint not null, day date not null,
  memo text not null check (length(btrim(memo)) between 3 and 200),
  ref text check (length(ref) <= 60),
  reverses uuid, actor_id uuid not null, created_at timestamptz not null default now(),
  primary key (establishment_id, id), unique (establishment_id, no), unique (establishment_id, reverses),
  foreign key (establishment_id, reverses) references public.acc_entries (establishment_id, id)
);
create index if not exists acc_entries_day on public.acc_entries (establishment_id, day);
create table if not exists public.acc_lines (
  establishment_id uuid not null, entry_id uuid not null, line_no int not null,
  account text not null, amount bigint not null check (amount <> 0 and abs(amount) <= 100000000000000),   -- + debi, - kredi
  primary key (establishment_id, entry_id, line_no),
  foreign key (establishment_id, entry_id) references public.acc_entries (establishment_id, id)
);
create table if not exists public.acc_closings (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null, closed_to date not null, snapshot jsonb not null, closed_by uuid not null, closed_at timestamptz not null default now(),
  reopened_by uuid, reopened_at timestamptz, reason text check (length(reason) <= 300),
  primary key (establishment_id, id)
);
do $do$ declare t text; begin
  foreach t in array array['acc_entries','acc_lines'] loop
    execute format('create or replace trigger %I before update or delete on public.%I for each row execute function private.forbid_change()', t || '_append_only', t);
    execute format('create or replace trigger %I before truncate on public.%I for each statement execute function private.forbid_change()', t || '_no_truncate', t);
  end loop;
  foreach t in array array['acc_accounts','acc_settings','acc_entries','acc_lines','acc_closings'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $do$;

create or replace function private.acc_chart(p uuid) returns table (key text, code text, name text, type text, custom boolean)
language sql stable security definer set search_path = '' as $$
  with d(key, code, type) as (values
    ('capital','101','equity'),('owner','108','equity'),('retained','120','equity'),('loan','164','liability'),
    ('equipment','215','asset'),('depreciation','281','asset'),('stock','310','asset'),
    ('suppliers','401','liability'),('customers','411','asset'),('patients','412','asset'),('payroll','421','liability'),('tax_sales','445','liability'),
    ('bank','512','asset'),('cash','530','asset'),('moncash','531','asset'),('natcash','532','asset'),
    ('cogs','607','expense'),('used','602','expense'),('stock_loss','609','expense'),('utilities','605','expense'),('supplies','606','expense'),
    ('rent','613','expense'),('maintenance','615','expense'),('transport','624','expense'),('taxes','630','expense'),('salaries','641','expense'),
    ('cash_diff','657','expense'),('other','658','expense'),('interest','661','expense'),('amortization','681','expense'),
    ('services','706','income'),('sales','707','income'),('returns','709','income'),('discounts','708','income'),('other_income','758','income'))
  select coalesce(d.key, a.key), coalesce(a.code, d.code), a.name, coalesce(d.type, a.type), d.key is null
  from d full join (select * from public.acc_accounts where establishment_id = p) a on a.key = d.key;
$$;
create or replace function private.acc_pay(m text) returns text language sql immutable set search_path = '' as $$
  select case m when 'moncash' then 'moncash' when 'natcash' then 'natcash' when 'bank' then 'bank' when 'check' then 'bank' when 'other' then 'owner' else 'cash' end;
$$;

-- ---------- Tout ekriti yo, jiska yon dat. amt: + debi, - kredi. Null = yon montan ki pa ka konvèti oswa yon pri acha ki manke. ----------
create or replace function private.acc_book(p uuid, p_to date)
returns table (day date, src text, sid text, ref text, memo text, acct text, amt bigint)
language sql stable security definer set search_path = '' as $$
  with z as (select 'America/Port-au-Prince'::text tz),
  -- Pri mwayen yon lo an HTG: tout sòti yo itilize l, kidonk yon lo ki fini kite 0 nan stock la
  cost as (select c.lot_id, sum(private.htg_at(p, c.currency, c.cost_minor, m.created_at))::numeric / sum(c.quantity) unit
    from public.stock_receipt_costs c join public.stock_movements m on m.establishment_id = c.establishment_id and m.id = c.movement_id
    where c.establishment_id = p group by c.lot_id),
  mv as (select m.id, m.created_at, m.kind, m.note, m.delta,
      case when c.movement_id is not null then private.htg_at(p, c.currency, c.cost_minor, m.created_at) else round(m.delta * k.unit)::bigint end v,
      case when m.kind in ('sale','void','return') then 'cogs'
        when m.kind = 'in' then case when exists (select 1 from public.receipt_lines r where r.establishment_id = p and r.movement_id = m.id) then 'suppliers' else 'owner' end
        when m.kind = 'out' and m.reason = 'used' then 'used'
        when m.kind = 'out' and m.reason = 'other' and m.note like 'Transfè: %' then 'owner'
        else 'stock_loss' end other
    from public.stock_movements m left join cost k on k.lot_id = m.lot_id
    left join public.stock_receipt_costs c on c.establishment_id = p and c.movement_id = m.id
    where m.establishment_id = p),
  rt as (select r.*, s.receipt_no, r.refund_minor - coalesce(round(r.refund_minor * s.tax_minor::numeric / nullif(s.total_minor, 0))::bigint, 0) net
    from public.sale_returns r join public.sales s on s.establishment_id = p and s.id = r.sale_id where r.establishment_id = p),
  iv as (select x.*, (t ->> 'gross')::bigint gross, (t ->> 'discount')::bigint disc, (t ->> 'insurer')::bigint ins
    from public.invoices x cross join lateral private.invoice_totals(x) t where x.establishment_id = p and (x.status = 'void' or x.insurer_status = 'paid')),
  ex as (select e.id, e.no, e.category, e.method, e.note, e.spent_on, v.voided_at, private.htg_at(p, e.currency, e.amount_minor, (e.spent_on + 1)::timestamp at time zone 'America/Port-au-Prince') v
    from public.expenses e left join public.expense_voids v on v.establishment_id = p and v.expense_id = e.id where e.establishment_id = p),
  raw(at, src, sid, ref, memo, acct, amt) as (
    -- vant
    select s.created_at, 'sale', s.id::text, s.receipt_no::text, null::text, l.a, l.v from public.sales s
      cross join lateral (values ('customers', s.credit_minor), ('sales', -(s.total_minor - s.tax_minor)), ('tax_sales', -s.tax_minor)) l(a, v) where s.establishment_id = p
    union all select s.created_at, 'sale', s.id::text, s.receipt_no::text, null, private.acc_pay(m.method), m.htg_minor
      from public.money_moves m join public.sales s on s.establishment_id = p and s.id = m.sale_id where m.establishment_id = p and m.kind in ('sale','change')
    union all select v.voided_at, 'sale_void', s.id::text, s.receipt_no::text, v.reason, l.a, l.v from public.sale_voids v join public.sales s on s.establishment_id = p and s.id = v.sale_id
      cross join lateral (values ('customers', -s.credit_minor), ('sales', s.total_minor - s.tax_minor), ('tax_sales', s.tax_minor)) l(a, v) where v.establishment_id = p
    union all select v.voided_at, 'sale_void', v.sale_id::text, s.receipt_no::text, v.reason, private.acc_pay(m.method), m.htg_minor
      from public.money_moves m join public.sale_voids v on v.establishment_id = p and v.sale_id = m.sale_id join public.sales s on s.establishment_id = p and s.id = m.sale_id
      where m.establishment_id = p and m.kind = 'void'
    union all select r.created_at, 'return', r.id::text, r.receipt_no::text, r.reason, l.a, l.v from rt r
      cross join lateral (values ('returns', r.net), ('tax_sales', r.refund_minor - r.net), ('customers', -r.debt_part_minor), (private.acc_pay(r.money_method), -(r.refund_minor - r.debt_part_minor))) l(a, v)
    -- kliyan ak pasyan ki peye
    union all select m.created_at, case when m.invoice_id is null then 'debt' else 'invoice_pay' end, m.id::text, coalesce((select i.invoice_no from public.invoices i where i.establishment_id = p and i.id = m.invoice_id), m.reference),
        (select c.name from public.customers c where c.establishment_id = p and c.id = m.customer_id), l.a, l.v
      from public.money_moves m cross join lateral (values (private.acc_pay(m.method), m.htg_minor), (case when m.invoice_id is null then 'customers' else 'patients' end, -m.htg_minor)) l(a, v)
      where m.establishment_id = p and m.kind in ('debt_payment','invoice_payment','invoice_change')
    -- fakti klinik (ni non pasyan an ni non sèvis la: yon tès se yon enfòmasyon medikal)
    union all select n.created_at, 'invoice', n.id::text, i.invoice_no, null, l.a, l.v from public.invoice_lines n join public.invoices i on i.establishment_id = p and i.id = n.invoice_id
      cross join lateral (values ('patients', n.amount_htg), ('services', -n.amount_htg)) l(a, v) where n.establishment_id = p
    union all select d.decided_at, 'invoice_discount', d.id::text, i.invoice_no, d.reason, l.a, l.v from public.invoice_discounts d join public.invoices i on i.establishment_id = p and i.id = d.invoice_id
      cross join lateral (values ('discounts', d.amount_htg), ('patients', -d.amount_htg)) l(a, v) where d.establishment_id = p and d.status = 'approved'
    union all select x.voided_at, 'invoice_void', x.id::text, x.invoice_no, x.void_reason, l.a, l.v from iv x
      cross join lateral (values ('services', x.gross), ('discounts', -x.disc), ('patients', x.disc - x.gross)) l(a, v) where x.status = 'void'
    union all select x.insurer_paid_at, 'insurer_pay', x.id::text, x.invoice_no, (select n.name from public.insurers n where n.establishment_id = p and n.id = x.insurer_id), l.a, l.v from iv x
      cross join lateral (values ('bank', x.ins), ('patients', -x.ins)) l(a, v) where x.status <> 'void' and x.insurer_status = 'paid'
    -- stock
    union all select m.created_at, 'stock_' || m.kind, m.id::text, null, m.note, l.a, l.v from mv m
      cross join lateral (values ('stock', m.v), (m.other, -m.v)) l(a, v)
    -- founisè
    union all select e.created_at, 'supplier_pay', e.id::text, e.reference, (select s.name from public.suppliers s where s.establishment_id = p and s.id = e.supplier_id), l.a, l.v from public.supplier_entries e
      cross join lateral private.htg_at(p, e.currency, -e.amount_minor, e.created_at) h(v)
      cross join lateral (values ('suppliers', h.v), (private.acc_pay(e.method), -h.v)) l(a, v) where e.establishment_id = p and e.kind = 'payment'
    -- depans
    union all select e.spent_on::timestamp at time zone z.tz, 'expense', e.id::text, e.no::text, e.note, l.a, l.v from ex e, z
      cross join lateral (values (case e.category when 'utilities' then 'utilities' when 'supplies' then 'supplies' else e.category end, e.v), (private.acc_pay(e.method), -e.v)) l(a, v)
    union all select e.voided_at, 'expense_void', e.id::text, e.no::text, e.note, l.a, l.v from ex e
      cross join lateral (values (e.category, -e.v), (private.acc_pay(e.method), e.v)) l(a, v) where e.voided_at is not null
    -- diferans kès la lè yo konte l
    union all select c.closed_at, 'cash_count', c.id::text, null, c.close_note, l.a, l.v from public.cash_sessions c
      cross join (values ('HTG'), ('USD'), ('DOP')) k(cur)
      cross join lateral private.htg_at(p, k.cur::public.currency_code, coalesce((c.counted ->> k.cur)::bigint, 0) - coalesce((c.expected ->> k.cur)::bigint, 0), c.closed_at) h(v)
      cross join lateral (values ('cash', h.v), ('cash_diff', -h.v)) l(a, v)
      where c.establishment_id = p and c.closed_at is not null and c.counted is not null and c.expected is not null and not c.is_direct
    -- ekriti alamen
    union all select e.day::timestamp at time zone z.tz, 'manual', e.id::text, coalesce(e.ref, e.no::text), e.memo, l.account, l.amount
      from z, public.acc_entries e join public.acc_lines l on l.establishment_id = p and l.entry_id = e.id where e.establishment_id = p)
  select (r.at at time zone z.tz)::date, r.src, r.sid, r.ref, r.memo, r.acct, r.amt from raw r, z
  where (r.at at time zone z.tz)::date <= p_to and r.amt is distinct from 0;
$$;

create or replace function private.closed_to(p uuid) returns date language sql stable security definer set search_path = '' as $$
  select max(closed_to) from public.acc_closings where establishment_id = p and reopened_at is null;
$$;
create or replace function private.fy_start(p uuid, d date) returns date language sql stable security definer set search_path = '' as $$
  select case when make_date(extract(year from d)::int, m, 1) <= d then make_date(extract(year from d)::int, m, 1) else make_date(extract(year from d)::int - 1, m, 1) end
  from (select coalesce((select fy_month from public.acc_settings where establishment_id = p), 10) m) x;
$$;

-- Balans tout kont yo. open = anvan peryòd la; fy_open / fy_to = anvan ane fiskal ki gen "from" / "to" ladan l (pou rezilta ane pase yo).
create or replace function public.acc_overview(p_establishment uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare fa date; fb date; c record; res jsonb;
begin
  perform private.require_fin_read(p_establishment);
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 400 then raise exception 'BN:invalid_range' using errcode = '22023'; end if;
  fa := private.fy_start(p_establishment, p_from); fb := private.fy_start(p_establishment, p_to);
  select * into c from public.acc_closings where establishment_id = p_establishment and reopened_at is null order by closed_to desc limit 1;
  with b as materialized (select day, src, sid, acct, amt from private.acc_book(p_establishment, greatest(p_to, c.closed_to))),
  s as (select acct, coalesce(sum(amt) filter (where day < p_from), 0)::bigint o,
      coalesce(sum(amt) filter (where day between p_from and p_to and amt > 0), 0)::bigint d, coalesce(-sum(amt) filter (where day between p_from and p_to and amt < 0), 0)::bigint k,
      coalesce(sum(amt) filter (where day < fa), 0)::bigint fa, coalesce(sum(amt) filter (where day < fb), 0)::bigint fb from b group by acct)
  select jsonb_build_object('from', p_from, 'to', p_to, 'fy_from', fb, 'fy_month', coalesce((select fy_month from public.acc_settings where establishment_id = p_establishment), 10),
    'accounts', (select jsonb_agg(jsonb_build_object('key', a.key, 'code', a.code, 'name', a.name, 'type', a.type, 'custom', a.custom,
      'open', coalesce(s.o, 0), 'debit', coalesce(s.d, 0), 'credit', coalesce(s.k, 0), 'fy_open', coalesce(s.fa, 0), 'fy_to', coalesce(s.fb, 0)) order by a.code, a.key)
      from private.acc_chart(p_establishment) a left join s on s.acct = a.key),
    'no_cost', (select count(distinct sid) from b where amt is null and src like 'stock\_%' and day between p_from and p_to),
    'no_rate', (select count(distinct sid) from b where amt is null and src not like 'stock\_%' and day <= p_to),
    'closing', case when c.id is not null then jsonb_build_object('id', c.id, 'to', c.closed_to, 'at', c.closed_at,
      'drift', c.snapshot is distinct from coalesce((select jsonb_object_agg(acct, v) from (select acct, sum(amt)::bigint v from b where day <= c.closed_to group by acct having sum(amt) <> 0) q), '{}'::jsonb)) end)
  into res;
  return res;
end $$;

-- Jounal (tout ekriti yo) oswa gran liv yon kont.
create or replace function public.acc_journal(p_establishment uuid, p_from date, p_to date, p_account text default null, p_offset int default 0, p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_fin_read(p_establishment);
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 400 then raise exception 'BN:invalid_range' using errcode = '22023'; end if;
  return (with b as (select * from private.acc_book(p_establishment, p_to) where day >= p_from and amt is not null),
    l as (select day, src, sid, ref, memo, acct, sum(amt)::bigint v, min(acct) from b group by day, src, sid, ref, memo, acct having sum(amt) <> 0),
    e as (select day, src, sid, max(ref) ref, max(memo) memo, jsonb_agg(jsonb_build_object('k', acct, 'v', v) order by v desc) lines,
        coalesce(sum(v) filter (where acct = p_account), 0)::bigint own from l group by day, src, sid having p_account is null or bool_or(acct = p_account))
    select jsonb_build_object('total', (select count(*) from e), 'rows', coalesce((select jsonb_agg(to_jsonb(q) order by q.day desc, q.src, q.sid) from (
      select e.*, m.no, m.reverses, exists (select 1 from public.acc_entries r where r.establishment_id = p_establishment and e.src = 'manual' and r.reverses = m.id) reversed
      from e left join public.acc_entries m on m.establishment_id = p_establishment and e.src = 'manual' and m.id::text = e.sid
      order by e.day desc, e.src, e.sid offset greatest(coalesce(p_offset, 0), 0) limit least(greatest(coalesce(p_limit, 100), 1), 5000)) q), '[]'::jsonb)));
end $$;

create or replace function public.acc_add_entry(p_establishment uuid, p_op uuid, p_entry jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','acc_entry','x',p_entry); done jsonb; d date := (p_entry ->> 'day')::date; n bigint; l jsonb; i int := 0; total bigint := 0; v bigint; ls jsonb := p_entry -> 'lines';
begin
  perform private.require_write(p_establishment, 'reports.finance'); perform private.require_fin_read(p_establishment);
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  if d is null or d > private.haiti_today() or d < private.haiti_today() - 3660 then raise exception 'BN:invalid_date' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('acc:' || p_establishment::text, 0));
  if d <= private.closed_to(p_establishment) then raise exception 'BN:period_closed' using errcode = 'P0001'; end if;
  if jsonb_typeof(ls) is distinct from 'array' or jsonb_array_length(ls) not between 2 and 60 then raise exception 'BN:invalid_entry' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_entry ->> 'memo', ''))) not between 3 and 200 then raise exception 'BN:invalid_entry' using errcode = '22023'; end if;
  n := private.next_no(p_establishment, 'acc_entry');
  insert into public.acc_entries (establishment_id, id, no, day, memo, ref, actor_id)
  values (p_establishment, p_op, n, d, btrim(p_entry ->> 'memo'), private.text_or_null(p_entry ->> 'ref'), auth.uid());
  for l in select * from jsonb_array_elements(ls) loop
    i := i + 1; v := (l ->> 'amount')::bigint; total := total + v;
    if v is null or v = 0 or not exists (select 1 from private.acc_chart(p_establishment) a where a.key = l ->> 'account' and a.key <> 'retained') then raise exception 'BN:invalid_entry' using errcode = '22023'; end if;
    insert into public.acc_lines (establishment_id, entry_id, line_no, account, amount) values (p_establishment, p_op, i, l ->> 'account', v);
  end loop;
  if total <> 0 then raise exception 'BN:entry_unbalanced' using errcode = '22023'; end if;
  perform private.audit(p_establishment, 'acc.entry', 'acc_entry', p_op::text, jsonb_build_object('no', n, 'day', d));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('id', p_op, 'no', n));
end $$;

create or replace function public.acc_reverse_entry(p_establishment uuid, p_op uuid, p_entry uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','acc_reverse','e',p_entry,'r',p_reason); done jsonb; e public.acc_entries%rowtype; n bigint; d date;
begin
  perform private.require_write(p_establishment, 'reports.finance'); perform private.require_fin_read(p_establishment);
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  if length(btrim(coalesce(p_reason, ''))) not between 3 and 150 then raise exception 'BN:invalid_reason' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('acc:' || p_establishment::text, 0));
  select * into e from public.acc_entries where establishment_id = p_establishment and id = p_entry;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if e.reverses is not null or exists (select 1 from public.acc_entries where establishment_id = p_establishment and reverses = e.id) then raise exception 'BN:already_voided' using errcode = 'P0001'; end if;
  -- menm dat ak ekriti a, sof si peryòd li a fèmen
  d := case when e.day <= private.closed_to(p_establishment) then private.haiti_today() else e.day end;
  n := private.next_no(p_establishment, 'acc_entry');
  insert into public.acc_entries (establishment_id, id, no, day, memo, ref, reverses, actor_id) values (p_establishment, p_op, n, d, '↺ ' || e.no || ': ' || btrim(p_reason), e.ref, e.id, auth.uid());
  insert into public.acc_lines select establishment_id, p_op, line_no, account, -amount from public.acc_lines where establishment_id = p_establishment and entry_id = e.id;
  perform private.audit(p_establishment, 'acc.reversed', 'acc_entry', e.id::text, jsonb_build_object('no', e.no, 'reason', btrim(p_reason)));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('id', p_op, 'no', n));
end $$;

-- Chanje kòd ak non yon kont, oswa ajoute youn. Kalite yon kont ki deja la pa chanje.
create or replace function public.acc_save_account(p_establishment uuid, p_key text, p_code text, p_name text, p_type text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare ty text; k text := p_key;
begin
  perform private.require_write(p_establishment, 'reports.finance'); perform private.require_fin_read(p_establishment);
  if k is not null then
    select c.type into ty from private.acc_chart(p_establishment) c where c.key = k;
    if ty is null then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  elsif length(btrim(coalesce(p_name, ''))) < 2 or p_type is null then raise exception 'BN:invalid_account' using errcode = '22023';
  else k := 'c_' || replace(gen_random_uuid()::text, '-', ''); end if;
  if coalesce(p_code, '') !~ '^[0-9]{1,8}$' then raise exception 'BN:invalid_account' using errcode = '22023'; end if;
  if exists (select 1 from private.acc_chart(p_establishment) c where c.code = p_code and c.key <> k) then raise exception 'BN:account_code_used' using errcode = 'P0001'; end if;
  insert into public.acc_accounts (establishment_id, key, code, name, type, updated_by) values (p_establishment, k, p_code, private.text_or_null(p_name), coalesce(ty, p_type), auth.uid())
  on conflict (establishment_id, key) do update set code = excluded.code, name = excluded.name, updated_by = excluded.updated_by, updated_at = now();
  perform private.audit(p_establishment, 'acc.account', 'acc_account', k, jsonb_build_object('code', p_code));
  return k;
end $$;
create or replace function public.acc_save_year(p_establishment uuid, p_month int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_write(p_establishment, 'reports.finance'); perform private.require_fin_read(p_establishment);
  if p_month is null or p_month not between 1 and 12 then raise exception 'BN:invalid_date' using errcode = '22023'; end if;
  insert into public.acc_settings (establishment_id, fy_month) values (p_establishment, p_month) on conflict (establishment_id) do update set fy_month = excluded.fy_month, updated_at = now();
  perform private.audit(p_establishment, 'acc.year', 'settings', p_establishment::text, jsonb_build_object('month', p_month));
end $$;

create or replace function public.acc_close(p_establishment uuid, p_id uuid, p_to date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_write(p_establishment, 'establishment.manage'); perform private.require_fin_read(p_establishment);
  perform pg_advisory_xact_lock(hashtextextended('acc:' || p_establishment::text, 0));
  if exists (select 1 from public.acc_closings where establishment_id = p_establishment and id = p_id) then return; end if;
  if p_to is null or p_to >= private.haiti_today() or p_to <= private.closed_to(p_establishment) then raise exception 'BN:invalid_date' using errcode = '22023'; end if;
  insert into public.acc_closings (establishment_id, id, closed_to, snapshot, closed_by) values (p_establishment, p_id, p_to,
    coalesce((select jsonb_object_agg(acct, v) from (select acct, sum(amt)::bigint v from private.acc_book(p_establishment, p_to) group by acct having sum(amt) <> 0) q), '{}'::jsonb), auth.uid());
  perform private.audit(p_establishment, 'acc.closed', 'acc_closing', p_id::text, jsonb_build_object('to', p_to));
end $$;
create or replace function public.acc_reopen(p_establishment uuid, p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_write(p_establishment, 'establishment.manage'); perform private.require_fin_read(p_establishment);
  if length(btrim(coalesce(p_reason, ''))) not between 3 and 300 then raise exception 'BN:invalid_reason' using errcode = '22023'; end if;
  update public.acc_closings set reopened_by = auth.uid(), reopened_at = now(), reason = btrim(p_reason)
    where establishment_id = p_establishment and id = p_id and reopened_at is null and closed_to = private.closed_to(p_establishment);
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.audit(p_establishment, 'acc.reopened', 'acc_closing', p_id::text, jsonb_build_object('reason', btrim(p_reason)));
end $$;

create or replace function private.expense_open_period() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.spent_on <= private.closed_to(new.establishment_id) then raise exception 'BN:period_closed' using errcode = 'P0001'; end if;
  return new;
end $$;
create or replace trigger expenses_open_period before insert on public.expenses for each row execute function private.expense_open_period();

do $do$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'private'::regnamespace
      and p.proname in ('log_rate','htg_at','invoice_dates','acc_chart','acc_pay','acc_book','closed_to','fy_start','expense_open_period') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('acc_overview','acc_journal','acc_add_entry','acc_reverse_entry','acc_save_account','acc_save_year','acc_close','acc_reopen') loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $do$;
