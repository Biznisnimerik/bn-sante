-- BN Pharma: enstalasyon konplè pou yon pwojè Supabase NÈF (kole l nan SQL Editor, Run yon sèl fwa).
-- Si gen yon erè, anyen pa anrejistre.
begin;

-- ===== migrations/0001_foundation.sql =====
-- BN Pharma: fondasyon plizyè famasi (multi-tenant).
-- Prensip:
--  * Tout aksè fèmen pa defo; nou louvri sèlman sa ki nesesè.
--  * Chak done prive gen pharmacy_id. RLS verifye l sou sèvè a.
--  * Aksyon sansib yo pase sèlman nan fonksyon (RPC) ki kontwole yo epi ki ekri nan odit.
--  * Lajan: bigint an santim. Lè: timestamptz.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;
alter default privileges in schema private revoke execute on functions from public;

create type public.member_role as enum ('owner','manager','pharmacist','cashier','stock','purchaser');
create type public.currency_code as enum ('HTG','USD','DOP');
create type public.verification_state as enum ('pending','verified','rejected','suspended');

create table public.cities (
  id bigint generated always as identity primary key,
  department text not null check (length(btrim(department)) between 2 and 60),
  name text not null check (length(btrim(name)) between 2 and 80),
  unique (department, name)
);

create table public.pharmacies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 120),
  city_id bigint not null references public.cities(id),
  address text check (length(address) <= 240),
  phone text check (length(phone) <= 40),
  base_currency public.currency_code not null default 'HTG',
  verification public.verification_state not null default 'pending',
  network_opt_in boolean not null default false,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pharmacies_city_idx on public.pharmacies (city_id) where verification = 'verified' and network_opt_in;
create index pharmacies_creator_idx on public.pharmacies (created_by);

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete restrict,
  name text not null check (length(btrim(name)) between 2 and 120),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (pharmacy_id, id),          -- pèmèt kle etranje ki pa ka travèse famasi
  unique (pharmacy_id, name)
);

create table public.memberships (
  pharmacy_id uuid not null references public.pharmacies(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (pharmacy_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id) where is_active;

create table public.role_permissions (
  role public.member_role not null,
  permission text not null,
  primary key (role, permission)
);
insert into public.role_permissions (role, permission)
select r.role::public.member_role, p from (values
 ('owner','pharmacy.manage,members.manage,billing.view,audit.view,catalog.view,catalog.edit,stock.view,stock.move,stock.adjust.approve,sales.create,sales.approve,cash.own,reports.finance,purchasing.manage,network.request,network.manage,scan.draft'),
 ('manager','audit.view,catalog.view,catalog.edit,stock.view,stock.move,stock.adjust.approve,sales.create,sales.approve,cash.own,reports.finance,purchasing.manage,network.request,network.manage,scan.draft'),
 ('pharmacist','catalog.view,catalog.edit,stock.view,stock.move,sales.create,network.request,scan.draft'),
 ('cashier','catalog.view,stock.view,sales.create,cash.own'),
 ('stock','catalog.view,stock.view,stock.move,scan.draft'),
 ('purchaser','catalog.view,stock.view,purchasing.manage,scan.draft')
) r(role, list), unnest(string_to_array(r.list, ',')) p;

-- Se sèlman yon aparèy aktif pa famasi ki ka vann san entènèt ("yon sèl kès").
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete restrict,
  branch_id uuid,
  label text not null check (length(btrim(label)) between 1 and 80),
  is_offline_register boolean not null default false,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (pharmacy_id, id),
  foreign key (pharmacy_id, branch_id) references public.branches (pharmacy_id, id)
);
create unique index one_offline_register_per_pharmacy on public.devices (pharmacy_id) where is_offline_register and revoked_at is null;
create index devices_branch_idx on public.devices (pharmacy_id, branch_id);

-- Nivo abònman yo. Pa gen okenn pri la a: pwopriyetè BN ap bay yo.
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_-]{2,32}$'),
  name text not null,
  prices jsonb not null default '{}'::jsonb check (jsonb_typeof(prices) = 'object'),
  max_members int check (max_members > 0),
  features jsonb not null default '{}'::jsonb check (jsonb_typeof(features) = 'object'),
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.subscriptions (
  pharmacy_id uuid primary key references public.pharmacies(id) on delete restrict,
  plan_id uuid not null references public.plans(id),
  period_start timestamptz not null,
  period_end timestamptz not null,
  updated_at timestamptz not null default now(),
  check (period_end > period_start)
);
create index subscriptions_plan_idx on public.subscriptions (plan_id);
create index subscriptions_end_idx on public.subscriptions (period_end);

create table public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete restrict,
  plan_id uuid not null references public.plans(id),
  amount_minor bigint not null check (amount_minor > 0),
  currency public.currency_code not null,
  method text not null check (method in ('moncash','natcash','cash','bank')),
  reference text not null check (length(btrim(reference)) between 3 and 100),
  period_start timestamptz not null,
  period_end timestamptz not null,
  recorded_by uuid not null references auth.users(id),
  recorded_at timestamptz not null default now(),
  unique (method, reference),        -- menm resi a pa ka sèvi de fwa
  check (period_end > period_start)
);
create index payments_pharmacy_idx on public.subscription_payments (pharmacy_id, recorded_at desc);
create index payments_plan_idx on public.subscription_payments (plan_id);

create table public.audit_log (
  id bigint generated always as identity primary key,
  pharmacy_id uuid not null references public.pharmacies(id) on delete restrict,
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_pharmacy_time_idx on public.audit_log (pharmacy_id, created_at desc, id desc);

create table private.platform_admins (user_id uuid primary key references auth.users(id) on delete cascade);

-- ---------- Fonksyon kontwòl aksè ----------
create function private.is_member(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
    where m.pharmacy_id = p and m.user_id = (select auth.uid()) and m.is_active);
$$;
create function private.has_permission(p uuid, perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
    join public.role_permissions rp on rp.role = m.role and rp.permission = perm
    where m.pharmacy_id = p and m.user_id = (select auth.uid()) and m.is_active);
$$;
-- Lis famasi itilizatè a: RLS evalye l yon sèl fwa pa rekèt (pa yon fwa pa liy).
create function private.my_pharmacies(perm text default null) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.pharmacy_id), '{}') from public.memberships m
  where m.user_id = (select auth.uid()) and m.is_active
    and (perm is null or exists (select 1 from public.role_permissions rp where rp.role = m.role and rp.permission = perm));
