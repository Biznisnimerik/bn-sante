-- BN Pharma: enstalasyon AK mizajou. Ou ka kouri fichye sa a plizyè fwa.
-- Toujou kouri fichye sa a nèt (pa yon migrasyon pou kont li). Si gen yon erè, anyen pa anrejistre.
begin;

-- ===== preflight.sql =====
-- Gad sekirite: si pwojè a gen tablo ki pote menm non men ki PA pou BN Pharma,
-- nou kanpe anvan nou chanje anyen.
do $preflight$
declare spec record; found_any boolean := false; bad text[] := '{}';
begin
  for spec in select * from (values
    ('public','pharmacies','id,city_id,base_currency,verification,network_opt_in,created_by'),
    ('public','cities','id,department,name'),
    ('public','branches','id,pharmacy_id,is_active'),
    ('public','memberships','pharmacy_id,user_id,role,is_active'),
    ('public','role_permissions','role,permission'),
    ('public','devices','pharmacy_id,is_offline_register,revoked_at'),
    ('public','plans','code,prices,max_members,features,is_active'),
    ('public','subscription_payments','pharmacy_id,plan_id,amount_minor,method,reference,period_start,period_end,recorded_by'),
    ('public','audit_log','pharmacy_id,actor_id,action,entity,entity_id,details'),
    ('public','custom_contracts','pharmacy_id,max_members,features'),
    ('public','member_invitations','pharmacy_id,email,role,invited_by,expires_at,accepted_at,revoked_at'),
    ('public','subscription_credits','source_payment_id,applied_to_payment_id,pharmacy_id,credit_minor'),
    ('private','platform_admins','user_id'),
    ('public','products','pharmacy_id,id,name,base_unit,is_regulated,tracks_expiry'),
    ('public','product_units','pharmacy_id,product_id,level,factor,price_minor,barcode'),
    ('public','lots','pharmacy_id,id,product_id,lot_number,expiry_date,on_hand'),
    ('public','stock_movements','pharmacy_id,product_id,lot_id,op_id,kind,delta,unit_factor,actor_id'),
    ('public','stock_receipt_costs','pharmacy_id,movement_id,lot_id,cost_minor,quantity'),
    ('public','count_sessions','pharmacy_id,id,status,created_by'),
    ('public','count_lines','pharmacy_id,session_id,lot_id,counted,expected,move_mark'),
    ('private','stock_ops','pharmacy_id,op_id,fingerprint,result')
  ) s(sch, tbl, cols) loop
    if to_regclass(format('%I.%I', spec.sch, spec.tbl)) is not null then
      found_any := true;
      if exists (select 1 from unnest(string_to_array(spec.cols, ',')) c where not exists (
           select 1 from pg_catalog.pg_attribute a where a.attrelid = to_regclass(format('%I.%I', spec.sch, spec.tbl))
             and a.attname = c and not a.attisdropped)) then
        bad := bad || (spec.sch || '.' || spec.tbl);
      end if;
    end if;
  end loop;
  -- BN Pharma enstale nan yon sèl tranzaksyon: si gen youn nan tablo yo, "pharmacies" dwe la tou.
  if found_any and to_regclass('public.pharmacies') is null then
    bad := bad || 'public.pharmacies (li manke)'::text;
  end if;
  if to_regclass('public.role_permissions') is not null and not exists (
       select 1 from pg_catalog.pg_attribute a join pg_catalog.pg_type ty on ty.oid = a.atttypid
       where a.attrelid = to_regclass('public.role_permissions') and a.attname = 'role' and ty.typname = 'member_role') then
    bad := bad || 'public.role_permissions (lòt kalite wòl)'::text;
  end if;
  if cardinality(bad) > 0 then
    raise exception 'BN Pharma KANPE, anyen pa chanje. Pwojè sa a gen tablo yon lòt app oswa yon enstalasyon enkonplè: %', array_to_string(bad, ', ');
  end if;
end $preflight$;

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

do $$ begin create type public.member_role as enum ('owner','manager','pharmacist','cashier','stock','purchaser'); exception when duplicate_object then null; end $$;
do $$ begin create type public.currency_code as enum ('HTG','USD','DOP'); exception when duplicate_object then null; end $$;
do $$ begin create type public.verification_state as enum ('pending','verified','rejected','suspended'); exception when duplicate_object then null; end $$;

create table if not exists public.cities (
  id bigint generated always as identity primary key,
  department text not null check (length(btrim(department)) between 2 and 60),
  name text not null check (length(btrim(name)) between 2 and 80),
  unique (department, name)
);

create table if not exists public.pharmacies (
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
create index if not exists pharmacies_city_idx on public.pharmacies (city_id) where verification = 'verified' and network_opt_in;
create index if not exists pharmacies_creator_idx on public.pharmacies (created_by);

create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete restrict,
  name text not null check (length(btrim(name)) between 2 and 120),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (pharmacy_id, id),          -- pèmèt kle etranje ki pa ka travèse famasi
  unique (pharmacy_id, name)
);

create table if not exists public.memberships (
  pharmacy_id uuid not null references public.pharmacies(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (pharmacy_id, user_id)
);
create index if not exists memberships_user_idx on public.memberships (user_id) where is_active;

create table if not exists public.role_permissions (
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
) r(role, list), unnest(string_to_array(r.list, ',')) p
on conflict do nothing;

-- Se sèlman yon aparèy aktif pa famasi ki ka vann san entènèt ("yon sèl kès").
create table if not exists public.devices (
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
create unique index if not exists one_offline_register_per_pharmacy on public.devices (pharmacy_id) where is_offline_register and revoked_at is null;
create index if not exists devices_branch_idx on public.devices (pharmacy_id, branch_id);

-- Nivo abònman yo. Pa gen okenn pri la a: pwopriyetè BN ap bay yo.
create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_-]{2,32}$'),
  name text not null,
  prices jsonb not null default '{}'::jsonb check (jsonb_typeof(prices) = 'object'),
  max_members int check (max_members > 0),
  features jsonb not null default '{}'::jsonb check (jsonb_typeof(features) = 'object'),
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.subscription_payments (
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
create index if not exists payments_pharmacy_idx on public.subscription_payments (pharmacy_id, recorded_at desc);
create index if not exists payments_plan_idx on public.subscription_payments (plan_id);

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  pharmacy_id uuid not null references public.pharmacies(id) on delete restrict,
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_pharmacy_time_idx on public.audit_log (pharmacy_id, created_at desc, id desc);

create table if not exists private.platform_admins (user_id uuid primary key references auth.users(id) on delete cascade);

-- ---------- Fonksyon kontwòl aksè ----------
create or replace function private.is_member(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
    where m.pharmacy_id = p and m.user_id = (select auth.uid()) and m.is_active);
$$;
create or replace function private.has_permission(p uuid, perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
    join public.role_permissions rp on rp.role = m.role and rp.permission = perm
    where m.pharmacy_id = p and m.user_id = (select auth.uid()) and m.is_active);
$$;
-- Lis famasi itilizatè a: RLS evalye l yon sèl fwa pa rekèt (pa yon fwa pa liy).
create or replace function private.my_pharmacies(perm text default null) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.pharmacy_id), '{}') from public.memberships m
  where m.user_id = (select auth.uid()) and m.is_active
    and (perm is null or exists (select 1 from public.role_permissions rp where rp.role = m.role and rp.permission = perm));
