-- "Jwenn swen": vitrin piblik etablisman ki sèvi ak BN Santé, ak demann randevou moun ki poko pasyan.
-- Pèsòn pa parèt san li pa vle: vitrin nan fèmen jiskaske responsab la louvri l, epi BN dwe verifye etablisman an.
create table if not exists public.public_profiles (
  establishment_id uuid primary key references public.establishments(id) on delete cascade,
  is_listed boolean not null default false,
  takes_requests boolean not null default false,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  phone text check (phone ~ '^[0-9 +()-]{6,20}$'),
  about text check (length(about) <= 200),
  open24 boolean not null default false,
  needs text[] not null default '{}' check (needs <@ array['ijans','medikaman','lafyev','gwoses','timoun','vaksen','swivi','analiz','dan','je']),
  updated_at timestamptz not null default now()
);
create table if not exists public.appointment_requests (
  id uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments(id) on delete cascade,
  full_name text not null check (length(btrim(full_name)) between 2 and 120),
  phone text not null check (phone ~ '^[0-9]{8,15}$'),
  wanted_day date not null,
  need text check (need in ('ijans','medikaman','lafyev','gwoses','timoun','vaksen','swivi','analiz','dan','je')),
  status text not null default 'new' check (status in ('new','accepted','declined')),
  handled_by uuid references auth.users(id),
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists appointment_requests_inbox on public.appointment_requests (establishment_id, status, wanted_day);
-- Okenn aksè dirèk: tout pase nan fonksyon ki anba yo.
alter table public.public_profiles enable row level security;
alter table public.appointment_requests enable row level security;
revoke all on public.public_profiles, public.appointment_requests from public, anon, authenticated;

create or replace function public.public_directory() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'n', e.name, 'k', e.kind, 'a', p.lat, 'o', p.lng, 'c', c.name, 'p', p.phone,
      'h', p.open24, 's', to_jsonb(p.needs), 'about', p.about, 'book', p.takes_requests) order by e.name), '[]'::jsonb)
  from public.public_profiles p join public.establishments e on e.id = p.establishment_id join public.cities c on c.id = e.city_id
  where p.is_listed and e.verification = 'verified';
$$;

create or replace function public.get_public_profile(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission(p_establishment, 'establishment.manage') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  return (select jsonb_build_object('verified', e.verification = 'verified', 'profile', to_jsonb(p) - 'establishment_id')
          from public.establishments e left join public.public_profiles p on p.establishment_id = e.id where e.id = p_establishment);
end $$;

create or replace function public.save_public_profile(p_establishment uuid, p_profile jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_write(p_establishment, 'establishment.manage');
  insert into public.public_profiles (establishment_id, is_listed, takes_requests, lat, lng, phone, about, open24, needs, updated_at)
  values (p_establishment, coalesce((p_profile ->> 'is_listed')::boolean, false), coalesce((p_profile ->> 'takes_requests')::boolean, false),
    (p_profile ->> 'lat')::double precision, (p_profile ->> 'lng')::double precision, private.text_or_null(p_profile ->> 'phone'), private.text_or_null(p_profile ->> 'about'),
    coalesce((p_profile ->> 'open24')::boolean, false), array(select distinct jsonb_array_elements_text(coalesce(p_profile -> 'needs', '[]'::jsonb))), now())
  on conflict (establishment_id) do update set is_listed = excluded.is_listed, takes_requests = excluded.takes_requests, lat = excluded.lat, lng = excluded.lng,
    phone = excluded.phone, about = excluded.about, open24 = excluded.open24, needs = excluded.needs, updated_at = now();
  perform private.audit(p_establishment, 'public_profile.saved', 'public_profile', p_establishment::text, jsonb_build_object('listed', p_profile -> 'is_listed'));
end $$;

-- Nenpòt moun, san kont. Pa gen kesyon medikal ladan l: non, telefòn, jou ak kalite bezwen sèlman.
-- shortcut: limit pa telefòn ak pa etablisman; ajoute CAPTCHA si moun kòmanse voye fo demann.
create or replace function public.request_appointment(p_establishment uuid, p_name text, p_phone text, p_day date, p_need text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare tel text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'); today date := (now() at time zone 'America/Port-au-Prince')::date;
begin
  perform 1 from public.public_profiles p join public.establishments e on e.id = p.establishment_id
    where e.id = p_establishment and p.is_listed and p.takes_requests and e.verification = 'verified' for update of p;
  if not found then raise exception 'BN:not_available' using errcode = 'P0001'; end if;
  if tel !~ '^[0-9]{8,15}$' or length(btrim(coalesce(p_name, ''))) not between 2 and 120 or p_day is null or p_day not between today and today + 90 then
    raise exception 'BN:invalid_input' using errcode = '22023'; end if;
  if (select count(*) from public.appointment_requests where establishment_id = p_establishment and phone = tel and status = 'new') >= 3
     or (select count(*) from public.appointment_requests where phone = tel and created_at > now() - interval '1 day') >= 5
     or (select count(*) from public.appointment_requests where establishment_id = p_establishment and created_at > now() - interval '1 day') >= 100 then
    raise exception 'BN:too_many' using errcode = 'P0001'; end if;
  insert into public.appointment_requests (establishment_id, full_name, phone, wanted_day, need) values (p_establishment, btrim(p_name), tel, p_day, nullif(p_need, ''));
end $$;

create or replace function public.appointment_requests_inbox(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.has_permission(p_establishment, 'queue.manage') or private.has_permission(p_establishment, 'establishment.manage')) then
    raise exception 'BN:forbidden' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', full_name, 'phone', phone, 'day', wanted_day, 'need', need, 'at', created_at) order by wanted_day, created_at), '[]'::jsonb)
          from public.appointment_requests where establishment_id = p_establishment and status = 'new');
end $$;
create or replace function public.answer_appointment_request(p_establishment uuid, p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_write(p_establishment, case when private.has_permission(p_establishment, 'queue.manage') then 'queue.manage' else 'establishment.manage' end);
  update public.appointment_requests set status = case when p_accept then 'accepted' else 'declined' end, handled_by = (select auth.uid()), handled_at = now()
    where id = p_id and establishment_id = p_establishment and status = 'new';
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
end $$;

revoke all on function public.public_directory(), public.get_public_profile(uuid), public.save_public_profile(uuid, jsonb), public.request_appointment(uuid, text, text, date, text),
  public.appointment_requests_inbox(uuid), public.answer_appointment_request(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.public_directory(), public.request_appointment(uuid, text, text, date, text) to anon, authenticated;
grant execute on function public.get_public_profile(uuid), public.save_public_profile(uuid, jsonb), public.appointment_requests_inbox(uuid),
  public.answer_appointment_request(uuid, uuid, boolean) to authenticated;