$$;
create function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.platform_admins a where a.user_id = (select auth.uid()));
$$;
create function private.audit(p uuid, act text, ent text, ent_id text, info jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_log (pharmacy_id, actor_id, action, entity, entity_id, details)
  values (p, (select auth.uid()), act, ent, ent_id, info);
$$;

-- Jounal ak peman yo: yo ka ajoute sèlman, menm pa fonksyon sèvè yo.
create function private.forbid_change() returns trigger language plpgsql set search_path = '' as $$
begin raise exception '% se yon tablo ajoute sèlman', tg_table_name using errcode = '42501'; end $$;
create trigger audit_append_only before update or delete on public.audit_log for each row execute function private.forbid_change();
create trigger audit_no_truncate before truncate on public.audit_log for each statement execute function private.forbid_change();
create trigger payments_append_only before update or delete on public.subscription_payments for each row execute function private.forbid_change();
create trigger payments_no_truncate before truncate on public.subscription_payments for each statement execute function private.forbid_change();

create function private.touch_and_audit_pharmacy() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  perform private.audit(new.id, 'pharmacy.updated', 'pharmacy', new.id::text,
    jsonb_build_object('before', to_jsonb(old) - 'updated_at', 'after', to_jsonb(new) - 'updated_at'));
  return new;
end $$;
create trigger pharmacies_audit before update on public.pharmacies for each row execute function private.touch_and_audit_pharmacy();

-- Chanje vil retire verifikasyon an: sa pwoteje règ "menm vil" Rézo a.
create function private.reverify_on_city_change() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.city_id is distinct from old.city_id then
    new.verification := 'pending'; new.network_opt_in := false;
  end if;
  return new;
end $$;
create trigger pharmacies_a_reverify before update on public.pharmacies for each row execute function private.reverify_on_city_change();

-- ---------- Aksyon (RPC) ----------
create function private.require_user() returns uuid language plpgsql stable set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'Ou dwe konekte' using errcode = '42501'; end if;
  return u;
end $$;

create function public.create_pharmacy(p_name text, p_city_id bigint) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_user(); pid uuid;
begin
  -- limit kont abi: seri apèl yo pou menm itilizatè a
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  if (select count(*) from public.pharmacies where created_by = u) >= 5 then
    raise exception 'Limit kantite famasi rive' using errcode = 'P0001';
  end if;
  insert into public.pharmacies (name, city_id, created_by) values (btrim(p_name), p_city_id, u) returning id into pid;
  insert into public.memberships (pharmacy_id, user_id, role) values (pid, u, 'owner');
  insert into public.branches (pharmacy_id, name) values (pid, 'Prensipal');
  perform private.audit(pid, 'pharmacy.created', 'pharmacy', pid::text);
  return pid;
end $$;

create function public.set_member(p_pharmacy uuid, p_user uuid, p_role public.member_role, p_active boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_user();
  -- bloke famasi a: de pwopriyetè pa ka retire youn lòt an menm tan
  perform 1 from public.pharmacies where id = p_pharmacy for no key update;
  if not private.has_permission(p_pharmacy, 'members.manage') then
    raise exception 'Ou pa gen dwa jere ekip la' using errcode = '42501';
  end if;
  if (p_role <> 'owner' or not p_active)
     and exists (select 1 from public.memberships where pharmacy_id = p_pharmacy and user_id = p_user and role = 'owner' and is_active)
     and (select count(*) from public.memberships where pharmacy_id = p_pharmacy and role = 'owner' and is_active) = 1 then
    raise exception 'Famasi a dwe toujou gen yon pwopriyetè' using errcode = 'P0001';
  end if;
  insert into public.memberships (pharmacy_id, user_id, role, is_active) values (p_pharmacy, p_user, p_role, p_active)
  on conflict (pharmacy_id, user_id) do update set role = excluded.role, is_active = excluded.is_active;
  perform private.audit(p_pharmacy, 'member.set', 'membership', p_user::text, jsonb_build_object('role', p_role, 'active', p_active));
end $$;

create function public.set_offline_register(p_pharmacy uuid, p_label text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare did uuid;
begin
  perform private.require_user();
  perform 1 from public.pharmacies where id = p_pharmacy for no key update;
  if not private.has_permission(p_pharmacy, 'pharmacy.manage') then
    raise exception 'Ou pa gen dwa chanje kès la' using errcode = '42501';
  end if;
  -- Ansyen kès la pèdi dwa a. Faz 8 dwe trete vant li ki poko senkronize.
  update public.devices set is_offline_register = false where pharmacy_id = p_pharmacy and is_offline_register;
  insert into public.devices (pharmacy_id, label, is_offline_register) values (p_pharmacy, btrim(p_label), true) returning id into did;
  perform private.audit(p_pharmacy, 'device.offline_register', 'device', did::text);
  return did;
end $$;

create function public.admin_set_verification(p_pharmacy uuid, p_state public.verification_state) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Sèlman admin BN' using errcode = '42501'; end if;
  update public.pharmacies set verification = p_state,
    network_opt_in = case when p_state = 'verified' then network_opt_in else false end where id = p_pharmacy;
  if not found then raise exception 'Famasi a pa egziste' using errcode = 'P0002'; end if;
end $$;

create function public.admin_record_payment(p_pharmacy uuid, p_plan uuid, p_amount_minor bigint,
  p_currency public.currency_code, p_method text, p_reference text, p_start timestamptz, p_end timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pay uuid;
begin
  if not private.is_platform_admin() then raise exception 'Sèlman admin BN' using errcode = '42501'; end if;
  perform 1 from public.pharmacies where id = p_pharmacy for no key update;
  insert into public.subscription_payments (pharmacy_id, plan_id, amount_minor, currency, method, reference, period_start, period_end, recorded_by)
  values (p_pharmacy, p_plan, p_amount_minor, p_currency, p_method, upper(btrim(p_reference)), p_start, p_end, auth.uid())
  returning id into pay;
  -- yon ansyen peyiman antre an reta pa ka rakousi abònman an
  insert into public.subscriptions (pharmacy_id, plan_id, period_start, period_end) values (p_pharmacy, p_plan, p_start, p_end)
  on conflict (pharmacy_id) do update set plan_id = excluded.plan_id, period_start = excluded.period_start,
    period_end = excluded.period_end, updated_at = now() where excluded.period_end > public.subscriptions.period_end;
  perform private.audit(p_pharmacy, 'subscription.payment', 'payment', pay::text);
  return pay;
end $$;

-- ---------- Privilèj ----------
-- Supabase bay anon/authenticated anpil dwa pa defo: nou retire yo tout anvan.
revoke all on public.cities, public.pharmacies, public.branches, public.memberships, public.role_permissions,
  public.devices, public.plans, public.subscriptions, public.subscription_payments, public.audit_log
  from public, anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema private from public;
grant execute on function private.is_member(uuid), private.has_permission(uuid,text), private.my_pharmacies(text),
  private.is_platform_admin() to authenticated;

revoke all on function public.create_pharmacy(text,bigint), public.set_member(uuid,uuid,public.member_role,boolean),
  public.set_offline_register(uuid,text), public.admin_set_verification(uuid,public.verification_state),
  public.admin_record_payment(uuid,uuid,bigint,public.currency_code,text,text,timestamptz,timestamptz)
  from public, anon;
grant execute on function public.create_pharmacy(text,bigint), public.set_member(uuid,uuid,public.member_role,boolean),
  public.set_offline_register(uuid,text), public.admin_set_verification(uuid,public.verification_state),
  public.admin_record_payment(uuid,uuid,bigint,public.currency_code,text,text,timestamptz,timestamptz)
  to authenticated;

grant select on public.cities, public.pharmacies, public.branches, public.memberships, public.role_permissions,
  public.devices, public.plans, public.subscriptions, public.subscription_payments, public.audit_log to authenticated;
-- Pwopriyetè a ka chanje sèlman kolòn sa yo; "verification" pa ladan.
grant update (name, city_id, address, phone, network_opt_in) on public.pharmacies to authenticated;
grant insert (pharmacy_id, name) on public.branches to authenticated;
grant update (name, is_active) on public.branches to authenticated;

alter table public.cities enable row level security;
alter table public.pharmacies enable row level security;
alter table public.branches enable row level security;
alter table public.memberships enable row level security;
alter table public.role_permissions enable row level security;
alter table public.devices enable row level security;
alter table public.plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.subscription_payments enable row level security;
alter table public.audit_log enable row level security;
alter table private.platform_admins enable row level security;

create policy cities_read on public.cities for select to authenticated using (true);
create policy roles_read on public.role_permissions for select to authenticated using (true);
create policy plans_read on public.plans for select to authenticated using (is_active or (select private.is_platform_admin()));

create policy pharmacies_read on public.pharmacies for select to authenticated
  using (id = any ((select private.my_pharmacies())::uuid[]) or (select private.is_platform_admin()));
create policy pharmacies_update on public.pharmacies for update to authenticated
  using (id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[]))
  with check (id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[])
    and (not network_opt_in or verification = 'verified'));

create policy branches_read on public.branches for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies())::uuid[]));
create policy branches_insert on public.branches for insert to authenticated
  with check (pharmacy_id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[]));
