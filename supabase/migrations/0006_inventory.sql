-- Faz 4: katalòg ak stock.
--  * Chak famasi gen pwòp katalòg li. Kantite yo toujou an "inite baz" (pi piti inite a).
--  * Kantite yon lo chanje SÈLMAN ak yon liy nan jounal mouvman an (ajoute sèlman).
--  * Pri acha yo nan yon tablo apa: sèlman wòl ki gen "costs.view" ka wè yo.
--  * Tout ekriti pase nan fonksyon ki verifye wòl la, plan an, ak famasi a.

insert into public.role_permissions (role, permission)
select r.role::public.member_role, p from (values
  ('owner','costs.view,stock.regulated'), ('manager','costs.view,stock.regulated'),
  ('pharmacist','stock.regulated'), ('purchaser','costs.view')
) r(role, list), unnest(string_to_array(r.list, ',')) p
on conflict do nothing;

create table if not exists public.products (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 160),
  generic_name text check (length(generic_name) <= 160),
  brand text check (length(brand) <= 120),
  category text not null default 'other' check (category in ('pain','antibiotic','vitamin','digestive','care','other')),
  description text check (length(description) <= 1000),
  storage_info text check (length(storage_info) <= 300),
  base_unit text not null check (length(btrim(base_unit)) between 1 and 30),
  currency public.currency_code not null default 'HTG',
  min_stock bigint not null default 0 check (min_stock between 0 and 1000000000),
  is_regulated boolean not null default false,
  tracks_expiry boolean not null default true,
  status text not null default 'active' check (status in ('active','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (establishment_id, id),
  unique (id)
);

create table if not exists public.product_units (
  establishment_id uuid not null,
  product_id uuid not null,
  level text not null check (level in ('base','blister','box')),
  factor int not null check (factor between 1 and 100000),
  price_minor bigint check (price_minor between 0 and 100000000000),
  barcode text check (barcode ~ '^[A-Za-z0-9._-]{3,64}$'),
  primary key (establishment_id, product_id, level),
  foreign key (establishment_id, product_id) references public.products (establishment_id, id),
  check ((level = 'base') = (factor = 1))
);
create unique index if not exists unit_barcode_per_establishment on public.product_units (establishment_id, barcode) where barcode is not null;

create table if not exists public.lots (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  product_id uuid not null,
  lot_number text check (length(btrim(lot_number)) between 1 and 60),
  expiry_date date,
  on_hand bigint not null default 0 check (on_hand between 0 and 1000000000000),
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  unique (establishment_id, product_id, id),
  constraint lots_number_per_product unique nulls not distinct (establishment_id, product_id, lot_number),
  foreign key (establishment_id, product_id) references public.products (establishment_id, id)
);
create index if not exists lots_expiry_idx on public.lots (establishment_id, expiry_date) where on_hand > 0;

create table if not exists public.stock_movements (
  id bigint generated always as identity primary key,
  establishment_id uuid not null,
  product_id uuid not null,
  lot_id uuid not null,
  op_id uuid not null,
  kind text not null check (kind in ('in','out','adjust','count')),
  delta bigint not null check (delta <> 0),
  unit_level text not null check (unit_level in ('base','blister','box')),
  unit_factor int not null check (unit_factor > 0),
  reason text check (reason in ('damaged','expired','loss','supplier_return','other')),
  note text check (length(note) <= 500),
  supplier_name text check (length(supplier_name) <= 160),
  actor_id uuid not null,
  created_at timestamptz not null default now(),
  unique (establishment_id, id),
  unique (establishment_id, op_id, lot_id),
  foreign key (establishment_id, product_id, lot_id) references public.lots (establishment_id, product_id, id)
);
create index if not exists movements_product_idx on public.stock_movements (establishment_id, product_id, id desc);
create index if not exists movements_lot_idx on public.stock_movements (establishment_id, product_id, lot_id);

create table if not exists public.stock_receipt_costs (
  establishment_id uuid not null,
  movement_id bigint not null,
  lot_id uuid not null,
  cost_minor bigint not null check (cost_minor between 0 and 100000000000),   -- pri TOTAL antre a
  quantity bigint not null check (quantity > 0),
  currency public.currency_code not null,
  primary key (establishment_id, movement_id),
  foreign key (establishment_id, movement_id) references public.stock_movements (establishment_id, id),
  foreign key (establishment_id, lot_id) references public.lots (establishment_id, id)
);
create index if not exists receipt_costs_lot_idx on public.stock_receipt_costs (establishment_id, lot_id);

create or replace trigger movements_append_only before update or delete on public.stock_movements for each row execute function private.forbid_change();
create or replace trigger movements_no_truncate before truncate on public.stock_movements for each statement execute function private.forbid_change();
create or replace trigger receipt_costs_append_only before update or delete on public.stock_receipt_costs for each row execute function private.forbid_change();
create or replace trigger receipt_costs_no_truncate before truncate on public.stock_receipt_costs for each statement execute function private.forbid_change();

create or replace function private.apply_movement() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.lots set on_hand = on_hand + new.delta where establishment_id = new.establishment_id and id = new.lot_id and on_hand + new.delta >= 0;
  if not found then raise exception 'BN:stock_insufficient' using errcode = 'P0001'; end if;
  return new;
end $$;
create or replace trigger movements_apply after insert on public.stock_movements for each row execute function private.apply_movement();

-- Anrejistreman demann yo: menm op_id la pa janm aplike de fwa.
create table if not exists private.stock_ops (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  op_id uuid not null,
  fingerprint text not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (establishment_id, op_id)
);

create table if not exists public.count_sessions (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  status text not null default 'open' check (status in ('open','approved','cancelled')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  closed_by uuid,
  closed_at timestamptz,
  primary key (establishment_id, id)
);
create unique index if not exists one_open_count on public.count_sessions (establishment_id) where status = 'open';

create table if not exists public.count_lines (
  establishment_id uuid not null,
  session_id uuid not null,
  lot_id uuid not null,
  counted bigint not null check (counted between 0 and 1000000000),
  expected bigint not null,             -- sa sistèm nan te genyen LÈ yo konte a
  counted_by uuid not null,
  counted_at timestamptz not null default now(),
  move_mark bigint not null default 0,   -- dènye mouvman lo a lè yo t ap konte l
  primary key (establishment_id, session_id, lot_id),
  foreign key (establishment_id, session_id) references public.count_sessions (establishment_id, id),
  foreign key (establishment_id, lot_id) references public.lots (establishment_id, id)
);
create index if not exists count_lines_lot_idx on public.count_lines (establishment_id, lot_id);

-- De pwodwi AKTIF pa ka gen menm non (menm lè de moun ap travay an menm tan, oswa lè yo chanje non).
create unique index if not exists products_name_per_establishment on public.products (establishment_id, lower(btrim(name))) where status = 'active';

-- Èske lo a resevwa yon koreksyon APRE yo te konte l? Si wi, apwouve diferans lan t ap korije de fwa.
create or replace function private.count_conflict(p_establishment uuid, p_lot uuid, p_mark bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.stock_movements m where m.establishment_id = p_establishment and m.lot_id = p_lot and m.id > p_mark
    and (m.kind in ('adjust','count') or m.reason = 'loss'))
$$;
revoke all on function private.count_conflict(uuid,uuid,bigint) from public, anon, authenticated;

-- ---------- Privilèj: lekti sèlman, selon wòl ----------
revoke all on public.products, public.product_units, public.lots, public.stock_movements, public.stock_receipt_costs,
  public.count_sessions, public.count_lines from public, anon, authenticated;
-- (0007 retire sekans sa a: nimero yo vin pa famasi)
do $$ begin if to_regclass('public.stock_movements_id_seq') is not null then
  revoke all on sequence public.stock_movements_id_seq from anon, authenticated; end if; end $$;
revoke all on private.stock_ops from public, anon, authenticated;
-- count_lines: pa gen lekti dirèk. NB: envantè a "avèg" sou ekran konte a sèlman; yon moun ki gen
-- dwa stock.view toujou ka wè kantite stock la sou lòt paj yo (li bezwen sa pou travay li).
grant select on public.products, public.product_units, public.lots, public.stock_movements, public.stock_receipt_costs,
  public.count_sessions to authenticated;
alter table public.products enable row level security;
alter table public.product_units enable row level security;
alter table public.lots enable row level security;
alter table public.stock_movements enable row level security;
alter table public.stock_receipt_costs enable row level security;
alter table public.count_sessions enable row level security;
alter table public.count_lines enable row level security;
alter table private.stock_ops enable row level security;

drop policy if exists products_read on public.products;
create policy products_read on public.products for select to authenticated
  using (establishment_id = any ((select private.my_establishments('catalog.view'))::uuid[]));
drop policy if exists units_read on public.product_units;
create policy units_read on public.product_units for select to authenticated
  using (establishment_id = any ((select private.my_establishments('catalog.view'))::uuid[]));
drop policy if exists lots_read on public.lots;
create policy lots_read on public.lots for select to authenticated
  using (establishment_id = any ((select private.my_establishments('stock.view'))::uuid[]));
drop policy if exists movements_read on public.stock_movements;
create policy movements_read on public.stock_movements for select to authenticated
  using (establishment_id = any ((select private.my_establishments('stock.view'))::uuid[]));
drop policy if exists receipt_costs_read on public.stock_receipt_costs;
create policy receipt_costs_read on public.stock_receipt_costs for select to authenticated
  using (establishment_id = any ((select private.my_establishments('costs.view'))::uuid[]));
drop policy if exists count_sessions_read on public.count_sessions;
create policy count_sessions_read on public.count_sessions for select to authenticated
  using (establishment_id = any ((select private.my_establishments('stock.view'))::uuid[]));

-- ---------- Fonksyon entèn ----------
create or replace function private.haiti_today() returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Port-au-Prince')::date;
$$;
create or replace function private.require_write(p uuid, perm text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.has_permission(p, perm) then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  if not private.can_write(p) then raise exception 'BN:read_only' using errcode = 'P0001'; end if;
end $$;
create or replace function private.require_regulated(p uuid, regulated boolean) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if regulated and not private.has_permission(p, 'stock.regulated') then raise exception 'BN:regulated' using errcode = '42501'; end if;
end $$;
create or replace function private.text_or_null(v text) returns text language sql immutable set search_path = '' as $$
  select nullif(btrim(v), '');
$$;

-- Kreye oswa modifye yon pwodwi ak tout inite li yo, an yon sèl tranzaksyon.
create or replace function private.write_product(p_establishment uuid, x jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pid uuid := (x ->> 'id')::uuid; old public.products%rowtype; used boolean := false; u jsonb;
  regulated boolean := coalesce((x ->> 'is_regulated')::boolean, false);
  tracks boolean := coalesce((x ->> 'tracks_expiry')::boolean, true);
begin
  if pid is not null then
    select * into old from public.products where establishment_id = p_establishment and id = pid for update;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    -- de moun pa ka ekraze chanjman youn lòt san yo pa konnen
    if old.updated_at is distinct from (x ->> 'updated_at')::timestamptz then raise exception 'BN:stale' using errcode = 'P0001'; end if;
    used := exists (select 1 from public.stock_movements where establishment_id = p_establishment and product_id = pid);
    if used and (old.base_unit <> btrim(x ->> 'base_unit') or old.tracks_expiry <> tracks) then
      raise exception 'BN:unit_locked' using errcode = 'P0001';
    end if;
  end if;
  perform private.require_regulated(p_establishment, regulated or coalesce(old.is_regulated, false));
  if jsonb_typeof(x -> 'units') is distinct from 'array'
     or (select count(*) from jsonb_array_elements(x -> 'units') e where e ->> 'level' = 'base') <> 1 then
    raise exception 'BN:invalid_units' using errcode = '22023';
  end if;
  if pid is null then
    insert into public.products (establishment_id, name, generic_name, brand, category, description, storage_info, base_unit, currency,
      min_stock, is_regulated, tracks_expiry)
    values (p_establishment, btrim(x ->> 'name'), private.text_or_null(x ->> 'generic_name'), private.text_or_null(x ->> 'brand'),
      coalesce(x ->> 'category', 'other'), private.text_or_null(x ->> 'description'), private.text_or_null(x ->> 'storage_info'),
      btrim(x ->> 'base_unit'), coalesce(x ->> 'currency', 'HTG')::public.currency_code, coalesce((x ->> 'min_stock')::bigint, 0),
      regulated, tracks)
    returning id into pid;
  else
    update public.products set name = btrim(x ->> 'name'), generic_name = private.text_or_null(x ->> 'generic_name'),
      brand = private.text_or_null(x ->> 'brand'), category = coalesce(x ->> 'category', 'other'),
      description = private.text_or_null(x ->> 'description'), storage_info = private.text_or_null(x ->> 'storage_info'),
      base_unit = btrim(x ->> 'base_unit'), currency = coalesce(x ->> 'currency', 'HTG')::public.currency_code,
      min_stock = coalesce((x ->> 'min_stock')::bigint, 0), is_regulated = regulated, tracks_expiry = tracks,
      status = coalesce(x ->> 'status', 'active'), updated_at = clock_timestamp()
    where establishment_id = p_establishment and id = pid;
    delete from public.product_units where establishment_id = p_establishment and product_id = pid;
  end if;
  for u in select * from jsonb_array_elements(x -> 'units') loop
    insert into public.product_units (establishment_id, product_id, level, factor, price_minor, barcode)
    values (p_establishment, pid, u ->> 'level', (u ->> 'factor')::int, (u ->> 'price_minor')::bigint, private.text_or_null(u ->> 'barcode'));
  end loop;
  perform private.audit(p_establishment, case when old.id is null then 'product.created' else 'product.updated' end, 'product', pid::text,
    jsonb_build_object('before', case when old.id is null then null else to_jsonb(old) end, 'after', x - 'updated_at'));
  return pid;
end $$;

-- Antre stock (san verifikasyon dwa: se fonksyon piblik ki rele l yo ki fè sa anvan)
create or replace function private.write_stock_in(p_establishment uuid, p_op uuid, x jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare pr record; un record; lot record; qty bigint; base_qty bigint; mid bigint; cost bigint := (x ->> 'cost_minor')::bigint;
  num text := private.text_or_null(x ->> 'lot_number'); exp date := (x ->> 'expiry')::date; cur public.currency_code;
begin
  select * into pr from public.products where establishment_id = p_establishment and id = (x ->> 'product_id')::uuid for share;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if pr.status <> 'active' then raise exception 'BN:archived' using errcode = 'P0001'; end if;
  perform private.require_regulated(p_establishment, pr.is_regulated);
  select * into un from public.product_units where establishment_id = p_establishment and product_id = pr.id and level = coalesce(x ->> 'level', 'base');
  if not found then raise exception 'BN:invalid_units' using errcode = '22023'; end if;
  qty := (x ->> 'quantity')::bigint;
  if qty is null or qty < 1 or qty > 1000000 then raise exception 'BN:invalid_quantity' using errcode = '22023'; end if;
  base_qty := qty * un.factor;
  if pr.tracks_expiry then
    if num is null or exp is null then raise exception 'BN:lot_required' using errcode = '22023'; end if;
    if exp < private.haiti_today() then raise exception 'BN:already_expired' using errcode = 'P0001'; end if;
  else exp := null;
  end if;
  insert into public.lots (establishment_id, product_id, lot_number, expiry_date) values (p_establishment, pr.id, num, exp)
  on conflict on constraint lots_number_per_product do nothing;
  select * into lot from public.lots where establishment_id = p_establishment and product_id = pr.id and lot_number is not distinct from num for update;
  if lot.expiry_date is distinct from exp then raise exception 'BN:lot_expiry_mismatch' using errcode = 'P0001'; end if;
  insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, note, supplier_name, actor_id)
  values (p_establishment, pr.id, lot.id, p_op, 'in', base_qty, un.level, un.factor,
    private.text_or_null(x ->> 'note'), private.text_or_null(x ->> 'supplier'), auth.uid())
  returning id into mid;
  if cost is not null then
    if not private.has_permission(p_establishment, 'costs.view') then raise exception 'BN:costs_forbidden' using errcode = '42501'; end if;
    cur := coalesce(x ->> 'cost_currency', 'HTG')::public.currency_code;
    if exists (select 1 from public.stock_receipt_costs where establishment_id = p_establishment and lot_id = lot.id and currency <> cur) then
      raise exception 'BN:cost_currency_mismatch' using errcode = 'P0001';
    end if;
    insert into public.stock_receipt_costs (establishment_id, movement_id, lot_id, cost_minor, quantity, currency)
    values (p_establishment, mid, lot.id, cost, base_qty, cur);
  end if;
  return mid;
end $$;

-- Retounen ansyen rezilta a si menm demann lan te deja pase.
create or replace function private.replay(p_establishment uuid, p_op uuid, p_request jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare prior record;
begin
  if p_op is null then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_establishment::text || p_op::text, 0));
  select * into prior from private.stock_ops where establishment_id = p_establishment and op_id = p_op;
  if not found then return null; end if;
  if prior.fingerprint <> md5(p_request::text) then raise exception 'BN:operation_conflict' using errcode = 'P0001'; end if;
  return prior.result;
end $$;
create or replace function private.remember(p_establishment uuid, p_op uuid, p_request jsonb, p_result jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  insert into private.stock_ops (establishment_id, op_id, fingerprint, result) values (p_establishment, p_op, md5(p_request::text), p_result)
  returning result;
$$;

-- ---------- RPC ----------
create or replace function public.save_product(p_establishment uuid, p_product jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_write(p_establishment, 'catalog.edit');
  -- Si entènèt la koupe epi yo voye menm kreyasyon an ankò, li pa dwe fè yon doub.
  if (p_product ->> 'id') is null then
    perform pg_advisory_xact_lock(hashtextextended('product:' || p_establishment::text, 0));
    if exists (select 1 from public.products p where p.establishment_id = p_establishment and p.status = 'active' and lower(btrim(p.name)) = lower(btrim(p_product ->> 'name'))) then
      raise exception 'BN:duplicate_name' using errcode = 'P0001';
    end if;
  end if;
  return private.write_product(p_establishment, p_product);
end $$;

create or replace function public.stock_in(p_establishment uuid, p_op uuid, p_entry jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k', 'in', 'x', p_entry); done jsonb;
begin
  perform private.require_write(p_establishment, 'stock.move');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  return private.remember(p_establishment, p_op, request, jsonb_build_object('movement_id', private.write_stock_in(p_establishment, p_op, p_entry)));
end $$;

-- Sòti ki PA yon vant (vant yo se Faz 5).
create or replace function public.stock_out(p_establishment uuid, p_op uuid, p_lot uuid, p_level text, p_quantity bigint, p_reason text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','out','lot',p_lot,'level',p_level,'q',p_quantity,'reason',p_reason,'note',p_note);
  done jsonb; l record; un record; mid bigint;
begin
  perform private.require_write(p_establishment, 'stock.move');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  select lt.*, pr.is_regulated into l from public.lots lt join public.products pr on pr.establishment_id = lt.establishment_id and pr.id = lt.product_id
    where lt.establishment_id = p_establishment and lt.id = p_lot for update of lt;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.require_regulated(p_establishment, l.is_regulated);
  select * into un from public.product_units where establishment_id = p_establishment and product_id = l.product_id and level = p_level;
  if not found then raise exception 'BN:invalid_units' using errcode = '22023'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000000 then raise exception 'BN:invalid_quantity' using errcode = '22023'; end if;
  if p_reason is null then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  if p_reason in ('loss','other') and private.text_or_null(p_note) is null then raise exception 'BN:note_required' using errcode = '22023'; end if;
  insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, reason, note, actor_id)
  values (p_establishment, l.product_id, p_lot, p_op, 'out', -(p_quantity * un.factor), un.level, un.factor, p_reason, private.text_or_null(p_note), auth.uid())
  returning id into mid;
  return private.remember(p_establishment, p_op, request, jsonb_build_object('movement_id', mid));
end $$;

-- Ajisteman: moun nan di ki kantite li te wè a (p_expected). Si li chanje antretan, nou refize.
create or replace function public.stock_adjust(p_establishment uuid, p_op uuid, p_lot uuid, p_expected bigint, p_new bigint, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','adjust','lot',p_lot,'from',p_expected,'to',p_new,'note',p_note);
  done jsonb; l record; mid bigint;
begin
  perform private.require_write(p_establishment, 'stock.adjust.approve');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  select lt.*, pr.is_regulated into l from public.lots lt join public.products pr on pr.establishment_id = lt.establishment_id and pr.id = lt.product_id
    where lt.establishment_id = p_establishment and lt.id = p_lot for update of lt;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.require_regulated(p_establishment, l.is_regulated);
  if l.on_hand is distinct from p_expected then raise exception 'BN:stale' using errcode = 'P0001'; end if;
  if p_new is null or p_new < 0 or p_new > 1000000000 or p_new = p_expected then raise exception 'BN:invalid_quantity' using errcode = '22023'; end if;
  if private.text_or_null(p_note) is null then raise exception 'BN:note_required' using errcode = '22023'; end if;
  insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, note, actor_id)
  values (p_establishment, l.product_id, p_lot, p_op, 'adjust', p_new - p_expected, 'base', 1, btrim(p_note), auth.uid())
  returning id into mid;
  return private.remember(p_establishment, p_op, request, jsonb_build_object('movement_id', mid));
end $$;

-- Enpòtasyon: tout pase oswa anyen pa pase. Maksimòm 500 liy.
create or replace function public.import_products(p_establishment uuid, p_op uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','import','rows',p_rows); done jsonb; r jsonb; i int := 0; pid uuid; entries int := 0;
  msg text; code text;
begin
  perform private.require_write(p_establishment, 'catalog.edit');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception 'BN:import_size' using errcode = '22023';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    begin
      if exists (select 1 from public.products p where p.establishment_id = p_establishment and p.status = 'active' and lower(btrim(p.name)) = lower(btrim(r -> 'product' ->> 'name'))) then
        raise exception 'BN:duplicate_name' using errcode = 'P0001';
      end if;
      pid := private.write_product(p_establishment, (r -> 'product') - 'id');
      if jsonb_typeof(r -> 'entry') = 'object' then
        if not private.has_permission(p_establishment, 'stock.move') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
        entries := entries + 1;
        -- yon op_id apa pou chak liy, ki sòti nan op_id enpòtasyon an
        perform private.write_stock_in(p_establishment, md5(p_op::text || ':' || i)::uuid, (r -> 'entry') || jsonb_build_object('product_id', pid));
      end if;
    exception when others then
      get stacked diagnostics msg = message_text, code = returned_sqlstate;
      raise exception 'BN:row:%:%', i, msg using errcode = code;
    end;
  end loop;
  perform private.audit(p_establishment, 'catalog.import', 'import', p_op::text, jsonb_build_object('products', i, 'entries', entries));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('products', i, 'entries', entries));
end $$;

create or replace function public.count_start(p_establishment uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  perform private.require_write(p_establishment, 'stock.move');
  perform pg_advisory_xact_lock(hashtextextended(p_establishment::text || 'count', 0));
  select id into sid from public.count_sessions where establishment_id = p_establishment and status = 'open';
  if sid is null then
    insert into public.count_sessions (establishment_id, created_by) values (p_establishment, auth.uid()) returning id into sid;
    perform private.audit(p_establishment, 'count.started', 'count', sid::text);
  end if;
  return sid;
end $$;

create or replace function public.count_set(p_establishment uuid, p_session uuid, p_lot uuid, p_counted bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare l record;
begin
  perform private.require_write(p_establishment, 'stock.move');
  perform 1 from public.count_sessions where establishment_id = p_establishment and id = p_session and status = 'open' for share;
  if not found then raise exception 'BN:count_closed' using errcode = 'P0001'; end if;
  select lt.on_hand, pr.is_regulated into l from public.lots lt join public.products pr on pr.establishment_id = lt.establishment_id and pr.id = lt.product_id
    where lt.establishment_id = p_establishment and lt.id = p_lot for share of lt;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.require_regulated(p_establishment, l.is_regulated);
  if p_counted is null then
    delete from public.count_lines where establishment_id = p_establishment and session_id = p_session and lot_id = p_lot;
    return;
  end if;
  insert into public.count_lines as cl (establishment_id, session_id, lot_id, counted, expected, counted_by, move_mark)
  values (p_establishment, p_session, p_lot, p_counted, l.on_hand, auth.uid(),
    coalesce((select max(m.id) from public.stock_movements m where m.establishment_id = p_establishment and m.lot_id = p_lot), 0))
  on conflict (establishment_id, session_id, lot_id) do update set counted = excluded.counted, expected = excluded.expected,
    counted_by = excluded.counted_by, counted_at = now(), move_mark = excluded.move_mark
  -- Re-voye menm kantite a (rezo ki repete) pa dwe chanje foto kantite sistèm nan.
  where cl.counted is distinct from excluded.counted;
end $$;

-- Apwobasyon aplike DIFERANS ki te wè lè yo t ap konte a, konsa mouvman ki fèt apre yo pa efase.
create or replace function public.count_close(p_establishment uuid, p_session uuid, p_approve boolean) returns int
language plpgsql security definer set search_path = '' as $$
declare s record; line record; changed int := 0;
  approval uuid := gen_random_uuid();   -- sèvè a chwazi l: okenn itilizatè pa ka pran l davans
begin
  perform private.require_write(p_establishment, 'stock.move');
  select * into s from public.count_sessions where establishment_id = p_establishment and id = p_session for update;
  if not found or s.status <> 'open' then raise exception 'BN:count_closed' using errcode = 'P0001'; end if;
  if (p_approve or s.created_by <> auth.uid()) and not private.has_permission(p_establishment, 'stock.adjust.approve') then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  if p_approve then
    -- tout lo yo bloke anvan premye ekriti a, nan menm lòd ak vant yo
    perform 1 from public.lots where establishment_id = p_establishment
      and id in (select lot_id from public.count_lines where establishment_id = p_establishment and session_id = p_session) order by id for update;
    for line in
      select cl.lot_id, cl.counted - cl.expected as diff, cl.move_mark, lt.product_id, pr.is_regulated
      from public.count_lines cl
      join public.lots lt on lt.establishment_id = cl.establishment_id and lt.id = cl.lot_id
      join public.products pr on pr.establishment_id = lt.establishment_id and pr.id = lt.product_id
      where cl.establishment_id = p_establishment and cl.session_id = p_session and cl.counted <> cl.expected
      order by cl.lot_id
    loop
      perform private.require_regulated(p_establishment, line.is_regulated);
      perform 1 from public.lots where establishment_id = p_establishment and id = line.lot_id for update;
      if private.count_conflict(p_establishment, line.lot_id, line.move_mark) then
        raise exception 'BN:count_conflict' using errcode = 'P0001';
      end if;
      insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, note, actor_id)
      values (p_establishment, line.product_id, line.lot_id, approval, 'count', line.diff, 'base', 1, 'Envantè fizik', auth.uid());
      changed := changed + 1;
    end loop;
  end if;
  update public.count_sessions set status = case when p_approve then 'approved' else 'cancelled' end, closed_by = auth.uid(), closed_at = now()
    where establishment_id = p_establishment and id = p_session;
  perform private.audit(p_establishment, case when p_approve then 'count.approved' else 'count.cancelled' end, 'count', p_session::text,
    jsonb_build_object('changed_lots', changed));
  return changed;
end $$;

-- Tout katalòg la an yon sèl repons jsonb (pa gen limit 1000 liy), pou ekran an ak kopi lekti lokal la.
create or replace function public.inventory_snapshot(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare costs boolean; approver boolean;
begin
  if not private.has_permission(p_establishment, 'catalog.view') or not private.has_permission(p_establishment, 'stock.view') then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  costs := private.has_permission(p_establishment, 'costs.view');
  approver := private.has_permission(p_establishment, 'stock.adjust.approve');
  return jsonb_build_object(
    'today', private.haiti_today(),
    'products', coalesce((
      select jsonb_agg((to_jsonb(p) - 'establishment_id' - 'created_at') || jsonb_build_object(
        'units', coalesce(u.list, '[]'::jsonb), 'lots', coalesce(l.list, '[]'::jsonb)) order by lower(p.name), p.id)
      from public.products p
      left join (select product_id, jsonb_agg(jsonb_build_object('level', level, 'factor', factor, 'price_minor', price_minor, 'barcode', barcode) order by factor) list
                 from public.product_units where establishment_id = p_establishment group by product_id) u on u.product_id = p.id
      left join (select lt.product_id, jsonb_agg(jsonb_build_object('id', lt.id, 'lot_number', lt.lot_number, 'expiry', lt.expiry_date, 'on_hand', lt.on_hand,
                    'cost', case when costs and c.quantity is not null then jsonb_build_object('cost_minor', c.cost_minor, 'quantity', c.quantity, 'currency', c.currency) end)
                    order by lt.expiry_date nulls last, lt.created_at, lt.id) list
                 from public.lots lt
                 left join (select lot_id, currency, sum(cost_minor)::bigint cost_minor, sum(quantity)::bigint quantity
                            from public.stock_receipt_costs where costs and establishment_id = p_establishment group by lot_id, currency) c on c.lot_id = lt.id
                 where lt.establishment_id = p_establishment group by lt.product_id) l on l.product_id = p.id
      where p.establishment_id = p_establishment), '[]'::jsonb),
    'count', (
      select jsonb_build_object('id', s.id, 'created_at', s.created_at, 'mine', s.created_by = auth.uid(), 'lines', coalesce((
          select jsonb_agg(jsonb_build_object('lot_id', cl.lot_id, 'counted', cl.counted)
            || case when approver then jsonb_build_object('expected', cl.expected,
                 'conflict', cl.counted <> cl.expected and private.count_conflict(p_establishment, cl.lot_id, cl.move_mark)) else '{}'::jsonb end)
          from public.count_lines cl where cl.establishment_id = p_establishment and cl.session_id = s.id), '[]'::jsonb))
      from public.count_sessions s where s.establishment_id = p_establishment and s.status = 'open'));
end $$;

create or replace function public.stock_history(p_establishment uuid, p_product uuid, p_before bigint default null)
returns table (id bigint, kind text, delta bigint, unit_level text, unit_factor int, reason text, note text, supplier_name text,
  lot_number text, actor_email text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare who boolean;
begin
  if not private.has_permission(p_establishment, 'stock.view') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  who := private.has_permission(p_establishment, 'audit.view');
  return query select m.id, m.kind, m.delta, m.unit_level, m.unit_factor, m.reason, m.note, m.supplier_name, l.lot_number,
      case when who then u.email::text end, m.created_at
    from public.stock_movements m
    join public.lots l on l.establishment_id = m.establishment_id and l.id = m.lot_id
    left join auth.users u on u.id = m.actor_id
    where m.establishment_id = p_establishment and m.product_id = p_product and (p_before is null or m.id < p_before)
    order by m.id desc limit 30;
end $$;

revoke all on function private.apply_movement(), private.haiti_today(), private.require_write(uuid,text), private.require_regulated(uuid,boolean),
  private.text_or_null(text), private.write_product(uuid,jsonb), private.write_stock_in(uuid,uuid,jsonb), private.replay(uuid,uuid,jsonb),
  private.remember(uuid,uuid,jsonb,jsonb) from public, anon, authenticated;
revoke all on function public.save_product(uuid,jsonb), public.stock_in(uuid,uuid,jsonb), public.stock_out(uuid,uuid,uuid,text,bigint,text,text),
  public.stock_adjust(uuid,uuid,uuid,bigint,bigint,text), public.import_products(uuid,uuid,jsonb), public.count_start(uuid),
  public.count_set(uuid,uuid,uuid,bigint), public.count_close(uuid,uuid,boolean), public.inventory_snapshot(uuid),
  public.stock_history(uuid,uuid,bigint) from public, anon;
grant execute on function public.save_product(uuid,jsonb), public.stock_in(uuid,uuid,jsonb), public.stock_out(uuid,uuid,uuid,text,bigint,text,text),
  public.stock_adjust(uuid,uuid,uuid,bigint,bigint,text), public.import_products(uuid,uuid,jsonb), public.count_start(uuid),
  public.count_set(uuid,uuid,uuid,bigint), public.count_close(uuid,uuid,boolean), public.inventory_snapshot(uuid),
  public.stock_history(uuid,uuid,bigint) to authenticated;
