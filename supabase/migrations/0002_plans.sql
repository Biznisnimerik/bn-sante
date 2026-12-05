-- Plan abònman BN Santé. Tout limit yo verifye sou sèvè a.
-- Dwa yon famasi kalkile apati peman yo (pa gen yon "estati" ki ka vin pa ajou).

drop function if exists public.admin_record_payment(uuid,uuid,bigint,public.currency_code,text,text,timestamptz,timestamptz);

alter table public.establishments add column if not exists trial_ends_at timestamptz not null default now();
alter table public.subscription_payments add column if not exists cycle text not null check (cycle in ('month','year','custom'));

-- Pri an santim HTG. "year" = peye 10 mwa, jwenn 12.
-- scan: kantite eskanè pa mwa poko fikse (depann de pri sèvis la, Faz 7).
insert into public.plans (code, name, prices, max_members, features, is_active) values
 ('free','Free','{}',2,
  '{"offline":false,"network":false,"patients":"none","forecast":false,"scan":"none","multi_branch":false}',true),
 ('basic','Basic','{"HTG":{"month":50000,"year":500000}}',5,
  '{"offline":true,"network":true,"patients":"basic","forecast":false,"scan":"limited","multi_branch":false}',true),
 ('plus','Plus','{"HTG":{"month":100000,"year":1000000}}',20,
  '{"offline":true,"network":true,"patients":"advanced","forecast":true,"scan":"extended","multi_branch":true}',true),
 ('custom','Custom','{}',null,'{}',true)
on conflict (code) do nothing;

-- Plan custom: limit yo defini pou chak kontra.
create table if not exists public.custom_contracts (
  establishment_id uuid primary key references public.establishments(id) on delete restrict,
  max_members int not null check (max_members > 0),
  features jsonb not null check (jsonb_typeof(features) = 'object'),
  updated_at timestamptz not null default now()
);
revoke all on public.custom_contracts from public, anon, authenticated;
grant select on public.custom_contracts to authenticated;
alter table public.custom_contracts enable row level security;
drop policy if exists contracts_read on public.custom_contracts;
create policy contracts_read on public.custom_contracts for select to authenticated
  using (establishment_id = any ((select private.my_establishments('billing.view'))::uuid[]) or (select private.is_platform_admin()));

-- status: trial | active | grace (7 jou) | read_only
create or replace function private.entitlement(p uuid, at_time timestamptz default now())
returns table (plan_code text, status text, valid_until timestamptz, max_members int, features jsonb)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare pay record; pl record; st text; until_at timestamptz; trial timestamptz;
begin
  select sp.plan_id, sp.period_end into pay from public.subscription_payments sp
   where sp.establishment_id = p and sp.period_start <= at_time and sp.period_end > at_time
   order by sp.period_start desc, sp.recorded_at desc limit 1;
  if found then st := 'active'; until_at := pay.period_end;
  else
    select sp.plan_id, sp.period_end into pay from public.subscription_payments sp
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

create or replace function private.active_members(p uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.memberships where establishment_id = p and is_active;
$$;
-- Lekti toujou pèmèt. Ekriti bloke si plan an fini, oswa si gen twòp kont aktif.
create or replace function private.can_write(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select e.status <> 'read_only' and private.active_members(p) <= e.max_members
                   from private.entitlement(p) e), false);
