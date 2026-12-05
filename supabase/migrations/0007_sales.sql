-- Faz 5A: vant ak kès.
--  * Vant yo an HTG. Sèvè a rekalkile TOUT montan yo; aparèy la pa janm deside yon pri.
--  * Stock soti an FEFO (sa ki ekspire an premye soti anvan). Lo ekspire pa ka vann.
--  * Jounal vant, peman, dèt ak retou yo: ajoute sèlman.
--  * Nouvo tablo yo pa gen okenn aksè dirèk: tout lekti ak ekriti pase nan fonksyon ki verifye wòl la.

insert into public.role_permissions (role, permission) values
  ('owner','returns.decide'), ('manager','returns.decide'), ('pharmacist','returns.decide'),
  ('pharmacist','cash.own')
on conflict do nothing;

-- ---------- Nimero pa famasi ----------
-- Ansyen nimero mouvman yo te komen pou tout platfòm nan (yon famasi te ka devine aktivite lòt yo).
create table if not exists private.counters (
  establishment_id uuid not null,
  name text not null,
  value bigint not null,
  primary key (establishment_id, name)
);
create or replace function private.next_no(p uuid, k text) returns bigint
language sql security definer set search_path = '' as $$
  insert into private.counters as c (establishment_id, name, value) values (p, k, 1)
  on conflict (establishment_id, name) do update set value = c.value + 1
  returning value;
$$;
alter table public.stock_movements alter column id drop identity if exists;
alter table public.stock_movements drop constraint if exists stock_movements_pkey;
-- unique (establishment_id, id) ki te la deja a se kle a kounye a.
insert into private.counters as c (establishment_id, name, value)
  select establishment_id, 'movement', max(id) from public.stock_movements group by establishment_id
on conflict (establishment_id, name) do update set value = greatest(c.value, excluded.value);
create or replace function private.number_movement() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.id := private.next_no(new.establishment_id, 'movement');
  return new;
end $$;
create or replace trigger movements_a_number before insert on public.stock_movements for each row execute function private.number_movement();

alter table public.stock_movements drop constraint if exists stock_movements_kind_check;
alter table public.stock_movements add constraint stock_movements_kind_check check (kind in ('in','out','adjust','count','sale','void','return'));

alter table public.products add column if not exists tax_exempt boolean not null default false;

-- ---------- Tablo yo ----------
create table if not exists public.sales_settings (
  establishment_id uuid primary key references public.establishments(id) on delete restrict,
  max_discount_bp int not null default 0 check (max_discount_bp between 0 and 10000),   -- 100 = 1%
  tax_enabled boolean not null default false,
  tax_rate_bp int not null default 1000 check (tax_rate_bp between 0 and 5000),
  tax_included boolean not null default true,
  tax_number text check (length(tax_number) <= 40),
  usd_rate bigint check (usd_rate between 1 and 10000000000000),   -- HTG pou 1 inite, x 1 000 000
  dop_rate bigint check (dop_rate between 1 and 10000000000000),
  receipt_footer text check (length(receipt_footer) <= 200),
  updated_at timestamptz not null default now()
);

-- Fich kliyan MINIMÒM pou kredi. Pa gen okenn enfòmasyon medikal.
create table if not exists public.customers (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 120),
  phone text check (length(phone) <= 40),
  credit_limit_minor bigint not null default 0 check (credit_limit_minor between 0 and 100000000000),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id)
);

create table if not exists public.cash_sessions (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  opened_by uuid not null,
  opened_at timestamptz not null default now(),
  opening jsonb not null,          -- {"HTG": n, "USD": n, "DOP": n}
  closed_by uuid,
  closed_at timestamptz,
  counted jsonb,
  expected jsonb,
  close_note text check (length(close_note) <= 500),
  primary key (establishment_id, id)
);
create unique index if not exists one_open_cash_per_user on public.cash_sessions (establishment_id, opened_by) where closed_at is null;

create table if not exists public.approval_requests (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  requested_by uuid not null,
  needs text[] not null,
  fingerprint text not null,
  summary jsonb not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','used','cancelled')),
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes',
  primary key (establishment_id, id)
);
create index if not exists approvals_pending_idx on public.approval_requests (establishment_id, created_at) where status = 'pending';

create table if not exists public.sales (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  receipt_no bigint not null,
  session_id uuid not null,
  cashier_id uuid not null,
  customer_id uuid,
  subtotal_minor bigint not null check (subtotal_minor >= 0),
  discount_bp int not null check (discount_bp between 0 and 10000),
  discount_minor bigint not null check (discount_minor >= 0),
  tax_minor bigint not null check (tax_minor >= 0),
  tax_rate_bp int,                 -- null = taks pa t aktive
  tax_included boolean not null,
  total_minor bigint not null check (total_minor >= 0),
  paid_minor bigint not null check (paid_minor >= 0),        -- lajan ak mobil, apre monnen
  credit_minor bigint not null check (credit_minor >= 0),
  change_minor bigint not null check (change_minor >= 0),
  approval_id uuid,
  approved_by uuid,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  unique (establishment_id, receipt_no),
  foreign key (establishment_id, session_id) references public.cash_sessions (establishment_id, id),
  foreign key (establishment_id, customer_id) references public.customers (establishment_id, id),
  check (paid_minor + credit_minor = total_minor)
);
create index if not exists sales_time_idx on public.sales (establishment_id, created_at desc);
create index if not exists sales_session_idx on public.sales (establishment_id, session_id);

create table if not exists public.sale_lines (
  establishment_id uuid not null,
  sale_id uuid not null,
  line_no int not null,
  product_id uuid not null,
  product_name text not null,
  unit_level text not null,
  unit_label text not null,        -- non inite baz la
  unit_factor int not null check (unit_factor > 0),
  quantity bigint not null check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  gross_minor bigint not null,
  discount_minor bigint not null,
  tax_minor bigint not null,
  total_minor bigint not null check (total_minor >= 0),
  is_regulated boolean not null,
  primary key (establishment_id, sale_id, line_no),
  foreign key (establishment_id, sale_id) references public.sales (establishment_id, id),
  foreign key (establishment_id, product_id) references public.products (establishment_id, id)
);
create index if not exists sale_lines_product_idx on public.sale_lines (establishment_id, product_id);

create table if not exists public.sale_allocations (
  establishment_id uuid not null,
  sale_id uuid not null,
  line_no int not null,
  lot_id uuid not null,
  base_qty bigint not null check (base_qty > 0),
  primary key (establishment_id, sale_id, line_no, lot_id),
  foreign key (establishment_id, sale_id, line_no) references public.sale_lines (establishment_id, sale_id, line_no),
  foreign key (establishment_id, lot_id) references public.lots (establishment_id, id)
);
-- Foto pri acha a lè vant lan fèt (pou benefis la, Faz 5C). Null = pri acha pa t konnen.
create table if not exists public.sale_costs (
  establishment_id uuid not null,
  sale_id uuid not null,
  line_no int not null,
  lot_id uuid not null,
  cost_minor bigint,
  currency public.currency_code,
  primary key (establishment_id, sale_id, line_no, lot_id),
  foreign key (establishment_id, sale_id, line_no, lot_id) references public.sale_allocations (establishment_id, sale_id, line_no, lot_id)
);

