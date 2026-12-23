-- Non ki parèt sou fich enprime yo (olye imèl la). Chak moun mete pwòp non pa l; pèsonn pa ka mete non pou yon lòt.
create table if not exists public.print_names (
  establishment_id uuid not null references public.establishments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  full_name text not null check (length(btrim(full_name)) between 2 and 120),
  updated_at timestamptz not null default now(), primary key (establishment_id, user_id)
);
alter table public.print_names enable row level security;
revoke all on public.print_names from public, anon, authenticated;
create or replace function public.print_names(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.has_permission(p_establishment, 'patient.view') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  return (select coalesce(jsonb_object_agg(u.email, n.full_name), '{}'::jsonb) from public.print_names n join auth.users u on u.id = n.user_id where n.establishment_id = p_establishment);
end $$;
create or replace function public.set_my_print_name(p_establishment uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_write(p_establishment, 'patient.view');
  insert into public.print_names (establishment_id, user_id, full_name) values (p_establishment, auth.uid(), btrim(p_name))
  on conflict (establishment_id, user_id) do update set full_name = excluded.full_name, updated_at = now();
  perform private.audit(p_establishment, 'print_name.saved', 'print_name', auth.uid()::text, jsonb_build_object('name', btrim(p_name)));
end $$;
revoke all on function public.print_names(uuid), public.set_my_print_name(uuid, text) from public, anon, authenticated;
grant execute on function public.print_names(uuid), public.set_my_print_name(uuid, text) to authenticated;