$$;
create or replace function private.has_feature(p uuid, f text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_write(p) and coalesce((select (e.features ->> f) = 'true' from private.entitlement(p) e), false);
$$;

-- Sa app la mande pou l konnen dwa li (ak pou prepare mòd san entènèt la).
create or replace function public.my_entitlement(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_member(p_establishment) then raise exception 'Pa gen aksè' using errcode = '42501'; end if;
  return (select to_jsonb(e) || jsonb_build_object('active_members', private.active_members(p_establishment),
            'can_write', private.can_write(p_establishment), 'server_time', now(), 'offline_max_days', 7)
          from private.entitlement(p_establishment) e);
end $$;

create or replace function public.create_establishment(p_name text, p_city_id bigint) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_user(); pid uuid; n int;
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  select count(*) into n from public.establishments where created_by = u;
  if n >= 5 then raise exception 'Limit kantite famasi rive' using errcode = 'P0001'; end if;
  -- esè gratis la bay sèlman pou premye famasi yon kont kreye
  insert into public.establishments (name, city_id, created_by, trial_ends_at)
  values (btrim(p_name), p_city_id, u, case when n = 0 then now() + interval '30 days' else now() end) returning id into pid;
  insert into public.memberships (establishment_id, user_id, role) values (pid, u, 'owner');
  insert into public.branches (establishment_id, name) values (pid, 'Prensipal');
  perform private.audit(pid, 'establishment.created', 'establishment', pid::text);
  return pid;
end $$;

create or replace function public.set_member(p_establishment uuid, p_user uuid, p_role public.member_role, p_active boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare cur record; max_n int;
begin
  perform private.require_user();
  perform 1 from public.establishments where id = p_establishment for no key update;
  if not private.has_permission(p_establishment, 'members.manage') then
    raise exception 'Ou pa gen dwa jere ekip la' using errcode = '42501';
  end if;
  select role, is_active into cur from public.memberships where establishment_id = p_establishment and user_id = p_user;
  -- Dezaktive yon kont toujou posib (sekirite, epi pou desann plan), san chanje wòl li.
  if not p_active then
    if cur is null then raise exception 'Anplwaye sa a pa nan ekip la' using errcode = 'P0002'; end if;
    p_role := cur.role;
  else
    select e.max_members into max_n from private.entitlement(p_establishment) e;
    if cur is null or not cur.is_active then
      if private.active_members(p_establishment) >= max_n then
        raise exception 'Limit itilizatè plan an rive' using errcode = 'P0001';
      end if;
    end if;
    if not private.can_write(p_establishment) then
      raise exception 'Kont lan an lekti sèlman' using errcode = 'P0001';
    end if;
  end if;
  if (p_role <> 'owner' or not p_active) and cur.role = 'owner' and cur.is_active
     and (select count(*) from public.memberships where establishment_id = p_establishment and role = 'owner' and is_active) = 1 then
    raise exception 'Famasi a dwe toujou gen yon pwopriyetè' using errcode = 'P0001';
  end if;
  insert into public.memberships (establishment_id, user_id, role, is_active) values (p_establishment, p_user, p_role, p_active)
  on conflict (establishment_id, user_id) do update set role = excluded.role, is_active = excluded.is_active;
  perform private.audit(p_establishment, 'member.set', 'membership', p_user::text, jsonb_build_object('role', p_role, 'active', p_active));
end $$;

create or replace function public.set_offline_register(p_establishment uuid, p_label text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare did uuid;
begin
  perform private.require_user();
  perform 1 from public.establishments where id = p_establishment for no key update;
  if not private.has_permission(p_establishment, 'establishment.manage') then
    raise exception 'Ou pa gen dwa chanje kès la' using errcode = '42501';
  end if;
  if not private.has_feature(p_establishment, 'offline') then
    raise exception 'Plan sa a pa gen mòd san entènèt' using errcode = 'P0001';
  end if;
  update public.devices set is_offline_register = false where establishment_id = p_establishment and is_offline_register;
  insert into public.devices (establishment_id, label, is_offline_register) values (p_establishment, btrim(p_label), true) returning id into did;
  perform private.audit(p_establishment, 'device.offline_register', 'device', did::text);
  return did;
end $$;

-- Basic / Plus: montan an ak dire a dwe matche pri ofisyèl la; dat yo kalkile sou sèvè a.
create or replace function public.admin_record_payment(p_establishment uuid, p_plan_code text, p_cycle text, p_amount_minor bigint,
  p_method text, p_reference text, p_custom_end timestamptz default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pl record; pay uuid; starts timestamptz; ends timestamptz; covered timestamptz; cur record; cur_price bigint;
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

  select max(period_end) into covered from public.subscription_payments where establishment_id = p_establishment and period_end > now();
  select e.plan_code, e.status into cur from private.entitlement(p_establishment) e;
  starts := now();
  if covered is not null and cur.status = 'active' then
    select (prices -> 'HTG' ->> 'month')::bigint into cur_price from public.plans where code = cur.plan_code;
    -- Menm plan oswa desann: li kòmanse apre sa ki deja peye. Monte: li kòmanse touswit.
    if cur.plan_code = pl.code
       or (cur_price is not null and pl.code <> 'custom' and (pl.prices -> 'HTG' ->> 'month')::bigint < cur_price) then
      starts := covered;
    end if;
  end if;
  ends := coalesce(p_custom_end, starts + case p_cycle when 'year' then interval '12 months' else interval '1 month' end);

  insert into public.subscription_payments (establishment_id, plan_id, amount_minor, currency, method, reference, period_start, period_end, recorded_by, cycle)
  values (p_establishment, pl.id, p_amount_minor, 'HTG', p_method, upper(btrim(p_reference)), starts, ends, auth.uid(), p_cycle)
  returning id into pay;
  perform private.audit(p_establishment, 'subscription.payment', 'payment', pay::text, jsonb_build_object('plan', pl.code, 'cycle', p_cycle));
  return pay;
end $$;

create or replace function public.admin_set_custom_contract(p_establishment uuid, p_max_members int, p_features jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Sèlman admin BN' using errcode = '42501'; end if;
  insert into public.custom_contracts (establishment_id, max_members, features) values (p_establishment, p_max_members, p_features)
  on conflict (establishment_id) do update set max_members = excluded.max_members, features = excluded.features, updated_at = now();
  perform private.audit(p_establishment, 'subscription.contract', 'contract', p_establishment::text,
    jsonb_build_object('max_members', p_max_members, 'features', p_features));
end $$;

revoke all on function private.entitlement(uuid,timestamptz), private.active_members(uuid), private.can_write(uuid),
  private.has_feature(uuid,text) from public;
grant execute on function private.can_write(uuid), private.has_feature(uuid,text) to authenticated;
revoke all on function public.my_entitlement(uuid), public.admin_set_custom_contract(uuid,int,jsonb),
  public.admin_record_payment(uuid,text,text,bigint,text,text,timestamptz) from public, anon;
grant execute on function public.my_entitlement(uuid), public.admin_set_custom_contract(uuid,int,jsonb),
  public.admin_record_payment(uuid,text,text,bigint,text,text,timestamptz) to authenticated;

-- Règ ekriti yo, ak limit plan yo
drop policy if exists establishments_update on public.establishments;
create policy establishments_update on public.establishments for update to authenticated
  using (id = any ((select private.my_establishments('establishment.manage'))::uuid[]) and private.can_write(id))
  with check (id = any ((select private.my_establishments('establishment.manage'))::uuid[]) and private.can_write(id)
    and (not network_opt_in or (verification = 'verified' and private.has_feature(id, 'network'))));
drop policy if exists branches_insert on public.branches;
create policy branches_insert on public.branches for insert to authenticated
  with check (establishment_id = any ((select private.my_establishments('establishment.manage'))::uuid[])
    and private.has_feature(establishment_id, 'multi_branch'));
drop policy if exists branches_update on public.branches;
create policy branches_update on public.branches for update to authenticated
  using (establishment_id = any ((select private.my_establishments('establishment.manage'))::uuid[]) and private.can_write(establishment_id))
  with check (establishment_id = any ((select private.my_establishments('establishment.manage'))::uuid[]) and private.can_write(establishment_id));
