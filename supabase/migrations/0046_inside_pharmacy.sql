-- Famasi entèn yon klinik: mèt biznis la deside ki moun nan ekip la ki ka travay ladan l (mis, doktè, resepsyonis, oswa li menm).
-- Manm nan kenbe wòl li, epi li jwenn dwa famasyen an anplis: òdonans, vant, stock.
alter table public.memberships add column if not exists in_pharmacy boolean not null default false;

create or replace function private.has_permission(p uuid, perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.session_ok() and exists (select 1 from public.memberships m
    join public.role_permissions rp on rp.permission = perm
      and (rp.role = m.role or (m.is_clinician and m.role in ('owner','manager') and rp.role = 'doctor')
        or (m.in_pharmacy and rp.role = 'pharmacist'
            and exists (select 1 from public.establishments e where e.id = m.establishment_id and e.kind in ('clinic','dispensary','health_center')))
        or (m.role in ('owner','manager') and rp.role = 'lab_tech'
            and exists (select 1 from public.establishments e where e.id = m.establishment_id and e.kind = 'laboratory')))
    where m.establishment_id = p and m.user_id = (select auth.uid()) and m.is_active);
$$;

create or replace function public.set_pharmacy_member(p_establishment uuid, p_user uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_write(p_establishment, 'members.manage');
  perform private.require_care(p_establishment);
  update public.memberships set in_pharmacy = coalesce(p_on, false) where establishment_id = p_establishment and user_id = p_user and is_active;
  if not found then raise exception 'Anplwaye sa a pa nan ekip la' using errcode = 'P0002'; end if;
  perform private.audit(p_establishment, 'member.pharmacy', 'membership', p_user::text, jsonb_build_object('on', coalesce(p_on, false)));
end $$;
revoke all on function public.set_pharmacy_member(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_pharmacy_member(uuid, uuid, boolean) to authenticated;

-- Règ lekti yo (RLS) sèvi ak lis sa a: menm dwa anplis la.
create or replace function private.my_establishments(perm text default null) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select case when not private.session_ok() then '{}'::uuid[] else
    (select coalesce(array_agg(m.establishment_id), '{}') from public.memberships m
     where m.user_id = (select auth.uid()) and m.is_active
       and (perm is null or exists (select 1 from public.role_permissions rp where rp.permission = perm
            and (rp.role = m.role or (m.is_clinician and m.role in ('owner','manager') and rp.role = 'doctor')
              or (m.in_pharmacy and rp.role = 'pharmacist'
                and exists (select 1 from public.establishments e where e.id = m.establishment_id and e.kind in ('clinic','dispensary','health_center'))))))) end;
$$;

-- Lis ekip la montre ki moun ki gen famasi a.
drop function if exists public.list_team(uuid);
create function public.list_team(p_establishment uuid) returns table (user_id uuid, email text, role public.member_role, is_active boolean, is_clinician boolean, in_pharmacy boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.has_permission(p_establishment, 'members.manage') then raise exception 'Ou pa gen dwa wè ekip la' using errcode = '42501'; end if;
  return query select m.user_id, u.email::text, m.role, m.is_active, m.is_clinician, m.in_pharmacy from public.memberships m join auth.users u on u.id = m.user_id
    where m.establishment_id = p_establishment order by m.is_active desc, m.created_at;
end $$;
revoke all on function public.list_team(uuid) from public, anon;
grant execute on function public.list_team(uuid) to authenticated;