create table if not exists public.sale_voids (
  establishment_id uuid not null,
  sale_id uuid not null,
  reason text not null check (length(btrim(reason)) between 3 and 300),
  voided_by uuid not null,
  voided_at timestamptz not null default now(),
  primary key (establishment_id, sale_id),
  foreign key (establishment_id, sale_id) references public.sales (establishment_id, id)
);

create table if not exists public.sale_returns (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  sale_id uuid not null,
  reason text not null check (length(btrim(reason)) between 3 and 300),
  refund_minor bigint not null check (refund_minor >= 0),
  debt_part_minor bigint not null check (debt_part_minor >= 0),
  money_method text check (money_method in ('cash','moncash','natcash')),
  recorded_by uuid not null,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  foreign key (establishment_id, sale_id) references public.sales (establishment_id, id)
);
create index if not exists returns_sale_idx on public.sale_returns (establishment_id, sale_id);
create table if not exists public.return_lines (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  return_id uuid not null,
  sale_id uuid not null,
  line_no int not null,
  quantity bigint not null check (quantity > 0),
  refund_minor bigint not null check (refund_minor >= 0),
  primary key (establishment_id, id),
  foreign key (establishment_id, return_id) references public.sale_returns (establishment_id, id),
  foreign key (establishment_id, sale_id, line_no) references public.sale_lines (establishment_id, sale_id, line_no)
);
create unique index if not exists return_lines_once on public.return_lines (establishment_id, return_id, line_no);
create index if not exists return_lines_line_idx on public.return_lines (establishment_id, sale_id, line_no);
-- Desizyon sou pwodwi ki an karantèn. Si pa gen liy, li toujou an karantèn.
create table if not exists public.return_decisions (
  establishment_id uuid not null,
  return_line_id uuid not null,
  decision text not null check (decision in ('restock','discard')),
  note text check (length(note) <= 300),
  decided_by uuid not null,
  decided_at timestamptz not null default now(),
  primary key (establishment_id, return_line_id),
  foreign key (establishment_id, return_line_id) references public.return_lines (establishment_id, id)
);

-- Tout lajan ki antre oswa soti (kach ak mobil). Montan an siyen.
create table if not exists public.money_moves (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  session_id uuid not null,
  kind text not null check (kind in ('sale','change','void','refund','debt_payment')),
  method text not null check (method in ('cash','moncash','natcash')),
  currency public.currency_code not null,
  amount_minor bigint not null check (amount_minor <> 0),
  htg_minor bigint not null,
  rate bigint not null,
  reference text check (length(reference) <= 80),
  sale_id uuid,
  customer_id uuid,
  actor_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  foreign key (establishment_id, session_id) references public.cash_sessions (establishment_id, id),
  foreign key (establishment_id, sale_id) references public.sales (establishment_id, id),
  foreign key (establishment_id, customer_id) references public.customers (establishment_id, id)
);
create index if not exists money_session_idx on public.money_moves (establishment_id, session_id);
create index if not exists money_sale_idx on public.money_moves (establishment_id, sale_id);
-- Yon referans MonCash/NatCash pa ka sèvi de fwa pou resevwa lajan.
create unique index if not exists mobile_reference_once on public.money_moves (establishment_id, method, upper(reference))
  where method <> 'cash' and kind in ('sale','debt_payment');

-- Dèt kliyan: pozitif = kliyan an dwe plis.
create table if not exists public.customer_entries (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  customer_id uuid not null,
  kind text not null check (kind in ('sale','payment','void','return')),
  amount_minor bigint not null check (amount_minor <> 0),
  sale_id uuid,
  actor_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  foreign key (establishment_id, customer_id) references public.customers (establishment_id, id)
);
create index if not exists customer_entries_idx on public.customer_entries (establishment_id, customer_id);

