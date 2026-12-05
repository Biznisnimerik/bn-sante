-- Faz 5B: acha ak founisè.
--  * Founisè, bon lachat (komand), resepsyon machandiz, dèt founisè, istorik pri acha.
--  * Resepsyon an mete stock la nan menm fonksyon ak "stock_in" (private.write_stock_in): menm règ lo, ekspirasyon, pwodui kontwole.
--  * Tout pri acha yo gen koze ak "costs.view": sèlman wòl ki gen dwa sa a wè oswa ekri yo.
--  * Resepsyon, liy resepsyon ak jounal founisè yo: ajoute sèlman (pa gen modifikasyon).
--  * Pa gen okenn aksè dirèk sou tablo yo: tout pase nan fonksyon ki verifye wòl la ak famasi a.
--  * Peman founisè yo PA lye ak kès la (yo pa soti nan tiwa a).

-- ---------- Tablo yo ----------
create table if not exists public.suppliers (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null,
  name text not null check (length(btrim(name)) between 2 and 120),
  phone text check (length(phone) <= 40),
  email text check (length(email) <= 120),
  address text check (length(address) <= 200),
  notes text check (length(notes) <= 500),
  status text not null default 'active' check (status in ('active','archived')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (establishment_id, id)
);
create unique index if not exists suppliers_active_name on public.suppliers (establishment_id, lower(btrim(name))) where status = 'active';

create table if not exists public.purchase_orders (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null,
  no bigint not null,
  supplier_id uuid not null,
  status text not null default 'draft' check (status in ('draft','ordered','partial','received','closed','cancelled')),
  currency public.currency_code not null,
  expected_date date,
  note text check (length(note) <= 500),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  ordered_at timestamptz,
  closed_at timestamptz,
  primary key (establishment_id, id),
  unique (establishment_id, no),
  foreign key (establishment_id, supplier_id) references public.suppliers (establishment_id, id)
);
create index if not exists po_supplier_idx on public.purchase_orders (establishment_id, supplier_id);

create table if not exists public.po_lines (
  establishment_id uuid not null,
  po_id uuid not null,
  line_no int not null check (line_no between 1 and 200),
  product_id uuid not null,
  level text not null,
  quantity bigint not null check (quantity between 1 and 1000000),
  unit_cost_minor bigint not null check (unit_cost_minor between 0 and 100000000000),
  primary key (establishment_id, po_id, line_no),
  foreign key (establishment_id, po_id) references public.purchase_orders (establishment_id, id),
  foreign key (establishment_id, product_id) references public.products (establishment_id, id)
);

create table if not exists public.goods_receipts (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null,
  no bigint not null,
  supplier_id uuid not null,
  po_id uuid,
  invoice_no text check (length(invoice_no) between 1 and 60),
  currency public.currency_code not null,
  total_minor bigint not null check (total_minor between 0 and 100000000000000),
  note text check (length(note) <= 500),
  actor_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  unique (establishment_id, no),
  foreign key (establishment_id, supplier_id) references public.suppliers (establishment_id, id),
  foreign key (establishment_id, po_id) references public.purchase_orders (establishment_id, id)
);
create unique index if not exists receipts_invoice_once on public.goods_receipts (establishment_id, supplier_id, lower(btrim(invoice_no))) where invoice_no is not null;
create index if not exists receipts_po_idx on public.goods_receipts (establishment_id, po_id);

create table if not exists public.receipt_lines (
  establishment_id uuid not null,
  receipt_id uuid not null,
  line_no int not null check (line_no between 1 and 200),
  po_line_no int,
  product_id uuid not null,
  level text not null,
  quantity bigint not null check (quantity between 1 and 1000000),
  unit_cost_minor bigint not null check (unit_cost_minor between 0 and 100000000000),
  lot_number text,
  expiry_date date,
  movement_id bigint not null,
  primary key (establishment_id, receipt_id, line_no),
  foreign key (establishment_id, receipt_id) references public.goods_receipts (establishment_id, id),
  foreign key (establishment_id, product_id) references public.products (establishment_id, id),
  foreign key (establishment_id, movement_id) references public.stock_movements (establishment_id, id)
);
create index if not exists receipt_lines_product_idx on public.receipt_lines (establishment_id, product_id);

create table if not exists public.supplier_entries (
  establishment_id uuid not null,
  id uuid not null,
  supplier_id uuid not null,
  kind text not null check (kind in ('invoice','payment')),
  currency public.currency_code not null,
  amount_minor bigint not null check (amount_minor <> 0 and abs(amount_minor) <= 100000000000000),   -- + dèt, - peman
  receipt_id uuid,
  method text check (method in ('cash','moncash','natcash','bank','check','other')),
  reference text check (length(reference) <= 80),
  note text check (length(note) <= 300),
  actor_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  check ((kind = 'invoice' and amount_minor > 0) or (kind = 'payment' and amount_minor < 0)),
  foreign key (establishment_id, supplier_id) references public.suppliers (establishment_id, id),
  foreign key (establishment_id, receipt_id) references public.goods_receipts (establishment_id, id)
);
create index if not exists supplier_entries_idx on public.supplier_entries (establishment_id, supplier_id, currency);

do $do$
declare t text;
begin
  foreach t in array array['goods_receipts','receipt_lines','supplier_entries'] loop
    execute format('create or replace trigger %I before update or delete on public.%I for each row execute function private.forbid_change()', t || '_append_only', t);
    execute format('create or replace trigger %I before truncate on public.%I for each statement execute function private.forbid_change()', t || '_no_truncate', t);
  end loop;
  foreach t in array array['suppliers','purchase_orders','po_lines','goods_receipts','receipt_lines','supplier_entries'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $do$;

-- ---------- Fonksyon entèn ----------
create or replace function private.require_buy_write(p uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_write(p, 'purchasing.manage');
  if not private.has_permission(p, 'costs.view') then raise exception 'BN:costs_forbidden' using errcode = '42501'; end if;
end $$;

create or replace function private.require_buy_read(p uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not (private.has_permission(p, 'purchasing.manage') and private.has_permission(p, 'costs.view')) then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
end $$;

-- Nonb antye sèlman (JSON nimerik), nan entèval la.
create or replace function private.nat(v jsonb, lo bigint, hi bigint, err text default 'invalid_quantity') returns bigint
language plpgsql immutable set search_path = '' as $$
declare r bigint;
begin
  if v is null or jsonb_typeof(v) <> 'number' or (v #>> '{}') !~ '^[0-9]{1,15}$' then raise exception 'BN:%', err using errcode = '22023'; end if;
  r := (v #>> '{}')::bigint;
  if r < lo or r > hi then raise exception 'BN:%', err using errcode = '22023'; end if;
  return r;
end $$;

create or replace function private.valid_currency(v text) returns public.currency_code
language plpgsql immutable set search_path = '' as $$
begin
  if v is null or v not in ('HTG','USD','DOP') then raise exception 'BN:invalid_currency' using errcode = '22023'; end if;
  return v::public.currency_code;
end $$;

-- Sa ki resevwa pou chak liy bon lachat la (nan nivo inite liy lan).
create or replace function private.po_received(p uuid, po uuid, ln int) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(rl.quantity), 0)::bigint from public.receipt_lines rl
  join public.goods_receipts gr on gr.establishment_id = rl.establishment_id and gr.id = rl.receipt_id
  where gr.establishment_id = p and gr.po_id = po and rl.po_line_no = ln;
$$;

create or replace function private.supplier_balance(p uuid, s uuid, cur public.currency_code) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount_minor), 0)::bigint from public.supplier_entries where establishment_id = p and supplier_id = s and currency = cur;
$$;

-- ---------- RPC: founisè ----------
create or replace function public.save_supplier(p_establishment uuid, p_supplier jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare sid uuid := (p_supplier ->> 'id')::uuid; old public.suppliers%rowtype; st text := coalesce(p_supplier ->> 'status', 'active'); nm text := btrim(p_supplier ->> 'name');
begin
  perform private.require_buy_write(p_establishment);
  if sid is null or st not in ('active','archived') or nm is null or length(nm) < 2 or length(nm) > 120 then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('supplier:' || p_establishment::text, 0));
  select * into old from public.suppliers where establishment_id = p_establishment and id = sid for update;
  if st = 'active' and exists (select 1 from public.suppliers s where s.establishment_id = p_establishment and s.status = 'active' and s.id <> sid and lower(btrim(s.name)) = lower(nm)) then
    raise exception 'BN:duplicate_name' using errcode = 'P0001';
  end if;
  insert into public.suppliers (establishment_id, id, name, phone, email, address, notes, status, created_by)
  values (p_establishment, sid, nm, private.text_or_null(p_supplier ->> 'phone'), private.text_or_null(p_supplier ->> 'email'),
    private.text_or_null(p_supplier ->> 'address'), private.text_or_null(p_supplier ->> 'notes'), st, auth.uid())
  on conflict (establishment_id, id) do update set name = excluded.name, phone = excluded.phone, email = excluded.email,
    address = excluded.address, notes = excluded.notes, status = excluded.status, updated_at = now();
  perform private.audit(p_establishment, case when old.id is null then 'supplier.created' when old.status <> st then 'supplier.' || st else 'supplier.updated' end,
    'supplier', sid::text, jsonb_build_object('name', nm));
  return sid;
end $$;

-- ---------- RPC: bon lachat ----------
create or replace function public.save_po(p_establishment uuid, p_po jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pid uuid := (p_po ->> 'id')::uuid; sid uuid := (p_po ->> 'supplier_id')::uuid; cur public.currency_code; old public.purchase_orders%rowtype;
  l jsonb; n int := 0; pr record; qty bigint; cost bigint; lv text; seen text[] := '{}'; arr jsonb := p_po -> 'lines'; exp date;
begin
  perform private.require_buy_write(p_establishment);
  if pid is null or sid is null or arr is null or jsonb_typeof(arr) <> 'array' then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  cur := private.valid_currency(p_po ->> 'currency');
  if jsonb_array_length(arr) < 1 or jsonb_array_length(arr) > 200 then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  if (p_po ->> 'expected_date') is not null then exp := (p_po ->> 'expected_date')::date; end if;
  perform pg_advisory_xact_lock(hashtextextended('po:' || p_establishment::text || pid::text, 0));
  if not exists (select 1 from public.suppliers where establishment_id = p_establishment and id = sid and status = 'active') then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  select * into old from public.purchase_orders where establishment_id = p_establishment and id = pid for update;
  if found then
    if old.status <> 'draft' then raise exception 'BN:not_draft' using errcode = 'P0001'; end if;
    update public.purchase_orders set supplier_id = sid, currency = cur, expected_date = exp, note = private.text_or_null(p_po ->> 'note') where establishment_id = p_establishment and id = pid;
    delete from public.po_lines where establishment_id = p_establishment and po_id = pid;
  else
    insert into public.purchase_orders (establishment_id, id, no, supplier_id, currency, expected_date, note, created_by)
    values (p_establishment, pid, private.next_no(p_establishment, 'po'), sid, cur, exp, private.text_or_null(p_po ->> 'note'), auth.uid());
  end if;
  for l in select * from jsonb_array_elements(arr) loop
    n := n + 1;
    qty := private.nat(l -> 'quantity', 1, 1000000, 'invalid_quantity');
    cost := private.nat(l -> 'unit_cost_minor', 0, 100000000000, 'invalid_cost');
    if cost * qty > 100000000000 then raise exception 'BN:invalid_cost' using errcode = '22023'; end if;
    lv := coalesce(l ->> 'level', 'base');
    select p.id, p.status into pr from public.products p where p.establishment_id = p_establishment and p.id = (l ->> 'product_id')::uuid;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    if pr.status <> 'active' then raise exception 'BN:archived' using errcode = 'P0001'; end if;
    if not exists (select 1 from public.product_units u where u.establishment_id = p_establishment and u.product_id = pr.id and u.level = lv) then
      raise exception 'BN:invalid_units' using errcode = '22023';
    end if;
    if (pr.id::text || '|' || lv) = any (seen) then raise exception 'BN:duplicate_line' using errcode = '22023'; end if;
    seen := seen || (pr.id::text || '|' || lv);
    insert into public.po_lines (establishment_id, po_id, line_no, product_id, level, quantity, unit_cost_minor) values (p_establishment, pid, n, pr.id, lv, qty, cost);
  end loop;
  perform private.audit(p_establishment, case when old.id is null then 'po.created' else 'po.updated' end, 'purchase_order', pid::text, jsonb_build_object('lines', n));
  return pid;
end $$;

create or replace function public.order_po(p_establishment uuid, p_po uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare po public.purchase_orders%rowtype;
begin
  perform private.require_buy_write(p_establishment);
  select * into po from public.purchase_orders where establishment_id = p_establishment and id = p_po for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if po.status <> 'draft' then raise exception 'BN:invalid_state' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.po_lines where establishment_id = p_establishment and po_id = p_po) then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  update public.purchase_orders set status = 'ordered', ordered_at = now() where establishment_id = p_establishment and id = p_po;
  perform private.audit(p_establishment, 'po.ordered', 'purchase_order', p_po::text, jsonb_build_object('no', po.no));
end $$;

create or replace function public.cancel_po(p_establishment uuid, p_po uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare po public.purchase_orders%rowtype;
begin
  perform private.require_buy_write(p_establishment);
  select * into po from public.purchase_orders where establishment_id = p_establishment and id = p_po for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if po.status not in ('draft','ordered') then raise exception 'BN:invalid_state' using errcode = 'P0001'; end if;
  if exists (select 1 from public.goods_receipts where establishment_id = p_establishment and po_id = p_po) then raise exception 'BN:has_receipts' using errcode = 'P0001'; end if;
  update public.purchase_orders set status = 'cancelled', closed_at = now() where establishment_id = p_establishment and id = p_po;
  perform private.audit(p_establishment, 'po.cancelled', 'purchase_order', p_po::text, jsonb_build_object('no', po.no, 'reason', left(p_reason, 200)));
end $$;

-- Fèmen yon bon ki resevwa yon pati sèlman (sa ki rete a pa pral vini).
create or replace function public.close_po(p_establishment uuid, p_po uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare po public.purchase_orders%rowtype;
begin
  perform private.require_buy_write(p_establishment);
  select * into po from public.purchase_orders where establishment_id = p_establishment and id = p_po for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if po.status <> 'partial' then raise exception 'BN:invalid_state' using errcode = 'P0001'; end if;
  update public.purchase_orders set status = 'closed', closed_at = now() where establishment_id = p_establishment and id = p_po;
  perform private.audit(p_establishment, 'po.closed', 'purchase_order', p_po::text, jsonb_build_object('no', po.no, 'reason', left(p_reason, 200)));
end $$;

-- ---------- RPC: resepsyon machandiz ----------
-- id resepsyon an = p_op (aparèy la kreye l). Menm demann lan pa janm antre stock la de fwa.
create or replace function public.receive_goods(p_establishment uuid, p_op uuid, p_receipt jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','receive','x',p_receipt); done jsonb;
  sid uuid := (p_receipt ->> 'supplier_id')::uuid; poid uuid := (p_receipt ->> 'po_id')::uuid; cur public.currency_code;
  sup public.suppliers%rowtype; po public.purchase_orders%rowtype; arr jsonb := p_receipt -> 'lines'; l jsonb; n int := 0; total bigint := 0;
  qty bigint; cost bigint; pln int; inv text := private.text_or_null(p_receipt ->> 'invoice_no'); rno bigint; mid bigint; st text;
  lines jsonb := '[]'::jsonb; have bigint; got bigint; rid uuid := p_op; pol public.po_lines%rowtype; lv text; expd date; lotn text;
begin
  perform private.require_buy_write(p_establishment);
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  if sid is null or arr is null or jsonb_typeof(arr) <> 'array' or jsonb_array_length(arr) < 1 or jsonb_array_length(arr) > 200 then
    raise exception 'BN:invalid_operation' using errcode = '22023';
  end if;
  if inv is not null and length(inv) > 60 then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  select * into sup from public.suppliers where establishment_id = p_establishment and id = sid for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if poid is not null then
    select * into po from public.purchase_orders where establishment_id = p_establishment and id = poid for update;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    if po.status not in ('ordered','partial') then raise exception 'BN:invalid_state' using errcode = 'P0001'; end if;
    if po.supplier_id <> sid then raise exception 'BN:supplier_mismatch' using errcode = 'P0001'; end if;
    cur := po.currency;
    if (p_receipt ->> 'currency') is not null and (p_receipt ->> 'currency') <> cur::text then raise exception 'BN:invalid_currency' using errcode = '22023'; end if;
  else
    cur := private.valid_currency(p_receipt ->> 'currency');
  end if;
  if inv is not null and exists (select 1 from public.goods_receipts g where g.establishment_id = p_establishment and g.supplier_id = sid and lower(btrim(g.invoice_no)) = lower(btrim(inv))) then
    raise exception 'BN:duplicate_invoice' using errcode = 'P0001';
  end if;
  -- Pas 1: verifye tout liy yo anvan nou ekri anyen.
  for l in select * from jsonb_array_elements(arr) loop
    n := n + 1;
    qty := private.nat(l -> 'quantity', 1, 1000000, 'invalid_quantity');
    cost := private.nat(l -> 'unit_cost_minor', 0, 100000000000, 'invalid_cost');
    if cost * qty > 100000000000 then raise exception 'BN:invalid_cost' using errcode = '22023'; end if;
    total := total + cost * qty;
    lv := coalesce(l ->> 'level', 'base');
    if poid is null then
      if (l ->> 'po_line_no') is not null then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
    else
      pln := private.nat(l -> 'po_line_no', 1, 200, 'invalid_operation')::int;
      select * into pol from public.po_lines where establishment_id = p_establishment and po_id = poid and line_no = pln;
      if not found or pol.product_id <> (l ->> 'product_id')::uuid or pol.level <> lv then raise exception 'BN:po_line_mismatch' using errcode = 'P0001'; end if;
      have := private.po_received(p_establishment, poid, pln);
      got := coalesce((select sum(private.nat(x -> 'quantity', 1, 1000000, 'invalid_quantity')) from jsonb_array_elements(arr) x where (x ->> 'po_line_no')::int = pln), 0);
      if have + got > pol.quantity then raise exception 'BN:over_receipt' using errcode = 'P0001'; end if;
    end if;
    lines := lines || jsonb_build_array(jsonb_build_object('line_no', n, 'po_line_no', pln, 'product_id', l ->> 'product_id', 'level', lv, 'quantity', qty, 'cost', cost,
      'lot', private.text_or_null(l ->> 'lot_number'), 'expiry', l ->> 'expiry'));
    pln := null;
  end loop;
  rno := private.next_no(p_establishment, 'receipt');
  insert into public.goods_receipts (establishment_id, id, no, supplier_id, po_id, invoice_no, currency, total_minor, note, actor_id)
  values (p_establishment, rid, rno, sid, poid, inv, cur, total, private.text_or_null(p_receipt ->> 'note'), auth.uid());
  -- Pas 2: mete stock la (menm règ ak stock_in: lo, ekspirasyon, pwodui kontwole).
  for l in select * from jsonb_array_elements(lines) loop
    mid := private.write_stock_in(p_establishment, md5(p_op::text || ':rcv:' || (l ->> 'line_no'))::uuid, jsonb_build_object(
      'product_id', l ->> 'product_id', 'level', l ->> 'level', 'quantity', (l ->> 'quantity')::bigint,
      'lot_number', l ->> 'lot', 'expiry', l ->> 'expiry', 'cost_minor', (l ->> 'cost')::bigint * (l ->> 'quantity')::bigint,
      'cost_currency', cur::text, 'supplier', sup.name, 'note', 'Resepsyon #' || rno));
    lotn := l ->> 'lot';
    expd := case when (l ->> 'expiry') is null then null else (l ->> 'expiry')::date end;
    insert into public.receipt_lines (establishment_id, receipt_id, line_no, po_line_no, product_id, level, quantity, unit_cost_minor, lot_number, expiry_date, movement_id)
    values (p_establishment, rid, (l ->> 'line_no')::int, (l ->> 'po_line_no')::int, (l ->> 'product_id')::uuid, l ->> 'level', (l ->> 'quantity')::bigint,
      (l ->> 'cost')::bigint, lotn, expd, mid);
  end loop;
  if total > 0 then
    insert into public.supplier_entries (establishment_id, id, supplier_id, kind, currency, amount_minor, receipt_id, actor_id)
    values (p_establishment, md5(p_op::text || ':inv')::uuid, sid, 'invoice', cur, total, rid, auth.uid());
  end if;
  st := null;
  if poid is not null then
    st := case when exists (select 1 from public.po_lines pl where pl.establishment_id = p_establishment and pl.po_id = poid and private.po_received(p_establishment, poid, pl.line_no) < pl.quantity)
      then 'partial' else 'received' end;
    update public.purchase_orders set status = st, closed_at = case when st = 'received' then now() else null end where establishment_id = p_establishment and id = poid;
  end if;
  perform private.audit(p_establishment, 'purchase.received', 'goods_receipt', rid::text, jsonb_build_object('no', rno, 'supplier', sup.name, 'lines', n, 'po', po.no));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('receipt_id', rid, 'no', rno, 'total_minor', total, 'po_status', st));
end $$;

-- ---------- RPC: peman founisè ----------
create or replace function public.pay_supplier(p_establishment uuid, p_op uuid, p_payment jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','supplier_pay','x',p_payment); done jsonb; sid uuid := (p_payment ->> 'supplier_id')::uuid; cur public.currency_code;
  amt bigint; bal bigint; meth text := coalesce(p_payment ->> 'method', 'cash');
begin
  perform private.require_buy_write(p_establishment);
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  if sid is null or meth not in ('cash','moncash','natcash','bank','check','other') then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  cur := private.valid_currency(p_payment ->> 'currency');
  amt := private.nat(p_payment -> 'amount_minor', 1, 100000000000000, 'invalid_amount');
  perform 1 from public.suppliers where establishment_id = p_establishment and id = sid for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  bal := private.supplier_balance(p_establishment, sid, cur);
  if amt > bal then raise exception 'BN:overpay' using errcode = 'P0001'; end if;
  insert into public.supplier_entries (establishment_id, id, supplier_id, kind, currency, amount_minor, method, reference, note, actor_id)
  values (p_establishment, p_op, sid, 'payment', cur, -amt, meth, private.text_or_null(p_payment ->> 'reference'), private.text_or_null(p_payment ->> 'note'), auth.uid());
  perform private.audit(p_establishment, 'supplier.paid', 'supplier', sid::text, jsonb_build_object('amount_minor', amt, 'currency', cur, 'method', meth));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('entry_id', p_op, 'balance_minor', bal - amt));
end $$;

-- ---------- Lekti ----------
create or replace function public.purchasing_snapshot(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_buy_read(p_establishment);
  return jsonb_build_object(
    'suppliers', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'phone', s.phone, 'email', s.email, 'address', s.address,
        'notes', s.notes, 'status', s.status,
        'balances', coalesce((select jsonb_object_agg(b.currency, b.bal) from (
            select e.currency::text as currency, sum(e.amount_minor)::bigint as bal from public.supplier_entries e
            where e.establishment_id = p_establishment and e.supplier_id = s.id group by e.currency having sum(e.amount_minor) <> 0) b), '{}'::jsonb))
        order by lower(s.name)) from public.suppliers s where s.establishment_id = p_establishment), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(o order by o.no desc) from (
        select po.id, po.no, po.supplier_id, po.status, po.currency, po.expected_date, po.created_at, po.ordered_at,
          (select coalesce(sum(pl.quantity * pl.unit_cost_minor), 0)::bigint from public.po_lines pl where pl.establishment_id = po.establishment_id and pl.po_id = po.id) as total_minor,
          (select count(*)::int from public.po_lines pl where pl.establishment_id = po.establishment_id and pl.po_id = po.id) as lines
        from public.purchase_orders po where po.establishment_id = p_establishment order by po.no desc limit 200) o), '[]'::jsonb),
    'receipts', coalesce((select jsonb_agg(r order by r.no desc) from (
        select g.id, g.no, g.supplier_id, g.po_id, g.invoice_no, g.currency, g.total_minor, g.created_at
        from public.goods_receipts g where g.establishment_id = p_establishment order by g.no desc limit 200) r), '[]'::jsonb));
end $$;

create or replace function public.purchase_detail(p_establishment uuid, p_po uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare po public.purchase_orders%rowtype;
begin
  perform private.require_buy_read(p_establishment);
  select * into po from public.purchase_orders where establishment_id = p_establishment and id = p_po;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  return jsonb_build_object('id', po.id, 'no', po.no, 'supplier_id', po.supplier_id, 'status', po.status, 'currency', po.currency,
    'expected_date', po.expected_date, 'note', po.note, 'created_at', po.created_at, 'ordered_at', po.ordered_at,
    'lines', coalesce((select jsonb_agg(jsonb_build_object('line_no', pl.line_no, 'product_id', pl.product_id, 'level', pl.level, 'quantity', pl.quantity,
        'unit_cost_minor', pl.unit_cost_minor, 'received', private.po_received(p_establishment, po.id, pl.line_no)) order by pl.line_no)
      from public.po_lines pl where pl.establishment_id = p_establishment and pl.po_id = po.id), '[]'::jsonb),
    'receipts', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'no', g.no, 'invoice_no', g.invoice_no, 'total_minor', g.total_minor, 'created_at', g.created_at) order by g.no)
      from public.goods_receipts g where g.establishment_id = p_establishment and g.po_id = po.id), '[]'::jsonb));
