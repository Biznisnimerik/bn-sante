-- BN Santé: fondasyon plizyè famasi (multi-tenant).
-- Prensip:
--  * Tout aksè fèmen pa defo; nou louvri sèlman sa ki nesesè.
--  * Chak done prive gen establishment_id. RLS verifye l sou sèvè a.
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

create table if not exists public.establishments (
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
create index if not exists establishments_city_idx on public.establishments (city_id) where verification = 'verified' and network_opt_in;
create index if not exists establishments_creator_idx on public.establishments (created_by);

create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  name text not null check (length(btrim(name)) between 2 and 120),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (establishment_id, id),          -- pèmèt kle etranje ki pa ka travèse famasi
  unique (establishment_id, name)
);

create table if not exists public.memberships (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (establishment_id, user_id)
);
create index if not exists memberships_user_idx on public.memberships (user_id) where is_active;

create table if not exists public.role_permissions (
  role public.member_role not null,
  permission text not null,
  primary key (role, permission)
);
insert into public.role_permissions (role, permission)
select r.role::public.member_role, p from (values
 ('owner','establishment.manage,members.manage,billing.view,audit.view,catalog.view,catalog.edit,stock.view,stock.move,stock.adjust.approve,sales.create,sales.approve,cash.own,reports.finance,purchasing.manage,network.request,network.manage,scan.draft'),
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
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  branch_id uuid,
  label text not null check (length(btrim(label)) between 1 and 80),
  is_offline_register boolean not null default false,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (establishment_id, id),
  foreign key (establishment_id, branch_id) references public.branches (establishment_id, id)
);
create unique index if not exists one_offline_register_per_establishment on public.devices (establishment_id) where is_offline_register and revoked_at is null;
create index if not exists devices_branch_idx on public.devices (establishment_id, branch_id);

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
  establishment_id uuid not null references public.establishments(id) on delete restrict,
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
create index if not exists payments_establishment_idx on public.subscription_payments (establishment_id, recorded_at desc);
create index if not exists payments_plan_idx on public.subscription_payments (plan_id);

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_establishment_time_idx on public.audit_log (establishment_id, created_at desc, id desc);

create table if not exists private.platform_admins (user_id uuid primary key references auth.users(id) on delete cascade);

-- ---------- Fonksyon kontwòl aksè ----------
create or replace function private.is_member(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
    where m.establishment_id = p and m.user_id = (select auth.uid()) and m.is_active);
$$;
create or replace function private.has_permission(p uuid, perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
    join public.role_permissions rp on rp.role = m.role and rp.permission = perm
    where m.establishment_id = p and m.user_id = (select auth.uid()) and m.is_active);
$$;
-- Lis famasi itilizatè a: RLS evalye l yon sèl fwa pa rekèt (pa yon fwa pa liy).
create or replace function private.my_establishments(perm text default null) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.establishment_id), '{}') from public.memberships m
  where m.user_id = (select auth.uid()) and m.is_active
    and (perm is null or exists (select 1 from public.role_permissions rp where rp.role = m.role and rp.permission = perm));
