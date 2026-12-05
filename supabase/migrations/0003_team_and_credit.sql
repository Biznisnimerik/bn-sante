-- 1) Anplwaye antre sèlman ak envitasyon pa imèl, epi yo dwe aksepte l.
-- 2) Lè yon famasi monte plan, valè tan ki rete a tounen tan anplis sou nouvo plan an.
-- ENPÒTAN: "Confirm email" DWE rete aktive nan Supabase Auth.

create table if not exists public.member_invitations (
  id uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  email text not null check (email = lower(btrim(email)) and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and length(email) <= 254),
  role public.member_role not null check (role <> 'owner'),
  invited_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  revoked_at timestamptz
);
create unique index if not exists one_open_invitation on public.member_invitations (establishment_id, email) where accepted_at is null and revoked_at is null;
create index if not exists invitations_email_idx on public.member_invitations (email) where accepted_at is null and revoked_at is null;
create index if not exists invitations_inviter_idx on public.member_invitations (invited_by);

create table if not exists public.subscription_credits (
  source_payment_id uuid primary key references public.subscription_payments(id),  -- yon peman konvèti yon sèl fwa
  applied_to_payment_id uuid not null references public.subscription_payments(id),
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  credit_minor bigint not null check (credit_minor >= 0),
  created_at timestamptz not null default now()
);
create index if not exists credits_applied_idx on public.subscription_credits (applied_to_payment_id);
create index if not exists credits_establishment_idx on public.subscription_credits (establishment_id);
create or replace trigger credits_append_only before update or delete on public.subscription_credits for each row execute function private.forbid_change();
create or replace trigger credits_no_truncate before truncate on public.subscription_credits for each statement execute function private.forbid_change();

revoke all on public.member_invitations, public.subscription_credits from public, anon, authenticated;
grant select on public.member_invitations, public.subscription_credits to authenticated;
alter table public.member_invitations enable row level security;
alter table public.subscription_credits enable row level security;
drop policy if exists invitations_read on public.member_invitations;
create policy invitations_read on public.member_invitations for select to authenticated
  using (establishment_id = any ((select private.my_establishments('members.manage'))::uuid[]));
drop policy if exists credits_read on public.subscription_credits;
create policy credits_read on public.subscription_credits for select to authenticated
  using (establishment_id = any ((select private.my_establishments('billing.view'))::uuid[]) or (select private.is_platform_admin()));

-- ---------- Dwa yo: peman ki deja konvèti yo pa konte ankò ----------
create or replace view private.live_payments as
  select sp.* from public.subscription_payments sp
  where not exists (select 1 from public.subscription_credits c where c.source_payment_id = sp.id);

create or replace function private.entitlement(p uuid, at_time timestamptz default now())
returns table (plan_code text, status text, valid_until timestamptz, max_members int, features jsonb)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare pay record; pl record; st text; until_at timestamptz; trial timestamptz;
begin
  select sp.plan_id, sp.period_end into pay from private.live_payments sp
   where sp.establishment_id = p and sp.period_start <= at_time and sp.period_end > at_time
   order by sp.period_start desc, sp.recorded_at desc limit 1;
  if found then st := 'active'; until_at := pay.period_end;
  else
    select sp.plan_id, sp.period_end into pay from private.live_payments sp
     where sp.establishment_id = p and sp.period_end <= at_time
     order by sp.period_end desc, sp.recorded_at desc limit 1;
    if found then
      until_at := pay.period_end + interval '7 days';
      st := case when at_time < until_at then 'grace' else 'read_only' end;
    end if;
  end if;
  if st is null then
    select ph.trial_ends_at into trial from public.establishments ph where ph.id = p;
    select * into pl from public.plans where code = 'free';
    return query select 'free'::text, case when at_time < trial then 'trial' else 'read_only' end, trial, pl.max_members, pl.features;
    return;
  end if;
  select * into pl from public.plans where id = pay.plan_id;
  if pl.code = 'custom' then
    return query select 'custom'::text, st, until_at, c.max_members, c.features from public.custom_contracts c where c.establishment_id = p;
  else
    return query select pl.code, st, until_at, pl.max_members, pl.features;
  end if;
end $$;

