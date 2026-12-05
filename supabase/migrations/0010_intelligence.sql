-- Faz 6: BN Stock Intelligence (done istwa vant sèlman; kalkil la fèt nan app la).
--  * Se plan ki gen fonksyon "forecast" (Plus, Custom si li gen l) ki ka li done sa yo.
--  * Pa gen tablo nouvo. RPC a li sèlman: vant ki pa anile (an inite baz), retou, ak kantite ki deja kòmande men poko resevwa.
--  * Pa gen pri, pa gen kliyan, pa gen done finansye nan repons lan.

create or replace function public.demand_history(p_establishment uuid, p_days int default 90) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare tz constant text := 'America/Port-au-Prince'; today date := private.haiti_today(); res jsonb;
begin
  perform private.require_user();
  if not (private.has_permission(p_establishment, 'catalog.view') and private.has_permission(p_establishment, 'stock.view')) then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  if not coalesce((select (e.features ->> 'forecast') = 'true' from private.entitlement(p_establishment) e), false) then
    raise exception 'BN:plan_required' using errcode = '42501';
  end if;
  if p_days is null or p_days < 14 or p_days > 365 then raise exception 'BN:invalid_range' using errcode = '22023'; end if;

  with
  s as (
    select sl.product_id, (today - (sa.created_at at time zone tz)::date) as ago, sum(sl.quantity * sl.unit_factor)::bigint as qty
    from public.sales sa join public.sale_lines sl on sl.establishment_id = sa.establishment_id and sl.sale_id = sa.id
    where sa.establishment_id = p_establishment
      and (sa.created_at at time zone tz)::date between today - (p_days - 1) and today
      and not exists (select 1 from public.sale_voids v where v.establishment_id = sa.establishment_id and v.sale_id = sa.id)
    group by 1, 2),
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
    'first_sale_day', (select min((created_at at time zone tz)::date) from public.sales where establishment_id = p_establishment),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', x.product_id, 'daily', x.daily, 'returned', coalesce(r.qty, 0)) order by x.product_id)
      from (select product_id, jsonb_agg(jsonb_build_array(ago, qty) order by ago) daily from s group by product_id) x
      left join r on r.product_id = x.product_id), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('id', product_id, 'qty', qty) order by product_id) from inc where qty > 0), '[]'::jsonb)
  ) into res;
  return res;
end $$;

do $do$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'demand_history' loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $do$;