end $$;

create or replace function public.receipt_detail(p_establishment uuid, p_receipt uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g public.goods_receipts%rowtype;
begin
  perform private.require_buy_read(p_establishment);
  select * into g from public.goods_receipts where establishment_id = p_establishment and id = p_receipt;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  return jsonb_build_object('id', g.id, 'no', g.no, 'supplier_id', g.supplier_id, 'po_id', g.po_id, 'invoice_no', g.invoice_no, 'currency', g.currency,
    'total_minor', g.total_minor, 'note', g.note, 'created_at', g.created_at,
    'lines', coalesce((select jsonb_agg(jsonb_build_object('line_no', rl.line_no, 'product_id', rl.product_id, 'name', pr.name, 'level', rl.level,
        'quantity', rl.quantity, 'unit_cost_minor', rl.unit_cost_minor, 'lot_number', rl.lot_number, 'expiry', rl.expiry_date) order by rl.line_no)
      from public.receipt_lines rl join public.products pr on pr.establishment_id = rl.establishment_id and pr.id = rl.product_id
      where rl.establishment_id = p_establishment and rl.receipt_id = g.id), '[]'::jsonb));
end $$;

create or replace function public.supplier_ledger(p_establishment uuid, p_supplier uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_buy_read(p_establishment);
  if not exists (select 1 from public.suppliers where establishment_id = p_establishment and id = p_supplier) then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  return coalesce((select jsonb_agg(x order by x.at desc) from (
    select e.id, e.kind, e.currency, e.amount_minor, e.method, e.reference, e.note, e.receipt_id, e.created_at as at, g.no as receipt_no, g.invoice_no
    from public.supplier_entries e left join public.goods_receipts g on g.establishment_id = e.establishment_id and g.id = e.receipt_id
    where e.establishment_id = p_establishment and e.supplier_id = p_supplier order by e.created_at desc limit 200) x), '[]'::jsonb);
end $$;

-- Istorik pri acha yon pwodui. Mwayèn nan se mwayèn pondere resepsyon yo, PA valè stock la.
create or replace function public.product_cost_history(p_establishment uuid, p_product uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_buy_read(p_establishment);
  if not exists (select 1 from public.products where establishment_id = p_establishment and id = p_product) then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'history', coalesce((select jsonb_agg(h order by h.at desc) from (
      select g.id as receipt_id, g.no as receipt_no, g.created_at as at, s.name as supplier, g.currency, rl.level, rl.quantity, rl.unit_cost_minor,
        (rc.cost_minor::numeric / rc.quantity)::numeric(20,4) as per_base_minor
      from public.receipt_lines rl
      join public.goods_receipts g on g.establishment_id = rl.establishment_id and g.id = rl.receipt_id
      join public.suppliers s on s.establishment_id = g.establishment_id and s.id = g.supplier_id
      join public.stock_receipt_costs rc on rc.establishment_id = rl.establishment_id and rc.movement_id = rl.movement_id
      where rl.establishment_id = p_establishment and rl.product_id = p_product order by g.created_at desc limit 50) h), '[]'::jsonb),
    'average', coalesce((select jsonb_object_agg(a.currency, a.avg_minor) from (
      select g.currency::text as currency, round(sum(rc.cost_minor)::numeric / sum(rc.quantity), 2) as avg_minor
      from public.receipt_lines rl
      join public.goods_receipts g on g.establishment_id = rl.establishment_id and g.id = rl.receipt_id
      join public.stock_receipt_costs rc on rc.establishment_id = rl.establishment_id and rc.movement_id = rl.movement_id
      where rl.establishment_id = p_establishment and rl.product_id = p_product group by g.currency) a), '{}'::jsonb));
end $$;

do $do$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'private'::regnamespace
      and p.proname in ('require_buy_write','require_buy_read','nat','valid_currency','po_received','supplier_balance') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('save_supplier','save_po','order_po','cancel_po','close_po','receive_goods','pay_supplier','purchasing_snapshot','purchase_detail','receipt_detail','supplier_ledger','product_cost_history') loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $do$;
