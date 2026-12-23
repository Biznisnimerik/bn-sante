-- Tanperati ki te antre san entènèt: yo kenbe vrè lè yo te li a. received_at di kilè sèvè a te resevwa l.
alter table public.cold_readings add column if not exists received_at timestamptz not null default now();
drop function if exists public.add_cold_reading(uuid, uuid, uuid, numeric, text);
create or replace function public.add_cold_reading(p_establishment uuid, p_op uuid, p_point uuid, p_temp numeric, p_note text, p_read_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  perform private.require_write(p_establishment, 'stock.view');
  if p_op is null or p_temp is null or p_temp not between -90 and 60 then raise exception 'BN:invalid_quantity' using errcode = '22023'; end if;
  -- 5 minit: revèy telefòn yo pa toujou egzak
  if p_read_at > now() + interval '5 minutes' or p_read_at < now() - interval '30 days' then raise exception 'BN:invalid_date' using errcode = '22023'; end if;
  -- yon frijidè yo retire pandan telefòn nan te san koneksyon toujou aksepte liy li
  select * into c from public.cold_points where establishment_id = p_establishment and id = p_point and (is_active or p_read_at is not null);
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  -- shortcut: limit yo se sa ki la lè sèvè a resevwa liy lan; kenbe istwa limit yo si yon moun mande l
  insert into public.cold_readings (id, establishment_id, point_id, temp_c, min_c, max_c, note, read_by, read_at)
  values (p_op, p_establishment, p_point, p_temp, c.min_c, c.max_c, private.text_or_null(p_note), auth.uid(), least(coalesce(p_read_at, now()), now())) on conflict (id) do nothing;
end $$;
revoke all on function public.add_cold_reading(uuid, uuid, uuid, numeric, text, timestamptz) from public, anon, authenticated;
grant execute on function public.add_cold_reading(uuid, uuid, uuid, numeric, text, timestamptz) to authenticated;