create policy branches_update on public.branches for update to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[]))
  with check (pharmacy_id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[]));

create policy memberships_read on public.memberships for select to authenticated
  using ((user_id = (select auth.uid()) and is_active)
    or pharmacy_id = any ((select private.my_pharmacies('members.manage'))::uuid[]));
create policy devices_read on public.devices for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies())::uuid[]));
create policy subscriptions_read on public.subscriptions for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies())::uuid[]) or (select private.is_platform_admin()));
create policy payments_read on public.subscription_payments for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('billing.view'))::uuid[]) or (select private.is_platform_admin()));
create policy audit_read on public.audit_log for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('audit.view'))::uuid[]));

-- ===== migrations/0002_plans.sql =====
-- Plan abònman BN Pharma. Tout limit yo verifye sou sèvè a.
-- Dwa yon famasi kalkile apati peman yo (pa gen yon "estati" ki ka vin pa ajou).

drop function public.admin_record_payment(uuid,uuid,bigint,public.currency_code,text,text,timestamptz,timestamptz);
drop table public.subscriptions;

alter table public.pharmacies add column trial_ends_at timestamptz not null default now();
alter table public.subscription_payments add column cycle text not null check (cycle in ('month','year','custom'));

-- Pri an santim HTG. "year" = peye 10 mwa, jwenn 12.
-- scan: kantite eskanè pa mwa poko fikse (depann de pri sèvis la, Faz 7).
insert into public.plans (code, name, prices, max_members, features, is_active) values
 ('free','Free','{}',2,
  '{"offline":false,"network":false,"patients":"none","forecast":false,"scan":"none","multi_branch":false}',true),
 ('basic','Basic','{"HTG":{"month":50000,"year":500000}}',5,
  '{"offline":true,"network":true,"patients":"basic","forecast":false,"scan":"limited","multi_branch":false}',true),
 ('plus','Plus','{"HTG":{"month":100000,"year":1000000}}',20,
  '{"offline":true,"network":true,"patients":"advanced","forecast":true,"scan":"extended","multi_branch":true}',true),
 ('custom','Custom','{}',null,'{}',true);

-- Plan custom: limit yo defini pou chak kontra.
create table public.custom_contracts (
  pharmacy_id uuid primary key references public.pharmacies(id) on delete restrict,
  max_members int not null check (max_members > 0),
  features jsonb not null check (jsonb_typeof(features) = 'object'),
  updated_at timestamptz not null default now()
);
revoke all on public.custom_contracts from public, anon, authenticated;
grant select on public.custom_contracts to authenticated;
alter table public.custom_contracts enable row level security;
create policy contracts_read on public.custom_contracts for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('billing.view'))::uuid[]) or (select private.is_platform_admin()));

-- status: trial | active | grace (7 jou) | read_only
create function private.entitlement(p uuid, at_time timestamptz default now())
returns table (plan_code text, status text, valid_until timestamptz, max_members int, features jsonb)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare pay record; pl record; st text; until_at timestamptz; trial timestamptz;
begin
  select sp.plan_id, sp.period_end into pay from public.subscription_payments sp
   where sp.pharmacy_id = p and sp.period_start <= at_time and sp.period_end > at_time
   order by sp.period_start desc, sp.recorded_at desc limit 1;
  if found then st := 'active'; until_at := pay.period_end;
  else
    select sp.plan_id, sp.period_end into pay from public.subscription_payments sp
     where sp.pharmacy_id = p and sp.period_end <= at_time
     order by sp.period_end desc, sp.recorded_at desc limit 1;
    if found then
      until_at := pay.period_end + interval '7 days';
      st := case when at_time < until_at then 'grace' else 'read_only' end;
    end if;
  end if;
  if st is null then
    select ph.trial_ends_at into trial from public.pharmacies ph where ph.id = p;
    select * into pl from public.plans where code = 'free';
    return query select 'free'::text, case when at_time < trial then 'trial' else 'read_only' end, trial, pl.max_members, pl.features;
    return;
  end if;
  select * into pl from public.plans where id = pay.plan_id;
  if pl.code = 'custom' then
    return query select 'custom'::text, st, until_at, c.max_members, c.features from public.custom_contracts c where c.pharmacy_id = p;
  else
    return query select pl.code, st, until_at, pl.max_members, pl.features;
  end if;
