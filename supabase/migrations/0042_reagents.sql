-- Reyaktif ak materyèl laboratwa: menm stock ak famasi a (lo, dat, minimòm), yon kategori ak yon rezon « sèvi nan travay ».
-- Teknisyen an wè stock la epi retire reyaktif sèlman (stock.use); pwopriyetè/manadjè jere pwodui ak acha.
alter table public.products drop constraint if exists products_category_check;
alter table public.products add constraint products_category_check check (category in ('pain','antibiotic','vitamin','digestive','care','reagent','other'));
alter table public.stock_movements drop constraint if exists stock_movements_reason_check;
alter table public.stock_movements add constraint stock_movements_reason_check check (reason in ('used','damaged','expired','loss','supplier_return','other'));
create index if not exists movements_used_idx on public.stock_movements (establishment_id, created_at) where reason = 'used';

insert into public.role_permissions (role, permission) values
  ('lab_tech', 'catalog.view'), ('lab_tech', 'stock.view'), ('lab_tech', 'stock.use') on conflict do nothing;

create or replace function public.stock_out(p_establishment uuid, p_op uuid, p_lot uuid, p_level text, p_quantity bigint, p_reason text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','out','lot',p_lot,'level',p_level,'q',p_quantity,'reason',p_reason,'note',p_note);
  done jsonb; l record; un record; mid bigint; full_move boolean;
begin
  full_move := private.has_permission(p_establishment, 'stock.move');
  perform private.require_write(p_establishment, case when full_move then 'stock.move' else 'stock.use' end);
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  select lt.*, pr.is_regulated, pr.category into l from public.lots lt join public.products pr on pr.establishment_id = lt.establishment_id and pr.id = lt.product_id
    where lt.establishment_id = p_establishment and lt.id = p_lot for update of lt;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  -- Teknisyen lab: reyaktif sèlman, pa medikaman
  if not full_move and l.category <> 'reagent' then raise exception 'BN:forbidden' using errcode = '42501'; end if;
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

create or replace function public.demand_history(p_establishment uuid, p_days int default 90) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare tz constant text := 'America/Port-au-Prince'; today date := private.haiti_today(); res jsonb;
begin
  perform private.require_user();
  if not (private.has_permission(p_establishment, 'catalog.view') and private.has_permission(p_establishment, 'stock.view')) then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  if p_days is null or p_days < 14 or p_days > 365 then raise exception 'BN:invalid_range' using errcode = '22023'; end if;

  with
  -- Yon reyaktif pa vann: sa ki « sèvi nan travay » konte kòm itilizasyon
  s as (select t.product_id, t.ago, sum(t.qty)::bigint as qty from (
    select sl.product_id, (today - (sa.created_at at time zone tz)::date) as ago, sum(sl.quantity * sl.unit_factor)::bigint as qty
    from public.sales sa join public.sale_lines sl on sl.establishment_id = sa.establishment_id and sl.sale_id = sa.id
    where sa.establishment_id = p_establishment
      and (sa.created_at at time zone tz)::date between today - (p_days - 1) and today
      and not exists (select 1 from public.sale_voids v where v.establishment_id = sa.establishment_id and v.sale_id = sa.id)
    group by 1, 2
    union all
    select m.product_id, (today - (m.created_at at time zone tz)::date), sum(-m.delta)::bigint
    from public.stock_movements m
    where m.establishment_id = p_establishment and m.kind = 'out' and m.reason = 'used'
      and (m.created_at at time zone tz)::date between today - (p_days - 1) and today
    group by 1, 2) t group by 1, 2),
  r as (
    select sl.product_id, sum(rl.quantity * sl.unit_factor)::bigint as qty
    from public.sale_returns rt
    join public.return_lines rl on rl.establishment_id = rt.establishment_id and rl.return_id = rt.id
    join public.sale_lines sl on sl.establishment_id = rl.establishment_id and sl.sale_id = rl.sale_id and sl.line_no = rl.line_no
    where rt.establishment_id = p_establishment and (rt.created_at at time zone tz)::date between today - (p_days - 1) and today
    group by 1),
  inc as (
    select pl.product_id,
      sum(greatest(pl.quantity - private.po_received(p_establishment, pl.po_id, pl.line_no), 0)
          * coalesce((select u.factor from public.product_units u where u.establishment_id = pl.establishment_id and u.product_id = pl.product_id and u.level = pl.level), 1))::bigint as qty
    from public.po_lines pl join public.purchase_orders po on po.establishment_id = pl.establishment_id and po.id = pl.po_id
    where pl.establishment_id = p_establishment and po.status in ('ordered', 'partial')
    group by 1)
  select jsonb_build_object(
    'today', today, 'days', p_days,
    'first_sale_day', least((select min((created_at at time zone tz)::date) from public.sales where establishment_id = p_establishment),
      (select min((created_at at time zone tz)::date) from public.stock_movements where establishment_id = p_establishment and reason = 'used')),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', x.product_id, 'daily', x.daily, 'returned', coalesce(r.qty, 0)) order by x.product_id)
      from (select product_id, jsonb_agg(jsonb_build_array(ago, qty) order by ago) daily from s group by product_id) x
      left join r on r.product_id = x.product_id), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('id', product_id, 'qty', qty) order by product_id) from inc where qty > 0), '[]'::jsonb)
  ) into res;
  return res;
end $$;