create or replace function public.admin_record_payment(p_establishment uuid, p_plan_code text, p_cycle text, p_amount_minor bigint,
  p_method text, p_reference text, p_custom_end timestamptz default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pl record; pay uuid := gen_random_uuid(); starts timestamptz; ends timestamptz; covered timestamptz;
  cur record; cur_price bigint; new_price bigint; upgrade boolean := false; total_credit numeric := 0;
  src uuid[] := '{}'; vals bigint[] := '{}'; r record;
begin
  if not private.is_platform_admin() then raise exception 'Sèlman admin BN' using errcode = '42501'; end if;
  perform 1 from public.establishments where id = p_establishment for no key update;
  if not found then raise exception 'Famasi a pa egziste' using errcode = 'P0002'; end if;
  select * into pl from public.plans where code = p_plan_code and is_active;
  if not found or pl.code = 'free' then raise exception 'Plan an pa valid' using errcode = '22023'; end if;
  if pl.code = 'custom' then
    if p_cycle <> 'custom' or p_custom_end is null
       or not exists (select 1 from public.custom_contracts where establishment_id = p_establishment) then
      raise exception 'Plan custom bezwen yon kontra ak yon dat fen' using errcode = '22023';
    end if;
  elsif p_cycle not in ('month','year') or p_custom_end is not null
        or p_amount_minor is distinct from (pl.prices -> 'HTG' ->> p_cycle)::bigint then
    raise exception 'Montan oswa dire a pa matche pri plan an' using errcode = '22023';
  end if;

  select max(period_end) into covered from private.live_payments where establishment_id = p_establishment and period_end > now();
  select e.plan_code, e.status into cur from private.entitlement(p_establishment) e;
  starts := now();
  if covered is not null and cur.status = 'active' then
    select (prices -> 'HTG' ->> 'month')::bigint into cur_price from public.plans where code = cur.plan_code;
    new_price := (pl.prices -> 'HTG' ->> 'month')::bigint;
    if cur.plan_code = pl.code or (cur_price is not null and new_price < cur_price) then
      starts := covered;                       -- menm plan oswa desann: apre sa ki deja peye
    elsif cur_price is not null and new_price > cur_price then
      upgrade := true;                          -- monte: touswit, ak kredi
    end if;
  end if;
  ends := coalesce(p_custom_end, starts + case p_cycle when 'year' then interval '12 months' else interval '1 month' end);

  if upgrade then
    -- Valè yon peman = sa ki te peye + kredi li te resevwa; nou pran pòsyon ki poko sèvi a.
    for r in
      select sp.id, (sp.amount_minor + coalesce((select sum(c.credit_minor) from public.subscription_credits c where c.applied_to_payment_id = sp.id), 0))
               * extract(epoch from (sp.period_end - greatest(now(), sp.period_start)))
               / extract(epoch from (sp.period_end - sp.period_start)) as value
      from private.live_payments sp join public.plans old on old.id = sp.plan_id
      where sp.establishment_id = p_establishment and sp.period_end > now()
        and (old.prices -> 'HTG' ->> 'month')::bigint < new_price
    loop
      src := src || r.id; vals := vals || floor(r.value)::bigint; total_credit := total_credit + floor(r.value);
    end loop;
    ends := ends + make_interval(secs => floor(extract(epoch from (ends - starts)) * total_credit / p_amount_minor)::double precision);
  end if;

  insert into public.subscription_payments (id, establishment_id, plan_id, amount_minor, currency, method, reference, period_start, period_end, recorded_by, cycle)
  values (pay, p_establishment, pl.id, p_amount_minor, 'HTG', p_method, upper(btrim(p_reference)), starts, ends, auth.uid(), p_cycle);
  insert into public.subscription_credits (source_payment_id, applied_to_payment_id, establishment_id, credit_minor)
  select s, pay, p_establishment, v from unnest(src, vals) u(s, v);
  perform private.audit(p_establishment, 'subscription.payment', 'payment', pay::text,
    jsonb_build_object('plan', pl.code, 'cycle', p_cycle, 'credit_minor', total_credit));
  return pay;
end $$;

-- ---------- Ekip ----------
-- set_member chanje sèlman moun ki DEJA aksepte antre nan ekip la.
create or replace function private.memberships_need_consent() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- pwopriyetè k ap kreye pwòp famasi li pa bezwen envitasyon
  if new.user_id <> auth.uid() then
    if coalesce(current_setting('bn.accepting', true), '') <> 'on'
       and not exists (select 1 from public.memberships where establishment_id = new.establishment_id and user_id = new.user_id) then
      raise exception 'Anplwaye a dwe aksepte yon envitasyon anvan' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create or replace trigger memberships_consent before insert on public.memberships for each row execute function private.memberships_need_consent();

create or replace function private.my_confirmed_email() returns text language sql stable security definer set search_path = '' as $$
  select lower(email) from auth.users where id = (select auth.uid()) and email_confirmed_at is not null;
$$;

create or replace function public.invite_member(p_establishment uuid, p_email text, p_role public.member_role) returns uuid
language plpgsql security definer set search_path = '' as $$
declare mail text := lower(btrim(p_email)); max_n int; waiting int; iid uuid;
begin
  perform private.require_user();
  perform 1 from public.establishments where id = p_establishment for no key update;
  if not private.has_permission(p_establishment, 'members.manage') then raise exception 'Ou pa gen dwa jere ekip la' using errcode = '42501'; end if;
  if not private.can_write(p_establishment) then raise exception 'Kont lan an lekti sèlman' using errcode = 'P0001'; end if;
  if p_role = 'owner' then raise exception 'Ou pa ka envite yon pwopriyetè' using errcode = '22023'; end if;
  if exists (select 1 from public.memberships m join auth.users u on u.id = m.user_id
             where m.establishment_id = p_establishment and m.is_active and lower(u.email) = mail) then
    raise exception 'Moun sa a deja nan ekip la' using errcode = 'P0001';
  end if;
  update public.member_invitations set revoked_at = now()
   where establishment_id = p_establishment and email = mail and accepted_at is null and revoked_at is null;
  -- envitasyon k ap tann yo rezève yon plas
  select count(*) into waiting from public.member_invitations
   where establishment_id = p_establishment and accepted_at is null and revoked_at is null and expires_at > now();
  select e.max_members into max_n from private.entitlement(p_establishment) e;
  if private.active_members(p_establishment) + waiting >= max_n then raise exception 'Limit itilizatè plan an rive' using errcode = 'P0001'; end if;
  insert into public.member_invitations (establishment_id, email, role, invited_by) values (p_establishment, mail, p_role, auth.uid()) returning id into iid;
  perform private.audit(p_establishment, 'member.invited', 'invitation', iid::text, jsonb_build_object('role', p_role));
  return iid;
end $$;

create or replace function public.revoke_invitation(p_invitation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  perform private.require_user();
  select establishment_id into pid from public.member_invitations where id = p_invitation;
  if pid is null or not private.has_permission(pid, 'members.manage') then raise exception 'Ou pa gen dwa' using errcode = '42501'; end if;
  update public.member_invitations set revoked_at = now() where id = p_invitation and accepted_at is null and revoked_at is null;
  if found then perform private.audit(pid, 'member.invitation_revoked', 'invitation', p_invitation::text); end if;
end $$;

create or replace function public.my_invitations() returns table (id uuid, establishment_name text, role public.member_role, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, p.name, i.role, i.expires_at from public.member_invitations i join public.establishments p on p.id = i.establishment_id
  where i.email = private.my_confirmed_email() and i.accepted_at is null and i.revoked_at is null and i.expires_at > now();
$$;

create or replace function public.accept_invitation(p_invitation uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare inv record; pid uuid; max_n int;
begin
  perform private.require_user();
  select establishment_id into pid from public.member_invitations where id = p_invitation and email = private.my_confirmed_email();
  if pid is null then raise exception 'Envitasyon sa a pa pou ou' using errcode = '42501'; end if;
  perform 1 from public.establishments where id = pid for no key update;
  select * into inv from public.member_invitations where id = p_invitation and accepted_at is null and revoked_at is null and expires_at > now();
  if not found then raise exception 'Envitasyon an pa valab ankò' using errcode = 'P0001'; end if;
  if exists (select 1 from public.memberships where establishment_id = pid and user_id = auth.uid() and is_active) then
    raise exception 'Ou deja nan ekip la' using errcode = 'P0001';
  end if;
  select e.max_members into max_n from private.entitlement(pid) e;
  if not private.can_write(pid) or private.active_members(pid) >= max_n then
    raise exception 'Plan famasi a pa kite yon nouvo itilizatè antre' using errcode = 'P0001';
  end if;
  perform set_config('bn.accepting', 'on', true);
  insert into public.memberships (establishment_id, user_id, role) values (pid, auth.uid(), inv.role)
  on conflict (establishment_id, user_id) do update set role = excluded.role, is_active = true;
  perform set_config('bn.accepting', 'off', true);
  update public.member_invitations set accepted_at = now() where id = p_invitation;
  perform private.audit(pid, 'member.joined', 'membership', auth.uid()::text, jsonb_build_object('role', inv.role));
  return pid;
end $$;

drop function if exists public.list_team(uuid);   -- 0015 ajoute kolòn "is_clinician"
create or replace function public.list_team(p_establishment uuid) returns table (user_id uuid, email text, role public.member_role, is_active boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.has_permission(p_establishment, 'members.manage') then raise exception 'Ou pa gen dwa wè ekip la' using errcode = '42501'; end if;
  return query select m.user_id, u.email::text, m.role, m.is_active from public.memberships m join auth.users u on u.id = m.user_id
    where m.establishment_id = p_establishment order by m.is_active desc, m.created_at;
end $$;

revoke all on private.live_payments from public, anon, authenticated;
revoke all on function private.my_confirmed_email(), private.memberships_need_consent() from public;
revoke all on function public.invite_member(uuid,text,public.member_role), public.revoke_invitation(uuid),
  public.my_invitations(), public.accept_invitation(uuid), public.list_team(uuid) from public, anon;
grant execute on function public.invite_member(uuid,text,public.member_role), public.revoke_invitation(uuid),
  public.my_invitations(), public.accept_invitation(uuid), public.list_team(uuid) to authenticated;