do $do$
declare t text;
begin
  foreach t in array array['sales','sale_lines','sale_allocations','sale_costs','sale_voids','sale_returns','return_lines','return_decisions','money_moves','customer_entries'] loop
    execute format('create or replace trigger %I before update or delete on public.%I for each row execute function private.forbid_change()', t || '_append_only', t);
    execute format('create or replace trigger %I before truncate on public.%I for each statement execute function private.forbid_change()', t || '_no_truncate', t);
  end loop;
  -- Pa gen okenn aksè dirèk. RLS aktif san politik = anyen pa pase, menm si yon dwa ta ajoute pa erè.
  foreach t in array array['sales_settings','customers','cash_sessions','approval_requests','sales','sale_lines','sale_allocations','sale_costs','sale_voids','sale_returns','return_lines','return_decisions','money_moves','customer_entries'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $do$;
revoke all on private.counters from public, anon, authenticated;
alter table private.counters enable row level security;

-- ---------- Fonksyon entèn ----------
create or replace function private.rate_of(p uuid, cur text) returns bigint
language plpgsql stable security definer set search_path = '' as $$
declare r bigint;
begin
  if cur = 'HTG' then return 1000000; end if;
  select case cur when 'USD' then usd_rate when 'DOP' then dop_rate end into r from public.sales_settings where establishment_id = p;
  if r is null then raise exception 'BN:rate_missing' using errcode = 'P0001'; end if;
  return r;
end $$;
create or replace function private.to_htg(amount bigint, rate bigint) returns bigint
language sql immutable set search_path = '' as $$
  select round(amount::numeric * rate / 1000000)::bigint;
$$;
create or replace function private.balance_of(p uuid, c uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount_minor), 0)::bigint from public.customer_entries where establishment_id = p and customer_id = c;
$$;
create or replace function private.my_open_cash(p uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  -- "for share": kès la pa ka fèmen pandan vant lan ap anrejistre
  select id into sid from public.cash_sessions where establishment_id = p and opened_by = auth.uid() and closed_at is null for share;
  if sid is null then raise exception 'BN:cash_closed' using errcode = 'P0001'; end if;
  return sid;
end $$;
-- Kantite lajan ki dwe nan yon kès, pa deviz (kach sèlman).
create or replace function private.cash_expected(p uuid, s uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_object_agg(c.cur, coalesce((cs.opening ->> c.cur)::bigint, 0) + coalesce(m.total, 0))
  from public.cash_sessions cs
  cross join (values ('HTG'), ('USD'), ('DOP')) c(cur)
  left join (select currency::text cur, sum(amount_minor)::bigint total from public.money_moves
             where establishment_id = p and session_id = s and method = 'cash' group by currency) m on m.cur = c.cur
  where cs.establishment_id = p and cs.id = s;
$$;
create or replace function private.check_cash_amounts(x jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare cur text; v bigint; out jsonb := '{}';
begin
  if jsonb_typeof(x) is distinct from 'object' or exists (select 1 from jsonb_object_keys(x) k where k not in ('HTG','USD','DOP')) then
    raise exception 'BN:invalid_amount' using errcode = '22023';
  end if;
  foreach cur in array array['HTG','USD','DOP'] loop
    v := coalesce((x ->> cur)::bigint, 0);
    if v < 0 or v > 100000000000 then raise exception 'BN:invalid_amount' using errcode = '22023'; end if;
    out := out || jsonb_build_object(cur, v);
  end loop;
  return out;
end $$;

-- Kalkil ofisyèl yon vant. Pa ekri anyen.
-- x = {lines:[{product_id, level, quantity}], discount_bp, customer_id, credit_minor}
create or replace function private.quote_sale(p uuid, x jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare cfg public.sales_settings%rowtype; item jsonb; pr record; un record; lines jsonb := '[]'; i int := 0; n int;
  qty bigint; price bigint; subtotal bigint := 0; disc_bp int := coalesce((x ->> 'discount_bp')::int, 0);
  discount bigint; running bigint := 0; given bigint := 0; share bigint; net bigint; tax bigint; line_total bigint;
  total bigint := 0; tax_total bigint := 0; out_lines jsonb := '[]'; needs text[] := '{}'; regulated boolean := false;
  credit bigint := coalesce((x ->> 'credit_minor')::bigint, 0); cust uuid := (x ->> 'customer_id')::uuid; cust_limit bigint;
begin
  select * into cfg from public.sales_settings where establishment_id = p;
  if jsonb_typeof(x -> 'lines') is distinct from 'array' then raise exception 'BN:empty_cart' using errcode = '22023'; end if;
  n := jsonb_array_length(x -> 'lines');
  if n < 1 or n > 100 then raise exception 'BN:empty_cart' using errcode = '22023'; end if;
  if disc_bp < 0 or disc_bp > 10000 then raise exception 'BN:invalid_discount' using errcode = '22023'; end if;
  for item in select * from jsonb_array_elements(x -> 'lines') loop
    select * into pr from public.products where establishment_id = p and id = (item ->> 'product_id')::uuid;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    if pr.status <> 'active' then raise exception 'BN:archived' using errcode = 'P0001'; end if;
    select * into un from public.product_units where establishment_id = p and product_id = pr.id and level = coalesce(item ->> 'level', 'base');
    if not found then raise exception 'BN:invalid_units' using errcode = '22023'; end if;
    if un.price_minor is null then raise exception 'BN:no_price' using errcode = 'P0001'; end if;
    qty := (item ->> 'quantity')::bigint;
    if qty is null or qty < 1 or qty > 100000 then raise exception 'BN:invalid_quantity' using errcode = '22023'; end if;
    price := private.to_htg(un.price_minor, private.rate_of(p, pr.currency::text));
    subtotal := subtotal + price * qty;
    regulated := regulated or pr.is_regulated;
    lines := lines || jsonb_build_object('product_id', pr.id, 'name', pr.name, 'level', un.level, 'factor', un.factor, 'base_unit', pr.base_unit,
      'quantity', qty, 'unit_price_minor', price, 'gross_minor', price * qty, 'regulated', pr.is_regulated, 'tax_exempt', pr.tax_exempt);
  end loop;
  if subtotal > 100000000000 then raise exception 'BN:invalid_amount' using errcode = '22023'; end if;
  discount := round(subtotal::numeric * disc_bp / 10000)::bigint;
  for item in select * from jsonb_array_elements(lines) loop
    i := i + 1;
    -- rabè a pataje sou liy yo ak total kimilatif: sòm nan toujou egzak
    running := running + (item ->> 'gross_minor')::bigint;
    share := case when subtotal = 0 then 0 else round(discount::numeric * running / subtotal)::bigint end - given;
    given := given + share;
    net := (item ->> 'gross_minor')::bigint - share;
    tax := 0; line_total := net;
    if coalesce(cfg.tax_enabled, false) and not (item ->> 'tax_exempt')::boolean then
      if cfg.tax_included then tax := round(net::numeric * cfg.tax_rate_bp / (10000 + cfg.tax_rate_bp))::bigint;
      else tax := round(net::numeric * cfg.tax_rate_bp / 10000)::bigint; line_total := net + tax;
      end if;
    end if;
    total := total + line_total; tax_total := tax_total + tax;
    out_lines := out_lines || (item || jsonb_build_object('line_no', i, 'discount_minor', share, 'tax_minor', tax, 'total_minor', line_total));
  end loop;

  if credit < 0 or credit > total then raise exception 'BN:invalid_amount' using errcode = '22023'; end if;
  if cust is not null then
    select credit_limit_minor into cust_limit from public.customers where establishment_id = p and id = cust;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  end if;
  if credit > 0 and cust is null then raise exception 'BN:customer_required' using errcode = '22023'; end if;
  if disc_bp > coalesce(cfg.max_discount_bp, 0) and not private.has_permission(p, 'sales.approve') then needs := array_append(needs, 'discount'); end if;
  if credit > 0 and private.balance_of(p, cust) + credit > cust_limit and not private.has_permission(p, 'sales.approve') then
    needs := array_append(needs, 'credit');
  end if;
  if regulated and not private.has_permission(p, 'stock.regulated') then needs := array_append(needs, 'regulated'); end if;

  return jsonb_build_object('lines', out_lines, 'subtotal_minor', subtotal, 'discount_bp', disc_bp, 'discount_minor', discount,
    'tax_minor', tax_total, 'tax_rate_bp', case when coalesce(cfg.tax_enabled, false) then cfg.tax_rate_bp end,
    'tax_included', coalesce(cfg.tax_included, true), 'total_minor', total, 'credit_minor', credit, 'customer_id', cust, 'needs', to_jsonb(needs));
end $$;
-- Anprent sa ki apwouve a: si anyen chanje (pwodwi, kantite, pri, kliyan, kredi), apwobasyon an pa valab ankò.
create or replace function private.sale_fingerprint(q jsonb) returns text language sql immutable set search_path = '' as $$
  select md5(jsonb_build_object(
    'l', (select jsonb_agg(jsonb_build_array(l ->> 'product_id', l ->> 'level', l -> 'quantity', l -> 'unit_price_minor') order by (l ->> 'line_no')::int) from jsonb_array_elements(q -> 'lines') l),
    'd', q -> 'discount_bp', 'c', q -> 'customer_id', 'k', q -> 'credit_minor', 't', q -> 'total_minor')::text);
$$;
create or replace function private.can_decide(p uuid, needs text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select (not needs && array['discount','credit'] or private.has_permission(p, 'sales.approve'))
     and (not 'regulated' = any(needs) or private.has_permission(p, 'stock.regulated'));
$$;

-- ---------- RPC ----------
create or replace function public.save_sales_settings(p_establishment uuid, p_settings jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare old public.sales_settings%rowtype; new_row public.sales_settings%rowtype;
begin
  perform private.require_write(p_establishment, 'establishment.manage');
  insert into public.sales_settings (establishment_id) values (p_establishment) on conflict do nothing;
  select * into old from public.sales_settings where establishment_id = p_establishment for update;
  new_row := jsonb_populate_record(old, p_settings - 'establishment_id' - 'updated_at');
  new_row.tax_number := private.text_or_null(new_row.tax_number);
  new_row.receipt_footer := private.text_or_null(new_row.receipt_footer);
  -- Sèlman pwopriyetè a chanje to chanj yo, limit rabè, taks ak resi.
  update public.sales_settings set max_discount_bp = new_row.max_discount_bp, tax_enabled = new_row.tax_enabled,
    tax_rate_bp = new_row.tax_rate_bp, tax_included = new_row.tax_included, tax_number = new_row.tax_number,
    usd_rate = new_row.usd_rate, dop_rate = new_row.dop_rate, receipt_footer = new_row.receipt_footer, updated_at = now()
  where establishment_id = p_establishment;
  perform private.audit(p_establishment, 'sales.settings', 'settings', p_establishment::text,
    jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new_row)));
end $$;

create or replace function public.set_product_tax(p_establishment uuid, p_product uuid, p_exempt boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_write(p_establishment, 'establishment.manage');
  update public.products set tax_exempt = p_exempt, updated_at = clock_timestamp() where establishment_id = p_establishment and id = p_product;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.audit(p_establishment, 'product.tax', 'product', p_product::text, jsonb_build_object('exempt', p_exempt));
end $$;

create or replace function public.save_customer(p_establishment uuid, p_customer jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cid uuid := (p_customer ->> 'id')::uuid; old public.customers%rowtype; lim bigint;
begin
  perform private.require_write(p_establishment, 'sales.create');
  if cid is null then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  -- id la soti sou aparèy la: menm demann de fwa pa kreye de kliyan
  perform pg_advisory_xact_lock(hashtextextended(p_establishment::text || cid::text, 0));
  select * into old from public.customers where establishment_id = p_establishment and id = cid for update;
  lim := coalesce((p_customer ->> 'credit_limit_minor')::bigint, old.credit_limit_minor, 0);
  if lim is distinct from coalesce(old.credit_limit_minor, 0) and not private.has_permission(p_establishment, 'sales.approve') then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  insert into public.customers (establishment_id, id, name, phone, credit_limit_minor, created_by)
  values (p_establishment, cid, btrim(p_customer ->> 'name'), private.text_or_null(p_customer ->> 'phone'), lim, auth.uid())
  on conflict (establishment_id, id) do update set name = excluded.name, phone = excluded.phone, credit_limit_minor = excluded.credit_limit_minor;
  perform private.audit(p_establishment, case when old.id is null then 'customer.created' else 'customer.updated' end, 'customer', cid::text,
    jsonb_build_object('limit_before', old.credit_limit_minor, 'limit_after', lim));
  return cid;
end $$;

create or replace function public.open_cash(p_establishment uuid, p_op uuid, p_opening jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','cash_open','x',p_opening); done jsonb; sid uuid; amounts jsonb; last_counted jsonb;
begin
  perform private.require_write(p_establishment, 'cash.own');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  amounts := private.check_cash_amounts(p_opening);
  perform pg_advisory_xact_lock(hashtextextended('cash:' || p_establishment::text || auth.uid()::text, 0));
  if exists (select 1 from public.cash_sessions where establishment_id = p_establishment and opened_by = auth.uid() and closed_at is null) then
    raise exception 'BN:cash_already_open' using errcode = 'P0001';
  end if;
  -- Lajan ouvèti a se dènye kont kès la. Sèlman yon apwobatè ka ouvri ak yon lòt montan.
  select cs.counted into last_counted from public.cash_sessions cs
    where cs.establishment_id = p_establishment and cs.closed_at is not null order by cs.closed_at desc, cs.id desc limit 1;
  if last_counted is not null and amounts is distinct from private.check_cash_amounts(last_counted)
     and not private.has_permission(p_establishment, 'sales.approve') then
    raise exception 'BN:opening_mismatch' using errcode = '42501';
  end if;
  insert into public.cash_sessions (establishment_id, opened_by, opening) values (p_establishment, auth.uid(), amounts) returning id into sid;
  perform private.audit(p_establishment, 'cash.opened', 'cash', sid::text, jsonb_build_object('opening', amounts));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('session_id', sid));
end $$;

create or replace function public.close_cash(p_establishment uuid, p_op uuid, p_session uuid, p_counted jsonb, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','cash_close','s',p_session,'x',p_counted,'n',p_note); done jsonb; s record; amounts jsonb; exp jsonb;
begin
  perform private.require_write(p_establishment, 'cash.own');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  amounts := private.check_cash_amounts(p_counted);
  select * into s from public.cash_sessions where establishment_id = p_establishment and id = p_session for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if s.closed_at is not null then raise exception 'BN:cash_closed' using errcode = 'P0001'; end if;
  if s.opened_by <> auth.uid() and not private.has_permission(p_establishment, 'sales.approve') then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  exp := private.cash_expected(p_establishment, p_session);
  update public.cash_sessions set closed_by = auth.uid(), closed_at = clock_timestamp(), counted = amounts, expected = exp,
    close_note = private.text_or_null(p_note) where establishment_id = p_establishment and id = p_session;
  perform private.audit(p_establishment, 'cash.closed', 'cash', p_session::text, jsonb_build_object('counted', amounts, 'expected', exp));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('counted', amounts, 'expected', exp));
end $$;

create or replace function public.quote_sale(p_establishment uuid, p_sale jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission(p_establishment, 'sales.create') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  return private.quote_sale(p_establishment, p_sale);
end $$;

create or replace function public.request_approval(p_establishment uuid, p_id uuid, p_sale jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare q jsonb; needs text[]; who text;
begin
  perform private.require_write(p_establishment, 'sales.create');
  if p_id is null then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_establishment::text || p_id::text, 0));
  if exists (select 1 from public.approval_requests where establishment_id = p_establishment and id = p_id and requested_by = auth.uid()) then
    return p_id;
  end if;
  q := private.quote_sale(p_establishment, p_sale);
  needs := array(select jsonb_array_elements_text(q -> 'needs'));
  if cardinality(needs) = 0 then raise exception 'BN:approval_not_needed' using errcode = 'P0001'; end if;
  if (select count(*) from public.approval_requests where establishment_id = p_establishment and requested_by = auth.uid()
      and status = 'pending' and expires_at > now()) >= 10 then
    raise exception 'BN:too_many_requests' using errcode = 'P0001';
  end if;
  select u.email::text into who from auth.users u where u.id = auth.uid();
  insert into public.approval_requests (establishment_id, id, requested_by, needs, fingerprint, summary)
  values (p_establishment, p_id, auth.uid(), needs, private.sale_fingerprint(q),
    q || jsonb_build_object('requester', who, 'customer_name', (select name from public.customers where establishment_id = p_establishment and id = (q ->> 'customer_id')::uuid)));
  return p_id;
end $$;

create or replace function public.decide_approval(p_establishment uuid, p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  perform private.require_write(p_establishment, 'catalog.view');
  select * into a from public.approval_requests where establishment_id = p_establishment and id = p_id for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if a.requested_by = auth.uid() then
    -- moun ki mande a ka sèlman anile demann li
    if p_approve then raise exception 'BN:forbidden' using errcode = '42501'; end if;
    update public.approval_requests set status = 'cancelled', decided_by = auth.uid(), decided_at = now()
      where establishment_id = p_establishment and id = p_id and status in ('pending','approved');
    return;
  end if;
  if not private.can_decide(p_establishment, a.needs) then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  if a.status <> 'pending' or a.expires_at <= now() then raise exception 'BN:approval_invalid' using errcode = 'P0001'; end if;
  update public.approval_requests set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now()
    where establishment_id = p_establishment and id = p_id;
  perform private.audit(p_establishment, case when p_approve then 'approval.approved' else 'approval.rejected' end, 'approval', p_id::text,
    jsonb_build_object('needs', a.needs, 'total', a.summary -> 'total_minor', 'requested_by', a.requested_by));
end $$;

-- p_sale = {lines, discount_bp, customer_id, credit_minor, expected_total_minor, approval_id,
--           payments:[{method, currency, amount_minor, reference}]}
create or replace function public.create_sale(p_establishment uuid, p_op uuid, p_sale jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','sale','x',p_sale); done jsonb; sid uuid; q jsonb; needs text[]; appr record;
  approver uuid; pay jsonb; method text; cur text; amount bigint; rate bigint; htg bigint; ref text;
  total bigint; credit bigint; tendered bigint := 0; cash_htg bigint := 0; mobile_htg bigint := 0; change bigint; due bigint;
  sale uuid := gen_random_uuid(); no bigint; cust uuid; line jsonb; need_qty bigint; take bigint; lot record; mop uuid; unit_cost record;
begin
  perform private.require_write(p_establishment, 'sales.create');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  sid := private.my_open_cash(p_establishment);
  cust := (p_sale ->> 'customer_id')::uuid;
  if cust is not null then   -- de vant kredi pou menm kliyan an pa ka depase limit la an menm tan
    perform 1 from public.customers where establishment_id = p_establishment and id = cust for update;
  end if;
  -- Bloke tout lo yo nan menm lòd la ANVAN nou ekri, pou de vant pa bloke youn lòt.
  perform 1 from public.lots l where l.establishment_id = p_establishment
    and l.product_id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(case when jsonb_typeof(p_sale -> 'lines') = 'array' then p_sale -> 'lines' else '[]'::jsonb end) e)
    order by l.id for update;
  q := private.quote_sale(p_establishment, p_sale);
  total := (q ->> 'total_minor')::bigint;
  credit := (q ->> 'credit_minor')::bigint;
  if (p_sale ->> 'expected_total_minor')::bigint is distinct from total then
    raise exception 'BN:price_changed' using errcode = 'P0001';
  end if;
  needs := array(select jsonb_array_elements_text(q -> 'needs'));
  if cardinality(needs) > 0 then
    select * into appr from public.approval_requests where establishment_id = p_establishment and id = (p_sale ->> 'approval_id')::uuid for update;
    if not found then raise exception 'BN:approval_required' using errcode = '42501'; end if;
    if appr.status <> 'approved' or appr.requested_by <> auth.uid() or appr.expires_at <= now()
       or appr.fingerprint <> private.sale_fingerprint(q) or not needs <@ appr.needs then
      raise exception 'BN:approval_invalid' using errcode = 'P0001';
    end if;
    update public.approval_requests set status = 'used' where establishment_id = p_establishment and id = appr.id;
    approver := appr.decided_by;
  end if;

  -- Peman yo
  due := total - credit;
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
  if tendered < due then raise exception 'BN:payment_short' using errcode = 'P0001'; end if;
  change := tendered - due;
  -- Se sèlman kach ki ka bay monnen
  if mobile_htg > due or change > cash_htg then raise exception 'BN:payment_over' using errcode = 'P0001'; end if;

  no := private.next_no(p_establishment, 'receipt');
  insert into public.sales (establishment_id, id, receipt_no, session_id, cashier_id, customer_id, subtotal_minor, discount_bp, discount_minor,
    tax_minor, tax_rate_bp, tax_included, total_minor, paid_minor, credit_minor, change_minor, approval_id, approved_by, created_at)
  values (p_establishment, sale, no, sid, auth.uid(), cust, (q ->> 'subtotal_minor')::bigint, (q ->> 'discount_bp')::int, (q ->> 'discount_minor')::bigint,
    (q ->> 'tax_minor')::bigint, (q ->> 'tax_rate_bp')::int, (q ->> 'tax_included')::boolean, total, due, credit, change,
    case when cardinality(needs) > 0 then (p_sale ->> 'approval_id')::uuid end, approver, clock_timestamp());

  for pay in select * from jsonb_array_elements(coalesce(p_sale -> 'payments', '[]'::jsonb)) loop
    method := pay ->> 'method'; cur := coalesce(pay ->> 'currency', 'HTG'); amount := (pay ->> 'amount_minor')::bigint;
    rate := private.rate_of(p_establishment, cur);
    ref := case when method <> 'cash' then btrim(pay ->> 'reference') end;
    insert into public.money_moves (establishment_id, session_id, kind, method, currency, amount_minor, htg_minor, rate, reference, sale_id, customer_id, actor_id)
    values (p_establishment, sid, 'sale', method, cur::public.currency_code, amount, private.to_htg(amount, rate), rate, ref, sale, cust, auth.uid());
  end loop;
  if change > 0 then
    insert into public.money_moves (establishment_id, session_id, kind, method, currency, amount_minor, htg_minor, rate, sale_id, actor_id)
    values (p_establishment, sid, 'change', 'cash', 'HTG', -change, -change, 1000000, sale, auth.uid());
  end if;
  if credit > 0 then
    insert into public.customer_entries (establishment_id, customer_id, kind, amount_minor, sale_id, actor_id)
    values (p_establishment, cust, 'sale', credit, sale, auth.uid());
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
    if need_qty > 0 then raise exception 'BN:stock_insufficient' using errcode = 'P0001'; end if;
  end loop;

  perform private.audit(p_establishment, 'sale.created', 'sale', sale::text,
    jsonb_build_object('receipt', no, 'total', total, 'discount', q -> 'discount_minor', 'credit', credit, 'approved_by', approver));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('sale_id', sale, 'receipt_no', no, 'change_minor', change));
end $$;

-- Anilasyon: vant antye, sèlman toutotan kès vant lan toujou louvri.
create or replace function public.void_sale(p_establishment uuid, p_op uuid, p_sale uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','void','s',p_sale,'r',p_reason); done jsonb; s record; ses record; a record; m record; i int := 0;
begin
  perform private.require_write(p_establishment, 'sales.approve');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  select * into s from public.sales where establishment_id = p_establishment and id = p_sale;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sale:' || p_sale::text, 0));
  if exists (select 1 from public.sale_voids where establishment_id = p_establishment and sale_id = p_sale) then
    raise exception 'BN:already_voided' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.sale_returns where establishment_id = p_establishment and sale_id = p_sale) then
    raise exception 'BN:has_returns' using errcode = 'P0001';
  end if;
  select * into ses from public.cash_sessions where establishment_id = p_establishment and id = s.session_id for share;
  if ses.closed_at is not null then raise exception 'BN:void_closed' using errcode = 'P0001'; end if;
  if s.customer_id is not null then
    perform 1 from public.customers where establishment_id = p_establishment and id = s.customer_id for update;
  end if;
  if s.credit_minor > 0 and private.balance_of(p_establishment, s.customer_id) < s.credit_minor then
    raise exception 'BN:debt_paid' using errcode = 'P0001';
  end if;
  insert into public.sale_voids (establishment_id, sale_id, reason, voided_by) values (p_establishment, p_sale, btrim(coalesce(p_reason, '')), auth.uid());
  perform 1 from public.lots where establishment_id = p_establishment
    and id in (select lot_id from public.sale_allocations where establishment_id = p_establishment and sale_id = p_sale) order by id for update;
  for a in select al.*, sl.product_id, sl.unit_level, sl.unit_factor from public.sale_allocations al
      join public.sale_lines sl on sl.establishment_id = al.establishment_id and sl.sale_id = al.sale_id and sl.line_no = al.line_no
      where al.establishment_id = p_establishment and al.sale_id = p_sale order by al.line_no, al.lot_id loop
    insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, note, actor_id)
    values (p_establishment, a.product_id, a.lot_id, md5(p_op::text || ':void:' || a.line_no)::uuid, 'void', a.base_qty, a.unit_level, a.unit_factor,
      '#' || s.receipt_no, auth.uid());
  end loop;
  -- Lajan an soti nan kès kote li te antre a
  for m in select * from public.money_moves where establishment_id = p_establishment and sale_id = p_sale and kind in ('sale','change') loop
    insert into public.money_moves (establishment_id, session_id, kind, method, currency, amount_minor, htg_minor, rate, reference, sale_id, customer_id, actor_id)
    values (p_establishment, s.session_id, 'void', m.method, m.currency, -m.amount_minor, -m.htg_minor, m.rate, m.reference, p_sale, s.customer_id, auth.uid());
  end loop;
  if s.credit_minor > 0 then
    insert into public.customer_entries (establishment_id, customer_id, kind, amount_minor, sale_id, actor_id)
    values (p_establishment, s.customer_id, 'void', -s.credit_minor, p_sale, auth.uid());
  end if;
  perform private.audit(p_establishment, 'sale.voided', 'sale', p_sale::text, jsonb_build_object('receipt', s.receipt_no, 'total', s.total_minor, 'reason', p_reason));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('voided', true));
end $$;

-- Retou: kliyan an jwenn ranbousman an; pwodwi a RETE AN KARANTÈN (li pa tounen nan stock).
-- Ranbousman an diminye dèt vant lan an premye; rès la peye ak p_method.
create or replace function public.return_sale(p_establishment uuid, p_op uuid, p_sale uuid, p_lines jsonb, p_reason text, p_method text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','return','s',p_sale,'l',p_lines,'r',p_reason,'m',p_method); done jsonb;
  s record; item jsonb; sl record; before bigint; qty bigint; part bigint; refund bigint := 0; debt bigint := 0; money bigint;
  rid uuid := gen_random_uuid(); parts jsonb := '[]'; sid uuid;
begin
  perform private.require_write(p_establishment, 'sales.approve');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  select * into s from public.sales where establishment_id = p_establishment and id = p_sale;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sale:' || p_sale::text, 0));
  if exists (select 1 from public.sale_voids where establishment_id = p_establishment and sale_id = p_sale) then
    raise exception 'BN:already_voided' using errcode = 'P0001';
  end if;
  if length(coalesce(btrim(p_reason), '')) < 3 then raise exception 'BN:note_required' using errcode = '22023'; end if;
  -- liy yo konpare kòm ENTIJE ("1" ak "01" se menm liy), epi kantite liy yo limite
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) < 1 or jsonb_array_length(p_lines) > 200
     or exists (select 1 from jsonb_array_elements(p_lines) e where jsonb_typeof(e -> 'line_no') is distinct from 'number')
     or (select count(distinct (e ->> 'line_no')::numeric) from jsonb_array_elements(p_lines) e) <> jsonb_array_length(p_lines)
     or exists (select 1 from jsonb_array_elements(p_lines) e where (e ->> 'line_no')::numeric <> trunc((e ->> 'line_no')::numeric)) then
    raise exception 'BN:invalid_quantity' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(p_lines) loop
    select * into sl from public.sale_lines where establishment_id = p_establishment and sale_id = p_sale and line_no = (item ->> 'line_no')::int;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    select coalesce(sum(quantity), 0) into before from public.return_lines where establishment_id = p_establishment and sale_id = p_sale and line_no = sl.line_no;
    qty := (item ->> 'quantity')::bigint;
    if qty is null or qty < 1 or before + qty > sl.quantity then raise exception 'BN:return_too_many' using errcode = 'P0001'; end if;
    -- kalkil kimilatif: si yo retounen tout liy lan an plizyè fwa, total la egzak
    part := round(sl.total_minor::numeric * (before + qty) / sl.quantity)::bigint - round(sl.total_minor::numeric * before / sl.quantity)::bigint;
    refund := refund + part;
    parts := parts || jsonb_build_object('line_no', sl.line_no, 'quantity', qty, 'refund', part);
  end loop;
  if s.credit_minor > 0 then
    perform 1 from public.customers where establishment_id = p_establishment and id = s.customer_id for update;
    debt := greatest(0, least(refund,
      s.credit_minor - (select coalesce(sum(debt_part_minor), 0) from public.sale_returns where establishment_id = p_establishment and sale_id = p_sale),
      private.balance_of(p_establishment, s.customer_id)));
  end if;
  money := refund - debt;
  if money > 0 then
    if p_method is null or p_method not in ('cash','moncash','natcash') then raise exception 'BN:invalid_payment' using errcode = '22023'; end if;
    sid := private.my_open_cash(p_establishment);
  end if;
  insert into public.sale_returns (establishment_id, id, sale_id, reason, refund_minor, debt_part_minor, money_method, recorded_by)
  values (p_establishment, rid, p_sale, btrim(p_reason), refund, debt, case when money > 0 then p_method end, auth.uid());
  for item in select * from jsonb_array_elements(parts) loop
    insert into public.return_lines (establishment_id, return_id, sale_id, line_no, quantity, refund_minor)
    values (p_establishment, rid, p_sale, (item ->> 'line_no')::int, (item ->> 'quantity')::bigint, (item ->> 'refund')::bigint);
  end loop;
  if money > 0 then
    insert into public.money_moves (establishment_id, session_id, kind, method, currency, amount_minor, htg_minor, rate, sale_id, customer_id, actor_id)
    values (p_establishment, sid, 'refund', p_method, 'HTG', -money, -money, 1000000, p_sale, s.customer_id, auth.uid());
  end if;
  if debt > 0 then
    insert into public.customer_entries (establishment_id, customer_id, kind, amount_minor, sale_id, actor_id)
    values (p_establishment, s.customer_id, 'return', -debt, p_sale, auth.uid());
  end if;
  perform private.audit(p_establishment, 'sale.returned', 'sale', p_sale::text,
    jsonb_build_object('receipt', s.receipt_no, 'refund', refund, 'debt_part', debt, 'method', p_method, 'reason', p_reason));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('return_id', rid, 'refund_minor', refund, 'debt_part_minor', debt, 'money_minor', money));
end $$;

create or replace function public.decide_return(p_establishment uuid, p_op uuid, p_return_line uuid, p_decision text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','decide','l',p_return_line,'d',p_decision,'n',p_note); done jsonb; r record; a record;
  left_qty bigint; take bigint; other bigint; skip bigint;
begin
  perform private.require_write(p_establishment, 'returns.decide');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  select rl.*, sl.product_id, sl.unit_level, sl.unit_factor, sa.receipt_no into r
    from public.return_lines rl
    join public.sale_lines sl on sl.establishment_id = rl.establishment_id and sl.sale_id = rl.sale_id and sl.line_no = rl.line_no
    join public.sales sa on sa.establishment_id = rl.establishment_id and sa.id = rl.sale_id
    where rl.establishment_id = p_establishment and rl.id = p_return_line;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sale:' || r.sale_id::text, 0));
  if exists (select 1 from public.return_decisions where establishment_id = p_establishment and return_line_id = p_return_line) then
    raise exception 'BN:already_decided' using errcode = 'P0001';
  end if;
  if p_decision is null or p_decision not in ('restock','discard') then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  if p_decision = 'discard' and private.text_or_null(p_note) is null then raise exception 'BN:note_required' using errcode = '22023'; end if;
  if p_decision = 'restock' then
    perform 1 from public.lots where establishment_id = p_establishment
      and id in (select lot_id from public.sale_allocations where establishment_id = p_establishment and sale_id = r.sale_id and line_no = r.line_no)
      order by id for update;
    left_qty := r.quantity * r.unit_factor;
    -- kantite ki deja remèt nan stock pou menm liy vant lan
    select coalesce(sum(x.quantity), 0) * r.unit_factor into skip from public.return_lines x
      join public.return_decisions d on d.establishment_id = x.establishment_id and d.return_line_id = x.id and d.decision = 'restock'
      where x.establishment_id = p_establishment and x.sale_id = r.sale_id and x.line_no = r.line_no;
    -- remèt nan menm lo yo, kòmanse ak sa ki gen dat ki pi lwen an
    for a in select al.lot_id, al.base_qty, l.expiry_date from public.sale_allocations al
        join public.lots l on l.establishment_id = al.establishment_id and l.id = al.lot_id
        where al.establishment_id = p_establishment and al.sale_id = r.sale_id and al.line_no = r.line_no
        order by l.expiry_date desc nulls first, l.created_at desc, l.id desc loop
      exit when left_qty = 0;
      other := least(skip, a.base_qty); skip := skip - other;
      take := least(left_qty, a.base_qty - other);
      continue when take = 0;
      if a.expiry_date < private.haiti_today() then raise exception 'BN:already_expired' using errcode = 'P0001'; end if;
      insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, note, actor_id)
      values (p_establishment, r.product_id, a.lot_id, p_op, 'return', take, r.unit_level, r.unit_factor, '#' || r.receipt_no, auth.uid());
      left_qty := left_qty - take;
    end loop;
    if left_qty > 0 then raise exception 'BN:return_too_many' using errcode = 'P0001'; end if;
  end if;
  insert into public.return_decisions (establishment_id, return_line_id, decision, note, decided_by)
  values (p_establishment, p_return_line, p_decision, private.text_or_null(p_note), auth.uid());
  perform private.audit(p_establishment, 'return.' || p_decision, 'return_line', p_return_line::text, jsonb_build_object('receipt', r.receipt_no));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('decision', p_decision));
end $$;

create or replace function public.record_debt_payment(p_establishment uuid, p_op uuid, p_customer uuid, p_payment jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','debt','c',p_customer,'x',p_payment); done jsonb; sid uuid; bal bigint;
  method text := p_payment ->> 'method'; cur text := coalesce(p_payment ->> 'currency', 'HTG'); amount bigint := (p_payment ->> 'amount_minor')::bigint;
  rate bigint; htg bigint; ref text;
begin
  perform private.require_write(p_establishment, 'sales.create');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  sid := private.my_open_cash(p_establishment);
  perform 1 from public.customers where establishment_id = p_establishment and id = p_customer for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if method is null or method not in ('cash','moncash','natcash') or cur not in ('HTG','USD','DOP') or (method <> 'cash' and cur <> 'HTG')
     or amount is null or amount < 1 or amount > 100000000000 then raise exception 'BN:invalid_payment' using errcode = '22023'; end if;
  if method <> 'cash' then
    ref := btrim(coalesce(p_payment ->> 'reference', ''));
    if length(ref) < 3 then raise exception 'BN:reference_required' using errcode = '22023'; end if;
  end if;
  rate := private.rate_of(p_establishment, cur);
  htg := private.to_htg(amount, rate);
  bal := private.balance_of(p_establishment, p_customer);
  if htg < 1 or htg > bal then raise exception 'BN:payment_over' using errcode = 'P0001'; end if;
  insert into public.money_moves (establishment_id, session_id, kind, method, currency, amount_minor, htg_minor, rate, reference, customer_id, actor_id)
  values (p_establishment, sid, 'debt_payment', method, cur::public.currency_code, amount, htg, rate, ref, p_customer, auth.uid());
  insert into public.customer_entries (establishment_id, customer_id, kind, amount_minor, actor_id)
  values (p_establishment, p_customer, 'payment', -htg, auth.uid());
  perform private.audit(p_establishment, 'customer.payment', 'customer', p_customer::text, jsonb_build_object('htg', htg, 'method', method));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('balance_minor', bal - htg));
end $$;

-- Tout sa ekran vant lan bezwen, selon wòl moun nan.
create or replace function public.sales_snapshot(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare approver boolean; everyone boolean; decider boolean; mine record; day_start timestamptz;
begin
  if not (private.has_permission(p_establishment, 'sales.create') or private.has_permission(p_establishment, 'returns.decide')) then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  approver := private.has_permission(p_establishment, 'sales.approve');
  everyone := approver or private.has_permission(p_establishment, 'reports.finance');
  decider := private.has_permission(p_establishment, 'returns.decide');
  day_start := private.haiti_today()::timestamp at time zone 'America/Port-au-Prince';
  select * into mine from public.cash_sessions where establishment_id = p_establishment and opened_by = auth.uid() and closed_at is null;
  return jsonb_build_object(
    'settings', coalesce((select to_jsonb(c) - 'establishment_id' - 'updated_at' from public.sales_settings c where c.establishment_id = p_establishment),
      jsonb_build_object('max_discount_bp', 0, 'tax_enabled', false, 'tax_rate_bp', 1000, 'tax_included', true,
        'tax_number', null, 'usd_rate', null, 'dop_rate', null, 'receipt_footer', null)),
    'exempt', coalesce((select jsonb_agg(id) from public.products where establishment_id = p_establishment and tax_exempt), '[]'::jsonb),
    'last_counted', (select cs.counted from public.cash_sessions cs where cs.establishment_id = p_establishment and cs.closed_at is not null
      and private.has_permission(p_establishment, 'cash.own') order by cs.closed_at desc, cs.id desc limit 1),
    -- Kesye a konte kès la san li pa wè sa sistèm nan ap tann ("expected" se pou apwobatè yo).
    'session', case when mine.id is not null then jsonb_build_object('id', mine.id, 'opened_at', mine.opened_at, 'opening', mine.opening,
        'sales_count', (select count(*) from public.sales s where s.establishment_id = p_establishment and s.session_id = mine.id
          and not exists (select 1 from public.sale_voids v where v.establishment_id = p_establishment and v.sale_id = s.id)))
      || case when approver then jsonb_build_object('expected', private.cash_expected(p_establishment, mine.id)) else '{}'::jsonb end end,
    'sessions', coalesce((select jsonb_agg(x.row order by x.opened_at desc) from (
        select cs.opened_at, jsonb_build_object('id', cs.id, 'email', u.email, 'mine', cs.opened_by = auth.uid(), 'opened_at', cs.opened_at,
            'closed_at', cs.closed_at, 'note', cs.close_note,
            'counted', cs.counted, 'expected', case when cs.closed_at is not null then cs.expected
                when everyone then private.cash_expected(p_establishment, cs.id) end,
            'sales_count', t.n, 'sales_total_minor', t.total) row
        from public.cash_sessions cs
        left join auth.users u on u.id = cs.opened_by
        cross join lateral (select count(*) n, coalesce(sum(s.total_minor), 0)::bigint total from public.sales s
            where s.establishment_id = p_establishment and s.session_id = cs.id
              and not exists (select 1 from public.sale_voids v where v.establishment_id = p_establishment and v.sale_id = s.id)) t
        where cs.establishment_id = p_establishment and (everyone or cs.opened_by = auth.uid())
        order by cs.opened_at desc limit 20) x), '[]'::jsonb),
    'customers', case when private.has_permission(p_establishment, 'sales.create') then coalesce((
        select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'phone', c.phone, 'credit_limit_minor', c.credit_limit_minor,
          'balance_minor', coalesce(b.total, 0)) order by lower(c.name), c.id)
        from public.customers c
        left join (select customer_id, sum(amount_minor)::bigint total from public.customer_entries where establishment_id = p_establishment group by customer_id) b
          on b.customer_id = c.id
        where c.establishment_id = p_establishment), '[]'::jsonb) else '[]'::jsonb end,
    'approvals', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'needs', to_jsonb(a.needs), 'summary', a.summary, 'status', a.status,
          'mine', a.requested_by = auth.uid(), 'can_decide', a.requested_by <> auth.uid() and private.can_decide(p_establishment, a.needs),
          'expires_at', a.expires_at) order by a.created_at)
        from public.approval_requests a where a.establishment_id = p_establishment and a.expires_at > now()
          and ((a.requested_by = auth.uid() and a.status in ('pending','approved','rejected'))
            or (a.status = 'pending' and a.requested_by <> auth.uid() and private.can_decide(p_establishment, a.needs)))), '[]'::jsonb),
    'quarantine', case when decider or approver then coalesce((
        select jsonb_agg(jsonb_build_object('id', rl.id, 'receipt_no', s.receipt_no, 'name', sl.product_name, 'level', sl.unit_level,
          'base_unit', sl.unit_label, 'quantity', rl.quantity, 'reason', r.reason, 'created_at', r.created_at, 'regulated', sl.is_regulated) order by r.created_at)
        from public.return_lines rl
        join public.sale_returns r on r.establishment_id = rl.establishment_id and r.id = rl.return_id
        join public.sales s on s.establishment_id = rl.establishment_id and s.id = rl.sale_id
        join public.sale_lines sl on sl.establishment_id = rl.establishment_id and sl.sale_id = rl.sale_id and sl.line_no = rl.line_no
        where rl.establishment_id = p_establishment
          and not exists (select 1 from public.return_decisions d where d.establishment_id = p_establishment and d.return_line_id = rl.id)), '[]'::jsonb) else '[]'::jsonb end,
    'today', (select jsonb_build_object('count', count(*), 'total_minor', coalesce(sum(s.total_minor), 0),
        'credit_minor', coalesce(sum(s.credit_minor), 0),
        'refunds_minor', (select coalesce(sum(r.refund_minor), 0) from public.sale_returns r where r.establishment_id = p_establishment and r.created_at >= day_start
          and (everyone or r.recorded_by = auth.uid())))
      from public.sales s where s.establishment_id = p_establishment and s.created_at >= day_start and (everyone or s.cashier_id = auth.uid())
        and not exists (select 1 from public.sale_voids v where v.establishment_id = p_establishment and v.sale_id = s.id)));
