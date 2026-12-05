-- Verifikasyon an 2 etap (TOTP: Google Authenticator, Microsoft Authenticator, 2FAS...).
-- Règ yo:
--   * Yon kont ki aktive 2 etap dwe tape kòd la (sesyon "aal2") anvan sèvè a montre l okenn etablisman.
--   * 2 etap OBLIGATWA pou admin BN ak pou tout pwopriyetè etablisman: san li, sèvè a pa ba yo aksè.
--   * Si yon moun pèdi telefòn li, admin BN ka efase 2 etap li (admin_reset_mfa); sa ekri nan admin_security_log.
-- Tout kontwòl aksè pase nan is_member / has_permission / my_establishments / is_platform_admin:
-- nou ajoute kondisyon an la, kidonk tout tablo ak fonksyon ki deja egziste yo respekte l otomatikman.

-- Sesyon an fini 2 etap? null = baz tès ki pa gen Supabase Auth (pa gen auth.jwt()).
create or replace function private.session_aal2() returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if to_regprocedure('auth.jwt()') is null then return null; end if;
  return coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
end $$;

create or replace function private.has_factor(u uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare found boolean;
begin
  if to_regclass('auth.mfa_factors') is null then return false; end if;
  execute 'select exists (select 1 from auth.mfa_factors f where f.user_id = $1 and f.status::text = ''verified'')' into found using u;
  return found;
end $$;

-- 2 etap obligatwa pou moun sa a? (admin BN, oswa pwopriyetè yon etablisman aktif)
create or replace function private.mfa_required(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.platform_admins a where a.user_id = u)
      or exists (select 1 from public.memberships m where m.user_id = u and m.role = 'owner' and m.is_active);
$$;

-- Sesyon an gen dwa wè done? Pa rele is_platform_admin isit (sa ta fè yon bouk).
create or replace function private.session_ok() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); aal boolean := private.session_aal2();
begin
  if u is null then return false; end if;
  if aal is true then return true; end if;
  if aal is null and to_regclass('auth.mfa_factors') is null then return true; end if;   -- baz tès san Auth
  if private.has_factor(u) then return false; end if;          -- li aktive 2 etap men li poko tape kòd la
  return not private.mfa_required(u);                           -- admin/pwopriyetè san 2 etap: pa gen aksè
end $$;

create or replace function private.is_member(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.session_ok() and exists (select 1 from public.memberships m
    where m.establishment_id = p and m.user_id = (select auth.uid()) and m.is_active);
$$;
create or replace function private.has_permission(p uuid, perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.session_ok() and exists (select 1 from public.memberships m
    join public.role_permissions rp on rp.role = m.role and rp.permission = perm
    where m.establishment_id = p and m.user_id = (select auth.uid()) and m.is_active);
$$;
create or replace function private.my_establishments(perm text default null) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select case when not private.session_ok() then '{}'::uuid[] else
    (select coalesce(array_agg(m.establishment_id), '{}') from public.memberships m
     where m.user_id = (select auth.uid()) and m.is_active
       and (perm is null or exists (select 1 from public.role_permissions rp where rp.role = m.role and rp.permission = perm))) end;
$$;
create or replace function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.session_ok() and exists (select 1 from private.platform_admins a where a.user_id = (select auth.uid()));
$$;

-- Aplikasyon an mande sa apre koneksyon pou l konnen ki ekran pou l montre:
--   need_enroll: li dwe aktive 2 etap anvan l kontinye;  need_code: li dwe tape kòd 6 chif la.
create or replace function public.security_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); f boolean; req boolean; aal boolean;
begin
  if u is null then raise exception 'Konekte anvan' using errcode = '42501'; end if;
  f := private.has_factor(u); req := private.mfa_required(u); aal := coalesce(private.session_aal2(), false);
  return jsonb_build_object('has_factor', f, 'required', req, 'aal2', aal,
    'need_code', f and not aal, 'need_enroll', req and not f);
end $$;
revoke all on function public.security_status() from public, anon;
grant execute on function public.security_status() to authenticated;

-- Jounal sekirite admin lan (ajoute sèlman)
create table if not exists public.admin_security_log (
  id bigint generated always as identity primary key,
  action text not null,
  target_user uuid,
  target_email text,
  actor_id uuid,
  created_at timestamptz not null default now()
);
revoke all on public.admin_security_log from public, anon, authenticated;
alter table public.admin_security_log enable row level security;
drop trigger if exists admin_security_log_append_only on public.admin_security_log;
create trigger admin_security_log_append_only before update or delete on public.admin_security_log
  for each row execute function private.forbid_change();

-- Moun nan pèdi telefòn li: admin BN efase 2 etap li. L ap oblije aktive l ankò si li pwopriyetè.
create or replace function public.admin_reset_mfa(p_email text) returns int
language plpgsql security definer set search_path = '' as $$
declare u uuid; n int := 0;
begin
  perform private.require_admin();
  select id into u from auth.users where lower(email) = lower(trim(p_email));
  if u is null then raise exception 'Pa gen kont ak imèl sa a' using errcode = 'P0002'; end if;
  if u = auth.uid() then raise exception 'Ou pa ka efase pwòp 2 etap ou' using errcode = '42501'; end if;
  if to_regclass('auth.mfa_factors') is not null then
    execute 'delete from auth.mfa_factors where user_id = $1' using u;
    get diagnostics n = row_count;
  end if;
  insert into public.admin_security_log (action, target_user, target_email, actor_id) values ('mfa.reset', u, lower(trim(p_email)), auth.uid());
  return n;
end $$;
revoke all on function public.admin_reset_mfa(text) from public, anon;
grant execute on function public.admin_reset_mfa(text) to authenticated;

revoke all on function private.session_aal2(), private.has_factor(uuid), private.mfa_required(uuid), private.session_ok() from public, anon;