end $$;

create function private.active_members(p uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.memberships where pharmacy_id = p and is_active;
$$;
-- Lekti toujou pèmèt. Ekriti bloke si plan an fini, oswa si gen twòp kont aktif.
create function private.can_write(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select e.status <> 'read_only' and private.active_members(p) <= e.max_members
                   from private.entitlement(p) e), false);
$$;
create function private.has_feature(p uuid, f text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_write(p) and coalesce((select (e.features ->> f) = 'true' from private.entitlement(p) e), false);
$$;

-- Sa app la mande pou l konnen dwa li (ak pou prepare mòd san entènèt la).
create function public.my_entitlement(p_pharmacy uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_member(p_pharmacy) then raise exception 'Pa gen aksè' using errcode = '42501'; end if;
  return (select to_jsonb(e) || jsonb_build_object('active_members', private.active_members(p_pharmacy),
            'can_write', private.can_write(p_pharmacy), 'server_time', now(), 'offline_max_days', 7)
          from private.entitlement(p_pharmacy) e);
end $$;

create or replace function public.create_pharmacy(p_name text, p_city_id bigint) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_user(); pid uuid; n int;
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  select count(*) into n from public.pharmacies where created_by = u;
  if n >= 5 then raise exception 'Limit kantite famasi rive' using errcode = 'P0001'; end if;
  -- esè gratis la bay sèlman pou premye famasi yon kont kreye
  insert into public.pharmacies (name, city_id, created_by, trial_ends_at)
  values (btrim(p_name), p_city_id, u, case when n = 0 then now() + interval '30 days' else now() end) returning id into pid;
  insert into public.memberships (pharmacy_id, user_id, role) values (pid, u, 'owner');
  insert into public.branches (pharmacy_id, name) values (pid, 'Prensipal');
  perform private.audit(pid, 'pharmacy.created', 'pharmacy', pid::text);
  return pid;
end $$;

create or replace function public.set_member(p_pharmacy uuid, p_user uuid, p_role public.member_role, p_active boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare cur record; max_n int;
begin
  perform private.require_user();
  perform 1 from public.pharmacies where id = p_pharmacy for no key update;
  if not private.has_permission(p_pharmacy, 'members.manage') then
    raise exception 'Ou pa gen dwa jere ekip la' using errcode = '42501';
  end if;
  select role, is_active into cur from public.memberships where pharmacy_id = p_pharmacy and user_id = p_user;
  -- Dezaktive yon kont toujou posib (sekirite, epi pou desann plan), san chanje wòl li.
  if not p_active then
    if cur is null then raise exception 'Anplwaye sa a pa nan ekip la' using errcode = 'P0002'; end if;
    p_role := cur.role;
  else
    select e.max_members into max_n from private.entitlement(p_pharmacy) e;
    if cur is null or not cur.is_active then
      if private.active_members(p_pharmacy) >= max_n then
        raise exception 'Limit itilizatè plan an rive' using errcode = 'P0001';
      end if;
    end if;
    if not private.can_write(p_pharmacy) then
      raise exception 'Kont lan an lekti sèlman' using errcode = 'P0001';
    end if;
  end if;
  if (p_role <> 'owner' or not p_active) and cur.role = 'owner' and cur.is_active
     and (select count(*) from public.memberships where pharmacy_id = p_pharmacy and role = 'owner' and is_active) = 1 then
    raise exception 'Famasi a dwe toujou gen yon pwopriyetè' using errcode = 'P0001';
  end if;
  insert into public.memberships (pharmacy_id, user_id, role, is_active) values (p_pharmacy, p_user, p_role, p_active)
  on conflict (pharmacy_id, user_id) do update set role = excluded.role, is_active = excluded.is_active;
  perform private.audit(p_pharmacy, 'member.set', 'membership', p_user::text, jsonb_build_object('role', p_role, 'active', p_active));
end $$;

create or replace function public.set_offline_register(p_pharmacy uuid, p_label text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare did uuid;
begin
  perform private.require_user();
  perform 1 from public.pharmacies where id = p_pharmacy for no key update;
  if not private.has_permission(p_pharmacy, 'pharmacy.manage') then
    raise exception 'Ou pa gen dwa chanje kès la' using errcode = '42501';
  end if;
  if not private.has_feature(p_pharmacy, 'offline') then
    raise exception 'Plan sa a pa gen mòd san entènèt' using errcode = 'P0001';
  end if;
  update public.devices set is_offline_register = false where pharmacy_id = p_pharmacy and is_offline_register;
  insert into public.devices (pharmacy_id, label, is_offline_register) values (p_pharmacy, btrim(p_label), true) returning id into did;
  perform private.audit(p_pharmacy, 'device.offline_register', 'device', did::text);
  return did;
end $$;

-- Basic / Plus: montan an ak dire a dwe matche pri ofisyèl la; dat yo kalkile sou sèvè a.
create function public.admin_record_payment(p_pharmacy uuid, p_plan_code text, p_cycle text, p_amount_minor bigint,
  p_method text, p_reference text, p_custom_end timestamptz default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pl record; pay uuid; starts timestamptz; ends timestamptz; covered timestamptz; cur record; cur_price bigint;
begin
  if not private.is_platform_admin() then raise exception 'Sèlman admin BN' using errcode = '42501'; end if;
  perform 1 from public.pharmacies where id = p_pharmacy for no key update;
  if not found then raise exception 'Famasi a pa egziste' using errcode = 'P0002'; end if;
  select * into pl from public.plans where code = p_plan_code and is_active;
  if not found or pl.code = 'free' then raise exception 'Plan an pa valid' using errcode = '22023'; end if;
  if pl.code = 'custom' then
    if p_cycle <> 'custom' or p_custom_end is null
       or not exists (select 1 from public.custom_contracts where pharmacy_id = p_pharmacy) then
      raise exception 'Plan custom bezwen yon kontra ak yon dat fen' using errcode = '22023';
    end if;
  elsif p_cycle not in ('month','year') or p_custom_end is not null
        or p_amount_minor is distinct from (pl.prices -> 'HTG' ->> p_cycle)::bigint then
    raise exception 'Montan oswa dire a pa matche pri plan an' using errcode = '22023';
  end if;

  select max(period_end) into covered from public.subscription_payments where pharmacy_id = p_pharmacy and period_end > now();
  select e.plan_code, e.status into cur from private.entitlement(p_pharmacy) e;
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

  insert into public.subscription_payments (pharmacy_id, plan_id, amount_minor, currency, method, reference, period_start, period_end, recorded_by, cycle)
  values (p_pharmacy, pl.id, p_amount_minor, 'HTG', p_method, upper(btrim(p_reference)), starts, ends, auth.uid(), p_cycle)
  returning id into pay;
  perform private.audit(p_pharmacy, 'subscription.payment', 'payment', pay::text, jsonb_build_object('plan', pl.code, 'cycle', p_cycle));
  return pay;
end $$;

create function public.admin_set_custom_contract(p_pharmacy uuid, p_max_members int, p_features jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Sèlman admin BN' using errcode = '42501'; end if;
  insert into public.custom_contracts (pharmacy_id, max_members, features) values (p_pharmacy, p_max_members, p_features)
  on conflict (pharmacy_id) do update set max_members = excluded.max_members, features = excluded.features, updated_at = now();
  perform private.audit(p_pharmacy, 'subscription.contract', 'contract', p_pharmacy::text,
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
drop policy pharmacies_update on public.pharmacies;
create policy pharmacies_update on public.pharmacies for update to authenticated
  using (id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[]) and private.can_write(id))
  with check (id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[]) and private.can_write(id)
    and (not network_opt_in or (verification = 'verified' and private.has_feature(id, 'network'))));
drop policy branches_insert on public.branches;
create policy branches_insert on public.branches for insert to authenticated
  with check (pharmacy_id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[])
    and private.has_feature(pharmacy_id, 'multi_branch'));
drop policy branches_update on public.branches;
create policy branches_update on public.branches for update to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[]) and private.can_write(pharmacy_id))
  with check (pharmacy_id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[]) and private.can_write(pharmacy_id));

-- ===== migrations/0003_team_and_credit.sql =====
-- 1) Anplwaye antre sèlman ak envitasyon pa imèl, epi yo dwe aksepte l.
-- 2) Lè yon famasi monte plan, valè tan ki rete a tounen tan anplis sou nouvo plan an.
-- ENPÒTAN: "Confirm email" DWE rete aktive nan Supabase Auth.

