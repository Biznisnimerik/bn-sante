-- Kontwòl: tanperati frijidè yo ak dat lisans yo. Limit ak rapèl yo se responsab etablisman an ki mete yo;
-- app la konpare sèlman, li pa di sa pou fè ak yon medikaman. Yon tanperati anrejistre pa ka modifye.
create table if not exists public.cold_points (
  id uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  min_c numeric(4,1) not null check (min_c between -90 and 60), max_c numeric(4,1) not null check (max_c between -90 and 60),
  is_active boolean not null default true, created_at timestamptz not null default now(),
  check (min_c < max_c), unique (establishment_id, id)
);
create table if not exists public.cold_readings (
  id uuid primary key,
  establishment_id uuid not null, point_id uuid not null,
  temp_c numeric(4,1) not null check (temp_c between -90 and 60),
  min_c numeric(4,1) not null, max_c numeric(4,1) not null,
  note text check (length(note) <= 300), read_by uuid not null, read_at timestamptz not null default now(),
  foreign key (establishment_id, point_id) references public.cold_points (establishment_id, id) on delete cascade
);
create index if not exists cold_readings_idx on public.cold_readings (establishment_id, read_at desc);
create table if not exists public.licences (
  id uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments(id) on delete cascade,
  name text not null check (length(name) between 1 and 120), number text check (length(number) <= 80),
  expires_on date not null, remind_days int not null default 30 check (remind_days between 0 and 365),
  is_active boolean not null default true, created_at timestamptz not null default now()
);
create index if not exists licences_idx on public.licences (establishment_id, expires_on);
alter table public.cold_points enable row level security; alter table public.cold_readings enable row level security; alter table public.licences enable row level security;
revoke all on public.cold_points, public.cold_readings, public.licences from public, anon, authenticated;

create or replace function public.controls_snapshot(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.has_permission(p_establishment, 'stock.view') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  return jsonb_build_object('today', private.haiti_today(),
    'points', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'min_c', c.min_c, 'max_c', c.max_c) order by c.name), '[]'::jsonb)
      from public.cold_points c where c.establishment_id = p_establishment and c.is_active),
    'readings', (select coalesce(jsonb_agg(to_jsonb(r) order by r.read_at desc), '[]'::jsonb) from (
      select x.id, x.point_id, c.name as point, x.temp_c, x.min_c, x.max_c, x.note, x.read_at, u.email as by
      from public.cold_readings x join public.cold_points c on c.id = x.point_id left join auth.users u on u.id = x.read_by
      where x.establishment_id = p_establishment order by x.read_at desc limit 100) r),
    'licences', case when private.has_permission(p_establishment, 'stock.adjust.approve') then
      (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'number', l.number, 'expires_on', l.expires_on, 'remind_days', l.remind_days) order by l.expires_on), '[]'::jsonb)
        from public.licences l where l.establishment_id = p_establishment and l.is_active) else '[]'::jsonb end);
end $$;

create or replace function public.add_cold_reading(p_establishment uuid, p_op uuid, p_point uuid, p_temp numeric, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  perform private.require_write(p_establishment, 'stock.view');
  if p_op is null or p_temp is null or p_temp not between -90 and 60 then raise exception 'BN:invalid_quantity' using errcode = '22023'; end if;
  select * into c from public.cold_points where establishment_id = p_establishment and id = p_point and is_active;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  -- limit yo kopye nan liy lan: si yo chanje pita, istwa a rete jan li te ye
  insert into public.cold_readings (id, establishment_id, point_id, temp_c, min_c, max_c, note, read_by)
  values (p_op, p_establishment, p_point, p_temp, c.min_c, c.max_c, private.text_or_null(p_note), auth.uid()) on conflict (id) do nothing;
end $$;

create or replace function public.save_control(p_establishment uuid, p_kind text, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare rid uuid := (p ->> 'id')::uuid; off boolean := coalesce((p ->> 'remove')::boolean, false);
begin
  perform private.require_write(p_establishment, 'stock.adjust.approve');
  if p_kind = 'point' then
    if rid is null then insert into public.cold_points (establishment_id, name, min_c, max_c) values (p_establishment, btrim(p ->> 'name'), (p ->> 'min_c')::numeric, (p ->> 'max_c')::numeric) returning id into rid;
    elsif off then update public.cold_points set is_active = false where establishment_id = p_establishment and id = rid;
    else update public.cold_points set name = btrim(p ->> 'name'), min_c = (p ->> 'min_c')::numeric, max_c = (p ->> 'max_c')::numeric where establishment_id = p_establishment and id = rid; end if;
  elsif p_kind = 'licence' then
    if rid is null then insert into public.licences (establishment_id, name, number, expires_on, remind_days)
      values (p_establishment, btrim(p ->> 'name'), private.text_or_null(p ->> 'number'), (p ->> 'expires_on')::date, (p ->> 'remind_days')::int) returning id into rid;
    elsif off then update public.licences set is_active = false where establishment_id = p_establishment and id = rid;
    else update public.licences set name = btrim(p ->> 'name'), number = private.text_or_null(p ->> 'number'), expires_on = (p ->> 'expires_on')::date, remind_days = (p ->> 'remind_days')::int
      where establishment_id = p_establishment and id = rid; end if;
  else raise exception 'BN:invalid_status' using errcode = '22023'; end if;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.audit(p_establishment, 'control.' || case when off then 'removed' else 'saved' end, p_kind, rid::text, '{}'::jsonb);
  return rid;
end $$;
revoke all on function public.controls_snapshot(uuid), public.add_cold_reading(uuid, uuid, uuid, numeric, text), public.save_control(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.controls_snapshot(uuid), public.add_cold_reading(uuid, uuid, uuid, numeric, text), public.save_control(uuid, text, jsonb) to authenticated;