$$;
create or replace function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.platform_admins a where a.user_id = (select auth.uid()));
$$;
create or replace function private.audit(p uuid, act text, ent text, ent_id text, info jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_log (pharmacy_id, actor_id, action, entity, entity_id, details)
  values (p, (select auth.uid()), act, ent, ent_id, info);
$$;

-- Jounal ak peman yo: yo ka ajoute sèlman, menm pa fonksyon sèvè yo.
create or replace function private.forbid_change() returns trigger language plpgsql set search_path = '' as $$
begin raise exception '% se yon tablo ajoute sèlman', tg_table_name using errcode = '42501'; end $$;
create or replace trigger audit_append_only before update or delete on public.audit_log for each row execute function private.forbid_change();
create or replace trigger audit_no_truncate before truncate on public.audit_log for each statement execute function private.forbid_change();
create or replace trigger payments_append_only before update or delete on public.subscription_payments for each row execute function private.forbid_change();
create or replace trigger payments_no_truncate before truncate on public.subscription_payments for each statement execute function private.forbid_change();

create or replace function private.touch_and_audit_pharmacy() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  perform private.audit(new.id, 'pharmacy.updated', 'pharmacy', new.id::text,
    jsonb_build_object('before', to_jsonb(old) - 'updated_at', 'after', to_jsonb(new) - 'updated_at'));
  return new;
end $$;
create or replace trigger pharmacies_audit before update on public.pharmacies for each row execute function private.touch_and_audit_pharmacy();

-- Chanje vil retire verifikasyon an: sa pwoteje règ "menm vil" Rézo a.
create or replace function private.reverify_on_city_change() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.city_id is distinct from old.city_id then
    new.verification := 'pending'; new.network_opt_in := false;
  end if;
  return new;
end $$;
create or replace trigger pharmacies_a_reverify before update on public.pharmacies for each row execute function private.reverify_on_city_change();

-- ---------- Aksyon (RPC) ----------
create or replace function private.require_user() returns uuid language plpgsql stable set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'Ou dwe konekte' using errcode = '42501'; end if;
  return u;
end $$;

create or replace function public.create_pharmacy(p_name text, p_city_id bigint) returns uuid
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

create or replace function public.set_member(p_pharmacy uuid, p_user uuid, p_role public.member_role, p_active boolean default true)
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

create or replace function public.set_offline_register(p_pharmacy uuid, p_label text) returns uuid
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

create or replace function public.admin_set_verification(p_pharmacy uuid, p_state public.verification_state) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Sèlman admin BN' using errcode = '42501'; end if;
  update public.pharmacies set verification = p_state,
    network_opt_in = case when p_state = 'verified' then network_opt_in else false end where id = p_pharmacy;
  if not found then raise exception 'Famasi a pa egziste' using errcode = 'P0002'; end if;
end $$;

-- ---------- Privilèj ----------
-- Supabase bay anon/authenticated anpil dwa pa defo: nou retire yo tout anvan.
revoke all on public.cities, public.pharmacies, public.branches, public.memberships, public.role_permissions,
  public.devices, public.plans, public.subscription_payments, public.audit_log
  from public, anon, authenticated;
revoke all on sequence public.cities_id_seq, public.audit_log_id_seq from anon, authenticated;
revoke all on function private.is_member(uuid), private.has_permission(uuid,text), private.my_pharmacies(text),
  private.is_platform_admin(), private.audit(uuid,text,text,text,jsonb), private.forbid_change(),
  private.touch_and_audit_pharmacy(), private.reverify_on_city_change(), private.require_user() from public;
grant execute on function private.is_member(uuid), private.has_permission(uuid,text), private.my_pharmacies(text),
  private.is_platform_admin() to authenticated;

revoke all on function public.create_pharmacy(text,bigint), public.set_member(uuid,uuid,public.member_role,boolean),
  public.set_offline_register(uuid,text), public.admin_set_verification(uuid,public.verification_state)
  from public, anon;
grant execute on function public.create_pharmacy(text,bigint), public.set_member(uuid,uuid,public.member_role,boolean),
  public.set_offline_register(uuid,text), public.admin_set_verification(uuid,public.verification_state)
  to authenticated;

grant select on public.cities, public.pharmacies, public.branches, public.memberships, public.role_permissions,
  public.devices, public.plans, public.subscription_payments, public.audit_log to authenticated;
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
alter table public.subscription_payments enable row level security;
alter table public.audit_log enable row level security;
alter table private.platform_admins enable row level security;

drop policy if exists cities_read on public.cities;
create policy cities_read on public.cities for select to authenticated using (true);
drop policy if exists roles_read on public.role_permissions;
create policy roles_read on public.role_permissions for select to authenticated using (true);
drop policy if exists plans_read on public.plans;
create policy plans_read on public.plans for select to authenticated using (is_active or (select private.is_platform_admin()));

drop policy if exists pharmacies_read on public.pharmacies;
create policy pharmacies_read on public.pharmacies for select to authenticated
  using (id = any ((select private.my_pharmacies())::uuid[]) or (select private.is_platform_admin()));
drop policy if exists pharmacies_update on public.pharmacies;
create policy pharmacies_update on public.pharmacies for update to authenticated
  using (id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[]))
  with check (id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[])
    and (not network_opt_in or verification = 'verified'));

drop policy if exists branches_read on public.branches;
create policy branches_read on public.branches for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies())::uuid[]));
drop policy if exists branches_insert on public.branches;
create policy branches_insert on public.branches for insert to authenticated
  with check (pharmacy_id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[]));
drop policy if exists branches_update on public.branches;
create policy branches_update on public.branches for update to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[]))
  with check (pharmacy_id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[]));

drop policy if exists memberships_read on public.memberships;
create policy memberships_read on public.memberships for select to authenticated
  using ((user_id = (select auth.uid()) and is_active)
    or pharmacy_id = any ((select private.my_pharmacies('members.manage'))::uuid[]));
drop policy if exists devices_read on public.devices;
create policy devices_read on public.devices for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies())::uuid[]));
drop policy if exists payments_read on public.subscription_payments;
create policy payments_read on public.subscription_payments for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('billing.view'))::uuid[]) or (select private.is_platform_admin()));
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('audit.view'))::uuid[]));

-- ===== migrations/0002_plans.sql =====
-- Plan abònman BN Pharma. Tout limit yo verifye sou sèvè a.
-- Dwa yon famasi kalkile apati peman yo (pa gen yon "estati" ki ka vin pa ajou).

drop function if exists public.admin_record_payment(uuid,uuid,bigint,public.currency_code,text,text,timestamptz,timestamptz);