create table public.member_invitations (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete restrict,
  email text not null check (email = lower(btrim(email)) and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and length(email) <= 254),
  role public.member_role not null check (role <> 'owner'),
  invited_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  revoked_at timestamptz
);
create unique index one_open_invitation on public.member_invitations (pharmacy_id, email) where accepted_at is null and revoked_at is null;
create index invitations_email_idx on public.member_invitations (email) where accepted_at is null and revoked_at is null;
create index invitations_inviter_idx on public.member_invitations (invited_by);

create table public.subscription_credits (
  source_payment_id uuid primary key references public.subscription_payments(id),  -- yon peman konvèti yon sèl fwa
  applied_to_payment_id uuid not null references public.subscription_payments(id),
  pharmacy_id uuid not null references public.pharmacies(id) on delete restrict,
  credit_minor bigint not null check (credit_minor >= 0),
  created_at timestamptz not null default now()
);
create index credits_applied_idx on public.subscription_credits (applied_to_payment_id);
create index credits_pharmacy_idx on public.subscription_credits (pharmacy_id);
create trigger credits_append_only before update or delete on public.subscription_credits for each row execute function private.forbid_change();
create trigger credits_no_truncate before truncate on public.subscription_credits for each statement execute function private.forbid_change();

revoke all on public.member_invitations, public.subscription_credits from public, anon, authenticated;
grant select on public.member_invitations, public.subscription_credits to authenticated;
alter table public.member_invitations enable row level security;
alter table public.subscription_credits enable row level security;
create policy invitations_read on public.member_invitations for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('members.manage'))::uuid[]));
create policy credits_read on public.subscription_credits for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('billing.view'))::uuid[]) or (select private.is_platform_admin()));

-- ---------- Dwa yo: peman ki deja konvèti yo pa konte ankò ----------
create view private.live_payments as
  select sp.* from public.subscription_payments sp
  where not exists (select 1 from public.subscription_credits c where c.source_payment_id = sp.id);

create or replace function private.entitlement(p uuid, at_time timestamptz default now())
returns table (plan_code text, status text, valid_until timestamptz, max_members int, features jsonb)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare pay record; pl record; st text; until_at timestamptz; trial timestamptz;
begin
  select sp.plan_id, sp.period_end into pay from private.live_payments sp
   where sp.pharmacy_id = p and sp.period_start <= at_time and sp.period_end > at_time
   order by sp.period_start desc, sp.recorded_at desc limit 1;
  if found then st := 'active'; until_at := pay.period_end;
  else
    select sp.plan_id, sp.period_end into pay from private.live_payments sp
     where sp.pharmacy_id = p and sp.period_end <= at_time
     order by sp.period_end desc, sp.recorded_at desc limit 1;
    if found then
      until_at := pay.period_end + interval '7 days';
      st := case when at_time < until_at then 'grace' else 'read_only' end;
    end if;
  end if;
  if st is null then
    select ph.trial_ends_at into trial from public.pharmacies ph where ph.id = p;
    select * into pl from public.plans where code = 'free';
    return query select 'free'::text, case when at_time < trial then 'trial' else 'read_only' end, trial, pl.max_members, pl.features;
    return;
  end if;
  select * into pl from public.plans where id = pay.plan_id;
  if pl.code = 'custom' then
    return query select 'custom'::text, st, until_at, c.max_members, c.features from public.custom_contracts c where c.pharmacy_id = p;
  else
    return query select pl.code, st, until_at, pl.max_members, pl.features;
  end if;
end $$;