end $$;

create or replace function public.sales_list(p_establishment uuid, p_before bigint default null, p_receipt bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare everyone boolean;
begin
  if not private.has_permission(p_establishment, 'sales.create') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  everyone := private.has_permission(p_establishment, 'sales.approve') or private.has_permission(p_establishment, 'reports.finance');
  return coalesce((select jsonb_agg(x.row order by x.receipt_no desc) from (
    select s.receipt_no, jsonb_build_object('id', s.id, 'receipt_no', s.receipt_no, 'total_minor', s.total_minor, 'credit_minor', s.credit_minor,
      'created_at', s.created_at, 'customer_name', c.name, 'voided', v.sale_id is not null,
      'returned_minor', (select coalesce(sum(r.refund_minor), 0) from public.sale_returns r where r.establishment_id = p_establishment and r.sale_id = s.id)) row
    from public.sales s
    left join public.customers c on c.establishment_id = s.establishment_id and c.id = s.customer_id
    left join public.sale_voids v on v.establishment_id = s.establishment_id and v.sale_id = s.id
    where s.establishment_id = p_establishment and (everyone or s.cashier_id = auth.uid())
      and (p_before is null or s.receipt_no < p_before) and (p_receipt is null or s.receipt_no = p_receipt)
    order by s.receipt_no desc limit 30) x), '[]'::jsonb);
end $$;

create or replace function public.sale_detail(p_establishment uuid, p_sale uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s record; everyone boolean;
begin
  if not private.has_permission(p_establishment, 'sales.create') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  everyone := private.has_permission(p_establishment, 'sales.approve') or private.has_permission(p_establishment, 'reports.finance');
  select * into s from public.sales where establishment_id = p_establishment and id = p_sale and (everyone or cashier_id = auth.uid());
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  return (to_jsonb(s) - 'establishment_id' - 'approval_id' - 'approved_by' - 'cashier_id') || jsonb_build_object(
    'establishment', (select jsonb_build_object('name', ph.name, 'address', ph.address, 'phone', ph.phone, 'city', ci.name)
                 from public.establishments ph join public.cities ci on ci.id = ph.city_id where ph.id = p_establishment),
    'cashier', (select split_part(u.email::text, '@', 1) from auth.users u where u.id = s.cashier_id),
    'approved', s.approved_by is not null,
    'tax_number', (select tax_number from public.sales_settings where establishment_id = p_establishment),
    'footer', (select receipt_footer from public.sales_settings where establishment_id = p_establishment),
    'customer_name', (select name from public.customers where establishment_id = p_establishment and id = s.customer_id),
    'session_open', (select closed_at is null from public.cash_sessions where establishment_id = p_establishment and id = s.session_id),
    'void', (select jsonb_build_object('reason', reason, 'at', voided_at) from public.sale_voids where establishment_id = p_establishment and sale_id = p_sale),
    'lines', (select jsonb_agg(jsonb_build_object('line_no', l.line_no, 'name', l.product_name, 'level', l.unit_level, 'base_unit', l.unit_label,
        'quantity', l.quantity, 'unit_price_minor', l.unit_price_minor, 'gross_minor', l.gross_minor, 'total_minor', l.total_minor,
        'returned', (select coalesce(sum(quantity), 0) from public.return_lines r where r.establishment_id = p_establishment and r.sale_id = p_sale and r.line_no = l.line_no))
        order by l.line_no) from public.sale_lines l where l.establishment_id = p_establishment and l.sale_id = p_sale),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('method', method, 'currency', currency, 'amount_minor', amount_minor, 'reference', reference)
        order by created_at, id) from public.money_moves where establishment_id = p_establishment and sale_id = p_sale and kind = 'sale'), '[]'::jsonb),
    'returns', coalesce((select jsonb_agg(jsonb_build_object('refund_minor', refund_minor, 'debt_part_minor', debt_part_minor, 'method', money_method,
        'reason', reason, 'at', created_at) order by created_at) from public.sale_returns where establishment_id = p_establishment and sale_id = p_sale), '[]'::jsonb));
end $$;

do $do$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'private'::regnamespace
      and p.proname in ('next_no','number_movement','rate_of','to_htg','balance_of','my_open_cash','cash_expected','check_cash_amounts','quote_sale','sale_fingerprint','can_decide') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('save_sales_settings','set_product_tax','save_customer','open_cash','close_cash','quote_sale','request_approval','decide_approval',
        'create_sale','void_sale','return_sale','decide_return','record_debt_payment','sales_snapshot','sales_list','sale_detail') loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $do$;