alter table public.pharmacies add column if not exists trial_ends_at timestamptz not null default now();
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
  pharmacy_id uuid primary key references public.pharmacies(id) on delete restrict,
  max_members int not null check (max_members > 0),
  features jsonb not null check (jsonb_typeof(features) = 'object'),
  updated_at timestamptz not null default now()
);
revoke all on public.custom_contracts from public, anon, authenticated;
grant select on public.custom_contracts to authenticated;
alter table public.custom_contracts enable row level security;
drop policy if exists contracts_read on public.custom_contracts;
create policy contracts_read on public.custom_contracts for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('billing.view'))::uuid[]) or (select private.is_platform_admin()));

-- status: trial | active | grace (7 jou) | read_only
create or replace function private.entitlement(p uuid, at_time timestamptz default now())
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

create or replace function private.active_members(p uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.memberships where pharmacy_id = p and is_active;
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
create or replace function public.my_entitlement(p_pharmacy uuid) returns jsonb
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
create or replace function public.admin_record_payment(p_pharmacy uuid, p_plan_code text, p_cycle text, p_amount_minor bigint,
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

create or replace function public.admin_set_custom_contract(p_pharmacy uuid, p_max_members int, p_features jsonb) returns void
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
drop policy if exists pharmacies_update on public.pharmacies;
create policy pharmacies_update on public.pharmacies for update to authenticated
  using (id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[]) and private.can_write(id))
  with check (id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[]) and private.can_write(id)
    and (not network_opt_in or (verification = 'verified' and private.has_feature(id, 'network'))));
drop policy if exists branches_insert on public.branches;
create policy branches_insert on public.branches for insert to authenticated
  with check (pharmacy_id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[])
    and private.has_feature(pharmacy_id, 'multi_branch'));
drop policy if exists branches_update on public.branches;
create policy branches_update on public.branches for update to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[]) and private.can_write(pharmacy_id))
  with check (pharmacy_id = any ((select private.my_pharmacies('pharmacy.manage'))::uuid[]) and private.can_write(pharmacy_id));

-- ===== migrations/0003_team_and_credit.sql =====
-- 1) Anplwaye antre sèlman ak envitasyon pa imèl, epi yo dwe aksepte l.
-- 2) Lè yon famasi monte plan, valè tan ki rete a tounen tan anplis sou nouvo plan an.
-- ENPÒTAN: "Confirm email" DWE rete aktive nan Supabase Auth.

create table if not exists public.member_invitations (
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
create unique index if not exists one_open_invitation on public.member_invitations (pharmacy_id, email) where accepted_at is null and revoked_at is null;
create index if not exists invitations_email_idx on public.member_invitations (email) where accepted_at is null and revoked_at is null;
create index if not exists invitations_inviter_idx on public.member_invitations (invited_by);

create table if not exists public.subscription_credits (
  source_payment_id uuid primary key references public.subscription_payments(id),  -- yon peman konvèti yon sèl fwa
  applied_to_payment_id uuid not null references public.subscription_payments(id),
  pharmacy_id uuid not null references public.pharmacies(id) on delete restrict,
  credit_minor bigint not null check (credit_minor >= 0),
  created_at timestamptz not null default now()
);
create index if not exists credits_applied_idx on public.subscription_credits (applied_to_payment_id);
create index if not exists credits_pharmacy_idx on public.subscription_credits (pharmacy_id);
create or replace trigger credits_append_only before update or delete on public.subscription_credits for each row execute function private.forbid_change();
create or replace trigger credits_no_truncate before truncate on public.subscription_credits for each statement execute function private.forbid_change();

revoke all on public.member_invitations, public.subscription_credits from public, anon, authenticated;
grant select on public.member_invitations, public.subscription_credits to authenticated;
alter table public.member_invitations enable row level security;
alter table public.subscription_credits enable row level security;
drop policy if exists invitations_read on public.member_invitations;
create policy invitations_read on public.member_invitations for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('members.manage'))::uuid[]));
drop policy if exists credits_read on public.subscription_credits;
create policy credits_read on public.subscription_credits for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('billing.view'))::uuid[]) or (select private.is_platform_admin()));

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
create or replace function private.memberships_need_consent() returns trigger language plpgsql security definer set search_path = '' as $$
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
create or replace trigger memberships_consent before insert on public.memberships for each row execute function private.memberships_need_consent();

create or replace function private.my_confirmed_email() returns text language sql stable security definer set search_path = '' as $$
  select lower(email) from auth.users where id = (select auth.uid()) and email_confirmed_at is not null;
$$;

create or replace function public.invite_member(p_pharmacy uuid, p_email text, p_role public.member_role) returns uuid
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