$$;
create or replace function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.platform_admins a where a.user_id = (select auth.uid()));
$$;
create or replace function private.audit(p uuid, act text, ent text, ent_id text, info jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_log (establishment_id, actor_id, action, entity, entity_id, details)
  values (p, (select auth.uid()), act, ent, ent_id, info);
$$;

-- Jounal ak peman yo: yo ka ajoute sèlman, menm pa fonksyon sèvè yo.
create or replace function private.forbid_change() returns trigger language plpgsql set search_path = '' as $$
begin raise exception '% se yon tablo ajoute sèlman', tg_table_name using errcode = '42501'; end $$;
create or replace trigger audit_append_only before update or delete on public.audit_log for each row execute function private.forbid_change();
create or replace trigger audit_no_truncate before truncate on public.audit_log for each statement execute function private.forbid_change();
create or replace trigger payments_append_only before update or delete on public.subscription_payments for each row execute function private.forbid_change();
create or replace trigger payments_no_truncate before truncate on public.subscription_payments for each statement execute function private.forbid_change();

create or replace function private.touch_and_audit_establishment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  perform private.audit(new.id, 'establishment.updated', 'establishment', new.id::text,
    jsonb_build_object('before', to_jsonb(old) - 'updated_at', 'after', to_jsonb(new) - 'updated_at'));
  return new;
end $$;
create or replace trigger establishments_audit before update on public.establishments for each row execute function private.touch_and_audit_establishment();

-- Chanje vil retire verifikasyon an: sa pwoteje règ "menm vil" Rézo a.
create or replace function private.reverify_on_city_change() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.city_id is distinct from old.city_id then
    new.verification := 'pending'; new.network_opt_in := false;
  end if;
  return new;
end $$;
create or replace trigger establishments_a_reverify before update on public.establishments for each row execute function private.reverify_on_city_change();

-- ---------- Aksyon (RPC) ----------
create or replace function private.require_user() returns uuid language plpgsql stable set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'Ou dwe konekte' using errcode = '42501'; end if;
  return u;
end $$;

create or replace function public.create_establishment(p_name text, p_city_id bigint) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_user(); pid uuid;
begin
  -- limit kont abi: seri apèl yo pou menm itilizatè a
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  if (select count(*) from public.establishments where created_by = u) >= 5 then
    raise exception 'Limit kantite famasi rive' using errcode = 'P0001';
  end if;
  insert into public.establishments (name, city_id, created_by) values (btrim(p_name), p_city_id, u) returning id into pid;
  insert into public.memberships (establishment_id, user_id, role) values (pid, u, 'owner');
  insert into public.branches (establishment_id, name) values (pid, 'Prensipal');
  perform private.audit(pid, 'establishment.created', 'establishment', pid::text);
  return pid;
end $$;

create or replace function public.set_member(p_establishment uuid, p_user uuid, p_role public.member_role, p_active boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_user();
  -- bloke famasi a: de pwopriyetè pa ka retire youn lòt an menm tan
  perform 1 from public.establishments where id = p_establishment for no key update;
  if not private.has_permission(p_establishment, 'members.manage') then
    raise exception 'Ou pa gen dwa jere ekip la' using errcode = '42501';
  end if;
  if (p_role <> 'owner' or not p_active)
     and exists (select 1 from public.memberships where establishment_id = p_establishment and user_id = p_user and role = 'owner' and is_active)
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
  -- Ansyen kès la pèdi dwa a. Faz 8 dwe trete vant li ki poko senkronize.
  update public.devices set is_offline_register = false where establishment_id = p_establishment and is_offline_register;
  insert into public.devices (establishment_id, label, is_offline_register) values (p_establishment, btrim(p_label), true) returning id into did;
  perform private.audit(p_establishment, 'device.offline_register', 'device', did::text);
  return did;
end $$;

create or replace function public.admin_set_verification(p_establishment uuid, p_state public.verification_state) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Sèlman admin BN' using errcode = '42501'; end if;
  update public.establishments set verification = p_state,
    network_opt_in = case when p_state = 'verified' then network_opt_in else false end where id = p_establishment;
  if not found then raise exception 'Famasi a pa egziste' using errcode = 'P0002'; end if;
end $$;

-- ---------- Privilèj ----------
-- Supabase bay anon/authenticated anpil dwa pa defo: nou retire yo tout anvan.
revoke all on public.cities, public.establishments, public.branches, public.memberships, public.role_permissions,
  public.devices, public.plans, public.subscription_payments, public.audit_log
  from public, anon, authenticated;
revoke all on sequence public.cities_id_seq, public.audit_log_id_seq from anon, authenticated;
revoke all on function private.is_member(uuid), private.has_permission(uuid,text), private.my_establishments(text),
  private.is_platform_admin(), private.audit(uuid,text,text,text,jsonb), private.forbid_change(),
  private.touch_and_audit_establishment(), private.reverify_on_city_change(), private.require_user() from public;
grant execute on function private.is_member(uuid), private.has_permission(uuid,text), private.my_establishments(text),
  private.is_platform_admin() to authenticated;

revoke all on function public.create_establishment(text,bigint), public.set_member(uuid,uuid,public.member_role,boolean),
  public.set_offline_register(uuid,text), public.admin_set_verification(uuid,public.verification_state)
  from public, anon;
grant execute on function public.create_establishment(text,bigint), public.set_member(uuid,uuid,public.member_role,boolean),
  public.set_offline_register(uuid,text), public.admin_set_verification(uuid,public.verification_state)
  to authenticated;

grant select on public.cities, public.establishments, public.branches, public.memberships, public.role_permissions,
  public.devices, public.plans, public.subscription_payments, public.audit_log to authenticated;
-- Pwopriyetè a ka chanje sèlman kolòn sa yo; "verification" pa ladan.
grant update (name, city_id, address, phone, network_opt_in) on public.establishments to authenticated;
grant insert (establishment_id, name) on public.branches to authenticated;
grant update (name, is_active) on public.branches to authenticated;

alter table public.cities enable row level security;
alter table public.establishments enable row level security;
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

drop policy if exists establishments_read on public.establishments;
create policy establishments_read on public.establishments for select to authenticated
  using (id = any ((select private.my_establishments())::uuid[]) or (select private.is_platform_admin()));
drop policy if exists establishments_update on public.establishments;
create policy establishments_update on public.establishments for update to authenticated
  using (id = any ((select private.my_establishments('establishment.manage'))::uuid[]))
  with check (id = any ((select private.my_establishments('establishment.manage'))::uuid[])
    and (not network_opt_in or verification = 'verified'));

drop policy if exists branches_read on public.branches;
create policy branches_read on public.branches for select to authenticated
  using (establishment_id = any ((select private.my_establishments())::uuid[]));
drop policy if exists branches_insert on public.branches;
create policy branches_insert on public.branches for insert to authenticated
  with check (establishment_id = any ((select private.my_establishments('establishment.manage'))::uuid[]));
drop policy if exists branches_update on public.branches;
create policy branches_update on public.branches for update to authenticated
  using (establishment_id = any ((select private.my_establishments('establishment.manage'))::uuid[]))
  with check (establishment_id = any ((select private.my_establishments('establishment.manage'))::uuid[]));

drop policy if exists memberships_read on public.memberships;
create policy memberships_read on public.memberships for select to authenticated
  using ((user_id = (select auth.uid()) and is_active)
    or establishment_id = any ((select private.my_establishments('members.manage'))::uuid[]));
drop policy if exists devices_read on public.devices;
create policy devices_read on public.devices for select to authenticated
  using (establishment_id = any ((select private.my_establishments())::uuid[]));
drop policy if exists payments_read on public.subscription_payments;
create policy payments_read on public.subscription_payments for select to authenticated
  using (establishment_id = any ((select private.my_establishments('billing.view'))::uuid[]) or (select private.is_platform_admin()));
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated
  using (establishment_id = any ((select private.my_establishments('audit.view'))::uuid[]));
