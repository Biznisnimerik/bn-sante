-- Transfè stock ant sikisal: 2 etablisman ki gen menm pwopriyetè. Machandiz la sòti nan stock la lè yo voye l,
-- li antre lòt kote a sèlman lè yon moun la konfime li resevwa l. Tout pase pa fonksyon: okenn aksè dirèk sou tab la.
create table if not exists public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  from_establishment uuid not null, product_id uuid not null, lot_id uuid not null,
  to_establishment uuid not null references public.establishments(id) on delete restrict,
  quantity bigint not null check (quantity between 1 and 1000000),
  note text check (length(note) <= 300),
  status text not null default 'sent' check (status in ('sent','received','cancelled')),
  sent_by uuid not null, sent_at timestamptz not null default now(),
  closed_by uuid, closed_at timestamptz,
  check (from_establishment <> to_establishment),
  check ((status = 'sent') = (closed_at is null)),
  foreign key (from_establishment, product_id, lot_id) references public.lots (establishment_id, product_id, id)
);
create index if not exists transfers_from_idx on public.stock_transfers (from_establishment, sent_at desc);
create index if not exists transfers_to_idx on public.stock_transfers (to_establishment, sent_at desc);
alter table public.stock_transfers enable row level security;
revoke all on public.stock_transfers from public, anon, authenticated;

create or replace function private.same_owner(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select a <> b and exists (select 1 from public.memberships x join public.memberships y on y.user_id = x.user_id
    where x.establishment_id = a and y.establishment_id = b and x.role = 'owner' and y.role = 'owner' and x.is_active and y.is_active);
$$;

create or replace function public.transfers_snapshot(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.has_permission(p_establishment, 'stock.view') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'places', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name) order by e.name), '[]'::jsonb)
      from public.establishments e where private.same_owner(p_establishment, e.id)),
    'transfers', (select coalesce(jsonb_agg(to_jsonb(r) order by r.sent_at desc), '[]'::jsonb) from (
      select t.id, t.status, t.quantity, t.note, t.sent_at, t.closed_at, t.from_establishment = p_establishment as outgoing,
        case when t.from_establishment = p_establishment then d.name else o.name end as place,
        p.name as product, p.base_unit as unit, l.lot_number, l.expiry_date as expiry
      from public.stock_transfers t
        join public.establishments o on o.id = t.from_establishment join public.establishments d on d.id = t.to_establishment
        join public.products p on p.establishment_id = t.from_establishment and p.id = t.product_id
        join public.lots l on l.establishment_id = t.from_establishment and l.id = t.lot_id
      where p_establishment in (t.from_establishment, t.to_establishment)
      order by (t.status = 'sent') desc, t.sent_at desc limit 100) r));
end $$;

create or replace function public.send_transfer(p_establishment uuid, p_op uuid, p_to uuid, p_lot uuid, p_quantity bigint, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','transfer','to',p_to,'lot',p_lot,'q',p_quantity,'note',p_note); done jsonb; l record; tid uuid;
begin
  perform private.require_write(p_establishment, 'stock.move');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  if p_to is null or not private.same_owner(p_establishment, p_to) then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000000 then raise exception 'BN:invalid_quantity' using errcode = '22023'; end if;
  select lt.*, pr.is_regulated into l from public.lots lt join public.products pr on pr.establishment_id = lt.establishment_id and pr.id = lt.product_id
    where lt.establishment_id = p_establishment and lt.id = p_lot for update of lt;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.require_regulated(p_establishment, l.is_regulated);
  if l.expiry_date < private.haiti_today() then raise exception 'BN:already_expired' using errcode = 'P0001'; end if;
  -- menm deklanchè ak lòt sòti yo: li refize si stock la pa ase
  insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, reason, note, actor_id)
  values (p_establishment, l.product_id, p_lot, p_op, 'out', -p_quantity, 'base', 1, 'other',
    'Transfè: ' || (select name from public.establishments where id = p_to), auth.uid());
  insert into public.stock_transfers (from_establishment, product_id, lot_id, to_establishment, quantity, note, sent_by)
  values (p_establishment, l.product_id, p_lot, p_to, p_quantity, private.text_or_null(p_note), auth.uid()) returning id into tid;
  perform private.audit(p_establishment, 'transfer.sent', 'stock_transfer', tid::text, jsonb_build_object('to', p_to, 'quantity', p_quantity));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('transfer_id', tid));
end $$;