create or replace function public.admin_record_payment(p_pharmacy uuid, p_plan_code text, p_cycle text, p_amount_minor bigint,
  p_method text, p_reference text, p_custom_end timestamptz default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pl record; pay uuid := gen_random_uuid(); starts timestamptz; ends timestamptz; covered timestamptz;
  cur record; cur_price bigint; new_price bigint; upgrade boolean := false; total_credit numeric := 0;
  src uuid[] := '{}'; vals bigint[] := '{}'; r record;
begin
  if not private.is_platform_admin() then raise exception 'Sèlman admin BN' using errcode = '42501'; end if;
  perform 1 from public.pharmacies where id = p_pharmacy for no key update;
  if not found then raise exception 'Famasi a pa egziste' using errcode = 'P0002'; end if;
  select * into pl from public.plans where code = p_plan_code and is_active;
  if not found or pl.code = 'free' then raise exception 'Plan an pa valid' using errcode = '22023'; end if;
  if pl.code = 'custom' then
    if p_cycle <> 'custom' or p_custom_end is null
       or not exists (select 1 from public.custom_contracts where pharmacy_id = p_pharmacy) then
      raise exception 'Plan custom bezwen yon kontra ak yon dat fen' using errcode = '22023';
    end if;
  elsif p_cycle not in ('month','year') or p_custom_end is not null
        or p_amount_minor is distinct from (pl.prices -> 'HTG' ->> p_cycle)::bigint then
    raise exception 'Montan oswa dire a pa matche pri plan an' using errcode = '22023';
  end if;

  select max(period_end) into covered from private.live_payments where pharmacy_id = p_pharmacy and period_end > now();
  select e.plan_code, e.status into cur from private.entitlement(p_pharmacy) e;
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
      where sp.pharmacy_id = p_pharmacy and sp.period_end > now()
        and (old.prices -> 'HTG' ->> 'month')::bigint < new_price
    loop
      src := src || r.id; vals := vals || floor(r.value)::bigint; total_credit := total_credit + floor(r.value);
    end loop;
    ends := ends + make_interval(secs => floor(extract(epoch from (ends - starts)) * total_credit / p_amount_minor)::double precision);
  end if;

  insert into public.subscription_payments (id, pharmacy_id, plan_id, amount_minor, currency, method, reference, period_start, period_end, recorded_by, cycle)
  values (pay, p_pharmacy, pl.id, p_amount_minor, 'HTG', p_method, upper(btrim(p_reference)), starts, ends, auth.uid(), p_cycle);
  insert into public.subscription_credits (source_payment_id, applied_to_payment_id, pharmacy_id, credit_minor)
  select s, pay, p_pharmacy, v from unnest(src, vals) u(s, v);
  perform private.audit(p_pharmacy, 'subscription.payment', 'payment', pay::text,
    jsonb_build_object('plan', pl.code, 'cycle', p_cycle, 'credit_minor', total_credit));
  return pay;
end $$;

-- ---------- Ekip ----------
-- set_member chanje sèlman moun ki DEJA aksepte antre nan ekip la.
create function private.memberships_need_consent() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- pwopriyetè k ap kreye pwòp famasi li pa bezwen envitasyon
  if new.user_id <> auth.uid() then
    if coalesce(current_setting('bn.accepting', true), '') <> 'on'
       and not exists (select 1 from public.memberships where pharmacy_id = new.pharmacy_id and user_id = new.user_id) then
      raise exception 'Anplwaye a dwe aksepte yon envitasyon anvan' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger memberships_consent before insert on public.memberships for each row execute function private.memberships_need_consent();

create function private.my_confirmed_email() returns text language sql stable security definer set search_path = '' as $$
  select lower(email) from auth.users where id = (select auth.uid()) and email_confirmed_at is not null;
$$;

create function public.invite_member(p_pharmacy uuid, p_email text, p_role public.member_role) returns uuid
language plpgsql security definer set search_path = '' as $$
declare mail text := lower(btrim(p_email)); max_n int; waiting int; iid uuid;
begin
  perform private.require_user();
  perform 1 from public.pharmacies where id = p_pharmacy for no key update;
  if not private.has_permission(p_pharmacy, 'members.manage') then raise exception 'Ou pa gen dwa jere ekip la' using errcode = '42501'; end if;
  if not private.can_write(p_pharmacy) then raise exception 'Kont lan an lekti sèlman' using errcode = 'P0001'; end if;
  if p_role = 'owner' then raise exception 'Ou pa ka envite yon pwopriyetè' using errcode = '22023'; end if;
  if exists (select 1 from public.memberships m join auth.users u on u.id = m.user_id
             where m.pharmacy_id = p_pharmacy and m.is_active and lower(u.email) = mail) then
    raise exception 'Moun sa a deja nan ekip la' using errcode = 'P0001';
  end if;
  update public.member_invitations set revoked_at = now()
   where pharmacy_id = p_pharmacy and email = mail and accepted_at is null and revoked_at is null;
  -- envitasyon k ap tann yo rezève yon plas
  select count(*) into waiting from public.member_invitations
   where pharmacy_id = p_pharmacy and accepted_at is null and revoked_at is null and expires_at > now();
  select e.max_members into max_n from private.entitlement(p_pharmacy) e;
  if private.active_members(p_pharmacy) + waiting >= max_n then raise exception 'Limit itilizatè plan an rive' using errcode = 'P0001'; end if;
  insert into public.member_invitations (pharmacy_id, email, role, invited_by) values (p_pharmacy, mail, p_role, auth.uid()) returning id into iid;
  perform private.audit(p_pharmacy, 'member.invited', 'invitation', iid::text, jsonb_build_object('role', p_role));
  return iid;
end $$;

create function public.revoke_invitation(p_invitation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  perform private.require_user();
  select pharmacy_id into pid from public.member_invitations where id = p_invitation;
  if pid is null or not private.has_permission(pid, 'members.manage') then raise exception 'Ou pa gen dwa' using errcode = '42501'; end if;
  update public.member_invitations set revoked_at = now() where id = p_invitation and accepted_at is null and revoked_at is null;
  if found then perform private.audit(pid, 'member.invitation_revoked', 'invitation', p_invitation::text); end if;
end $$;

create function public.my_invitations() returns table (id uuid, pharmacy_name text, role public.member_role, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, p.name, i.role, i.expires_at from public.member_invitations i join public.pharmacies p on p.id = i.pharmacy_id
  where i.email = private.my_confirmed_email() and i.accepted_at is null and i.revoked_at is null and i.expires_at > now();
$$;

create function public.accept_invitation(p_invitation uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare inv record; pid uuid; max_n int;
begin
  perform private.require_user();
  select pharmacy_id into pid from public.member_invitations where id = p_invitation and email = private.my_confirmed_email();
  if pid is null then raise exception 'Envitasyon sa a pa pou ou' using errcode = '42501'; end if;
  perform 1 from public.pharmacies where id = pid for no key update;
  select * into inv from public.member_invitations where id = p_invitation and accepted_at is null and revoked_at is null and expires_at > now();
  if not found then raise exception 'Envitasyon an pa valab ankò' using errcode = 'P0001'; end if;
  if exists (select 1 from public.memberships where pharmacy_id = pid and user_id = auth.uid() and is_active) then
    raise exception 'Ou deja nan ekip la' using errcode = 'P0001';
  end if;
  select e.max_members into max_n from private.entitlement(pid) e;
  if not private.can_write(pid) or private.active_members(pid) >= max_n then
    raise exception 'Plan famasi a pa kite yon nouvo itilizatè antre' using errcode = 'P0001';
  end if;
  perform set_config('bn.accepting', 'on', true);
  insert into public.memberships (pharmacy_id, user_id, role) values (pid, auth.uid(), inv.role)
  on conflict (pharmacy_id, user_id) do update set role = excluded.role, is_active = true;
  perform set_config('bn.accepting', 'off', true);
  update public.member_invitations set accepted_at = now() where id = p_invitation;
  perform private.audit(pid, 'member.joined', 'membership', auth.uid()::text, jsonb_build_object('role', inv.role));
  return pid;
end $$;

create function public.list_team(p_pharmacy uuid) returns table (user_id uuid, email text, role public.member_role, is_active boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.has_permission(p_pharmacy, 'members.manage') then raise exception 'Ou pa gen dwa wè ekip la' using errcode = '42501'; end if;
  return query select m.user_id, u.email::text, m.role, m.is_active from public.memberships m join auth.users u on u.id = m.user_id
    where m.pharmacy_id = p_pharmacy order by m.is_active desc, m.created_at;
end $$;

revoke all on private.live_payments from public, anon, authenticated;
revoke all on function private.my_confirmed_email(), private.memberships_need_consent() from public;
revoke all on function public.invite_member(uuid,text,public.member_role), public.revoke_invitation(uuid),
  public.my_invitations(), public.accept_invitation(uuid), public.list_team(uuid) from public, anon;
grant execute on function public.invite_member(uuid,text,public.member_role), public.revoke_invitation(uuid),
  public.my_invitations(), public.accept_invitation(uuid), public.list_team(uuid) to authenticated;

-- ===== migrations/0004_locations.sql =====
-- Lokalizasyon: gwo komin yo + yon "Lòt zòn" pou chak depatman.
-- Sous (30 novanm 2026):
--   https://simple.wikipedia.org/wiki/List_of_cities_in_Haiti (60 pi gwo yo; paj la pa site resansman li)
--   Chèf-lye depatman yo: UK PCGN, Haiti toponymic factfile (Fort-Liberté ajoute)
-- Òtograf "Cavaillon" ak tirè yo korije.

alter table public.cities add column is_other boolean not null default false;
create unique index one_other_zone_per_department on public.cities (department) where is_other;
alter table public.pharmacies add column locality text check (length(btrim(locality)) between 2 and 80);

-- si ansyen lis la te deja antre: retire sa pèsonn pa sèvi
delete from public.cities c where not exists (select 1 from public.pharmacies p where p.city_id = c.id);

insert into public.cities (department, name, is_other) values
('Artibonite','Gonaïves',false),
('Artibonite','Saint-Marc',false),
('Artibonite','Dessalines',false),
('Artibonite','Petite-Rivière-de-l''Artibonite',false),
('Artibonite','Gros-Morne',false),
('Artibonite','Saint-Michel-de-l''Atalaye',false),
('Artibonite','Verrettes',false),
('Artibonite','Ennery',false),
('Centre','Hinche',false),
('Centre','Mirebalais',false),
('Centre','Belladère',false),
('Centre','Thomassique',false),
('Centre','Thomonde',false),
('Centre','Maïssade',false),
('Centre','Cerca-la-Source',false),
('Centre','Boucan-Carré',false),
('Grand''Anse','Jérémie',false),
('Nippes','Miragoâne',false),
('Nord','Cap-Haïtien',false),
('Nord','Limbé',false),
('Nord','Plaisance',false),
('Nord','Borgne',false),
('Nord','Acul-du-Nord',false),
('Nord','Limonade',false),
('Nord','Pilate',false),
('Nord','Port-Margot',false),
('Nord-Est','Fort-Liberté',false),
('Nord-Est','Ouanaminthe',false),
('Nord-Est','Trou-du-Nord',false),
('Nord-Ouest','Port-de-Paix',false),
('Nord-Ouest','Jean-Rabel',false),
('Nord-Ouest','Saint-Louis-du-Nord',false),
('Nord-Ouest','Bassin-Bleu',false),
('Ouest','Port-au-Prince',false),
('Ouest','Carrefour',false),
('Ouest','Delmas',false),
('Ouest','Pétion-Ville',false),
('Ouest','Cité Soleil',false),
('Ouest','Croix-des-Bouquets',false),
('Ouest','Léogâne',false),
('Ouest','Petit-Goâve',false),
('Ouest','Grand-Goâve',false),
('Ouest','Arcahaie',false),
('Ouest','Tabarre',false),
('Ouest','Cabaret',false),
('Ouest','Anse-à-Galets',false),
('Ouest','Ganthier',false),
('Ouest','Cornillon',false),
('Ouest','Kenscoff',false),
('Ouest','Thomazeau',false),
('Ouest','Fonds-Verrettes',false),
('Sud','Les Cayes',false),
('Sud','Aquin',false),
('Sud','Torbeck',false),
('Sud','Saint-Louis-du-Sud',false),
('Sud','Cavaillon',false),
('Sud-Est','Jacmel',false),
('Sud-Est','Bainet',false),
('Sud-Est','Belle-Anse',false),
('Sud-Est','Marigot',false),
('Sud-Est','Côtes-de-Fer',false),
('Artibonite','Lòt zòn',true),
('Centre','Lòt zòn',true),
('Grand''Anse','Lòt zòn',true),
('Nippes','Lòt zòn',true),
('Nord','Lòt zòn',true),
('Nord-Est','Lòt zòn',true),
('Nord-Ouest','Lòt zòn',true),
('Ouest','Lòt zòn',true),
('Sud','Lòt zòn',true),
('Sud-Est','Lòt zòn',true)
on conflict (department, name) do nothing;

-- Nan "Lòt zòn", non lokalite a obligatwa; yon komin ki nan lis la pa bezwen l.
create function private.check_locality() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select c.is_other from public.cities c where c.id = new.city_id) then
    if new.locality is null then raise exception 'Ekri non zòn nan' using errcode = '22023'; end if;
    new.locality := btrim(new.locality);
  else
    new.locality := null;
  end if;
  return new;
end $$;
revoke all on function private.check_locality() from public;
create trigger pharmacies_b_locality before insert or update of city_id, locality on public.pharmacies
  for each row execute function private.check_locality();

-- Chanje komin oswa lokalite retire verifikasyon an.
create or replace function private.reverify_on_city_change() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.city_id is distinct from old.city_id or btrim(new.locality) is distinct from old.locality then
    new.verification := 'pending'; new.network_opt_in := false;
  end if;
  return new;
end $$;
grant update (locality) on public.pharmacies to authenticated;

drop function public.create_pharmacy(text, bigint);
create function public.create_pharmacy(p_name text, p_city_id bigint, p_locality text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_user(); pid uuid; n int;
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  select count(*) into n from public.pharmacies where created_by = u;
  if n >= 5 then raise exception 'Limit kantite famasi rive' using errcode = 'P0001'; end if;
  insert into public.pharmacies (name, city_id, locality, created_by, trial_ends_at)
  values (btrim(p_name), p_city_id, nullif(btrim(p_locality), ''), u, case when n = 0 then now() + interval '30 days' else now() end)
  returning id into pid;
  insert into public.memberships (pharmacy_id, user_id, role) values (pid, u, 'owner');
  insert into public.branches (pharmacy_id, name) values (pid, 'Prensipal');
  perform private.audit(pid, 'pharmacy.created', 'pharmacy', pid::text);
  return pid;
end $$;
revoke all on function public.create_pharmacy(text, bigint, text) from public, anon;
grant execute on function public.create_pharmacy(text, bigint, text) to authenticated;

-- ===== migrations/0005_admin.sql =====
-- Panèl admin BN. Chak fonksyon verifye private.is_platform_admin() sou sèvè a.
-- Admin lan wè pwofil famasi ak abònman. Li PA wè stock, vant, finans oswa pasyan.

create function public.am_i_admin() returns boolean
language sql stable security definer set search_path = '' as $$ select private.is_platform_admin(); $$;

create function private.require_admin() returns void language plpgsql stable set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Sèlman admin BN' using errcode = '42501'; end if;
end $$;
revoke all on function private.require_admin() from public;

-- p_filter: all | pending (tann verifikasyon) | expiring (peman fini nan 7 jou, oswa nan peryòd gras)
create function public.admin_list_pharmacies(p_filter text default 'all', p_search text default '', p_offset int default 0)
returns table (id uuid, name text, department text, city text, locality text, verification public.verification_state,
  owner_email text, plan_code text, status text, valid_until timestamptz, active_members int, created_at timestamptz, total bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare q text := lower(btrim(coalesce(p_search, '')));
begin
  perform private.require_admin();
  if p_filter not in ('all','pending','expiring') then raise exception 'Filt la pa valid' using errcode = '22023'; end if;
  return query
  with found as (
    select ph.id, ph.name, c.department, case when c.is_other then null else c.name end as city, ph.locality,
           ph.verification, o.email as owner_email, ph.created_at, count(*) over () as total
    from public.pharmacies ph
    join public.cities c on c.id = ph.city_id
    left join lateral (
      select u.email::text from public.memberships m join auth.users u on u.id = m.user_id
      where m.pharmacy_id = ph.id and m.role = 'owner' and m.is_active order by m.created_at limit 1) o on true
    where (p_filter <> 'pending' or ph.verification = 'pending')
      and (p_filter <> 'expiring' or exists (
            select 1 from private.live_payments lp where lp.pharmacy_id = ph.id
            group by lp.pharmacy_id
            having max(lp.period_end) > now() - interval '7 days' and max(lp.period_end) <= now() + interval '7 days'))
      -- position(): karaktè tankou % ak _ pa gen okenn efè espesyal
      and (q = '' or position(q in lower(ph.name)) > 0 or position(q in lower(coalesce(o.email, ''))) > 0)
    order by ph.created_at desc, ph.id
    limit 20 offset greatest(coalesce(p_offset, 0), 0)
  )
  select f.id, f.name, f.department, f.city, f.locality, f.verification, f.owner_email,
         e.plan_code, e.status, e.valid_until, private.active_members(f.id), f.created_at, f.total
  from found f left join lateral private.entitlement(f.id) e on true
  order by f.created_at desc, f.id;
end $$;

create function public.admin_payments(p_pharmacy uuid)
returns table (plan_code text, cycle text, amount_minor bigint, method text, reference text,
  period_start timestamptz, period_end timestamptz, recorded_at timestamptz, converted boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_admin();
  return query select p.code, sp.cycle, sp.amount_minor, sp.method, sp.reference, sp.period_start, sp.period_end, sp.recorded_at,
    exists (select 1 from public.subscription_credits cr where cr.source_payment_id = sp.id)
  from public.subscription_payments sp join public.plans p on p.id = sp.plan_id
  where sp.pharmacy_id = p_pharmacy order by sp.recorded_at desc limit 50;
end $$;

-- Rezime anvan konfime: nou egzekite menm lojik la, apre sa nou ANILE l nèt.
-- Konsa rezime a ak vrè peman an pa ka sèvi ak de règ diferan.
create function public.admin_quote_payment(p_pharmacy uuid, p_plan_code text, p_cycle text, p_amount_minor bigint,
  p_method text, p_reference text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pay uuid; result jsonb;
begin
  perform private.require_admin();
  begin
    pay := public.admin_record_payment(p_pharmacy, p_plan_code, p_cycle, p_amount_minor, p_method, p_reference);
    select jsonb_build_object('period_start', sp.period_start, 'period_end', sp.period_end, 'amount_minor', sp.amount_minor,
      'credit_minor', coalesce((select sum(c.credit_minor) from public.subscription_credits c where c.applied_to_payment_id = sp.id), 0))
    into result from public.subscription_payments sp where sp.id = pay;
    raise exception using errcode = 'BNQ01';
  exception when sqlstate 'BNQ01' then null;
  end;
  return result;
end $$;

revoke all on function public.am_i_admin(), public.admin_list_pharmacies(text,text,int), public.admin_payments(uuid),
  public.admin_quote_payment(uuid,text,text,bigint,text,text) from public, anon;
grant execute on function public.am_i_admin(), public.admin_list_pharmacies(text,text,int), public.admin_payments(uuid),
  public.admin_quote_payment(uuid,text,text,bigint,text,text) to authenticated;

commit;