create or replace function public.revoke_invitation(p_invitation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  perform private.require_user();
  select pharmacy_id into pid from public.member_invitations where id = p_invitation;
  if pid is null or not private.has_permission(pid, 'members.manage') then raise exception 'Ou pa gen dwa' using errcode = '42501'; end if;
  update public.member_invitations set revoked_at = now() where id = p_invitation and accepted_at is null and revoked_at is null;
  if found then perform private.audit(pid, 'member.invitation_revoked', 'invitation', p_invitation::text); end if;
end $$;

create or replace function public.my_invitations() returns table (id uuid, pharmacy_name text, role public.member_role, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, p.name, i.role, i.expires_at from public.member_invitations i join public.pharmacies p on p.id = i.pharmacy_id
  where i.email = private.my_confirmed_email() and i.accepted_at is null and i.revoked_at is null and i.expires_at > now();
$$;

create or replace function public.accept_invitation(p_invitation uuid) returns uuid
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

create or replace function public.list_team(p_pharmacy uuid) returns table (user_id uuid, email text, role public.member_role, is_active boolean)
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

-- Netwayaj ansyen lis la yon SÈL fwa: anvan kolòn is_other la genyen okenn "Lòt zòn".
alter table public.cities add column if not exists is_other boolean not null default false;
create unique index if not exists one_other_zone_per_department on public.cities (department) where is_other;
alter table public.pharmacies add column if not exists locality text check (length(btrim(locality)) between 2 and 80);

do $$ begin
  if not exists (select 1 from public.cities where is_other) then
    delete from public.cities c where not exists (select 1 from public.pharmacies p where p.city_id = c.id);
  end if;
end $$;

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
create or replace function private.check_locality() returns trigger language plpgsql security definer set search_path = '' as $$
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
create or replace trigger pharmacies_b_locality before insert or update of city_id, locality on public.pharmacies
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

drop function if exists public.create_pharmacy(text, bigint);
create or replace function public.create_pharmacy(p_name text, p_city_id bigint, p_locality text default null) returns uuid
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

create or replace function public.am_i_admin() returns boolean
language sql stable security definer set search_path = '' as $$ select private.is_platform_admin(); $$;

create or replace function private.require_admin() returns void language plpgsql stable set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Sèlman admin BN' using errcode = '42501'; end if;
end $$;
revoke all on function private.require_admin() from public;

-- p_filter: all | pending (tann verifikasyon) | expiring (peman fini nan 7 jou, oswa nan peryòd gras)
create or replace function public.admin_list_pharmacies(p_filter text default 'all', p_search text default '', p_offset int default 0)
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

create or replace function public.admin_payments(p_pharmacy uuid)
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
create or replace function public.admin_quote_payment(p_pharmacy uuid, p_plan_code text, p_cycle text, p_amount_minor bigint,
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

-- ===== migrations/0006_inventory.sql =====
-- Faz 4: katalòg ak stock.
--  * Chak famasi gen pwòp katalòg li. Kantite yo toujou an "inite baz" (pi piti inite a).
--  * Kantite yon lo chanje SÈLMAN ak yon liy nan jounal mouvman an (ajoute sèlman).
--  * Pri acha yo nan yon tablo apa: sèlman wòl ki gen "costs.view" ka wè yo.
--  * Tout ekriti pase nan fonksyon ki verifye wòl la, plan an, ak famasi a.

insert into public.role_permissions (role, permission)
select r.role::public.member_role, p from (values
  ('owner','costs.view,stock.regulated'), ('manager','costs.view,stock.regulated'),
  ('pharmacist','stock.regulated'), ('purchaser','costs.view')
) r(role, list), unnest(string_to_array(r.list, ',')) p
on conflict do nothing;

create table if not exists public.products (
  pharmacy_id uuid not null references public.pharmacies(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 160),
  generic_name text check (length(generic_name) <= 160),
  brand text check (length(brand) <= 120),
  category text not null default 'other' check (category in ('pain','antibiotic','vitamin','digestive','care','other')),
  description text check (length(description) <= 1000),
  storage_info text check (length(storage_info) <= 300),
  base_unit text not null check (length(btrim(base_unit)) between 1 and 30),
  currency public.currency_code not null default 'HTG',
  min_stock bigint not null default 0 check (min_stock between 0 and 1000000000),
  is_regulated boolean not null default false,
  tracks_expiry boolean not null default true,
  status text not null default 'active' check (status in ('active','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (pharmacy_id, id),
  unique (id)
);

create table if not exists public.product_units (
  pharmacy_id uuid not null,
  product_id uuid not null,
  level text not null check (level in ('base','blister','box')),
  factor int not null check (factor between 1 and 100000),
  price_minor bigint check (price_minor between 0 and 100000000000),
  barcode text check (barcode ~ '^[A-Za-z0-9._-]{3,64}$'),
  primary key (pharmacy_id, product_id, level),
  foreign key (pharmacy_id, product_id) references public.products (pharmacy_id, id),
  check ((level = 'base') = (factor = 1))
);
create unique index if not exists unit_barcode_per_pharmacy on public.product_units (pharmacy_id, barcode) where barcode is not null;

create table if not exists public.lots (
  pharmacy_id uuid not null,
  id uuid not null default gen_random_uuid(),
  product_id uuid not null,
  lot_number text check (length(btrim(lot_number)) between 1 and 60),
  expiry_date date,
  on_hand bigint not null default 0 check (on_hand between 0 and 1000000000000),
  created_at timestamptz not null default now(),
  primary key (pharmacy_id, id),
  unique (pharmacy_id, product_id, id),
  constraint lots_number_per_product unique nulls not distinct (pharmacy_id, product_id, lot_number),
  foreign key (pharmacy_id, product_id) references public.products (pharmacy_id, id)
);
create index if not exists lots_expiry_idx on public.lots (pharmacy_id, expiry_date) where on_hand > 0;

create table if not exists public.stock_movements (
  id bigint generated always as identity primary key,
  pharmacy_id uuid not null,
  product_id uuid not null,
  lot_id uuid not null,
  op_id uuid not null,
  kind text not null check (kind in ('in','out','adjust','count')),
  delta bigint not null check (delta <> 0),
  unit_level text not null check (unit_level in ('base','blister','box')),
  unit_factor int not null check (unit_factor > 0),
  reason text check (reason in ('damaged','expired','loss','supplier_return','other')),
  note text check (length(note) <= 500),
  supplier_name text check (length(supplier_name) <= 160),
  actor_id uuid not null,
  created_at timestamptz not null default now(),
  unique (pharmacy_id, id),
  unique (pharmacy_id, op_id, lot_id),
  foreign key (pharmacy_id, product_id, lot_id) references public.lots (pharmacy_id, product_id, id)
);
create index if not exists movements_product_idx on public.stock_movements (pharmacy_id, product_id, id desc);
create index if not exists movements_lot_idx on public.stock_movements (pharmacy_id, product_id, lot_id);

create table if not exists public.stock_receipt_costs (
  pharmacy_id uuid not null,
  movement_id bigint not null,
  lot_id uuid not null,
  cost_minor bigint not null check (cost_minor between 0 and 100000000000),   -- pri TOTAL antre a
  quantity bigint not null check (quantity > 0),
  currency public.currency_code not null,
  primary key (pharmacy_id, movement_id),
  foreign key (pharmacy_id, movement_id) references public.stock_movements (pharmacy_id, id),
  foreign key (pharmacy_id, lot_id) references public.lots (pharmacy_id, id)
);
create index if not exists receipt_costs_lot_idx on public.stock_receipt_costs (pharmacy_id, lot_id);

create or replace trigger movements_append_only before update or delete on public.stock_movements for each row execute function private.forbid_change();
create or replace trigger movements_no_truncate before truncate on public.stock_movements for each statement execute function private.forbid_change();
create or replace trigger receipt_costs_append_only before update or delete on public.stock_receipt_costs for each row execute function private.forbid_change();
create or replace trigger receipt_costs_no_truncate before truncate on public.stock_receipt_costs for each statement execute function private.forbid_change();

create or replace function private.apply_movement() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.lots set on_hand = on_hand + new.delta where pharmacy_id = new.pharmacy_id and id = new.lot_id and on_hand + new.delta >= 0;
  if not found then raise exception 'BN:stock_insufficient' using errcode = 'P0001'; end if;
  return new;
end $$;
create or replace trigger movements_apply after insert on public.stock_movements for each row execute function private.apply_movement();

-- Anrejistreman demann yo: menm op_id la pa janm aplike de fwa.
create table if not exists private.stock_ops (
  pharmacy_id uuid not null references public.pharmacies(id) on delete restrict,
  op_id uuid not null,
  fingerprint text not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (pharmacy_id, op_id)
);

create table if not exists public.count_sessions (
  pharmacy_id uuid not null references public.pharmacies(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  status text not null default 'open' check (status in ('open','approved','cancelled')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  closed_by uuid,
  closed_at timestamptz,
  primary key (pharmacy_id, id)
);
create unique index if not exists one_open_count on public.count_sessions (pharmacy_id) where status = 'open';

create table if not exists public.count_lines (
  pharmacy_id uuid not null,
  session_id uuid not null,
  lot_id uuid not null,
  counted bigint not null check (counted between 0 and 1000000000),
  expected bigint not null,             -- sa sistèm nan te genyen LÈ yo konte a
  counted_by uuid not null,
  counted_at timestamptz not null default now(),
  move_mark bigint not null default 0,   -- dènye mouvman lo a lè yo t ap konte l
  primary key (pharmacy_id, session_id, lot_id),
  foreign key (pharmacy_id, session_id) references public.count_sessions (pharmacy_id, id),
  foreign key (pharmacy_id, lot_id) references public.lots (pharmacy_id, id)
);
create index if not exists count_lines_lot_idx on public.count_lines (pharmacy_id, lot_id);

-- De pwodwi AKTIF pa ka gen menm non (menm lè de moun ap travay an menm tan, oswa lè yo chanje non).
create unique index if not exists products_name_per_pharmacy on public.products (pharmacy_id, lower(btrim(name))) where status = 'active';

-- Èske lo a resevwa yon koreksyon APRE yo te konte l? Si wi, apwouve diferans lan t ap korije de fwa.
create or replace function private.count_conflict(p_pharmacy uuid, p_lot uuid, p_mark bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.stock_movements m where m.pharmacy_id = p_pharmacy and m.lot_id = p_lot and m.id > p_mark
    and (m.kind in ('adjust','count') or m.reason = 'loss'))
$$;
revoke all on function private.count_conflict(uuid,uuid,bigint) from public, anon, authenticated;

-- ---------- Privilèj: lekti sèlman, selon wòl ----------
revoke all on public.products, public.product_units, public.lots, public.stock_movements, public.stock_receipt_costs,
  public.count_sessions, public.count_lines from public, anon, authenticated;
revoke all on sequence public.stock_movements_id_seq from anon, authenticated;
revoke all on private.stock_ops from public, anon, authenticated;
-- count_lines: pa gen lekti dirèk. NB: envantè a "avèg" sou ekran konte a sèlman; yon moun ki gen
-- dwa stock.view toujou ka wè kantite stock la sou lòt paj yo (li bezwen sa pou travay li).
grant select on public.products, public.product_units, public.lots, public.stock_movements, public.stock_receipt_costs,
  public.count_sessions to authenticated;
alter table public.products enable row level security;
alter table public.product_units enable row level security;
alter table public.lots enable row level security;
alter table public.stock_movements enable row level security;
alter table public.stock_receipt_costs enable row level security;
alter table public.count_sessions enable row level security;
alter table public.count_lines enable row level security;
alter table private.stock_ops enable row level security;

drop policy if exists products_read on public.products;
create policy products_read on public.products for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('catalog.view'))::uuid[]));
drop policy if exists units_read on public.product_units;
create policy units_read on public.product_units for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('catalog.view'))::uuid[]));
drop policy if exists lots_read on public.lots;
create policy lots_read on public.lots for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('stock.view'))::uuid[]));
drop policy if exists movements_read on public.stock_movements;
create policy movements_read on public.stock_movements for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('stock.view'))::uuid[]));
drop policy if exists receipt_costs_read on public.stock_receipt_costs;
create policy receipt_costs_read on public.stock_receipt_costs for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('costs.view'))::uuid[]));
drop policy if exists count_sessions_read on public.count_sessions;
create policy count_sessions_read on public.count_sessions for select to authenticated
  using (pharmacy_id = any ((select private.my_pharmacies('stock.view'))::uuid[]));