create or replace function public.receive_transfer(p_establishment uuid, p_op uuid, p_transfer uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','transfer_in','id',p_transfer); done jsonb; t record; src record; dst record; l record; pid uuid; mid bigint; dlot uuid; c record;
begin
  perform private.require_write(p_establishment, 'stock.move');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  select * into t from public.stock_transfers where id = p_transfer and to_establishment = p_establishment for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if t.status <> 'sent' then raise exception 'BN:stale' using errcode = 'P0001'; end if;
  select * into src from public.products where establishment_id = t.from_establishment and id = t.product_id;
  select * into l from public.lots where establishment_id = t.from_establishment and id = t.lot_id;
  perform pg_advisory_xact_lock(hashtextextended('product:' || p_establishment::text, 0));
  select * into dst from public.products where establishment_id = p_establishment and status = 'active' and lower(btrim(name)) = lower(btrim(src.name)) limit 1;
  if found then
    if lower(btrim(dst.base_unit)) <> lower(btrim(src.base_unit)) then raise exception 'BN:transfer_unit' using errcode = 'P0001'; end if;
    pid := dst.id;
  else
    pid := private.write_product(p_establishment, jsonb_build_object('name', src.name, 'generic_name', src.generic_name, 'brand', src.brand,
      'category', src.category, 'description', src.description, 'storage_info', src.storage_info, 'base_unit', src.base_unit, 'currency', src.currency,
      'min_stock', src.min_stock, 'is_regulated', src.is_regulated, 'tracks_expiry', src.tracks_expiry,
      'units', (select jsonb_agg(jsonb_build_object('level', u.level, 'factor', u.factor, 'price_minor', u.price_minor,
          'barcode', case when not exists (select 1 from public.product_units k where k.establishment_id = p_establishment and k.barcode = u.barcode) then u.barcode end))
        from public.product_units u where u.establishment_id = t.from_establishment and u.product_id = t.product_id)));
  end if;
  mid := private.write_stock_in(p_establishment, p_op, jsonb_build_object('product_id', pid, 'level', 'base', 'quantity', t.quantity,
    'lot_number', l.lot_number, 'expiry', l.expiry_date, 'note', t.note, 'supplier', (select left(name, 160) from public.establishments where id = t.from_establishment)));
  select lot_id into dlot from public.stock_movements where establishment_id = p_establishment and id = mid; -- nimewo a rekòmanse pou chak etablisman
  -- pri acha a swiv machandiz la, pou valè stock la rete vre
  select sum(cost_minor)::numeric / sum(quantity) as unit, min(currency::text)::public.currency_code as cur into c
    from public.stock_receipt_costs where establishment_id = t.from_establishment and lot_id = t.lot_id;
  if c.unit is not null and not exists (select 1 from public.stock_receipt_costs where establishment_id = p_establishment and lot_id = dlot and currency <> c.cur) then
    insert into public.stock_receipt_costs (establishment_id, movement_id, lot_id, cost_minor, quantity, currency)
    values (p_establishment, mid, dlot, round(c.unit * t.quantity), t.quantity, c.cur);
  end if;
  update public.stock_transfers set status = 'received', closed_by = auth.uid(), closed_at = now() where id = t.id;
  perform private.audit(p_establishment, 'transfer.received', 'stock_transfer', t.id::text, jsonb_build_object('from', t.from_establishment, 'quantity', t.quantity));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('movement_id', mid, 'product_id', pid));
end $$;

-- Anile: sèlman moun ki te voye a, tank lòt kote a poko resevwa. Stock la tounen nan menm lo a.
create or replace function public.cancel_transfer(p_establishment uuid, p_op uuid, p_transfer uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','transfer_cancel','id',p_transfer); done jsonb; t record;
begin
  perform private.require_write(p_establishment, 'stock.move');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  select * into t from public.stock_transfers where id = p_transfer and from_establishment = p_establishment for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if t.status <> 'sent' then raise exception 'BN:stale' using errcode = 'P0001'; end if;
  insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, note, actor_id)
  values (p_establishment, t.product_id, t.lot_id, p_op, 'in', t.quantity, 'base', 1, 'Transfè anile', auth.uid());
  update public.stock_transfers set status = 'cancelled', closed_by = auth.uid(), closed_at = now() where id = t.id;
  perform private.audit(p_establishment, 'transfer.cancelled', 'stock_transfer', t.id::text, '{}'::jsonb);
  return private.remember(p_establishment, p_op, request, jsonb_build_object('transfer_id', t.id));
end $$;

revoke all on function private.same_owner(uuid, uuid), public.transfers_snapshot(uuid), public.send_transfer(uuid, uuid, uuid, uuid, bigint, text),
  public.receive_transfer(uuid, uuid, uuid), public.cancel_transfer(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.transfers_snapshot(uuid), public.send_transfer(uuid, uuid, uuid, uuid, bigint, text),
  public.receive_transfer(uuid, uuid, uuid), public.cancel_transfer(uuid, uuid, uuid) to authenticated;