-- ---------- Fonksyon entèn ----------
create or replace function private.haiti_today() returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Port-au-Prince')::date;
$$;
create or replace function private.require_write(p uuid, perm text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.has_permission(p, perm) then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  if not private.can_write(p) then raise exception 'BN:read_only' using errcode = 'P0001'; end if;
end $$;
create or replace function private.require_regulated(p uuid, regulated boolean) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if regulated and not private.has_permission(p, 'stock.regulated') then raise exception 'BN:regulated' using errcode = '42501'; end if;
end $$;
create or replace function private.text_or_null(v text) returns text language sql immutable set search_path = '' as $$
  select nullif(btrim(v), '');
$$;

-- Kreye oswa modifye yon pwodwi ak tout inite li yo, an yon sèl tranzaksyon.
create or replace function private.write_product(p_pharmacy uuid, x jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pid uuid := (x ->> 'id')::uuid; old public.products%rowtype; used boolean := false; u jsonb;
  regulated boolean := coalesce((x ->> 'is_regulated')::boolean, false);
  tracks boolean := coalesce((x ->> 'tracks_expiry')::boolean, true);
begin
  if pid is not null then
    select * into old from public.products where pharmacy_id = p_pharmacy and id = pid for update;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    -- de moun pa ka ekraze chanjman youn lòt san yo pa konnen
    if old.updated_at is distinct from (x ->> 'updated_at')::timestamptz then raise exception 'BN:stale' using errcode = 'P0001'; end if;
    used := exists (select 1 from public.stock_movements where pharmacy_id = p_pharmacy and product_id = pid);
    if used and (old.base_unit <> btrim(x ->> 'base_unit') or old.tracks_expiry <> tracks) then
      raise exception 'BN:unit_locked' using errcode = 'P0001';
    end if;
  end if;
  perform private.require_regulated(p_pharmacy, regulated or coalesce(old.is_regulated, false));
  if jsonb_typeof(x -> 'units') is distinct from 'array'
     or (select count(*) from jsonb_array_elements(x -> 'units') e where e ->> 'level' = 'base') <> 1 then
    raise exception 'BN:invalid_units' using errcode = '22023';
  end if;
  if pid is null then
    insert into public.products (pharmacy_id, name, generic_name, brand, category, description, storage_info, base_unit, currency,
      min_stock, is_regulated, tracks_expiry)
    values (p_pharmacy, btrim(x ->> 'name'), private.text_or_null(x ->> 'generic_name'), private.text_or_null(x ->> 'brand'),
      coalesce(x ->> 'category', 'other'), private.text_or_null(x ->> 'description'), private.text_or_null(x ->> 'storage_info'),
      btrim(x ->> 'base_unit'), coalesce(x ->> 'currency', 'HTG')::public.currency_code, coalesce((x ->> 'min_stock')::bigint, 0),
      regulated, tracks)
    returning id into pid;
  else
    update public.products set name = btrim(x ->> 'name'), generic_name = private.text_or_null(x ->> 'generic_name'),
      brand = private.text_or_null(x ->> 'brand'), category = coalesce(x ->> 'category', 'other'),
      description = private.text_or_null(x ->> 'description'), storage_info = private.text_or_null(x ->> 'storage_info'),
      base_unit = btrim(x ->> 'base_unit'), currency = coalesce(x ->> 'currency', 'HTG')::public.currency_code,
      min_stock = coalesce((x ->> 'min_stock')::bigint, 0), is_regulated = regulated, tracks_expiry = tracks,
      status = coalesce(x ->> 'status', 'active'), updated_at = clock_timestamp()
    where pharmacy_id = p_pharmacy and id = pid;
    delete from public.product_units where pharmacy_id = p_pharmacy and product_id = pid;
  end if;
  for u in select * from jsonb_array_elements(x -> 'units') loop
    insert into public.product_units (pharmacy_id, product_id, level, factor, price_minor, barcode)
    values (p_pharmacy, pid, u ->> 'level', (u ->> 'factor')::int, (u ->> 'price_minor')::bigint, private.text_or_null(u ->> 'barcode'));
  end loop;
  perform private.audit(p_pharmacy, case when old.id is null then 'product.created' else 'product.updated' end, 'product', pid::text,
    jsonb_build_object('before', case when old.id is null then null else to_jsonb(old) end, 'after', x - 'updated_at'));
  return pid;
end $$;

-- Antre stock (san verifikasyon dwa: se fonksyon piblik ki rele l yo ki fè sa anvan)
create or replace function private.write_stock_in(p_pharmacy uuid, p_op uuid, x jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare pr record; un record; lot record; qty bigint; base_qty bigint; mid bigint; cost bigint := (x ->> 'cost_minor')::bigint;
  num text := private.text_or_null(x ->> 'lot_number'); exp date := (x ->> 'expiry')::date; cur public.currency_code;
begin
  select * into pr from public.products where pharmacy_id = p_pharmacy and id = (x ->> 'product_id')::uuid for share;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if pr.status <> 'active' then raise exception 'BN:archived' using errcode = 'P0001'; end if;
  perform private.require_regulated(p_pharmacy, pr.is_regulated);
  select * into un from public.product_units where pharmacy_id = p_pharmacy and product_id = pr.id and level = coalesce(x ->> 'level', 'base');
  if not found then raise exception 'BN:invalid_units' using errcode = '22023'; end if;
  qty := (x ->> 'quantity')::bigint;
  if qty is null or qty < 1 or qty > 1000000 then raise exception 'BN:invalid_quantity' using errcode = '22023'; end if;
  base_qty := qty * un.factor;
  if pr.tracks_expiry then
    if num is null or exp is null then raise exception 'BN:lot_required' using errcode = '22023'; end if;
    if exp < private.haiti_today() then raise exception 'BN:already_expired' using errcode = 'P0001'; end if;
  else exp := null;
  end if;
  insert into public.lots (pharmacy_id, product_id, lot_number, expiry_date) values (p_pharmacy, pr.id, num, exp)
  on conflict on constraint lots_number_per_product do nothing;
  select * into lot from public.lots where pharmacy_id = p_pharmacy and product_id = pr.id and lot_number is not distinct from num for update;
  if lot.expiry_date is distinct from exp then raise exception 'BN:lot_expiry_mismatch' using errcode = 'P0001'; end if;
  insert into public.stock_movements (pharmacy_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, note, supplier_name, actor_id)
  values (p_pharmacy, pr.id, lot.id, p_op, 'in', base_qty, un.level, un.factor,
    private.text_or_null(x ->> 'note'), private.text_or_null(x ->> 'supplier'), auth.uid())
  returning id into mid;
  if cost is not null then
    if not private.has_permission(p_pharmacy, 'costs.view') then raise exception 'BN:costs_forbidden' using errcode = '42501'; end if;
    cur := coalesce(x ->> 'cost_currency', 'HTG')::public.currency_code;
    if exists (select 1 from public.stock_receipt_costs where pharmacy_id = p_pharmacy and lot_id = lot.id and currency <> cur) then
      raise exception 'BN:cost_currency_mismatch' using errcode = 'P0001';
    end if;
    insert into public.stock_receipt_costs (pharmacy_id, movement_id, lot_id, cost_minor, quantity, currency)
    values (p_pharmacy, mid, lot.id, cost, base_qty, cur);
  end if;
  return mid;
end $$;

-- Retounen ansyen rezilta a si menm demann lan te deja pase.
create or replace function private.replay(p_pharmacy uuid, p_op uuid, p_request jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare prior record;
begin
  if p_op is null then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_pharmacy::text || p_op::text, 0));
  select * into prior from private.stock_ops where pharmacy_id = p_pharmacy and op_id = p_op;
  if not found then return null; end if;
  if prior.fingerprint <> md5(p_request::text) then raise exception 'BN:operation_conflict' using errcode = 'P0001'; end if;
  return prior.result;
end $$;
create or replace function private.remember(p_pharmacy uuid, p_op uuid, p_request jsonb, p_result jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  insert into private.stock_ops (pharmacy_id, op_id, fingerprint, result) values (p_pharmacy, p_op, md5(p_request::text), p_result)
  returning result;
$$;

-- ---------- RPC ----------
create or replace function public.save_product(p_pharmacy uuid, p_product jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_write(p_pharmacy, 'catalog.edit');
  -- Si entènèt la koupe epi yo voye menm kreyasyon an ankò, li pa dwe fè yon doub.
  if (p_product ->> 'id') is null then
    perform pg_advisory_xact_lock(hashtextextended('product:' || p_pharmacy::text, 0));
    if exists (select 1 from public.products p where p.pharmacy_id = p_pharmacy and p.status = 'active' and lower(btrim(p.name)) = lower(btrim(p_product ->> 'name'))) then
      raise exception 'BN:duplicate_name' using errcode = 'P0001';
    end if;
  end if;
  return private.write_product(p_pharmacy, p_product);
end $$;

create or replace function public.stock_in(p_pharmacy uuid, p_op uuid, p_entry jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k', 'in', 'x', p_entry); done jsonb;
begin
  perform private.require_write(p_pharmacy, 'stock.move');
  done := private.replay(p_pharmacy, p_op, request);
  if done is not null then return done; end if;
  return private.remember(p_pharmacy, p_op, request, jsonb_build_object('movement_id', private.write_stock_in(p_pharmacy, p_op, p_entry)));
end $$;

-- Sòti ki PA yon vant (vant yo se Faz 5).
create or replace function public.stock_out(p_pharmacy uuid, p_op uuid, p_lot uuid, p_level text, p_quantity bigint, p_reason text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','out','lot',p_lot,'level',p_level,'q',p_quantity,'reason',p_reason,'note',p_note);
  done jsonb; l record; un record; mid bigint;
begin
  perform private.require_write(p_pharmacy, 'stock.move');
  done := private.replay(p_pharmacy, p_op, request);
  if done is not null then return done; end if;
  select lt.*, pr.is_regulated into l from public.lots lt join public.products pr on pr.pharmacy_id = lt.pharmacy_id and pr.id = lt.product_id
    where lt.pharmacy_id = p_pharmacy and lt.id = p_lot for update of lt;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.require_regulated(p_pharmacy, l.is_regulated);
  select * into un from public.product_units where pharmacy_id = p_pharmacy and product_id = l.product_id and level = p_level;
  if not found then raise exception 'BN:invalid_units' using errcode = '22023'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000000 then raise exception 'BN:invalid_quantity' using errcode = '22023'; end if;
  if p_reason is null then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  if p_reason in ('loss','other') and private.text_or_null(p_note) is null then raise exception 'BN:note_required' using errcode = '22023'; end if;
  insert into public.stock_movements (pharmacy_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, reason, note, actor_id)
  values (p_pharmacy, l.product_id, p_lot, p_op, 'out', -(p_quantity * un.factor), un.level, un.factor, p_reason, private.text_or_null(p_note), auth.uid())
  returning id into mid;
  return private.remember(p_pharmacy, p_op, request, jsonb_build_object('movement_id', mid));
end $$;

-- Ajisteman: moun nan di ki kantite li te wè a (p_expected). Si li chanje antretan, nou refize.
create or replace function public.stock_adjust(p_pharmacy uuid, p_op uuid, p_lot uuid, p_expected bigint, p_new bigint, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','adjust','lot',p_lot,'from',p_expected,'to',p_new,'note',p_note);
  done jsonb; l record; mid bigint;
begin
  perform private.require_write(p_pharmacy, 'stock.adjust.approve');
  done := private.replay(p_pharmacy, p_op, request);
  if done is not null then return done; end if;
  select lt.*, pr.is_regulated into l from public.lots lt join public.products pr on pr.pharmacy_id = lt.pharmacy_id and pr.id = lt.product_id
    where lt.pharmacy_id = p_pharmacy and lt.id = p_lot for update of lt;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.require_regulated(p_pharmacy, l.is_regulated);
  if l.on_hand is distinct from p_expected then raise exception 'BN:stale' using errcode = 'P0001'; end if;
  if p_new is null or p_new < 0 or p_new > 1000000000 or p_new = p_expected then raise exception 'BN:invalid_quantity' using errcode = '22023'; end if;
  if private.text_or_null(p_note) is null then raise exception 'BN:note_required' using errcode = '22023'; end if;
  insert into public.stock_movements (pharmacy_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, note, actor_id)
  values (p_pharmacy, l.product_id, p_lot, p_op, 'adjust', p_new - p_expected, 'base', 1, btrim(p_note), auth.uid())
  returning id into mid;
  return private.remember(p_pharmacy, p_op, request, jsonb_build_object('movement_id', mid));
end $$;

-- Enpòtasyon: tout pase oswa anyen pa pase. Maksimòm 500 liy.
create or replace function public.import_products(p_pharmacy uuid, p_op uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','import','rows',p_rows); done jsonb; r jsonb; i int := 0; pid uuid; entries int := 0;
  msg text; code text;
begin
  perform private.require_write(p_pharmacy, 'catalog.edit');
  done := private.replay(p_pharmacy, p_op, request);
  if done is not null then return done; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception 'BN:import_size' using errcode = '22023';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    begin
      if exists (select 1 from public.products p where p.pharmacy_id = p_pharmacy and p.status = 'active' and lower(btrim(p.name)) = lower(btrim(r -> 'product' ->> 'name'))) then
        raise exception 'BN:duplicate_name' using errcode = 'P0001';
      end if;
      pid := private.write_product(p_pharmacy, (r -> 'product') - 'id');
      if jsonb_typeof(r -> 'entry') = 'object' then
        if not private.has_permission(p_pharmacy, 'stock.move') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
        entries := entries + 1;
        -- yon op_id apa pou chak liy, ki sòti nan op_id enpòtasyon an
        perform private.write_stock_in(p_pharmacy, md5(p_op::text || ':' || i)::uuid, (r -> 'entry') || jsonb_build_object('product_id', pid));
      end if;
    exception when others then
      get stacked diagnostics msg = message_text, code = returned_sqlstate;
      raise exception 'BN:row:%:%', i, msg using errcode = code;
    end;
  end loop;
  perform private.audit(p_pharmacy, 'catalog.import', 'import', p_op::text, jsonb_build_object('products', i, 'entries', entries));
  return private.remember(p_pharmacy, p_op, request, jsonb_build_object('products', i, 'entries', entries));
end $$;

create or replace function public.count_start(p_pharmacy uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  perform private.require_write(p_pharmacy, 'stock.move');
  perform pg_advisory_xact_lock(hashtextextended(p_pharmacy::text || 'count', 0));
  select id into sid from public.count_sessions where pharmacy_id = p_pharmacy and status = 'open';
  if sid is null then
    insert into public.count_sessions (pharmacy_id, created_by) values (p_pharmacy, auth.uid()) returning id into sid;
    perform private.audit(p_pharmacy, 'count.started', 'count', sid::text);
  end if;
  return sid;
end $$;

create or replace function public.count_set(p_pharmacy uuid, p_session uuid, p_lot uuid, p_counted bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare l record;
begin
  perform private.require_write(p_pharmacy, 'stock.move');
  perform 1 from public.count_sessions where pharmacy_id = p_pharmacy and id = p_session and status = 'open' for share;
  if not found then raise exception 'BN:count_closed' using errcode = 'P0001'; end if;
  select lt.on_hand, pr.is_regulated into l from public.lots lt join public.products pr on pr.pharmacy_id = lt.pharmacy_id and pr.id = lt.product_id
    where lt.pharmacy_id = p_pharmacy and lt.id = p_lot for share of lt;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.require_regulated(p_pharmacy, l.is_regulated);
  if p_counted is null then
    delete from public.count_lines where pharmacy_id = p_pharmacy and session_id = p_session and lot_id = p_lot;
    return;
  end if;
  insert into public.count_lines as cl (pharmacy_id, session_id, lot_id, counted, expected, counted_by, move_mark)
  values (p_pharmacy, p_session, p_lot, p_counted, l.on_hand, auth.uid(),
    coalesce((select max(m.id) from public.stock_movements m where m.pharmacy_id = p_pharmacy and m.lot_id = p_lot), 0))
  on conflict (pharmacy_id, session_id, lot_id) do update set counted = excluded.counted, expected = excluded.expected,
    counted_by = excluded.counted_by, counted_at = now(), move_mark = excluded.move_mark
  -- Re-voye menm kantite a (rezo ki repete) pa dwe chanje foto kantite sistèm nan.
  where cl.counted is distinct from excluded.counted;
end $$;

-- Apwobasyon aplike DIFERANS ki te wè lè yo t ap konte a, konsa mouvman ki fèt apre yo pa efase.
create or replace function public.count_close(p_pharmacy uuid, p_session uuid, p_approve boolean) returns int
language plpgsql security definer set search_path = '' as $$
declare s record; line record; changed int := 0;
  approval uuid := gen_random_uuid();   -- sèvè a chwazi l: okenn itilizatè pa ka pran l davans
begin
  perform private.require_write(p_pharmacy, 'stock.move');
  select * into s from public.count_sessions where pharmacy_id = p_pharmacy and id = p_session for update;
  if not found or s.status <> 'open' then raise exception 'BN:count_closed' using errcode = 'P0001'; end if;
  if (p_approve or s.created_by <> auth.uid()) and not private.has_permission(p_pharmacy, 'stock.adjust.approve') then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  if p_approve then
    for line in
      select cl.lot_id, cl.counted - cl.expected as diff, cl.move_mark, lt.product_id, pr.is_regulated
      from public.count_lines cl
      join public.lots lt on lt.pharmacy_id = cl.pharmacy_id and lt.id = cl.lot_id
      join public.products pr on pr.pharmacy_id = lt.pharmacy_id and pr.id = lt.product_id
      where cl.pharmacy_id = p_pharmacy and cl.session_id = p_session and cl.counted <> cl.expected
      order by cl.lot_id
    loop
      perform private.require_regulated(p_pharmacy, line.is_regulated);
      perform 1 from public.lots where pharmacy_id = p_pharmacy and id = line.lot_id for update;
      if private.count_conflict(p_pharmacy, line.lot_id, line.move_mark) then
        raise exception 'BN:count_conflict' using errcode = 'P0001';
      end if;
      insert into public.stock_movements (pharmacy_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, note, actor_id)
      values (p_pharmacy, line.product_id, line.lot_id, approval, 'count', line.diff, 'base', 1, 'Envantè fizik', auth.uid());
      changed := changed + 1;
    end loop;
  end if;
  update public.count_sessions set status = case when p_approve then 'approved' else 'cancelled' end, closed_by = auth.uid(), closed_at = now()
    where pharmacy_id = p_pharmacy and id = p_session;
  perform private.audit(p_pharmacy, case when p_approve then 'count.approved' else 'count.cancelled' end, 'count', p_session::text,
    jsonb_build_object('changed_lots', changed));
  return changed;
end $$;

-- Tout katalòg la an yon sèl repons jsonb (pa gen limit 1000 liy), pou ekran an ak kopi lekti lokal la.
create or replace function public.inventory_snapshot(p_pharmacy uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare costs boolean; approver boolean;
begin
  if not private.has_permission(p_pharmacy, 'catalog.view') or not private.has_permission(p_pharmacy, 'stock.view') then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  costs := private.has_permission(p_pharmacy, 'costs.view');
  approver := private.has_permission(p_pharmacy, 'stock.adjust.approve');
  return jsonb_build_object(
    'today', private.haiti_today(),
    'products', coalesce((
      select jsonb_agg((to_jsonb(p) - 'pharmacy_id' - 'created_at') || jsonb_build_object(
        'units', coalesce(u.list, '[]'::jsonb), 'lots', coalesce(l.list, '[]'::jsonb)) order by lower(p.name), p.id)
      from public.products p
      left join (select product_id, jsonb_agg(jsonb_build_object('level', level, 'factor', factor, 'price_minor', price_minor, 'barcode', barcode) order by factor) list
                 from public.product_units where pharmacy_id = p_pharmacy group by product_id) u on u.product_id = p.id
      left join (select lt.product_id, jsonb_agg(jsonb_build_object('id', lt.id, 'lot_number', lt.lot_number, 'expiry', lt.expiry_date, 'on_hand', lt.on_hand,
                    'cost', case when costs and c.quantity is not null then jsonb_build_object('cost_minor', c.cost_minor, 'quantity', c.quantity, 'currency', c.currency) end)
                    order by lt.expiry_date nulls last, lt.created_at, lt.id) list
                 from public.lots lt
                 left join (select lot_id, currency, sum(cost_minor)::bigint cost_minor, sum(quantity)::bigint quantity
                            from public.stock_receipt_costs where costs and pharmacy_id = p_pharmacy group by lot_id, currency) c on c.lot_id = lt.id
                 where lt.pharmacy_id = p_pharmacy group by lt.product_id) l on l.product_id = p.id
      where p.pharmacy_id = p_pharmacy), '[]'::jsonb),
    'count', (
      select jsonb_build_object('id', s.id, 'created_at', s.created_at, 'mine', s.created_by = auth.uid(), 'lines', coalesce((
          select jsonb_agg(jsonb_build_object('lot_id', cl.lot_id, 'counted', cl.counted)
            || case when approver then jsonb_build_object('expected', cl.expected,
                 'conflict', cl.counted <> cl.expected and private.count_conflict(p_pharmacy, cl.lot_id, cl.move_mark)) else '{}'::jsonb end)
          from public.count_lines cl where cl.pharmacy_id = p_pharmacy and cl.session_id = s.id), '[]'::jsonb))
      from public.count_sessions s where s.pharmacy_id = p_pharmacy and s.status = 'open'));
end $$;

create or replace function public.stock_history(p_pharmacy uuid, p_product uuid, p_before bigint default null)
returns table (id bigint, kind text, delta bigint, unit_level text, unit_factor int, reason text, note text, supplier_name text,
  lot_number text, actor_email text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare who boolean;
begin
  if not private.has_permission(p_pharmacy, 'stock.view') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  who := private.has_permission(p_pharmacy, 'audit.view');
  return query select m.id, m.kind, m.delta, m.unit_level, m.unit_factor, m.reason, m.note, m.supplier_name, l.lot_number,
      case when who then u.email::text end, m.created_at
    from public.stock_movements m
    join public.lots l on l.pharmacy_id = m.pharmacy_id and l.id = m.lot_id
    left join auth.users u on u.id = m.actor_id
    where m.pharmacy_id = p_pharmacy and m.product_id = p_product and (p_before is null or m.id < p_before)
    order by m.id desc limit 30;
end $$;

revoke all on function private.apply_movement(), private.haiti_today(), private.require_write(uuid,text), private.require_regulated(uuid,boolean),
  private.text_or_null(text), private.write_product(uuid,jsonb), private.write_stock_in(uuid,uuid,jsonb), private.replay(uuid,uuid,jsonb),
  private.remember(uuid,uuid,jsonb,jsonb) from public, anon, authenticated;
revoke all on function public.save_product(uuid,jsonb), public.stock_in(uuid,uuid,jsonb), public.stock_out(uuid,uuid,uuid,text,bigint,text,text),
  public.stock_adjust(uuid,uuid,uuid,bigint,bigint,text), public.import_products(uuid,uuid,jsonb), public.count_start(uuid),
  public.count_set(uuid,uuid,uuid,bigint), public.count_close(uuid,uuid,boolean), public.inventory_snapshot(uuid),
  public.stock_history(uuid,uuid,bigint) from public, anon;
grant execute on function public.save_product(uuid,jsonb), public.stock_in(uuid,uuid,jsonb), public.stock_out(uuid,uuid,uuid,text,bigint,text,text),
  public.stock_adjust(uuid,uuid,uuid,bigint,bigint,text), public.import_products(uuid,uuid,jsonb), public.count_start(uuid),
  public.count_set(uuid,uuid,uuid,bigint), public.count_close(uuid,uuid,boolean), public.inventory_snapshot(uuid),
  public.stock_history(uuid,uuid,bigint) to authenticated;

commit;

notify pgrst, 'reload schema';
select 'BN Pharma pare' as rezilta,
  (select count(*) from public.cities) as komin_ak_zon,
  (select count(*) from public.plans) as plan,
  (select count(*) from public.pharmacies) as famasi;
