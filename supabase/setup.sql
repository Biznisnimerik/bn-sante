-- BN Santé: enstalasyon AK mizajou. Ou ka kouri fichye sa a plizyè fwa.
-- Toujou kouri fichye sa a nèt (pa yon migrasyon pou kont li). Si gen yon erè, anyen pa anrejistre
-- (sof nouvo valè enum yo, ki pa chanje okenn done).

-- ===== enums.sql =====
-- Valè enum ki ajoute apre premye enstalasyon an. Postgres pa kite yon nouvo valè sèvi nan menm tranzaksyon
-- kote li ajoute a: setup.sql kouri fichye sa a ANVAN "begin" epi li fè "commit" touswit apre.
-- Sou yon baz vid, tip la poko egziste: 0001 kreye l deja ak tout valè yo.
do $enums$ begin
  -- sèlman si se tip BN Santé a (li gen 'pharmacist'): nou pa manyen tip yon lòt app
  if to_regtype('public.member_role') is not null
     and exists (select 1 from pg_enum where enumtypid = to_regtype('public.member_role') and enumlabel = 'pharmacist') then
    alter type public.member_role add value if not exists 'doctor';
    alter type public.member_role add value if not exists 'nurse';
    alter type public.member_role add value if not exists 'receptionist';
    alter type public.member_role add value if not exists 'lab_tech';
  end if;
end $enums$;

commit;

begin;

-- ===== preflight.sql =====
-- Gad sekirite: si pwojè a gen tablo ki pote menm non men ki PA pou BN Santé,
-- nou kanpe anvan nou chanje anyen.
do $preflight$
declare spec record; found_any boolean := false; bad text[] := '{}';
begin
  for spec in select * from (values
    ('public','establishments','id,city_id,base_currency,verification,created_by'),
    ('public','cities','id,department,name'),
    ('public','branches','id,establishment_id,is_active'),
    ('public','memberships','establishment_id,user_id,role,is_active'),
    ('public','departments','establishment_id,id,name,is_active'),
    ('public','services','establishment_id,id,department_id,name,price_minor,currency'),
    ('public','patients','establishment_id,id,record_no,first_name,last_name,sex'),
    ('public','patient_access_log','establishment_id,patient_id,actor_id,action,at'),
    ('public','visits','establishment_id,id,patient_id,visit_date,ticket_no,status,priority,is_emergency'),
    ('public','vitals','establishment_id,visit_id,bp_sys,bp_dia,recorded_by,at'),
    ('public','emergency_events','establishment_id,visit_id,action,reason,actor_id,at'),
    ('public','clinical_notes','establishment_id,id,visit_id,author_id,amends,amend_reason'),
    ('public','appointments','establishment_id,id,patient_id,starts_at,status'),
    ('public','role_permissions','role,permission'),
    ('public','devices','establishment_id,is_offline_register,revoked_at'),
    ('public','plans','code,prices,max_members,features,is_active'),
    ('public','subscription_payments','establishment_id,plan_id,amount_minor,method,reference,period_start,period_end,recorded_by'),
    ('public','audit_log','establishment_id,actor_id,action,entity,entity_id,details'),
    ('public','custom_contracts','establishment_id,max_members,features'),
    ('public','member_invitations','establishment_id,email,role,invited_by,expires_at,accepted_at,revoked_at'),
    ('public','subscription_credits','source_payment_id,applied_to_payment_id,establishment_id,credit_minor'),
    ('private','platform_admins','user_id'),
    ('public','products','establishment_id,id,name,base_unit,is_regulated,tracks_expiry'),
    ('public','product_units','establishment_id,product_id,level,factor,price_minor,barcode'),
    ('public','lots','establishment_id,id,product_id,lot_number,expiry_date,on_hand'),
    ('public','stock_movements','establishment_id,product_id,lot_id,op_id,kind,delta,unit_factor,actor_id'),
    ('public','stock_receipt_costs','establishment_id,movement_id,lot_id,cost_minor,quantity'),
    ('public','count_sessions','establishment_id,id,status,created_by'),
    ('public','count_lines','establishment_id,session_id,lot_id,counted,expected,move_mark'),
    ('private','stock_ops','establishment_id,op_id,fingerprint,result'),
    ('private','counters','establishment_id,name,value'),
    ('public','sales_settings','establishment_id,max_discount_bp,tax_enabled,usd_rate'),
    ('public','customers','establishment_id,id,name,credit_limit_minor'),
    ('public','cash_sessions','establishment_id,id,opened_by,opening,closed_at,expected'),
    ('public','approval_requests','establishment_id,id,requested_by,needs,fingerprint,status'),
    ('public','sales','establishment_id,id,receipt_no,session_id,total_minor,credit_minor'),
    ('public','sale_lines','establishment_id,sale_id,line_no,product_id,unit_factor,total_minor'),
    ('public','sale_allocations','establishment_id,sale_id,line_no,lot_id,base_qty'),
    ('public','sale_costs','establishment_id,sale_id,line_no,lot_id,cost_minor'),
    ('public','sale_voids','establishment_id,sale_id,reason,voided_by'),
    ('public','sale_returns','establishment_id,id,sale_id,refund_minor,debt_part_minor'),
    ('public','return_lines','establishment_id,id,return_id,sale_id,line_no,quantity'),
    ('public','return_decisions','establishment_id,return_line_id,decision,decided_by'),
    ('public','money_moves','establishment_id,session_id,kind,method,amount_minor,htg_minor,reference'),
    ('public','customer_entries','establishment_id,customer_id,kind,amount_minor'),
    ('public','suppliers','establishment_id,id,name,status'),
    ('public','purchase_orders','establishment_id,id,no,supplier_id,status,currency'),
    ('public','po_lines','establishment_id,po_id,line_no,product_id,quantity,unit_cost_minor'),
    ('public','goods_receipts','establishment_id,id,no,supplier_id,po_id,invoice_no,total_minor'),
    ('public','receipt_lines','establishment_id,receipt_id,line_no,product_id,movement_id'),
    ('public','supplier_entries','establishment_id,id,supplier_id,kind,currency,amount_minor'),
    ('public','expenses','establishment_id,id,no,category,amount_minor,currency,spent_on'),
    ('public','expense_voids','establishment_id,expense_id,reason')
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
  -- BN Santé enstale nan yon sèl tranzaksyon: si gen youn nan tablo yo, "establishments" dwe la tou.
  if found_any and to_regclass('public.establishments') is null then
    bad := bad || 'public.establishments (li manke)'::text;
  end if;
  if to_regclass('public.role_permissions') is not null and not exists (
       select 1 from pg_catalog.pg_attribute a join pg_catalog.pg_type ty on ty.oid = a.atttypid
       where a.attrelid = to_regclass('public.role_permissions') and a.attname = 'role' and ty.typname = 'member_role') then
    bad := bad || 'public.role_permissions (lòt kalite wòl)'::text;
  end if;
  if cardinality(bad) > 0 then
    raise exception 'BN Santé KANPE, anyen pa chanje. Pwojè sa a gen tablo yon lòt app oswa yon enstalasyon enkonplè: %', array_to_string(bad, ', ');
  end if;
end $preflight$;

-- ===== migrations/0001_foundation.sql =====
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

do $$ begin create type public.member_role as enum ('owner','manager','pharmacist','cashier','stock','purchaser','doctor','nurse','receptionist','lab_tech'); exception when duplicate_object then null; end $$;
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
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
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
 ('owner','establishment.manage,members.manage,billing.view,audit.view,catalog.view,catalog.edit,stock.view,stock.move,stock.adjust.approve,sales.create,sales.approve,cash.own,reports.finance,purchasing.manage,scan.draft'),
 ('manager','audit.view,catalog.view,catalog.edit,stock.view,stock.move,stock.adjust.approve,sales.create,sales.approve,cash.own,reports.finance,purchasing.manage,scan.draft'),
 ('pharmacist','catalog.view,catalog.edit,stock.view,stock.move,sales.create,scan.draft'),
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
    new.verification := 'pending';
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
  update public.establishments set verification = p_state where id = p_establishment;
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
grant update (name, city_id, address, phone) on public.establishments to authenticated;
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
  with check (id = any ((select private.my_establishments('establishment.manage'))::uuid[]));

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

-- ===== migrations/0002_plans.sql =====
-- Plan abònman BN Santé. Tout limit yo verifye sou sèvè a.
-- Dwa yon famasi kalkile apati peman yo (pa gen yon "estati" ki ka vin pa ajou).

drop function if exists public.admin_record_payment(uuid,uuid,bigint,public.currency_code,text,text,timestamptz,timestamptz);

alter table public.establishments add column if not exists trial_ends_at timestamptz not null default now();
alter table public.subscription_payments add column if not exists cycle text not null check (cycle in ('month','year','custom'));

-- Pri an santim HTG. "year" = peye 10 mwa, jwenn 12.
-- scan: kantite eskanè pa mwa poko fikse (depann de pri sèvis la, Faz 7).
insert into public.plans (code, name, prices, max_members, features, is_active) values
 ('free','Free','{}',2,
  '{"offline":false,"patients":"none","forecast":false,"scan":"none","multi_branch":false}',true),
 ('basic','Basic','{"HTG":{"month":50000,"year":500000}}',5,
  '{"offline":true,"patients":"basic","forecast":false,"scan":"limited","multi_branch":false}',true),
 ('plus','Plus','{"HTG":{"month":100000,"year":1000000}}',20,
  '{"offline":true,"patients":"advanced","forecast":true,"scan":"extended","multi_branch":true}',true),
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
  with check (id = any ((select private.my_establishments('establishment.manage'))::uuid[]) and private.can_write(id));
drop policy if exists branches_insert on public.branches;
create policy branches_insert on public.branches for insert to authenticated
  with check (establishment_id = any ((select private.my_establishments('establishment.manage'))::uuid[])
    and private.has_feature(establishment_id, 'multi_branch'));
drop policy if exists branches_update on public.branches;
create policy branches_update on public.branches for update to authenticated
  using (establishment_id = any ((select private.my_establishments('establishment.manage'))::uuid[]) and private.can_write(establishment_id))
  with check (establishment_id = any ((select private.my_establishments('establishment.manage'))::uuid[]) and private.can_write(establishment_id));

-- ===== migrations/0003_team_and_credit.sql =====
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

-- ===== migrations/0004_locations.sql =====
-- Lokalizasyon: gwo komin yo + yon "Lòt zòn" pou chak depatman.
-- Sous (30 novanm 2026):
--   https://simple.wikipedia.org/wiki/List_of_cities_in_Haiti (60 pi gwo yo; paj la pa site resansman li)
--   Chèf-lye depatman yo: UK PCGN, Haiti toponymic factfile (Fort-Liberté ajoute)
-- Òtograf "Cavaillon" ak tirè yo korije.

-- Netwayaj ansyen lis la yon SÈL fwa: anvan kolòn is_other la genyen okenn "Lòt zòn".
alter table public.cities add column if not exists is_other boolean not null default false;
create unique index if not exists one_other_zone_per_department on public.cities (department) where is_other;
alter table public.establishments add column if not exists locality text check (length(btrim(locality)) between 2 and 80);

do $$ begin
  if not exists (select 1 from public.cities where is_other) then
    delete from public.cities c where not exists (select 1 from public.establishments p where p.city_id = c.id);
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
create or replace trigger establishments_b_locality before insert or update of city_id, locality on public.establishments
  for each row execute function private.check_locality();

-- Chanje komin oswa lokalite retire verifikasyon an.
create or replace function private.reverify_on_city_change() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.city_id is distinct from old.city_id or btrim(new.locality) is distinct from old.locality then
    new.verification := 'pending';
  end if;
  return new;
end $$;
grant update (locality) on public.establishments to authenticated;

drop function if exists public.create_establishment(text, bigint);
create or replace function public.create_establishment(p_name text, p_city_id bigint, p_locality text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_user(); pid uuid; n int;
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  select count(*) into n from public.establishments where created_by = u;
  if n >= 5 then raise exception 'Limit kantite famasi rive' using errcode = 'P0001'; end if;
  insert into public.establishments (name, city_id, locality, created_by, trial_ends_at)
  values (btrim(p_name), p_city_id, nullif(btrim(p_locality), ''), u, case when n = 0 then now() + interval '30 days' else now() end)
  returning id into pid;
  insert into public.memberships (establishment_id, user_id, role) values (pid, u, 'owner');
  insert into public.branches (establishment_id, name) values (pid, 'Prensipal');
  perform private.audit(pid, 'establishment.created', 'establishment', pid::text);
  return pid;
end $$;
revoke all on function public.create_establishment(text, bigint, text) from public, anon;
grant execute on function public.create_establishment(text, bigint, text) to authenticated;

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

drop function if exists public.admin_list_establishments(text, text, int);   -- 0012 ajoute kolòn "kind"
-- p_filter: all | pending (tann verifikasyon) | expiring (peman fini nan 7 jou, oswa nan peryòd gras)
create or replace function public.admin_list_establishments(p_filter text default 'all', p_search text default '', p_offset int default 0)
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
    from public.establishments ph
    join public.cities c on c.id = ph.city_id
    left join lateral (
      select u.email::text from public.memberships m join auth.users u on u.id = m.user_id
      where m.establishment_id = ph.id and m.role = 'owner' and m.is_active order by m.created_at limit 1) o on true
    where (p_filter <> 'pending' or ph.verification = 'pending')
      and (p_filter <> 'expiring' or exists (
            select 1 from private.live_payments lp where lp.establishment_id = ph.id
            group by lp.establishment_id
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

create or replace function public.admin_payments(p_establishment uuid)
returns table (plan_code text, cycle text, amount_minor bigint, method text, reference text,
  period_start timestamptz, period_end timestamptz, recorded_at timestamptz, converted boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_admin();
  return query select p.code, sp.cycle, sp.amount_minor, sp.method, sp.reference, sp.period_start, sp.period_end, sp.recorded_at,
    exists (select 1 from public.subscription_credits cr where cr.source_payment_id = sp.id)
  from public.subscription_payments sp join public.plans p on p.id = sp.plan_id
  where sp.establishment_id = p_establishment order by sp.recorded_at desc limit 50;
end $$;

-- Rezime anvan konfime: nou egzekite menm lojik la, apre sa nou ANILE l nèt.
-- Konsa rezime a ak vrè peman an pa ka sèvi ak de règ diferan.
create or replace function public.admin_quote_payment(p_establishment uuid, p_plan_code text, p_cycle text, p_amount_minor bigint,
  p_method text, p_reference text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pay uuid; result jsonb;
begin
  perform private.require_admin();
  begin
    pay := public.admin_record_payment(p_establishment, p_plan_code, p_cycle, p_amount_minor, p_method, p_reference);
    select jsonb_build_object('period_start', sp.period_start, 'period_end', sp.period_end, 'amount_minor', sp.amount_minor,
      'credit_minor', coalesce((select sum(c.credit_minor) from public.subscription_credits c where c.applied_to_payment_id = sp.id), 0))
    into result from public.subscription_payments sp where sp.id = pay;
    raise exception using errcode = 'BNQ01';
  exception when sqlstate 'BNQ01' then null;
  end;
  return result;
end $$;

revoke all on function public.am_i_admin(), public.admin_list_establishments(text,text,int), public.admin_payments(uuid),
  public.admin_quote_payment(uuid,text,text,bigint,text,text) from public, anon;
grant execute on function public.am_i_admin(), public.admin_list_establishments(text,text,int), public.admin_payments(uuid),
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
  establishment_id uuid not null references public.establishments(id) on delete restrict,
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
  primary key (establishment_id, id),
  unique (id)
);

create table if not exists public.product_units (
  establishment_id uuid not null,
  product_id uuid not null,
  level text not null check (level in ('base','blister','box')),
  factor int not null check (factor between 1 and 100000),
  price_minor bigint check (price_minor between 0 and 100000000000),
  barcode text check (barcode ~ '^[A-Za-z0-9._-]{3,64}$'),
  primary key (establishment_id, product_id, level),
  foreign key (establishment_id, product_id) references public.products (establishment_id, id),
  check ((level = 'base') = (factor = 1))
);
create unique index if not exists unit_barcode_per_establishment on public.product_units (establishment_id, barcode) where barcode is not null;

create table if not exists public.lots (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  product_id uuid not null,
  lot_number text check (length(btrim(lot_number)) between 1 and 60),
  expiry_date date,
  on_hand bigint not null default 0 check (on_hand between 0 and 1000000000000),
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  unique (establishment_id, product_id, id),
  constraint lots_number_per_product unique nulls not distinct (establishment_id, product_id, lot_number),
  foreign key (establishment_id, product_id) references public.products (establishment_id, id)
);
create index if not exists lots_expiry_idx on public.lots (establishment_id, expiry_date) where on_hand > 0;

create table if not exists public.stock_movements (
  id bigint generated always as identity primary key,
  establishment_id uuid not null,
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
  unique (establishment_id, id),
  unique (establishment_id, op_id, lot_id),
  foreign key (establishment_id, product_id, lot_id) references public.lots (establishment_id, product_id, id)
);
create index if not exists movements_product_idx on public.stock_movements (establishment_id, product_id, id desc);
create index if not exists movements_lot_idx on public.stock_movements (establishment_id, product_id, lot_id);

create table if not exists public.stock_receipt_costs (
  establishment_id uuid not null,
  movement_id bigint not null,
  lot_id uuid not null,
  cost_minor bigint not null check (cost_minor between 0 and 100000000000),   -- pri TOTAL antre a
  quantity bigint not null check (quantity > 0),
  currency public.currency_code not null,
  primary key (establishment_id, movement_id),
  foreign key (establishment_id, movement_id) references public.stock_movements (establishment_id, id),
  foreign key (establishment_id, lot_id) references public.lots (establishment_id, id)
);
create index if not exists receipt_costs_lot_idx on public.stock_receipt_costs (establishment_id, lot_id);

create or replace trigger movements_append_only before update or delete on public.stock_movements for each row execute function private.forbid_change();
create or replace trigger movements_no_truncate before truncate on public.stock_movements for each statement execute function private.forbid_change();
create or replace trigger receipt_costs_append_only before update or delete on public.stock_receipt_costs for each row execute function private.forbid_change();
create or replace trigger receipt_costs_no_truncate before truncate on public.stock_receipt_costs for each statement execute function private.forbid_change();

create or replace function private.apply_movement() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.lots set on_hand = on_hand + new.delta where establishment_id = new.establishment_id and id = new.lot_id and on_hand + new.delta >= 0;
  if not found then raise exception 'BN:stock_insufficient' using errcode = 'P0001'; end if;
  return new;
end $$;
create or replace trigger movements_apply after insert on public.stock_movements for each row execute function private.apply_movement();

-- Anrejistreman demann yo: menm op_id la pa janm aplike de fwa.
create table if not exists private.stock_ops (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  op_id uuid not null,
  fingerprint text not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (establishment_id, op_id)
);

create table if not exists public.count_sessions (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  status text not null default 'open' check (status in ('open','approved','cancelled')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  closed_by uuid,
  closed_at timestamptz,
  primary key (establishment_id, id)
);
create unique index if not exists one_open_count on public.count_sessions (establishment_id) where status = 'open';

create table if not exists public.count_lines (
  establishment_id uuid not null,
  session_id uuid not null,
  lot_id uuid not null,
  counted bigint not null check (counted between 0 and 1000000000),
  expected bigint not null,             -- sa sistèm nan te genyen LÈ yo konte a
  counted_by uuid not null,
  counted_at timestamptz not null default now(),
  move_mark bigint not null default 0,   -- dènye mouvman lo a lè yo t ap konte l
  primary key (establishment_id, session_id, lot_id),
  foreign key (establishment_id, session_id) references public.count_sessions (establishment_id, id),
  foreign key (establishment_id, lot_id) references public.lots (establishment_id, id)
);
create index if not exists count_lines_lot_idx on public.count_lines (establishment_id, lot_id);

-- De pwodwi AKTIF pa ka gen menm non (menm lè de moun ap travay an menm tan, oswa lè yo chanje non).
create unique index if not exists products_name_per_establishment on public.products (establishment_id, lower(btrim(name))) where status = 'active';

-- Èske lo a resevwa yon koreksyon APRE yo te konte l? Si wi, apwouve diferans lan t ap korije de fwa.
create or replace function private.count_conflict(p_establishment uuid, p_lot uuid, p_mark bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.stock_movements m where m.establishment_id = p_establishment and m.lot_id = p_lot and m.id > p_mark
    and (m.kind in ('adjust','count') or m.reason = 'loss'))
$$;
revoke all on function private.count_conflict(uuid,uuid,bigint) from public, anon, authenticated;

-- ---------- Privilèj: lekti sèlman, selon wòl ----------
revoke all on public.products, public.product_units, public.lots, public.stock_movements, public.stock_receipt_costs,
  public.count_sessions, public.count_lines from public, anon, authenticated;
-- (0007 retire sekans sa a: nimero yo vin pa famasi)
do $$ begin if to_regclass('public.stock_movements_id_seq') is not null then
  revoke all on sequence public.stock_movements_id_seq from anon, authenticated; end if; end $$;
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
  using (establishment_id = any ((select private.my_establishments('catalog.view'))::uuid[]));
drop policy if exists units_read on public.product_units;
create policy units_read on public.product_units for select to authenticated
  using (establishment_id = any ((select private.my_establishments('catalog.view'))::uuid[]));
drop policy if exists lots_read on public.lots;
create policy lots_read on public.lots for select to authenticated
  using (establishment_id = any ((select private.my_establishments('stock.view'))::uuid[]));
drop policy if exists movements_read on public.stock_movements;
create policy movements_read on public.stock_movements for select to authenticated
  using (establishment_id = any ((select private.my_establishments('stock.view'))::uuid[]));
drop policy if exists receipt_costs_read on public.stock_receipt_costs;
create policy receipt_costs_read on public.stock_receipt_costs for select to authenticated
  using (establishment_id = any ((select private.my_establishments('costs.view'))::uuid[]));
drop policy if exists count_sessions_read on public.count_sessions;
create policy count_sessions_read on public.count_sessions for select to authenticated
  using (establishment_id = any ((select private.my_establishments('stock.view'))::uuid[]));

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
create or replace function private.write_product(p_establishment uuid, x jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pid uuid := (x ->> 'id')::uuid; old public.products%rowtype; used boolean := false; u jsonb;
  regulated boolean := coalesce((x ->> 'is_regulated')::boolean, false);
  tracks boolean := coalesce((x ->> 'tracks_expiry')::boolean, true);
begin
  if pid is not null then
    select * into old from public.products where establishment_id = p_establishment and id = pid for update;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    -- de moun pa ka ekraze chanjman youn lòt san yo pa konnen
    if old.updated_at is distinct from (x ->> 'updated_at')::timestamptz then raise exception 'BN:stale' using errcode = 'P0001'; end if;
    used := exists (select 1 from public.stock_movements where establishment_id = p_establishment and product_id = pid);
    if used and (old.base_unit <> btrim(x ->> 'base_unit') or old.tracks_expiry <> tracks) then
      raise exception 'BN:unit_locked' using errcode = 'P0001';
    end if;
  end if;
  perform private.require_regulated(p_establishment, regulated or coalesce(old.is_regulated, false));
  if jsonb_typeof(x -> 'units') is distinct from 'array'
     or (select count(*) from jsonb_array_elements(x -> 'units') e where e ->> 'level' = 'base') <> 1 then
    raise exception 'BN:invalid_units' using errcode = '22023';
  end if;
  if pid is null then
    insert into public.products (establishment_id, name, generic_name, brand, category, description, storage_info, base_unit, currency,
      min_stock, is_regulated, tracks_expiry)
    values (p_establishment, btrim(x ->> 'name'), private.text_or_null(x ->> 'generic_name'), private.text_or_null(x ->> 'brand'),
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
    where establishment_id = p_establishment and id = pid;
    delete from public.product_units where establishment_id = p_establishment and product_id = pid;
  end if;
  for u in select * from jsonb_array_elements(x -> 'units') loop
    insert into public.product_units (establishment_id, product_id, level, factor, price_minor, barcode)
    values (p_establishment, pid, u ->> 'level', (u ->> 'factor')::int, (u ->> 'price_minor')::bigint, private.text_or_null(u ->> 'barcode'));
  end loop;
  perform private.audit(p_establishment, case when old.id is null then 'product.created' else 'product.updated' end, 'product', pid::text,
    jsonb_build_object('before', case when old.id is null then null else to_jsonb(old) end, 'after', x - 'updated_at'));
  return pid;
end $$;

-- Antre stock (san verifikasyon dwa: se fonksyon piblik ki rele l yo ki fè sa anvan)
create or replace function private.write_stock_in(p_establishment uuid, p_op uuid, x jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare pr record; un record; lot record; qty bigint; base_qty bigint; mid bigint; cost bigint := (x ->> 'cost_minor')::bigint;
  num text := private.text_or_null(x ->> 'lot_number'); exp date := (x ->> 'expiry')::date; cur public.currency_code;
begin
  select * into pr from public.products where establishment_id = p_establishment and id = (x ->> 'product_id')::uuid for share;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if pr.status <> 'active' then raise exception 'BN:archived' using errcode = 'P0001'; end if;
  perform private.require_regulated(p_establishment, pr.is_regulated);
  select * into un from public.product_units where establishment_id = p_establishment and product_id = pr.id and level = coalesce(x ->> 'level', 'base');
  if not found then raise exception 'BN:invalid_units' using errcode = '22023'; end if;
  qty := (x ->> 'quantity')::bigint;
  if qty is null or qty < 1 or qty > 1000000 then raise exception 'BN:invalid_quantity' using errcode = '22023'; end if;
  base_qty := qty * un.factor;
  if pr.tracks_expiry then
    if num is null or exp is null then raise exception 'BN:lot_required' using errcode = '22023'; end if;
    if exp < private.haiti_today() then raise exception 'BN:already_expired' using errcode = 'P0001'; end if;
  else exp := null;
  end if;
  insert into public.lots (establishment_id, product_id, lot_number, expiry_date) values (p_establishment, pr.id, num, exp)
  on conflict on constraint lots_number_per_product do nothing;
  select * into lot from public.lots where establishment_id = p_establishment and product_id = pr.id and lot_number is not distinct from num for update;
  if lot.expiry_date is distinct from exp then raise exception 'BN:lot_expiry_mismatch' using errcode = 'P0001'; end if;
  insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, note, supplier_name, actor_id)
  values (p_establishment, pr.id, lot.id, p_op, 'in', base_qty, un.level, un.factor,
    private.text_or_null(x ->> 'note'), private.text_or_null(x ->> 'supplier'), auth.uid())
  returning id into mid;
  if cost is not null then
    if not private.has_permission(p_establishment, 'costs.view') then raise exception 'BN:costs_forbidden' using errcode = '42501'; end if;
    cur := coalesce(x ->> 'cost_currency', 'HTG')::public.currency_code;
    if exists (select 1 from public.stock_receipt_costs where establishment_id = p_establishment and lot_id = lot.id and currency <> cur) then
      raise exception 'BN:cost_currency_mismatch' using errcode = 'P0001';
    end if;
    insert into public.stock_receipt_costs (establishment_id, movement_id, lot_id, cost_minor, quantity, currency)
    values (p_establishment, mid, lot.id, cost, base_qty, cur);
  end if;
  return mid;
end $$;

-- Retounen ansyen rezilta a si menm demann lan te deja pase.
create or replace function private.replay(p_establishment uuid, p_op uuid, p_request jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare prior record;
begin
  if p_op is null then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_establishment::text || p_op::text, 0));
  select * into prior from private.stock_ops where establishment_id = p_establishment and op_id = p_op;
  if not found then return null; end if;
  if prior.fingerprint <> md5(p_request::text) then raise exception 'BN:operation_conflict' using errcode = 'P0001'; end if;
  return prior.result;
end $$;
create or replace function private.remember(p_establishment uuid, p_op uuid, p_request jsonb, p_result jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  insert into private.stock_ops (establishment_id, op_id, fingerprint, result) values (p_establishment, p_op, md5(p_request::text), p_result)
  returning result;
$$;

-- ---------- RPC ----------
create or replace function public.save_product(p_establishment uuid, p_product jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_write(p_establishment, 'catalog.edit');
  -- Si entènèt la koupe epi yo voye menm kreyasyon an ankò, li pa dwe fè yon doub.
  if (p_product ->> 'id') is null then
    perform pg_advisory_xact_lock(hashtextextended('product:' || p_establishment::text, 0));
    if exists (select 1 from public.products p where p.establishment_id = p_establishment and p.status = 'active' and lower(btrim(p.name)) = lower(btrim(p_product ->> 'name'))) then
      raise exception 'BN:duplicate_name' using errcode = 'P0001';
    end if;
  end if;
  return private.write_product(p_establishment, p_product);
end $$;

create or replace function public.stock_in(p_establishment uuid, p_op uuid, p_entry jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k', 'in', 'x', p_entry); done jsonb;
begin
  perform private.require_write(p_establishment, 'stock.move');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  return private.remember(p_establishment, p_op, request, jsonb_build_object('movement_id', private.write_stock_in(p_establishment, p_op, p_entry)));
end $$;

-- Sòti ki PA yon vant (vant yo se Faz 5).
create or replace function public.stock_out(p_establishment uuid, p_op uuid, p_lot uuid, p_level text, p_quantity bigint, p_reason text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','out','lot',p_lot,'level',p_level,'q',p_quantity,'reason',p_reason,'note',p_note);
  done jsonb; l record; un record; mid bigint;
begin
  perform private.require_write(p_establishment, 'stock.move');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  select lt.*, pr.is_regulated into l from public.lots lt join public.products pr on pr.establishment_id = lt.establishment_id and pr.id = lt.product_id
    where lt.establishment_id = p_establishment and lt.id = p_lot for update of lt;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.require_regulated(p_establishment, l.is_regulated);
  select * into un from public.product_units where establishment_id = p_establishment and product_id = l.product_id and level = p_level;
  if not found then raise exception 'BN:invalid_units' using errcode = '22023'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000000 then raise exception 'BN:invalid_quantity' using errcode = '22023'; end if;
  if p_reason is null then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  if p_reason in ('loss','other') and private.text_or_null(p_note) is null then raise exception 'BN:note_required' using errcode = '22023'; end if;
  insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, reason, note, actor_id)
  values (p_establishment, l.product_id, p_lot, p_op, 'out', -(p_quantity * un.factor), un.level, un.factor, p_reason, private.text_or_null(p_note), auth.uid())
  returning id into mid;
  return private.remember(p_establishment, p_op, request, jsonb_build_object('movement_id', mid));
end $$;

-- Ajisteman: moun nan di ki kantite li te wè a (p_expected). Si li chanje antretan, nou refize.
create or replace function public.stock_adjust(p_establishment uuid, p_op uuid, p_lot uuid, p_expected bigint, p_new bigint, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','adjust','lot',p_lot,'from',p_expected,'to',p_new,'note',p_note);
  done jsonb; l record; mid bigint;
begin
  perform private.require_write(p_establishment, 'stock.adjust.approve');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  select lt.*, pr.is_regulated into l from public.lots lt join public.products pr on pr.establishment_id = lt.establishment_id and pr.id = lt.product_id
    where lt.establishment_id = p_establishment and lt.id = p_lot for update of lt;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.require_regulated(p_establishment, l.is_regulated);
  if l.on_hand is distinct from p_expected then raise exception 'BN:stale' using errcode = 'P0001'; end if;
  if p_new is null or p_new < 0 or p_new > 1000000000 or p_new = p_expected then raise exception 'BN:invalid_quantity' using errcode = '22023'; end if;
  if private.text_or_null(p_note) is null then raise exception 'BN:note_required' using errcode = '22023'; end if;
  insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, note, actor_id)
  values (p_establishment, l.product_id, p_lot, p_op, 'adjust', p_new - p_expected, 'base', 1, btrim(p_note), auth.uid())
  returning id into mid;
  return private.remember(p_establishment, p_op, request, jsonb_build_object('movement_id', mid));
end $$;

-- Enpòtasyon: tout pase oswa anyen pa pase. Maksimòm 500 liy.
create or replace function public.import_products(p_establishment uuid, p_op uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','import','rows',p_rows); done jsonb; r jsonb; i int := 0; pid uuid; entries int := 0;
  msg text; code text;
begin
  perform private.require_write(p_establishment, 'catalog.edit');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception 'BN:import_size' using errcode = '22023';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    begin
      if exists (select 1 from public.products p where p.establishment_id = p_establishment and p.status = 'active' and lower(btrim(p.name)) = lower(btrim(r -> 'product' ->> 'name'))) then
        raise exception 'BN:duplicate_name' using errcode = 'P0001';
      end if;
      pid := private.write_product(p_establishment, (r -> 'product') - 'id');
      if jsonb_typeof(r -> 'entry') = 'object' then
        if not private.has_permission(p_establishment, 'stock.move') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
        entries := entries + 1;
        -- yon op_id apa pou chak liy, ki sòti nan op_id enpòtasyon an
        perform private.write_stock_in(p_establishment, md5(p_op::text || ':' || i)::uuid, (r -> 'entry') || jsonb_build_object('product_id', pid));
      end if;
    exception when others then
      get stacked diagnostics msg = message_text, code = returned_sqlstate;
      raise exception 'BN:row:%:%', i, msg using errcode = code;
    end;
  end loop;
  perform private.audit(p_establishment, 'catalog.import', 'import', p_op::text, jsonb_build_object('products', i, 'entries', entries));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('products', i, 'entries', entries));
end $$;

create or replace function public.count_start(p_establishment uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  perform private.require_write(p_establishment, 'stock.move');
  perform pg_advisory_xact_lock(hashtextextended(p_establishment::text || 'count', 0));
  select id into sid from public.count_sessions where establishment_id = p_establishment and status = 'open';
  if sid is null then
    insert into public.count_sessions (establishment_id, created_by) values (p_establishment, auth.uid()) returning id into sid;
    perform private.audit(p_establishment, 'count.started', 'count', sid::text);
  end if;
  return sid;
end $$;

create or replace function public.count_set(p_establishment uuid, p_session uuid, p_lot uuid, p_counted bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare l record;
begin
  perform private.require_write(p_establishment, 'stock.move');
  perform 1 from public.count_sessions where establishment_id = p_establishment and id = p_session and status = 'open' for share;
  if not found then raise exception 'BN:count_closed' using errcode = 'P0001'; end if;
  select lt.on_hand, pr.is_regulated into l from public.lots lt join public.products pr on pr.establishment_id = lt.establishment_id and pr.id = lt.product_id
    where lt.establishment_id = p_establishment and lt.id = p_lot for share of lt;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.require_regulated(p_establishment, l.is_regulated);
  if p_counted is null then
    delete from public.count_lines where establishment_id = p_establishment and session_id = p_session and lot_id = p_lot;
    return;
  end if;
  insert into public.count_lines as cl (establishment_id, session_id, lot_id, counted, expected, counted_by, move_mark)
  values (p_establishment, p_session, p_lot, p_counted, l.on_hand, auth.uid(),
    coalesce((select max(m.id) from public.stock_movements m where m.establishment_id = p_establishment and m.lot_id = p_lot), 0))
  on conflict (establishment_id, session_id, lot_id) do update set counted = excluded.counted, expected = excluded.expected,
    counted_by = excluded.counted_by, counted_at = now(), move_mark = excluded.move_mark
  -- Re-voye menm kantite a (rezo ki repete) pa dwe chanje foto kantite sistèm nan.
  where cl.counted is distinct from excluded.counted;
end $$;

-- Apwobasyon aplike DIFERANS ki te wè lè yo t ap konte a, konsa mouvman ki fèt apre yo pa efase.
create or replace function public.count_close(p_establishment uuid, p_session uuid, p_approve boolean) returns int
language plpgsql security definer set search_path = '' as $$
declare s record; line record; changed int := 0;
  approval uuid := gen_random_uuid();   -- sèvè a chwazi l: okenn itilizatè pa ka pran l davans
begin
  perform private.require_write(p_establishment, 'stock.move');
  select * into s from public.count_sessions where establishment_id = p_establishment and id = p_session for update;
  if not found or s.status <> 'open' then raise exception 'BN:count_closed' using errcode = 'P0001'; end if;
  if (p_approve or s.created_by <> auth.uid()) and not private.has_permission(p_establishment, 'stock.adjust.approve') then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  if p_approve then
    -- tout lo yo bloke anvan premye ekriti a, nan menm lòd ak vant yo
    perform 1 from public.lots where establishment_id = p_establishment
      and id in (select lot_id from public.count_lines where establishment_id = p_establishment and session_id = p_session) order by id for update;
    for line in
      select cl.lot_id, cl.counted - cl.expected as diff, cl.move_mark, lt.product_id, pr.is_regulated
      from public.count_lines cl
      join public.lots lt on lt.establishment_id = cl.establishment_id and lt.id = cl.lot_id
      join public.products pr on pr.establishment_id = lt.establishment_id and pr.id = lt.product_id
      where cl.establishment_id = p_establishment and cl.session_id = p_session and cl.counted <> cl.expected
      order by cl.lot_id
    loop
      perform private.require_regulated(p_establishment, line.is_regulated);
      perform 1 from public.lots where establishment_id = p_establishment and id = line.lot_id for update;
      if private.count_conflict(p_establishment, line.lot_id, line.move_mark) then
        raise exception 'BN:count_conflict' using errcode = 'P0001';
      end if;
      insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, note, actor_id)
      values (p_establishment, line.product_id, line.lot_id, approval, 'count', line.diff, 'base', 1, 'Envantè fizik', auth.uid());
      changed := changed + 1;
    end loop;
  end if;
  update public.count_sessions set status = case when p_approve then 'approved' else 'cancelled' end, closed_by = auth.uid(), closed_at = now()
    where establishment_id = p_establishment and id = p_session;
  perform private.audit(p_establishment, case when p_approve then 'count.approved' else 'count.cancelled' end, 'count', p_session::text,
    jsonb_build_object('changed_lots', changed));
  return changed;
end $$;

-- Tout katalòg la an yon sèl repons jsonb (pa gen limit 1000 liy), pou ekran an ak kopi lekti lokal la.
create or replace function public.inventory_snapshot(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare costs boolean; approver boolean;
begin
  if not private.has_permission(p_establishment, 'catalog.view') or not private.has_permission(p_establishment, 'stock.view') then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  costs := private.has_permission(p_establishment, 'costs.view');
  approver := private.has_permission(p_establishment, 'stock.adjust.approve');
  return jsonb_build_object(
    'today', private.haiti_today(),
    'products', coalesce((
      select jsonb_agg((to_jsonb(p) - 'establishment_id' - 'created_at') || jsonb_build_object(
        'units', coalesce(u.list, '[]'::jsonb), 'lots', coalesce(l.list, '[]'::jsonb)) order by lower(p.name), p.id)
      from public.products p
      left join (select product_id, jsonb_agg(jsonb_build_object('level', level, 'factor', factor, 'price_minor', price_minor, 'barcode', barcode) order by factor) list
                 from public.product_units where establishment_id = p_establishment group by product_id) u on u.product_id = p.id
      left join (select lt.product_id, jsonb_agg(jsonb_build_object('id', lt.id, 'lot_number', lt.lot_number, 'expiry', lt.expiry_date, 'on_hand', lt.on_hand,
                    'cost', case when costs and c.quantity is not null then jsonb_build_object('cost_minor', c.cost_minor, 'quantity', c.quantity, 'currency', c.currency) end)
                    order by lt.expiry_date nulls last, lt.created_at, lt.id) list
                 from public.lots lt
                 left join (select lot_id, currency, sum(cost_minor)::bigint cost_minor, sum(quantity)::bigint quantity
                            from public.stock_receipt_costs where costs and establishment_id = p_establishment group by lot_id, currency) c on c.lot_id = lt.id
                 where lt.establishment_id = p_establishment group by lt.product_id) l on l.product_id = p.id
      where p.establishment_id = p_establishment), '[]'::jsonb),
    'count', (
      select jsonb_build_object('id', s.id, 'created_at', s.created_at, 'mine', s.created_by = auth.uid(), 'lines', coalesce((
          select jsonb_agg(jsonb_build_object('lot_id', cl.lot_id, 'counted', cl.counted)
            || case when approver then jsonb_build_object('expected', cl.expected,
                 'conflict', cl.counted <> cl.expected and private.count_conflict(p_establishment, cl.lot_id, cl.move_mark)) else '{}'::jsonb end)
          from public.count_lines cl where cl.establishment_id = p_establishment and cl.session_id = s.id), '[]'::jsonb))
      from public.count_sessions s where s.establishment_id = p_establishment and s.status = 'open'));
end $$;

create or replace function public.stock_history(p_establishment uuid, p_product uuid, p_before bigint default null)
returns table (id bigint, kind text, delta bigint, unit_level text, unit_factor int, reason text, note text, supplier_name text,
  lot_number text, actor_email text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare who boolean;
begin
  if not private.has_permission(p_establishment, 'stock.view') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  who := private.has_permission(p_establishment, 'audit.view');
  return query select m.id, m.kind, m.delta, m.unit_level, m.unit_factor, m.reason, m.note, m.supplier_name, l.lot_number,
      case when who then u.email::text end, m.created_at
    from public.stock_movements m
    join public.lots l on l.establishment_id = m.establishment_id and l.id = m.lot_id
    left join auth.users u on u.id = m.actor_id
    where m.establishment_id = p_establishment and m.product_id = p_product and (p_before is null or m.id < p_before)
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

-- ===== migrations/0007_sales.sql =====
-- Faz 5A: vant ak kès.
--  * Vant yo an HTG. Sèvè a rekalkile TOUT montan yo; aparèy la pa janm deside yon pri.
--  * Stock soti an FEFO (sa ki ekspire an premye soti anvan). Lo ekspire pa ka vann.
--  * Jounal vant, peman, dèt ak retou yo: ajoute sèlman.
--  * Nouvo tablo yo pa gen okenn aksè dirèk: tout lekti ak ekriti pase nan fonksyon ki verifye wòl la.

insert into public.role_permissions (role, permission) values
  ('owner','returns.decide'), ('manager','returns.decide'), ('pharmacist','returns.decide'),
  ('pharmacist','cash.own')
on conflict do nothing;

-- ---------- Nimero pa famasi ----------
-- Ansyen nimero mouvman yo te komen pou tout platfòm nan (yon famasi te ka devine aktivite lòt yo).
create table if not exists private.counters (
  establishment_id uuid not null,
  name text not null,
  value bigint not null,
  primary key (establishment_id, name)
);
create or replace function private.next_no(p uuid, k text) returns bigint
language sql security definer set search_path = '' as $$
  insert into private.counters as c (establishment_id, name, value) values (p, k, 1)
  on conflict (establishment_id, name) do update set value = c.value + 1
  returning value;
$$;
alter table public.stock_movements alter column id drop identity if exists;
alter table public.stock_movements drop constraint if exists stock_movements_pkey;
-- unique (establishment_id, id) ki te la deja a se kle a kounye a.
insert into private.counters as c (establishment_id, name, value)
  select establishment_id, 'movement', max(id) from public.stock_movements group by establishment_id
on conflict (establishment_id, name) do update set value = greatest(c.value, excluded.value);
create or replace function private.number_movement() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.id := private.next_no(new.establishment_id, 'movement');
  return new;
end $$;
create or replace trigger movements_a_number before insert on public.stock_movements for each row execute function private.number_movement();

alter table public.stock_movements drop constraint if exists stock_movements_kind_check;
alter table public.stock_movements add constraint stock_movements_kind_check check (kind in ('in','out','adjust','count','sale','void','return'));

alter table public.products add column if not exists tax_exempt boolean not null default false;

-- ---------- Tablo yo ----------
create table if not exists public.sales_settings (
  establishment_id uuid primary key references public.establishments(id) on delete restrict,
  max_discount_bp int not null default 0 check (max_discount_bp between 0 and 10000),   -- 100 = 1%
  tax_enabled boolean not null default false,
  tax_rate_bp int not null default 1000 check (tax_rate_bp between 0 and 5000),
  tax_included boolean not null default true,
  tax_number text check (length(tax_number) <= 40),
  usd_rate bigint check (usd_rate between 1 and 10000000000000),   -- HTG pou 1 inite, x 1 000 000
  dop_rate bigint check (dop_rate between 1 and 10000000000000),
  receipt_footer text check (length(receipt_footer) <= 200),
  updated_at timestamptz not null default now()
);

-- Fich kliyan MINIMÒM pou kredi. Pa gen okenn enfòmasyon medikal.
create table if not exists public.customers (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 120),
  phone text check (length(phone) <= 40),
  credit_limit_minor bigint not null default 0 check (credit_limit_minor between 0 and 100000000000),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id)
);

create table if not exists public.cash_sessions (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  opened_by uuid not null,
  opened_at timestamptz not null default now(),
  opening jsonb not null,          -- {"HTG": n, "USD": n, "DOP": n}
  closed_by uuid,
  closed_at timestamptz,
  counted jsonb,
  expected jsonb,
  close_note text check (length(close_note) <= 500),
  primary key (establishment_id, id)
);
create unique index if not exists one_open_cash_per_user on public.cash_sessions (establishment_id, opened_by) where closed_at is null;

create table if not exists public.approval_requests (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  requested_by uuid not null,
  needs text[] not null,
  fingerprint text not null,
  summary jsonb not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','used','cancelled')),
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes',
  primary key (establishment_id, id)
);
create index if not exists approvals_pending_idx on public.approval_requests (establishment_id, created_at) where status = 'pending';

create table if not exists public.sales (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  receipt_no bigint not null,
  session_id uuid not null,
  cashier_id uuid not null,
  customer_id uuid,
  subtotal_minor bigint not null check (subtotal_minor >= 0),
  discount_bp int not null check (discount_bp between 0 and 10000),
  discount_minor bigint not null check (discount_minor >= 0),
  tax_minor bigint not null check (tax_minor >= 0),
  tax_rate_bp int,                 -- null = taks pa t aktive
  tax_included boolean not null,
  total_minor bigint not null check (total_minor >= 0),
  paid_minor bigint not null check (paid_minor >= 0),        -- lajan ak mobil, apre monnen
  credit_minor bigint not null check (credit_minor >= 0),
  change_minor bigint not null check (change_minor >= 0),
  approval_id uuid,
  approved_by uuid,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  unique (establishment_id, receipt_no),
  foreign key (establishment_id, session_id) references public.cash_sessions (establishment_id, id),
  foreign key (establishment_id, customer_id) references public.customers (establishment_id, id),
  check (paid_minor + credit_minor = total_minor)
);
create index if not exists sales_time_idx on public.sales (establishment_id, created_at desc);
create index if not exists sales_session_idx on public.sales (establishment_id, session_id);

create table if not exists public.sale_lines (
  establishment_id uuid not null,
  sale_id uuid not null,
  line_no int not null,
  product_id uuid not null,
  product_name text not null,
  unit_level text not null,
  unit_label text not null,        -- non inite baz la
  unit_factor int not null check (unit_factor > 0),
  quantity bigint not null check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  gross_minor bigint not null,
  discount_minor bigint not null,
  tax_minor bigint not null,
  total_minor bigint not null check (total_minor >= 0),
  is_regulated boolean not null,
  primary key (establishment_id, sale_id, line_no),
  foreign key (establishment_id, sale_id) references public.sales (establishment_id, id),
  foreign key (establishment_id, product_id) references public.products (establishment_id, id)
);
create index if not exists sale_lines_product_idx on public.sale_lines (establishment_id, product_id);

create table if not exists public.sale_allocations (
  establishment_id uuid not null,
  sale_id uuid not null,
  line_no int not null,
  lot_id uuid not null,
  base_qty bigint not null check (base_qty > 0),
  primary key (establishment_id, sale_id, line_no, lot_id),
  foreign key (establishment_id, sale_id, line_no) references public.sale_lines (establishment_id, sale_id, line_no),
  foreign key (establishment_id, lot_id) references public.lots (establishment_id, id)
);
-- Foto pri acha a lè vant lan fèt (pou benefis la, Faz 5C). Null = pri acha pa t konnen.
create table if not exists public.sale_costs (
  establishment_id uuid not null,
  sale_id uuid not null,
  line_no int not null,
  lot_id uuid not null,
  cost_minor bigint,
  currency public.currency_code,
  primary key (establishment_id, sale_id, line_no, lot_id),
  foreign key (establishment_id, sale_id, line_no, lot_id) references public.sale_allocations (establishment_id, sale_id, line_no, lot_id)
);

create table if not exists public.sale_voids (
  establishment_id uuid not null,
  sale_id uuid not null,
  reason text not null check (length(btrim(reason)) between 3 and 300),
  voided_by uuid not null,
  voided_at timestamptz not null default now(),
  primary key (establishment_id, sale_id),
  foreign key (establishment_id, sale_id) references public.sales (establishment_id, id)
);

create table if not exists public.sale_returns (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  sale_id uuid not null,
  reason text not null check (length(btrim(reason)) between 3 and 300),
  refund_minor bigint not null check (refund_minor >= 0),
  debt_part_minor bigint not null check (debt_part_minor >= 0),
  money_method text check (money_method in ('cash','moncash','natcash')),
  recorded_by uuid not null,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  foreign key (establishment_id, sale_id) references public.sales (establishment_id, id)
);
create index if not exists returns_sale_idx on public.sale_returns (establishment_id, sale_id);
create table if not exists public.return_lines (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  return_id uuid not null,
  sale_id uuid not null,
  line_no int not null,
  quantity bigint not null check (quantity > 0),
  refund_minor bigint not null check (refund_minor >= 0),
  primary key (establishment_id, id),
  foreign key (establishment_id, return_id) references public.sale_returns (establishment_id, id),
  foreign key (establishment_id, sale_id, line_no) references public.sale_lines (establishment_id, sale_id, line_no)
);
create unique index if not exists return_lines_once on public.return_lines (establishment_id, return_id, line_no);
create index if not exists return_lines_line_idx on public.return_lines (establishment_id, sale_id, line_no);
-- Desizyon sou pwodwi ki an karantèn. Si pa gen liy, li toujou an karantèn.
create table if not exists public.return_decisions (
  establishment_id uuid not null,
  return_line_id uuid not null,
  decision text not null check (decision in ('restock','discard')),
  note text check (length(note) <= 300),
  decided_by uuid not null,
  decided_at timestamptz not null default now(),
  primary key (establishment_id, return_line_id),
  foreign key (establishment_id, return_line_id) references public.return_lines (establishment_id, id)
);

-- Tout lajan ki antre oswa soti (kach ak mobil). Montan an siyen.
create table if not exists public.money_moves (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  session_id uuid not null,
  kind text not null check (kind in ('sale','change','void','refund','debt_payment')),
  method text not null check (method in ('cash','moncash','natcash')),
  currency public.currency_code not null,
  amount_minor bigint not null check (amount_minor <> 0),
  htg_minor bigint not null,
  rate bigint not null,
  reference text check (length(reference) <= 80),
  sale_id uuid,
  customer_id uuid,
  actor_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  foreign key (establishment_id, session_id) references public.cash_sessions (establishment_id, id),
  foreign key (establishment_id, sale_id) references public.sales (establishment_id, id),
  foreign key (establishment_id, customer_id) references public.customers (establishment_id, id)
);
create index if not exists money_session_idx on public.money_moves (establishment_id, session_id);
create index if not exists money_sale_idx on public.money_moves (establishment_id, sale_id);
-- Yon referans MonCash/NatCash pa ka sèvi de fwa pou resevwa lajan.
create unique index if not exists mobile_reference_once on public.money_moves (establishment_id, method, upper(reference))
  where method <> 'cash' and kind in ('sale','debt_payment');

-- Dèt kliyan: pozitif = kliyan an dwe plis.
create table if not exists public.customer_entries (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  customer_id uuid not null,
  kind text not null check (kind in ('sale','payment','void','return')),
  amount_minor bigint not null check (amount_minor <> 0),
  sale_id uuid,
  actor_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  foreign key (establishment_id, customer_id) references public.customers (establishment_id, id)
);
create index if not exists customer_entries_idx on public.customer_entries (establishment_id, customer_id);

do $do$
declare t text;
begin
  foreach t in array array['sales','sale_lines','sale_allocations','sale_costs','sale_voids','sale_returns','return_lines','return_decisions','money_moves','customer_entries'] loop
    execute format('create or replace trigger %I before update or delete on public.%I for each row execute function private.forbid_change()', t || '_append_only', t);
    execute format('create or replace trigger %I before truncate on public.%I for each statement execute function private.forbid_change()', t || '_no_truncate', t);
  end loop;
  -- Pa gen okenn aksè dirèk. RLS aktif san politik = anyen pa pase, menm si yon dwa ta ajoute pa erè.
  foreach t in array array['sales_settings','customers','cash_sessions','approval_requests','sales','sale_lines','sale_allocations','sale_costs','sale_voids','sale_returns','return_lines','return_decisions','money_moves','customer_entries'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $do$;
revoke all on private.counters from public, anon, authenticated;
alter table private.counters enable row level security;

-- ---------- Fonksyon entèn ----------
create or replace function private.rate_of(p uuid, cur text) returns bigint
language plpgsql stable security definer set search_path = '' as $$
declare r bigint;
begin
  if cur = 'HTG' then return 1000000; end if;
  select case cur when 'USD' then usd_rate when 'DOP' then dop_rate end into r from public.sales_settings where establishment_id = p;
  if r is null then raise exception 'BN:rate_missing' using errcode = 'P0001'; end if;
  return r;
end $$;
create or replace function private.to_htg(amount bigint, rate bigint) returns bigint
language sql immutable set search_path = '' as $$
  select round(amount::numeric * rate / 1000000)::bigint;
$$;
create or replace function private.balance_of(p uuid, c uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount_minor), 0)::bigint from public.customer_entries where establishment_id = p and customer_id = c;
$$;
create or replace function private.my_open_cash(p uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  -- "for share": kès la pa ka fèmen pandan vant lan ap anrejistre
  select id into sid from public.cash_sessions where establishment_id = p and opened_by = auth.uid() and closed_at is null for share;
  if sid is null then raise exception 'BN:cash_closed' using errcode = 'P0001'; end if;
  return sid;
end $$;
-- Kantite lajan ki dwe nan yon kès, pa deviz (kach sèlman).
create or replace function private.cash_expected(p uuid, s uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_object_agg(c.cur, coalesce((cs.opening ->> c.cur)::bigint, 0) + coalesce(m.total, 0))
  from public.cash_sessions cs
  cross join (values ('HTG'), ('USD'), ('DOP')) c(cur)
  left join (select currency::text cur, sum(amount_minor)::bigint total from public.money_moves
             where establishment_id = p and session_id = s and method = 'cash' group by currency) m on m.cur = c.cur
  where cs.establishment_id = p and cs.id = s;
$$;
create or replace function private.check_cash_amounts(x jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare cur text; v bigint; out jsonb := '{}';
begin
  if jsonb_typeof(x) is distinct from 'object' or exists (select 1 from jsonb_object_keys(x) k where k not in ('HTG','USD','DOP')) then
    raise exception 'BN:invalid_amount' using errcode = '22023';
  end if;
  foreach cur in array array['HTG','USD','DOP'] loop
    v := coalesce((x ->> cur)::bigint, 0);
    if v < 0 or v > 100000000000 then raise exception 'BN:invalid_amount' using errcode = '22023'; end if;
    out := out || jsonb_build_object(cur, v);
  end loop;
  return out;
end $$;

-- Kalkil ofisyèl yon vant. Pa ekri anyen.
-- x = {lines:[{product_id, level, quantity}], discount_bp, customer_id, credit_minor}
create or replace function private.quote_sale(p uuid, x jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare cfg public.sales_settings%rowtype; item jsonb; pr record; un record; lines jsonb := '[]'; i int := 0; n int;
  qty bigint; price bigint; subtotal bigint := 0; disc_bp int := coalesce((x ->> 'discount_bp')::int, 0);
  discount bigint; running bigint := 0; given bigint := 0; share bigint; net bigint; tax bigint; line_total bigint;
  total bigint := 0; tax_total bigint := 0; out_lines jsonb := '[]'; needs text[] := '{}'; regulated boolean := false;
  credit bigint := coalesce((x ->> 'credit_minor')::bigint, 0); cust uuid := (x ->> 'customer_id')::uuid; cust_limit bigint;
begin
  select * into cfg from public.sales_settings where establishment_id = p;
  if jsonb_typeof(x -> 'lines') is distinct from 'array' then raise exception 'BN:empty_cart' using errcode = '22023'; end if;
  n := jsonb_array_length(x -> 'lines');
  if n < 1 or n > 100 then raise exception 'BN:empty_cart' using errcode = '22023'; end if;
  if disc_bp < 0 or disc_bp > 10000 then raise exception 'BN:invalid_discount' using errcode = '22023'; end if;
  for item in select * from jsonb_array_elements(x -> 'lines') loop
    select * into pr from public.products where establishment_id = p and id = (item ->> 'product_id')::uuid;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    if pr.status <> 'active' then raise exception 'BN:archived' using errcode = 'P0001'; end if;
    select * into un from public.product_units where establishment_id = p and product_id = pr.id and level = coalesce(item ->> 'level', 'base');
    if not found then raise exception 'BN:invalid_units' using errcode = '22023'; end if;
    if un.price_minor is null then raise exception 'BN:no_price' using errcode = 'P0001'; end if;
    qty := (item ->> 'quantity')::bigint;
    if qty is null or qty < 1 or qty > 100000 then raise exception 'BN:invalid_quantity' using errcode = '22023'; end if;
    price := private.to_htg(un.price_minor, private.rate_of(p, pr.currency::text));
    subtotal := subtotal + price * qty;
    regulated := regulated or pr.is_regulated;
    lines := lines || jsonb_build_object('product_id', pr.id, 'name', pr.name, 'level', un.level, 'factor', un.factor, 'base_unit', pr.base_unit,
      'quantity', qty, 'unit_price_minor', price, 'gross_minor', price * qty, 'regulated', pr.is_regulated, 'tax_exempt', pr.tax_exempt);
  end loop;
  if subtotal > 100000000000 then raise exception 'BN:invalid_amount' using errcode = '22023'; end if;
  discount := round(subtotal::numeric * disc_bp / 10000)::bigint;
  for item in select * from jsonb_array_elements(lines) loop
    i := i + 1;
    -- rabè a pataje sou liy yo ak total kimilatif: sòm nan toujou egzak
    running := running + (item ->> 'gross_minor')::bigint;
    share := case when subtotal = 0 then 0 else round(discount::numeric * running / subtotal)::bigint end - given;
    given := given + share;
    net := (item ->> 'gross_minor')::bigint - share;
    tax := 0; line_total := net;
    if coalesce(cfg.tax_enabled, false) and not (item ->> 'tax_exempt')::boolean then
      if cfg.tax_included then tax := round(net::numeric * cfg.tax_rate_bp / (10000 + cfg.tax_rate_bp))::bigint;
      else tax := round(net::numeric * cfg.tax_rate_bp / 10000)::bigint; line_total := net + tax;
      end if;
    end if;
    total := total + line_total; tax_total := tax_total + tax;
    out_lines := out_lines || (item || jsonb_build_object('line_no', i, 'discount_minor', share, 'tax_minor', tax, 'total_minor', line_total));
  end loop;

  if credit < 0 or credit > total then raise exception 'BN:invalid_amount' using errcode = '22023'; end if;
  if cust is not null then
    select credit_limit_minor into cust_limit from public.customers where establishment_id = p and id = cust;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  end if;
  if credit > 0 and cust is null then raise exception 'BN:customer_required' using errcode = '22023'; end if;
  if disc_bp > coalesce(cfg.max_discount_bp, 0) and not private.has_permission(p, 'sales.approve') then needs := array_append(needs, 'discount'); end if;
  if credit > 0 and private.balance_of(p, cust) + credit > cust_limit and not private.has_permission(p, 'sales.approve') then
    needs := array_append(needs, 'credit');
  end if;
  if regulated and not private.has_permission(p, 'stock.regulated') then needs := array_append(needs, 'regulated'); end if;

  return jsonb_build_object('lines', out_lines, 'subtotal_minor', subtotal, 'discount_bp', disc_bp, 'discount_minor', discount,
    'tax_minor', tax_total, 'tax_rate_bp', case when coalesce(cfg.tax_enabled, false) then cfg.tax_rate_bp end,
    'tax_included', coalesce(cfg.tax_included, true), 'total_minor', total, 'credit_minor', credit, 'customer_id', cust, 'needs', to_jsonb(needs));
end $$;
-- Anprent sa ki apwouve a: si anyen chanje (pwodwi, kantite, pri, kliyan, kredi), apwobasyon an pa valab ankò.
create or replace function private.sale_fingerprint(q jsonb) returns text language sql immutable set search_path = '' as $$
  select md5(jsonb_build_object(
    'l', (select jsonb_agg(jsonb_build_array(l ->> 'product_id', l ->> 'level', l -> 'quantity', l -> 'unit_price_minor') order by (l ->> 'line_no')::int) from jsonb_array_elements(q -> 'lines') l),
    'd', q -> 'discount_bp', 'c', q -> 'customer_id', 'k', q -> 'credit_minor', 't', q -> 'total_minor')::text);
$$;
create or replace function private.can_decide(p uuid, needs text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select (not needs && array['discount','credit'] or private.has_permission(p, 'sales.approve'))
     and (not 'regulated' = any(needs) or private.has_permission(p, 'stock.regulated'));
$$;

-- ---------- RPC ----------
create or replace function public.save_sales_settings(p_establishment uuid, p_settings jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare old public.sales_settings%rowtype; new_row public.sales_settings%rowtype;
begin
  perform private.require_write(p_establishment, 'establishment.manage');
  insert into public.sales_settings (establishment_id) values (p_establishment) on conflict do nothing;
  select * into old from public.sales_settings where establishment_id = p_establishment for update;
  new_row := jsonb_populate_record(old, p_settings - 'establishment_id' - 'updated_at');
  new_row.tax_number := private.text_or_null(new_row.tax_number);
  new_row.receipt_footer := private.text_or_null(new_row.receipt_footer);
  -- Sèlman pwopriyetè a chanje to chanj yo, limit rabè, taks ak resi.
  update public.sales_settings set max_discount_bp = new_row.max_discount_bp, tax_enabled = new_row.tax_enabled,
    tax_rate_bp = new_row.tax_rate_bp, tax_included = new_row.tax_included, tax_number = new_row.tax_number,
    usd_rate = new_row.usd_rate, dop_rate = new_row.dop_rate, receipt_footer = new_row.receipt_footer, updated_at = now()
  where establishment_id = p_establishment;
  perform private.audit(p_establishment, 'sales.settings', 'settings', p_establishment::text,
    jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new_row)));
end $$;

create or replace function public.set_product_tax(p_establishment uuid, p_product uuid, p_exempt boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_write(p_establishment, 'establishment.manage');
  update public.products set tax_exempt = p_exempt, updated_at = clock_timestamp() where establishment_id = p_establishment and id = p_product;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.audit(p_establishment, 'product.tax', 'product', p_product::text, jsonb_build_object('exempt', p_exempt));
end $$;

create or replace function public.save_customer(p_establishment uuid, p_customer jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cid uuid := (p_customer ->> 'id')::uuid; old public.customers%rowtype; lim bigint;
begin
  perform private.require_write(p_establishment, 'sales.create');
  if cid is null then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  -- id la soti sou aparèy la: menm demann de fwa pa kreye de kliyan
  perform pg_advisory_xact_lock(hashtextextended(p_establishment::text || cid::text, 0));
  select * into old from public.customers where establishment_id = p_establishment and id = cid for update;
  lim := coalesce((p_customer ->> 'credit_limit_minor')::bigint, old.credit_limit_minor, 0);
  if lim is distinct from coalesce(old.credit_limit_minor, 0) and not private.has_permission(p_establishment, 'sales.approve') then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  insert into public.customers (establishment_id, id, name, phone, credit_limit_minor, created_by)
  values (p_establishment, cid, btrim(p_customer ->> 'name'), private.text_or_null(p_customer ->> 'phone'), lim, auth.uid())
  on conflict (establishment_id, id) do update set name = excluded.name, phone = excluded.phone, credit_limit_minor = excluded.credit_limit_minor;
  perform private.audit(p_establishment, case when old.id is null then 'customer.created' else 'customer.updated' end, 'customer', cid::text,
    jsonb_build_object('limit_before', old.credit_limit_minor, 'limit_after', lim));
  return cid;
end $$;

create or replace function public.open_cash(p_establishment uuid, p_op uuid, p_opening jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','cash_open','x',p_opening); done jsonb; sid uuid; amounts jsonb; last_counted jsonb;
begin
  perform private.require_write(p_establishment, 'cash.own');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  amounts := private.check_cash_amounts(p_opening);
  perform pg_advisory_xact_lock(hashtextextended('cash:' || p_establishment::text || auth.uid()::text, 0));
  if exists (select 1 from public.cash_sessions where establishment_id = p_establishment and opened_by = auth.uid() and closed_at is null) then
    raise exception 'BN:cash_already_open' using errcode = 'P0001';
  end if;
  -- Lajan ouvèti a se dènye kont kès la. Sèlman yon apwobatè ka ouvri ak yon lòt montan.
  select cs.counted into last_counted from public.cash_sessions cs
    where cs.establishment_id = p_establishment and cs.closed_at is not null order by cs.closed_at desc, cs.id desc limit 1;
  if last_counted is not null and amounts is distinct from private.check_cash_amounts(last_counted)
     and not private.has_permission(p_establishment, 'sales.approve') then
    raise exception 'BN:opening_mismatch' using errcode = '42501';
  end if;
  insert into public.cash_sessions (establishment_id, opened_by, opening) values (p_establishment, auth.uid(), amounts) returning id into sid;
  perform private.audit(p_establishment, 'cash.opened', 'cash', sid::text, jsonb_build_object('opening', amounts));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('session_id', sid));
end $$;

create or replace function public.close_cash(p_establishment uuid, p_op uuid, p_session uuid, p_counted jsonb, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','cash_close','s',p_session,'x',p_counted,'n',p_note); done jsonb; s record; amounts jsonb; exp jsonb;
begin
  perform private.require_write(p_establishment, 'cash.own');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  amounts := private.check_cash_amounts(p_counted);
  select * into s from public.cash_sessions where establishment_id = p_establishment and id = p_session for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if s.closed_at is not null then raise exception 'BN:cash_closed' using errcode = 'P0001'; end if;
  if s.opened_by <> auth.uid() and not private.has_permission(p_establishment, 'sales.approve') then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  exp := private.cash_expected(p_establishment, p_session);
  update public.cash_sessions set closed_by = auth.uid(), closed_at = clock_timestamp(), counted = amounts, expected = exp,
    close_note = private.text_or_null(p_note) where establishment_id = p_establishment and id = p_session;
  perform private.audit(p_establishment, 'cash.closed', 'cash', p_session::text, jsonb_build_object('counted', amounts, 'expected', exp));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('counted', amounts, 'expected', exp));
end $$;

create or replace function public.quote_sale(p_establishment uuid, p_sale jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission(p_establishment, 'sales.create') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  return private.quote_sale(p_establishment, p_sale);
end $$;

create or replace function public.request_approval(p_establishment uuid, p_id uuid, p_sale jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare q jsonb; needs text[]; who text;
begin
  perform private.require_write(p_establishment, 'sales.create');
  if p_id is null then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_establishment::text || p_id::text, 0));
  if exists (select 1 from public.approval_requests where establishment_id = p_establishment and id = p_id and requested_by = auth.uid()) then
    return p_id;
  end if;
  q := private.quote_sale(p_establishment, p_sale);
  needs := array(select jsonb_array_elements_text(q -> 'needs'));
  if cardinality(needs) = 0 then raise exception 'BN:approval_not_needed' using errcode = 'P0001'; end if;
  if (select count(*) from public.approval_requests where establishment_id = p_establishment and requested_by = auth.uid()
      and status = 'pending' and expires_at > now()) >= 10 then
    raise exception 'BN:too_many_requests' using errcode = 'P0001';
  end if;
  select u.email::text into who from auth.users u where u.id = auth.uid();
  insert into public.approval_requests (establishment_id, id, requested_by, needs, fingerprint, summary)
  values (p_establishment, p_id, auth.uid(), needs, private.sale_fingerprint(q),
    q || jsonb_build_object('requester', who, 'customer_name', (select name from public.customers where establishment_id = p_establishment and id = (q ->> 'customer_id')::uuid)));
  return p_id;
end $$;

create or replace function public.decide_approval(p_establishment uuid, p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  perform private.require_write(p_establishment, 'catalog.view');
  select * into a from public.approval_requests where establishment_id = p_establishment and id = p_id for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if a.requested_by = auth.uid() then
    -- moun ki mande a ka sèlman anile demann li
    if p_approve then raise exception 'BN:forbidden' using errcode = '42501'; end if;
    update public.approval_requests set status = 'cancelled', decided_by = auth.uid(), decided_at = now()
      where establishment_id = p_establishment and id = p_id and status in ('pending','approved');
    return;
  end if;
  if not private.can_decide(p_establishment, a.needs) then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  if a.status <> 'pending' or a.expires_at <= now() then raise exception 'BN:approval_invalid' using errcode = 'P0001'; end if;
  update public.approval_requests set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now()
    where establishment_id = p_establishment and id = p_id;
  perform private.audit(p_establishment, case when p_approve then 'approval.approved' else 'approval.rejected' end, 'approval', p_id::text,
    jsonb_build_object('needs', a.needs, 'total', a.summary -> 'total_minor', 'requested_by', a.requested_by));
end $$;

-- p_sale = {lines, discount_bp, customer_id, credit_minor, expected_total_minor, approval_id,
--           payments:[{method, currency, amount_minor, reference}]}
create or replace function public.create_sale(p_establishment uuid, p_op uuid, p_sale jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','sale','x',p_sale); done jsonb; sid uuid; q jsonb; needs text[]; appr record;
  approver uuid; pay jsonb; method text; cur text; amount bigint; rate bigint; htg bigint; ref text;
  total bigint; credit bigint; tendered bigint := 0; cash_htg bigint := 0; mobile_htg bigint := 0; change bigint; due bigint;
  sale uuid := gen_random_uuid(); no bigint; cust uuid; line jsonb; need_qty bigint; take bigint; lot record; mop uuid; unit_cost record;
begin
  perform private.require_write(p_establishment, 'sales.create');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  sid := private.my_open_cash(p_establishment);
  cust := (p_sale ->> 'customer_id')::uuid;
  if cust is not null then   -- de vant kredi pou menm kliyan an pa ka depase limit la an menm tan
    perform 1 from public.customers where establishment_id = p_establishment and id = cust for update;
  end if;
  -- Bloke tout lo yo nan menm lòd la ANVAN nou ekri, pou de vant pa bloke youn lòt.
  perform 1 from public.lots l where l.establishment_id = p_establishment
    and l.product_id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(case when jsonb_typeof(p_sale -> 'lines') = 'array' then p_sale -> 'lines' else '[]'::jsonb end) e)
    order by l.id for update;
  q := private.quote_sale(p_establishment, p_sale);
  total := (q ->> 'total_minor')::bigint;
  credit := (q ->> 'credit_minor')::bigint;
  if (p_sale ->> 'expected_total_minor')::bigint is distinct from total then
    raise exception 'BN:price_changed' using errcode = 'P0001';
  end if;
  needs := array(select jsonb_array_elements_text(q -> 'needs'));
  if cardinality(needs) > 0 then
    select * into appr from public.approval_requests where establishment_id = p_establishment and id = (p_sale ->> 'approval_id')::uuid for update;
    if not found then raise exception 'BN:approval_required' using errcode = '42501'; end if;
    if appr.status <> 'approved' or appr.requested_by <> auth.uid() or appr.expires_at <= now()
       or appr.fingerprint <> private.sale_fingerprint(q) or not needs <@ appr.needs then
      raise exception 'BN:approval_invalid' using errcode = 'P0001';
    end if;
    update public.approval_requests set status = 'used' where establishment_id = p_establishment and id = appr.id;
    approver := appr.decided_by;
  end if;

  -- Peman yo
  due := total - credit;
  if jsonb_typeof(coalesce(p_sale -> 'payments', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_sale -> 'payments', '[]'::jsonb)) > 6 then
    raise exception 'BN:invalid_payment' using errcode = '22023';
  end if;
  for pay in select * from jsonb_array_elements(coalesce(p_sale -> 'payments', '[]'::jsonb)) loop
    method := pay ->> 'method'; cur := coalesce(pay ->> 'currency', 'HTG'); amount := (pay ->> 'amount_minor')::bigint;
    if method is null or method not in ('cash','moncash','natcash') or cur not in ('HTG','USD','DOP')
       or amount is null or amount < 1 or amount > 100000000000 then raise exception 'BN:invalid_payment' using errcode = '22023'; end if;
    if method <> 'cash' then
      if cur <> 'HTG' then raise exception 'BN:invalid_payment' using errcode = '22023'; end if;
      if length(coalesce(btrim(pay ->> 'reference'), '')) < 3 then raise exception 'BN:reference_required' using errcode = '22023'; end if;
    end if;
    htg := private.to_htg(amount, private.rate_of(p_establishment, cur));
    tendered := tendered + htg;
    if method = 'cash' then cash_htg := cash_htg + htg; else mobile_htg := mobile_htg + htg; end if;
  end loop;
  if tendered < due then raise exception 'BN:payment_short' using errcode = 'P0001'; end if;
  change := tendered - due;
  -- Se sèlman kach ki ka bay monnen
  if mobile_htg > due or change > cash_htg then raise exception 'BN:payment_over' using errcode = 'P0001'; end if;

  no := private.next_no(p_establishment, 'receipt');
  insert into public.sales (establishment_id, id, receipt_no, session_id, cashier_id, customer_id, subtotal_minor, discount_bp, discount_minor,
    tax_minor, tax_rate_bp, tax_included, total_minor, paid_minor, credit_minor, change_minor, approval_id, approved_by, created_at)
  values (p_establishment, sale, no, sid, auth.uid(), cust, (q ->> 'subtotal_minor')::bigint, (q ->> 'discount_bp')::int, (q ->> 'discount_minor')::bigint,
    (q ->> 'tax_minor')::bigint, (q ->> 'tax_rate_bp')::int, (q ->> 'tax_included')::boolean, total, due, credit, change,
    case when cardinality(needs) > 0 then (p_sale ->> 'approval_id')::uuid end, approver, clock_timestamp());

  for pay in select * from jsonb_array_elements(coalesce(p_sale -> 'payments', '[]'::jsonb)) loop
    method := pay ->> 'method'; cur := coalesce(pay ->> 'currency', 'HTG'); amount := (pay ->> 'amount_minor')::bigint;
    rate := private.rate_of(p_establishment, cur);
    ref := case when method <> 'cash' then btrim(pay ->> 'reference') end;
    insert into public.money_moves (establishment_id, session_id, kind, method, currency, amount_minor, htg_minor, rate, reference, sale_id, customer_id, actor_id)
    values (p_establishment, sid, 'sale', method, cur::public.currency_code, amount, private.to_htg(amount, rate), rate, ref, sale, cust, auth.uid());
  end loop;
  if change > 0 then
    insert into public.money_moves (establishment_id, session_id, kind, method, currency, amount_minor, htg_minor, rate, sale_id, actor_id)
    values (p_establishment, sid, 'change', 'cash', 'HTG', -change, -change, 1000000, sale, auth.uid());
  end if;
  if credit > 0 then
    insert into public.customer_entries (establishment_id, customer_id, kind, amount_minor, sale_id, actor_id)
    values (p_establishment, cust, 'sale', credit, sale, auth.uid());
  end if;

  for line in select * from jsonb_array_elements(q -> 'lines') loop
    insert into public.sale_lines (establishment_id, sale_id, line_no, product_id, product_name, unit_level, unit_label, unit_factor, quantity,
      unit_price_minor, gross_minor, discount_minor, tax_minor, total_minor, is_regulated)
    values (p_establishment, sale, (line ->> 'line_no')::int, (line ->> 'product_id')::uuid, line ->> 'name', line ->> 'level', line ->> 'base_unit',
      (line ->> 'factor')::int, (line ->> 'quantity')::bigint, (line ->> 'unit_price_minor')::bigint, (line ->> 'gross_minor')::bigint,
      (line ->> 'discount_minor')::bigint, (line ->> 'tax_minor')::bigint, (line ->> 'total_minor')::bigint, (line ->> 'regulated')::boolean);
    need_qty := (line ->> 'quantity')::bigint * (line ->> 'factor')::int;
    mop := md5(p_op::text || ':sale:' || (line ->> 'line_no'))::uuid;
    for lot in
      select id, on_hand from public.lots where establishment_id = p_establishment and product_id = (line ->> 'product_id')::uuid and on_hand > 0
        and (expiry_date is null or expiry_date >= private.haiti_today())
      order by expiry_date nulls last, created_at, id
    loop
      exit when need_qty = 0;
      take := least(need_qty, lot.on_hand);
      insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, note, actor_id)
      values (p_establishment, (line ->> 'product_id')::uuid, lot.id, mop, 'sale', -take, line ->> 'level', (line ->> 'factor')::int, '#' || no, auth.uid());
      insert into public.sale_allocations (establishment_id, sale_id, line_no, lot_id, base_qty)
      values (p_establishment, sale, (line ->> 'line_no')::int, lot.id, take);
      select currency, sum(cost_minor)::numeric c, sum(quantity)::numeric n into unit_cost from public.stock_receipt_costs
        where establishment_id = p_establishment and lot_id = lot.id group by currency limit 1;
      insert into public.sale_costs (establishment_id, sale_id, line_no, lot_id, cost_minor, currency)
      values (p_establishment, sale, (line ->> 'line_no')::int, lot.id, round(unit_cost.c * take / unit_cost.n)::bigint, unit_cost.currency);
      need_qty := need_qty - take;
    end loop;
    if need_qty > 0 then raise exception 'BN:stock_insufficient' using errcode = 'P0001'; end if;
  end loop;

  perform private.audit(p_establishment, 'sale.created', 'sale', sale::text,
    jsonb_build_object('receipt', no, 'total', total, 'discount', q -> 'discount_minor', 'credit', credit, 'approved_by', approver));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('sale_id', sale, 'receipt_no', no, 'change_minor', change));
end $$;

-- Anilasyon: vant antye, sèlman toutotan kès vant lan toujou louvri.
create or replace function public.void_sale(p_establishment uuid, p_op uuid, p_sale uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','void','s',p_sale,'r',p_reason); done jsonb; s record; ses record; a record; m record; i int := 0;
begin
  perform private.require_write(p_establishment, 'sales.approve');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  select * into s from public.sales where establishment_id = p_establishment and id = p_sale;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sale:' || p_sale::text, 0));
  if exists (select 1 from public.sale_voids where establishment_id = p_establishment and sale_id = p_sale) then
    raise exception 'BN:already_voided' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.sale_returns where establishment_id = p_establishment and sale_id = p_sale) then
    raise exception 'BN:has_returns' using errcode = 'P0001';
  end if;
  select * into ses from public.cash_sessions where establishment_id = p_establishment and id = s.session_id for share;
  if ses.closed_at is not null then raise exception 'BN:void_closed' using errcode = 'P0001'; end if;
  if s.customer_id is not null then
    perform 1 from public.customers where establishment_id = p_establishment and id = s.customer_id for update;
  end if;
  if s.credit_minor > 0 and private.balance_of(p_establishment, s.customer_id) < s.credit_minor then
    raise exception 'BN:debt_paid' using errcode = 'P0001';
  end if;
  insert into public.sale_voids (establishment_id, sale_id, reason, voided_by) values (p_establishment, p_sale, btrim(coalesce(p_reason, '')), auth.uid());
  perform 1 from public.lots where establishment_id = p_establishment
    and id in (select lot_id from public.sale_allocations where establishment_id = p_establishment and sale_id = p_sale) order by id for update;
  for a in select al.*, sl.product_id, sl.unit_level, sl.unit_factor from public.sale_allocations al
      join public.sale_lines sl on sl.establishment_id = al.establishment_id and sl.sale_id = al.sale_id and sl.line_no = al.line_no
      where al.establishment_id = p_establishment and al.sale_id = p_sale order by al.line_no, al.lot_id loop
    insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, note, actor_id)
    values (p_establishment, a.product_id, a.lot_id, md5(p_op::text || ':void:' || a.line_no)::uuid, 'void', a.base_qty, a.unit_level, a.unit_factor,
      '#' || s.receipt_no, auth.uid());
  end loop;
  -- Lajan an soti nan kès kote li te antre a
  for m in select * from public.money_moves where establishment_id = p_establishment and sale_id = p_sale and kind in ('sale','change') loop
    insert into public.money_moves (establishment_id, session_id, kind, method, currency, amount_minor, htg_minor, rate, reference, sale_id, customer_id, actor_id)
    values (p_establishment, s.session_id, 'void', m.method, m.currency, -m.amount_minor, -m.htg_minor, m.rate, m.reference, p_sale, s.customer_id, auth.uid());
  end loop;
  if s.credit_minor > 0 then
    insert into public.customer_entries (establishment_id, customer_id, kind, amount_minor, sale_id, actor_id)
    values (p_establishment, s.customer_id, 'void', -s.credit_minor, p_sale, auth.uid());
  end if;
  perform private.audit(p_establishment, 'sale.voided', 'sale', p_sale::text, jsonb_build_object('receipt', s.receipt_no, 'total', s.total_minor, 'reason', p_reason));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('voided', true));
end $$;

-- Retou: kliyan an jwenn ranbousman an; pwodwi a RETE AN KARANTÈN (li pa tounen nan stock).
-- Ranbousman an diminye dèt vant lan an premye; rès la peye ak p_method.
create or replace function public.return_sale(p_establishment uuid, p_op uuid, p_sale uuid, p_lines jsonb, p_reason text, p_method text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','return','s',p_sale,'l',p_lines,'r',p_reason,'m',p_method); done jsonb;
  s record; item jsonb; sl record; before bigint; qty bigint; part bigint; refund bigint := 0; debt bigint := 0; money bigint;
  rid uuid := gen_random_uuid(); parts jsonb := '[]'; sid uuid;
begin
  perform private.require_write(p_establishment, 'sales.approve');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  select * into s from public.sales where establishment_id = p_establishment and id = p_sale;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sale:' || p_sale::text, 0));
  if exists (select 1 from public.sale_voids where establishment_id = p_establishment and sale_id = p_sale) then
    raise exception 'BN:already_voided' using errcode = 'P0001';
  end if;
  if length(coalesce(btrim(p_reason), '')) < 3 then raise exception 'BN:note_required' using errcode = '22023'; end if;
  -- liy yo konpare kòm ENTIJE ("1" ak "01" se menm liy), epi kantite liy yo limite
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) < 1 or jsonb_array_length(p_lines) > 200
     or exists (select 1 from jsonb_array_elements(p_lines) e where jsonb_typeof(e -> 'line_no') is distinct from 'number')
     or (select count(distinct (e ->> 'line_no')::numeric) from jsonb_array_elements(p_lines) e) <> jsonb_array_length(p_lines)
     or exists (select 1 from jsonb_array_elements(p_lines) e where (e ->> 'line_no')::numeric <> trunc((e ->> 'line_no')::numeric)) then
    raise exception 'BN:invalid_quantity' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(p_lines) loop
    select * into sl from public.sale_lines where establishment_id = p_establishment and sale_id = p_sale and line_no = (item ->> 'line_no')::int;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    select coalesce(sum(quantity), 0) into before from public.return_lines where establishment_id = p_establishment and sale_id = p_sale and line_no = sl.line_no;
    qty := (item ->> 'quantity')::bigint;
    if qty is null or qty < 1 or before + qty > sl.quantity then raise exception 'BN:return_too_many' using errcode = 'P0001'; end if;
    -- kalkil kimilatif: si yo retounen tout liy lan an plizyè fwa, total la egzak
    part := round(sl.total_minor::numeric * (before + qty) / sl.quantity)::bigint - round(sl.total_minor::numeric * before / sl.quantity)::bigint;
    refund := refund + part;
    parts := parts || jsonb_build_object('line_no', sl.line_no, 'quantity', qty, 'refund', part);
  end loop;
  if s.credit_minor > 0 then
    perform 1 from public.customers where establishment_id = p_establishment and id = s.customer_id for update;
    debt := greatest(0, least(refund,
      s.credit_minor - (select coalesce(sum(debt_part_minor), 0) from public.sale_returns where establishment_id = p_establishment and sale_id = p_sale),
      private.balance_of(p_establishment, s.customer_id)));
  end if;
  money := refund - debt;
  if money > 0 then
    if p_method is null or p_method not in ('cash','moncash','natcash') then raise exception 'BN:invalid_payment' using errcode = '22023'; end if;
    sid := private.my_open_cash(p_establishment);
  end if;
  insert into public.sale_returns (establishment_id, id, sale_id, reason, refund_minor, debt_part_minor, money_method, recorded_by)
  values (p_establishment, rid, p_sale, btrim(p_reason), refund, debt, case when money > 0 then p_method end, auth.uid());
  for item in select * from jsonb_array_elements(parts) loop
    insert into public.return_lines (establishment_id, return_id, sale_id, line_no, quantity, refund_minor)
    values (p_establishment, rid, p_sale, (item ->> 'line_no')::int, (item ->> 'quantity')::bigint, (item ->> 'refund')::bigint);
  end loop;
  if money > 0 then
    insert into public.money_moves (establishment_id, session_id, kind, method, currency, amount_minor, htg_minor, rate, sale_id, customer_id, actor_id)
    values (p_establishment, sid, 'refund', p_method, 'HTG', -money, -money, 1000000, p_sale, s.customer_id, auth.uid());
  end if;
  if debt > 0 then
    insert into public.customer_entries (establishment_id, customer_id, kind, amount_minor, sale_id, actor_id)
    values (p_establishment, s.customer_id, 'return', -debt, p_sale, auth.uid());
  end if;
  perform private.audit(p_establishment, 'sale.returned', 'sale', p_sale::text,
    jsonb_build_object('receipt', s.receipt_no, 'refund', refund, 'debt_part', debt, 'method', p_method, 'reason', p_reason));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('return_id', rid, 'refund_minor', refund, 'debt_part_minor', debt, 'money_minor', money));
end $$;

create or replace function public.decide_return(p_establishment uuid, p_op uuid, p_return_line uuid, p_decision text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','decide','l',p_return_line,'d',p_decision,'n',p_note); done jsonb; r record; a record;
  left_qty bigint; take bigint; other bigint; skip bigint;
begin
  perform private.require_write(p_establishment, 'returns.decide');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  select rl.*, sl.product_id, sl.unit_level, sl.unit_factor, sa.receipt_no into r
    from public.return_lines rl
    join public.sale_lines sl on sl.establishment_id = rl.establishment_id and sl.sale_id = rl.sale_id and sl.line_no = rl.line_no
    join public.sales sa on sa.establishment_id = rl.establishment_id and sa.id = rl.sale_id
    where rl.establishment_id = p_establishment and rl.id = p_return_line;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sale:' || r.sale_id::text, 0));
  if exists (select 1 from public.return_decisions where establishment_id = p_establishment and return_line_id = p_return_line) then
    raise exception 'BN:already_decided' using errcode = 'P0001';
  end if;
  if p_decision is null or p_decision not in ('restock','discard') then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  if p_decision = 'discard' and private.text_or_null(p_note) is null then raise exception 'BN:note_required' using errcode = '22023'; end if;
  if p_decision = 'restock' then
    perform 1 from public.lots where establishment_id = p_establishment
      and id in (select lot_id from public.sale_allocations where establishment_id = p_establishment and sale_id = r.sale_id and line_no = r.line_no)
      order by id for update;
    left_qty := r.quantity * r.unit_factor;
    -- kantite ki deja remèt nan stock pou menm liy vant lan
    select coalesce(sum(x.quantity), 0) * r.unit_factor into skip from public.return_lines x
      join public.return_decisions d on d.establishment_id = x.establishment_id and d.return_line_id = x.id and d.decision = 'restock'
      where x.establishment_id = p_establishment and x.sale_id = r.sale_id and x.line_no = r.line_no;
    -- remèt nan menm lo yo, kòmanse ak sa ki gen dat ki pi lwen an
    for a in select al.lot_id, al.base_qty, l.expiry_date from public.sale_allocations al
        join public.lots l on l.establishment_id = al.establishment_id and l.id = al.lot_id
        where al.establishment_id = p_establishment and al.sale_id = r.sale_id and al.line_no = r.line_no
        order by l.expiry_date desc nulls first, l.created_at desc, l.id desc loop
      exit when left_qty = 0;
      other := least(skip, a.base_qty); skip := skip - other;
      take := least(left_qty, a.base_qty - other);
      continue when take = 0;
      if a.expiry_date < private.haiti_today() then raise exception 'BN:already_expired' using errcode = 'P0001'; end if;
      insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, note, actor_id)
      values (p_establishment, r.product_id, a.lot_id, p_op, 'return', take, r.unit_level, r.unit_factor, '#' || r.receipt_no, auth.uid());
      left_qty := left_qty - take;
    end loop;
    if left_qty > 0 then raise exception 'BN:return_too_many' using errcode = 'P0001'; end if;
  end if;
  insert into public.return_decisions (establishment_id, return_line_id, decision, note, decided_by)
  values (p_establishment, p_return_line, p_decision, private.text_or_null(p_note), auth.uid());
  perform private.audit(p_establishment, 'return.' || p_decision, 'return_line', p_return_line::text, jsonb_build_object('receipt', r.receipt_no));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('decision', p_decision));
end $$;

create or replace function public.record_debt_payment(p_establishment uuid, p_op uuid, p_customer uuid, p_payment jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','debt','c',p_customer,'x',p_payment); done jsonb; sid uuid; bal bigint;
  method text := p_payment ->> 'method'; cur text := coalesce(p_payment ->> 'currency', 'HTG'); amount bigint := (p_payment ->> 'amount_minor')::bigint;
  rate bigint; htg bigint; ref text;
begin
  perform private.require_write(p_establishment, 'sales.create');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  sid := private.my_open_cash(p_establishment);
  perform 1 from public.customers where establishment_id = p_establishment and id = p_customer for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if method is null or method not in ('cash','moncash','natcash') or cur not in ('HTG','USD','DOP') or (method <> 'cash' and cur <> 'HTG')
     or amount is null or amount < 1 or amount > 100000000000 then raise exception 'BN:invalid_payment' using errcode = '22023'; end if;
  if method <> 'cash' then
    ref := btrim(coalesce(p_payment ->> 'reference', ''));
    if length(ref) < 3 then raise exception 'BN:reference_required' using errcode = '22023'; end if;
  end if;
  rate := private.rate_of(p_establishment, cur);
  htg := private.to_htg(amount, rate);
  bal := private.balance_of(p_establishment, p_customer);
  if htg < 1 or htg > bal then raise exception 'BN:payment_over' using errcode = 'P0001'; end if;
  insert into public.money_moves (establishment_id, session_id, kind, method, currency, amount_minor, htg_minor, rate, reference, customer_id, actor_id)
  values (p_establishment, sid, 'debt_payment', method, cur::public.currency_code, amount, htg, rate, ref, p_customer, auth.uid());
  insert into public.customer_entries (establishment_id, customer_id, kind, amount_minor, actor_id)
  values (p_establishment, p_customer, 'payment', -htg, auth.uid());
  perform private.audit(p_establishment, 'customer.payment', 'customer', p_customer::text, jsonb_build_object('htg', htg, 'method', method));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('balance_minor', bal - htg));
end $$;

-- Tout sa ekran vant lan bezwen, selon wòl moun nan.
create or replace function public.sales_snapshot(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare approver boolean; everyone boolean; decider boolean; mine record; day_start timestamptz;
begin
  if not (private.has_permission(p_establishment, 'sales.create') or private.has_permission(p_establishment, 'returns.decide')) then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  approver := private.has_permission(p_establishment, 'sales.approve');
  everyone := approver or private.has_permission(p_establishment, 'reports.finance');
  decider := private.has_permission(p_establishment, 'returns.decide');
  day_start := private.haiti_today()::timestamp at time zone 'America/Port-au-Prince';
  select * into mine from public.cash_sessions where establishment_id = p_establishment and opened_by = auth.uid() and closed_at is null;
  return jsonb_build_object(
    'settings', coalesce((select to_jsonb(c) - 'establishment_id' - 'updated_at' from public.sales_settings c where c.establishment_id = p_establishment),
      jsonb_build_object('max_discount_bp', 0, 'tax_enabled', false, 'tax_rate_bp', 1000, 'tax_included', true,
        'tax_number', null, 'usd_rate', null, 'dop_rate', null, 'receipt_footer', null)),
    'exempt', coalesce((select jsonb_agg(id) from public.products where establishment_id = p_establishment and tax_exempt), '[]'::jsonb),
    'last_counted', (select cs.counted from public.cash_sessions cs where cs.establishment_id = p_establishment and cs.closed_at is not null
      and private.has_permission(p_establishment, 'cash.own') order by cs.closed_at desc, cs.id desc limit 1),
    -- Kesye a konte kès la san li pa wè sa sistèm nan ap tann ("expected" se pou apwobatè yo).
    'session', case when mine.id is not null then jsonb_build_object('id', mine.id, 'opened_at', mine.opened_at, 'opening', mine.opening,
        'sales_count', (select count(*) from public.sales s where s.establishment_id = p_establishment and s.session_id = mine.id
          and not exists (select 1 from public.sale_voids v where v.establishment_id = p_establishment and v.sale_id = s.id)))
      || case when approver then jsonb_build_object('expected', private.cash_expected(p_establishment, mine.id)) else '{}'::jsonb end end,
    'sessions', coalesce((select jsonb_agg(x.row order by x.opened_at desc) from (
        select cs.opened_at, jsonb_build_object('id', cs.id, 'email', u.email, 'mine', cs.opened_by = auth.uid(), 'opened_at', cs.opened_at,
            'closed_at', cs.closed_at, 'note', cs.close_note,
            'counted', cs.counted, 'expected', case when cs.closed_at is not null then cs.expected
                when everyone then private.cash_expected(p_establishment, cs.id) end,
            'sales_count', t.n, 'sales_total_minor', t.total) row
        from public.cash_sessions cs
        left join auth.users u on u.id = cs.opened_by
        cross join lateral (select count(*) n, coalesce(sum(s.total_minor), 0)::bigint total from public.sales s
            where s.establishment_id = p_establishment and s.session_id = cs.id
              and not exists (select 1 from public.sale_voids v where v.establishment_id = p_establishment and v.sale_id = s.id)) t
        where cs.establishment_id = p_establishment and (everyone or cs.opened_by = auth.uid())
        order by cs.opened_at desc limit 20) x), '[]'::jsonb),
    'customers', case when private.has_permission(p_establishment, 'sales.create') then coalesce((
        select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'phone', c.phone, 'credit_limit_minor', c.credit_limit_minor,
          'balance_minor', coalesce(b.total, 0)) order by lower(c.name), c.id)
        from public.customers c
        left join (select customer_id, sum(amount_minor)::bigint total from public.customer_entries where establishment_id = p_establishment group by customer_id) b
          on b.customer_id = c.id
        where c.establishment_id = p_establishment), '[]'::jsonb) else '[]'::jsonb end,
    'approvals', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'needs', to_jsonb(a.needs), 'summary', a.summary, 'status', a.status,
          'mine', a.requested_by = auth.uid(), 'can_decide', a.requested_by <> auth.uid() and private.can_decide(p_establishment, a.needs),
          'expires_at', a.expires_at) order by a.created_at)
        from public.approval_requests a where a.establishment_id = p_establishment and a.expires_at > now()
          and ((a.requested_by = auth.uid() and a.status in ('pending','approved','rejected'))
            or (a.status = 'pending' and a.requested_by <> auth.uid() and private.can_decide(p_establishment, a.needs)))), '[]'::jsonb),
    'quarantine', case when decider or approver then coalesce((
        select jsonb_agg(jsonb_build_object('id', rl.id, 'receipt_no', s.receipt_no, 'name', sl.product_name, 'level', sl.unit_level,
          'base_unit', sl.unit_label, 'quantity', rl.quantity, 'reason', r.reason, 'created_at', r.created_at, 'regulated', sl.is_regulated) order by r.created_at)
        from public.return_lines rl
        join public.sale_returns r on r.establishment_id = rl.establishment_id and r.id = rl.return_id
        join public.sales s on s.establishment_id = rl.establishment_id and s.id = rl.sale_id
        join public.sale_lines sl on sl.establishment_id = rl.establishment_id and sl.sale_id = rl.sale_id and sl.line_no = rl.line_no
        where rl.establishment_id = p_establishment
          and not exists (select 1 from public.return_decisions d where d.establishment_id = p_establishment and d.return_line_id = rl.id)), '[]'::jsonb) else '[]'::jsonb end,
    'today', (select jsonb_build_object('count', count(*), 'total_minor', coalesce(sum(s.total_minor), 0),
        'credit_minor', coalesce(sum(s.credit_minor), 0),
        'refunds_minor', (select coalesce(sum(r.refund_minor), 0) from public.sale_returns r where r.establishment_id = p_establishment and r.created_at >= day_start
          and (everyone or r.recorded_by = auth.uid())))
      from public.sales s where s.establishment_id = p_establishment and s.created_at >= day_start and (everyone or s.cashier_id = auth.uid())
        and not exists (select 1 from public.sale_voids v where v.establishment_id = p_establishment and v.sale_id = s.id)));
end $$;

create or replace function public.sales_list(p_establishment uuid, p_before bigint default null, p_receipt bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare everyone boolean;
begin
  if not private.has_permission(p_establishment, 'sales.create') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  everyone := private.has_permission(p_establishment, 'sales.approve') or private.has_permission(p_establishment, 'reports.finance');
  return coalesce((select jsonb_agg(x.row order by x.receipt_no desc) from (
    select s.receipt_no, jsonb_build_object('id', s.id, 'receipt_no', s.receipt_no, 'total_minor', s.total_minor, 'credit_minor', s.credit_minor,
      'created_at', s.created_at, 'customer_name', c.name, 'voided', v.sale_id is not null,
      'returned_minor', (select coalesce(sum(r.refund_minor), 0) from public.sale_returns r where r.establishment_id = p_establishment and r.sale_id = s.id)) row
    from public.sales s
    left join public.customers c on c.establishment_id = s.establishment_id and c.id = s.customer_id
    left join public.sale_voids v on v.establishment_id = s.establishment_id and v.sale_id = s.id
    where s.establishment_id = p_establishment and (everyone or s.cashier_id = auth.uid())
      and (p_before is null or s.receipt_no < p_before) and (p_receipt is null or s.receipt_no = p_receipt)
    order by s.receipt_no desc limit 30) x), '[]'::jsonb);
end $$;

create or replace function public.sale_detail(p_establishment uuid, p_sale uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s record; everyone boolean;
begin
  if not private.has_permission(p_establishment, 'sales.create') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  everyone := private.has_permission(p_establishment, 'sales.approve') or private.has_permission(p_establishment, 'reports.finance');
  select * into s from public.sales where establishment_id = p_establishment and id = p_sale and (everyone or cashier_id = auth.uid());
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  return (to_jsonb(s) - 'establishment_id' - 'approval_id' - 'approved_by' - 'cashier_id') || jsonb_build_object(
    'establishment', (select jsonb_build_object('name', ph.name, 'address', ph.address, 'phone', ph.phone, 'city', ci.name)
                 from public.establishments ph join public.cities ci on ci.id = ph.city_id where ph.id = p_establishment),
    'cashier', (select split_part(u.email::text, '@', 1) from auth.users u where u.id = s.cashier_id),
    'approved', s.approved_by is not null,
    'tax_number', (select tax_number from public.sales_settings where establishment_id = p_establishment),
    'footer', (select receipt_footer from public.sales_settings where establishment_id = p_establishment),
    'customer_name', (select name from public.customers where establishment_id = p_establishment and id = s.customer_id),
    'session_open', (select closed_at is null from public.cash_sessions where establishment_id = p_establishment and id = s.session_id),
    'void', (select jsonb_build_object('reason', reason, 'at', voided_at) from public.sale_voids where establishment_id = p_establishment and sale_id = p_sale),
    'lines', (select jsonb_agg(jsonb_build_object('line_no', l.line_no, 'name', l.product_name, 'level', l.unit_level, 'base_unit', l.unit_label,
        'quantity', l.quantity, 'unit_price_minor', l.unit_price_minor, 'gross_minor', l.gross_minor, 'total_minor', l.total_minor,
        'returned', (select coalesce(sum(quantity), 0) from public.return_lines r where r.establishment_id = p_establishment and r.sale_id = p_sale and r.line_no = l.line_no))
        order by l.line_no) from public.sale_lines l where l.establishment_id = p_establishment and l.sale_id = p_sale),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('method', method, 'currency', currency, 'amount_minor', amount_minor, 'reference', reference)
        order by created_at, id) from public.money_moves where establishment_id = p_establishment and sale_id = p_sale and kind = 'sale'), '[]'::jsonb),
    'returns', coalesce((select jsonb_agg(jsonb_build_object('refund_minor', refund_minor, 'debt_part_minor', debt_part_minor, 'method', money_method,
        'reason', reason, 'at', created_at) order by created_at) from public.sale_returns where establishment_id = p_establishment and sale_id = p_sale), '[]'::jsonb));
end $$;

do $do$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'private'::regnamespace
      and p.proname in ('next_no','number_movement','rate_of','to_htg','balance_of','my_open_cash','cash_expected','check_cash_amounts','quote_sale','sale_fingerprint','can_decide') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('save_sales_settings','set_product_tax','save_customer','open_cash','close_cash','quote_sale','request_approval','decide_approval',
        'create_sale','void_sale','return_sale','decide_return','record_debt_payment','sales_snapshot','sales_list','sale_detail') loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $do$;

-- ===== migrations/0008_purchasing.sql =====
-- Faz 5B: acha ak founisè.
--  * Founisè, bon lachat (komand), resepsyon machandiz, dèt founisè, istorik pri acha.
--  * Resepsyon an mete stock la nan menm fonksyon ak "stock_in" (private.write_stock_in): menm règ lo, ekspirasyon, pwodui kontwole.
--  * Tout pri acha yo gen koze ak "costs.view": sèlman wòl ki gen dwa sa a wè oswa ekri yo.
--  * Resepsyon, liy resepsyon ak jounal founisè yo: ajoute sèlman (pa gen modifikasyon).
--  * Pa gen okenn aksè dirèk sou tablo yo: tout pase nan fonksyon ki verifye wòl la ak famasi a.
--  * Peman founisè yo PA lye ak kès la (yo pa soti nan tiwa a).

-- ---------- Tablo yo ----------
create table if not exists public.suppliers (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null,
  name text not null check (length(btrim(name)) between 2 and 120),
  phone text check (length(phone) <= 40),
  email text check (length(email) <= 120),
  address text check (length(address) <= 200),
  notes text check (length(notes) <= 500),
  status text not null default 'active' check (status in ('active','archived')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (establishment_id, id)
);
create unique index if not exists suppliers_active_name on public.suppliers (establishment_id, lower(btrim(name))) where status = 'active';

create table if not exists public.purchase_orders (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null,
  no bigint not null,
  supplier_id uuid not null,
  status text not null default 'draft' check (status in ('draft','ordered','partial','received','closed','cancelled')),
  currency public.currency_code not null,
  expected_date date,
  note text check (length(note) <= 500),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  ordered_at timestamptz,
  closed_at timestamptz,
  primary key (establishment_id, id),
  unique (establishment_id, no),
  foreign key (establishment_id, supplier_id) references public.suppliers (establishment_id, id)
);
create index if not exists po_supplier_idx on public.purchase_orders (establishment_id, supplier_id);

create table if not exists public.po_lines (
  establishment_id uuid not null,
  po_id uuid not null,
  line_no int not null check (line_no between 1 and 200),
  product_id uuid not null,
  level text not null,
  quantity bigint not null check (quantity between 1 and 1000000),
  unit_cost_minor bigint not null check (unit_cost_minor between 0 and 100000000000),
  primary key (establishment_id, po_id, line_no),
  foreign key (establishment_id, po_id) references public.purchase_orders (establishment_id, id),
  foreign key (establishment_id, product_id) references public.products (establishment_id, id)
);

create table if not exists public.goods_receipts (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null,
  no bigint not null,
  supplier_id uuid not null,
  po_id uuid,
  invoice_no text check (length(invoice_no) between 1 and 60),
  currency public.currency_code not null,
  total_minor bigint not null check (total_minor between 0 and 100000000000000),
  note text check (length(note) <= 500),
  actor_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  unique (establishment_id, no),
  foreign key (establishment_id, supplier_id) references public.suppliers (establishment_id, id),
  foreign key (establishment_id, po_id) references public.purchase_orders (establishment_id, id)
);
create unique index if not exists receipts_invoice_once on public.goods_receipts (establishment_id, supplier_id, lower(btrim(invoice_no))) where invoice_no is not null;
create index if not exists receipts_po_idx on public.goods_receipts (establishment_id, po_id);

create table if not exists public.receipt_lines (
  establishment_id uuid not null,
  receipt_id uuid not null,
  line_no int not null check (line_no between 1 and 200),
  po_line_no int,
  product_id uuid not null,
  level text not null,
  quantity bigint not null check (quantity between 1 and 1000000),
  unit_cost_minor bigint not null check (unit_cost_minor between 0 and 100000000000),
  lot_number text,
  expiry_date date,
  movement_id bigint not null,
  primary key (establishment_id, receipt_id, line_no),
  foreign key (establishment_id, receipt_id) references public.goods_receipts (establishment_id, id),
  foreign key (establishment_id, product_id) references public.products (establishment_id, id),
  foreign key (establishment_id, movement_id) references public.stock_movements (establishment_id, id)
);
create index if not exists receipt_lines_product_idx on public.receipt_lines (establishment_id, product_id);

create table if not exists public.supplier_entries (
  establishment_id uuid not null,
  id uuid not null,
  supplier_id uuid not null,
  kind text not null check (kind in ('invoice','payment')),
  currency public.currency_code not null,
  amount_minor bigint not null check (amount_minor <> 0 and abs(amount_minor) <= 100000000000000),   -- + dèt, - peman
  receipt_id uuid,
  method text check (method in ('cash','moncash','natcash','bank','check','other')),
  reference text check (length(reference) <= 80),
  note text check (length(note) <= 300),
  actor_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  check ((kind = 'invoice' and amount_minor > 0) or (kind = 'payment' and amount_minor < 0)),
  foreign key (establishment_id, supplier_id) references public.suppliers (establishment_id, id),
  foreign key (establishment_id, receipt_id) references public.goods_receipts (establishment_id, id)
);
create index if not exists supplier_entries_idx on public.supplier_entries (establishment_id, supplier_id, currency);

do $do$
declare t text;
begin
  foreach t in array array['goods_receipts','receipt_lines','supplier_entries'] loop
    execute format('create or replace trigger %I before update or delete on public.%I for each row execute function private.forbid_change()', t || '_append_only', t);
    execute format('create or replace trigger %I before truncate on public.%I for each statement execute function private.forbid_change()', t || '_no_truncate', t);
  end loop;
  foreach t in array array['suppliers','purchase_orders','po_lines','goods_receipts','receipt_lines','supplier_entries'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $do$;

-- ---------- Fonksyon entèn ----------
create or replace function private.require_buy_write(p uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_write(p, 'purchasing.manage');
  if not private.has_permission(p, 'costs.view') then raise exception 'BN:costs_forbidden' using errcode = '42501'; end if;
end $$;

create or replace function private.require_buy_read(p uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not (private.has_permission(p, 'purchasing.manage') and private.has_permission(p, 'costs.view')) then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
end $$;

-- Nonb antye sèlman (JSON nimerik), nan entèval la.
create or replace function private.nat(v jsonb, lo bigint, hi bigint, err text default 'invalid_quantity') returns bigint
language plpgsql immutable set search_path = '' as $$
declare r bigint;
begin
  if v is null or jsonb_typeof(v) <> 'number' or (v #>> '{}') !~ '^[0-9]{1,15}$' then raise exception 'BN:%', err using errcode = '22023'; end if;
  r := (v #>> '{}')::bigint;
  if r < lo or r > hi then raise exception 'BN:%', err using errcode = '22023'; end if;
  return r;
end $$;

create or replace function private.valid_currency(v text) returns public.currency_code
language plpgsql immutable set search_path = '' as $$
begin
  if v is null or v not in ('HTG','USD','DOP') then raise exception 'BN:invalid_currency' using errcode = '22023'; end if;
  return v::public.currency_code;
end $$;

-- Sa ki resevwa pou chak liy bon lachat la (nan nivo inite liy lan).
create or replace function private.po_received(p uuid, po uuid, ln int) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(rl.quantity), 0)::bigint from public.receipt_lines rl
  join public.goods_receipts gr on gr.establishment_id = rl.establishment_id and gr.id = rl.receipt_id
  where gr.establishment_id = p and gr.po_id = po and rl.po_line_no = ln;
$$;

create or replace function private.supplier_balance(p uuid, s uuid, cur public.currency_code) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount_minor), 0)::bigint from public.supplier_entries where establishment_id = p and supplier_id = s and currency = cur;
$$;

-- ---------- RPC: founisè ----------
create or replace function public.save_supplier(p_establishment uuid, p_supplier jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare sid uuid := (p_supplier ->> 'id')::uuid; old public.suppliers%rowtype; st text := coalesce(p_supplier ->> 'status', 'active'); nm text := btrim(p_supplier ->> 'name');
begin
  perform private.require_buy_write(p_establishment);
  if sid is null or st not in ('active','archived') or nm is null or length(nm) < 2 or length(nm) > 120 then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('supplier:' || p_establishment::text, 0));
  select * into old from public.suppliers where establishment_id = p_establishment and id = sid for update;
  if st = 'active' and exists (select 1 from public.suppliers s where s.establishment_id = p_establishment and s.status = 'active' and s.id <> sid and lower(btrim(s.name)) = lower(nm)) then
    raise exception 'BN:duplicate_name' using errcode = 'P0001';
  end if;
  insert into public.suppliers (establishment_id, id, name, phone, email, address, notes, status, created_by)
  values (p_establishment, sid, nm, private.text_or_null(p_supplier ->> 'phone'), private.text_or_null(p_supplier ->> 'email'),
    private.text_or_null(p_supplier ->> 'address'), private.text_or_null(p_supplier ->> 'notes'), st, auth.uid())
  on conflict (establishment_id, id) do update set name = excluded.name, phone = excluded.phone, email = excluded.email,
    address = excluded.address, notes = excluded.notes, status = excluded.status, updated_at = now();
  perform private.audit(p_establishment, case when old.id is null then 'supplier.created' when old.status <> st then 'supplier.' || st else 'supplier.updated' end,
    'supplier', sid::text, jsonb_build_object('name', nm));
  return sid;
end $$;

-- ---------- RPC: bon lachat ----------
create or replace function public.save_po(p_establishment uuid, p_po jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pid uuid := (p_po ->> 'id')::uuid; sid uuid := (p_po ->> 'supplier_id')::uuid; cur public.currency_code; old public.purchase_orders%rowtype;
  l jsonb; n int := 0; pr record; qty bigint; cost bigint; lv text; seen text[] := '{}'; arr jsonb := p_po -> 'lines'; exp date;
begin
  perform private.require_buy_write(p_establishment);
  if pid is null or sid is null or arr is null or jsonb_typeof(arr) <> 'array' then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  cur := private.valid_currency(p_po ->> 'currency');
  if jsonb_array_length(arr) < 1 or jsonb_array_length(arr) > 200 then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  if (p_po ->> 'expected_date') is not null then exp := (p_po ->> 'expected_date')::date; end if;
  perform pg_advisory_xact_lock(hashtextextended('po:' || p_establishment::text || pid::text, 0));
  if not exists (select 1 from public.suppliers where establishment_id = p_establishment and id = sid and status = 'active') then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  select * into old from public.purchase_orders where establishment_id = p_establishment and id = pid for update;
  if found then
    if old.status <> 'draft' then raise exception 'BN:not_draft' using errcode = 'P0001'; end if;
    update public.purchase_orders set supplier_id = sid, currency = cur, expected_date = exp, note = private.text_or_null(p_po ->> 'note') where establishment_id = p_establishment and id = pid;
    delete from public.po_lines where establishment_id = p_establishment and po_id = pid;
  else
    insert into public.purchase_orders (establishment_id, id, no, supplier_id, currency, expected_date, note, created_by)
    values (p_establishment, pid, private.next_no(p_establishment, 'po'), sid, cur, exp, private.text_or_null(p_po ->> 'note'), auth.uid());
  end if;
  for l in select * from jsonb_array_elements(arr) loop
    n := n + 1;
    qty := private.nat(l -> 'quantity', 1, 1000000, 'invalid_quantity');
    cost := private.nat(l -> 'unit_cost_minor', 0, 100000000000, 'invalid_cost');
    if cost * qty > 100000000000 then raise exception 'BN:invalid_cost' using errcode = '22023'; end if;
    lv := coalesce(l ->> 'level', 'base');
    select p.id, p.status into pr from public.products p where p.establishment_id = p_establishment and p.id = (l ->> 'product_id')::uuid;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    if pr.status <> 'active' then raise exception 'BN:archived' using errcode = 'P0001'; end if;
    if not exists (select 1 from public.product_units u where u.establishment_id = p_establishment and u.product_id = pr.id and u.level = lv) then
      raise exception 'BN:invalid_units' using errcode = '22023';
    end if;
    if (pr.id::text || '|' || lv) = any (seen) then raise exception 'BN:duplicate_line' using errcode = '22023'; end if;
    seen := seen || (pr.id::text || '|' || lv);
    insert into public.po_lines (establishment_id, po_id, line_no, product_id, level, quantity, unit_cost_minor) values (p_establishment, pid, n, pr.id, lv, qty, cost);
  end loop;
  perform private.audit(p_establishment, case when old.id is null then 'po.created' else 'po.updated' end, 'purchase_order', pid::text, jsonb_build_object('lines', n));
  return pid;
end $$;

create or replace function public.order_po(p_establishment uuid, p_po uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare po public.purchase_orders%rowtype;
begin
  perform private.require_buy_write(p_establishment);
  select * into po from public.purchase_orders where establishment_id = p_establishment and id = p_po for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if po.status <> 'draft' then raise exception 'BN:invalid_state' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.po_lines where establishment_id = p_establishment and po_id = p_po) then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  update public.purchase_orders set status = 'ordered', ordered_at = now() where establishment_id = p_establishment and id = p_po;
  perform private.audit(p_establishment, 'po.ordered', 'purchase_order', p_po::text, jsonb_build_object('no', po.no));
end $$;

create or replace function public.cancel_po(p_establishment uuid, p_po uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare po public.purchase_orders%rowtype;
begin
  perform private.require_buy_write(p_establishment);
  select * into po from public.purchase_orders where establishment_id = p_establishment and id = p_po for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if po.status not in ('draft','ordered') then raise exception 'BN:invalid_state' using errcode = 'P0001'; end if;
  if exists (select 1 from public.goods_receipts where establishment_id = p_establishment and po_id = p_po) then raise exception 'BN:has_receipts' using errcode = 'P0001'; end if;
  update public.purchase_orders set status = 'cancelled', closed_at = now() where establishment_id = p_establishment and id = p_po;
  perform private.audit(p_establishment, 'po.cancelled', 'purchase_order', p_po::text, jsonb_build_object('no', po.no, 'reason', left(p_reason, 200)));
end $$;

-- Fèmen yon bon ki resevwa yon pati sèlman (sa ki rete a pa pral vini).
create or replace function public.close_po(p_establishment uuid, p_po uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare po public.purchase_orders%rowtype;
begin
  perform private.require_buy_write(p_establishment);
  select * into po from public.purchase_orders where establishment_id = p_establishment and id = p_po for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if po.status <> 'partial' then raise exception 'BN:invalid_state' using errcode = 'P0001'; end if;
  update public.purchase_orders set status = 'closed', closed_at = now() where establishment_id = p_establishment and id = p_po;
  perform private.audit(p_establishment, 'po.closed', 'purchase_order', p_po::text, jsonb_build_object('no', po.no, 'reason', left(p_reason, 200)));
end $$;

-- ---------- RPC: resepsyon machandiz ----------
-- id resepsyon an = p_op (aparèy la kreye l). Menm demann lan pa janm antre stock la de fwa.
create or replace function public.receive_goods(p_establishment uuid, p_op uuid, p_receipt jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','receive','x',p_receipt); done jsonb;
  sid uuid := (p_receipt ->> 'supplier_id')::uuid; poid uuid := (p_receipt ->> 'po_id')::uuid; cur public.currency_code;
  sup public.suppliers%rowtype; po public.purchase_orders%rowtype; arr jsonb := p_receipt -> 'lines'; l jsonb; n int := 0; total bigint := 0;
  qty bigint; cost bigint; pln int; inv text := private.text_or_null(p_receipt ->> 'invoice_no'); rno bigint; mid bigint; st text;
  lines jsonb := '[]'::jsonb; have bigint; got bigint; rid uuid := p_op; pol public.po_lines%rowtype; lv text; expd date; lotn text;
begin
  perform private.require_buy_write(p_establishment);
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  if sid is null or arr is null or jsonb_typeof(arr) <> 'array' or jsonb_array_length(arr) < 1 or jsonb_array_length(arr) > 200 then
    raise exception 'BN:invalid_operation' using errcode = '22023';
  end if;
  if inv is not null and length(inv) > 60 then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  select * into sup from public.suppliers where establishment_id = p_establishment and id = sid for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if poid is not null then
    select * into po from public.purchase_orders where establishment_id = p_establishment and id = poid for update;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    if po.status not in ('ordered','partial') then raise exception 'BN:invalid_state' using errcode = 'P0001'; end if;
    if po.supplier_id <> sid then raise exception 'BN:supplier_mismatch' using errcode = 'P0001'; end if;
    cur := po.currency;
    if (p_receipt ->> 'currency') is not null and (p_receipt ->> 'currency') <> cur::text then raise exception 'BN:invalid_currency' using errcode = '22023'; end if;
  else
    cur := private.valid_currency(p_receipt ->> 'currency');
  end if;
  if inv is not null and exists (select 1 from public.goods_receipts g where g.establishment_id = p_establishment and g.supplier_id = sid and lower(btrim(g.invoice_no)) = lower(btrim(inv))) then
    raise exception 'BN:duplicate_invoice' using errcode = 'P0001';
  end if;
  -- Pas 1: verifye tout liy yo anvan nou ekri anyen.
  for l in select * from jsonb_array_elements(arr) loop
    n := n + 1;
    qty := private.nat(l -> 'quantity', 1, 1000000, 'invalid_quantity');
    cost := private.nat(l -> 'unit_cost_minor', 0, 100000000000, 'invalid_cost');
    if cost * qty > 100000000000 then raise exception 'BN:invalid_cost' using errcode = '22023'; end if;
    total := total + cost * qty;
    lv := coalesce(l ->> 'level', 'base');
    if poid is null then
      if (l ->> 'po_line_no') is not null then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
    else
      pln := private.nat(l -> 'po_line_no', 1, 200, 'invalid_operation')::int;
      select * into pol from public.po_lines where establishment_id = p_establishment and po_id = poid and line_no = pln;
      if not found or pol.product_id <> (l ->> 'product_id')::uuid or pol.level <> lv then raise exception 'BN:po_line_mismatch' using errcode = 'P0001'; end if;
      have := private.po_received(p_establishment, poid, pln);
      got := coalesce((select sum(private.nat(x -> 'quantity', 1, 1000000, 'invalid_quantity')) from jsonb_array_elements(arr) x where (x ->> 'po_line_no')::int = pln), 0);
      if have + got > pol.quantity then raise exception 'BN:over_receipt' using errcode = 'P0001'; end if;
    end if;
    lines := lines || jsonb_build_array(jsonb_build_object('line_no', n, 'po_line_no', pln, 'product_id', l ->> 'product_id', 'level', lv, 'quantity', qty, 'cost', cost,
      'lot', private.text_or_null(l ->> 'lot_number'), 'expiry', l ->> 'expiry'));
    pln := null;
  end loop;
  rno := private.next_no(p_establishment, 'receipt');
  insert into public.goods_receipts (establishment_id, id, no, supplier_id, po_id, invoice_no, currency, total_minor, note, actor_id)
  values (p_establishment, rid, rno, sid, poid, inv, cur, total, private.text_or_null(p_receipt ->> 'note'), auth.uid());
  -- Pas 2: mete stock la (menm règ ak stock_in: lo, ekspirasyon, pwodui kontwole).
  for l in select * from jsonb_array_elements(lines) loop
    mid := private.write_stock_in(p_establishment, md5(p_op::text || ':rcv:' || (l ->> 'line_no'))::uuid, jsonb_build_object(
      'product_id', l ->> 'product_id', 'level', l ->> 'level', 'quantity', (l ->> 'quantity')::bigint,
      'lot_number', l ->> 'lot', 'expiry', l ->> 'expiry', 'cost_minor', (l ->> 'cost')::bigint * (l ->> 'quantity')::bigint,
      'cost_currency', cur::text, 'supplier', sup.name, 'note', 'Resepsyon #' || rno));
    lotn := l ->> 'lot';
    expd := case when (l ->> 'expiry') is null then null else (l ->> 'expiry')::date end;
    insert into public.receipt_lines (establishment_id, receipt_id, line_no, po_line_no, product_id, level, quantity, unit_cost_minor, lot_number, expiry_date, movement_id)
    values (p_establishment, rid, (l ->> 'line_no')::int, (l ->> 'po_line_no')::int, (l ->> 'product_id')::uuid, l ->> 'level', (l ->> 'quantity')::bigint,
      (l ->> 'cost')::bigint, lotn, expd, mid);
  end loop;
  if total > 0 then
    insert into public.supplier_entries (establishment_id, id, supplier_id, kind, currency, amount_minor, receipt_id, actor_id)
    values (p_establishment, md5(p_op::text || ':inv')::uuid, sid, 'invoice', cur, total, rid, auth.uid());
  end if;
  st := null;
  if poid is not null then
    st := case when exists (select 1 from public.po_lines pl where pl.establishment_id = p_establishment and pl.po_id = poid and private.po_received(p_establishment, poid, pl.line_no) < pl.quantity)
      then 'partial' else 'received' end;
    update public.purchase_orders set status = st, closed_at = case when st = 'received' then now() else null end where establishment_id = p_establishment and id = poid;
  end if;
  perform private.audit(p_establishment, 'purchase.received', 'goods_receipt', rid::text, jsonb_build_object('no', rno, 'supplier', sup.name, 'lines', n, 'po', po.no));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('receipt_id', rid, 'no', rno, 'total_minor', total, 'po_status', st));
end $$;

-- ---------- RPC: peman founisè ----------
create or replace function public.pay_supplier(p_establishment uuid, p_op uuid, p_payment jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','supplier_pay','x',p_payment); done jsonb; sid uuid := (p_payment ->> 'supplier_id')::uuid; cur public.currency_code;
  amt bigint; bal bigint; meth text := coalesce(p_payment ->> 'method', 'cash');
begin
  perform private.require_buy_write(p_establishment);
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  if sid is null or meth not in ('cash','moncash','natcash','bank','check','other') then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  cur := private.valid_currency(p_payment ->> 'currency');
  amt := private.nat(p_payment -> 'amount_minor', 1, 100000000000000, 'invalid_amount');
  perform 1 from public.suppliers where establishment_id = p_establishment and id = sid for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  bal := private.supplier_balance(p_establishment, sid, cur);
  if amt > bal then raise exception 'BN:overpay' using errcode = 'P0001'; end if;
  insert into public.supplier_entries (establishment_id, id, supplier_id, kind, currency, amount_minor, method, reference, note, actor_id)
  values (p_establishment, p_op, sid, 'payment', cur, -amt, meth, private.text_or_null(p_payment ->> 'reference'), private.text_or_null(p_payment ->> 'note'), auth.uid());
  perform private.audit(p_establishment, 'supplier.paid', 'supplier', sid::text, jsonb_build_object('amount_minor', amt, 'currency', cur, 'method', meth));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('entry_id', p_op, 'balance_minor', bal - amt));
end $$;

-- ---------- Lekti ----------
create or replace function public.purchasing_snapshot(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_buy_read(p_establishment);
  return jsonb_build_object(
    'suppliers', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'phone', s.phone, 'email', s.email, 'address', s.address,
        'notes', s.notes, 'status', s.status,
        'balances', coalesce((select jsonb_object_agg(b.currency, b.bal) from (
            select e.currency::text as currency, sum(e.amount_minor)::bigint as bal from public.supplier_entries e
            where e.establishment_id = p_establishment and e.supplier_id = s.id group by e.currency having sum(e.amount_minor) <> 0) b), '{}'::jsonb))
        order by lower(s.name)) from public.suppliers s where s.establishment_id = p_establishment), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(o order by o.no desc) from (
        select po.id, po.no, po.supplier_id, po.status, po.currency, po.expected_date, po.created_at, po.ordered_at,
          (select coalesce(sum(pl.quantity * pl.unit_cost_minor), 0)::bigint from public.po_lines pl where pl.establishment_id = po.establishment_id and pl.po_id = po.id) as total_minor,
          (select count(*)::int from public.po_lines pl where pl.establishment_id = po.establishment_id and pl.po_id = po.id) as lines
        from public.purchase_orders po where po.establishment_id = p_establishment order by po.no desc limit 200) o), '[]'::jsonb),
    'receipts', coalesce((select jsonb_agg(r order by r.no desc) from (
        select g.id, g.no, g.supplier_id, g.po_id, g.invoice_no, g.currency, g.total_minor, g.created_at
        from public.goods_receipts g where g.establishment_id = p_establishment order by g.no desc limit 200) r), '[]'::jsonb));
end $$;

create or replace function public.purchase_detail(p_establishment uuid, p_po uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare po public.purchase_orders%rowtype;
begin
  perform private.require_buy_read(p_establishment);
  select * into po from public.purchase_orders where establishment_id = p_establishment and id = p_po;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  return jsonb_build_object('id', po.id, 'no', po.no, 'supplier_id', po.supplier_id, 'status', po.status, 'currency', po.currency,
    'expected_date', po.expected_date, 'note', po.note, 'created_at', po.created_at, 'ordered_at', po.ordered_at,
    'lines', coalesce((select jsonb_agg(jsonb_build_object('line_no', pl.line_no, 'product_id', pl.product_id, 'level', pl.level, 'quantity', pl.quantity,
        'unit_cost_minor', pl.unit_cost_minor, 'received', private.po_received(p_establishment, po.id, pl.line_no)) order by pl.line_no)
      from public.po_lines pl where pl.establishment_id = p_establishment and pl.po_id = po.id), '[]'::jsonb),
    'receipts', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'no', g.no, 'invoice_no', g.invoice_no, 'total_minor', g.total_minor, 'created_at', g.created_at) order by g.no)
      from public.goods_receipts g where g.establishment_id = p_establishment and g.po_id = po.id), '[]'::jsonb));
end $$;

create or replace function public.receipt_detail(p_establishment uuid, p_receipt uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g public.goods_receipts%rowtype;
begin
  perform private.require_buy_read(p_establishment);
  select * into g from public.goods_receipts where establishment_id = p_establishment and id = p_receipt;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  return jsonb_build_object('id', g.id, 'no', g.no, 'supplier_id', g.supplier_id, 'po_id', g.po_id, 'invoice_no', g.invoice_no, 'currency', g.currency,
    'total_minor', g.total_minor, 'note', g.note, 'created_at', g.created_at,
    'lines', coalesce((select jsonb_agg(jsonb_build_object('line_no', rl.line_no, 'product_id', rl.product_id, 'name', pr.name, 'level', rl.level,
        'quantity', rl.quantity, 'unit_cost_minor', rl.unit_cost_minor, 'lot_number', rl.lot_number, 'expiry', rl.expiry_date) order by rl.line_no)
      from public.receipt_lines rl join public.products pr on pr.establishment_id = rl.establishment_id and pr.id = rl.product_id
      where rl.establishment_id = p_establishment and rl.receipt_id = g.id), '[]'::jsonb));
end $$;

create or replace function public.supplier_ledger(p_establishment uuid, p_supplier uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_buy_read(p_establishment);
  if not exists (select 1 from public.suppliers where establishment_id = p_establishment and id = p_supplier) then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  return coalesce((select jsonb_agg(x order by x.at desc) from (
    select e.id, e.kind, e.currency, e.amount_minor, e.method, e.reference, e.note, e.receipt_id, e.created_at as at, g.no as receipt_no, g.invoice_no
    from public.supplier_entries e left join public.goods_receipts g on g.establishment_id = e.establishment_id and g.id = e.receipt_id
    where e.establishment_id = p_establishment and e.supplier_id = p_supplier order by e.created_at desc limit 200) x), '[]'::jsonb);
end $$;

-- Istorik pri acha yon pwodui. Mwayèn nan se mwayèn pondere resepsyon yo, PA valè stock la.
create or replace function public.product_cost_history(p_establishment uuid, p_product uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_buy_read(p_establishment);
  if not exists (select 1 from public.products where establishment_id = p_establishment and id = p_product) then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'history', coalesce((select jsonb_agg(h order by h.at desc) from (
      select g.id as receipt_id, g.no as receipt_no, g.created_at as at, s.name as supplier, g.currency, rl.level, rl.quantity, rl.unit_cost_minor,
        (rc.cost_minor::numeric / rc.quantity)::numeric(20,4) as per_base_minor
      from public.receipt_lines rl
      join public.goods_receipts g on g.establishment_id = rl.establishment_id and g.id = rl.receipt_id
      join public.suppliers s on s.establishment_id = g.establishment_id and s.id = g.supplier_id
      join public.stock_receipt_costs rc on rc.establishment_id = rl.establishment_id and rc.movement_id = rl.movement_id
      where rl.establishment_id = p_establishment and rl.product_id = p_product order by g.created_at desc limit 50) h), '[]'::jsonb),
    'average', coalesce((select jsonb_object_agg(a.currency, a.avg_minor) from (
      select g.currency::text as currency, round(sum(rc.cost_minor)::numeric / sum(rc.quantity), 2) as avg_minor
      from public.receipt_lines rl
      join public.goods_receipts g on g.establishment_id = rl.establishment_id and g.id = rl.receipt_id
      join public.stock_receipt_costs rc on rc.establishment_id = rl.establishment_id and rc.movement_id = rl.movement_id
      where rl.establishment_id = p_establishment and rl.product_id = p_product group by g.currency) a), '{}'::jsonb));
end $$;

do $do$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'private'::regnamespace
      and p.proname in ('require_buy_write','require_buy_read','nat','valid_currency','po_received','supplier_balance') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('save_supplier','save_po','order_po','cancel_po','close_po','receive_goods','pay_supplier','purchasing_snapshot','purchase_detail','receipt_detail','supplier_ledger','product_cost_history') loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $do$;

-- ===== migrations/0009_finance.sql =====
-- Faz 5C: depans ak rapò finansye.
--  * Depans yo: ajoute sèlman. Yon depans pa janm efase; li anile ak yon rezon (expense_voids).
--  * Rapò a kalkile sou sèvè a (pa sou telefòn nan) epi li make tout bagay kòm ESTIMASYON.
--  * Pwofi brit = vant san taks - retou - pri acha machandiz ki vann (foto pri a nan sale_costs).
--    Lè yon retou retounen nan stock (restock), pri machandiz la retire nan pri kout la.
--  * Pri an USD/DOP konvèti ak to aktyèl la (sales_settings). Si pa gen to, montan an pa konte epi li parèt apa.
--  * Dwa: reports.finance (+ costs.view pou rapò a). Pa gen aksè dirèk sou tablo yo.

create table if not exists public.expenses (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null,
  no bigint not null,
  category text not null check (category in ('rent','salaries','utilities','transport','supplies','taxes','maintenance','other')),
  amount_minor bigint not null check (amount_minor between 1 and 1000000000000),
  currency public.currency_code not null,
  spent_on date not null,
  method text check (method in ('cash','moncash','natcash','bank','check','other')),
  note text check (length(note) <= 300),
  actor_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  unique (establishment_id, no)
);
create index if not exists expenses_day_idx on public.expenses (establishment_id, spent_on);

create table if not exists public.expense_voids (
  establishment_id uuid not null,
  expense_id uuid not null,
  reason text not null check (length(btrim(reason)) between 3 and 300),
  voided_by uuid not null,
  voided_at timestamptz not null default now(),
  primary key (establishment_id, expense_id),
  foreign key (establishment_id, expense_id) references public.expenses (establishment_id, id)
);

do $do$
declare t text;
begin
  foreach t in array array['expenses','expense_voids'] loop
    execute format('create or replace trigger %I before update or delete on public.%I for each row execute function private.forbid_change()', t || '_append_only', t);
    execute format('create or replace trigger %I before truncate on public.%I for each statement execute function private.forbid_change()', t || '_no_truncate', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $do$;

create or replace function private.require_fin_read(p uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not (private.has_permission(p, 'reports.finance') and private.has_permission(p, 'costs.view')) then raise exception 'BN:forbidden' using errcode = '42501'; end if;
end $$;

-- Konvèti nan HTG ak to aktyèl la. Retounen null si pa gen to.
create or replace function private.to_htg(p uuid, cur public.currency_code, amount bigint) returns bigint
language sql stable security definer set search_path = '' as $$
  select case when amount is null then null when cur = 'HTG' then amount
    else (select round(amount::numeric * case cur when 'USD' then s.usd_rate when 'DOP' then s.dop_rate end / 1000000)::bigint
          from public.sales_settings s where s.establishment_id = p) end;
$$;

create or replace function public.add_expense(p_establishment uuid, p_op uuid, p_expense jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','expense','x',p_expense); done jsonb; cat text := p_expense ->> 'category'; amt bigint; cur public.currency_code;
  day date; meth text := p_expense ->> 'method'; n bigint;
begin
  perform private.require_write(p_establishment, 'reports.finance');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  if cat is null or cat not in ('rent','salaries','utilities','transport','supplies','taxes','maintenance','other') then raise exception 'BN:invalid_category' using errcode = '22023'; end if;
  if meth is not null and meth not in ('cash','moncash','natcash','bank','check','other') then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  amt := private.nat(p_expense -> 'amount_minor', 1, 1000000000000, 'invalid_amount');
  cur := private.valid_currency(p_expense ->> 'currency');
  day := (p_expense ->> 'spent_on')::date;
  if day is null or day > private.haiti_today() or day < private.haiti_today() - 400 then raise exception 'BN:invalid_date' using errcode = '22023'; end if;
  n := private.next_no(p_establishment, 'expense');
  insert into public.expenses (establishment_id, id, no, category, amount_minor, currency, spent_on, method, note, actor_id)
  values (p_establishment, p_op, n, cat, amt, cur, day, meth, private.text_or_null(p_expense ->> 'note'), auth.uid());
  perform private.audit(p_establishment, 'expense.added', 'expense', p_op::text, jsonb_build_object('no', n, 'category', cat, 'amount_minor', amt, 'currency', cur));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('id', p_op, 'no', n));
end $$;

create or replace function public.void_expense(p_establishment uuid, p_op uuid, p_expense uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','expense_void','x',jsonb_build_object('e',p_expense,'r',p_reason)); done jsonb; e public.expenses%rowtype;
begin
  perform private.require_write(p_establishment, 'reports.finance');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  if p_reason is null or length(btrim(p_reason)) < 3 or length(btrim(p_reason)) > 300 then raise exception 'BN:invalid_reason' using errcode = '22023'; end if;
  select * into e from public.expenses where establishment_id = p_establishment and id = p_expense for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if exists (select 1 from public.expense_voids where establishment_id = p_establishment and expense_id = p_expense) then raise exception 'BN:already_voided' using errcode = 'P0001'; end if;
  insert into public.expense_voids (establishment_id, expense_id, reason, voided_by) values (p_establishment, p_expense, btrim(p_reason), auth.uid());
  perform private.audit(p_establishment, 'expense.voided', 'expense', p_expense::text, jsonb_build_object('no', e.no, 'reason', left(btrim(p_reason), 200)));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('id', p_expense));
end $$;

create or replace function public.list_expenses(p_establishment uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_fin_read(p_establishment);
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 400 then raise exception 'BN:invalid_range' using errcode = '22023'; end if;
  return coalesce((select jsonb_agg(x order by x.spent_on desc, x.no desc) from (
    select e.id, e.no, e.category, e.amount_minor, e.currency, e.spent_on, e.method, e.note, e.created_at,
      (v.expense_id is not null) as voided, v.reason as void_reason
    from public.expenses e left join public.expense_voids v on v.establishment_id = e.establishment_id and v.expense_id = e.id
    where e.establishment_id = p_establishment and e.spent_on between p_from and p_to order by e.spent_on desc, e.no desc limit 500) x), '[]'::jsonb);
end $$;

-- Rapò finansye (ESTIMASYON). Jou yo se jou Ayiti.
create or replace function public.finance_report(p_establishment uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare res jsonb; tz constant text := 'America/Port-au-Prince';
begin
  perform private.require_fin_read(p_establishment);
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 400 then raise exception 'BN:invalid_range' using errcode = '22023'; end if;
  with
  sl as (
    select s.id, (s.created_at at time zone tz)::date as d, s.total_minor, s.tax_minor, s.discount_minor, s.credit_minor
    from public.sales s
    where s.establishment_id = p_establishment and (s.created_at at time zone tz)::date between p_from and p_to
      and not exists (select 1 from public.sale_voids v where v.establishment_id = s.establishment_id and v.sale_id = s.id)),
  sc as (
    select sl.d, c.currency, c.cost_minor from public.sale_costs c join sl on sl.id = c.sale_id where c.establishment_id = p_establishment),
  rt as (
    select (r.created_at at time zone tz)::date as d, r.id, r.refund_minor, s.total_minor, s.tax_minor
    from public.sale_returns r join public.sales s on s.establishment_id = r.establishment_id and s.id = r.sale_id
    where r.establishment_id = p_establishment and (r.created_at at time zone tz)::date between p_from and p_to),
  lc as (
    select sale_id, line_no, currency, sum(cost_minor) as cost_sum from public.sale_costs where establishment_id = p_establishment and cost_minor is not null group by 1, 2, 3),
  rc as (
    select rt.d, lc.currency, round(lc.cost_sum * rl.quantity::numeric / sll.quantity)::bigint as cost_minor
    from rt
    join public.return_lines rl on rl.establishment_id = p_establishment and rl.return_id = rt.id
    join public.return_decisions dd on dd.establishment_id = p_establishment and dd.return_line_id = rl.id and dd.decision = 'restock'
    join public.sale_lines sll on sll.establishment_id = p_establishment and sll.sale_id = rl.sale_id and sll.line_no = rl.line_no
    join lc on lc.sale_id = rl.sale_id and lc.line_no = rl.line_no),
  ex as (
    select e.spent_on as d, e.category, e.currency, e.amount_minor from public.expenses e
    where e.establishment_id = p_establishment and e.spent_on between p_from and p_to
      and not exists (select 1 from public.expense_voids v where v.establishment_id = e.establishment_id and v.expense_id = e.id)),
  days as (select d::date as d from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d),
  sd as (select d, count(*)::int as n, sum(total_minor - tax_minor)::bigint as rev from sl group by d),
  rd as (select d, sum(round(refund_minor * (total_minor - tax_minor)::numeric / nullif(total_minor, 0)))::bigint as ref from rt group by d),
  cd as (select d, sum(v)::bigint as cogs from (
      select d, private.to_htg(p_establishment, currency, cost_minor) as v from sc where cost_minor is not null
      union all select d, -private.to_htg(p_establishment, currency, cost_minor) from rc) q group by d),
  ed as (select d, sum(private.to_htg(p_establishment, currency, amount_minor))::bigint as exp from ex group by d),
  daily as (
    select days.d, coalesce(sd.n, 0) as n, coalesce(sd.rev, 0) as rev, coalesce(rd.ref, 0) as ref, coalesce(cd.cogs, 0) as cogs, coalesce(ed.exp, 0) as exp
    from days left join sd using (d) left join rd using (d) left join cd using (d) left join ed using (d))
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'estimate', true,
    'sales_count', (select coalesce(sum(n), 0) from daily),
    'sales_minor', (select coalesce(sum(rev), 0) from daily),
    'refunds_minor', (select coalesce(sum(ref), 0) from daily),
    'cogs_minor', (select coalesce(sum(cogs), 0) from daily),
    'expenses_minor', (select coalesce(sum(exp), 0) from daily),
    'gross_profit_minor', (select coalesce(sum(rev - ref - cogs), 0) from daily),
    'net_minor', (select coalesce(sum(rev - ref - cogs - exp), 0) from daily),
    'discount_minor', (select coalesce(sum(discount_minor), 0) from sl),
    'tax_minor', (select coalesce(sum(tax_minor), 0) from sl),
    'credit_minor', (select coalesce(sum(credit_minor), 0) from sl),
    'unknown_cost_lines', (select count(*)::int from public.sale_costs c join sl on sl.id = c.sale_id where c.establishment_id = p_establishment and c.cost_minor is null),
    'unconverted', jsonb_build_object(
      'cogs', coalesce((select jsonb_object_agg(currency::text, v) from (select currency, sum(cost_minor)::bigint v from sc where cost_minor is not null and private.to_htg(p_establishment, currency, cost_minor) is null group by currency) q), '{}'::jsonb),
      'expenses', coalesce((select jsonb_object_agg(currency::text, v) from (select currency, sum(amount_minor)::bigint v from ex where private.to_htg(p_establishment, currency, amount_minor) is null group by currency) q), '{}'::jsonb)),
    'expenses_by_category', coalesce((select jsonb_object_agg(category, v) from (select category, sum(private.to_htg(p_establishment, currency, amount_minor))::bigint v from ex group by category having sum(private.to_htg(p_establishment, currency, amount_minor)) is not null) q), '{}'::jsonb),
    'collected', coalesce((select jsonb_object_agg(method, v) from (
        select m.method, sum(m.htg_minor)::bigint v from public.money_moves m
        where m.establishment_id = p_establishment and (m.created_at at time zone tz)::date between p_from and p_to group by m.method) q), '{}'::jsonb),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'count', n, 'sales_minor', rev, 'refunds_minor', ref, 'cogs_minor', cogs, 'expenses_minor', exp) order by d) from daily), '[]'::jsonb)
  ) into res;
  return res;
end $$;

do $do$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname in ('require_fin_read','to_htg') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('add_expense','void_expense','list_expenses','finance_report') loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $do$;

-- ===== migrations/0010_intelligence.sql =====
-- Faz 6: BN Stock Intelligence (done istwa vant sèlman; kalkil la fèt nan app la).
--  * Se plan ki gen fonksyon "forecast" (Plus, Custom si li gen l) ki ka li done sa yo.
--  * Pa gen tablo nouvo. RPC a li sèlman: vant ki pa anile (an inite baz), retou, ak kantite ki deja kòmande men poko resevwa.
--  * Pa gen pri, pa gen kliyan, pa gen done finansye nan repons lan.

create or replace function public.demand_history(p_establishment uuid, p_days int default 90) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare tz constant text := 'America/Port-au-Prince'; today date := private.haiti_today(); res jsonb;
begin
  perform private.require_user();
  if not (private.has_permission(p_establishment, 'catalog.view') and private.has_permission(p_establishment, 'stock.view')) then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  if not coalesce((select (e.features ->> 'forecast') = 'true' from private.entitlement(p_establishment) e), false) then
    raise exception 'BN:plan_required' using errcode = '42501';
  end if;
  if p_days is null or p_days < 14 or p_days > 365 then raise exception 'BN:invalid_range' using errcode = '22023'; end if;

  with
  s as (
    select sl.product_id, (today - (sa.created_at at time zone tz)::date) as ago, sum(sl.quantity * sl.unit_factor)::bigint as qty
    from public.sales sa join public.sale_lines sl on sl.establishment_id = sa.establishment_id and sl.sale_id = sa.id
    where sa.establishment_id = p_establishment
      and (sa.created_at at time zone tz)::date between today - (p_days - 1) and today
      and not exists (select 1 from public.sale_voids v where v.establishment_id = sa.establishment_id and v.sale_id = sa.id)
    group by 1, 2),
  r as (
    select sl.product_id, sum(rl.quantity * sl.unit_factor)::bigint as qty
    from public.sale_returns rt
    join public.return_lines rl on rl.establishment_id = rt.establishment_id and rl.return_id = rt.id
    join public.sale_lines sl on sl.establishment_id = rl.establishment_id and sl.sale_id = rl.sale_id and sl.line_no = rl.line_no
    where rt.establishment_id = p_establishment and (rt.created_at at time zone tz)::date between today - (p_days - 1) and today
    group by 1),
  inc as (
    select pl.product_id,
      sum(greatest(pl.quantity - private.po_received(p_establishment, pl.po_id, pl.line_no), 0)
          * coalesce((select u.factor from public.product_units u where u.establishment_id = pl.establishment_id and u.product_id = pl.product_id and u.level = pl.level), 1))::bigint as qty
    from public.po_lines pl join public.purchase_orders po on po.establishment_id = pl.establishment_id and po.id = pl.po_id
    where pl.establishment_id = p_establishment and po.status in ('ordered', 'partial')
    group by 1)
  select jsonb_build_object(
    'today', today, 'days', p_days,
    'first_sale_day', (select min((created_at at time zone tz)::date) from public.sales where establishment_id = p_establishment),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', x.product_id, 'daily', x.daily, 'returned', coalesce(r.qty, 0)) order by x.product_id)
      from (select product_id, jsonb_agg(jsonb_build_array(ago, qty) order by ago) daily from s group by product_id) x
      left join r on r.product_id = x.product_id), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('id', product_id, 'qty', qty) order by product_id) from inc where qty > 0), '[]'::jsonb)
  ) into res;
  return res;
end $$;

do $do$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'demand_history' loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $do$;

-- ===== migrations/0011_offline.sql =====
-- Faz 8: BN Offline Mode (sèvè). Vant ki fèt san entènèt la rive isit la lè entènèt tounen.
--  * Sèvè a REVERIFYE tout bagay (pri, stòk, kès ouvè, peman). Li pa fè konfyans telefòn nan.
--  * Idanpotans: yon id operasyon (replay/remember) + yon referans offline inik pa famasi.
--  * Vant offline PA gen dwa: kredi kliyan, apwobasyon (rabè pi wo pase limit, pwodwi reglemante).
--    Si yon bagay konsa rive, sèvè a REFIZE (BN:...) epi vant lan rete nan aparèy la pou revizyon.
--  * Konfli ki pa dwe bloke yon vant ki deja fèt (kliyan te deja peye):
--      stock_short   → pa gen ase stòk: vant lan aksepte, sa ki manke a anrejistre pou revizyon
--      price_changed → total sèvè a ≠ total telefòn nan: vant lan aksepte ak pri sèvè a, diferans lan anrejistre
--      payment_short → lajan resevwa a mwens pase total sèvè a
--    Anyen pa chanje an silans: chak konfli gen yon ranje ki pa ka modifye. Yon manadjè (sales.approve)
--    make li "rezoud" ak yon nòt (tablo apa), ki ale nan jounal odit la.

alter table public.sales add column if not exists offline_at timestamptz;
alter table public.sales add column if not exists offline_ref text check (length(offline_ref) between 3 and 40);
alter table public.sales add column if not exists synced_at timestamptz;
create unique index if not exists sales_offline_ref_once on public.sales (establishment_id, offline_ref) where offline_ref is not null;

create table if not exists public.sync_conflicts (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  sale_id uuid not null,
  kind text not null check (kind in ('stock_short','price_changed','payment_short')),
  detail jsonb not null default '{}',
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  foreign key (establishment_id, sale_id) references public.sales (establishment_id, id)
);
create index if not exists sync_conflicts_sale_idx on public.sync_conflicts (establishment_id, sale_id);

create table if not exists public.sync_conflict_resolutions (
  establishment_id uuid not null,
  conflict_id uuid not null,
  note text not null check (length(btrim(note)) between 3 and 300),
  resolved_by uuid not null,
  resolved_at timestamptz not null default now(),
  primary key (establishment_id, conflict_id),
  foreign key (establishment_id, conflict_id) references public.sync_conflicts (establishment_id, id)
);

do $do$
declare t text;
begin
  foreach t in array array['sync_conflicts','sync_conflict_resolutions'] loop
    execute format('create or replace trigger %I before update or delete on public.%I for each row execute function private.forbid_change()', t || '_append_only', t);
    execute format('create or replace trigger %I before truncate on public.%I for each statement execute function private.forbid_change()', t || '_no_truncate', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $do$;

-- p_sale = {lines, discount_bp, expected_total_minor, offline_at, offline_ref, payments:[{method, currency, amount_minor, reference}]}
create or replace function public.sync_offline_sale(p_establishment uuid, p_op uuid, p_sale jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','offline_sale','x',p_sale); done jsonb; sid uuid; ses record; q jsonb; needs text[];
  when_at timestamptz; ref text; pay jsonb; method text; cur text; amount bigint; rate bigint; htg bigint; r text;
  total bigint; tendered bigint := 0; cash_htg bigint := 0; mobile_htg bigint := 0; change bigint := 0; client_total bigint;
  sale uuid := gen_random_uuid(); no bigint; line jsonb; need_qty bigint; take bigint; lot record; mop uuid; unit_cost record;
  conflicts jsonb := '[]'; c jsonb;
begin
  perform private.require_write(p_establishment, 'sales.create');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  if jsonb_typeof(p_sale) is distinct from 'object' then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  begin when_at := (p_sale ->> 'offline_at')::timestamptz; exception when others then when_at := null; end;
  if when_at is null or when_at > now() + interval '5 minutes' or when_at < now() - interval '14 days' then
    raise exception 'BN:invalid_date' using errcode = '22023';
  end if;
  ref := btrim(p_sale ->> 'offline_ref');
  if ref is null or length(ref) not between 3 and 40 then raise exception 'BN:invalid_operation' using errcode = '22023'; end if;
  if coalesce((p_sale ->> 'credit_minor')::bigint, 0) <> 0 or (p_sale ->> 'customer_id') is not null then
    raise exception 'BN:offline_not_allowed' using errcode = 'P0001';
  end if;
  client_total := (p_sale ->> 'expected_total_minor')::bigint;
  if client_total is null or client_total < 0 then raise exception 'BN:invalid_amount' using errcode = '22023'; end if;

  sid := private.my_open_cash(p_establishment);
  select * into ses from public.cash_sessions where establishment_id = p_establishment and id = sid;
  perform 1 from public.lots l where l.establishment_id = p_establishment
    and l.product_id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(case when jsonb_typeof(p_sale -> 'lines') = 'array' then p_sale -> 'lines' else '[]'::jsonb end) e)
    order by l.id for update;
  q := private.quote_sale(p_establishment, p_sale);
  total := (q ->> 'total_minor')::bigint;
  needs := array(select jsonb_array_elements_text(q -> 'needs'));
  if cardinality(needs) > 0 then raise exception 'BN:approval_required' using errcode = '42501'; end if;

  if jsonb_typeof(coalesce(p_sale -> 'payments', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_sale -> 'payments', '[]'::jsonb)) > 6 then
    raise exception 'BN:invalid_payment' using errcode = '22023';
  end if;
  for pay in select * from jsonb_array_elements(coalesce(p_sale -> 'payments', '[]'::jsonb)) loop
    method := pay ->> 'method'; cur := coalesce(pay ->> 'currency', 'HTG'); amount := (pay ->> 'amount_minor')::bigint;
    if method is null or method not in ('cash','moncash','natcash') or cur not in ('HTG','USD','DOP')
       or amount is null or amount < 1 or amount > 100000000000 then raise exception 'BN:invalid_payment' using errcode = '22023'; end if;
    if method <> 'cash' then
      if cur <> 'HTG' then raise exception 'BN:invalid_payment' using errcode = '22023'; end if;
      if length(coalesce(btrim(pay ->> 'reference'), '')) < 3 then raise exception 'BN:reference_required' using errcode = '22023'; end if;
    end if;
    htg := private.to_htg(amount, private.rate_of(p_establishment, cur));
    tendered := tendered + htg;
    if method = 'cash' then cash_htg := cash_htg + htg; else mobile_htg := mobile_htg + htg; end if;
  end loop;
  if tendered >= total then change := tendered - total; end if;
  if mobile_htg > total or change > cash_htg then raise exception 'BN:payment_over' using errcode = 'P0001'; end if;
  if tendered < total then
    conflicts := conflicts || jsonb_build_object('kind', 'payment_short', 'detail', jsonb_build_object('due_minor', total, 'received_minor', tendered));
  end if;
  if client_total is distinct from total then
    conflicts := conflicts || jsonb_build_object('kind', 'price_changed', 'detail', jsonb_build_object('phone_total_minor', client_total, 'server_total_minor', total));
  end if;

  no := private.next_no(p_establishment, 'receipt');
  insert into public.sales (establishment_id, id, receipt_no, session_id, cashier_id, customer_id, subtotal_minor, discount_bp, discount_minor,
    tax_minor, tax_rate_bp, tax_included, total_minor, paid_minor, credit_minor, change_minor, created_at, offline_at, offline_ref, synced_at)
  values (p_establishment, sale, no, sid, auth.uid(), null, (q ->> 'subtotal_minor')::bigint, (q ->> 'discount_bp')::int, (q ->> 'discount_minor')::bigint,
    (q ->> 'tax_minor')::bigint, (q ->> 'tax_rate_bp')::int, (q ->> 'tax_included')::boolean, total, total, 0, change,
    greatest(when_at, ses.opened_at), when_at, ref, clock_timestamp());

  for pay in select * from jsonb_array_elements(coalesce(p_sale -> 'payments', '[]'::jsonb)) loop
    method := pay ->> 'method'; cur := coalesce(pay ->> 'currency', 'HTG'); amount := (pay ->> 'amount_minor')::bigint;
    rate := private.rate_of(p_establishment, cur);
    r := case when method <> 'cash' then btrim(pay ->> 'reference') end;
    insert into public.money_moves (establishment_id, session_id, kind, method, currency, amount_minor, htg_minor, rate, reference, sale_id, customer_id, actor_id)
    values (p_establishment, sid, 'sale', method, cur::public.currency_code, amount, private.to_htg(amount, rate), rate, r, sale, null, auth.uid());
  end loop;
  if change > 0 then
    insert into public.money_moves (establishment_id, session_id, kind, method, currency, amount_minor, htg_minor, rate, sale_id, actor_id)
    values (p_establishment, sid, 'change', 'cash', 'HTG', -change, -change, 1000000, sale, auth.uid());
  end if;

  for line in select * from jsonb_array_elements(q -> 'lines') loop
    insert into public.sale_lines (establishment_id, sale_id, line_no, product_id, product_name, unit_level, unit_label, unit_factor, quantity,
      unit_price_minor, gross_minor, discount_minor, tax_minor, total_minor, is_regulated)
    values (p_establishment, sale, (line ->> 'line_no')::int, (line ->> 'product_id')::uuid, line ->> 'name', line ->> 'level', line ->> 'base_unit',
      (line ->> 'factor')::int, (line ->> 'quantity')::bigint, (line ->> 'unit_price_minor')::bigint, (line ->> 'gross_minor')::bigint,
      (line ->> 'discount_minor')::bigint, (line ->> 'tax_minor')::bigint, (line ->> 'total_minor')::bigint, (line ->> 'regulated')::boolean);
    need_qty := (line ->> 'quantity')::bigint * (line ->> 'factor')::int;
    mop := md5(p_op::text || ':sale:' || (line ->> 'line_no'))::uuid;
    for lot in
      select id, on_hand from public.lots where establishment_id = p_establishment and product_id = (line ->> 'product_id')::uuid and on_hand > 0
        and (expiry_date is null or expiry_date >= private.haiti_today())
      order by expiry_date nulls last, created_at, id
    loop
      exit when need_qty = 0;
      take := least(need_qty, lot.on_hand);
      insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, note, actor_id)
      values (p_establishment, (line ->> 'product_id')::uuid, lot.id, mop, 'sale', -take, line ->> 'level', (line ->> 'factor')::int, '#' || no, auth.uid());
      insert into public.sale_allocations (establishment_id, sale_id, line_no, lot_id, base_qty)
      values (p_establishment, sale, (line ->> 'line_no')::int, lot.id, take);
      select currency, sum(cost_minor)::numeric c, sum(quantity)::numeric n into unit_cost from public.stock_receipt_costs
        where establishment_id = p_establishment and lot_id = lot.id group by currency limit 1;
      insert into public.sale_costs (establishment_id, sale_id, line_no, lot_id, cost_minor, currency)
      values (p_establishment, sale, (line ->> 'line_no')::int, lot.id, round(unit_cost.c * take / unit_cost.n)::bigint, unit_cost.currency);
      need_qty := need_qty - take;
    end loop;
    if need_qty > 0 then
      conflicts := conflicts || jsonb_build_object('kind', 'stock_short', 'detail',
        jsonb_build_object('product_id', line ->> 'product_id', 'product_name', line ->> 'name', 'line_no', (line ->> 'line_no')::int, 'missing_base_qty', need_qty));
    end if;
  end loop;

  for c in select * from jsonb_array_elements(conflicts) loop
    insert into public.sync_conflicts (establishment_id, sale_id, kind, detail) values (p_establishment, sale, c ->> 'kind', c -> 'detail');
  end loop;
  perform private.audit(p_establishment, 'sale.offline_synced', 'sale', sale::text,
    jsonb_build_object('receipt', no, 'total', total, 'offline_at', when_at, 'offline_ref', ref, 'conflicts', jsonb_array_length(conflicts)));
  return private.remember(p_establishment, p_op, request,
    jsonb_build_object('sale_id', sale, 'receipt_no', no, 'change_minor', change, 'conflicts', jsonb_array_length(conflicts)));
end $$;

-- Lis konfli yo (ouvè avan). Sèlman moun ki gen sales.approve.
create or replace function public.list_sync_conflicts(p_establishment uuid, p_open_only boolean default true) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.has_permission(p_establishment, 'sales.approve') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x order by x.created_at desc) from (
    select c.id, c.kind, c.detail, c.created_at, s.receipt_no, s.total_minor, s.offline_at,
      (r.conflict_id is not null) as resolved, r.note as resolution, r.resolved_at
    from public.sync_conflicts c
    join public.sales s on s.establishment_id = c.establishment_id and s.id = c.sale_id
    left join public.sync_conflict_resolutions r on r.establishment_id = c.establishment_id and r.conflict_id = c.id
    where c.establishment_id = p_establishment and (not p_open_only or r.conflict_id is null)
    order by c.created_at desc limit 100) x), '[]'::jsonb);
end $$;

create or replace function public.resolve_sync_conflict(p_establishment uuid, p_op uuid, p_conflict uuid, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','resolve_conflict','c',p_conflict,'n',p_note); done jsonb; cf record;
begin
  perform private.require_write(p_establishment, 'sales.approve');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  select * into cf from public.sync_conflicts where establishment_id = p_establishment and id = p_conflict;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  if exists (select 1 from public.sync_conflict_resolutions where establishment_id = p_establishment and conflict_id = p_conflict) then
    raise exception 'BN:already_resolved' using errcode = 'P0001';
  end if;
  insert into public.sync_conflict_resolutions (establishment_id, conflict_id, note, resolved_by) values (p_establishment, p_conflict, btrim(p_note), auth.uid());
  perform private.audit(p_establishment, 'sync.conflict_resolved', 'sync_conflict', p_conflict::text, jsonb_build_object('kind', cf.kind, 'note', btrim(p_note)));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('ok', true));
end $$;

revoke all on function public.sync_offline_sale(uuid, uuid, jsonb), public.list_sync_conflicts(uuid, boolean), public.resolve_sync_conflict(uuid, uuid, uuid, text) from public, anon;
grant execute on function public.sync_offline_sale(uuid, uuid, jsonb), public.list_sync_conflicts(uuid, boolean), public.resolve_sync_conflict(uuid, uuid, uuid, text) to authenticated;

-- ===== migrations/0012_sante_foundation.sql =====
-- BN Santé: plizyè kalite etablisman, plan pa kalite, 15 jou gratis, peryòd 1/3/6/12 mwa.
-- Menm lojik ak BN Kapital: 3 mwa -5 %, 6 mwa -10 %, 12 mwa = peye 10.
-- Re-kouri san danje (setup.sql ka pase plizyè fwa).

do $$ begin create type public.establishment_kind as enum ('pharmacy','clinic','health_center','hospital','dispensary','laboratory');
exception when duplicate_object then null; end $$;

-- Kalite a chwazi lè etablisman an kreye; pa gen dwa UPDATE sou kolòn sa a pou itilizatè yo.
alter table public.establishments add column if not exists kind public.establishment_kind not null default 'pharmacy';

-- ---------- Plan pa kalite ----------
alter table public.plans add column if not exists kind public.establishment_kind not null default 'pharmacy';
alter table public.plans add column if not exists tier text;
update public.plans set tier = code where tier is null and code in ('free','basic','plus','custom');
-- tier rete nullable: ansyen INSERT ... on conflict do nothing (0002) ka re-kouri san erè. Tout ranje gen yon tier.
alter table public.plans drop constraint if exists plans_tier_check;
alter table public.plans add constraint plans_tier_check check (tier in ('free','basic','pro','plus','custom'));
create unique index if not exists plans_kind_tier on public.plans (kind, tier);

-- Pri an santim HTG pa mwa. Admin ka chanje yo (admin_update_plan); valè sa yo se sèlman pou premye enstalasyon.
update public.plans set max_members = 3 where code = 'free' and max_members = 2;
update public.plans set name = 'Antrepriz' where code = 'custom' and name = 'Custom';
insert into public.plans (code, name, kind, tier, prices, max_members, features, is_active) values
 ('pro','Pro','pharmacy','pro','{"HTG":{"month":75000}}',10,
  '{"offline":true,"patients":"basic","forecast":true,"scan":"limited","multi_branch":false}',true),
 ('clinic-free','Free','clinic','free','{}',5,'{"offline":false,"multi_branch":false}',true),
 ('clinic-basic','Basic','clinic','basic','{"HTG":{"month":100000}}',10,'{"offline":true,"multi_branch":false}',true),
 ('clinic-pro','Pro','clinic','pro','{"HTG":{"month":200000}}',25,'{"offline":true,"multi_branch":false}',true),
 ('clinic-plus','Plus','clinic','plus','{"HTG":{"month":350000}}',50,'{"offline":true,"multi_branch":true}',true),
 ('clinic-custom','Antrepriz','clinic','custom','{}',null,'{}',true)
on conflict (code) do nothing;

-- Montan yon peryòd, kalkile SÈLMAN sou sèvè a.
create or replace function private.plan_amount(p_month bigint, p_cycle text) returns bigint
language sql immutable set search_path = '' as $$
  select case p_cycle when 'month' then p_month
                      when 'quarter' then round(p_month * 3 * 0.95)::bigint
                      when 'half' then round(p_month * 6 * 0.90)::bigint
                      when 'year' then p_month * 10 end;
$$;
create or replace function private.cycle_interval(p_cycle text) returns interval
language sql immutable set search_path = '' as $$
  select case p_cycle when 'month' then interval '1 month' when 'quarter' then interval '3 months'
                      when 'half' then interval '6 months' when 'year' then interval '12 months' end;
$$;

alter table public.subscription_payments drop constraint if exists subscription_payments_cycle_check;
alter table public.subscription_payments add constraint subscription_payments_cycle_check
  check (cycle in ('month','quarter','half','year','custom'));

-- ---------- Dwa yo: plan gratis ak Antrepriz chache pa kalite etablisman an ----------
create or replace function private.entitlement(p uuid, at_time timestamptz default now())
returns table (plan_code text, status text, valid_until timestamptz, max_members int, features jsonb)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare pay record; pl record; st text; until_at timestamptz; est record;
begin
  select e.trial_ends_at, e.kind into est from public.establishments e where e.id = p;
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
    select * into pl from public.plans where kind = est.kind and tier = 'free';
    return query select pl.code, case when at_time < est.trial_ends_at then 'trial' else 'read_only' end,
      est.trial_ends_at, pl.max_members, pl.features;
    return;
  end if;
  select * into pl from public.plans where id = pay.plan_id;
  if pl.tier = 'custom' then
    return query select pl.code, st, until_at, c.max_members, c.features from public.custom_contracts c where c.establishment_id = p;
  else
    return query select pl.code, st, until_at, pl.max_members, pl.features;
  end if;
end $$;

-- ---------- Kreye yon etablisman: kalite + 15 jou gratis (premye a sèlman) ----------
drop function if exists public.create_establishment(text, bigint, text);
create or replace function public.create_establishment(p_name text, p_city_id bigint, p_locality text default null,
  p_kind public.establishment_kind default 'pharmacy') returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_user(); pid uuid; n int;
begin
  -- Kalite ki poko pare yo parèt "Byento" nan app la; sèvè a refize yo tou.
  if p_kind not in ('pharmacy','clinic') then raise exception 'Kalite etablisman sa a poko disponib' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  select count(*) into n from public.establishments where created_by = u;
  if n >= 5 then raise exception 'Limit kantite etablisman rive' using errcode = 'P0001'; end if;
  insert into public.establishments (name, city_id, locality, created_by, kind, trial_ends_at)
  values (btrim(p_name), p_city_id, nullif(btrim(p_locality), ''), u, p_kind,
          case when n = 0 then now() + interval '15 days' else now() end)
  returning id into pid;
  insert into public.memberships (establishment_id, user_id, role) values (pid, u, 'owner');
  insert into public.branches (establishment_id, name) values (pid, 'Prensipal');
  perform private.audit(pid, 'establishment.created', 'establishment', pid::text, jsonb_build_object('kind', p_kind));
  return pid;
end $$;
revoke all on function public.create_establishment(text, bigint, text, public.establishment_kind) from public, anon;
grant execute on function public.create_establishment(text, bigint, text, public.establishment_kind) to authenticated;

-- ---------- Peman: plan an dwe pou menm kalite ak etablisman an ----------
create or replace function public.admin_record_payment(p_establishment uuid, p_plan_code text, p_cycle text, p_amount_minor bigint,
  p_method text, p_reference text, p_custom_end timestamptz default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pl record; pay uuid := gen_random_uuid(); starts timestamptz; ends timestamptz; covered timestamptz; k public.establishment_kind;
  cur record; cur_price bigint; new_price bigint; upgrade boolean := false; total_credit numeric := 0;
  src uuid[] := '{}'; vals bigint[] := '{}'; r record;
begin
  if not private.is_platform_admin() then raise exception 'Sèlman admin BN' using errcode = '42501'; end if;
  select kind into k from public.establishments where id = p_establishment for no key update;
  if not found then raise exception 'Etablisman an pa egziste' using errcode = 'P0002'; end if;
  select * into pl from public.plans where code = p_plan_code and is_active and kind = k;
  if not found or pl.tier = 'free' then raise exception 'Plan an pa valid' using errcode = '22023'; end if;
  if pl.tier = 'custom' then
    if p_cycle <> 'custom' or p_custom_end is null
       or not exists (select 1 from public.custom_contracts where establishment_id = p_establishment) then
      raise exception 'Plan custom bezwen yon kontra ak yon dat fen' using errcode = '22023';
    end if;
  elsif p_cycle not in ('month','quarter','half','year') or p_custom_end is not null
        or p_amount_minor is distinct from private.plan_amount((pl.prices -> 'HTG' ->> 'month')::bigint, p_cycle) then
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
  ends := coalesce(p_custom_end, starts + private.cycle_interval(p_cycle));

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

-- ---------- Admin: modifye pri ak limit yon plan (jounal odit platfòm) ----------
create table if not exists public.plan_changes (
  id bigint generated always as identity primary key,
  plan_code text not null,
  before jsonb not null,
  after jsonb not null,
  changed_by uuid not null references auth.users(id),
  changed_at timestamptz not null default now()
);
revoke all on public.plan_changes from public, anon, authenticated;
alter table public.plan_changes enable row level security;
drop trigger if exists plan_changes_append_only on public.plan_changes;
create trigger plan_changes_append_only before update or delete on public.plan_changes
  for each row execute function private.forbid_change();

create or replace function public.admin_update_plan(p_code text, p_name text, p_month_minor bigint, p_max_members int, p_is_active boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare old public.plans; new_row public.plans;
begin
  perform private.require_admin();
  select * into old from public.plans where code = p_code for update;
  if not found then raise exception 'Plan an pa egziste' using errcode = 'P0002'; end if;
  if length(btrim(coalesce(p_name, ''))) not between 2 and 40 then raise exception 'Non plan an pa valid' using errcode = '22023'; end if;
  if p_max_members is not null and p_max_members not between 1 and 100000 then raise exception 'Kantite itilizatè a pa valid' using errcode = '22023'; end if;
  if old.tier = 'free' and not coalesce(p_is_active, false) then raise exception 'Plan gratis la toujou aktif' using errcode = '22023'; end if;
  if old.tier in ('free','custom') then
    if p_month_minor is not null then raise exception 'Plan sa a pa gen pri fiks' using errcode = '22023'; end if;
  elsif p_month_minor is null or p_month_minor not between 100 and 100000000 then
    raise exception 'Pri a pa valid' using errcode = '22023';
  end if;
  update public.plans set name = btrim(p_name), is_active = coalesce(p_is_active, false),
    max_members = case when tier = 'custom' then null else p_max_members end,
    prices = case when tier in ('free','custom') then '{}'::jsonb else jsonb_build_object('HTG', jsonb_build_object('month', p_month_minor)) end
  where code = p_code returning * into new_row;
  insert into public.plan_changes (plan_code, before, after, changed_by) values (p_code, to_jsonb(old), to_jsonb(new_row), auth.uid());
  return to_jsonb(new_row);
end $$;
revoke all on function public.admin_update_plan(text, text, bigint, int, boolean) from public, anon;
grant execute on function public.admin_update_plan(text, text, bigint, int, boolean) to authenticated;

-- ---------- Lis admin: ajoute kalite a ----------
drop function if exists public.admin_list_establishments(text, text, int);
create or replace function public.admin_list_establishments(p_filter text default 'all', p_search text default '', p_offset int default 0)
returns table (id uuid, name text, kind public.establishment_kind, department text, city text, locality text, verification public.verification_state,
  owner_email text, plan_code text, status text, valid_until timestamptz, active_members int, created_at timestamptz, total bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare q text := lower(btrim(coalesce(p_search, '')));
begin
  perform private.require_admin();
  if p_filter not in ('all','pending','expiring') then raise exception 'Filt la pa valid' using errcode = '22023'; end if;
  return query
  with found as (
    select ph.id, ph.name, ph.kind, c.department, case when c.is_other then null else c.name end as city, ph.locality,
           ph.verification, o.email as owner_email, ph.created_at, count(*) over () as total
    from public.establishments ph
    join public.cities c on c.id = ph.city_id
    left join lateral (
      select u.email::text from public.memberships m join auth.users u on u.id = m.user_id
      where m.establishment_id = ph.id and m.role = 'owner' and m.is_active order by m.created_at limit 1) o on true
    where (p_filter <> 'pending' or ph.verification = 'pending')
      and (p_filter <> 'expiring' or exists (
            select 1 from private.live_payments lp where lp.establishment_id = ph.id
            group by lp.establishment_id
            having max(lp.period_end) > now() - interval '7 days' and max(lp.period_end) <= now() + interval '7 days'))
      and (q = '' or position(q in lower(ph.name)) > 0 or position(q in lower(coalesce(o.email, ''))) > 0)
    order by ph.created_at desc, ph.id
    limit 20 offset greatest(coalesce(p_offset, 0), 0)
  )
  select f.id, f.name, f.kind, f.department, f.city, f.locality, f.verification, f.owner_email,
         e.plan_code, e.status, e.valid_until, private.active_members(f.id), f.created_at, f.total
  from found f left join lateral private.entitlement(f.id) e on true
  order by f.created_at desc, f.id;
end $$;
revoke all on function public.admin_list_establishments(text, text, int) from public, anon;
grant execute on function public.admin_list_establishments(text, text, int) to authenticated;

-- ===== migrations/0013_mfa.sql =====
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

-- ===== migrations/0014_hardening.sql =====
-- Revizyon sekirite (Faz 10): 2 fonksyon kalkil pri te rete ouvè pou "public" pa defo.
-- Yo nan chema private (anon pa ka rive la), men nou fèmen yo kanmenm.
revoke all on function private.plan_amount(bigint, text) from public, anon;
revoke all on function private.cycle_interval(text) from public, anon;

-- ===== migrations/0015_clinic_foundation.sql =====
-- BN Klinik, faz S3: wòl klinik, pèmisyon, depatman, sèvis, dosye pasyan ak jounal lekti.
-- Règ yo (desizyon itilizatè a, 2026-12-05):
--   * Pwopriyetè ak manadjè PA wè kontni medikal la, sof si manm nan make "klinisyen" (is_clinician):
--     lè sa a li jwenn pèmisyon yon doktè anplis pa li.
--   * Chak klinik bay pwòp nimewo dosye li: ANE-000123 (egzanp 2026-000123). NIF/CIN ak telefòn opsyonèl.
--   * Chak fwa yon moun louvri yon dosye, sa ekri nan patient_access_log (ajoute sèlman).
--   * Aplikasyon an se yon zouti jesyon: desizyon klinik yo rete responsablite pèsonèl medikal la.

-- ---------- Pèmisyon wòl klinik yo ----------
insert into public.role_permissions (role, permission)
select r.role::public.member_role, p from (values
 ('owner',        'patient.view,patient.edit,queue.manage,emergency.flag,services.manage'),
 ('manager',      'patient.view,patient.edit,queue.manage,emergency.flag,services.manage'),
 ('doctor',       'catalog.view,stock.view,patient.view,patient.edit,clinical.view,clinical.write,vitals.write,queue.manage,emergency.flag,emergency.downgrade,lab.write'),
 ('nurse',        'catalog.view,stock.view,patient.view,patient.edit,clinical.view,clinical.write,vitals.write,queue.manage,emergency.flag,emergency.downgrade'),
 ('receptionist', 'patient.view,patient.edit,queue.manage,emergency.flag'),
 ('cashier',      'patient.view,emergency.flag'),
 ('lab_tech',     'patient.view,lab.write,emergency.flag')
) r(role, list), unnest(string_to_array(r.list, ',')) p
on conflict do nothing;

-- Wòl ki mache pou chak kalite etablisman. Yon klinik ka gen pwòp famasi li (famasyen, stock).
create or replace function private.role_fits(k public.establishment_kind, r public.member_role) returns boolean
language sql immutable set search_path = '' as $$
  select case k
    when 'pharmacy' then r::text in ('owner','manager','pharmacist','cashier','stock','purchaser')
    when 'clinic'   then r::text in ('owner','manager','doctor','nurse','receptionist','cashier','lab_tech','pharmacist','stock','purchaser')
    else r::text in ('owner','manager') end;
$$;
create or replace function private.check_role_fits() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.role_fits((select kind from public.establishments where id = new.establishment_id), new.role) then
    raise exception 'Wòl sa a pa mache pou kalite etablisman sa a' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists memberships_role_fits on public.memberships;
create trigger memberships_role_fits before insert or update of role on public.memberships
  for each row execute function private.check_role_fits();
drop trigger if exists invitations_role_fits on public.member_invitations;
create trigger invitations_role_fits before insert or update of role on public.member_invitations
  for each row execute function private.check_role_fits();

-- ---------- Klinisyen: pwopriyetè oswa manadjè ki se doktè tou ----------
alter table public.memberships add column if not exists is_clinician boolean not null default false;

create or replace function private.has_permission(p uuid, perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.session_ok() and exists (select 1 from public.memberships m
    join public.role_permissions rp on rp.permission = perm
      and (rp.role = m.role or (m.is_clinician and m.role in ('owner','manager') and rp.role = 'doctor'))
    where m.establishment_id = p and m.user_id = (select auth.uid()) and m.is_active);
$$;
create or replace function private.my_establishments(perm text default null) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select case when not private.session_ok() then '{}'::uuid[] else
    (select coalesce(array_agg(m.establishment_id), '{}') from public.memberships m
     where m.user_id = (select auth.uid()) and m.is_active
       and (perm is null or exists (select 1 from public.role_permissions rp where rp.permission = perm
            and (rp.role = m.role or (m.is_clinician and m.role in ('owner','manager') and rp.role = 'doctor'))))) end;
$$;

create or replace function public.set_clinician(p_establishment uuid, p_user uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.member_role;
begin
  perform private.require_write(p_establishment, 'members.manage');
  perform private.require_clinic(p_establishment);
  select role into r from public.memberships where establishment_id = p_establishment and user_id = p_user and is_active;
  if r is null then raise exception 'Anplwaye sa a pa nan ekip la' using errcode = 'P0002'; end if;
  if r not in ('owner','manager') then raise exception 'Sèlman pwopriyetè oswa manadjè (lòt wòl yo gen pèmisyon pa yo deja)' using errcode = '22023'; end if;
  update public.memberships set is_clinician = p_on where establishment_id = p_establishment and user_id = p_user;
  perform private.audit(p_establishment, 'member.clinician', 'membership', p_user::text, jsonb_build_object('on', p_on));
end $$;

create or replace function private.require_clinic(p uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.establishments where id = p and kind = 'clinic') then
    raise exception 'BN:not_clinic' using errcode = '22023';
  end if;
end $$;

-- ---------- Depatman ak sèvis ----------
create table if not exists public.departments (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 80),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id)
);
create unique index if not exists departments_name on public.departments (establishment_id, lower(btrim(name)));

create table if not exists public.services (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  department_id uuid,
  name text not null check (length(btrim(name)) between 2 and 120),
  price_minor bigint not null default 0 check (price_minor between 0 and 100000000000),
  currency public.currency_code not null default 'HTG',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (establishment_id, id),
  foreign key (establishment_id, department_id) references public.departments (establishment_id, id) on delete restrict
);
create unique index if not exists services_name on public.services (establishment_id, lower(btrim(name)));

-- ---------- Pasyan ----------
create table if not exists public.patients (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  record_no text not null,
  first_name text not null check (length(btrim(first_name)) between 1 and 80),
  last_name text not null check (length(btrim(last_name)) between 1 and 80),
  sex text not null check (sex in ('F','M')),
  birth_date date check (birth_date between date '1900-01-01' and current_date),
  birth_year_estimated boolean not null default false,   -- dat la soti nan yon laj apeprè
  phone text check (phone ~ '^[0-9 +()-]{6,20}$'),
  nif text check (length(btrim(nif)) between 5 and 20),
  cin text check (length(btrim(cin)) between 5 and 20),
  city_id bigint references public.cities(id),
  address text check (length(address) <= 200),
  emergency_name text check (length(emergency_name) <= 120),
  emergency_phone text check (emergency_phone ~ '^[0-9 +()-]{6,20}$'),
  guardian_name text check (length(guardian_name) <= 120),        -- responsab yon timoun oswa yon moun ki pa ka deside
  is_active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (establishment_id, id),
  unique (establishment_id, record_no)
);
create index if not exists patients_name on public.patients (establishment_id, lower(last_name), lower(first_name));
create index if not exists patients_phone on public.patients (establishment_id, phone) where phone is not null;

-- Kiyès ki louvri ki dosye, ak ki lè. Ajoute sèlman.
create table if not exists public.patient_access_log (
  id bigint generated always as identity primary key,
  establishment_id uuid not null,
  patient_id uuid not null,
  actor_id uuid not null,
  action text not null check (action in ('view','create','update')),
  at timestamptz not null default now(),
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict
);
create index if not exists patient_access_patient on public.patient_access_log (establishment_id, patient_id, at desc);
drop trigger if exists patient_access_append_only on public.patient_access_log;
create trigger patient_access_append_only before update or delete on public.patient_access_log
  for each row execute function private.forbid_change();

-- Tout aksè pase nan fonksyon sèvè yo (RPC). Pa gen lekti dirèk sou tablo sa yo.
revoke all on public.departments, public.services, public.patients, public.patient_access_log from public, anon, authenticated;
alter table public.departments enable row level security;
alter table public.services enable row level security;
alter table public.patients enable row level security;
alter table public.patient_access_log enable row level security;

-- ---------- RPC: sèvis ak depatman ----------
create or replace function public.clinic_setup(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.is_member(p_establishment) then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  perform private.require_clinic(p_establishment);
  return jsonb_build_object(
    'departments', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'is_active', d.is_active) order by d.name)
                             from public.departments d where d.establishment_id = p_establishment), '[]'),
    'services', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'department_id', s.department_id,
                             'price_minor', s.price_minor, 'currency', s.currency, 'is_active', s.is_active) order by s.name)
                          from public.services s where s.establishment_id = p_establishment), '[]'));
end $$;

create or replace function public.save_department(p_establishment uuid, p_id uuid, p_name text, p_active boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare rid uuid := p_id;
begin
  perform private.require_write(p_establishment, 'services.manage');
  perform private.require_clinic(p_establishment);
  if rid is null then
    insert into public.departments (establishment_id, name, is_active) values (p_establishment, btrim(p_name), p_active) returning id into rid;
  else
    update public.departments set name = btrim(p_name), is_active = p_active where establishment_id = p_establishment and id = rid;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  end if;
  perform private.audit(p_establishment, 'department.saved', 'department', rid::text, jsonb_build_object('name', btrim(p_name), 'active', p_active));
  return rid;
exception when unique_violation then raise exception 'BN:duplicate_name' using errcode = '23505';
end $$;

create or replace function public.save_service(p_establishment uuid, p_id uuid, p_name text, p_department uuid,
  p_price_minor bigint, p_currency public.currency_code default 'HTG', p_active boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare rid uuid := p_id;
begin
  perform private.require_write(p_establishment, 'services.manage');
  perform private.require_clinic(p_establishment);
  if p_currency not in ('HTG','USD') then raise exception 'BN:currency' using errcode = '22023'; end if;
  if rid is null then
    insert into public.services (establishment_id, name, department_id, price_minor, currency, is_active)
    values (p_establishment, btrim(p_name), p_department, coalesce(p_price_minor, 0), p_currency, p_active) returning id into rid;
  else
    update public.services set name = btrim(p_name), department_id = p_department, price_minor = coalesce(p_price_minor, 0),
      currency = p_currency, is_active = p_active, updated_at = now()
    where establishment_id = p_establishment and id = rid;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  end if;
  perform private.audit(p_establishment, 'service.saved', 'service', rid::text,
    jsonb_build_object('name', btrim(p_name), 'price_minor', p_price_minor, 'currency', p_currency, 'active', p_active));
  return rid;
exception when unique_violation then raise exception 'BN:duplicate_name' using errcode = '23505';
end $$;

-- ---------- RPC: pasyan ----------
-- Idantite sèlman (pa gen kontni medikal): sa resepsyon, kès ak laboratwa bezwen pou jwenn moun nan.
create or replace function private.patient_json(x public.patients) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', x.id, 'record_no', x.record_no, 'first_name', x.first_name, 'last_name', x.last_name,
    'sex', x.sex, 'birth_date', x.birth_date, 'birth_year_estimated', x.birth_year_estimated, 'phone', x.phone,
    'nif', x.nif, 'cin', x.cin, 'city_id', x.city_id, 'address', x.address, 'emergency_name', x.emergency_name,
    'emergency_phone', x.emergency_phone, 'guardian_name', x.guardian_name, 'is_active', x.is_active, 'created_at', x.created_at);
$$;

-- Chèche pa non, telefòn oswa nimewo dosye. Rezilta: lis kout, idantite sèlman.
create or replace function public.search_patients(p_establishment uuid, p_query text, p_limit int default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q text := lower(btrim(coalesce(p_query, ''))); digits text := regexp_replace(coalesce(p_query, ''), '\D', '', 'g');
begin
  perform private.require_user();
  if not private.has_permission(p_establishment, 'patient.view') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  perform private.require_clinic(p_establishment);
  return coalesce((select jsonb_agg(private.patient_json(x) order by x.last_name, x.first_name) from (
    select * from public.patients x where x.establishment_id = p_establishment and x.is_active and (
      q = ''
      or x.record_no = btrim(p_query)
      or lower(x.last_name || ' ' || x.first_name) like '%' || q || '%'
      or lower(x.first_name || ' ' || x.last_name) like '%' || q || '%'
      or (length(digits) >= 6 and regexp_replace(coalesce(x.phone, ''), '\D', '', 'g') like '%' || digits || '%'))
    order by x.updated_at desc limit least(greatest(coalesce(p_limit, 20), 1), 50)) x), '[]');
end $$;

-- Louvri yon dosye: sa toujou ekri nan jounal lekti a.
create or replace function public.patient_file(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.patients;
begin
  perform private.require_user();
  if not private.has_permission(p_establishment, 'patient.view') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  select * into x from public.patients where establishment_id = p_establishment and id = p_patient;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, p_patient, auth.uid(), 'view');
  return jsonb_build_object('patient', private.patient_json(x),
    'clinical_access', private.has_permission(p_establishment, 'clinical.view'));
end $$;

-- Kreye oswa modifye. p_op = idantifyan operasyon an (menm op la 2 fwa = menm rezilta, pou rezo ki koupe).
-- Si p_force = false epi gen yon pasyan ki sanble (menm non + menm dat nesans oswa menm telefòn), nou pa kreye anyen:
-- nou retounen lis moun ki sanble yo pou resepsyonis la verifye.
create or replace function public.save_patient(p_establishment uuid, p_op uuid, p_patient jsonb, p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  req jsonb := jsonb_build_object('patient', p_patient, 'force', p_force);
  done jsonb; pid uuid := nullif(p_patient ->> 'id', '')::uuid; x public.patients; dupes jsonb; yr int; no text;
  fn text := btrim(coalesce(p_patient ->> 'first_name', '')); ln text := btrim(coalesce(p_patient ->> 'last_name', ''));
  bd date := nullif(p_patient ->> 'birth_date', '')::date;
  ph text := nullif(btrim(coalesce(p_patient ->> 'phone', '')), '');
begin
  perform private.require_write(p_establishment, 'patient.edit');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if pid is null and not p_force then
    select jsonb_agg(private.patient_json(d)) into dupes from (
      select * from public.patients d where d.establishment_id = p_establishment and d.is_active
        and lower(d.first_name) = lower(fn) and lower(d.last_name) = lower(ln)
        and ((bd is not null and d.birth_date = bd) or (ph is not null and regexp_replace(d.phone, '\D', '', 'g') = regexp_replace(ph, '\D', '', 'g')))
      limit 5) d;
    if dupes is not null then return jsonb_build_object('status', 'possible_duplicate', 'candidates', dupes); end if;
  end if;
  if pid is null then
    yr := extract(year from private.haiti_today())::int;
    no := yr::text || '-' || lpad(private.next_no(p_establishment, 'patient:' || yr)::text, 6, '0');
    insert into public.patients (establishment_id, record_no, first_name, last_name, sex, birth_date, birth_year_estimated, phone, nif, cin,
      city_id, address, emergency_name, emergency_phone, guardian_name, created_by)
    values (p_establishment, no, fn, ln, p_patient ->> 'sex', bd, coalesce((p_patient ->> 'birth_year_estimated')::boolean, false), ph,
      nullif(btrim(coalesce(p_patient ->> 'nif', '')), ''), nullif(btrim(coalesce(p_patient ->> 'cin', '')), ''),
      nullif(p_patient ->> 'city_id', '')::bigint, nullif(btrim(coalesce(p_patient ->> 'address', '')), ''),
      nullif(btrim(coalesce(p_patient ->> 'emergency_name', '')), ''), nullif(btrim(coalesce(p_patient ->> 'emergency_phone', '')), ''),
      nullif(btrim(coalesce(p_patient ->> 'guardian_name', '')), ''), auth.uid())
    returning * into x;
    insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, x.id, auth.uid(), 'create');
  else
    update public.patients set first_name = fn, last_name = ln, sex = p_patient ->> 'sex', birth_date = bd,
      birth_year_estimated = coalesce((p_patient ->> 'birth_year_estimated')::boolean, false), phone = ph,
      nif = nullif(btrim(coalesce(p_patient ->> 'nif', '')), ''), cin = nullif(btrim(coalesce(p_patient ->> 'cin', '')), ''),
      city_id = nullif(p_patient ->> 'city_id', '')::bigint, address = nullif(btrim(coalesce(p_patient ->> 'address', '')), ''),
      emergency_name = nullif(btrim(coalesce(p_patient ->> 'emergency_name', '')), ''),
      emergency_phone = nullif(btrim(coalesce(p_patient ->> 'emergency_phone', '')), ''),
      guardian_name = nullif(btrim(coalesce(p_patient ->> 'guardian_name', '')), ''), updated_at = now()
    where establishment_id = p_establishment and id = pid
    returning * into x;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, x.id, auth.uid(), 'update');
  end if;
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'patient', private.patient_json(x)));
end $$;

-- Jounal lekti yon dosye: pwopriyetè/manadjè (audit.view) wè kiyès ki louvri l.
create or replace function public.patient_access(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.has_permission(p_establishment, 'audit.view') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('actor', coalesce(u.email, l.actor_id::text), 'action', l.action, 'at', l.at) order by l.at desc)
    from (select * from public.patient_access_log where establishment_id = p_establishment and patient_id = p_patient order by at desc limit 200) l
    left join auth.users u on u.id = l.actor_id), '[]');
end $$;

-- ---------- Dwa ----------
revoke all on function private.role_fits(public.establishment_kind, public.member_role), private.check_role_fits(),
  private.require_clinic(uuid), private.patient_json(public.patients) from public, anon;
revoke all on function public.set_clinician(uuid, uuid, boolean), public.clinic_setup(uuid), public.save_department(uuid, uuid, text, boolean),
  public.save_service(uuid, uuid, text, uuid, bigint, public.currency_code, boolean), public.search_patients(uuid, text, int),
  public.patient_file(uuid, uuid), public.save_patient(uuid, uuid, jsonb, boolean), public.patient_access(uuid, uuid) from public, anon;
grant execute on function public.set_clinician(uuid, uuid, boolean), public.clinic_setup(uuid), public.save_department(uuid, uuid, text, boolean),
  public.save_service(uuid, uuid, text, uuid, bigint, public.currency_code, boolean), public.search_patients(uuid, text, int),
  public.patient_file(uuid, uuid), public.save_patient(uuid, uuid, jsonb, boolean), public.patient_access(uuid, uuid) to authenticated;

-- Lis ekip la montre tou si yon pwopriyetè/manadjè make klinisyen.
drop function if exists public.list_team(uuid);
create function public.list_team(p_establishment uuid) returns table (user_id uuid, email text, role public.member_role, is_active boolean, is_clinician boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.has_permission(p_establishment, 'members.manage') then raise exception 'Ou pa gen dwa wè ekip la' using errcode = '42501'; end if;
  return query select m.user_id, u.email::text, m.role, m.is_active, m.is_clinician from public.memberships m join auth.users u on u.id = m.user_id
    where m.establishment_id = p_establishment order by m.is_active desc, m.created_at;
end $$;
revoke all on function public.list_team(uuid) from public, anon;
grant execute on function public.list_team(uuid) to authenticated;

-- ===== migrations/0016_direct_sales.sql =====
-- Mòd vant: "register" (kès: ouvri, konte, fèmen) oswa "direct" (vann dirèk, san jere kès).
-- Ann Ayiti anpil biznis pa gen moun ki fòme pou kès. Nan mòd dirèk, sèvè a ouvri yon "kès dirèk"
-- pou chak vandè otomatikman: chak vant, chak peman ak chak vandè rete anrejistre menm jan (rapò, odit, kredi).
alter table public.sales_settings add column if not exists cash_mode text not null default 'register';
do $$ begin
  alter table public.sales_settings add constraint sales_settings_cash_mode check (cash_mode in ('register','direct'));
exception when duplicate_object then null; end $$;
alter table public.cash_sessions add column if not exists is_direct boolean not null default false;

create or replace function private.my_open_cash(p uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  -- "for share": kès la pa ka fèmen pandan vant lan ap anrejistre
  select id into sid from public.cash_sessions where establishment_id = p and opened_by = auth.uid() and closed_at is null for share;
  if sid is null and private.has_permission(p, 'cash.own')
     and exists (select 1 from public.sales_settings where establishment_id = p and cash_mode = 'direct') then
    perform pg_advisory_xact_lock(hashtextextended('direct-cash:' || p::text || auth.uid()::text, 0));
    select id into sid from public.cash_sessions where establishment_id = p and opened_by = auth.uid() and closed_at is null;
    if sid is null then
      insert into public.cash_sessions (establishment_id, opened_by, opening, is_direct)
      values (p, auth.uid(), '{}'::jsonb, true) returning id into sid;
      perform private.audit(p, 'cash.direct_opened', 'cash_session', sid::text);
    end if;
  end if;
  if sid is null then raise exception 'BN:cash_closed' using errcode = 'P0001'; end if;
  return sid;
end $$;

-- Pwopriyetè a (oswa yon moun ki gen establishment.manage) chwazi mòd la.
create or replace function public.set_cash_mode(p_establishment uuid, p_mode text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_write(p_establishment, 'establishment.manage');
  if p_mode not in ('register','direct') then raise exception 'BN:invalid_mode' using errcode = '22023'; end if;
  insert into public.sales_settings (establishment_id, cash_mode) values (p_establishment, p_mode)
  on conflict (establishment_id) do update set cash_mode = excluded.cash_mode, updated_at = now();
  perform private.audit(p_establishment, 'sales.cash_mode', 'settings', p_establishment::text, jsonb_build_object('mode', p_mode));
end $$;
revoke all on function public.set_cash_mode(uuid, text) from public, anon;
grant execute on function public.set_cash_mode(uuid, text) to authenticated;

-- ===== migrations/0017_clinic_visits.sql =====
-- BN Klinik, faz S4: vizit (fil datant), triyaj 4 koulè, siy vital, ijans, nòt konsiltasyon, randevou.
-- Règ yo (desizyon itilizatè a, 2026-12-04 ak 2026-12-05):
--   * Triyaj 4 koulè: red (touswit), orange (< 10 min), yellow (< 1 è), green (ka tann).
--   * Ijans: nenpòt manm (emergency.flag) ka make l, menm si plan an an lekti sèlman: swen pa janm tann yon peman.
--     Sèlman enfimyè oswa doktè (emergency.downgrade) ka retire l, ak yon rezon. Chak aksyon ekri nan emergency_events.
--   * Nòt konsiltasyon yo pa janm chanje: yon erè korije ak yon koreksyon (amends + rezon). Siy vital yo pa chanje non plis.
--   * Kontni medikal (motif, siy vital, nòt) sèlman pou clinical.view; chak lekti dosye medikal la ekri nan patient_access_log.
--   * Aplikasyon an se yon zouti jesyon: desizyon klinik yo rete responsablite pèsonèl medikal la.

alter table public.patient_access_log drop constraint if exists patient_access_log_action_check;
alter table public.patient_access_log add constraint patient_access_log_action_check check (action in ('view','create','update','clinical'));

-- ---------- Tablo ----------
create table if not exists public.appointments (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  patient_id uuid not null,
  starts_at timestamptz not null,
  duration_min smallint not null default 15 check (duration_min between 5 and 480),
  service_id uuid,
  clinician_id uuid references auth.users(id),
  status text not null default 'booked' check (status in ('booked','arrived','cancelled','no_show')),
  note text check (length(note) <= 200),            -- nòt administratif sèlman (pa kontni medikal)
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (establishment_id, id),
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict,
  foreign key (establishment_id, service_id) references public.services (establishment_id, id) on delete restrict
);
create index if not exists appointments_day on public.appointments (establishment_id, starts_at);

create table if not exists public.visits (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  patient_id uuid not null,
  visit_date date not null,
  ticket_no int not null,                           -- nimewo tikè jou a (1, 2, 3...)
  status text not null default 'waiting' check (status in ('waiting','triaged','in_consult','done','left','cancelled')),
  priority text check (priority in ('red','orange','yellow','green')),
  is_emergency boolean not null default false,
  reason text check (length(reason) <= 300),        -- motif vizit la (medikal)
  service_id uuid,
  clinician_id uuid references auth.users(id),
  appointment_id uuid,
  arrived_at timestamptz not null default now(),
  triaged_at timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  created_by uuid,
  updated_at timestamptz not null default now(),
  primary key (establishment_id, id),
  unique (establishment_id, visit_date, ticket_no),
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict,
  foreign key (establishment_id, service_id) references public.services (establishment_id, id) on delete restrict,
  foreign key (establishment_id, appointment_id) references public.appointments (establishment_id, id) on delete restrict
);
-- Yon pasyan pa ka gen 2 vizit ouvè an menm tan nan menm klinik
create unique index if not exists visits_one_open on public.visits (establishment_id, patient_id) where status in ('waiting','triaged','in_consult');
create index if not exists visits_queue on public.visits (establishment_id, visit_date, status);
create index if not exists visits_patient on public.visits (establishment_id, patient_id, arrived_at desc);

create table if not exists public.vitals (
  id bigint generated always as identity primary key,
  establishment_id uuid not null,
  visit_id uuid not null,
  bp_sys smallint check (bp_sys between 40 and 300),
  bp_dia smallint check (bp_dia between 20 and 200),
  temp_c numeric(4,1) check (temp_c between 25 and 45),
  pulse smallint check (pulse between 20 and 250),
  resp_rate smallint check (resp_rate between 4 and 80),
  spo2 smallint check (spo2 between 40 and 100),
  weight_kg numeric(5,2) check (weight_kg between 0.3 and 400),
  height_cm numeric(5,1) check (height_cm between 20 and 250),
  pain smallint check (pain between 0 and 10),
  recorded_by uuid not null,
  at timestamptz not null default now(),
  check ((bp_sys is null) = (bp_dia is null) and (bp_sys is null or bp_dia < bp_sys)),
  check (coalesce(bp_sys, temp_c, pulse, resp_rate, spo2, weight_kg, height_cm, pain) is not null),
  foreign key (establishment_id, visit_id) references public.visits (establishment_id, id) on delete restrict
);
create index if not exists vitals_visit on public.vitals (establishment_id, visit_id, at);

create table if not exists public.emergency_events (
  id bigint generated always as identity primary key,
  establishment_id uuid not null,
  visit_id uuid not null,
  action text not null check (action in ('flag','downgrade')),
  reason text check (length(reason) <= 300),
  actor_id uuid not null,
  at timestamptz not null default now(),
  check (action = 'flag' or length(btrim(coalesce(reason, ''))) >= 3),
  foreign key (establishment_id, visit_id) references public.visits (establishment_id, id) on delete restrict
);
create index if not exists emergency_events_visit on public.emergency_events (establishment_id, visit_id, at);

create table if not exists public.clinical_notes (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  visit_id uuid not null,
  author_id uuid not null,
  subjective text check (length(subjective) <= 4000),
  objective text check (length(objective) <= 4000),
  assessment text check (length(assessment) <= 4000),
  plan text check (length(plan) <= 4000),
  diagnosis text check (length(diagnosis) <= 300),
  icd10 text check (icd10 ~ '^[A-Z][0-9]{2}(\.[0-9A-Z]{1,4})?$'),
  amends uuid,                                      -- nòt sa a korije yon lòt nòt
  amend_reason text check (length(amend_reason) <= 300),
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  check (coalesce(nullif(btrim(subjective), ''), nullif(btrim(objective), ''), nullif(btrim(assessment), ''),
                  nullif(btrim(plan), ''), nullif(btrim(diagnosis), '')) is not null),
  check (amends is null or length(btrim(coalesce(amend_reason, ''))) >= 3),
  foreign key (establishment_id, visit_id) references public.visits (establishment_id, id) on delete restrict,
  foreign key (establishment_id, amends) references public.clinical_notes (establishment_id, id) on delete restrict
);
create index if not exists clinical_notes_visit on public.clinical_notes (establishment_id, visit_id, created_at);

-- Siy vital, ijans ak nòt: ajoute sèlman
drop trigger if exists vitals_append_only on public.vitals;
create trigger vitals_append_only before update or delete on public.vitals for each row execute function private.forbid_change();
drop trigger if exists emergency_events_append_only on public.emergency_events;
create trigger emergency_events_append_only before update or delete on public.emergency_events for each row execute function private.forbid_change();
drop trigger if exists clinical_notes_append_only on public.clinical_notes;
create trigger clinical_notes_append_only before update or delete on public.clinical_notes for each row execute function private.forbid_change();

revoke all on public.appointments, public.visits, public.vitals, public.emergency_events, public.clinical_notes from public, anon, authenticated;
alter table public.appointments enable row level security;
alter table public.visits enable row level security;
alter table public.vitals enable row level security;
alter table public.emergency_events enable row level security;
alter table public.clinical_notes enable row level security;

-- ---------- Èd ----------
create or replace function private.require_perm(p uuid, perm text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.has_permission(p, perm) then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  perform private.require_clinic(p);
end $$;

-- Moun ki ka bay swen nan klinik la (pou asiyen yon vizit oswa yon randevou)
create or replace function private.is_clinician_member(p uuid, u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m where m.establishment_id = p and m.user_id = u and m.is_active
    and (m.role in ('doctor','nurse') or (m.is_clinician and m.role in ('owner','manager'))));
$$;

create or replace function private.priority_rank(x text) returns int language sql immutable set search_path = '' as $$
  select case x when 'red' then 1 when 'orange' then 2 when 'yellow' then 3 when 'green' then 4 else 5 end;
$$;

create or replace function private.visit_row(p uuid, v uuid, lock boolean default false) returns public.visits
language plpgsql security definer set search_path = '' as $$
declare x public.visits;
begin
  if lock then select * into x from public.visits where establishment_id = p and id = v for update;
  else select * into x from public.visits where establishment_id = p and id = v; end if;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  return x;
end $$;

-- Sa fil datant lan montre. Motif la sèlman pou moun ki gen clinical.view.
create or replace function private.visit_json(x public.visits, clinical boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', x.id, 'patient', private.patient_json(pt), 'ticket_no', x.ticket_no, 'visit_date', x.visit_date,
    'status', x.status, 'priority', x.priority, 'is_emergency', x.is_emergency,
    'reason', case when clinical then x.reason end,
    'service', (select s.name from public.services s where s.establishment_id = x.establishment_id and s.id = x.service_id),
    'clinician_id', x.clinician_id, 'clinician', (select u.email from auth.users u where u.id = x.clinician_id),
    'arrived_at', x.arrived_at, 'triaged_at', x.triaged_at, 'started_at', x.started_at, 'ended_at', x.ended_at)
  from public.patients pt where pt.establishment_id = x.establishment_id and pt.id = x.patient_id;
$$;

create or replace function private.add_vitals(p uuid, v uuid, j jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n numeric;
begin
  if j is null or j = '{}'::jsonb or not exists (select 1 from jsonb_each_text(j) e where nullif(btrim(e.value), '') is not null) then return false; end if;
  insert into public.vitals (establishment_id, visit_id, bp_sys, bp_dia, temp_c, pulse, resp_rate, spo2, weight_kg, height_cm, pain, recorded_by)
  values (p, v, nullif(j ->> 'bp_sys', '')::smallint, nullif(j ->> 'bp_dia', '')::smallint, nullif(j ->> 'temp_c', '')::numeric,
    nullif(j ->> 'pulse', '')::smallint, nullif(j ->> 'resp_rate', '')::smallint, nullif(j ->> 'spo2', '')::smallint,
    nullif(j ->> 'weight_kg', '')::numeric, nullif(j ->> 'height_cm', '')::numeric, nullif(j ->> 'pain', '')::smallint, auth.uid());
  return true;
exception when check_violation or numeric_value_out_of_range or invalid_text_representation then
  raise exception 'BN:vitals_range' using errcode = '22023';
end $$;

-- ---------- RPC: fil datant ----------
-- Vizit jodi a + sa ki rete ouvè depi yè. Lòd: ijans, priyorite, lè arive.
create or replace function public.queue_today(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare clinical boolean; today date := private.haiti_today();
begin
  perform private.require_perm(p_establishment, 'patient.view');
  clinical := private.has_permission(p_establishment, 'clinical.view');
  return jsonb_build_object('today', today, 'visits', coalesce((select jsonb_agg(private.visit_json(v, clinical)
      order by (v.status in ('done','left','cancelled')), v.is_emergency desc, private.priority_rank(v.priority), v.arrived_at)
    from public.visits v where v.establishment_id = p_establishment
      and (v.visit_date = today or v.status in ('waiting','triaged','in_consult'))), '[]'));
end $$;

-- Pasyan an rive. Yon ijans pase menm si plan an an lekti sèlman (swen pa tann peman).
create or replace function public.check_in(p_establishment uuid, p_op uuid, p_patient uuid, p_service uuid default null,
  p_appointment uuid default null, p_emergency boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('patient', p_patient, 'service', p_service, 'appointment', p_appointment, 'emergency', p_emergency);
  done jsonb; x public.visits; today date := private.haiti_today();
begin
  if p_emergency then perform private.require_perm(p_establishment, 'emergency.flag');
  else perform private.require_write(p_establishment, 'queue.manage'); perform private.require_clinic(p_establishment); end if;
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient and is_active) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  select * into x from public.visits where establishment_id = p_establishment and patient_id = p_patient and status in ('waiting','triaged','in_consult');
  if found then
    if p_emergency and not x.is_emergency then
      update public.visits set is_emergency = true, updated_at = now() where establishment_id = p_establishment and id = x.id returning * into x;
      insert into public.emergency_events (establishment_id, visit_id, action, actor_id) values (p_establishment, x.id, 'flag', auth.uid());
    end if;
    return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'already_open', 'visit', private.visit_json(x, false)));
  end if;
  if p_appointment is not null then
    update public.appointments set status = 'arrived', updated_at = now()
    where establishment_id = p_establishment and id = p_appointment and patient_id = p_patient and status = 'booked';
    if not found then raise exception 'BN:appointment_state' using errcode = '22023'; end if;
  end if;
  insert into public.visits (establishment_id, patient_id, visit_date, ticket_no, service_id, appointment_id, is_emergency, created_by,
    clinician_id)
  values (p_establishment, p_patient, today, private.next_no(p_establishment, 'ticket:' || today)::int, p_service, p_appointment,
    p_emergency, auth.uid(), (select a.clinician_id from public.appointments a where a.establishment_id = p_establishment and a.id = p_appointment))
  returning * into x;
  if p_emergency then
    insert into public.emergency_events (establishment_id, visit_id, action, actor_id) values (p_establishment, x.id, 'flag', auth.uid());
  end if;
  perform private.audit(p_establishment, 'visit.checked_in', 'visit', x.id::text, jsonb_build_object('ticket', x.ticket_no, 'emergency', p_emergency));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'visit', private.visit_json(x, false)));
end $$;

-- Triyaj: koulè + motif + siy vital (enfimyè/doktè). Wouj = ijans otomatikman.
create or replace function public.triage_visit(p_establishment uuid, p_op uuid, p_visit uuid, p_priority text, p_reason text, p_vitals jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('visit', p_visit, 'priority', p_priority, 'reason', p_reason, 'vitals', p_vitals);
  done jsonb; x public.visits; was boolean;
begin
  perform private.require_write(p_establishment, 'vitals.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if p_priority is null or p_priority not in ('red','orange','yellow','green') then raise exception 'BN:priority' using errcode = '22023'; end if;
  x := private.visit_row(p_establishment, p_visit, true);
  if x.status not in ('waiting','triaged','in_consult') then raise exception 'BN:visit_closed' using errcode = '22023'; end if;
  was := x.is_emergency;
  perform private.add_vitals(p_establishment, x.id, p_vitals);
  update public.visits set priority = p_priority, reason = coalesce(nullif(btrim(coalesce(p_reason, '')), ''), reason),
    status = case when status = 'waiting' then 'triaged' else status end, triaged_at = coalesce(triaged_at, now()),
    is_emergency = is_emergency or p_priority = 'red', updated_at = now()
  where establishment_id = p_establishment and id = x.id returning * into x;
  if p_priority = 'red' and not was then
    insert into public.emergency_events (establishment_id, visit_id, action, reason, actor_id) values (p_establishment, x.id, 'flag', 'triage', auth.uid());
  end if;
  perform private.audit(p_establishment, 'visit.triaged', 'visit', x.id::text, jsonb_build_object('priority', p_priority));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'visit', private.visit_json(x, true)));
end $$;

create or replace function public.record_vitals(p_establishment uuid, p_op uuid, p_visit uuid, p_vitals jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('visit', p_visit, 'vitals', p_vitals); done jsonb; x public.visits;
begin
  perform private.require_write(p_establishment, 'vitals.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  x := private.visit_row(p_establishment, p_visit);
  if x.status in ('cancelled') then raise exception 'BN:visit_closed' using errcode = '22023'; end if;
  if not private.add_vitals(p_establishment, x.id, p_vitals) then raise exception 'BN:vitals_empty' using errcode = '22023'; end if;
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved'));
end $$;

-- Ijans: nenpòt manm ki gen emergency.flag, menm an lekti sèlman.
create or replace function public.flag_emergency(p_establishment uuid, p_visit uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.visits;
begin
  perform private.require_perm(p_establishment, 'emergency.flag');
  x := private.visit_row(p_establishment, p_visit, true);
  if x.status not in ('waiting','triaged','in_consult') then raise exception 'BN:visit_closed' using errcode = '22023'; end if;
  if not x.is_emergency then
    update public.visits set is_emergency = true, updated_at = now() where establishment_id = p_establishment and id = x.id returning * into x;
    insert into public.emergency_events (establishment_id, visit_id, action, actor_id) values (p_establishment, x.id, 'flag', auth.uid());
    perform private.audit(p_establishment, 'emergency.flagged', 'visit', x.id::text, '{}');
  end if;
  return private.visit_json(x, private.has_permission(p_establishment, 'clinical.view'));
end $$;

-- Retire ijans: enfimyè/doktè sèlman, ak yon rezon. Si koulè a te wouj, li pase oranj.
create or replace function public.downgrade_emergency(p_establishment uuid, p_visit uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.visits;
begin
  perform private.require_perm(p_establishment, 'emergency.downgrade');
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  x := private.visit_row(p_establishment, p_visit, true);
  if not x.is_emergency then raise exception 'BN:not_emergency' using errcode = '22023'; end if;
  update public.visits set is_emergency = false, priority = case when priority = 'red' then 'orange' else priority end, updated_at = now()
  where establishment_id = p_establishment and id = x.id returning * into x;
  insert into public.emergency_events (establishment_id, visit_id, action, reason, actor_id) values (p_establishment, x.id, 'downgrade', btrim(p_reason), auth.uid());
  perform private.audit(p_establishment, 'emergency.downgraded', 'visit', x.id::text, jsonb_build_object('reason', btrim(p_reason)));
  return private.visit_json(x, true);
end $$;

-- Chanje eta vizit la:
--   in_consult / done: klinisyen (clinical.write). left / cancelled: resepsyon (queue.manage), pa pou yon ijans ki ouvè.
create or replace function public.set_visit_status(p_establishment uuid, p_visit uuid, p_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.visits;
begin
  perform private.require_write(p_establishment, case when p_status in ('in_consult','done') then 'clinical.write' else 'queue.manage' end);
  perform private.require_clinic(p_establishment);
  x := private.visit_row(p_establishment, p_visit, true);
  if p_status = 'in_consult' and x.status in ('waiting','triaged') then
    update public.visits set status = 'in_consult', started_at = now(), clinician_id = coalesce(clinician_id, auth.uid()), updated_at = now()
    where establishment_id = p_establishment and id = x.id returning * into x;
  elsif p_status = 'done' and x.status in ('waiting','triaged','in_consult') then
    update public.visits set status = 'done', ended_at = now(), started_at = coalesce(started_at, now()),
      clinician_id = coalesce(clinician_id, auth.uid()), updated_at = now()
    where establishment_id = p_establishment and id = x.id returning * into x;
  elsif p_status in ('left','cancelled') and x.status in ('waiting','triaged') then
    if x.is_emergency and not private.has_permission(p_establishment, 'emergency.downgrade') then
      raise exception 'BN:emergency_open' using errcode = '22023';
    end if;
    update public.visits set status = p_status, ended_at = now(), updated_at = now()
    where establishment_id = p_establishment and id = x.id returning * into x;
  else
    raise exception 'BN:visit_state' using errcode = '22023';
  end if;
  perform private.audit(p_establishment, 'visit.' || p_status, 'visit', x.id::text, '{}');
  return private.visit_json(x, private.has_permission(p_establishment, 'clinical.view'));
end $$;

create or replace function public.assign_visit(p_establishment uuid, p_visit uuid, p_clinician uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.visits;
begin
  perform private.require_write(p_establishment, 'queue.manage');
  perform private.require_clinic(p_establishment);
  if p_clinician is not null and not private.is_clinician_member(p_establishment, p_clinician) then raise exception 'BN:not_clinician' using errcode = '22023'; end if;
  x := private.visit_row(p_establishment, p_visit, true);
  if x.status not in ('waiting','triaged','in_consult') then raise exception 'BN:visit_closed' using errcode = '22023'; end if;
  update public.visits set clinician_id = p_clinician, updated_at = now() where establishment_id = p_establishment and id = x.id returning * into x;
  return private.visit_json(x, private.has_permission(p_establishment, 'clinical.view'));
end $$;

create or replace function public.clinic_clinicians(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'patient.view');
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'email', u.email, 'role', m.role) order by u.email)
    from public.memberships m join auth.users u on u.id = m.user_id
    where m.establishment_id = p_establishment and private.is_clinician_member(p_establishment, m.user_id)), '[]');
end $$;

-- ---------- RPC: nòt konsiltasyon (pa janm chanje; korije ak yon koreksyon) ----------
create or replace function public.save_note(p_establishment uuid, p_op uuid, p_visit uuid, p_note jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('visit', p_visit, 'note', p_note); done jsonb; x public.visits; nid uuid;
  v_amends uuid := nullif(p_note ->> 'amends', '')::uuid; t text;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  x := private.visit_row(p_establishment, p_visit);
  if x.status = 'cancelled' then raise exception 'BN:visit_closed' using errcode = '22023'; end if;
  if v_amends is not null and not exists (select 1 from public.clinical_notes n where n.establishment_id = p_establishment and n.id = v_amends
      and n.visit_id in (select v.id from public.visits v where v.establishment_id = p_establishment and v.patient_id = x.patient_id)) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  t := upper(nullif(btrim(coalesce(p_note ->> 'icd10', '')), ''));
  insert into public.clinical_notes (establishment_id, visit_id, author_id, subjective, objective, assessment, plan, diagnosis, icd10, amends, amend_reason)
  values (p_establishment, x.id, auth.uid(), nullif(btrim(coalesce(p_note ->> 'subjective', '')), ''), nullif(btrim(coalesce(p_note ->> 'objective', '')), ''),
    nullif(btrim(coalesce(p_note ->> 'assessment', '')), ''), nullif(btrim(coalesce(p_note ->> 'plan', '')), ''),
    nullif(btrim(coalesce(p_note ->> 'diagnosis', '')), ''), t, v_amends, nullif(btrim(coalesce(p_note ->> 'amend_reason', '')), ''))
  returning id into nid;
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'id', nid));
exception
  when check_violation then raise exception 'BN:note_invalid' using errcode = '22023';
end $$;

-- Dosye medikal yon pasyan: vizit, siy vital, nòt, ijans. Chak lekti ekri nan jounal la.
create or replace function public.patient_clinical(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'clinical.view');
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, p_patient, auth.uid(), 'clinical');
  return coalesce((select jsonb_agg(private.visit_json(v, true) || jsonb_build_object(
      'vitals', coalesce((select jsonb_agg(jsonb_build_object('bp_sys', s.bp_sys, 'bp_dia', s.bp_dia, 'temp_c', s.temp_c, 'pulse', s.pulse,
          'resp_rate', s.resp_rate, 'spo2', s.spo2, 'weight_kg', s.weight_kg, 'height_cm', s.height_cm, 'pain', s.pain, 'at', s.at,
          'by', (select u.email from auth.users u where u.id = s.recorded_by)) order by s.at)
        from public.vitals s where s.establishment_id = p_establishment and s.visit_id = v.id), '[]'),
      'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'subjective', n.subjective, 'objective', n.objective, 'assessment', n.assessment,
          'plan', n.plan, 'diagnosis', n.diagnosis, 'icd10', n.icd10, 'amends', n.amends, 'amend_reason', n.amend_reason, 'at', n.created_at,
          'author', (select u.email from auth.users u where u.id = n.author_id)) order by n.created_at)
        from public.clinical_notes n where n.establishment_id = p_establishment and n.visit_id = v.id), '[]'),
      'emergency', coalesce((select jsonb_agg(jsonb_build_object('action', e.action, 'reason', e.reason, 'at', e.at,
          'by', (select u.email from auth.users u where u.id = e.actor_id)) order by e.at)
        from public.emergency_events e where e.establishment_id = p_establishment and e.visit_id = v.id), '[]'))
    order by v.arrived_at desc)
    from (select * from public.visits where establishment_id = p_establishment and patient_id = p_patient order by arrived_at desc limit 100) v), '[]');
end $$;

-- ---------- RPC: randevou ----------
create or replace function private.appointment_json(a public.appointments) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'patient', private.patient_json(pt), 'starts_at', a.starts_at, 'duration_min', a.duration_min,
    'service_id', a.service_id, 'service', (select s.name from public.services s where s.establishment_id = a.establishment_id and s.id = a.service_id),
    'clinician_id', a.clinician_id, 'clinician', (select u.email from auth.users u where u.id = a.clinician_id),
    'status', a.status, 'note', a.note)
  from public.patients pt where pt.establishment_id = a.establishment_id and pt.id = a.patient_id;
$$;

-- Randevou yon jou (lè Ayiti)
create or replace function public.appointments_day(p_establishment uuid, p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'patient.view');
  return coalesce((select jsonb_agg(private.appointment_json(a) order by a.starts_at)
    from public.appointments a where a.establishment_id = p_establishment
      and (a.starts_at at time zone 'America/Port-au-Prince')::date = p_day), '[]');
end $$;

create or replace function public.save_appointment(p_establishment uuid, p_op uuid, p_appt jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('appt', p_appt); done jsonb; a public.appointments;
  aid uuid := nullif(p_appt ->> 'id', '')::uuid; who uuid := nullif(p_appt ->> 'clinician_id', '')::uuid;
  at timestamptz := nullif(p_appt ->> 'starts_at', '')::timestamptz;
begin
  perform private.require_write(p_establishment, 'queue.manage');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if at is null or at < now() - interval '1 day' or at > now() + interval '2 years' then raise exception 'BN:appointment_time' using errcode = '22023'; end if;
  if who is not null and not private.is_clinician_member(p_establishment, who) then raise exception 'BN:not_clinician' using errcode = '22023'; end if;
  if aid is null then
    insert into public.appointments (establishment_id, patient_id, starts_at, duration_min, service_id, clinician_id, note, created_by)
    values (p_establishment, (p_appt ->> 'patient_id')::uuid, at, coalesce(nullif(p_appt ->> 'duration_min', '')::smallint, 15),
      nullif(p_appt ->> 'service_id', '')::uuid, who, nullif(btrim(coalesce(p_appt ->> 'note', '')), ''), auth.uid())
    returning * into a;
  else
    update public.appointments set starts_at = at, duration_min = coalesce(nullif(p_appt ->> 'duration_min', '')::smallint, duration_min),
      service_id = nullif(p_appt ->> 'service_id', '')::uuid, clinician_id = who, note = nullif(btrim(coalesce(p_appt ->> 'note', '')), ''), updated_at = now()
    where establishment_id = p_establishment and id = aid and status = 'booked' returning * into a;
    if not found then raise exception 'BN:appointment_state' using errcode = '22023'; end if;
  end if;
  perform private.audit(p_establishment, 'appointment.saved', 'appointment', a.id::text, jsonb_build_object('starts_at', a.starts_at));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'appointment', private.appointment_json(a)));
exception when foreign_key_violation then raise exception 'BN:not_found' using errcode = 'P0002';
end $$;

create or replace function public.set_appointment_status(p_establishment uuid, p_id uuid, p_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.appointments;
begin
  perform private.require_write(p_establishment, 'queue.manage');
  perform private.require_clinic(p_establishment);
  if p_status not in ('cancelled','no_show') then raise exception 'BN:appointment_state' using errcode = '22023'; end if;
  update public.appointments set status = p_status, updated_at = now()
  where establishment_id = p_establishment and id = p_id and status = 'booked' returning * into a;
  if not found then raise exception 'BN:appointment_state' using errcode = '22023'; end if;
  perform private.audit(p_establishment, 'appointment.' || p_status, 'appointment', a.id::text, '{}');
  return private.appointment_json(a);
end $$;

-- ---------- Dwa ----------
revoke all on function private.require_perm(uuid, text), private.is_clinician_member(uuid, uuid), private.priority_rank(text),
  private.visit_row(uuid, uuid, boolean), private.visit_json(public.visits, boolean), private.add_vitals(uuid, uuid, jsonb),
  private.appointment_json(public.appointments) from public, anon;
revoke all on function public.queue_today(uuid), public.check_in(uuid, uuid, uuid, uuid, uuid, boolean),
  public.triage_visit(uuid, uuid, uuid, text, text, jsonb), public.record_vitals(uuid, uuid, uuid, jsonb), public.flag_emergency(uuid, uuid),
  public.downgrade_emergency(uuid, uuid, text), public.set_visit_status(uuid, uuid, text), public.assign_visit(uuid, uuid, uuid),
  public.clinic_clinicians(uuid), public.save_note(uuid, uuid, uuid, jsonb), public.patient_clinical(uuid, uuid),
  public.appointments_day(uuid, date), public.save_appointment(uuid, uuid, jsonb), public.set_appointment_status(uuid, uuid, text) from public, anon;
grant execute on function public.queue_today(uuid), public.check_in(uuid, uuid, uuid, uuid, uuid, boolean),
  public.triage_visit(uuid, uuid, uuid, text, text, jsonb), public.record_vitals(uuid, uuid, uuid, jsonb), public.flag_emergency(uuid, uuid),
  public.downgrade_emergency(uuid, uuid, text), public.set_visit_status(uuid, uuid, text), public.assign_visit(uuid, uuid, uuid),
  public.clinic_clinicians(uuid), public.save_note(uuid, uuid, uuid, jsonb), public.patient_clinical(uuid, uuid),
  public.appointments_day(uuid, date), public.save_appointment(uuid, uuid, jsonb), public.set_appointment_status(uuid, uuid, text) to authenticated;

-- ===== migrations/0018_mfa_optional.sql =====
-- Verifikasyon an 2 etap vin OPSYONÈL pou itilizatè yo (desizyon itilizatè a, 2026-12-05).
--   * Chak moun (pwopriyetè yo tou) aktive oswa dezaktive l li menm nan Paramèt app la; login lan pa fòse l ankò.
--   * Admin BN (panèl platfòm lan) rete obligatwa: kont sa a ka wè tout etablisman yo.
--   * Si yon kont aktive 2 etap, sèvè a toujou mande kòd la (sesyon aal2) anvan l montre done yo (session_ok pa chanje).
create or replace function private.mfa_required(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.platform_admins a where a.user_id = u);
$$;
revoke all on function private.mfa_required(uuid) from public, anon;

-- ===== migrations/0019_clinic_billing.sql =====
-- BN Klinik, faz S5: fakti, asirans, rabè ak kès klinik la.
-- Règ yo (desizyon itilizatè a, 2026-12-05):
--   * Yon fakti kreye otomatikman lè pasyan an rive (check-in), ak pri sèvis la. Swen pa janm tann yon peman:
--     si fakti a pa ka kreye (plan an lekti sèlman, pa gen to dola...), vizit la pase kanmenm.
--   * Asirans: yon pousantaj senp pa asirè. Pati asirè a make "peye" alamen pa pwopriyetè/manadjè.
--   * Balans pasyan an pa gen limit; resepsyon wè yon avètisman.
--   * Rabè ak swen gratis: pwopriyetè/manadjè (invoice.approve) apwouve, toujou ak yon rezon.
--   * Liy fakti ak peman yo ajoute sèlman: yon erè korije ak yon liy anilasyon (cancels + rezon).
--   * Kesye a wè non sèvis yo sèlman, pa janm dyagnostik la.
--   * "billing.view" (0001) se abònman BN; fakti klinik yo itilize "invoice.*".

insert into public.role_permissions (role, permission)
select r.role::public.member_role, p from (values
 ('owner',        'invoice.view,invoice.edit,invoice.collect,invoice.approve'),
 ('manager',      'invoice.view,invoice.edit,invoice.collect,invoice.approve'),
 ('receptionist', 'invoice.view,invoice.edit,invoice.collect,cash.own'),
 ('cashier',      'invoice.view,invoice.edit,invoice.collect'),
 ('doctor',       'invoice.view,invoice.edit'),
 ('nurse',        'invoice.view,invoice.edit')
) r(role, list), unnest(string_to_array(r.list, ',')) p
on conflict do nothing;

-- ---------- Tablo ----------
create table if not exists public.insurers (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 120),
  coverage_bp int not null check (coverage_bp between 0 and 10000),     -- 8000 = 80 %
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (establishment_id, id)
);
create unique index if not exists insurers_name on public.insurers (establishment_id, lower(btrim(name)));

create table if not exists public.patient_coverage (
  establishment_id uuid not null,
  patient_id uuid not null,
  insurer_id uuid not null,
  member_no text check (length(member_no) <= 60),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (establishment_id, patient_id),
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict,
  foreign key (establishment_id, insurer_id) references public.insurers (establishment_id, id) on delete restrict
);

create table if not exists public.invoices (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  invoice_no text not null,                          -- ANE-000123
  visit_id uuid not null,
  patient_id uuid not null,
  insurer_id uuid,
  coverage_bp int not null default 0 check (coverage_bp between 0 and 10000),   -- foto pousantaj la lè l kreye
  member_no text check (length(member_no) <= 60),
  insurer_status text not null default 'none' check (insurer_status in ('none','pending','paid','rejected')),
  insurer_note text check (length(insurer_note) <= 200),
  status text not null default 'open' check (status in ('open','void')),
  void_reason text check (length(void_reason) <= 200),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (establishment_id, id),
  unique (establishment_id, invoice_no),
  unique (establishment_id, visit_id),
  check (status = 'open' or length(btrim(coalesce(void_reason, ''))) >= 3),
  foreign key (establishment_id, visit_id) references public.visits (establishment_id, id) on delete restrict,
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict,
  foreign key (establishment_id, insurer_id) references public.insurers (establishment_id, id) on delete restrict
);
create index if not exists invoices_patient on public.invoices (establishment_id, patient_id, created_at desc);
create index if not exists invoices_open on public.invoices (establishment_id, created_at desc) where status = 'open';

create table if not exists public.invoice_lines (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  invoice_id uuid not null,
  service_id uuid,
  label text not null check (length(btrim(label)) between 1 and 160),
  qty int not null default 1 check (qty between 1 and 1000),
  unit_minor bigint not null check (unit_minor between 0 and 100000000000),
  currency public.currency_code not null default 'HTG',
  rate bigint not null default 1000000,
  amount_htg bigint not null,                        -- siyen: yon anilasyon negatif
  cancels uuid,
  reason text check (length(reason) <= 200),
  actor_id uuid,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  unique (establishment_id, cancels),
  check ((cancels is null and amount_htg >= 0) or (cancels is not null and amount_htg <= 0 and length(btrim(coalesce(reason, ''))) >= 3)),
  foreign key (establishment_id, invoice_id) references public.invoices (establishment_id, id) on delete restrict,
  foreign key (establishment_id, service_id) references public.services (establishment_id, id) on delete restrict,
  foreign key (establishment_id, cancels) references public.invoice_lines (establishment_id, id) on delete restrict
);
create index if not exists invoice_lines_invoice on public.invoice_lines (establishment_id, invoice_id, created_at);

create table if not exists public.invoice_discounts (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  invoice_id uuid not null,
  amount_htg bigint not null check (amount_htg between 1 and 100000000000),
  reason text not null check (length(btrim(reason)) between 3 and 200),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by uuid not null,
  requested_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  primary key (establishment_id, id),
  foreign key (establishment_id, invoice_id) references public.invoices (establishment_id, id) on delete restrict
);
create index if not exists invoice_discounts_invoice on public.invoice_discounts (establishment_id, invoice_id);

drop trigger if exists invoice_lines_append_only on public.invoice_lines;
create trigger invoice_lines_append_only before update or delete on public.invoice_lines for each row execute function private.forbid_change();
drop trigger if exists invoice_lines_no_truncate on public.invoice_lines;
create trigger invoice_lines_no_truncate before truncate on public.invoice_lines for each statement execute function private.forbid_change();

revoke all on public.insurers, public.patient_coverage, public.invoices, public.invoice_lines, public.invoice_discounts from public, anon, authenticated;
alter table public.insurers enable row level security;
alter table public.patient_coverage enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_lines enable row level security;
alter table public.invoice_discounts enable row level security;

-- ---------- Lajan: peman fakti yo antre nan menm kès la ----------
alter table public.money_moves add column if not exists invoice_id uuid;
do $$ begin
  alter table public.money_moves add constraint money_moves_invoice_fk foreign key (establishment_id, invoice_id)
    references public.invoices (establishment_id, id);
exception when duplicate_object then null; end $$;
alter table public.money_moves drop constraint if exists money_moves_kind_check;
alter table public.money_moves add constraint money_moves_kind_check
  check (kind in ('sale','change','void','refund','debt_payment','invoice_payment','invoice_change'));
create index if not exists money_invoice_idx on public.money_moves (establishment_id, invoice_id) where invoice_id is not null;
drop index if exists public.mobile_reference_once;
create unique index if not exists mobile_reference_once on public.money_moves (establishment_id, method, upper(reference))
  where method <> 'cash' and kind in ('sale','debt_payment','invoice_payment');

-- ---------- Èd ----------
create or replace function private.invoice_row(p uuid, i uuid, lock boolean default false) returns public.invoices
language plpgsql security definer set search_path = '' as $$
declare x public.invoices;
begin
  if lock then select * into x from public.invoices where establishment_id = p and id = i for update;
  else select * into x from public.invoices where establishment_id = p and id = i; end if;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  return x;
end $$;

-- Total yo, an goud (santim). Pati pasyan = nèt - pati asirè; rès = pati pasyan - sa l peye.
create or replace function private.invoice_totals(x public.invoices) returns jsonb
language sql stable security definer set search_path = '' as $$
  with g as (select coalesce(sum(amount_htg), 0)::bigint v from public.invoice_lines where establishment_id = x.establishment_id and invoice_id = x.id),
  d as (select least(coalesce(sum(amount_htg), 0), (select v from g))::bigint v from public.invoice_discounts
        where establishment_id = x.establishment_id and invoice_id = x.id and status = 'approved'),
  pd as (select coalesce(sum(amount_htg), 0)::bigint v from public.invoice_discounts
        where establishment_id = x.establishment_id and invoice_id = x.id and status = 'pending'),
  pay as (select coalesce(sum(htg_minor), 0)::bigint v from public.money_moves
        where establishment_id = x.establishment_id and invoice_id = x.id and kind in ('invoice_payment','invoice_change')),
  t as (select g.v gross, d.v discount, g.v - d.v net, pd.v pending_discount, pay.v paid,
          case when x.insurer_status in ('pending','paid') then round((g.v - d.v)::numeric * x.coverage_bp / 10000)::bigint else 0 end insurer
        from g, d, pd, pay)
  select jsonb_build_object('gross', gross, 'discount', discount, 'net', net, 'pending_discount', pending_discount,
    'insurer', insurer, 'patient', net - insurer, 'paid', paid,
    'due', case when x.status = 'void' then 0 else net - insurer - paid end) from t;
$$;

-- Sa ki parèt pou yon fakti. Pa gen okenn kontni medikal.
create or replace function private.invoice_json(x public.invoices, detail boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', x.id, 'invoice_no', x.invoice_no, 'visit_id', x.visit_id, 'status', x.status, 'void_reason', x.void_reason,
    'patient', (select private.patient_json(pt) from public.patients pt where pt.establishment_id = x.establishment_id and pt.id = x.patient_id),
    'insurer', (select jsonb_build_object('id', i.id, 'name', i.name) from public.insurers i where i.establishment_id = x.establishment_id and i.id = x.insurer_id),
    'coverage_bp', x.coverage_bp, 'member_no', x.member_no, 'insurer_status', x.insurer_status, 'insurer_note', x.insurer_note,
    'created_at', x.created_at, 'totals', private.invoice_totals(x))
  || case when not detail then '{}'::jsonb else jsonb_build_object(
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'label', l.label, 'qty', l.qty, 'unit_minor', l.unit_minor,
        'currency', l.currency, 'rate', l.rate, 'amount_htg', l.amount_htg, 'cancels', l.cancels, 'reason', l.reason, 'created_at', l.created_at,
        'cancelled', exists (select 1 from public.invoice_lines c where c.establishment_id = l.establishment_id and c.cancels = l.id))
        order by l.created_at, l.id) from public.invoice_lines l where l.establishment_id = x.establishment_id and l.invoice_id = x.id), '[]'),
    'discounts', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'amount_htg', d.amount_htg, 'reason', d.reason, 'status', d.status,
        'requested_at', d.requested_at, 'requested_by', (select split_part(u.email::text, '@', 1) from auth.users u where u.id = d.requested_by),
        'decided_by', (select split_part(u.email::text, '@', 1) from auth.users u where u.id = d.decided_by)) order by d.requested_at)
        from public.invoice_discounts d where d.establishment_id = x.establishment_id and d.invoice_id = x.id), '[]'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'method', m.method, 'currency', m.currency,
        'amount_minor', m.amount_minor, 'htg_minor', m.htg_minor, 'reference', m.reference, 'created_at', m.created_at,
        'by', (select split_part(u.email::text, '@', 1) from auth.users u where u.id = m.actor_id)) order by m.created_at, m.id)
        from public.money_moves m where m.establishment_id = x.establishment_id and m.invoice_id = x.id), '[]')) end;
$$;

-- Kreye fakti yon vizit si l poko genyen (ak liy sèvis la). Retounen id fakti a.
create or replace function private.ensure_invoice(p uuid, v uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare inv uuid; vis public.visits; cov record; svc record; r bigint; yr text := to_char(private.haiti_today(), 'YYYY');
begin
  select id into inv from public.invoices where establishment_id = p and visit_id = v;
  if inv is not null then return inv; end if;
  select * into vis from public.visits where establishment_id = p and id = v;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  select pc.insurer_id, pc.member_no, i.coverage_bp into cov from public.patient_coverage pc
    join public.insurers i on i.establishment_id = pc.establishment_id and i.id = pc.insurer_id and i.is_active
    where pc.establishment_id = p and pc.patient_id = vis.patient_id;
  insert into public.invoices (establishment_id, invoice_no, visit_id, patient_id, insurer_id, coverage_bp, member_no, insurer_status, created_by)
  values (p, yr || '-' || lpad(private.next_no(p, 'invoice:' || yr)::text, 6, '0'), v, vis.patient_id, cov.insurer_id,
    coalesce(cov.coverage_bp, 0), cov.member_no, case when coalesce(cov.coverage_bp, 0) > 0 then 'pending' else 'none' end,
    coalesce(auth.uid(), vis.created_by))
  on conflict (establishment_id, visit_id) do nothing
  returning id into inv;
  if inv is null then   -- yon lòt tranzaksyon fenk kreye l
    select id into inv from public.invoices where establishment_id = p and visit_id = v;
    return inv;
  end if;
  select * into svc from public.services where establishment_id = p and id = vis.service_id;
  if found and svc.price_minor > 0 then
    begin
      r := private.rate_of(p, svc.currency::text);
      insert into public.invoice_lines (establishment_id, invoice_id, service_id, label, qty, unit_minor, currency, rate, amount_htg, actor_id)
      values (p, inv, svc.id, svc.name, 1, svc.price_minor, svc.currency, r, private.to_htg(svc.price_minor, r), coalesce(auth.uid(), vis.created_by));
    exception when others then null;   -- pa gen to dola: resepsyon ajoute liy lan apre
    end;
  end if;
  return inv;
end $$;

-- Lè pasyan an rive: fakti otomatik. Yon erè isit la PA JANM bloke check-in nan ni yon ijans.
create or replace function private.visit_auto_invoice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.can_write(new.establishment_id) then
    begin
      perform private.ensure_invoice(new.establishment_id, new.id);
    exception when others then null;
    end;
  end if;
  return null;
end $$;
drop trigger if exists visits_auto_invoice on public.visits;
create trigger visits_auto_invoice after insert on public.visits for each row execute function private.visit_auto_invoice();

create or replace function private.require_invoice_write(p uuid, perm text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_write(p, perm);
  perform private.require_clinic(p);
end $$;

-- ---------- RPC: asirè ----------
create or replace function public.billing_setup(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'invoice.view');
  return jsonb_build_object(
    'insurers', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'coverage_bp', i.coverage_bp, 'is_active', i.is_active) order by i.name)
      from public.insurers i where i.establishment_id = p_establishment), '[]'),
    'usd_rate', (select s.usd_rate from public.sales_settings s where s.establishment_id = p_establishment),
    'cash_mode', coalesce((select s.cash_mode from public.sales_settings s where s.establishment_id = p_establishment), 'register'),
    'approver', private.has_permission(p_establishment, 'invoice.approve'),
    'collector', private.has_permission(p_establishment, 'invoice.collect'));
end $$;

create or replace function public.save_insurer(p_establishment uuid, p_id uuid, p_name text, p_coverage_bp int, p_active boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare rid uuid := p_id;
begin
  perform private.require_invoice_write(p_establishment, 'invoice.approve');
  if p_coverage_bp is null or p_coverage_bp not between 0 and 10000 then raise exception 'BN:coverage' using errcode = '22023'; end if;
  if rid is null then
    insert into public.insurers (establishment_id, name, coverage_bp, is_active) values (p_establishment, btrim(p_name), p_coverage_bp, coalesce(p_active, true))
    returning id into rid;
  else
    update public.insurers set name = btrim(p_name), coverage_bp = p_coverage_bp, is_active = coalesce(p_active, true), updated_at = now()
    where establishment_id = p_establishment and id = rid;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  end if;
  perform private.audit(p_establishment, 'insurer.saved', 'insurer', rid::text, jsonb_build_object('name', btrim(p_name), 'coverage_bp', p_coverage_bp, 'active', p_active));
  return rid;
exception when unique_violation then raise exception 'BN:duplicate_name' using errcode = '23505';
end $$;

-- Asirans yon pasyan. Fakti ouvè ki poko peye yo pran nouvo asirans lan.
create or replace function public.set_patient_coverage(p_establishment uuid, p_patient uuid, p_insurer uuid, p_member_no text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare bp int; x public.invoices;
begin
  perform private.require_invoice_write(p_establishment, 'invoice.edit');
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  if p_insurer is null then
    delete from public.patient_coverage where establishment_id = p_establishment and patient_id = p_patient;
  else
    select coverage_bp into bp from public.insurers where establishment_id = p_establishment and id = p_insurer and is_active;
    if bp is null then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    insert into public.patient_coverage (establishment_id, patient_id, insurer_id, member_no, updated_by)
    values (p_establishment, p_patient, p_insurer, private.text_or_null(p_member_no), auth.uid())
    on conflict (establishment_id, patient_id) do update set insurer_id = excluded.insurer_id, member_no = excluded.member_no,
      updated_by = excluded.updated_by, updated_at = now();
  end if;
  for x in select * from public.invoices i where i.establishment_id = p_establishment and i.patient_id = p_patient and i.status = 'open'
      and i.insurer_status in ('none','pending')
      and not exists (select 1 from public.money_moves m where m.establishment_id = p_establishment and m.invoice_id = i.id) for update loop
    update public.invoices set insurer_id = p_insurer, coverage_bp = coalesce(bp, 0), member_no = private.text_or_null(p_member_no),
      insurer_status = case when coalesce(bp, 0) > 0 then 'pending' else 'none' end, updated_at = now()
    where establishment_id = p_establishment and id = x.id;
  end loop;
  perform private.audit(p_establishment, 'patient.coverage', 'patient', p_patient::text, jsonb_build_object('insurer', p_insurer));
  return public.patient_billing(p_establishment, p_patient);
end $$;

-- ---------- RPC: fakti ----------
-- Balans pasyan an (tout fakti ouvè) + dènye fakti li yo. Resepsyon sèvi ak sa pou avètisman an.
create or replace function public.patient_billing(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'invoice.view');
  return jsonb_build_object(
    'coverage', (select jsonb_build_object('insurer_id', pc.insurer_id, 'name', i.name, 'coverage_bp', i.coverage_bp, 'member_no', pc.member_no)
      from public.patient_coverage pc join public.insurers i on i.establishment_id = pc.establishment_id and i.id = pc.insurer_id
      where pc.establishment_id = p_establishment and pc.patient_id = p_patient),
    'balance', coalesce((select sum((private.invoice_totals(x) ->> 'due')::bigint) from public.invoices x
      where x.establishment_id = p_establishment and x.patient_id = p_patient and x.status = 'open'), 0),
    'invoices', coalesce((select jsonb_agg(private.invoice_json(x, false) order by x.created_at desc) from (
      select * from public.invoices x where x.establishment_id = p_establishment and x.patient_id = p_patient
      order by x.created_at desc limit 20) x), '[]'));
end $$;

create or replace function public.invoice_detail(p_establishment uuid, p_invoice uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'invoice.view');
  return private.invoice_json(private.invoice_row(p_establishment, p_invoice), true);
end $$;

-- Fakti yon vizit. Si l manke (vizit anvan S5, oswa plan te an lekti sèlman), li kreye l si sa posib.
create or replace function public.visit_invoice(p_establishment uuid, p_visit uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare inv uuid;
begin
  perform private.require_perm(p_establishment, 'invoice.view');
  select id into inv from public.invoices where establishment_id = p_establishment and visit_id = p_visit;
  if inv is null then
    if not exists (select 1 from public.visits where establishment_id = p_establishment and id = p_visit) then
      raise exception 'BN:not_found' using errcode = 'P0002';
    end if;
    if not private.can_write(p_establishment) or not private.has_permission(p_establishment, 'invoice.edit') then return null; end if;
    inv := private.ensure_invoice(p_establishment, p_visit);
  end if;
  return private.invoice_json(private.invoice_row(p_establishment, inv), true);
end $$;

-- Ajoute yon liy. Pri sèvis la soti nan katalòg la; yon lòt pri (oswa yon liy san sèvis) mande invoice.approve.
create or replace function public.add_invoice_line(p_establishment uuid, p_op uuid, p_invoice uuid, p_line jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('k', 'inv_line', 'i', p_invoice, 'x', p_line); done jsonb; x public.invoices; svc record;
  qty int; unit bigint; cur text := 'HTG'; label text; r bigint; custom boolean; sid uuid;
begin
  perform private.require_invoice_write(p_establishment, 'invoice.edit');
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  x := private.invoice_row(p_establishment, p_invoice, true);
  if x.status <> 'open' then raise exception 'BN:invoice_closed' using errcode = 'P0001'; end if;
  qty := coalesce(nullif(p_line ->> 'qty', '')::int, 1);
  if qty not between 1 and 1000 then raise exception 'BN:invalid_line' using errcode = '22023'; end if;
  if nullif(p_line ->> 'service_id', '') is not null then
    select * into svc from public.services where establishment_id = p_establishment and id = (p_line ->> 'service_id')::uuid and is_active;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    label := svc.name; cur := svc.currency::text; sid := svc.id;
    unit := coalesce(nullif(p_line ->> 'unit_minor', '')::bigint, svc.price_minor);
    custom := unit <> svc.price_minor;
  else
    label := private.text_or_null(p_line ->> 'label');
    unit := nullif(p_line ->> 'unit_minor', '')::bigint;
    custom := true;
  end if;
  if label is null or unit is null or unit < 0 or unit > 100000000000 then raise exception 'BN:invalid_line' using errcode = '22023'; end if;
  if custom and not private.has_permission(p_establishment, 'invoice.approve') then raise exception 'BN:approval_required' using errcode = '42501'; end if;
  r := private.rate_of(p_establishment, cur);
  insert into public.invoice_lines (establishment_id, invoice_id, service_id, label, qty, unit_minor, currency, rate, amount_htg, actor_id)
  values (p_establishment, x.id, sid, left(label, 160), qty, unit, cur::public.currency_code, r, private.to_htg(unit * qty, r), auth.uid());
  update public.invoices set updated_at = now() where establishment_id = p_establishment and id = x.id;
  perform private.audit(p_establishment, 'invoice.line_added', 'invoice', x.id::text, jsonb_build_object('label', label, 'qty', qty, 'unit', unit, 'currency', cur, 'custom', custom));
  return private.remember(p_establishment, p_op, req, private.invoice_json(private.invoice_row(p_establishment, x.id), true));
end $$;

-- Anile yon liy (yon liy negatif, ak rezon). Apre yon peman, sèlman yon apwobatè; rès la pa ka vin negatif.
create or replace function public.cancel_invoice_line(p_establishment uuid, p_op uuid, p_line uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('k', 'inv_cancel', 'l', p_line, 'r', p_reason); done jsonb; l public.invoice_lines; x public.invoices; t jsonb;
begin
  perform private.require_invoice_write(p_establishment, 'invoice.edit');
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  select * into l from public.invoice_lines where establishment_id = p_establishment and id = p_line;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  x := private.invoice_row(p_establishment, l.invoice_id, true);
  if x.status <> 'open' then raise exception 'BN:invoice_closed' using errcode = 'P0001'; end if;
  if l.cancels is not null or exists (select 1 from public.invoice_lines where establishment_id = p_establishment and cancels = l.id) then
    raise exception 'BN:line_cancelled' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.money_moves where establishment_id = p_establishment and invoice_id = x.id)
     and not private.has_permission(p_establishment, 'invoice.approve') then
    raise exception 'BN:approval_required' using errcode = '42501';
  end if;
  insert into public.invoice_lines (establishment_id, invoice_id, service_id, label, qty, unit_minor, currency, rate, amount_htg, cancels, reason, actor_id)
  values (p_establishment, x.id, l.service_id, l.label, l.qty, l.unit_minor, l.currency, l.rate, -l.amount_htg, l.id, btrim(p_reason), auth.uid());
  t := private.invoice_totals(x);
  if (t ->> 'due')::bigint < 0 then raise exception 'BN:invoice_overpaid' using errcode = 'P0001'; end if;
  update public.invoices set updated_at = now() where establishment_id = p_establishment and id = x.id;
  perform private.audit(p_establishment, 'invoice.line_cancelled', 'invoice', x.id::text, jsonb_build_object('line', l.id, 'reason', btrim(p_reason)));
  return private.remember(p_establishment, p_op, req, private.invoice_json(private.invoice_row(p_establishment, x.id), true));
end $$;

-- Rabè oswa swen gratis: toujou ak yon rezon. Si moun nan se apwobatè, li apwouve touswit.
create or replace function public.request_discount(p_establishment uuid, p_op uuid, p_invoice uuid, p_amount_htg bigint, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('k', 'inv_disc', 'i', p_invoice, 'a', p_amount_htg, 'r', p_reason); done jsonb; x public.invoices;
  approver boolean; t jsonb; did uuid;
begin
  perform private.require_invoice_write(p_establishment, 'invoice.edit');
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  x := private.invoice_row(p_establishment, p_invoice, true);
  if x.status <> 'open' then raise exception 'BN:invoice_closed' using errcode = 'P0001'; end if;
  t := private.invoice_totals(x);
  if p_amount_htg is null or p_amount_htg < 1 or p_amount_htg > (t ->> 'net')::bigint then raise exception 'BN:discount_amount' using errcode = '22023'; end if;
  approver := private.has_permission(p_establishment, 'invoice.approve');
  insert into public.invoice_discounts (establishment_id, invoice_id, amount_htg, reason, status, requested_by, decided_by, decided_at)
  values (p_establishment, x.id, p_amount_htg, btrim(p_reason), case when approver then 'approved' else 'pending' end, auth.uid(),
    case when approver then auth.uid() end, case when approver then now() end)
  returning id into did;
  if approver and (private.invoice_totals(x) ->> 'due')::bigint < 0 then raise exception 'BN:invoice_overpaid' using errcode = 'P0001'; end if;
  perform private.audit(p_establishment, case when approver then 'invoice.discount_approved' else 'invoice.discount_requested' end, 'invoice', x.id::text,
    jsonb_build_object('discount', did, 'amount', p_amount_htg, 'reason', btrim(p_reason)));
  return private.remember(p_establishment, p_op, req, private.invoice_json(private.invoice_row(p_establishment, x.id), true));
end $$;

create or replace function public.decide_discount(p_establishment uuid, p_discount uuid, p_approve boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.invoice_discounts; x public.invoices;
begin
  perform private.require_invoice_write(p_establishment, 'invoice.approve');
  select * into d from public.invoice_discounts where establishment_id = p_establishment and id = p_discount;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  x := private.invoice_row(p_establishment, d.invoice_id, true);
  if d.status <> 'pending' or x.status <> 'open' then raise exception 'BN:discount_state' using errcode = 'P0001'; end if;
  update public.invoice_discounts set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now()
  where establishment_id = p_establishment and id = d.id;
  if p_approve and (private.invoice_totals(x) ->> 'due')::bigint < 0 then raise exception 'BN:invoice_overpaid' using errcode = 'P0001'; end if;
  perform private.audit(p_establishment, case when p_approve then 'invoice.discount_approved' else 'invoice.discount_rejected' end, 'invoice', x.id::text,
    jsonb_build_object('discount', d.id, 'amount', d.amount_htg));
  return private.invoice_json(private.invoice_row(p_establishment, x.id), true);
end $$;

-- Peman (yon pati oswa tout). Menm règ ak kès famasi a: kach ka bay monnen, mobil mande yon referans inik.
create or replace function public.pay_invoice(p_establishment uuid, p_op uuid, p_invoice uuid, p_payments jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('k', 'inv_pay', 'i', p_invoice, 'x', p_payments); done jsonb; x public.invoices; sid uuid;
  pay jsonb; method text; cur text; amount bigint; rate bigint; htg bigint; due bigint;
  tendered bigint := 0; cash_htg bigint := 0; mobile_htg bigint := 0; change bigint := 0;
begin
  perform private.require_invoice_write(p_establishment, 'invoice.collect');
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  sid := private.my_open_cash(p_establishment);
  x := private.invoice_row(p_establishment, p_invoice, true);
  if x.status <> 'open' then raise exception 'BN:invoice_closed' using errcode = 'P0001'; end if;
  due := (private.invoice_totals(x) ->> 'due')::bigint;
  if due <= 0 then raise exception 'BN:invoice_settled' using errcode = 'P0001'; end if;
  if jsonb_typeof(coalesce(p_payments, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_payments, '[]'::jsonb)) not between 1 and 6 then
    raise exception 'BN:invalid_payment' using errcode = '22023';
  end if;
  for pay in select * from jsonb_array_elements(p_payments) loop
    method := pay ->> 'method'; cur := coalesce(pay ->> 'currency', 'HTG'); amount := (pay ->> 'amount_minor')::bigint;
    if method is null or method not in ('cash','moncash','natcash') or cur not in ('HTG','USD','DOP')
       or amount is null or amount < 1 or amount > 100000000000 then raise exception 'BN:invalid_payment' using errcode = '22023'; end if;
    if method <> 'cash' then
      if cur <> 'HTG' then raise exception 'BN:invalid_payment' using errcode = '22023'; end if;
      if length(coalesce(btrim(pay ->> 'reference'), '')) < 3 then raise exception 'BN:reference_required' using errcode = '22023'; end if;
    end if;
    htg := private.to_htg(amount, private.rate_of(p_establishment, cur));
    tendered := tendered + htg;
    if method = 'cash' then cash_htg := cash_htg + htg; else mobile_htg := mobile_htg + htg; end if;
  end loop;
  if tendered > due then change := tendered - due; end if;
  -- Se sèlman kach ki ka bay monnen; mobil pa ka depase sa ki rete a.
  if mobile_htg > due or change > cash_htg then raise exception 'BN:payment_over' using errcode = 'P0001'; end if;
  for pay in select * from jsonb_array_elements(p_payments) loop
    method := pay ->> 'method'; cur := coalesce(pay ->> 'currency', 'HTG'); amount := (pay ->> 'amount_minor')::bigint;
    rate := private.rate_of(p_establishment, cur);
    insert into public.money_moves (establishment_id, session_id, kind, method, currency, amount_minor, htg_minor, rate, reference, invoice_id, actor_id)
    values (p_establishment, sid, 'invoice_payment', method, cur::public.currency_code, amount, private.to_htg(amount, rate), rate,
      case when method <> 'cash' then btrim(pay ->> 'reference') end, x.id, auth.uid());
  end loop;
  if change > 0 then
    insert into public.money_moves (establishment_id, session_id, kind, method, currency, amount_minor, htg_minor, rate, invoice_id, actor_id)
    values (p_establishment, sid, 'invoice_change', 'cash', 'HTG', -change, -change, 1000000, x.id, auth.uid());
  end if;
  update public.invoices set updated_at = now() where establishment_id = p_establishment and id = x.id;
  perform private.audit(p_establishment, 'invoice.paid', 'invoice', x.id::text, jsonb_build_object('amount_htg', tendered - change, 'change', change));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'change', change,
    'invoice', private.invoice_json(private.invoice_row(p_establishment, x.id), true)));
exception when unique_violation then raise exception 'BN:reference_used' using errcode = '23505';
end $$;

-- Pati asirè a: an atant, peye (resevwa alamen) oswa rejte (pasyan an peye tout).
create or replace function public.set_insurer_status(p_establishment uuid, p_invoice uuid, p_status text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.invoices;
begin
  perform private.require_invoice_write(p_establishment, 'invoice.approve');
  if p_status not in ('pending','paid','rejected') then raise exception 'BN:invalid_status' using errcode = '22023'; end if;
  x := private.invoice_row(p_establishment, p_invoice, true);
  if x.insurer_id is null or x.coverage_bp = 0 or x.status <> 'open' then raise exception 'BN:invoice_state' using errcode = 'P0001'; end if;
  update public.invoices set insurer_status = p_status, insurer_note = private.text_or_null(p_note), updated_at = now()
  where establishment_id = p_establishment and id = x.id returning * into x;
  if (private.invoice_totals(x) ->> 'due')::bigint < 0 then raise exception 'BN:invoice_overpaid' using errcode = 'P0001'; end if;
  perform private.audit(p_establishment, 'invoice.insurer_status', 'invoice', x.id::text, jsonb_build_object('status', p_status, 'note', p_note));
  return private.invoice_json(x, true);
end $$;

-- Anile yon fakti: sèlman si pèsonn poko peye anyen.
create or replace function public.void_invoice(p_establishment uuid, p_invoice uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.invoices;
begin
  perform private.require_invoice_write(p_establishment, 'invoice.approve');
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  x := private.invoice_row(p_establishment, p_invoice, true);
  if x.status <> 'open' then raise exception 'BN:invoice_closed' using errcode = 'P0001'; end if;
  if exists (select 1 from public.money_moves where establishment_id = p_establishment and invoice_id = x.id) then
    raise exception 'BN:invoice_has_payments' using errcode = 'P0001';
  end if;
  update public.invoices set status = 'void', void_reason = btrim(p_reason), updated_at = now()
  where establishment_id = p_establishment and id = x.id returning * into x;
  perform private.audit(p_establishment, 'invoice.voided', 'invoice', x.id::text, jsonb_build_object('reason', btrim(p_reason)));
  return private.invoice_json(x, true);
end $$;

-- Tablo kès klinik la: rezime + lis (unpaid | today | insurance | discounts) + kès moun nan.
create or replace function public.billing_board(p_establishment uuid, p_filter text default 'unpaid') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare today date := private.haiti_today(); day_start timestamptz; approver boolean; mine public.cash_sessions;
begin
  perform private.require_perm(p_establishment, 'invoice.view');
  approver := private.has_permission(p_establishment, 'invoice.approve');
  day_start := today::timestamp at time zone 'America/Port-au-Prince';
  select * into mine from public.cash_sessions where establishment_id = p_establishment and opened_by = auth.uid() and closed_at is null;
  return jsonb_build_object(
    'today', today,
    'summary', (select jsonb_build_object(
        'open_count', count(*) filter (where (t ->> 'due')::bigint > 0),
        'unpaid_total', coalesce(sum(greatest((t ->> 'due')::bigint, 0)), 0),
        'insurer_pending', coalesce(sum((t ->> 'insurer')::bigint) filter (where x.insurer_status = 'pending'), 0),
        'pending_discounts', count(*) filter (where (t ->> 'pending_discount')::bigint > 0))
      from public.invoices x cross join lateral private.invoice_totals(x) t
      where x.establishment_id = p_establishment and x.status = 'open')
      || jsonb_build_object('collected_today', coalesce((select sum(m.htg_minor) from public.money_moves m
          where m.establishment_id = p_establishment and m.invoice_id is not null and m.created_at >= day_start
            and (approver or m.actor_id = auth.uid())), 0)),
    'invoices', coalesce((select jsonb_agg(private.invoice_json(x, false) order by x.created_at desc) from (
        select x.* from public.invoices x cross join lateral private.invoice_totals(x) t
        where x.establishment_id = p_establishment and case coalesce(p_filter, 'unpaid')
          when 'today' then x.created_at >= day_start
          when 'insurance' then x.status = 'open' and x.insurer_status = 'pending'
          when 'discounts' then x.status = 'open' and (t ->> 'pending_discount')::bigint > 0
          else x.status = 'open' and (t ->> 'due')::bigint > 0 end
        order by x.created_at desc limit 60) x), '[]'),
    'cash', jsonb_build_object(
      'can_own', private.has_permission(p_establishment, 'cash.own'),
      'mode', coalesce((select s.cash_mode from public.sales_settings s where s.establishment_id = p_establishment), 'register'),
      'last_counted', (select cs.counted from public.cash_sessions cs where cs.establishment_id = p_establishment and cs.closed_at is not null
        order by cs.closed_at desc, cs.id desc limit 1),
      'session', case when mine.id is not null then jsonb_build_object('id', mine.id, 'opened_at', mine.opened_at, 'opening', mine.opening,
          'is_direct', mine.is_direct,
          'collected', coalesce((select sum(m.htg_minor) from public.money_moves m where m.establishment_id = p_establishment and m.session_id = mine.id
            and m.invoice_id is not null), 0))
        || case when approver then jsonb_build_object('expected', private.cash_expected(p_establishment, mine.id)) else '{}'::jsonb end end));
end $$;

-- ---------- Dwa ----------
revoke all on function private.invoice_row(uuid, uuid, boolean), private.invoice_totals(public.invoices), private.invoice_json(public.invoices, boolean),
  private.ensure_invoice(uuid, uuid), private.visit_auto_invoice(), private.require_invoice_write(uuid, text) from public, anon, authenticated;
revoke all on function public.billing_setup(uuid), public.save_insurer(uuid, uuid, text, int, boolean), public.set_patient_coverage(uuid, uuid, uuid, text),
  public.patient_billing(uuid, uuid), public.invoice_detail(uuid, uuid), public.visit_invoice(uuid, uuid),
  public.add_invoice_line(uuid, uuid, uuid, jsonb), public.cancel_invoice_line(uuid, uuid, uuid, text),
  public.request_discount(uuid, uuid, uuid, bigint, text), public.decide_discount(uuid, uuid, boolean),
  public.pay_invoice(uuid, uuid, uuid, jsonb), public.set_insurer_status(uuid, uuid, text, text), public.void_invoice(uuid, uuid, text),
  public.billing_board(uuid, text) from public, anon;
grant execute on function public.billing_setup(uuid), public.save_insurer(uuid, uuid, text, int, boolean), public.set_patient_coverage(uuid, uuid, uuid, text),
  public.patient_billing(uuid, uuid), public.invoice_detail(uuid, uuid), public.visit_invoice(uuid, uuid),
  public.add_invoice_line(uuid, uuid, uuid, jsonb), public.cancel_invoice_line(uuid, uuid, uuid, text),
  public.request_discount(uuid, uuid, uuid, bigint, text), public.decide_discount(uuid, uuid, boolean),
  public.pay_invoice(uuid, uuid, uuid, jsonb), public.set_insurer_status(uuid, uuid, text, text), public.void_invoice(uuid, uuid, text),
  public.billing_board(uuid, text) to authenticated;

-- ===== migrations/0020_admin_console.sql =====
-- Panèl admin BN (menm jan ak BN Kapital):
--   * Metòd peman abònman: MonCash ak NatCash (goud), Binance ak Meru (dola, to BRH admin lan antre ak dat li).
--     Chak metòd gen kont, non, enstriksyon, lyen peman, imaj QR. Etablisman an voye FOTO resi a.
--   * Prèv peman (payment_requests): pwopriyetè oswa manadjè voye l, admin BN apwouve oswa refize.
--     Apwouve = menm lojik ak admin_record_payment (kredi lè yon moun monte plan, kontinyasyon lè l renouvle).
--   * Dashboard (chif + 12 mwa), detay etablisman (kado jou, bannyè, nòt prive, KANTITE sèlman),
--     admin yo (tout egal, 2 etap obligatwa), jounal platfòm (pa ka efase), bwat mesaj de bò.
-- Admin lan PA janm wè pasyan, dyagnostik, vant oswa stock: sèlman kantite.

-- ---------- Pèmisyon nouvo: peye abònman ak pale ak BN (pwopriyetè + manadjè) ----------
insert into public.role_permissions (role, permission) values
  ('owner','subscription.pay'), ('manager','subscription.pay'),
  ('owner','support.chat'), ('manager','support.chat')
on conflict do nothing;

-- ---------- Jounal platfòm (chak aksyon admin) ----------
create table if not exists public.platform_audit (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  establishment_id uuid,                -- pa gen FK: jounal la dwe siviv
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists platform_audit_time_idx on public.platform_audit (created_at desc, id desc);
revoke all on public.platform_audit from public, anon, authenticated;
alter table public.platform_audit enable row level security;
drop trigger if exists platform_audit_append_only on public.platform_audit;
create trigger platform_audit_append_only before update or delete on public.platform_audit
  for each row execute function private.forbid_change();
drop trigger if exists platform_audit_no_truncate on public.platform_audit;
create trigger platform_audit_no_truncate before truncate on public.platform_audit
  for each statement execute function private.forbid_change();

create or replace function private.plog(act text, est uuid, info jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.platform_audit (actor_id, action, establishment_id, details) values (auth.uid(), act, est, coalesce(info, '{}'));
$$;
revoke all on function private.plog(text, uuid, jsonb) from public;

-- ---------- Paramèt platfòm: to dola BRH ----------
create table if not exists public.platform_settings (
  id boolean primary key default true check (id),
  usd_rate numeric(10,4) check (usd_rate is null or usd_rate between 50 and 1000),
  usd_rate_date date,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
insert into public.platform_settings (id) values (true) on conflict do nothing;
revoke all on public.platform_settings from public, anon, authenticated;
alter table public.platform_settings enable row level security;

-- ---------- Metòd peman ----------
create table if not exists public.payment_methods (
  code text primary key check (code in ('moncash','natcash','binance','meru')),
  label text not null,
  currency text not null check (currency in ('HTG','USD')),
  account_kind text not null check (account_kind in ('phone','agent','pay_id','email')),
  account_number text not null default '' check (char_length(account_number) <= 80),
  account_name text not null default '' check (char_length(account_name) <= 60),
  instructions text not null default '' check (char_length(instructions) <= 500),
  pay_link text not null default '' check (pay_link = '' or (pay_link ~ '^https://[^[:space:]]{4,}$' and char_length(pay_link) <= 300)),
  qr_path text not null default '' check (qr_path = '' or qr_path ~ '^(moncash|natcash|binance|meru)/[A-Za-z0-9._-]{4,80}$'),
  active boolean not null default false,
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.payment_methods (code, label, currency, account_kind, sort) values
  ('moncash','MonCash','HTG','phone',1), ('natcash','NatCash','HTG','phone',2),
  ('binance','Binance Pay','USD','pay_id',3), ('meru','Meru','USD','email',4)
on conflict (code) do nothing;
revoke all on public.payment_methods from public, anon, authenticated;
alter table public.payment_methods enable row level security;

-- Peman ki anrejistre: 2 nouvo metòd + "gift" (kado jou, montan 0)
alter table public.subscription_payments drop constraint if exists subscription_payments_method_check;
alter table public.subscription_payments add constraint subscription_payments_method_check
  check (method in ('moncash','natcash','cash','bank','binance','meru','gift'));
alter table public.subscription_payments drop constraint if exists subscription_payments_amount_minor_check;
alter table public.subscription_payments add constraint subscription_payments_amount_minor_check
  check (amount_minor > 0 or (method = 'gift' and amount_minor = 0));

-- ---------- Prèv peman ----------
create table if not exists public.payment_requests (
  id uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  plan_code text not null,
  cycle text not null check (cycle in ('month','quarter','half','year')),
  amount_htg bigint not null check (amount_htg > 0),               -- santim goud
  currency text not null check (currency in ('HTG','USD')),
  amount_usd_cents bigint check (amount_usd_cents is null or amount_usd_cents > 0),
  usd_rate numeric(10,4),
  method text not null references public.payment_methods(code),
  sender text not null check (char_length(btrim(sender)) between 3 and 80),
  reference text not null check (char_length(reference) between 4 and 40),
  proof_path text not null check (char_length(proof_path) between 10 and 200),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_note text check (char_length(admin_note) <= 200),
  payment_id uuid references public.subscription_payments(id),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  unique (method, reference),
  unique (proof_path),
  check ((currency = 'USD') = (amount_usd_cents is not null and usd_rate is not null))
);
create index if not exists payreq_establishment_idx on public.payment_requests (establishment_id, created_at desc);
create index if not exists payreq_status_idx on public.payment_requests (status, created_at);
revoke all on public.payment_requests from public, anon, authenticated;
alter table public.payment_requests enable row level security;

-- ---------- Detay admin sou chak etablisman ----------
alter table public.establishments add column if not exists admin_banner text check (char_length(admin_banner) <= 300);
create table if not exists public.establishment_admin_notes (
  establishment_id uuid primary key references public.establishments(id) on delete cascade,
  note text not null check (char_length(note) <= 2000),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
revoke all on public.establishment_admin_notes from public, anon, authenticated;
alter table public.establishment_admin_notes enable row level security;

alter table private.platform_admins add column if not exists added_at timestamptz not null default now();
alter table private.platform_admins add column if not exists added_by uuid;

-- ---------- Mesaj ant etablisman an ak BN ----------
create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments(id) on delete cascade,
  from_bn boolean not null,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  author_id uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists support_thread_idx on public.support_messages (establishment_id, created_at desc);
create index if not exists support_unread_idx on public.support_messages (from_bn, read_at) where read_at is null;
revoke all on public.support_messages from public, anon, authenticated;
alter table public.support_messages enable row level security;

-- =====================================================================
-- Anrejistre yon peman: yon sèl lojik pou admin lan ak pou prèv ki apwouve yo.
-- p_check_price = false: prèv la te voye ak pri ki te valab lè sa a (admin lan ka chanje pri a apre).
-- =====================================================================
create or replace function private.record_subscription(p_establishment uuid, p_plan_code text, p_cycle text, p_amount_minor bigint,
  p_method text, p_reference text, p_custom_end timestamptz, p_check_price boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pl record; pay uuid := gen_random_uuid(); starts timestamptz; ends timestamptz; covered timestamptz; k public.establishment_kind;
  cur record; cur_price bigint; new_price bigint; upgrade boolean := false; total_credit numeric := 0;
  src uuid[] := '{}'; vals bigint[] := '{}'; r record;
begin
  select kind into k from public.establishments where id = p_establishment for no key update;
  if not found then raise exception 'Etablisman an pa egziste' using errcode = 'P0002'; end if;
  select * into pl from public.plans where code = p_plan_code and is_active and kind = k;
  if not found or pl.tier = 'free' then raise exception 'Plan an pa valid' using errcode = '22023'; end if;
  if p_method = 'gift' then raise exception 'Plan an pa valid' using errcode = '22023'; end if;
  if pl.tier = 'custom' then
    if p_cycle <> 'custom' or p_custom_end is null
       or not exists (select 1 from public.custom_contracts where establishment_id = p_establishment) then
      raise exception 'Plan custom bezwen yon kontra ak yon dat fen' using errcode = '22023';
    end if;
  elsif p_cycle not in ('month','quarter','half','year') or p_custom_end is not null
        or (p_check_price and p_amount_minor is distinct from private.plan_amount((pl.prices -> 'HTG' ->> 'month')::bigint, p_cycle))
        or coalesce(p_amount_minor, 0) <= 0 then
    raise exception 'Montan oswa dire a pa matche pri plan an' using errcode = '22023';
  end if;

  select max(period_end) into covered from private.live_payments where establishment_id = p_establishment and period_end > now();
  select e.plan_code, e.status into cur from private.entitlement(p_establishment) e;
  starts := now();
  if covered is not null and cur.status = 'active' then
    select (prices -> 'HTG' ->> 'month')::bigint into cur_price from public.plans where code = cur.plan_code;
    new_price := (pl.prices -> 'HTG' ->> 'month')::bigint;
    if cur.plan_code = pl.code or (cur_price is not null and new_price < cur_price) then
      starts := covered;
    elsif cur_price is not null and new_price > cur_price then
      upgrade := true;
    end if;
  end if;
  ends := coalesce(p_custom_end, starts + private.cycle_interval(p_cycle));

  if upgrade then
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
revoke all on function private.record_subscription(uuid,text,text,bigint,text,text,timestamptz,boolean) from public;

create or replace function public.admin_record_payment(p_establishment uuid, p_plan_code text, p_cycle text, p_amount_minor bigint,
  p_method text, p_reference text, p_custom_end timestamptz default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pay uuid;
begin
  if not private.is_platform_admin() then raise exception 'Sèlman admin BN' using errcode = '42501'; end if;
  pay := private.record_subscription(p_establishment, p_plan_code, p_cycle, p_amount_minor, p_method, p_reference, p_custom_end, true);
  perform private.plog('payment.record', p_establishment, jsonb_build_object('plan', p_plan_code, 'cycle', p_cycle,
    'amount_minor', p_amount_minor, 'method', p_method, 'reference', upper(btrim(p_reference))));
  return pay;
end $$;

create or replace function public.admin_set_verification(p_establishment uuid, p_state public.verification_state) returns void
language plpgsql security definer set search_path = '' as $$
declare before public.verification_state;
begin
  if not private.is_platform_admin() then raise exception 'Sèlman admin BN' using errcode = '42501'; end if;
  select verification into before from public.establishments where id = p_establishment for update;
  if not found then raise exception 'Famasi a pa egziste' using errcode = 'P0002'; end if;
  update public.establishments set verification = p_state where id = p_establishment;
  perform private.plog('establishment.verification', p_establishment, jsonb_build_object('from', before, 'to', p_state));
end $$;

-- =====================================================================
-- Bò etablisman an: metòd, to, prèv
-- =====================================================================
create or replace function private.method_json(m public.payment_methods, admin boolean) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('code', m.code, 'label', m.label, 'currency', m.currency, 'account_kind', m.account_kind,
    'account_number', m.account_number, 'account_name', m.account_name, 'instructions', m.instructions,
    'pay_link', m.pay_link, 'qr_path', m.qr_path, 'active', m.active) || case when admin then jsonb_build_object('updated_at', m.updated_at) else '{}' end;
$$;
revoke all on function private.method_json(public.payment_methods, boolean) from public;

create or replace function private.request_json(r public.payment_requests) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'plan_code', r.plan_code, 'cycle', r.cycle, 'amount_htg', r.amount_htg, 'currency', r.currency,
    'amount_usd_cents', r.amount_usd_cents, 'usd_rate', r.usd_rate, 'method', r.method, 'sender', r.sender,
    'reference', case when r.reference like 'FOTO-%' then null else r.reference end, 'proof_path', r.proof_path, 'status', r.status,
    'admin_note', r.admin_note, 'created_at', r.created_at, 'reviewed_at', r.reviewed_at,
    'by', (select u.email from auth.users u where u.id = r.created_by));
$$;
revoke all on function private.request_json(public.payment_requests) from public;

create or replace function public.subscription_options(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare st public.platform_settings;
begin
  if not private.has_permission(p_establishment, 'subscription.pay') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  select * into st from public.platform_settings where id;
  return jsonb_build_object(
    'methods', coalesce((select jsonb_agg(private.method_json(m, false) - 'active' order by m.sort) from public.payment_methods m where m.active), '[]'),
    'usd_rate', st.usd_rate, 'usd_rate_date', st.usd_rate_date,
    'requests', coalesce((select jsonb_agg(private.request_json(r) order by r.created_at desc)
       from (select * from public.payment_requests where establishment_id = p_establishment order by created_at desc limit 20) r), '[]'));
end $$;

create or replace function public.submit_payment(p_establishment uuid, p_plan_code text, p_cycle text, p_method text,
  p_sender text, p_reference text, p_proof text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.payment_methods; pl record; k public.establishment_kind; htg bigint; rate numeric; ref text := upper(btrim(coalesce(p_reference, '')));
  r public.payment_requests; ok boolean; digits text := regexp_replace(coalesce(p_sender, ''), '\D', '', 'g');
begin
  if not private.has_permission(p_establishment, 'subscription.pay') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  perform 1 from public.establishments where id = p_establishment for no key update;
  select kind into k from public.establishments where id = p_establishment;
  select * into pl from public.plans where code = p_plan_code and is_active and kind = k;
  if not found or pl.tier in ('free','custom') or p_cycle not in ('month','quarter','half','year') then raise exception 'BN:invalid_plan' using errcode = '22023'; end if;
  select * into m from public.payment_methods where code = p_method and active;
  if not found then raise exception 'BN:method_unavailable' using errcode = '22023'; end if;
  if m.currency = 'HTG' and char_length(digits) not between 8 and 15 then raise exception 'BN:invalid_sender' using errcode = '22023'; end if;
  if m.currency = 'USD' and char_length(btrim(coalesce(p_sender, ''))) not between 3 and 80 then raise exception 'BN:invalid_sender' using errcode = '22023'; end if;
  -- MonCash / NatCash: foto a ase (ID a opsyonèl). Binance / Meru: ID tranzaksyon an obligatwa.
  if ref = '' and m.currency = 'HTG' then ref := 'FOTO-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  elsif char_length(ref) not between 4 and 40 then raise exception 'BN:reference_required' using errcode = '22023';
  end if;
  if (select count(*) from public.payment_requests where establishment_id = p_establishment and status = 'pending') >= 3 then
    raise exception 'BN:too_many_pending' using errcode = '22023';
  end if;
  if (select count(*) from public.payment_requests where establishment_id = p_establishment and created_at > now() - interval '1 hour') >= 6 then
    raise exception 'BN:rate' using errcode = '22023';
  end if;
  if exists (select 1 from public.payment_requests where method = p_method and reference = ref)
     or exists (select 1 from public.subscription_payments where method = p_method and reference = ref) then
    raise exception 'BN:reference_used' using errcode = '23505';
  end if;
  -- foto a dwe nan pwòp dosye etablisman an
  if p_proof is null or p_proof !~ ('^' || p_establishment::text || '/[A-Za-z0-9._-]{4,120}$') then raise exception 'BN:proof_required' using errcode = '22023'; end if;
  if to_regclass('storage.objects') is not null then
    execute 'select exists (select 1 from storage.objects where bucket_id = ''payment-proofs'' and name = $1)' into ok using p_proof;
    if not ok then raise exception 'BN:proof_required' using errcode = '22023'; end if;
  end if;
  if exists (select 1 from public.payment_requests where proof_path = p_proof) then raise exception 'BN:reference_used' using errcode = '23505'; end if;
  htg := private.plan_amount((pl.prices -> 'HTG' ->> 'month')::bigint, p_cycle);
  if htg is null or htg <= 0 then raise exception 'BN:invalid_plan' using errcode = '22023'; end if;
  if m.currency = 'USD' then
    select usd_rate into rate from public.platform_settings where id;
    if rate is null then raise exception 'BN:rate_missing' using errcode = '22023'; end if;
  end if;
  insert into public.payment_requests (establishment_id, plan_code, cycle, amount_htg, currency, amount_usd_cents, usd_rate, method, sender,
    reference, proof_path, created_by)
  values (p_establishment, pl.code, p_cycle, htg, m.currency, case when rate is not null then round(htg / rate)::bigint end, rate, m.code,
    btrim(p_sender), ref, p_proof, auth.uid())
  returning * into r;
  perform private.audit(p_establishment, 'subscription.proof', 'payment_request', r.id::text, jsonb_build_object('plan', pl.code, 'method', m.code));
  return private.request_json(r);
end $$;

-- ---------- Mesaj (bò etablisman an) ----------
create or replace function public.support_status(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_member(p_establishment) then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  return jsonb_build_object('banner', (select admin_banner from public.establishments where id = p_establishment),
    'unread', case when private.has_permission(p_establishment, 'support.chat') then
      (select count(*) from public.support_messages where establishment_id = p_establishment and from_bn and read_at is null) else 0 end);
end $$;

create or replace function public.support_thread(p_establishment uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission(p_establishment, 'support.chat') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  update public.support_messages set read_at = now() where establishment_id = p_establishment and from_bn and read_at is null;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'from_bn', x.from_bn, 'body', x.body, 'created_at', x.created_at,
      'by', case when x.from_bn then null else (select u.email from auth.users u where u.id = x.author_id) end) order by x.created_at)
    from (select * from public.support_messages where establishment_id = p_establishment order by created_at desc limit 100) x), '[]');
end $$;

create or replace function public.support_send(p_establishment uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission(p_establishment, 'support.chat') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 1000 then raise exception 'BN:invalid_message' using errcode = '22023'; end if;
  if (select count(*) from public.support_messages where establishment_id = p_establishment and not from_bn and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'BN:rate' using errcode = '22023';
  end if;
  insert into public.support_messages (establishment_id, from_bn, body, author_id) values (p_establishment, false, btrim(p_body), auth.uid());
  return public.support_thread(p_establishment);
end $$;

-- =====================================================================
-- Admin
-- =====================================================================
create or replace function public.admin_payment_settings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare st public.platform_settings;
begin
  perform private.require_admin();
  select * into st from public.platform_settings where id;
  return jsonb_build_object('methods', (select jsonb_agg(private.method_json(m, true) order by m.sort) from public.payment_methods m),
    'usd_rate', st.usd_rate, 'usd_rate_date', st.usd_rate_date, 'rate_updated_at', st.updated_at);
end $$;

create or replace function public.admin_set_usd_rate(p_rate numeric, p_date date) returns void
language plpgsql security definer set search_path = '' as $$
declare before numeric;
begin
  perform private.require_admin();
  if p_rate is null or p_rate not between 50 and 1000 or p_date is null
     or p_date > (now() at time zone 'America/Port-au-Prince')::date then raise exception 'BN:invalid_rate' using errcode = '22023'; end if;
  select usd_rate into before from public.platform_settings where id for update;
  update public.platform_settings set usd_rate = round(p_rate, 4), usd_rate_date = p_date, updated_by = auth.uid(), updated_at = now() where id;
  perform private.plog('settings.usd_rate', null, jsonb_build_object('from', before, 'to', round(p_rate, 4), 'date', p_date));
end $$;

-- MonCash / NatCash: telefòn (8-11 chif) oswa ajan (6 chif + non). Binance: Pay ID (6-12 chif). Meru: imèl.
-- Binance / Meru: yon ID/imèl, yon lyen OSWA yon QR (omwen youn).
create or replace function public.admin_set_payment_method(p_code text, p_kind text, p_number text, p_name text,
  p_instructions text, p_link text, p_active boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare old public.payment_methods; m public.payment_methods; digits text := regexp_replace(coalesce(p_number, ''), '\D', '', 'g');
  num text := btrim(coalesce(p_number, '')); nm text := btrim(coalesce(p_name, '')); link text := btrim(coalesce(p_link, ''));
begin
  perform private.require_admin();
  select * into old from public.payment_methods where code = p_code for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if (p_code in ('moncash','natcash') and p_kind not in ('phone','agent')) or (p_code = 'binance' and p_kind <> 'pay_id')
     or (p_code = 'meru' and p_kind <> 'email') then raise exception 'BN:invalid_input' using errcode = '22023'; end if;
  if link <> '' and (link !~ '^https://[^[:space:]]{4,}$' or char_length(link) > 300) then raise exception 'BN:invalid_link' using errcode = '22023'; end if;
  if char_length(nm) > 60 or char_length(btrim(coalesce(p_instructions, ''))) > 500 then raise exception 'BN:invalid_input' using errcode = '22023'; end if;
  if p_active then
    if p_kind = 'phone' and char_length(digits) not between 8 and 11 then raise exception 'BN:invalid_phone' using errcode = '22023'; end if;
    if p_kind = 'agent' and (digits !~ '^\d{6}$' or char_length(nm) < 2) then raise exception 'BN:invalid_agent' using errcode = '22023'; end if;
    if p_kind = 'pay_id' and ((num = '' and link = '' and old.qr_path = '') or (num <> '' and digits !~ '^\d{6,12}$')) then raise exception 'BN:invalid_pay_id' using errcode = '22023'; end if;
    if p_kind = 'email' and ((num = '' and link = '' and old.qr_path = '') or (num <> '' and num !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')) then raise exception 'BN:invalid_email' using errcode = '22023'; end if;
  end if;
  update public.payment_methods set account_kind = p_kind,
    account_number = case when p_kind in ('agent','pay_id') then digits when p_kind = 'email' then lower(num) else num end,
    account_name = nm, instructions = btrim(coalesce(p_instructions, '')), pay_link = link, active = p_active, updated_at = now()
  where code = p_code returning * into m;
  perform private.plog('settings.payment_method', null, jsonb_build_object('code', p_code, 'active', p_active,
    'account_number', m.account_number, 'before', old.account_number));
  return private.method_json(m, true);
end $$;

create or replace function public.admin_set_payment_qr(p_code text, p_path text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.payment_methods; path text := btrim(coalesce(p_path, ''));
begin
  perform private.require_admin();
  if path <> '' and path !~ ('^' || p_code || '/[A-Za-z0-9._-]{4,80}$') then raise exception 'BN:invalid_input' using errcode = '22023'; end if;
  select * into m from public.payment_methods where code = p_code for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  -- Binance / Meru aktif san ID ni lyen: QR a pa ka retire
  if path = '' and m.active and m.currency = 'USD' and m.account_number = '' and m.pay_link = '' then raise exception 'BN:invalid_pay_id' using errcode = '22023'; end if;
  update public.payment_methods set qr_path = path, updated_at = now() where code = p_code returning * into m;
  perform private.plog('settings.payment_qr', null, jsonb_build_object('code', p_code, 'qr', path <> ''));
  return private.method_json(m, true);
end $$;

-- Prèv peman: k ap tann yo an premye (pi ansyen an anwo)
create or replace function public.admin_payment_requests(p_status text default 'pending') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if p_status not in ('pending','approved','rejected','all') then raise exception 'BN:invalid_input' using errcode = '22023'; end if;
  return coalesce((select jsonb_agg(private.request_json(r) || jsonb_build_object('establishment_id', r.establishment_id,
      'establishment', e.name, 'kind', e.kind, 'reference_full', r.reference,
      'reviewer', (select u.email from auth.users u where u.id = r.reviewed_by))
      order by case when r.status = 'pending' then r.created_at end asc, r.created_at desc)
    from (select * from public.payment_requests where p_status = 'all' or status = p_status
          order by case when status = 'pending' then created_at end asc, created_at desc limit 200) r
    join public.establishments e on e.id = r.establishment_id), '[]');
end $$;

create or replace function public.admin_review_payment(p_id uuid, p_approve boolean, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.payment_requests; pay uuid; note text := nullif(left(btrim(coalesce(p_note, '')), 200), '');
begin
  perform private.require_admin();
  select * into r from public.payment_requests where id = p_id for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if r.status <> 'pending' then raise exception 'BN:already_reviewed' using errcode = '22023'; end if;
  if not p_approve and note is null then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  if p_approve then
    pay := private.record_subscription(r.establishment_id, r.plan_code, r.cycle, r.amount_htg, r.method, r.reference, null, false);
  end if;
  update public.payment_requests set status = case when p_approve then 'approved' else 'rejected' end, admin_note = note,
    payment_id = pay, reviewed_by = auth.uid(), reviewed_at = now() where id = p_id returning * into r;
  perform private.plog(case when p_approve then 'payment.approve' else 'payment.reject' end, r.establishment_id,
    jsonb_build_object('request', r.id, 'plan', r.plan_code, 'cycle', r.cycle, 'amount_htg', r.amount_htg, 'method', r.method, 'note', note));
  -- etablisman an resevwa yon mesaj otomatik
  insert into public.support_messages (establishment_id, from_bn, body, author_id)
  values (r.establishment_id, true, case when p_approve then 'BN:payment_approved' else 'BN:payment_rejected' || coalesce(': ' || note, '') end, auth.uid());
  return private.request_json(r);
end $$;

-- ---------- Dashboard ----------
create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare res jsonb; tz text := 'America/Port-au-Prince'; first_month date;
begin
  perform private.require_admin();
  first_month := (date_trunc('month', now() at time zone tz) - interval '11 months')::date;
  with ent as (
    select e.id, e.kind, e.verification, e.created_at, x.status, x.valid_until, x.plan_code
    from public.establishments e left join lateral private.entitlement(e.id) x on true
  ), months as (
    select generate_series(first_month, (date_trunc('month', now() at time zone tz))::date, interval '1 month')::date m
  )
  select jsonb_build_object(
    'generated_at', now(),
    'establishments', (select count(*) from ent),
    'by_kind', (select coalesce(jsonb_object_agg(kind, n), '{}') from (select kind::text, count(*) n from ent group by kind) k),
    'by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from (select coalesce(status, 'trial') status, count(*) n from ent group by 1) s),
    'pending_verification', (select count(*) from ent where verification = 'pending'),
    'expiring', (select count(*) from ent where status in ('active','grace') and valid_until <= now() + interval '7 days'),
    'pending_payments', (select count(*) from public.payment_requests where status = 'pending'),
    'unread_messages', (select count(*) from public.support_messages where not from_bn and read_at is null),
    'users', (select count(distinct user_id) from public.memberships where is_active),
    'revenue_month', (select coalesce(sum(amount_minor), 0) from public.subscription_payments
                      where method <> 'gift' and recorded_at >= date_trunc('month', now() at time zone tz) at time zone tz),
    'revenue_by_method', (select coalesce(jsonb_object_agg(method, total), '{}') from (select method, sum(amount_minor) total
                      from public.subscription_payments where method <> 'gift' and recorded_at > now() - interval '30 days' group by method) mm),
    'series', (select jsonb_agg(jsonb_build_object('month', to_char(mo.m, 'YYYY-MM'),
        'signups', (select count(*) from public.establishments e where (e.created_at at time zone tz)::date >= mo.m
                    and (e.created_at at time zone tz)::date < (mo.m + interval '1 month')::date),
        'revenue', (select coalesce(sum(sp.amount_minor), 0) from public.subscription_payments sp where sp.method <> 'gift'
                    and (sp.recorded_at at time zone tz)::date >= mo.m and (sp.recorded_at at time zone tz)::date < (mo.m + interval '1 month')::date))
        order by mo.m) from months mo),
    'usd_rate', (select usd_rate from public.platform_settings where id),
    'usd_rate_date', (select usd_rate_date from public.platform_settings where id)
  ) into res;
  return res;
end $$;

-- ---------- Detay yon etablisman (pa gen okenn done pasyan, vant oswa stock: KANTITE sèlman) ----------
create or replace function public.admin_establishment_detail(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e record; x record; res jsonb;
begin
  perform private.require_admin();
  select es.*, c.department, case when c.is_other then null else c.name end as city_name into e
  from public.establishments es join public.cities c on c.id = es.city_id where es.id = p_establishment;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  select * into x from private.entitlement(p_establishment);
  res := jsonb_build_object(
    'id', e.id, 'name', e.name, 'kind', e.kind, 'verification', e.verification, 'department', e.department, 'city', e.city_name,
    'locality', e.locality, 'created_at', e.created_at, 'trial_ends_at', e.trial_ends_at, 'banner', e.admin_banner,
    'plan_code', x.plan_code, 'status', x.status, 'valid_until', x.valid_until, 'max_members', x.max_members,
    'note', (select note from public.establishment_admin_notes where establishment_id = p_establishment),
    'members', coalesce((select jsonb_agg(jsonb_build_object('email', u.email, 'role', m.role, 'active', m.is_active,
        'mfa', private.has_factor(m.user_id), 'since', m.created_at) order by m.is_active desc, m.role, u.email)
      from public.memberships m join auth.users u on u.id = m.user_id where m.establishment_id = p_establishment), '[]'),
    'usage', jsonb_build_object(
      'members', private.active_members(p_establishment),
      'products', (select count(*) from public.products where establishment_id = p_establishment),
      'patients', (select count(*) from public.patients where establishment_id = p_establishment),
      'visits_30d', (select count(*) from public.visits where establishment_id = p_establishment and arrived_at > now() - interval '30 days'),
      'sales_30d', (select count(*) from public.sales where establishment_id = p_establishment and created_at > now() - interval '30 days')),
    'requests', coalesce((select jsonb_agg(private.request_json(r) || jsonb_build_object('reference_full', r.reference) order by r.created_at desc)
      from (select * from public.payment_requests where establishment_id = p_establishment order by created_at desc limit 20) r), '[]'),
    'unread', (select count(*) from public.support_messages where establishment_id = p_establishment and not from_bn and read_at is null));
  return res;
end $$;

-- Kado jou: prolonje san peman (plan ki peye a, oswa esè gratis la si l poko janm peye)
create or replace function public.admin_grant_days(p_establishment uuid, p_days int, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare last record; starts timestamptz; reason text := btrim(coalesce(p_reason, ''));
begin
  perform private.require_admin();
  if p_days is null or p_days not between 1 and 365 then raise exception 'BN:invalid_days' using errcode = '22023'; end if;
  if char_length(reason) not between 3 and 200 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  perform 1 from public.establishments where id = p_establishment for no key update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  select sp.plan_id, sp.period_end into last from private.live_payments sp join public.plans p on p.id = sp.plan_id
   where sp.establishment_id = p_establishment and p.tier <> 'custom' order by sp.period_end desc limit 1;
  if found then
    starts := greatest(now(), last.period_end);
    insert into public.subscription_payments (establishment_id, plan_id, amount_minor, currency, method, reference, period_start, period_end, recorded_by, cycle)
    values (p_establishment, last.plan_id, 0, 'HTG', 'gift', 'GIFT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
      starts, starts + make_interval(days => p_days), auth.uid(), 'custom');
  else
    update public.establishments set trial_ends_at = greatest(now(), trial_ends_at) + make_interval(days => p_days) where id = p_establishment;
  end if;
  perform private.plog('establishment.gift_days', p_establishment, jsonb_build_object('days', p_days, 'reason', reason));
  return public.admin_establishment_detail(p_establishment);
end $$;

create or replace function public.admin_set_banner(p_establishment uuid, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := nullif(btrim(coalesce(p_text, '')), '');
begin
  perform private.require_admin();
  if char_length(v) > 300 then raise exception 'BN:invalid_input' using errcode = '22023'; end if;
  update public.establishments set admin_banner = v where id = p_establishment;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.plog('establishment.banner', p_establishment, jsonb_build_object('text', v));
end $$;

create or replace function public.admin_set_note(p_establishment uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := btrim(coalesce(p_note, ''));
begin
  perform private.require_admin();
  if char_length(v) > 2000 then raise exception 'BN:invalid_input' using errcode = '22023'; end if;
  if not exists (select 1 from public.establishments where id = p_establishment) then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if v = '' then delete from public.establishment_admin_notes where establishment_id = p_establishment;
  else insert into public.establishment_admin_notes (establishment_id, note, updated_by) values (p_establishment, v, auth.uid())
       on conflict (establishment_id) do update set note = excluded.note, updated_by = excluded.updated_by, updated_at = now();
  end if;
  perform private.plog('establishment.note', p_establishment, '{}');
end $$;

-- ---------- Admin BN yo (tout egal) ----------
create or replace function public.admin_list_admins() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'email', u.email, 'mfa', private.has_factor(a.user_id),
      'added_at', a.added_at, 'added_by', (select b.email from auth.users b where b.id = a.added_by), 'me', a.user_id = auth.uid()) order by a.added_at)
    from private.platform_admins a join auth.users u on u.id = a.user_id), '[]');
end $$;

create or replace function public.admin_add_admin(p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  perform private.require_admin();
  select id into u from auth.users where lower(email) = lower(btrim(coalesce(p_email, '')));
  if u is null then raise exception 'Pa gen kont ak imèl sa a' using errcode = 'P0002'; end if;
  if exists (select 1 from private.platform_admins where user_id = u) then raise exception 'BN:already_admin' using errcode = '23505'; end if;
  insert into private.platform_admins (user_id, added_by) values (u, auth.uid());
  perform private.plog('admin.add', null, jsonb_build_object('email', lower(btrim(p_email))));
  return public.admin_list_admins();
end $$;

create or replace function public.admin_remove_admin(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare em text;
begin
  perform private.require_admin();
  if p_user = auth.uid() then raise exception 'BN:admin_self' using errcode = '42501'; end if;
  perform 1 from private.platform_admins for update;
  if (select count(*) from private.platform_admins) <= 1 then raise exception 'BN:admin_last' using errcode = '22023'; end if;
  select email into em from auth.users where id = p_user;
  delete from private.platform_admins where user_id = p_user;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.plog('admin.remove', null, jsonb_build_object('email', em));
  return public.admin_list_admins();
end $$;

-- ---------- Jounal: aksyon platfòm + sekirite + chanjman plan ----------
create or replace function public.admin_journal(p_before timestamptz default null, p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare lim int := least(greatest(coalesce(p_limit, 100), 1), 200);
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(j order by (j->>'at')::timestamptz desc) from (
    select jsonb_build_object('at', x.at, 'action', x.action, 'actor', (select u.email from auth.users u where u.id = x.actor),
      'establishment', (select e.name from public.establishments e where e.id = x.est), 'establishment_id', x.est, 'details', x.details) j
    from (
      select created_at at, action, actor_id actor, establishment_id est, details from public.platform_audit
      union all
      select created_at, action, actor_id, null, jsonb_build_object('email', target_email) from public.admin_security_log
      union all
      select changed_at, 'plan.update', changed_by, null, jsonb_build_object('plan', plan_code, 'before', before, 'after', after) from public.plan_changes
    ) x where p_before is null or x.at < p_before
    order by x.at desc limit lim) q), '[]');
end $$;

-- ---------- Bwat mesaj admin ----------
create or replace function public.admin_inbox() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(t order by (t->>'last_at')::timestamptz desc) from (
    select jsonb_build_object('establishment_id', e.id, 'name', e.name, 'kind', e.kind,
      'last_at', l.created_at, 'last', l.body, 'last_from_bn', l.from_bn,
      'unread', (select count(*) from public.support_messages s where s.establishment_id = e.id and not s.from_bn and s.read_at is null)) t
    from public.establishments e
    join lateral (select * from public.support_messages s where s.establishment_id = e.id order by s.created_at desc limit 1) l on true
    order by l.created_at desc limit 200) q), '[]');
end $$;

create or replace function public.admin_thread(p_establishment uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.support_messages set read_at = now() where establishment_id = p_establishment and not from_bn and read_at is null;
  return jsonb_build_object('establishment', (select jsonb_build_object('id', id, 'name', name, 'kind', kind) from public.establishments where id = p_establishment),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'from_bn', x.from_bn, 'body', x.body, 'created_at', x.created_at,
      'by', (select u.email from auth.users u where u.id = x.author_id), 'read_at', x.read_at) order by x.created_at)
    from (select * from public.support_messages where establishment_id = p_establishment order by created_at desc limit 200) x), '[]'));
end $$;

create or replace function public.admin_msg_send(p_establishment uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 1000 then raise exception 'BN:invalid_message' using errcode = '22023'; end if;
  if not exists (select 1 from public.establishments where id = p_establishment) then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  insert into public.support_messages (establishment_id, from_bn, body, author_id) values (p_establishment, true, btrim(p_body), auth.uid());
  perform private.plog('message.send', p_establishment, '{}');
  return public.admin_thread(p_establishment);
end $$;

-- ---------- Depo foto (Supabase Storage) ----------
-- payment-proofs (prive): <id etablisman>/<non>.jpg. Etablisman an ekri/li pwòp dosye li; admin BN li tout.
-- pay-qr (piblik): <metòd>/<non>.png. Se sèlman admin BN ki ekri.
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('payment-proofs', 'payment-proofs', false, 3145728, array['image/jpeg','image/png','image/webp'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('pay-qr', 'pay-qr', true, 1048576, array['image/png','image/jpeg','image/webp'])
    on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
    execute 'drop policy if exists bn_proof_insert on storage.objects';
    execute 'drop policy if exists bn_proof_read on storage.objects';
    execute 'drop policy if exists bn_qr_insert on storage.objects';
    execute 'drop policy if exists bn_qr_update on storage.objects';
    execute 'drop policy if exists bn_qr_delete on storage.objects';
    execute $p$create policy bn_proof_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'payment-proofs' and (storage.foldername(name))[1] in
        (select unnest(private.my_establishments('subscription.pay'))::text))$p$;
    execute $p$create policy bn_proof_read on storage.objects for select to authenticated
      using (bucket_id = 'payment-proofs' and ((storage.foldername(name))[1] in
        (select unnest(private.my_establishments('subscription.pay'))::text) or (select private.is_platform_admin())))$p$;
    execute $p$create policy bn_qr_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'pay-qr' and (select private.is_platform_admin()))$p$;
    execute $p$create policy bn_qr_update on storage.objects for update to authenticated
      using (bucket_id = 'pay-qr' and (select private.is_platform_admin()))$p$;
    execute $p$create policy bn_qr_delete on storage.objects for delete to authenticated
      using (bucket_id = 'pay-qr' and (select private.is_platform_admin()))$p$;
  end if;
end $$;

-- ---------- Dwa egzekisyon ----------
revoke all on function public.subscription_options(uuid), public.submit_payment(uuid,text,text,text,text,text,text),
  public.support_status(uuid), public.support_thread(uuid), public.support_send(uuid,text),
  public.admin_payment_settings(), public.admin_set_usd_rate(numeric,date), public.admin_set_payment_method(text,text,text,text,text,text,boolean),
  public.admin_set_payment_qr(text,text), public.admin_payment_requests(text), public.admin_review_payment(uuid,boolean,text),
  public.admin_stats(), public.admin_establishment_detail(uuid), public.admin_grant_days(uuid,int,text), public.admin_set_banner(uuid,text),
  public.admin_set_note(uuid,text), public.admin_list_admins(), public.admin_add_admin(text), public.admin_remove_admin(uuid),
  public.admin_journal(timestamptz,int), public.admin_inbox(), public.admin_thread(uuid), public.admin_msg_send(uuid,text),
  public.admin_record_payment(uuid,text,text,bigint,text,text,timestamptz), public.admin_set_verification(uuid,public.verification_state)
  from public, anon;
grant execute on function public.subscription_options(uuid), public.submit_payment(uuid,text,text,text,text,text,text),
  public.support_status(uuid), public.support_thread(uuid), public.support_send(uuid,text),
  public.admin_payment_settings(), public.admin_set_usd_rate(numeric,date), public.admin_set_payment_method(text,text,text,text,text,text,boolean),
  public.admin_set_payment_qr(text,text), public.admin_payment_requests(text), public.admin_review_payment(uuid,boolean,text),
  public.admin_stats(), public.admin_establishment_detail(uuid), public.admin_grant_days(uuid,int,text), public.admin_set_banner(uuid,text),
  public.admin_set_note(uuid,text), public.admin_list_admins(), public.admin_add_admin(text), public.admin_remove_admin(uuid),
  public.admin_journal(timestamptz,int), public.admin_inbox(), public.admin_thread(uuid), public.admin_msg_send(uuid,text),
  public.admin_record_payment(uuid,text,text,bigint,text,text,timestamptz), public.admin_set_verification(uuid,public.verification_state)
  to authenticated;

-- ===== migrations/0021_clinic_prescriptions.sql =====
-- BN Klinik, faz S6a: alèji pasyan ak preskripsyon (òdonans).
-- Règ yo (plan 2026-12-09, skill medication-administration-safety):
--   * Alèji yo pa efase: yo retire ak yon rezon (istwa a rete).
--   * Yon preskripsyon pa chanje apre l fèt: yon erè korije lè w anile l (rezon) epi fè yon lòt.
--   * Si yon medikaman tonbe sou yon alèji pasyan an (menm sibstans oswa menm fanmi: penisilin, sulfa, AINS, sefalosporin),
--     sèvè a refize l (BN:allergy_conflict) sof si preskriptè a bay yon rezon. Rezon an rete ekri.
--   * Medikaman "gwo risk" (lis ISMP: ensilin, eparin, opyoyid, KCl konsantre...) make high_alert pou tout moun wè l.
--   * Famasyen an wè preskripsyon aktif yo (medikaman + alèji sèlman, pa dyagnostik) epi li make yo "bay".
--   * Aplikasyon an se yon zouti jesyon: desizyon klinik yo rete responsablite pèsonèl medikal la.

insert into public.role_permissions (role, permission)
select r.role::public.member_role, p from (values ('pharmacist', 'rx.dispense')) r(role, list), unnest(string_to_array(r.list, ',')) p
on conflict do nothing;

alter table public.patient_access_log drop constraint if exists patient_access_log_action_check;
alter table public.patient_access_log add constraint patient_access_log_action_check check (action in ('view','create','update','clinical','rx'));

-- ---------- Tablo ----------
create table if not exists public.patient_allergies (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  patient_id uuid not null,
  substance text not null check (length(btrim(substance)) between 2 and 120),
  reaction text check (length(reaction) <= 200),
  severity text not null default 'unknown' check (severity in ('mild','moderate','severe','unknown')),
  is_active boolean not null default true,
  removed_reason text check (length(removed_reason) <= 300),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  removed_by uuid,
  removed_at timestamptz,
  primary key (establishment_id, id),
  check (is_active or length(btrim(coalesce(removed_reason, ''))) >= 3),
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict
);
create index if not exists patient_allergies_patient on public.patient_allergies (establishment_id, patient_id);

create table if not exists public.prescriptions (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  rx_no text not null,
  visit_id uuid not null,
  patient_id uuid not null,
  prescriber_id uuid not null,
  status text not null default 'active' check (status in ('active','dispensed','cancelled')),
  allergy_override text check (length(allergy_override) <= 300),   -- rezon preskriptè a lè gen konfli alèji
  cancel_reason text check (length(cancel_reason) <= 300),
  created_at timestamptz not null default now(),
  closed_by uuid,
  closed_at timestamptz,
  primary key (establishment_id, id),
  unique (establishment_id, rx_no),
  check (status <> 'cancelled' or length(btrim(coalesce(cancel_reason, ''))) >= 3),
  foreign key (establishment_id, visit_id) references public.visits (establishment_id, id) on delete restrict,
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict
);
create index if not exists prescriptions_patient on public.prescriptions (establishment_id, patient_id, created_at desc);
create index if not exists prescriptions_active on public.prescriptions (establishment_id, created_at) where status = 'active';

create table if not exists public.prescription_lines (
  establishment_id uuid not null,
  id bigint generated always as identity,
  prescription_id uuid not null,
  product_id uuid,                                  -- si medikaman an nan stòk klinik la
  drug text not null check (length(btrim(drug)) between 2 and 160),
  dose numeric(10,3) not null check (dose > 0 and dose <= 100000),
  dose_unit text not null check (dose_unit in ('mg','mcg','g','ml','iu','tab','caps','drop','sachet','puff','appl')),
  route text not null check (route in ('po','sl','iv','im','sc','topical','inhaled','rectal','vaginal','eye','ear','nasal')),
  frequency text not null check (length(btrim(frequency)) between 1 and 60),
  duration_days smallint check (duration_days between 1 and 365),
  quantity numeric(10,2) check (quantity > 0 and quantity <= 100000),
  instructions text check (length(instructions) <= 300),
  high_alert boolean not null default false,
  primary key (establishment_id, id),
  foreign key (establishment_id, prescription_id) references public.prescriptions (establishment_id, id) on delete restrict,
  foreign key (establishment_id, product_id) references public.products (establishment_id, id) on delete restrict
);
create index if not exists prescription_lines_rx on public.prescription_lines (establishment_id, prescription_id);

-- Alèji: pa janm efase; sèl chanjman posib se retire l (aktif → retire), rès liy lan pa bouje
create or replace function private.allergy_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or not old.is_active or new.is_active
     or (new.substance, new.reaction, new.severity, new.patient_id, new.created_by, new.created_at)
        is distinct from (old.substance, old.reaction, old.severity, old.patient_id, old.created_by, old.created_at) then
    raise exception 'BN:append_only' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists patient_allergies_guard on public.patient_allergies;
create trigger patient_allergies_guard before update or delete on public.patient_allergies for each row execute function private.allergy_guard();
-- Preskripsyon: sèl chanjman posib se eta a (aktif → bay oswa anile)
create or replace function private.rx_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or old.status <> 'active'
     or (new.rx_no, new.visit_id, new.patient_id, new.prescriber_id, new.allergy_override, new.created_at)
        is distinct from (old.rx_no, old.visit_id, old.patient_id, old.prescriber_id, old.allergy_override, old.created_at) then
    raise exception 'BN:append_only' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists prescriptions_guard on public.prescriptions;
create trigger prescriptions_guard before update or delete on public.prescriptions for each row execute function private.rx_guard();
drop trigger if exists prescription_lines_append_only on public.prescription_lines;
create trigger prescription_lines_append_only before update or delete on public.prescription_lines for each row execute function private.forbid_change();

revoke all on public.patient_allergies, public.prescriptions, public.prescription_lines from public, anon, authenticated;
alter table public.patient_allergies enable row level security;
alter table public.prescriptions enable row level security;
alter table public.prescription_lines enable row level security;

-- ---------- Sekirite medikaman (menm lis ak src/core/meds.js) ----------
-- Tèks pou konpare: miniskil, san aksan, san % ni _ (pou LIKE pa wè yo kòm joker)
create or replace function private.med_key(x text) returns text language sql immutable set search_path = '' as $$
  select translate(lower(btrim(coalesce(x, ''))), 'àâäéèêëîïôöùûüç%_', 'aaaeeeeiioouuuc');
$$;

-- Fanmi medikaman pou alèji kwaze. Chak liy: non fanmi an, epi rasin non medikaman yo (fransè ak angle).
create or replace function private.med_class(x text) returns text language sql immutable set search_path = '' as $$
  select c.name from (values
    ('penicillin', array['penicil','amoxicil','ampicil','cloxacil','oxacil','piperacil','augmentin','benzathine','extencilline']),
    ('cephalosporin', array['cephalo','cefalo','cef','ceph']),
    ('sulfonamide', array['sulfa','cotrimox','co-trimox','bactrim','fansidar']),
    ('nsaid', array['ains','nsaid','anti-inflammatoire','ibupro','diclof','naprox','aspirin','acetylsalicyl','ketopro','indometh','piroxi','meloxi','celecox'])
  ) c(name, stems)
  where exists (select 1 from unnest(c.stems) s where private.med_key(x) like s || '%' or private.med_key(x) like '% ' || s || '%')
  limit 1;
$$;

-- Lis ISMP kout pou swen primè ak klinik
create or replace function private.is_high_alert(x text) returns boolean language sql immutable set search_path = '' as $$
  select exists (select 1 from unnest(array['insulin','insuline','heparin','heparine','enoxaparin','enoxaparine','warfarin','warfarine',
    'morphin','tramadol','codein','fentanyl','pethidin','oxycodon','methadon','potassium chlor','kcl','chlorure de potassium',
    'methotrexat','magnesium sulfat','sulfate de magnesium','oxytocin','ocytocin','digoxin','misoprostol']) s
    where private.med_key(x) like '%' || s || '%');
$$;

-- Konfli ant yon medikaman ak alèji aktif pasyan an
create or replace function private.allergy_hits(p uuid, pt uuid, drug text) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(a.substance order by a.substance), '{}') from public.patient_allergies a
  where a.establishment_id = p and a.patient_id = pt and a.is_active
    and (private.med_key(drug) like '%' || private.med_key(a.substance) || '%'
      or private.med_key(a.substance) like '%' || private.med_key(drug) || '%'
      or private.med_class(a.substance) = private.med_class(drug));
$$;

create or replace function private.allergy_json(a public.patient_allergies) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'substance', a.substance, 'reaction', a.reaction, 'severity', a.severity,
    'is_active', a.is_active, 'removed_reason', a.removed_reason, 'at', a.created_at, 'removed_at', a.removed_at);
$$;

create or replace function private.rx_json(x public.prescriptions) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', x.id, 'rx_no', x.rx_no, 'visit_id', x.visit_id, 'patient_id', x.patient_id, 'status', x.status,
    'allergy_override', x.allergy_override, 'cancel_reason', x.cancel_reason, 'at', x.created_at, 'closed_at', x.closed_at,
    'prescriber', (select u.email from auth.users u where u.id = x.prescriber_id),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('product_id', l.product_id, 'drug', l.drug, 'dose', l.dose, 'dose_unit', l.dose_unit,
        'route', l.route, 'frequency', l.frequency, 'duration_days', l.duration_days, 'quantity', l.quantity,
        'instructions', l.instructions, 'high_alert', l.high_alert) order by l.id)
      from public.prescription_lines l where l.establishment_id = x.establishment_id and l.prescription_id = x.id), '[]'));
$$;

-- ---------- RPC: alèji ----------
create or replace function public.save_allergy(p_establishment uuid, p_op uuid, p_patient uuid, p_allergy jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('patient', p_patient, 'allergy', p_allergy); done jsonb; a public.patient_allergies;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if exists (select 1 from public.patient_allergies where establishment_id = p_establishment and patient_id = p_patient and is_active
      and private.med_key(substance) = private.med_key(p_allergy ->> 'substance')) then
    raise exception 'BN:allergy_exists' using errcode = '22023';
  end if;
  insert into public.patient_allergies (establishment_id, patient_id, substance, reaction, severity, created_by)
  values (p_establishment, p_patient, btrim(p_allergy ->> 'substance'), nullif(btrim(coalesce(p_allergy ->> 'reaction', '')), ''),
    coalesce(nullif(p_allergy ->> 'severity', ''), 'unknown'), auth.uid())
  returning * into a;
  perform private.audit(p_establishment, 'allergy.added', 'patient', p_patient::text, '{}');
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'allergy', private.allergy_json(a)));
exception
  when check_violation or not_null_violation then raise exception 'BN:allergy_invalid' using errcode = '22023';
  when foreign_key_violation then raise exception 'BN:not_found' using errcode = 'P0002';
end $$;

create or replace function public.remove_allergy(p_establishment uuid, p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.patient_allergies;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  update public.patient_allergies set is_active = false, removed_reason = btrim(p_reason), removed_by = auth.uid(), removed_at = now()
  where establishment_id = p_establishment and id = p_id and is_active returning * into a;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.audit(p_establishment, 'allergy.removed', 'patient', a.patient_id::text, jsonb_build_object('reason', btrim(p_reason)));
  return private.allergy_json(a);
end $$;

-- ---------- RPC: preskripsyon ----------
-- p_lines: [{product_id?, drug, dose, dose_unit, route, frequency, duration_days?, quantity?, instructions?}]
create or replace function public.create_prescription(p_establishment uuid, p_op uuid, p_visit uuid, p_lines jsonb, p_override text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('visit', p_visit, 'lines', p_lines, 'override', p_override); done jsonb;
  x public.visits; rx public.prescriptions; l jsonb; drug text; hits jsonb := '[]'; h text[]; yr text := to_char(private.haiti_today(), 'YYYY');
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 20 then raise exception 'BN:rx_invalid' using errcode = '22023'; end if;
  x := private.visit_row(p_establishment, p_visit);
  if x.status = 'cancelled' then raise exception 'BN:visit_closed' using errcode = '22023'; end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    drug := btrim(coalesce(l ->> 'drug', ''));
    h := private.allergy_hits(p_establishment, x.patient_id, drug);
    if cardinality(h) > 0 then hits := hits || jsonb_build_object('drug', drug, 'allergies', to_jsonb(h)); end if;
  end loop;
  if jsonb_array_length(hits) > 0 and length(btrim(coalesce(p_override, ''))) < 3 then
    raise exception 'BN:allergy_conflict' using errcode = '22023', detail = hits::text;
  end if;
  insert into public.prescriptions (establishment_id, rx_no, visit_id, patient_id, prescriber_id, allergy_override)
  values (p_establishment, yr || '-' || lpad(private.next_no(p_establishment, 'rx:' || yr)::text, 6, '0'), x.id, x.patient_id, auth.uid(),
    case when jsonb_array_length(hits) > 0 then btrim(p_override) end)
  returning * into rx;
  for l in select * from jsonb_array_elements(p_lines) loop
    insert into public.prescription_lines (establishment_id, prescription_id, product_id, drug, dose, dose_unit, route, frequency,
      duration_days, quantity, instructions, high_alert)
    values (p_establishment, rx.id, nullif(l ->> 'product_id', '')::uuid, btrim(l ->> 'drug'), (l ->> 'dose')::numeric, l ->> 'dose_unit', l ->> 'route',
      btrim(l ->> 'frequency'), nullif(l ->> 'duration_days', '')::smallint, nullif(l ->> 'quantity', '')::numeric,
      nullif(btrim(coalesce(l ->> 'instructions', '')), ''),
      private.is_high_alert(l ->> 'drug') or private.is_high_alert((select pr.generic_name from public.products pr
        where pr.establishment_id = p_establishment and pr.id = nullif(l ->> 'product_id', '')::uuid)));
  end loop;
  perform private.audit(p_establishment, 'rx.created', 'prescription', rx.id::text,
    jsonb_build_object('rx_no', rx.rx_no, 'allergy_override', jsonb_array_length(hits) > 0));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'prescription', private.rx_json(rx), 'conflicts', hits));
exception
  when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then
    raise exception 'BN:rx_invalid' using errcode = '22023';
  when foreign_key_violation then raise exception 'BN:not_found' using errcode = 'P0002';
end $$;

create or replace function public.cancel_prescription(p_establishment uuid, p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare rx public.prescriptions;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  update public.prescriptions set status = 'cancelled', cancel_reason = btrim(p_reason), closed_by = auth.uid(), closed_at = now()
  where establishment_id = p_establishment and id = p_id and status = 'active' returning * into rx;
  if not found then raise exception 'BN:rx_state' using errcode = '22023'; end if;
  perform private.audit(p_establishment, 'rx.cancelled', 'prescription', rx.id::text, jsonb_build_object('reason', btrim(p_reason)));
  return private.rx_json(rx);
end $$;

-- Famasyen: preskripsyon aktif yo, ak idantite pasyan an ak alèji li yo (pa gen dyagnostik).
create or replace function public.rx_to_dispense(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'rx.dispense');
  return coalesce((select jsonb_agg(private.rx_json(r) || jsonb_build_object('patient', private.patient_json(pt),
      'allergies', coalesce((select jsonb_agg(a.substance order by a.substance) from public.patient_allergies a
        where a.establishment_id = p_establishment and a.patient_id = r.patient_id and a.is_active), '[]'))
    order by r.created_at)
    from public.prescriptions r join public.patients pt on pt.establishment_id = r.establishment_id and pt.id = r.patient_id
    where r.establishment_id = p_establishment and r.status = 'active' and r.created_at > now() - interval '30 days'), '[]');
end $$;

-- shortcut: pa lye ak vant lan (sale_id); famasyen an vann nan kès la epi li make l bay. Lye yo si yo mande rapò pa preskripsyon.
create or replace function public.dispense_prescription(p_establishment uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare rx public.prescriptions;
begin
  perform private.require_write(p_establishment, 'rx.dispense');
  perform private.require_clinic(p_establishment);
  update public.prescriptions set status = 'dispensed', closed_by = auth.uid(), closed_at = now()
  where establishment_id = p_establishment and id = p_id and status = 'active' returning * into rx;
  if not found then raise exception 'BN:rx_state' using errcode = '22023'; end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, rx.patient_id, auth.uid(), 'rx');
  perform private.audit(p_establishment, 'rx.dispensed', 'prescription', rx.id::text, jsonb_build_object('rx_no', rx.rx_no));
  return private.rx_json(rx);
end $$;

-- Dosye medikaman yon pasyan: alèji (aktif + retire) ak preskripsyon. Chak lekti ekri nan jounal la.
create or replace function public.patient_meds(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'clinical.view');
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, p_patient, auth.uid(), 'clinical');
  return jsonb_build_object(
    'allergies', coalesce((select jsonb_agg(private.allergy_json(a) order by a.is_active desc, a.created_at desc)
      from public.patient_allergies a where a.establishment_id = p_establishment and a.patient_id = p_patient), '[]'),
    'prescriptions', coalesce((select jsonb_agg(private.rx_json(r) order by r.created_at desc)
      from (select * from public.prescriptions where establishment_id = p_establishment and patient_id = p_patient
            order by created_at desc limit 100) r), '[]'));
end $$;

-- ---------- Dwa ----------
revoke all on function private.med_key(text), private.med_class(text), private.is_high_alert(text), private.allergy_hits(uuid, uuid, text),
  private.allergy_json(public.patient_allergies), private.rx_json(public.prescriptions), private.allergy_guard(), private.rx_guard() from public, anon;
revoke all on function public.save_allergy(uuid, uuid, uuid, jsonb), public.remove_allergy(uuid, uuid, text),
  public.create_prescription(uuid, uuid, uuid, jsonb, text), public.cancel_prescription(uuid, uuid, text),
  public.rx_to_dispense(uuid), public.dispense_prescription(uuid, uuid), public.patient_meds(uuid, uuid) from public, anon;
grant execute on function public.save_allergy(uuid, uuid, uuid, jsonb), public.remove_allergy(uuid, uuid, text),
  public.create_prescription(uuid, uuid, uuid, jsonb, text), public.cancel_prescription(uuid, uuid, text),
  public.rx_to_dispense(uuid), public.dispense_prescription(uuid, uuid), public.patient_meds(uuid, uuid) to authenticated;

-- ===== migrations/0022_clinic_lab.sql =====
-- BN Klinik, faz S6b: laboratwa (katalòg tès, demann, rezilta).
-- Règ yo (plan 2026-12-09, skill lab-result-interpreter):
--   * Chak tès gen limit nòmal li (granmoun; fanm ka gen pa yo) ak limit kritik. Sèvè a kalkile drapo a:
--     normal, low, high, critical_low, critical_high (chif) oswa abnormal (tèks ki pa menm ak valè nòmal la).
--   * Rezilta yo pa janm chanje: yon koreksyon se yon nouvo rezilta ak yon rezon; dènye a se li ki konte.
--   * Doktè/enfimyè mande tès yo (clinical.write). Teknisyen lab la (lab.write) wè lis travay la epi li antre rezilta yo.
--   * Si tès la gen yon pri, li ajoute sou fakti vizit la otomatikman. Yon erè fakti pa janm bloke yon demann.
--   * App la pa fè dyagnostik: li montre drapo a sèlman. Rezilta kritik yo dwe rele bay doktè a dapre pwotokòl klinik la.

insert into public.role_permissions (role, permission)
select r.role::public.member_role, p from (values
 ('owner',    'lab.manage'),
 ('manager',  'lab.manage'),
 ('lab_tech', 'lab.manage,lab.view'),
 ('doctor',   'lab.view'),
 ('nurse',    'lab.view')
) r(role, list), unnest(string_to_array(r.list, ',')) p
on conflict do nothing;

-- ---------- Tablo ----------
create table if not exists public.lab_tests (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 120),
  kind text not null default 'numeric' check (kind in ('numeric','text')),
  unit text check (length(unit) <= 20),
  ref_low numeric(12,3), ref_high numeric(12,3),        -- granmoun (oswa gason si fanm yo gen pa yo)
  ref_low_f numeric(12,3), ref_high_f numeric(12,3),    -- fanm (opsyonèl)
  crit_low numeric(12,3), crit_high numeric(12,3),
  normal_text text check (length(normal_text) <= 60),   -- egz: "Négatif"
  price_minor bigint not null default 0 check (price_minor between 0 and 100000000000),
  currency public.currency_code not null default 'HTG',
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (establishment_id, id),
  check (ref_low is null or ref_high is null or ref_low <= ref_high),
  check (ref_low_f is null or ref_high_f is null or ref_low_f <= ref_high_f),
  check (crit_low is null or crit_high is null or crit_low < crit_high)
);
create unique index if not exists lab_tests_name on public.lab_tests (establishment_id, lower(btrim(name)));

create table if not exists public.lab_orders (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  order_no text not null,
  visit_id uuid not null,
  patient_id uuid not null,
  ordered_by uuid not null,
  urgent boolean not null default false,
  note text check (length(note) <= 300),                -- enfòmasyon klinik pou lab la
  status text not null default 'ordered' check (status in ('ordered','in_progress','done','cancelled')),
  cancel_reason text check (length(cancel_reason) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (establishment_id, id),
  unique (establishment_id, order_no),
  check (status <> 'cancelled' or length(btrim(coalesce(cancel_reason, ''))) >= 3),
  foreign key (establishment_id, visit_id) references public.visits (establishment_id, id) on delete restrict,
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict
);
create index if not exists lab_orders_open on public.lab_orders (establishment_id, created_at) where status in ('ordered','in_progress');
create index if not exists lab_orders_patient on public.lab_orders (establishment_id, patient_id, created_at desc);

-- Chak tès nan demann lan, ak yon foto limit yo lè l te mande (yon chanjman katalòg pa chanje ansyen rezilta)
create table if not exists public.lab_order_items (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  order_id uuid not null,
  test_id uuid not null,
  name text not null, kind text not null, unit text,
  ref_low numeric(12,3), ref_high numeric(12,3), crit_low numeric(12,3), crit_high numeric(12,3), normal_text text,
  primary key (establishment_id, id),
  foreign key (establishment_id, order_id) references public.lab_orders (establishment_id, id) on delete restrict,
  foreign key (establishment_id, test_id) references public.lab_tests (establishment_id, id) on delete restrict
);
create index if not exists lab_order_items_order on public.lab_order_items (establishment_id, order_id);

create table if not exists public.lab_results (
  id bigint generated always as identity primary key,
  establishment_id uuid not null,
  item_id uuid not null,
  value_num numeric(14,4),
  value_text text check (length(value_text) <= 300),
  flag text not null check (flag in ('normal','low','high','critical_low','critical_high','abnormal','none')),
  corrects bigint references public.lab_results(id),
  reason text check (length(reason) <= 300),
  recorded_by uuid not null,
  at timestamptz not null default now(),
  check (value_num is not null or length(btrim(coalesce(value_text, ''))) > 0),
  check (corrects is null or length(btrim(coalesce(reason, ''))) >= 3),
  foreign key (establishment_id, item_id) references public.lab_order_items (establishment_id, id) on delete restrict
);
create index if not exists lab_results_item on public.lab_results (establishment_id, item_id, id desc);

drop trigger if exists lab_order_items_append_only on public.lab_order_items;
create trigger lab_order_items_append_only before update or delete on public.lab_order_items for each row execute function private.forbid_change();
drop trigger if exists lab_results_append_only on public.lab_results;
create trigger lab_results_append_only before update or delete on public.lab_results for each row execute function private.forbid_change();
-- Demann: pa efase; sèl chanjman se eta a (ak rezon an si anile)
create or replace function private.lab_order_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or old.status in ('done','cancelled')
     or (new.order_no, new.visit_id, new.patient_id, new.ordered_by, new.urgent, new.note, new.created_at)
        is distinct from (old.order_no, old.visit_id, old.patient_id, old.ordered_by, old.urgent, old.note, old.created_at) then
    raise exception 'BN:append_only' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists lab_orders_guard on public.lab_orders;
create trigger lab_orders_guard before update or delete on public.lab_orders for each row execute function private.lab_order_guard();

revoke all on public.lab_tests, public.lab_orders, public.lab_order_items, public.lab_results from public, anon, authenticated;
alter table public.lab_tests enable row level security;
alter table public.lab_orders enable row level security;
alter table public.lab_order_items enable row level security;
alter table public.lab_results enable row level security;

-- ---------- Èd ----------
-- Drapo yon rezilta. shortcut: limit granmoun sèlman (fanm separe); timoun yo bezwen limit pa laj, ajoute yo si lab yo mande sa.
create or replace function private.lab_flag(i public.lab_order_items, num numeric, txt text) returns text
language sql immutable set search_path = '' as $$
  select case
    when i.kind = 'text' then case when i.normal_text is null then 'none'
      when lower(btrim(coalesce(txt, ''))) = lower(btrim(i.normal_text)) then 'normal' else 'abnormal' end
    when num is null then 'none'
    when i.crit_low is not null and num < i.crit_low then 'critical_low'
    when i.crit_high is not null and num > i.crit_high then 'critical_high'
    when i.ref_low is not null and num < i.ref_low then 'low'
    when i.ref_high is not null and num > i.ref_high then 'high'
    when i.ref_low is null and i.ref_high is null then 'none'
    else 'normal' end;
$$;

create or replace function private.lab_test_json(x public.lab_tests) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', x.id, 'name', x.name, 'kind', x.kind, 'unit', x.unit, 'ref_low', x.ref_low, 'ref_high', x.ref_high,
    'ref_low_f', x.ref_low_f, 'ref_high_f', x.ref_high_f, 'crit_low', x.crit_low, 'crit_high', x.crit_high, 'normal_text', x.normal_text,
    'price_minor', x.price_minor, 'currency', x.currency, 'is_active', x.is_active);
$$;

create or replace function private.lab_order_json(o public.lab_orders, with_patient boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'order_no', o.order_no, 'visit_id', o.visit_id, 'patient_id', o.patient_id, 'urgent', o.urgent,
    'note', o.note, 'status', o.status, 'cancel_reason', o.cancel_reason, 'at', o.created_at,
    'by', (select u.email from auth.users u where u.id = o.ordered_by),
    'patient', case when with_patient then (select private.patient_json(pt) from public.patients pt where pt.establishment_id = o.establishment_id and pt.id = o.patient_id) end,
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'kind', i.kind, 'unit', i.unit, 'ref_low', i.ref_low,
        'ref_high', i.ref_high, 'crit_low', i.crit_low, 'crit_high', i.crit_high, 'normal_text', i.normal_text,
        'result', (select jsonb_build_object('id', r.id, 'value_num', r.value_num, 'value_text', r.value_text, 'flag', r.flag, 'at', r.at,
            'corrected', r.corrects is not null, 'reason', r.reason, 'by', (select u.email from auth.users u where u.id = r.recorded_by))
          from public.lab_results r where r.establishment_id = i.establishment_id and r.item_id = i.id order by r.id desc limit 1))
        order by i.name)
      from public.lab_order_items i where i.establishment_id = o.establishment_id and i.order_id = o.id), '[]'));
$$;

-- ---------- RPC: katalòg ----------
create or replace function public.lab_catalog(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.has_permission(p_establishment, 'lab.view') or private.has_permission(p_establishment, 'lab.manage')) then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  perform private.require_clinic(p_establishment);
  return coalesce((select jsonb_agg(private.lab_test_json(x) order by x.is_active desc, x.name) from public.lab_tests x where x.establishment_id = p_establishment), '[]');
end $$;

create or replace function public.save_lab_test(p_establishment uuid, p_test jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.lab_tests; tid uuid := nullif(p_test ->> 'id', '')::uuid;
  n numeric[] := array[nullif(p_test ->> 'ref_low', '')::numeric, nullif(p_test ->> 'ref_high', '')::numeric, nullif(p_test ->> 'ref_low_f', '')::numeric,
    nullif(p_test ->> 'ref_high_f', '')::numeric, nullif(p_test ->> 'crit_low', '')::numeric, nullif(p_test ->> 'crit_high', '')::numeric];
begin
  perform private.require_write(p_establishment, 'lab.manage');
  perform private.require_clinic(p_establishment);
  if tid is null then
    insert into public.lab_tests (establishment_id, name, kind, unit, ref_low, ref_high, ref_low_f, ref_high_f, crit_low, crit_high, normal_text, price_minor, currency)
    values (p_establishment, btrim(p_test ->> 'name'), coalesce(nullif(p_test ->> 'kind', ''), 'numeric'), nullif(btrim(coalesce(p_test ->> 'unit', '')), ''),
      n[1], n[2], n[3], n[4], n[5], n[6], nullif(btrim(coalesce(p_test ->> 'normal_text', '')), ''),
      coalesce(nullif(p_test ->> 'price_minor', '')::bigint, 0), coalesce(nullif(p_test ->> 'currency', ''), 'HTG')::public.currency_code)
    returning * into x;
  else
    update public.lab_tests set name = btrim(p_test ->> 'name'), kind = coalesce(nullif(p_test ->> 'kind', ''), kind), unit = nullif(btrim(coalesce(p_test ->> 'unit', '')), ''),
      ref_low = n[1], ref_high = n[2], ref_low_f = n[3], ref_high_f = n[4], crit_low = n[5], crit_high = n[6],
      normal_text = nullif(btrim(coalesce(p_test ->> 'normal_text', '')), ''), price_minor = coalesce(nullif(p_test ->> 'price_minor', '')::bigint, 0),
      currency = coalesce(nullif(p_test ->> 'currency', ''), 'HTG')::public.currency_code, is_active = coalesce((p_test ->> 'is_active')::boolean, is_active), updated_at = now()
    where establishment_id = p_establishment and id = tid returning * into x;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  end if;
  perform private.audit(p_establishment, 'lab.test_saved', 'lab_test', x.id::text, jsonb_build_object('name', x.name));
  return private.lab_test_json(x);
exception
  when unique_violation then raise exception 'BN:duplicate_name' using errcode = '23505';
  when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then raise exception 'BN:lab_test_invalid' using errcode = '22023';
end $$;

-- Lis debaz (limit granmoun, inite konvansyonèl). Chak lab dwe tcheke yo ak pwòp aparèy li.
create or replace function public.seed_lab_catalog(p_establishment uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  perform private.require_write(p_establishment, 'lab.manage');
  perform private.require_clinic(p_establishment);
  insert into public.lab_tests (establishment_id, name, kind, unit, ref_low, ref_high, ref_low_f, ref_high_f, crit_low, crit_high, normal_text)
  select p_establishment, v.* from (values
    ('Hémoglobine', 'numeric', 'g/dL', 13.0, 17.0, 12.0, 15.5, 7.0, 20.0, null),
    ('Hématocrite', 'numeric', '%', 40.0, 52.0, 36.0, 46.0, 21.0, 60.0, null),
    ('Globules blancs', 'numeric', '10³/µL', 4.0, 11.0, null, null, 2.0, 30.0, null),
    ('Plaquettes', 'numeric', '10³/µL', 150.0, 400.0, null, null, 50.0, 1000.0, null),
    ('Glycémie', 'numeric', 'mg/dL', 70.0, 100.0, null, null, 40.0, 450.0, null),
    ('Créatinine', 'numeric', 'mg/dL', 0.7, 1.3, 0.6, 1.1, null, 7.0, null),
    ('Urée', 'numeric', 'mg/dL', 15.0, 45.0, null, null, null, null, null),
    ('Sodium', 'numeric', 'mEq/L', 135.0, 145.0, null, null, 120.0, 160.0, null),
    ('Potassium', 'numeric', 'mEq/L', 3.5, 5.1, null, null, 2.8, 6.2, null),
    ('Cholestérol total', 'numeric', 'mg/dL', null, 200.0, null, null, null, null, null),
    ('ALAT (SGPT)', 'numeric', 'U/L', 7.0, 56.0, null, null, null, null, null),
    ('Paludisme TDR', 'text', null, null, null, null, null, null, null, 'Négatif'),
    ('Goutte épaisse', 'text', null, null, null, null, null, null, null, 'Négatif'),
    ('VIH test rapide', 'text', null, null, null, null, null, null, null, 'Négatif'),
    ('Syphilis RPR', 'text', null, null, null, null, null, null, null, 'Non réactif'),
    ('Hépatite B (AgHBs)', 'text', null, null, null, null, null, null, null, 'Négatif'),
    ('Typhoïde (Widal)', 'text', null, null, null, null, null, null, null, 'Négatif'),
    ('Test de grossesse', 'text', null, null, null, null, null, null, null, null),
    ('Groupe sanguin et Rhésus', 'text', null, null, null, null, null, null, null, null),
    ('Bandelette urinaire', 'text', null, null, null, null, null, null, null, null)
  ) v(name, kind, unit, rl, rh, rlf, rhf, cl, ch, nt)
  where not exists (select 1 from public.lab_tests t where t.establishment_id = p_establishment and lower(btrim(t.name)) = lower(v.name));
  get diagnostics n = row_count;
  perform private.audit(p_establishment, 'lab.catalog_seeded', 'lab_test', null, jsonb_build_object('added', n));
  return n;
end $$;

-- ---------- RPC: demann ----------
create or replace function public.order_lab(p_establishment uuid, p_op uuid, p_visit uuid, p_tests uuid[], p_urgent boolean default false, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('visit', p_visit, 'tests', p_tests, 'urgent', p_urgent, 'note', p_note); done jsonb;
  x public.visits; o public.lab_orders; tt public.lab_tests; inv uuid; r bigint; yr text := to_char(private.haiti_today(), 'YYYY'); female boolean;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if coalesce(cardinality(p_tests), 0) not between 1 and 30 or cardinality(p_tests) <> (select count(distinct t) from unnest(p_tests) t) then
    raise exception 'BN:lab_invalid' using errcode = '22023';
  end if;
  x := private.visit_row(p_establishment, p_visit);
  if x.status = 'cancelled' then raise exception 'BN:visit_closed' using errcode = '22023'; end if;
  if (select count(*) from public.lab_tests where establishment_id = p_establishment and id = any(p_tests) and is_active) <> cardinality(p_tests) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  female := (select sex = 'F' from public.patients where establishment_id = p_establishment and id = x.patient_id);
  insert into public.lab_orders (establishment_id, order_no, visit_id, patient_id, ordered_by, urgent, note)
  values (p_establishment, 'L' || yr || '-' || lpad(private.next_no(p_establishment, 'lab:' || yr)::text, 6, '0'), x.id, x.patient_id, auth.uid(),
    coalesce(p_urgent, false), nullif(btrim(coalesce(p_note, '')), ''))
  returning * into o;
  for tt in select * from public.lab_tests where establishment_id = p_establishment and id = any(p_tests) loop
    insert into public.lab_order_items (establishment_id, order_id, test_id, name, kind, unit, ref_low, ref_high, crit_low, crit_high, normal_text)
    values (p_establishment, o.id, tt.id, tt.name, tt.kind, tt.unit,
      case when female and tt.ref_low_f is not null then tt.ref_low_f else tt.ref_low end,
      case when female and tt.ref_high_f is not null then tt.ref_high_f else tt.ref_high end, tt.crit_low, tt.crit_high, tt.normal_text);
    -- Fakti: tès ki gen pri ale sou fakti vizit la. shortcut: anile demann lan pa retire liy lan; kesye a anile l ak rezon.
    if tt.price_minor > 0 then
      begin
        inv := private.ensure_invoice(p_establishment, x.id);
        r := private.rate_of(p_establishment, tt.currency::text);
        insert into public.invoice_lines (establishment_id, invoice_id, label, qty, unit_minor, currency, rate, amount_htg, actor_id)
        select p_establishment, inv, left('Lab: ' || tt.name, 160), 1, tt.price_minor, tt.currency, r, private.to_htg(tt.price_minor, r), auth.uid()
        where exists (select 1 from public.invoices where establishment_id = p_establishment and id = inv and status = 'open');
      exception when others then null;
      end;
    end if;
  end loop;
  perform private.audit(p_establishment, 'lab.ordered', 'lab_order', o.id::text, jsonb_build_object('order_no', o.order_no, 'tests', cardinality(p_tests)));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'order', private.lab_order_json(o, false)));
exception
  when check_violation then raise exception 'BN:lab_invalid' using errcode = '22023';
end $$;

create or replace function public.cancel_lab_order(p_establishment uuid, p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.lab_orders;
begin
  if not (private.has_permission(p_establishment, 'clinical.write') or private.has_permission(p_establishment, 'lab.write')) then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  perform private.require_clinic(p_establishment);
  if not private.can_write(p_establishment) then raise exception 'BN:read_only' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  if exists (select 1 from public.lab_results r join public.lab_order_items i on i.establishment_id = r.establishment_id and i.id = r.item_id
             where i.establishment_id = p_establishment and i.order_id = p_id) then
    raise exception 'BN:lab_has_results' using errcode = '22023';
  end if;
  update public.lab_orders set status = 'cancelled', cancel_reason = btrim(p_reason), updated_at = now()
  where establishment_id = p_establishment and id = p_id and status in ('ordered','in_progress') returning * into o;
  if not found then raise exception 'BN:lab_state' using errcode = '22023'; end if;
  perform private.audit(p_establishment, 'lab.cancelled', 'lab_order', o.id::text, jsonb_build_object('reason', btrim(p_reason)));
  return private.lab_order_json(o, false);
end $$;

-- Teknisyen: demann ouvè yo (ijan an premye) oswa sa ki fini jodi a
create or replace function public.lab_worklist(p_establishment uuid, p_done boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'lab.write');
  return coalesce((select jsonb_agg(private.lab_order_json(o, true) order by o.urgent desc, o.created_at)
    from public.lab_orders o where o.establishment_id = p_establishment
      and case when p_done then o.status = 'done' and o.updated_at > now() - interval '24 hours'
               else o.status in ('ordered','in_progress') end), '[]');
end $$;

-- Antre (oswa korije) rezilta yon tès. Drapo a kalkile isit la.
create or replace function public.record_lab_result(p_establishment uuid, p_op uuid, p_item uuid, p_value text, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('item', p_item, 'value', p_value, 'reason', p_reason); done jsonb;
  i public.lab_order_items; o public.lab_orders; prev bigint; num numeric; txt text := nullif(btrim(coalesce(p_value, '')), ''); f text;
begin
  perform private.require_write(p_establishment, 'lab.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  select * into i from public.lab_order_items where establishment_id = p_establishment and id = p_item;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  select * into o from public.lab_orders where establishment_id = p_establishment and id = i.order_id for update;
  if o.status = 'cancelled' then raise exception 'BN:lab_state' using errcode = '22023'; end if;
  if txt is null then raise exception 'BN:lab_value' using errcode = '22023'; end if;
  if i.kind = 'numeric' then
    begin num := replace(txt, ',', '.')::numeric; txt := null;
    exception when others then raise exception 'BN:lab_value' using errcode = '22023'; end;
  end if;
  select max(id) into prev from public.lab_results where establishment_id = p_establishment and item_id = i.id;
  if prev is not null and length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  f := private.lab_flag(i, num, txt);
  insert into public.lab_results (establishment_id, item_id, value_num, value_text, flag, corrects, reason, recorded_by)
  values (p_establishment, i.id, num, txt, f, prev, case when prev is not null then btrim(p_reason) end, auth.uid());
  update public.lab_orders set status = case when exists (select 1 from public.lab_order_items x where x.establishment_id = p_establishment and x.order_id = o.id
      and not exists (select 1 from public.lab_results r where r.establishment_id = p_establishment and r.item_id = x.id)) then 'in_progress' else 'done' end,
    updated_at = now()
  where establishment_id = p_establishment and id = o.id and status <> 'done' returning * into o;
  select * into o from public.lab_orders where establishment_id = p_establishment and id = i.order_id;
  perform private.audit(p_establishment, case when prev is null then 'lab.resulted' else 'lab.corrected' end, 'lab_order', o.id::text,
    jsonb_build_object('test', i.name, 'flag', f));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'flag', f, 'order', private.lab_order_json(o, true)));
exception
  when check_violation or numeric_value_out_of_range then raise exception 'BN:lab_value' using errcode = '22023';
end $$;

-- Rezilta lab yon pasyan (doktè/enfimyè). Chak lekti ekri nan jounal la.
create or replace function public.patient_labs(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'clinical.view');
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, p_patient, auth.uid(), 'clinical');
  return coalesce((select jsonb_agg(private.lab_order_json(o, false) order by o.created_at desc)
    from (select * from public.lab_orders where establishment_id = p_establishment and patient_id = p_patient order by created_at desc limit 100) o), '[]');
end $$;

-- ---------- Dwa ----------
revoke all on function private.lab_order_guard(), private.lab_flag(public.lab_order_items, numeric, text), private.lab_test_json(public.lab_tests),
  private.lab_order_json(public.lab_orders, boolean) from public, anon;
revoke all on function public.lab_catalog(uuid), public.save_lab_test(uuid, jsonb), public.seed_lab_catalog(uuid),
  public.order_lab(uuid, uuid, uuid, uuid[], boolean, text), public.cancel_lab_order(uuid, uuid, text), public.lab_worklist(uuid, boolean),
  public.record_lab_result(uuid, uuid, uuid, text, text), public.patient_labs(uuid, uuid) from public, anon;
grant execute on function public.lab_catalog(uuid), public.save_lab_test(uuid, jsonb), public.seed_lab_catalog(uuid),
  public.order_lab(uuid, uuid, uuid, uuid[], boolean, text), public.cancel_lab_order(uuid, uuid, text), public.lab_worklist(uuid, boolean),
  public.record_lab_result(uuid, uuid, uuid, text, text), public.patient_labs(uuid, uuid) to authenticated;

-- ===== migrations/0023_clinic_referrals_docs.sql =====
-- BN Klinik, faz S6c: referans (fiche de référence / contre-référence) ak dokiman medikal.
-- Règ yo (plan 2026-12-09):
--   * Yon referans pa chanje apre l fèt. Li fèmen yon sèl fwa: "fini" (ak repons lòt sant lan) oswa "anile" (ak rezon).
--   * Dokiman yo (PDF, foto) nan yon bucket prive. Yo pa janm efase: yo retire ak yon rezon, fichye a rete (dosye medikal).
--   * Sèlman moun ki gen clinical.view wè yo; chak ouvèti ekri nan jounal aksè a.
--   * Swivi a se yon randevou (0017): pa gen tablo anplis.

alter table public.patient_access_log drop constraint if exists patient_access_log_action_check;
alter table public.patient_access_log add constraint patient_access_log_action_check check (action in ('view','create','update','clinical','rx','document'));

-- ---------- Tablo ----------
create table if not exists public.referrals (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  ref_no text not null,
  visit_id uuid not null,
  patient_id uuid not null,
  to_facility text not null check (length(btrim(to_facility)) between 2 and 160),
  to_service text check (length(to_service) <= 120),
  urgency text not null default 'routine' check (urgency in ('routine','urgent','emergency')),
  reason text not null check (length(btrim(reason)) between 3 and 500),
  summary text check (length(summary) <= 2000),          -- rezime klinik: sa yo jwenn, sa yo bay deja
  status text not null default 'open' check (status in ('open','completed','cancelled')),
  outcome text check (length(outcome) <= 1000),          -- repons lòt sant lan (kontre-referans) oswa rezon anilasyon
  created_by uuid not null,
  created_at timestamptz not null default now(),
  closed_by uuid,
  closed_at timestamptz,
  primary key (establishment_id, id),
  unique (establishment_id, ref_no),
  check (status = 'open' or length(btrim(coalesce(outcome, ''))) >= 3),
  foreign key (establishment_id, visit_id) references public.visits (establishment_id, id) on delete restrict,
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict
);
create index if not exists referrals_patient on public.referrals (establishment_id, patient_id, created_at desc);
create index if not exists referrals_open on public.referrals (establishment_id, created_at) where status = 'open';

create table if not exists public.patient_documents (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  patient_id uuid not null,
  visit_id uuid,
  kind text not null default 'other' check (kind in ('lab_report','imaging','letter','consent','other')),
  title text not null check (length(btrim(title)) between 2 and 120),
  path text not null unique check (length(path) <= 300),
  mime text not null check (mime in ('application/pdf','image/jpeg','image/png','image/webp')),
  size_bytes int not null check (size_bytes between 1 and 10485760),
  is_active boolean not null default true,
  removed_reason text check (length(removed_reason) <= 300),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  removed_by uuid,
  removed_at timestamptz,
  primary key (establishment_id, id),
  check (is_active or length(btrim(coalesce(removed_reason, ''))) >= 3),
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict,
  foreign key (establishment_id, visit_id) references public.visits (establishment_id, id) on delete restrict
);
create index if not exists patient_documents_patient on public.patient_documents (establishment_id, patient_id, created_at desc);

-- Referans: sèl chanjman posib se fèmen l (ouvè → fini/anile)
create or replace function private.referral_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or old.status <> 'open'
     or (new.ref_no, new.visit_id, new.patient_id, new.to_facility, new.to_service, new.urgency, new.reason, new.summary, new.created_by, new.created_at)
        is distinct from (old.ref_no, old.visit_id, old.patient_id, old.to_facility, old.to_service, old.urgency, old.reason, old.summary, old.created_by, old.created_at) then
    raise exception 'BN:append_only' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists referrals_guard on public.referrals;
create trigger referrals_guard before update or delete on public.referrals for each row execute function private.referral_guard();
-- Dokiman: sèl chanjman posib se retire l (aktif → retire)
create or replace function private.document_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or not old.is_active or new.is_active
     or (new.patient_id, new.visit_id, new.kind, new.title, new.path, new.mime, new.size_bytes, new.created_by, new.created_at)
        is distinct from (old.patient_id, old.visit_id, old.kind, old.title, old.path, old.mime, old.size_bytes, old.created_by, old.created_at) then
    raise exception 'BN:append_only' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists patient_documents_guard on public.patient_documents;
create trigger patient_documents_guard before update or delete on public.patient_documents for each row execute function private.document_guard();

revoke all on public.referrals, public.patient_documents from public, anon, authenticated;
alter table public.referrals enable row level security;
alter table public.patient_documents enable row level security;

create or replace function private.referral_json(r public.referrals) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'ref_no', r.ref_no, 'visit_id', r.visit_id, 'patient_id', r.patient_id, 'to_facility', r.to_facility,
    'to_service', r.to_service, 'urgency', r.urgency, 'reason', r.reason, 'summary', r.summary, 'status', r.status, 'outcome', r.outcome,
    'at', r.created_at, 'closed_at', r.closed_at, 'by', (select u.email from auth.users u where u.id = r.created_by));
$$;
create or replace function private.document_json(d public.patient_documents) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'visit_id', d.visit_id, 'kind', d.kind, 'title', d.title, 'mime', d.mime, 'size', d.size_bytes,
    'is_active', d.is_active, 'removed_reason', d.removed_reason, 'at', d.created_at, 'by', (select u.email from auth.users u where u.id = d.created_by));
$$;

-- ---------- RPC: referans ----------
create or replace function public.create_referral(p_establishment uuid, p_op uuid, p_visit uuid, p_ref jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('visit', p_visit, 'ref', p_ref); done jsonb; x public.visits; r public.referrals;
  yr text := to_char(private.haiti_today(), 'YYYY');
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  x := private.visit_row(p_establishment, p_visit);
  if x.status = 'cancelled' then raise exception 'BN:visit_closed' using errcode = '22023'; end if;
  insert into public.referrals (establishment_id, ref_no, visit_id, patient_id, to_facility, to_service, urgency, reason, summary, created_by)
  values (p_establishment, 'R' || yr || '-' || lpad(private.next_no(p_establishment, 'ref:' || yr)::text, 6, '0'), x.id, x.patient_id,
    btrim(p_ref ->> 'to_facility'), nullif(btrim(coalesce(p_ref ->> 'to_service', '')), ''), coalesce(nullif(p_ref ->> 'urgency', ''), 'routine'),
    btrim(p_ref ->> 'reason'), nullif(btrim(coalesce(p_ref ->> 'summary', '')), ''), auth.uid())
  returning * into r;
  perform private.audit(p_establishment, 'referral.created', 'patient', x.patient_id::text, jsonb_build_object('ref_no', r.ref_no, 'urgency', r.urgency));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'referral', private.referral_json(r)));
exception
  when check_violation or not_null_violation then raise exception 'BN:referral_invalid' using errcode = '22023';
end $$;

create or replace function public.close_referral(p_establishment uuid, p_id uuid, p_status text, p_outcome text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.referrals;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  if p_status not in ('completed','cancelled') then raise exception 'BN:referral_invalid' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_outcome, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  update public.referrals set status = p_status, outcome = btrim(p_outcome), closed_by = auth.uid(), closed_at = now()
  where establishment_id = p_establishment and id = p_id and status = 'open' returning * into r;
  if not found then raise exception 'BN:referral_state' using errcode = '22023'; end if;
  perform private.audit(p_establishment, 'referral.' || p_status, 'patient', r.patient_id::text, jsonb_build_object('ref_no', r.ref_no));
  return private.referral_json(r);
exception
  when check_violation then raise exception 'BN:referral_invalid' using errcode = '22023';
end $$;

-- ---------- RPC: dokiman ----------
-- Kliyan an voye fichye a nan bucket patient-docs (chemen: etablisman/pasyan/non), epi li anrejistre l isit la.
create or replace function public.add_document(p_establishment uuid, p_op uuid, p_patient uuid, p_visit uuid, p_doc jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('patient', p_patient, 'visit', p_visit, 'doc', p_doc); done jsonb; d public.patient_documents;
  pth text := p_doc ->> 'path'; ok boolean;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if pth is null or pth not like p_establishment::text || '/' || p_patient::text || '/%' or pth like '%..%' then
    raise exception 'BN:document_invalid' using errcode = '22023';
  end if;
  if to_regclass('storage.objects') is not null then
    execute 'select exists (select 1 from storage.objects where bucket_id = ''patient-docs'' and name = $1)' into ok using pth;
    if not ok then raise exception 'BN:document_missing' using errcode = '22023'; end if;
  end if;
  if p_visit is not null and not exists (select 1 from public.visits where establishment_id = p_establishment and id = p_visit and patient_id = p_patient) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  insert into public.patient_documents (establishment_id, patient_id, visit_id, kind, title, path, mime, size_bytes, created_by)
  values (p_establishment, p_patient, p_visit, coalesce(nullif(p_doc ->> 'kind', ''), 'other'), btrim(p_doc ->> 'title'), pth,
    p_doc ->> 'mime', (p_doc ->> 'size')::int, auth.uid())
  returning * into d;
  perform private.audit(p_establishment, 'document.added', 'patient', p_patient::text, jsonb_build_object('kind', d.kind));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'document', private.document_json(d)));
exception
  when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then raise exception 'BN:document_invalid' using errcode = '22023';
  when unique_violation then raise exception 'BN:document_invalid' using errcode = '23505';
  when foreign_key_violation then raise exception 'BN:not_found' using errcode = 'P0002';
end $$;

create or replace function public.remove_document(p_establishment uuid, p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.patient_documents;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  update public.patient_documents set is_active = false, removed_reason = btrim(p_reason), removed_by = auth.uid(), removed_at = now()
  where establishment_id = p_establishment and id = p_id and is_active returning * into d;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.audit(p_establishment, 'document.removed', 'patient', d.patient_id::text, jsonb_build_object('reason', btrim(p_reason)));
  return private.document_json(d);
end $$;

-- Bay chemen fichye a pou kliyan an siyen yon URL 10 minit. shortcut: bucket la kite moun ki gen clinical.view siyen dirèkteman;
-- jounal la konte ouvèti ki pase nan app la. Pou yon kontwòl total, mete siyen an nan yon Edge Function.
create or replace function public.open_document(p_establishment uuid, p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare d public.patient_documents;
begin
  perform private.require_perm(p_establishment, 'clinical.view');
  select * into d from public.patient_documents where establishment_id = p_establishment and id = p_id;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, d.patient_id, auth.uid(), 'document');
  return d.path;
end $$;

-- Referans + dokiman yon pasyan (doktè/enfimyè). Chak lekti ekri nan jounal la.
create or replace function public.patient_records(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'clinical.view');
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, p_patient, auth.uid(), 'clinical');
  return jsonb_build_object(
    'referrals', coalesce((select jsonb_agg(private.referral_json(r) order by r.created_at desc) from public.referrals r
      where r.establishment_id = p_establishment and r.patient_id = p_patient), '[]'),
    'documents', coalesce((select jsonb_agg(private.document_json(d) order by d.is_active desc, d.created_at desc) from public.patient_documents d
      where d.establishment_id = p_establishment and d.patient_id = p_patient), '[]'));
end $$;

-- ---------- Storage: bucket prive patient-docs ----------
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('patient-docs', 'patient-docs', false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
    execute 'drop policy if exists bn_pdoc_insert on storage.objects';
    execute 'drop policy if exists bn_pdoc_read on storage.objects';
    execute $p$create policy bn_pdoc_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'patient-docs' and (storage.foldername(name))[1] in
        (select unnest(private.my_establishments('clinical.write'))::text))$p$;
    execute $p$create policy bn_pdoc_read on storage.objects for select to authenticated
      using (bucket_id = 'patient-docs' and (storage.foldername(name))[1] in
        (select unnest(private.my_establishments('clinical.view'))::text))$p$;
  end if;
end $$;

-- ---------- Dwa ----------
revoke all on function private.referral_guard(), private.document_guard(), private.referral_json(public.referrals),
  private.document_json(public.patient_documents) from public, anon;
revoke all on function public.create_referral(uuid, uuid, uuid, jsonb), public.close_referral(uuid, uuid, text, text),
  public.add_document(uuid, uuid, uuid, uuid, jsonb), public.remove_document(uuid, uuid, text), public.open_document(uuid, uuid),
  public.patient_records(uuid, uuid) from public, anon;
grant execute on function public.create_referral(uuid, uuid, uuid, jsonb), public.close_referral(uuid, uuid, text, text),
  public.add_document(uuid, uuid, uuid, uuid, jsonb), public.remove_document(uuid, uuid, text), public.open_document(uuid, uuid),
  public.patient_records(uuid, uuid) to authenticated;

-- ===== migrations/0024_laboratory_kind.sql =====
-- BN Santé, faz S7: kalite etablisman "Laboratwa" (lab endepandan).
-- Li reitilize motè klinik la: pasyan (0015), vizit + fakti otomatik (0017, 0019), laboratwa (0022).
-- Règ yo (plan 2026-12-09):
--   * Pasyan an vini ak yon papye doktè deyò: resepsyon oswa teknisyen kreye demann lan (lab_walk_in), ak non preskriptè a.
--   * Chak demann gen pwòp vizit li (fèmen touswit) pou fakti a mache menm jan ak klinik la.
--   * Teknisyen an wè rezilta pasyan an pou l enprime rapò a; li pa wè dosye medikal klinik (pa gen nan yon lab).
--   * Aplikasyon an se yon zouti jesyon: validasyon rezilta yo rete responsablite pèsonèl lab la.

-- ---------- Kalite, wòl, plan ----------
create or replace function private.role_fits(k public.establishment_kind, r public.member_role) returns boolean
language sql immutable set search_path = '' as $$
  select case k
    when 'pharmacy' then r::text in ('owner','manager','pharmacist','cashier','stock','purchaser')
    when 'clinic'   then r::text in ('owner','manager','doctor','nurse','receptionist','cashier','lab_tech','pharmacist','stock','purchaser')
    when 'laboratory' then r::text in ('owner','manager','lab_tech','receptionist','cashier')
    else r::text in ('owner','manager') end;
$$;

-- Motè klinik la (pasyan, fakti, lab) mache pou yon lab tou. Fonksyon medikal yo (triyaj, nòt, òdonans)
-- rete pwoteje pa dwa yo: pa gen wòl lab ki genyen clinical.write ni vitals.write.
create or replace function private.require_clinic(p uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.establishments where id = p and kind in ('clinic','laboratory')) then
    raise exception 'BN:not_clinic' using errcode = '22023';
  end if;
end $$;
-- Yon lab pa ka make pwopriyetè/manadjè "klinisyen" (sa ta ba yo dwa doktè)
create or replace function public.set_clinician(p_establishment uuid, p_user uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.member_role;
begin
  perform private.require_write(p_establishment, 'members.manage');
  if not exists (select 1 from public.establishments where id = p_establishment and kind = 'clinic') then
    raise exception 'BN:not_clinic' using errcode = '22023';
  end if;
  select role into r from public.memberships where establishment_id = p_establishment and user_id = p_user and is_active;
  if r is null then raise exception 'Anplwaye sa a pa nan ekip la' using errcode = 'P0002'; end if;
  if r not in ('owner','manager') then raise exception 'Sèlman pwopriyetè oswa manadjè (lòt wòl yo gen pèmisyon pa yo deja)' using errcode = '22023'; end if;
  update public.memberships set is_clinician = p_on where establishment_id = p_establishment and user_id = p_user;
  perform private.audit(p_establishment, 'member.clinician', 'membership', p_user::text, jsonb_build_object('on', p_on));
end $$;

insert into public.plans (code, name, kind, tier, prices, max_members, features, is_active) values
 ('laboratory-free','Free','laboratory','free','{}',3,'{"offline":false,"multi_branch":false}',true),
 ('laboratory-basic','Basic','laboratory','basic','{"HTG":{"month":75000}}',6,'{"offline":true,"multi_branch":false}',true),
 ('laboratory-pro','Pro','laboratory','pro','{"HTG":{"month":150000}}',12,'{"offline":true,"multi_branch":false}',true),
 ('laboratory-plus','Plus','laboratory','plus','{"HTG":{"month":250000}}',25,'{"offline":true,"multi_branch":true}',true),
 ('laboratory-custom','Antrepriz','laboratory','custom','{}',null,'{}',true)
on conflict (code) do nothing;

create or replace function public.create_establishment(p_name text, p_city_id bigint, p_locality text default null,
  p_kind public.establishment_kind default 'pharmacy') returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_user(); pid uuid; n int;
begin
  -- Kalite ki poko pare yo parèt "Byento" nan app la; sèvè a refize yo tou.
  if p_kind not in ('pharmacy','clinic','laboratory') then raise exception 'Kalite etablisman sa a poko disponib' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  select count(*) into n from public.establishments where created_by = u;
  if n >= 5 then raise exception 'Limit kantite etablisman rive' using errcode = 'P0001'; end if;
  insert into public.establishments (name, city_id, locality, created_by, kind, trial_ends_at)
  values (btrim(p_name), p_city_id, nullif(btrim(p_locality), ''), u, p_kind,
          case when n = 0 then now() + interval '15 days' else now() end)
  returning id into pid;
  insert into public.memberships (establishment_id, user_id, role) values (pid, u, 'owner');
  insert into public.branches (establishment_id, name) values (pid, 'Prensipal');
  perform private.audit(pid, 'establishment.created', 'establishment', pid::text, jsonb_build_object('kind', p_kind));
  return pid;
end $$;

-- lab.order: kreye yon demann pou yon pasyan ki vini dirèkteman nan lab la (sèlman nan kalite "laboratwa")
insert into public.role_permissions (role, permission)
select r.role::public.member_role, p from (values ('receptionist', 'lab.order'), ('lab_tech', 'lab.order')) r(role, list), unnest(string_to_array(r.list, ',')) p
on conflict do nothing;

-- ---------- Preskriptè deyò ----------
alter table public.lab_orders add column if not exists prescriber_name text check (length(prescriber_name) <= 120);

create or replace function private.lab_order_json(o public.lab_orders, with_patient boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'order_no', o.order_no, 'visit_id', o.visit_id, 'patient_id', o.patient_id, 'urgent', o.urgent,
    'note', o.note, 'status', o.status, 'cancel_reason', o.cancel_reason, 'at', o.created_at, 'prescriber_name', o.prescriber_name,
    'by', (select u.email from auth.users u where u.id = o.ordered_by),
    'patient', case when with_patient then (select private.patient_json(pt) from public.patients pt where pt.establishment_id = o.establishment_id and pt.id = o.patient_id) end,
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'kind', i.kind, 'unit', i.unit, 'ref_low', i.ref_low,
        'ref_high', i.ref_high, 'crit_low', i.crit_low, 'crit_high', i.crit_high, 'normal_text', i.normal_text,
        'result', (select jsonb_build_object('id', r.id, 'value_num', r.value_num, 'value_text', r.value_text, 'flag', r.flag, 'at', r.at,
            'corrected', r.corrects is not null, 'reason', r.reason, 'by', (select u.email from auth.users u where u.id = r.recorded_by))
          from public.lab_results r where r.establishment_id = i.establishment_id and r.item_id = i.id order by r.id desc limit 1))
        order by i.name)
      from public.lab_order_items i where i.establishment_id = o.establishment_id and i.order_id = o.id), '[]'));
$$;

-- Kè demann lan (menm pou klinik ak lab): atik yo ak limit pasyan an, epi liy fakti pou tès ki gen pri
create or replace function private.place_lab_order(p uuid, x public.visits, p_tests uuid[], p_urgent boolean, p_note text, p_prescriber text)
returns public.lab_orders language plpgsql security definer set search_path = '' as $$
declare o public.lab_orders; tt public.lab_tests; inv uuid; r bigint; yr text := to_char(private.haiti_today(), 'YYYY'); female boolean;
begin
  if coalesce(cardinality(p_tests), 0) not between 1 and 30 or cardinality(p_tests) <> (select count(distinct t) from unnest(p_tests) t) then
    raise exception 'BN:lab_invalid' using errcode = '22023';
  end if;
  if (select count(*) from public.lab_tests where establishment_id = p and id = any(p_tests) and is_active) <> cardinality(p_tests) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  female := (select sex = 'F' from public.patients where establishment_id = p and id = x.patient_id);
  insert into public.lab_orders (establishment_id, order_no, visit_id, patient_id, ordered_by, urgent, note, prescriber_name)
  values (p, 'L' || yr || '-' || lpad(private.next_no(p, 'lab:' || yr)::text, 6, '0'), x.id, x.patient_id, auth.uid(),
    coalesce(p_urgent, false), nullif(btrim(coalesce(p_note, '')), ''), nullif(btrim(coalesce(p_prescriber, '')), ''))
  returning * into o;
  for tt in select * from public.lab_tests where establishment_id = p and id = any(p_tests) loop
    insert into public.lab_order_items (establishment_id, order_id, test_id, name, kind, unit, ref_low, ref_high, crit_low, crit_high, normal_text)
    values (p, o.id, tt.id, tt.name, tt.kind, tt.unit,
      case when female and tt.ref_low_f is not null then tt.ref_low_f else tt.ref_low end,
      case when female and tt.ref_high_f is not null then tt.ref_high_f else tt.ref_high end, tt.crit_low, tt.crit_high, tt.normal_text);
    -- Fakti: tès ki gen pri ale sou fakti vizit la. shortcut: anile demann lan pa retire liy lan; kesye a anile l ak rezon.
    if tt.price_minor > 0 then
      begin
        inv := private.ensure_invoice(p, x.id);
        r := private.rate_of(p, tt.currency::text);
        insert into public.invoice_lines (establishment_id, invoice_id, label, qty, unit_minor, currency, rate, amount_htg, actor_id)
        select p, inv, left('Lab: ' || tt.name, 160), 1, tt.price_minor, tt.currency, r, private.to_htg(tt.price_minor, r), auth.uid()
        where exists (select 1 from public.invoices where establishment_id = p and id = inv and status = 'open');
      exception when others then null;
      end;
    end if;
  end loop;
  perform private.audit(p, 'lab.ordered', 'lab_order', o.id::text, jsonb_build_object('order_no', o.order_no, 'tests', cardinality(p_tests)));
  return o;
exception
  when check_violation then raise exception 'BN:lab_invalid' using errcode = '22023';
end $$;

create or replace function public.order_lab(p_establishment uuid, p_op uuid, p_visit uuid, p_tests uuid[], p_urgent boolean default false, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('visit', p_visit, 'tests', p_tests, 'urgent', p_urgent, 'note', p_note); done jsonb; x public.visits; o public.lab_orders;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  x := private.visit_row(p_establishment, p_visit);
  if x.status = 'cancelled' then raise exception 'BN:visit_closed' using errcode = '22023'; end if;
  o := private.place_lab_order(p_establishment, x, p_tests, p_urgent, p_note, null);
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'order', private.lab_order_json(o, false)));
end $$;

-- Pasyan ki vini dirèkteman nan lab la: yon vizit fèmen + demann lan + fakti, nan yon sèl operasyon
create or replace function public.lab_walk_in(p_establishment uuid, p_op uuid, p_patient uuid, p_tests uuid[], p_urgent boolean default false,
  p_note text default null, p_prescriber text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('patient', p_patient, 'tests', p_tests, 'urgent', p_urgent, 'note', p_note, 'prescriber', p_prescriber);
  done jsonb; x public.visits; o public.lab_orders; today date := private.haiti_today();
begin
  if not (private.has_permission(p_establishment, 'lab.order') or private.has_permission(p_establishment, 'lab.manage')) then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  if not private.can_write(p_establishment) then raise exception 'BN:read_only' using errcode = '42501'; end if;
  if not exists (select 1 from public.establishments where id = p_establishment and kind = 'laboratory') then
    raise exception 'BN:not_laboratory' using errcode = '22023';
  end if;
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient and is_active) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  insert into public.visits (establishment_id, patient_id, visit_date, ticket_no, created_by, reason)
  values (p_establishment, p_patient, today, private.next_no(p_establishment, 'ticket:' || today)::int, auth.uid(), 'Laboratoire')
  returning * into x;
  o := private.place_lab_order(p_establishment, x, p_tests, p_urgent, p_note, p_prescriber);
  update public.visits set status = 'done', started_at = now(), ended_at = now(), updated_at = now()
  where establishment_id = p_establishment and id = x.id;
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'order', private.lab_order_json(o, true)));
end $$;

-- Rezilta yon pasyan: doktè/enfimyè (klinik), oswa ekip lab la (lab endepandan) pou enprime rapò a
create or replace function public.patient_labs(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not (private.has_permission(p_establishment, 'clinical.view')
      or (exists (select 1 from public.establishments where id = p_establishment and kind = 'laboratory')
          and (private.has_permission(p_establishment, 'lab.order') or private.has_permission(p_establishment, 'lab.manage')))) then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, p_patient, auth.uid(), 'clinical');
  return coalesce((select jsonb_agg(private.lab_order_json(o, false) order by o.created_at desc)
    from (select * from public.lab_orders where establishment_id = p_establishment and patient_id = p_patient order by created_at desc limit 100) o), '[]');
end $$;

revoke all on function private.place_lab_order(uuid, public.visits, uuid[], boolean, text, text) from public, anon, authenticated;
revoke all on function public.lab_walk_in(uuid, uuid, uuid, uuid[], boolean, text, text) from public, anon;
grant execute on function public.lab_walk_in(uuid, uuid, uuid, uuid[], boolean, text, text) to authenticated;

-- Nan yon lab endepandan, pwopriyetè/manadjè a souvan se biyolojis la: li jwenn dwa teknisyen an (lab.write...).
-- Nan yon klinik sa pa chanje: pwopriyetè a wè done medikal sèlman si li make "klinisyen".
create or replace function private.has_permission(p uuid, perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.session_ok() and exists (select 1 from public.memberships m
    join public.role_permissions rp on rp.permission = perm
      and (rp.role = m.role or (m.is_clinician and m.role in ('owner','manager') and rp.role = 'doctor')
        or (m.role in ('owner','manager') and rp.role = 'lab_tech'
            and exists (select 1 from public.establishments e where e.id = m.establishment_id and e.kind = 'laboratory')))
    where m.establishment_id = p and m.user_id = (select auth.uid()) and m.is_active);
$$;

-- ===== migrations/0025_vaccination_health_center.sql =====
-- BN Santé, faz S8: dispansè + sant sante, vaksinasyon, rapò chak mwa (ICD-10 + doz vaksen).
-- Règ yo (plan 2026-12-09, apwouve pa itilizatè a):
--   * Dispansè ak sant sante reitilize tout motè klinik la (pasyan, fil, triyaj, nòt, òdonans, lab, referans, kès).
--   * Katalòg vaksen an se pou chak etablisman, li modifyab, li kòmanse VID: kalandriye PEV MSPP a dwe soti nan
--     dokiman ofisyèl la (kat vaksinasyon), pa nan yon kalandriye etranje (CDC). Nou pa devine laj yon vaksen.
--   * Chak liy katalòg la se yon doz nan yon seri (egz: "Penta", doz 2): laj rekòmande, laj minimòm, entèval minimòm.
--   * Yon doz bay pa janm chanje ni efase: yon erè anile ak yon rezon (vaccination_voids). Yon doz twò bonè
--     (anba laj minimòm oswa entèval minimòm) refize sof si klinisyen an bay yon rezon: se li ki deside.
--   * Doz ki bay lòt kote (sou kat pasyan an) anrejistre san lo, pou kalandriye a kòrèk.
--   * Rapò a se kantite sèlman (pa gen non): pou rekopye nan sistèm MSPP a (DHIS2). Nou pa voye anyen otomatikman.

-- ---------- Kalite etablisman ----------
create or replace function private.role_fits(k public.establishment_kind, r public.member_role) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when k = 'pharmacy' then r::text in ('owner','manager','pharmacist','cashier','stock','purchaser')
    when k in ('clinic','dispensary','health_center') then r::text in ('owner','manager','doctor','nurse','receptionist','cashier','lab_tech','pharmacist','stock','purchaser')
    when k = 'laboratory' then r::text in ('owner','manager','lab_tech','receptionist','cashier')
    else r::text in ('owner','manager') end;
$$;

create or replace function private.require_clinic(p uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.establishments where id = p and kind in ('clinic','laboratory','dispensary','health_center')) then
    raise exception 'BN:not_clinic' using errcode = '22023';
  end if;
end $$;

-- Swen (pa lab): kote vaksinasyon ak dosye medikal konplè yo egziste
create or replace function private.require_care(p uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.establishments where id = p and kind in ('clinic','dispensary','health_center')) then
    raise exception 'BN:not_clinic' using errcode = '22023';
  end if;
end $$;

create or replace function public.set_clinician(p_establishment uuid, p_user uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.member_role;
begin
  perform private.require_write(p_establishment, 'members.manage');
  perform private.require_care(p_establishment);
  select role into r from public.memberships where establishment_id = p_establishment and user_id = p_user and is_active;
  if r is null then raise exception 'Anplwaye sa a pa nan ekip la' using errcode = 'P0002'; end if;
  if r not in ('owner','manager') then raise exception 'Sèlman pwopriyetè oswa manadjè (lòt wòl yo gen pèmisyon pa yo deja)' using errcode = '22023'; end if;
  update public.memberships set is_clinician = p_on where establishment_id = p_establishment and user_id = p_user;
  perform private.audit(p_establishment, 'member.clinician', 'membership', p_user::text, jsonb_build_object('on', p_on));
end $$;

-- Pri yo = menm ak klinik la pou kounye a (admin nan ka chanje yo)
insert into public.plans (code, name, kind, tier, prices, max_members, features, is_active) values
 ('dispensary-free','Free','dispensary','free','{}',5,'{"offline":false,"multi_branch":false}',true),
 ('dispensary-basic','Basic','dispensary','basic','{"HTG":{"month":100000}}',10,'{"offline":true,"multi_branch":false}',true),
 ('dispensary-pro','Pro','dispensary','pro','{"HTG":{"month":200000}}',25,'{"offline":true,"multi_branch":false}',true),
 ('dispensary-plus','Plus','dispensary','plus','{"HTG":{"month":350000}}',50,'{"offline":true,"multi_branch":true}',true),
 ('dispensary-custom','Antrepriz','dispensary','custom','{}',null,'{}',true),
 ('health_center-free','Free','health_center','free','{}',5,'{"offline":false,"multi_branch":false}',true),
 ('health_center-basic','Basic','health_center','basic','{"HTG":{"month":100000}}',10,'{"offline":true,"multi_branch":false}',true),
 ('health_center-pro','Pro','health_center','pro','{"HTG":{"month":200000}}',25,'{"offline":true,"multi_branch":false}',true),
 ('health_center-plus','Plus','health_center','plus','{"HTG":{"month":350000}}',50,'{"offline":true,"multi_branch":true}',true),
 ('health_center-custom','Antrepriz','health_center','custom','{}',null,'{}',true)
on conflict (code) do nothing;

create or replace function public.create_establishment(p_name text, p_city_id bigint, p_locality text default null,
  p_kind public.establishment_kind default 'pharmacy') returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_user(); pid uuid; n int;
begin
  -- Lopital la poko pare: li parèt "Byento" nan app la; sèvè a refize l tou.
  if p_kind not in ('pharmacy','clinic','laboratory','dispensary','health_center') then raise exception 'Kalite etablisman sa a poko disponib' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  select count(*) into n from public.establishments where created_by = u;
  if n >= 5 then raise exception 'Limit kantite etablisman rive' using errcode = 'P0001'; end if;
  insert into public.establishments (name, city_id, locality, created_by, kind, trial_ends_at)
  values (btrim(p_name), p_city_id, nullif(btrim(p_locality), ''), u, p_kind,
          case when n = 0 then now() + interval '15 days' else now() end)
  returning id into pid;
  insert into public.memberships (establishment_id, user_id, role) values (pid, u, 'owner');
  insert into public.branches (establishment_id, name) values (pid, 'Prensipal');
  perform private.audit(pid, 'establishment.created', 'establishment', pid::text, jsonb_build_object('kind', p_kind));
  return pid;
end $$;

-- ---------- Dwa ----------
insert into public.role_permissions (role, permission)
select r.role::public.member_role, p from (values
 ('owner',        'vaccine.manage,report.health'),
 ('manager',      'vaccine.manage,report.health'),
 ('doctor',       'vaccine.view,vaccine.give,report.health'),
 ('nurse',        'vaccine.view,vaccine.give'),
 ('receptionist', 'vaccine.view')
) r(role, list), unnest(string_to_array(r.list, ',')) p
on conflict do nothing;

-- ---------- Tablo ----------
create table if not exists public.vaccines (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  series text not null check (length(btrim(series)) between 2 and 40),   -- egz: "Penta", "VPO", "RR"
  dose_no smallint not null check (dose_no between 0 and 10),             -- 0 = doz nesans
  target text not null default 'child' check (target in ('child','pregnant','other')),
  age_days int check (age_days between 0 and 36500),                      -- laj rekòmande (timoun)
  min_age_days int check (min_age_days between 0 and 36500),
  min_interval_days int check (min_interval_days between 0 and 3650),     -- apre doz anvan an nan menm seri a
  max_age_days int check (max_age_days between 0 and 36500),              -- apre laj sa a, pa bay li ankò
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (establishment_id, id),
  check (target <> 'child' or age_days is not null),
  check (min_age_days is null or age_days is null or min_age_days <= age_days),
  check (max_age_days is null or age_days is null or max_age_days >= age_days)
);
create unique index if not exists vaccines_dose on public.vaccines (establishment_id, lower(btrim(series)), dose_no);

create table if not exists public.vaccinations (
  id bigint generated always as identity primary key,
  establishment_id uuid not null,
  patient_id uuid not null,
  vaccine_id uuid not null,
  visit_id uuid,
  given_on date not null,
  elsewhere boolean not null default false,          -- bay lòt kote (rekopye sou kat la)
  lot text check (length(lot) <= 40),
  expires_on date,
  site text check (site in ('left_arm','right_arm','left_thigh','right_thigh','oral','other')),
  early_reason text check (length(early_reason) <= 300),  -- klinisyen an bay li malgre laj/entèval minimòm
  recorded_by uuid not null,
  at timestamptz not null default now(),
  check (elsewhere or (length(btrim(coalesce(lot, ''))) >= 1 and site is not null)),
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict,
  foreign key (establishment_id, vaccine_id) references public.vaccines (establishment_id, id) on delete restrict,
  foreign key (establishment_id, visit_id) references public.visits (establishment_id, id) on delete restrict
);
create index if not exists vaccinations_patient on public.vaccinations (establishment_id, patient_id, given_on);
create index if not exists vaccinations_month on public.vaccinations (establishment_id, given_on) where not elsewhere;

create table if not exists public.vaccination_voids (
  vaccination_id bigint primary key references public.vaccinations(id) on delete restrict,
  establishment_id uuid not null,
  reason text not null check (length(btrim(reason)) between 3 and 300),
  voided_by uuid not null,
  at timestamptz not null default now()
);

drop trigger if exists vaccinations_append_only on public.vaccinations;
create trigger vaccinations_append_only before update or delete on public.vaccinations for each row execute function private.forbid_change();
drop trigger if exists vaccination_voids_append_only on public.vaccination_voids;
create trigger vaccination_voids_append_only before update or delete on public.vaccination_voids for each row execute function private.forbid_change();

revoke all on public.vaccines, public.vaccinations, public.vaccination_voids from public, anon, authenticated;
alter table public.vaccines enable row level security;
alter table public.vaccinations enable row level security;
alter table public.vaccination_voids enable row level security;

-- ---------- Èd ----------
create or replace function private.vaccine_json(x public.vaccines) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', x.id, 'series', x.series, 'dose_no', x.dose_no, 'target', x.target, 'age_days', x.age_days,
    'min_age_days', x.min_age_days, 'min_interval_days', x.min_interval_days, 'max_age_days', x.max_age_days, 'is_active', x.is_active);
$$;

-- Dènye doz valid (pa anile) yon pasyan resevwa pou chak liy katalòg
create or replace function private.valid_doses(p uuid, pt uuid) returns setof public.vaccinations
language sql stable security definer set search_path = '' as $$
  select v.* from public.vaccinations v
  where v.establishment_id = p and v.patient_id = pt
    and not exists (select 1 from public.vaccination_voids d where d.vaccination_id = v.id);
$$;

-- Eta chak doz pou yon pasyan. "due" = depi dat la rive rive 28 jou apre; apre sa "overdue".
-- shortcut: doz anvan an = doz ki gen pi gwo nimewo pi piti nan menm seri a; si seri a gen twou, entèval la konte apati doz ki la a.
create or replace function private.vaccine_plan(p uuid, pt uuid, today date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with pat as (select birth_date from public.patients where establishment_id = p and id = pt),
  given as (select distinct on (vaccine_id) * from private.valid_doses(p, pt) order by vaccine_id, given_on desc, id desc),
  dl as (
    select c.*, g.id as dose_id, g.given_on, g.elsewhere, g.lot, g.site, g.early_reason, g.recorded_by, g.visit_id,
      (select max(g2.given_on) from given g2 join public.vaccines c2 on c2.establishment_id = p and c2.id = g2.vaccine_id
        where lower(btrim(c2.series)) = lower(btrim(c.series)) and c2.dose_no < c.dose_no) as prev_on
    from public.vaccines c left join given g on g.vaccine_id = c.id
    where c.establishment_id = p and (c.is_active or g.id is not null)),
  calc as (
    select r.*, case when r.target = 'child' and (select birth_date from pat) is not null then
        greatest((select birth_date from pat) + r.age_days, coalesce(r.prev_on + coalesce(r.min_interval_days, 0), (select birth_date from pat) + r.age_days)) end as due_on
    from dl r)
  select coalesce(jsonb_agg(jsonb_build_object('vaccine', private.vaccine_json(v), 'due_on', c.due_on,
      'status', case when c.dose_id is not null then 'given'
        when c.target <> 'child' then 'manual'
        when c.due_on is null then 'unknown'
        when c.max_age_days is not null and today > (select birth_date from pat) + c.max_age_days then 'missed'
        when today < c.due_on then 'upcoming'
        when today <= c.due_on + 28 then 'due'
        else 'overdue' end,
      'dose', case when c.dose_id is not null then jsonb_build_object('id', c.dose_id, 'given_on', c.given_on, 'elsewhere', c.elsewhere,
        'lot', c.lot, 'site', c.site, 'early_reason', c.early_reason, 'visit_id', c.visit_id,
        'by', (select u.email from auth.users u where u.id = c.recorded_by)) end)
    order by c.target, coalesce(c.age_days, 0), lower(c.series), c.dose_no), '[]')
  from calc c join public.vaccines v on v.establishment_id = p and v.id = c.id;
$$;

-- ---------- RPC: katalòg ----------
create or replace function public.vaccine_catalog(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.has_permission(p_establishment, 'vaccine.view') or private.has_permission(p_establishment, 'vaccine.manage')) then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  perform private.require_care(p_establishment);
  return coalesce((select jsonb_agg(private.vaccine_json(x) order by x.is_active desc, x.target, coalesce(x.age_days, 0), lower(x.series), x.dose_no)
    from public.vaccines x where x.establishment_id = p_establishment), '[]');
end $$;

create or replace function public.save_vaccine(p_establishment uuid, p_vaccine jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.vaccines; vid uuid := nullif(p_vaccine ->> 'id', '')::uuid;
  d int[] := array[nullif(p_vaccine ->> 'age_days', '')::int, nullif(p_vaccine ->> 'min_age_days', '')::int,
    nullif(p_vaccine ->> 'min_interval_days', '')::int, nullif(p_vaccine ->> 'max_age_days', '')::int];
begin
  perform private.require_write(p_establishment, 'vaccine.manage');
  perform private.require_care(p_establishment);
  if vid is null then
    insert into public.vaccines (establishment_id, series, dose_no, target, age_days, min_age_days, min_interval_days, max_age_days)
    values (p_establishment, btrim(p_vaccine ->> 'series'), (p_vaccine ->> 'dose_no')::smallint, coalesce(nullif(p_vaccine ->> 'target', ''), 'child'), d[1], d[2], d[3], d[4])
    returning * into x;
  else
    -- Seri ak nimewo doz la pa chanje (doz ki deja bay yo konte sou yo); sèlman laj yo ak aktif/inaktif.
    update public.vaccines set target = coalesce(nullif(p_vaccine ->> 'target', ''), target), age_days = d[1], min_age_days = d[2],
      min_interval_days = d[3], max_age_days = d[4], is_active = coalesce((p_vaccine ->> 'is_active')::boolean, is_active), updated_at = now()
    where establishment_id = p_establishment and id = vid returning * into x;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  end if;
  perform private.audit(p_establishment, 'vaccine.saved', 'vaccine', x.id::text, jsonb_build_object('series', x.series, 'dose_no', x.dose_no));
  return private.vaccine_json(x);
exception
  when unique_violation then raise exception 'BN:duplicate_name' using errcode = '23505';
  when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then raise exception 'BN:vaccine_invalid' using errcode = '22023';
end $$;

-- ---------- RPC: kat vaksinasyon ----------
create or replace function public.patient_vaccines(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'vaccine.view');
  perform private.require_care(p_establishment);
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, p_patient, auth.uid(), 'clinical');
  return jsonb_build_object('today', private.haiti_today(), 'plan', private.vaccine_plan(p_establishment, p_patient, private.haiti_today()),
    'voided', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'vaccine_id', v.vaccine_id, 'given_on', v.given_on, 'reason', d.reason, 'at', d.at,
        'by', (select u.email from auth.users u where u.id = d.voided_by)) order by d.at desc)
      from public.vaccinations v join public.vaccination_voids d on d.vaccination_id = v.id
      where v.establishment_id = p_establishment and v.patient_id = p_patient), '[]'));
end $$;

create or replace function public.give_vaccine(p_establishment uuid, p_op uuid, p_patient uuid, p_dose jsonb, p_override text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('patient', p_patient, 'dose', p_dose, 'override', p_override); done jsonb;
  c public.vaccines; pt public.patients; vid uuid := nullif(p_dose ->> 'vaccine_id', '')::uuid; visit uuid := nullif(p_dose ->> 'visit_id', '')::uuid;
  on_day date := coalesce(nullif(p_dose ->> 'given_on', '')::date, private.haiti_today());
  away boolean := coalesce((p_dose ->> 'elsewhere')::boolean, false); prev date; early text; v public.vaccinations;
begin
  perform private.require_write(p_establishment, 'vaccine.give');
  perform private.require_care(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  select * into pt from public.patients where establishment_id = p_establishment and id = p_patient and is_active;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  select * into c from public.vaccines where establishment_id = p_establishment and id = vid and is_active;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if on_day > private.haiti_today() or (pt.birth_date is not null and on_day < pt.birth_date) then raise exception 'BN:vaccine_date' using errcode = '22023'; end if;
  if visit is not null and not exists (select 1 from public.visits where establishment_id = p_establishment and id = visit and patient_id = p_patient) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from private.valid_doses(p_establishment, p_patient) d where d.vaccine_id = c.id) then
    raise exception 'BN:vaccine_duplicate' using errcode = '23505';
  end if;
  -- Laj ak entèval minimòm: se klinisyen an ki deside, men li dwe bay yon rezon (doz ki bay isit sèlman)
  if not away then
    select max(d.given_on) into prev from private.valid_doses(p_establishment, p_patient) d
      join public.vaccines c2 on c2.establishment_id = p_establishment and c2.id = d.vaccine_id
      where lower(btrim(c2.series)) = lower(btrim(c.series)) and c2.dose_no < c.dose_no;
    if (pt.birth_date is not null and c.min_age_days is not null and on_day < pt.birth_date + c.min_age_days)
       or (prev is not null and c.min_interval_days is not null and on_day < prev + c.min_interval_days) then
      early := nullif(btrim(coalesce(p_override, '')), '');
      if early is null or length(early) < 3 then
        raise exception 'BN:vaccine_early' using errcode = '22023',
          detail = jsonb_build_object('min_on', greatest(case when pt.birth_date is not null and c.min_age_days is not null then pt.birth_date + c.min_age_days end,
            case when prev is not null and c.min_interval_days is not null then prev + c.min_interval_days end))::text;
      end if;
    end if;
  end if;
  if not away and nullif(p_dose ->> 'expires_on', '')::date < on_day then raise exception 'BN:vaccine_expired' using errcode = '22023'; end if;
  insert into public.vaccinations (establishment_id, patient_id, vaccine_id, visit_id, given_on, elsewhere, lot, expires_on, site, early_reason, recorded_by)
  values (p_establishment, p_patient, c.id, visit, on_day, away, nullif(btrim(coalesce(p_dose ->> 'lot', '')), ''),
    nullif(p_dose ->> 'expires_on', '')::date, nullif(p_dose ->> 'site', ''), early, auth.uid())
  returning * into v;
  perform private.audit(p_establishment, 'vaccine.given', 'vaccination', v.id::text,
    jsonb_build_object('series', c.series, 'dose_no', c.dose_no, 'elsewhere', away, 'early', early is not null));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'id', v.id));
exception
  when check_violation or invalid_datetime_format or datetime_field_overflow then raise exception 'BN:vaccine_invalid' using errcode = '22023';
end $$;

create or replace function public.void_vaccination(p_establishment uuid, p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.vaccinations;
begin
  perform private.require_write(p_establishment, 'vaccine.give');
  perform private.require_care(p_establishment);
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  select * into v from public.vaccinations where establishment_id = p_establishment and id = p_id;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  insert into public.vaccination_voids (vaccination_id, establishment_id, reason, voided_by) values (v.id, p_establishment, btrim(p_reason), auth.uid());
  perform private.audit(p_establishment, 'vaccine.voided', 'vaccination', v.id::text, jsonb_build_object('reason', btrim(p_reason)));
exception
  when unique_violation then raise exception 'BN:vaccine_state' using errcode = '23505';
end $$;

-- Timoun ki gen yon doz an reta (pou rele paran yo). Non + telefòn sèlman, pa gen dosye medikal.
create or replace function public.vaccine_due_list(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare today date := private.haiti_today();
begin
  perform private.require_perm(p_establishment, 'vaccine.view');
  perform private.require_care(p_establishment);
  return coalesce((select jsonb_agg(x order by x ->> 'oldest') from (
    select jsonb_build_object('patient', jsonb_build_object('id', pt.id, 'first_name', pt.first_name, 'last_name', pt.last_name, 'record_no', pt.record_no,
        'phone', pt.phone, 'birth_date', pt.birth_date, 'guardian_name', pt.guardian_name),
      'overdue', (select jsonb_agg(e -> 'vaccine') from jsonb_array_elements(pl) e where e ->> 'status' = 'overdue'),
      'oldest', (select min(e ->> 'due_on') from jsonb_array_elements(pl) e where e ->> 'status' = 'overdue')) x
    from public.patients pt
    cross join lateral private.vaccine_plan(p_establishment, pt.id, today) pl
    where pt.establishment_id = p_establishment and pt.is_active and pt.birth_date > today - interval '6 years'
      and exists (select 1 from jsonb_array_elements(pl) e where e ->> 'status' = 'overdue')
    limit 300) t), '[]');
end $$;

-- ---------- RPC: rapò chak mwa (kantite sèlman) ----------
-- Ka yo: chak vizit ki pa anile nan mwa a, ak kòd ICD-10 dènye nòt li (koreksyon yo konte). Laj nan dat vizit la.
create or replace function public.health_report(p_establishment uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m0 date := date_trunc('month', p_month)::date; m1 date := (date_trunc('month', p_month) + interval '1 month')::date;
begin
  perform private.require_perm(p_establishment, 'report.health');
  perform private.require_care(p_establishment);
  return (with v as (
      select x.id, pt.sex::text as sex,
        case when pt.birth_date is null then 'unknown'
          when age(x.visit_date, pt.birth_date) < interval '1 year' then 'a0'
          when age(x.visit_date, pt.birth_date) < interval '5 years' then 'a1_4'
          when age(x.visit_date, pt.birth_date) < interval '15 years' then 'a5_14'
          when age(x.visit_date, pt.birth_date) < interval '50 years' then 'a15_49'
          else 'a50' end as grp,
        (select n.icd10 from public.clinical_notes n where n.establishment_id = x.establishment_id and n.visit_id = x.id
          order by n.created_at desc limit 1) as icd10,
        x.is_emergency
      from public.visits x join public.patients pt on pt.establishment_id = x.establishment_id and pt.id = x.patient_id
      where x.establishment_id = p_establishment and x.visit_date >= m0 and x.visit_date < m1 and x.status <> 'cancelled'),
    d as (
      select c.series, c.dose_no, case when pt.birth_date is null then 'unknown'
          when age(g.given_on, pt.birth_date) < interval '1 year' then 'm0_11'
          when age(g.given_on, pt.birth_date) < interval '2 years' then 'm12_23'
          else 'y2' end as grp
      from public.vaccinations g join public.vaccines c on c.establishment_id = g.establishment_id and c.id = g.vaccine_id
      join public.patients pt on pt.establishment_id = g.establishment_id and pt.id = g.patient_id
      where g.establishment_id = p_establishment and not g.elsewhere and g.given_on >= m0 and g.given_on < m1
        and not exists (select 1 from public.vaccination_voids z where z.vaccination_id = g.id))
    select jsonb_build_object('month', to_char(m0, 'YYYY-MM'),
      'visits', (select count(*) from v), 'emergencies', (select count(*) from v where is_emergency),
      'no_code', (select count(*) from v where icd10 is null),
      'by_group', coalesce((select jsonb_object_agg(grp || '_' || sex, n) from (select grp, sex, count(*) n from v group by 1, 2) q), '{}'),
      'diagnoses', coalesce((select jsonb_agg(jsonb_build_object('icd10', icd10, 'total', total, 'groups', groups) order by total desc, icd10)
        from (select icd10, count(*) total, jsonb_object_agg(k, n) groups
          from (select icd10, grp || '_' || sex k, count(*) n from v where icd10 is not null group by 1, 2) q group by icd10) z), '[]'),
      'doses', coalesce((select jsonb_agg(jsonb_build_object('series', series, 'dose_no', dose_no, 'total', total, 'groups', groups) order by lower(series), dose_no)
        from (select series, dose_no, sum(n)::int total, jsonb_object_agg(grp, n) groups
          from (select series, dose_no, grp, count(*) n from d group by 1, 2, 3) q group by 1, 2) z), '[]')));
end $$;

-- ---------- Dwa ----------
revoke all on function private.require_care(uuid), private.vaccine_json(public.vaccines), private.valid_doses(uuid, uuid),
  private.vaccine_plan(uuid, uuid, date) from public, anon;
revoke all on function public.vaccine_catalog(uuid), public.save_vaccine(uuid, jsonb), public.patient_vaccines(uuid, uuid),
  public.give_vaccine(uuid, uuid, uuid, jsonb, text), public.void_vaccination(uuid, bigint, text), public.vaccine_due_list(uuid),
  public.health_report(uuid, date) from public, anon;
grant execute on function public.vaccine_catalog(uuid), public.save_vaccine(uuid, jsonb), public.patient_vaccines(uuid, uuid),
  public.give_vaccine(uuid, uuid, uuid, jsonb, text), public.void_vaccination(uuid, bigint, text), public.vaccine_due_list(uuid),
  public.health_report(uuid, date) to authenticated;

-- ===== migrations/0026_vaccine_source.sql =====
-- BN Santé S8b: chak liy katalòg vaksen gen yon sous (egz: "Kat vaksinasyon MSPP 2025") ak dat dènye verifikasyon.
-- Rezon: kalandriye a soti nan dokiman ofisyèl MSPP; ekip la dwe ka wè ki dokiman ak ki lè yo te verifye l.
alter table public.vaccines add column if not exists source text check (length(source) <= 200);
alter table public.vaccines add column if not exists verified_on date;

create or replace function private.vaccine_json(x public.vaccines) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', x.id, 'series', x.series, 'dose_no', x.dose_no, 'target', x.target, 'age_days', x.age_days,
    'min_age_days', x.min_age_days, 'min_interval_days', x.min_interval_days, 'max_age_days', x.max_age_days, 'is_active', x.is_active,
    'source', x.source, 'verified_on', x.verified_on);
$$;

create or replace function public.save_vaccine(p_establishment uuid, p_vaccine jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.vaccines; vid uuid := nullif(p_vaccine ->> 'id', '')::uuid;
  d int[] := array[nullif(p_vaccine ->> 'age_days', '')::int, nullif(p_vaccine ->> 'min_age_days', '')::int,
    nullif(p_vaccine ->> 'min_interval_days', '')::int, nullif(p_vaccine ->> 'max_age_days', '')::int];
  src text := nullif(btrim(coalesce(p_vaccine ->> 'source', '')), ''); ver date := nullif(p_vaccine ->> 'verified_on', '')::date;
begin
  perform private.require_write(p_establishment, 'vaccine.manage');
  perform private.require_care(p_establishment);
  if ver > private.haiti_today() then raise exception 'BN:vaccine_invalid' using errcode = '22023'; end if;
  if vid is null then
    insert into public.vaccines (establishment_id, series, dose_no, target, age_days, min_age_days, min_interval_days, max_age_days, source, verified_on)
    values (p_establishment, btrim(p_vaccine ->> 'series'), (p_vaccine ->> 'dose_no')::smallint, coalesce(nullif(p_vaccine ->> 'target', ''), 'child'), d[1], d[2], d[3], d[4], src, ver)
    returning * into x;
  else
    -- Seri ak nimewo doz la pa chanje (doz ki deja bay yo konte sou yo); sèlman laj yo, sous la ak aktif/inaktif.
    update public.vaccines set target = coalesce(nullif(p_vaccine ->> 'target', ''), target), age_days = d[1], min_age_days = d[2],
      min_interval_days = d[3], max_age_days = d[4], source = src, verified_on = ver,
      is_active = coalesce((p_vaccine ->> 'is_active')::boolean, is_active), updated_at = now()
    where establishment_id = p_establishment and id = vid returning * into x;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  end if;
  perform private.audit(p_establishment, 'vaccine.saved', 'vaccine', x.id::text, jsonb_build_object('series', x.series, 'dose_no', x.dose_no, 'source', x.source));
  return private.vaccine_json(x);
exception
  when unique_violation then raise exception 'BN:duplicate_name' using errcode = '23505';
  when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range or invalid_datetime_format or datetime_field_overflow
    then raise exception 'BN:vaccine_invalid' using errcode = '22023';
end $$;

revoke all on function private.vaccine_json(public.vaccines) from public, anon;
revoke all on function public.save_vaccine(uuid, jsonb) from public, anon;
grant execute on function public.save_vaccine(uuid, jsonb) to authenticated;

-- ===== migrations/0027_drop_kapital_leftovers.sql =====
-- Sekirite 2026-12-11: 2 fonksyon BN Kapital te rete nan baz sa a depi anvan rekòmansman an (yo pale de public.workspaces ki pa egziste isit).
-- Yon vizitè san kont te ka lanse yo. Yo pa sèvi nan BN Santé: nou retire yo.
drop function if exists public.plan_reminders();
drop function if exists public.pay_notify();

-- ===== migrations/0028_bn_enterprise_link.sql =====
-- BN Enterprise: app board Biznimerik la li TOTAL yo epi li fè kèk aksyon kontwole sou etablisman yo,
-- depi sèvè li sèlman, ak yon kle sekrè. Se sèlman SHA-256 kle a ki estoke isit la (bne.keys).
-- BN Enterprise PA janm wè pasyan, dyagnostik, vant oswa stock: kantite ak non/plan/eta etablisman an sèlman.
-- Sispansyon an vin efikas: yon etablisman "suspended" pase an lekti sèlman (can_write).
-- Ka kouri plizyè fwa (setup.sql).

create schema if not exists bne;
revoke all on schema bne from public, anon, authenticated;

create table if not exists bne.keys (
  id         smallint primary key default 1 check (id = 1),
  key_hash   bytea not null check (octet_length(key_hash) = 32),
  rotated_at timestamptz not null default now()
);
revoke all on bne.keys from public, anon, authenticated;

create or replace function bne.check_key(p_key text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_key is null or char_length(p_key) < 40
     or not exists (select 1 from bne.keys k where k.key_hash = extensions.digest(p_key, 'sha256')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;
revoke all on function bne.check_key(text) from public, anon, authenticated;

-- ---------- sispansyon efikas: etablisman sispann = lekti sèlman ----------
create or replace function private.can_write(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select e.status <> 'read_only' and private.active_members(p) <= e.max_members
                   from private.entitlement(p) e), false)
     and not exists (select 1 from public.establishments x where x.id = p and x.verification = 'suspended');
$$;

-- eta yon etablisman nan lang BN Enterprise (menm ak BN Kapital)
create or replace function bne.est_status(p uuid) returns table (status text, plan text, valid_until timestamptz)
language sql stable security definer set search_path = '' as $$
  select case when es.verification = 'suspended' then 'suspended'
              when x.status = 'active' then 'paid'
              when x.status = 'grace' then 'grace'
              when x.status = 'trial' then 'trial'
              when x.plan_code = 'free' then 'trial_over'
              else 'expired' end,
         x.plan_code, x.valid_until
  from public.establishments es cross join lateral private.entitlement(es.id) x where es.id = p;
$$;
revoke all on function bne.est_status(uuid) from public, anon, authenticated;

-- ---------- total yo (chak èdtan) ----------
create or replace function public.bne_stats(p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare tz text := 'America/Port-au-Prince'; m0 timestamptz := date_trunc('month', now() at time zone 'America/Port-au-Prince') at time zone 'America/Port-au-Prince';
begin
  perform bne.check_key(p_key);
  return (with st as (select e.id, e.kind, e.created_at, s.status from public.establishments e cross join lateral bne.est_status(e.id) s)
    select jsonb_build_object(
      'businesses',        (select count(*) from st),
      'active_users',      (select count(distinct user_id) from public.memberships where is_active),
      'revenue_htg',       (select coalesce(sum(amount_minor), 0) / 100 from public.subscription_payments where method <> 'gift' and currency = 'HTG' and recorded_at >= m0),
      'revenue_total_htg', (select coalesce(sum(amount_minor), 0) / 100 from public.subscription_payments where method <> 'gift' and currency = 'HTG'),
      'paying',            (select count(*) from st where status = 'paid'),
      'trial',             (select count(*) from st where status = 'trial'),
      'suspended',         (select count(*) from st where status = 'suspended'),
      'new_month',         (select count(*) from st where created_at >= m0),
      'pending_payments',  (select count(*) from public.payment_requests where status = 'pending'),
      'by_kind',           (select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb) from (select kind::text, count(*) n from st group by kind) k)));
end $$;

-- ---------- lis etablisman (non, kalite, plan, eta sèlman) ----------
create or replace function public.bne_businesses(p_key text, p_search text default '', p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_s text := left(btrim(coalesce(p_search, '')), 60);
begin
  perform bne.check_key(p_key);
  return (select jsonb_build_object('total', (select count(*) from public.establishments e where v_s = '' or e.name ilike '%' || v_s || '%'),
    'items', coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb))
    from (select e.id, e.name, e.kind, s.plan, s.status, e.verification,
                 case when s.status in ('paid','grace') then s.valid_until end as plan_expires_at, e.trial_ends_at, e.created_at,
                 (select count(*) from public.sales v where v.establishment_id = e.id and v.created_at > now() - interval '30 days')
                 + (select count(*) from public.visits v where v.establishment_id = e.id and v.arrived_at > now() - interval '30 days') as tx_30d
          from public.establishments e cross join lateral bne.est_status(e.id) s
          where v_s = '' or e.name ilike '%' || v_s || '%'
          order by e.created_at desc
          limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) x);
end $$;

-- ---------- aksyon yo ----------
-- p_by: non manm board la, p_ref: nimewo rezolisyon an oswa 'PREZIDAN'. Tou de ekri nan jounal platfòm nan.
create or replace function public.bne_action(p_key text, p_action text, p_ws uuid, p_args jsonb default '{}'::jsonb, p_by text default null, p_ref text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare e public.establishments; v_days int; v_msg text; last record; starts timestamptz; s record;
begin
  perform bne.check_key(p_key);
  if char_length(btrim(coalesce(p_by, ''))) < 2 then raise exception 'invalid_input'; end if;
  select * into e from public.establishments where id = p_ws for update;
  if not found then raise exception 'not_found'; end if;

  if p_action = 'suspend' then
    update public.establishments set verification = 'suspended' where id = p_ws;
  elsif p_action = 'unsuspend' or p_action = 'verify' then
    update public.establishments set verification = 'verified' where id = p_ws;
  elsif p_action = 'extend_trial' then
    -- menm lojik ak admin_grant_days: plan ki peye a, oswa esè gratis la si l poko janm peye
    v_days := (p_args->>'days')::int;
    if v_days is null or v_days not between 1 and 90 then raise exception 'invalid_input'; end if;
    select sp.plan_id, sp.period_end into last from private.live_payments sp join public.plans p on p.id = sp.plan_id
     where sp.establishment_id = p_ws and p.tier <> 'custom' order by sp.period_end desc limit 1;
    if found then
      starts := greatest(now(), last.period_end);
      insert into public.subscription_payments (establishment_id, plan_id, amount_minor, currency, method, reference, period_start, period_end, recorded_by, cycle)
      values (p_ws, last.plan_id, 0, 'HTG', 'gift', 'BNE-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
        -- recorded_by pa ka vid: premye admin BN an; referans BNE- a ak jounal la di se BN Enterprise ki fè l
        starts, starts + make_interval(days => v_days), (select a.user_id from private.platform_admins a order by a.user_id limit 1), 'custom');
    else
      update public.establishments set trial_ends_at = greatest(now(), trial_ends_at) + make_interval(days => v_days) where id = p_ws;
    end if;
  elsif p_action = 'message' then
    v_msg := nullif(left(btrim(coalesce(p_args->>'text', '')), 300), '');
    update public.establishments set admin_banner = v_msg where id = p_ws;
  else
    raise exception 'invalid_input';
  end if;

  insert into public.platform_audit (actor_id, action, establishment_id, details)
  values (null, 'bne.' || p_action, p_ws, jsonb_build_object('by', left(p_by, 80), 'ref', left(coalesce(p_ref, ''), 40), 'args', coalesce(p_args, '{}'::jsonb)));
  select * into e from public.establishments where id = p_ws;
  select * into s from bne.est_status(p_ws);
  return jsonb_build_object('id', e.id, 'name', e.name, 'plan', s.plan, 'status', s.status, 'verification', e.verification,
                            'plan_expires_at', s.valid_until, 'trial_ends_at', e.trial_ends_at);
end $$;

revoke all on function public.bne_stats(text), public.bne_businesses(text, text, integer, integer),
  public.bne_action(text, text, uuid, jsonb, text, text) from public;
-- rele sou API a, men chak apèl bezwen kle sekrè a (tcheke an premye)
grant execute on function public.bne_stats(text), public.bne_businesses(text, text, integer, integer),
  public.bne_action(text, text, uuid, jsonb, text, text) to anon, authenticated;

-- ===== migrations/0029_basic_full_access.sql =====
-- Basic bay tout fonksyon app la: plan peye yo diferan sèlman pa kantite itilizatè (max_members).
-- Free pa chanje. Antrepriz swiv kontra li.
update public.plans set features = features || case when kind = 'pharmacy'
    then '{"offline":true,"forecast":true,"scan":"extended","multi_branch":true}'::jsonb
    else '{"offline":true,"multi_branch":true}'::jsonb end
where tier in ('basic', 'pro', 'plus');

-- ===== migrations/0030_public_care.sql =====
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

-- ===== migrations/0031_stock_transfers.sql =====
-- Transfè stock ant sikisal: 2 etablisman ki gen menm pwopriyetè. Machandiz la sòti nan stock la lè yo voye l,
-- li antre lòt kote a sèlman lè yon moun la konfime li resevwa l. Tout pase pa fonksyon: okenn aksè dirèk sou tab la.
create table if not exists public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  from_establishment uuid not null, product_id uuid not null, lot_id uuid not null,
  to_establishment uuid not null references public.establishments(id) on delete restrict,
  quantity bigint not null check (quantity between 1 and 1000000),
  note text check (length(note) <= 300),
  status text not null default 'sent' check (status in ('sent','received','cancelled')),
  sent_by uuid not null, sent_at timestamptz not null default now(),
  closed_by uuid, closed_at timestamptz,
  check (from_establishment <> to_establishment),
  check ((status = 'sent') = (closed_at is null)),
  foreign key (from_establishment, product_id, lot_id) references public.lots (establishment_id, product_id, id)
);
create index if not exists transfers_from_idx on public.stock_transfers (from_establishment, sent_at desc);
create index if not exists transfers_to_idx on public.stock_transfers (to_establishment, sent_at desc);
alter table public.stock_transfers enable row level security;
revoke all on public.stock_transfers from public, anon, authenticated;

create or replace function private.same_owner(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select a <> b and exists (select 1 from public.memberships x join public.memberships y on y.user_id = x.user_id
    where x.establishment_id = a and y.establishment_id = b and x.role = 'owner' and y.role = 'owner' and x.is_active and y.is_active);
$$;

create or replace function public.transfers_snapshot(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.has_permission(p_establishment, 'stock.view') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'places', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name) order by e.name), '[]'::jsonb)
      from public.establishments e where private.same_owner(p_establishment, e.id)),
    'transfers', (select coalesce(jsonb_agg(to_jsonb(r) order by r.sent_at desc), '[]'::jsonb) from (
      select t.id, t.status, t.quantity, t.note, t.sent_at, t.closed_at, t.from_establishment = p_establishment as outgoing,
        case when t.from_establishment = p_establishment then d.name else o.name end as place,
        p.name as product, p.base_unit as unit, l.lot_number, l.expiry_date as expiry
      from public.stock_transfers t
        join public.establishments o on o.id = t.from_establishment join public.establishments d on d.id = t.to_establishment
        join public.products p on p.establishment_id = t.from_establishment and p.id = t.product_id
        join public.lots l on l.establishment_id = t.from_establishment and l.id = t.lot_id
      where p_establishment in (t.from_establishment, t.to_establishment)
      order by (t.status = 'sent') desc, t.sent_at desc limit 100) r));
end $$;

create or replace function public.send_transfer(p_establishment uuid, p_op uuid, p_to uuid, p_lot uuid, p_quantity bigint, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','transfer','to',p_to,'lot',p_lot,'q',p_quantity,'note',p_note); done jsonb; l record; tid uuid;
begin
  perform private.require_write(p_establishment, 'stock.move');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  if p_to is null or not private.same_owner(p_establishment, p_to) then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000000 then raise exception 'BN:invalid_quantity' using errcode = '22023'; end if;
  select lt.*, pr.is_regulated into l from public.lots lt join public.products pr on pr.establishment_id = lt.establishment_id and pr.id = lt.product_id
    where lt.establishment_id = p_establishment and lt.id = p_lot for update of lt;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.require_regulated(p_establishment, l.is_regulated);
  if l.expiry_date < private.haiti_today() then raise exception 'BN:already_expired' using errcode = 'P0001'; end if;
  -- menm deklanchè ak lòt sòti yo: li refize si stock la pa ase
  insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, reason, note, actor_id)
  values (p_establishment, l.product_id, p_lot, p_op, 'out', -p_quantity, 'base', 1, 'other',
    'Transfè: ' || (select name from public.establishments where id = p_to), auth.uid());
  insert into public.stock_transfers (from_establishment, product_id, lot_id, to_establishment, quantity, note, sent_by)
  values (p_establishment, l.product_id, p_lot, p_to, p_quantity, private.text_or_null(p_note), auth.uid()) returning id into tid;
  perform private.audit(p_establishment, 'transfer.sent', 'stock_transfer', tid::text, jsonb_build_object('to', p_to, 'quantity', p_quantity));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('transfer_id', tid));
end $$;

create or replace function public.receive_transfer(p_establishment uuid, p_op uuid, p_transfer uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','transfer_in','id',p_transfer); done jsonb; t record; src record; dst record; l record; pid uuid; mid bigint; dlot uuid; c record;
begin
  perform private.require_write(p_establishment, 'stock.move');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  select * into t from public.stock_transfers where id = p_transfer and to_establishment = p_establishment for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if t.status <> 'sent' then raise exception 'BN:stale' using errcode = 'P0001'; end if;
  select * into src from public.products where establishment_id = t.from_establishment and id = t.product_id;
  select * into l from public.lots where establishment_id = t.from_establishment and id = t.lot_id;
  perform pg_advisory_xact_lock(hashtextextended('product:' || p_establishment::text, 0));
  select * into dst from public.products where establishment_id = p_establishment and status = 'active' and lower(btrim(name)) = lower(btrim(src.name)) limit 1;
  if found then
    if lower(btrim(dst.base_unit)) <> lower(btrim(src.base_unit)) then raise exception 'BN:transfer_unit' using errcode = 'P0001'; end if;
    pid := dst.id;
  else
    pid := private.write_product(p_establishment, jsonb_build_object('name', src.name, 'generic_name', src.generic_name, 'brand', src.brand,
      'category', src.category, 'description', src.description, 'storage_info', src.storage_info, 'base_unit', src.base_unit, 'currency', src.currency,
      'min_stock', src.min_stock, 'is_regulated', src.is_regulated, 'tracks_expiry', src.tracks_expiry,
      'units', (select jsonb_agg(jsonb_build_object('level', u.level, 'factor', u.factor, 'price_minor', u.price_minor,
          'barcode', case when not exists (select 1 from public.product_units k where k.establishment_id = p_establishment and k.barcode = u.barcode) then u.barcode end))
        from public.product_units u where u.establishment_id = t.from_establishment and u.product_id = t.product_id)));
  end if;
  mid := private.write_stock_in(p_establishment, p_op, jsonb_build_object('product_id', pid, 'level', 'base', 'quantity', t.quantity,
    'lot_number', l.lot_number, 'expiry', l.expiry_date, 'note', t.note, 'supplier', (select left(name, 160) from public.establishments where id = t.from_establishment)));
  select lot_id into dlot from public.stock_movements where establishment_id = p_establishment and id = mid; -- nimewo a rekòmanse pou chak etablisman
  -- pri acha a swiv machandiz la, pou valè stock la rete vre
  select sum(cost_minor)::numeric / sum(quantity) as unit, min(currency::text)::public.currency_code as cur into c
    from public.stock_receipt_costs where establishment_id = t.from_establishment and lot_id = t.lot_id;
  if c.unit is not null and not exists (select 1 from public.stock_receipt_costs where establishment_id = p_establishment and lot_id = dlot and currency <> c.cur) then
    insert into public.stock_receipt_costs (establishment_id, movement_id, lot_id, cost_minor, quantity, currency)
    values (p_establishment, mid, dlot, round(c.unit * t.quantity), t.quantity, c.cur);
  end if;
  update public.stock_transfers set status = 'received', closed_by = auth.uid(), closed_at = now() where id = t.id;
  perform private.audit(p_establishment, 'transfer.received', 'stock_transfer', t.id::text, jsonb_build_object('from', t.from_establishment, 'quantity', t.quantity));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('movement_id', mid, 'product_id', pid));
end $$;

-- Anile: sèlman moun ki te voye a, tank lòt kote a poko resevwa. Stock la tounen nan menm lo a.
create or replace function public.cancel_transfer(p_establishment uuid, p_op uuid, p_transfer uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','transfer_cancel','id',p_transfer); done jsonb; t record;
begin
  perform private.require_write(p_establishment, 'stock.move');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  select * into t from public.stock_transfers where id = p_transfer and from_establishment = p_establishment for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if t.status <> 'sent' then raise exception 'BN:stale' using errcode = 'P0001'; end if;
  insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, note, actor_id)
  values (p_establishment, t.product_id, t.lot_id, p_op, 'in', t.quantity, 'base', 1, 'Transfè anile', auth.uid());
  update public.stock_transfers set status = 'cancelled', closed_by = auth.uid(), closed_at = now() where id = t.id;
  perform private.audit(p_establishment, 'transfer.cancelled', 'stock_transfer', t.id::text, '{}'::jsonb);
  return private.remember(p_establishment, p_op, request, jsonb_build_object('transfer_id', t.id));
end $$;

revoke all on function private.same_owner(uuid, uuid), public.transfers_snapshot(uuid), public.send_transfer(uuid, uuid, uuid, uuid, bigint, text),
  public.receive_transfer(uuid, uuid, uuid), public.cancel_transfer(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.transfers_snapshot(uuid), public.send_transfer(uuid, uuid, uuid, uuid, bigint, text),
  public.receive_transfer(uuid, uuid, uuid), public.cancel_transfer(uuid, uuid, uuid) to authenticated;

-- ===== migrations/0032_intelligence_all_plans.sql =====
-- BN Stock Intelligence disponib nan tout plan, pou tout kalite etablisman (menm fonksyon ak 0010, san kondisyon plan an).
create or replace function public.demand_history(p_establishment uuid, p_days int default 90) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare tz constant text := 'America/Port-au-Prince'; today date := private.haiti_today(); res jsonb;
begin
  perform private.require_user();
  if not (private.has_permission(p_establishment, 'catalog.view') and private.has_permission(p_establishment, 'stock.view')) then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  if p_days is null or p_days < 14 or p_days > 365 then raise exception 'BN:invalid_range' using errcode = '22023'; end if;

  with
  s as (
    select sl.product_id, (today - (sa.created_at at time zone tz)::date) as ago, sum(sl.quantity * sl.unit_factor)::bigint as qty
    from public.sales sa join public.sale_lines sl on sl.establishment_id = sa.establishment_id and sl.sale_id = sa.id
    where sa.establishment_id = p_establishment
      and (sa.created_at at time zone tz)::date between today - (p_days - 1) and today
      and not exists (select 1 from public.sale_voids v where v.establishment_id = sa.establishment_id and v.sale_id = sa.id)
    group by 1, 2),
  r as (
    select sl.product_id, sum(rl.quantity * sl.unit_factor)::bigint as qty
    from public.sale_returns rt
    join public.return_lines rl on rl.establishment_id = rt.establishment_id and rl.return_id = rt.id
    join public.sale_lines sl on sl.establishment_id = rl.establishment_id and sl.sale_id = rl.sale_id and sl.line_no = rl.line_no
    where rt.establishment_id = p_establishment and (rt.created_at at time zone tz)::date between today - (p_days - 1) and today
    group by 1),
  inc as (
    select pl.product_id,
      sum(greatest(pl.quantity - private.po_received(p_establishment, pl.po_id, pl.line_no), 0)
          * coalesce((select u.factor from public.product_units u where u.establishment_id = pl.establishment_id and u.product_id = pl.product_id and u.level = pl.level), 1))::bigint as qty
    from public.po_lines pl join public.purchase_orders po on po.establishment_id = pl.establishment_id and po.id = pl.po_id
    where pl.establishment_id = p_establishment and po.status in ('ordered', 'partial')
    group by 1)
  select jsonb_build_object(
    'today', today, 'days', p_days,
    'first_sale_day', (select min((created_at at time zone tz)::date) from public.sales where establishment_id = p_establishment),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', x.product_id, 'daily', x.daily, 'returned', coalesce(r.qty, 0)) order by x.product_id)
      from (select product_id, jsonb_agg(jsonb_build_array(ago, qty) order by ago) daily from s group by product_id) x
      left join r on r.product_id = x.product_id), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('id', product_id, 'qty', qty) order by product_id) from inc where qty > 0), '[]'::jsonb)
  ) into res;
  return res;
end $$;

do $do$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'demand_history' loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $do$;

-- ===== migrations/0033_controls.sql =====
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

-- ===== migrations/0034_offline_readings.sql =====
-- Tanperati ki te antre san entènèt: yo kenbe vrè lè yo te li a. received_at di kilè sèvè a te resevwa l.
alter table public.cold_readings add column if not exists received_at timestamptz not null default now();
drop function if exists public.add_cold_reading(uuid, uuid, uuid, numeric, text);
create or replace function public.add_cold_reading(p_establishment uuid, p_op uuid, p_point uuid, p_temp numeric, p_note text, p_read_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  perform private.require_write(p_establishment, 'stock.view');
  if p_op is null or p_temp is null or p_temp not between -90 and 60 then raise exception 'BN:invalid_quantity' using errcode = '22023'; end if;
  -- 5 minit: revèy telefòn yo pa toujou egzak
  if p_read_at > now() + interval '5 minutes' or p_read_at < now() - interval '30 days' then raise exception 'BN:invalid_date' using errcode = '22023'; end if;
  -- yon frijidè yo retire pandan telefòn nan te san koneksyon toujou aksepte liy li
  select * into c from public.cold_points where establishment_id = p_establishment and id = p_point and (is_active or p_read_at is not null);
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  -- shortcut: limit yo se sa ki la lè sèvè a resevwa liy lan; kenbe istwa limit yo si yon moun mande l
  insert into public.cold_readings (id, establishment_id, point_id, temp_c, min_c, max_c, note, read_by, read_at)
  values (p_op, p_establishment, p_point, p_temp, c.min_c, c.max_c, private.text_or_null(p_note), auth.uid(), least(coalesce(p_read_at, now()), now())) on conflict (id) do nothing;
end $$;
revoke all on function public.add_cold_reading(uuid, uuid, uuid, numeric, text, timestamptz) from public, anon, authenticated;
grant execute on function public.add_cold_reading(uuid, uuid, uuid, numeric, text, timestamptz) to authenticated;

-- ===== migrations/0035_print_names.sql =====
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

-- ===== migrations/0036_pregnancies.sql =====
-- Dosye gwosès: chif ak dat klinisyen an antre. Aplikasyon an pa bay dyagnostik; kalandriye vizit yo se klinik la ki mete l.
create table if not exists public.pregnancies (
  id uuid not null default gen_random_uuid(),
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  patient_id uuid not null,
  lmp date,                                     -- premye jou dènye règ
  due_on date not null,
  due_source text not null check (due_source in ('lmp', 'scan')),
  gravida smallint not null check (gravida between 1 and 30),   -- gwosès sa a ladan
  para smallint not null default 0 check (para between 0 and 29),
  losses smallint not null default 0 check (losses between 0 and 29),
  living smallint not null default 0 check (living between 0 and 40),
  history text check (length(history) <= 1000),
  status text not null default 'open' check (status in ('open', 'closed')),
  outcome text check (outcome in ('birth', 'loss', 'transferred', 'other')),
  closed_on date,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (establishment_id, id),
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict,
  check (due_source = 'scan' or lmp is not null), check (para + losses < gravida),
  check ((status = 'closed') = (outcome is not null and closed_on is not null))
);
create unique index if not exists pregnancies_one_open on public.pregnancies (establishment_id, patient_id) where status = 'open';
create index if not exists pregnancies_patient on public.pregnancies (establishment_id, patient_id);
create table if not exists public.prenatal_visits (
  id bigint generated always as identity primary key,
  establishment_id uuid not null, pregnancy_id uuid not null,
  seen_on date not null,
  weight_kg numeric(5,1) check (weight_kg between 25 and 300),
  bp_sys smallint check (bp_sys between 50 and 280), bp_dia smallint check (bp_dia between 20 and 180),
  fundal_cm numeric(4,1) check (fundal_cm between 1 and 60),
  fetal_hr smallint check (fetal_hr between 30 and 260),
  notes text check (length(notes) <= 1000),
  recorded_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  voided_at timestamptz, voided_by uuid, void_reason text check (length(void_reason) <= 300),
  foreign key (establishment_id, pregnancy_id) references public.pregnancies (establishment_id, id) on delete restrict,
  check ((bp_sys is null) = (bp_dia is null)), check (bp_sys > bp_dia),
  check (coalesce(weight_kg, bp_sys, fundal_cm, fetal_hr) is not null or length(btrim(coalesce(notes, ''))) > 0)
);
create index if not exists prenatal_visits_pregnancy on public.prenatal_visits (establishment_id, pregnancy_id, seen_on);
create table if not exists public.prenatal_plans (
  establishment_id uuid primary key references public.establishments(id) on delete cascade,
  weeks smallint[] not null check (cardinality(weeks) <= 20 and 1 <= all (weeks) and 42 >= all (weeks)),
  updated_by uuid not null default auth.uid(), updated_at timestamptz not null default now()
);
alter table public.pregnancies enable row level security;
alter table public.prenatal_visits enable row level security;
alter table public.prenatal_plans enable row level security;
revoke all on public.pregnancies, public.prenatal_visits, public.prenatal_plans from public, anon, authenticated;

create or replace function public.patient_pregnancies(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'clinical.view');
  perform private.require_care(p_establishment);
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient) then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, p_patient, auth.uid(), 'clinical');
  return jsonb_build_object('today', private.haiti_today(),
    'weeks', coalesce((select to_jsonb(weeks) from public.prenatal_plans where establishment_id = p_establishment), '[]'),
    'items', coalesce((select jsonb_agg(to_jsonb(g) - 'establishment_id' - 'created_by' || jsonb_build_object('visits', coalesce((
        select jsonb_agg(jsonb_build_object('id', v.id, 'seen_on', v.seen_on, 'weight_kg', v.weight_kg, 'bp_sys', v.bp_sys, 'bp_dia', v.bp_dia, 'fundal_cm', v.fundal_cm,
          'fetal_hr', v.fetal_hr, 'notes', v.notes, 'void_reason', v.void_reason, 'by', (select u.email from auth.users u where u.id = v.recorded_by)) order by v.seen_on, v.id)
        from public.prenatal_visits v where v.establishment_id = p_establishment and v.pregnancy_id = g.id), '[]')) order by g.status desc, g.due_on desc)
      from public.pregnancies g where g.establishment_id = p_establishment and g.patient_id = p_patient), '[]'));
end $$;

create or replace function public.save_pregnancy(p_establishment uuid, p_patient uuid, p_x jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare gid uuid := nullif(p_x ->> 'id', '')::uuid; today date := private.haiti_today(); g public.pregnancies; old public.pregnancies;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_care(p_establishment);
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient and is_active) then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  g.lmp := nullif(p_x ->> 'lmp', '')::date;
  g.due_source := case when nullif(p_x ->> 'due_on', '') is null then 'lmp' else 'scan' end;
  g.due_on := coalesce(nullif(p_x ->> 'due_on', '')::date, g.lmp + 280);
  g.outcome := nullif(p_x ->> 'outcome', ''); g.closed_on := case when g.outcome is not null then coalesce(nullif(p_x ->> 'closed_on', '')::date, today) end;
  if g.due_on is null or g.lmp > today or g.closed_on > today then raise exception 'BN:pregnancy_dates' using errcode = '22023'; end if;
  if gid is null then
    if g.due_on not between today - 35 and today + 290 then raise exception 'BN:pregnancy_dates' using errcode = '22023'; end if;
    insert into public.pregnancies (establishment_id, patient_id, lmp, due_on, due_source, gravida, para, losses, living, history)
    values (p_establishment, p_patient, g.lmp, g.due_on, g.due_source, (p_x ->> 'gravida')::smallint, coalesce(nullif(p_x ->> 'para', ''), '0')::smallint,
      coalesce(nullif(p_x ->> 'losses', ''), '0')::smallint, coalesce(nullif(p_x ->> 'living', ''), '0')::smallint, private.text_or_null(p_x ->> 'history'))
    returning id into gid;
  else
    select * into old from public.pregnancies where establishment_id = p_establishment and id = gid and patient_id = p_patient for update;
    if not found or old.status = 'closed' then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    if g.due_on not between (old.created_at at time zone 'America/Port-au-Prince')::date - 35 and (old.created_at at time zone 'America/Port-au-Prince')::date + 290 then
      raise exception 'BN:pregnancy_dates' using errcode = '22023'; end if;
    update public.pregnancies set lmp = g.lmp, due_on = g.due_on, due_source = g.due_source, gravida = (p_x ->> 'gravida')::smallint,
      para = coalesce(nullif(p_x ->> 'para', ''), '0')::smallint, losses = coalesce(nullif(p_x ->> 'losses', ''), '0')::smallint,
      living = coalesce(nullif(p_x ->> 'living', ''), '0')::smallint, history = private.text_or_null(p_x ->> 'history'),
      status = case when g.outcome is null then 'open' else 'closed' end, outcome = g.outcome, closed_on = g.closed_on, updated_at = now()
    where establishment_id = p_establishment and id = gid;
  end if;
  perform private.audit(p_establishment, case when old.id is null then 'pregnancy.opened' when g.outcome is null then 'pregnancy.updated' else 'pregnancy.closed' end, 'pregnancy', gid::text,
    jsonb_build_object('due_on', g.due_on, 'source', g.due_source, 'was', old.due_on, 'outcome', g.outcome));
  return gid;
exception
  when unique_violation then raise exception 'BN:pregnancy_open' using errcode = '23505';
  when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range or invalid_datetime_format or datetime_field_overflow then
    raise exception 'BN:pregnancy_invalid' using errcode = '22023';
end $$;

create or replace function public.add_prenatal_visit(p_establishment uuid, p_op uuid, p_pregnancy uuid, p_x jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('pregnancy', p_pregnancy, 'visit', p_x); done jsonb; g public.pregnancies; d date; vid bigint;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_care(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  select * into g from public.pregnancies where establishment_id = p_establishment and id = p_pregnancy and status = 'open' for share;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  d := coalesce(nullif(p_x ->> 'seen_on', '')::date, private.haiti_today());
  if d > private.haiti_today() or d < g.due_on - 290 then raise exception 'BN:pregnancy_dates' using errcode = '22023'; end if;
  insert into public.prenatal_visits (establishment_id, pregnancy_id, seen_on, weight_kg, bp_sys, bp_dia, fundal_cm, fetal_hr, notes)
  values (p_establishment, p_pregnancy, d, nullif(p_x ->> 'weight_kg', '')::numeric, nullif(p_x ->> 'bp_sys', '')::smallint, nullif(p_x ->> 'bp_dia', '')::smallint,
    nullif(p_x ->> 'fundal_cm', '')::numeric, nullif(p_x ->> 'fetal_hr', '')::smallint, private.text_or_null(p_x ->> 'notes'))
  returning id into vid;
  perform private.audit(p_establishment, 'prenatal.added', 'pregnancy', p_pregnancy::text, jsonb_build_object('visit', vid));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('id', vid));
exception when check_violation or invalid_text_representation or numeric_value_out_of_range or invalid_datetime_format or datetime_field_overflow then
  raise exception 'BN:pregnancy_invalid' using errcode = '22023';
end $$;

create or replace function public.void_prenatal_visit(p_establishment uuid, p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_write(p_establishment, 'clinical.write');
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  update public.prenatal_visits set voided_at = now(), voided_by = auth.uid(), void_reason = left(btrim(p_reason), 300) where establishment_id = p_establishment and id = p_id and voided_at is null;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.audit(p_establishment, 'prenatal.voided', 'prenatal_visit', p_id::text, jsonb_build_object('reason', btrim(p_reason)));
end $$;

create or replace function public.save_prenatal_plan(p_establishment uuid, p_weeks smallint[]) returns void
language plpgsql security definer set search_path = '' as $$
declare w smallint[] := coalesce((select array_agg(distinct x order by x) from unnest(p_weeks) x), '{}');
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_care(p_establishment);
  insert into public.prenatal_plans (establishment_id, weeks) values (p_establishment, w)
  on conflict (establishment_id) do update set weeks = excluded.weeks, updated_by = auth.uid(), updated_at = now();
  perform private.audit(p_establishment, 'prenatal.plan', 'prenatal_plan', p_establishment::text, jsonb_build_object('weeks', w));
exception when check_violation then raise exception 'BN:pregnancy_invalid' using errcode = '22023';
end $$;
revoke all on function public.patient_pregnancies(uuid, uuid), public.save_pregnancy(uuid, uuid, jsonb), public.add_prenatal_visit(uuid, uuid, uuid, jsonb),
  public.void_prenatal_visit(uuid, bigint, text), public.save_prenatal_plan(uuid, smallint[]) from public, anon, authenticated;
grant execute on function public.patient_pregnancies(uuid, uuid), public.save_pregnancy(uuid, uuid, jsonb), public.add_prenatal_visit(uuid, uuid, uuid, jsonb),
  public.void_prenatal_visit(uuid, bigint, text), public.save_prenatal_plan(uuid, smallint[]) to authenticated;

-- ===== migrations/0037_signers.sql =====
-- Moun ki ka siyen: non yo ak wòl pwopriyetè a ba yo a. Wòl la parèt sou papye a, konsa yon enfimyè pa ka pase pou yon doktè.
create or replace function public.print_signers(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.has_permission(p_establishment, 'patient.view') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  return (select coalesce(jsonb_object_agg(u.email, jsonb_build_object('name', n.full_name, 'role', m.role)), '{}'::jsonb)
    from public.memberships m join auth.users u on u.id = m.user_id
    left join public.print_names n on n.establishment_id = m.establishment_id and n.user_id = m.user_id
    where m.establishment_id = p_establishment and (n.user_id is not null or m.role in ('doctor', 'nurse', 'lab_tech')));
end $$;
revoke all on function public.print_signers(uuid) from public, anon, authenticated;
grant execute on function public.print_signers(uuid) to authenticated;

-- ===== migrations/0038_offline_visits.sql =====
-- Vizit ki fèt san entènèt: pasyan, alèji, siy vital, nòt ak òdonans antre ansanm, nèt oswa ditou.
-- Dwa, dedoublaj ak alèji pase pa menm fonksyon ak vizit nòmal yo. Dat klinik yo se dat moun nan te ekri a; jounal la kenbe dat li rive a.
create or replace function private.happened_at() returns trigger language plpgsql set search_path = '' as $$
declare h text := nullif(current_setting('bn.happened_at', true), '');
begin
  if h is not null then
    if tg_table_name = 'vitals' then new.at := h::timestamptz; else new.created_at := h::timestamptz; end if;
  end if;
  return new;
end $$;
drop trigger if exists vitals_happened_at on public.vitals;
create trigger vitals_happened_at before insert on public.vitals for each row execute function private.happened_at();
drop trigger if exists clinical_notes_happened_at on public.clinical_notes;
create trigger clinical_notes_happened_at before insert on public.clinical_notes for each row execute function private.happened_at();
drop trigger if exists prescriptions_happened_at on public.prescriptions;
create trigger prescriptions_happened_at before insert on public.prescriptions for each row execute function private.happened_at();

create or replace function public.sync_offline_visit(p_establishment uuid, p_op uuid, p_visit jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('offline_visit', p_visit); done jsonb; r jsonb; a jsonb; happened timestamptz; d date;
  pid uuid; vid uuid; fresh boolean; ln text; rx text; pt jsonb := (p_visit -> 'patient') - 'id';
  no text := nullif(btrim(coalesce(p_visit ->> 'record_no', '')), '');
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_perm(p_establishment, 'vitals.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  happened := (p_visit ->> 'at')::timestamptz;
  if happened is null or happened > now() + interval '1 hour' or happened < now() - interval '60 days' then
    raise exception 'BN:offline_date' using errcode = '22023';
  end if;
  happened := least(happened, now());
  d := (happened at time zone 'America/Port-au-Prince')::date;
  if no is not null then
    select p.id, p.last_name into pid, ln from public.patients p where p.establishment_id = p_establishment and p.record_no = no and p.is_active;
    -- Yon chif mal tape pa dwe mete vizit la nan dosye yon lòt moun
    if pid is null or lower(btrim(ln)) <> lower(btrim(coalesce(pt ->> 'last_name', ''))) then
      raise exception 'BN:record_mismatch' using errcode = '22023';
    end if;
  else
    r := public.save_patient(p_establishment, gen_random_uuid(), pt, coalesce((p_visit ->> 'is_new')::boolean, false));
    if r ->> 'status' = 'possible_duplicate' then
      raise exception 'BN:offline_duplicate' using errcode = '22023', detail = (r -> 'candidates')::text;
    end if;
    pid := (r -> 'patient' ->> 'id')::uuid;
  end if;
  for a in select * from jsonb_array_elements(coalesce(p_visit -> 'allergies', '[]')) loop
    if not exists (select 1 from public.patient_allergies x where x.establishment_id = p_establishment and x.patient_id = pid and x.is_active
        and private.med_key(x.substance) = private.med_key(a #>> '{}')) then
      perform public.save_allergy(p_establishment, gen_random_uuid(), pid, jsonb_build_object('substance', a #>> '{}'));
    end if;
  end loop;
  r := public.check_in(p_establishment, gen_random_uuid(), pid);
  vid := (r -> 'visit' ->> 'id')::uuid; fresh := r ->> 'status' = 'saved';
  perform set_config('bn.happened_at', happened::text, true);
  perform private.add_vitals(p_establishment, vid, p_visit -> 'vitals');
  if exists (select 1 from jsonb_each_text(coalesce(p_visit -> 'note', '{}')) e where nullif(btrim(e.value), '') is not null) then
    perform public.save_note(p_establishment, gen_random_uuid(), vid, (p_visit -> 'note') - 'amends');
  end if;
  if jsonb_array_length(coalesce(p_visit -> 'lines', '[]')) > 0 then
    rx := public.create_prescription(p_establishment, gen_random_uuid(), vid, p_visit -> 'lines', p_visit ->> 'override') -> 'prescription' ->> 'rx_no';
  end if;
  perform set_config('bn.happened_at', '', true);
  -- Si pasyan an te deja gen yon vizit ouvè, enfòmasyon yo antre ladan l epi moun ki sou plas la ap fèmen l
  if fresh then
    update public.visits set status = 'done', visit_date = d, arrived_at = happened, started_at = happened, ended_at = happened,
      clinician_id = auth.uid(), reason = nullif(btrim(coalesce(p_visit ->> 'reason', '')), ''), updated_at = now(),
      ticket_no = case when d = visit_date then ticket_no else private.next_no(p_establishment, 'ticket:' || d)::int end
    where establishment_id = p_establishment and id = vid;
  end if;
  perform private.audit(p_establishment, 'visit.offline', 'visit', vid::text, jsonb_build_object('happened_at', happened));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'visit', vid, 'patient', pid, 'rx_no', rx));
exception
  when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range or invalid_datetime_format or datetime_field_overflow then
    raise exception 'BN:offline_invalid' using errcode = '22023';
end $$;
revoke all on function public.sync_offline_visit(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.sync_offline_visit(uuid, uuid, jsonb) to authenticated;

-- ===== migrations/0039_chronic_care.sql =====
-- Swivi maladi kwonik: chif, objektif ak dat klinisyen an antre. Aplikasyon an pa bay dyagnostik ni konsèy tretman.
create table if not exists public.chronic_files (
  id uuid not null default gen_random_uuid(),
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  patient_id uuid not null,
  conditions text[] not null check (cardinality(conditions) between 1 and 8
    and conditions <@ array['hypertension', 'diabetes', 'asthma', 'epilepsy', 'heart', 'sickle', 'kidney', 'other']),
  other text check (length(other) <= 80),
  bp_sys_max smallint check (bp_sys_max between 80 and 220), bp_dia_max smallint check (bp_dia_max between 40 and 140),
  glucose_min smallint check (glucose_min between 40 and 200), glucose_max smallint check (glucose_max between 60 and 400),  -- mg/dL, a jen
  hba1c_max numeric(3,1) check (hba1c_max between 4 and 15),
  notes text check (length(notes) <= 1000),
  next_on date,                                 -- pwochen vizit
  status text not null default 'open' check (status in ('open', 'closed')),
  closed_reason text check (closed_reason in ('transferred', 'moved', 'died', 'other')),
  closed_on date,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (establishment_id, id),
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict,
  check (('other' = any (conditions)) = (other is not null)),
  check ((bp_sys_max is null) = (bp_dia_max is null)), check (bp_sys_max > bp_dia_max), check (glucose_max > glucose_min),
  check ((status = 'closed') = (closed_reason is not null and closed_on is not null))
);
create unique index if not exists chronic_files_one_open on public.chronic_files (establishment_id, patient_id) where status = 'open';
create index if not exists chronic_files_patient on public.chronic_files (establishment_id, patient_id);
create index if not exists chronic_files_next on public.chronic_files (establishment_id, next_on) where status = 'open';
create table if not exists public.chronic_checks (
  id bigint generated always as identity primary key,
  establishment_id uuid not null, file_id uuid not null,
  seen_on date not null,
  bp_sys smallint check (bp_sys between 40 and 300), bp_dia smallint check (bp_dia between 20 and 200),
  glucose smallint check (glucose between 10 and 1500), glucose_when text check (glucose_when in ('fasting', 'other')),
  hba1c numeric(3,1) check (hba1c between 3 and 20),
  weight_kg numeric(5,1) check (weight_kg between 0.3 and 400),
  meds text check (meds in ('yes', 'some', 'no')),
  notes text check (length(notes) <= 1000),
  recorded_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  voided_at timestamptz, voided_by uuid, void_reason text check (length(void_reason) <= 300),
  foreign key (establishment_id, file_id) references public.chronic_files (establishment_id, id) on delete restrict,
  check ((bp_sys is null) = (bp_dia is null)), check (bp_sys > bp_dia), check ((glucose is null) = (glucose_when is null)),
  check (coalesce(bp_sys, glucose, hba1c, weight_kg) is not null or meds is not null or notes is not null)
);
create index if not exists chronic_checks_file on public.chronic_checks (establishment_id, file_id, seen_on);
alter table public.chronic_files enable row level security;
alter table public.chronic_checks enable row level security;
revoke all on public.chronic_files, public.chronic_checks from public, anon, authenticated;

create or replace function public.patient_chronic(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'clinical.view');
  perform private.require_care(p_establishment);
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient) then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, p_patient, auth.uid(), 'clinical');
  return jsonb_build_object('today', private.haiti_today(),
    -- chif triyaj jodi a, pou pèsonn pa tape yo de fwa
    'triage', (select jsonb_build_object('bp_sys', s.bp_sys, 'bp_dia', s.bp_dia, 'weight_kg', s.weight_kg) from public.vitals s
      join public.visits v on v.establishment_id = s.establishment_id and v.id = s.visit_id
      where s.establishment_id = p_establishment and v.patient_id = p_patient and v.visit_date = private.haiti_today() and coalesce(s.bp_sys, s.weight_kg) is not null
      order by s.at desc limit 1),
    'items', coalesce((select jsonb_agg(to_jsonb(f) - 'establishment_id' - 'created_by' || jsonb_build_object('checks', coalesce((
        select jsonb_agg(jsonb_build_object('id', k.id, 'seen_on', k.seen_on, 'bp_sys', k.bp_sys, 'bp_dia', k.bp_dia, 'glucose', k.glucose, 'glucose_when', k.glucose_when,
          'hba1c', k.hba1c, 'weight_kg', k.weight_kg, 'meds', k.meds, 'notes', k.notes, 'void_reason', k.void_reason,
          'by', (select u.email from auth.users u where u.id = k.recorded_by)) order by k.seen_on, k.id)
        from public.chronic_checks k where k.establishment_id = p_establishment and k.file_id = f.id), '[]')) order by f.status desc, f.created_at desc)
      from public.chronic_files f where f.establishment_id = p_establishment and f.patient_id = p_patient), '[]'));
end $$;

create or replace function public.save_chronic_file(p_establishment uuid, p_patient uuid, p_x jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare fid uuid := nullif(p_x ->> 'id', '')::uuid; today date := private.haiti_today(); f public.chronic_files; old public.chronic_files;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_care(p_establishment);
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient and is_active) then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  f.conditions := (select array_agg(distinct x order by x) from jsonb_array_elements_text(p_x -> 'conditions') x);
  f.other := case when 'other' = any (f.conditions) then private.text_or_null(p_x ->> 'other') end;
  f.next_on := nullif(p_x ->> 'next_on', '')::date;
  f.closed_reason := nullif(p_x ->> 'closed_reason', '');
  if fid is null then
    if f.next_on < today then raise exception 'BN:chronic_dates' using errcode = '22023'; end if;
    insert into public.chronic_files (establishment_id, patient_id, conditions, other, bp_sys_max, bp_dia_max, glucose_min, glucose_max, hba1c_max, notes, next_on)
    values (p_establishment, p_patient, f.conditions, f.other, nullif(p_x ->> 'bp_sys_max', '')::smallint, nullif(p_x ->> 'bp_dia_max', '')::smallint,
      nullif(p_x ->> 'glucose_min', '')::smallint, nullif(p_x ->> 'glucose_max', '')::smallint, nullif(p_x ->> 'hba1c_max', '')::numeric,
      private.text_or_null(p_x ->> 'notes'), f.next_on)
    returning id into fid;
  else
    select * into old from public.chronic_files where establishment_id = p_establishment and id = fid and patient_id = p_patient for update;
    if not found or old.status = 'closed' then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    -- yon dat ki deja pase ka rete jan l ye, men yo pa ka mete yon nouvo dat nan tan pase
    if f.next_on < today and f.next_on is distinct from old.next_on then raise exception 'BN:chronic_dates' using errcode = '22023'; end if;
    update public.chronic_files set conditions = f.conditions, other = f.other,
      bp_sys_max = nullif(p_x ->> 'bp_sys_max', '')::smallint, bp_dia_max = nullif(p_x ->> 'bp_dia_max', '')::smallint,
      glucose_min = nullif(p_x ->> 'glucose_min', '')::smallint, glucose_max = nullif(p_x ->> 'glucose_max', '')::smallint,
      hba1c_max = nullif(p_x ->> 'hba1c_max', '')::numeric, notes = private.text_or_null(p_x ->> 'notes'), next_on = f.next_on,
      status = case when f.closed_reason is null then 'open' else 'closed' end, closed_reason = f.closed_reason,
      closed_on = case when f.closed_reason is not null then today end, updated_at = now()
    where establishment_id = p_establishment and id = fid;
  end if;
  perform private.audit(p_establishment, case when old.id is null then 'chronic.opened' when f.closed_reason is null then 'chronic.updated' else 'chronic.closed' end, 'chronic_file', fid::text,
    jsonb_build_object('targets', jsonb_build_object('bp', concat_ws('/', p_x ->> 'bp_sys_max', p_x ->> 'bp_dia_max'), 'glucose', concat_ws('-', p_x ->> 'glucose_min', p_x ->> 'glucose_max'), 'hba1c', p_x ->> 'hba1c_max'),
      'was', case when old.id is not null then jsonb_build_object('bp', concat_ws('/', old.bp_sys_max, old.bp_dia_max), 'glucose', concat_ws('-', old.glucose_min, old.glucose_max), 'hba1c', old.hba1c_max) end,
      'next_on', f.next_on, 'closed', f.closed_reason));
  return fid;
exception
  when unique_violation then raise exception 'BN:chronic_open' using errcode = '23505';
  when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range or invalid_datetime_format or datetime_field_overflow then
    raise exception 'BN:chronic_invalid' using errcode = '22023';
end $$;

create or replace function public.add_chronic_check(p_establishment uuid, p_op uuid, p_file uuid, p_x jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('chronic', p_file, 'check', p_x); done jsonb; f public.chronic_files; d date; nxt date; today date := private.haiti_today(); kid bigint;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_care(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  select * into f from public.chronic_files where establishment_id = p_establishment and id = p_file and status = 'open' for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  d := coalesce(nullif(p_x ->> 'seen_on', '')::date, today);
  nxt := nullif(p_x ->> 'next_on', '')::date;
  if d > today or d < today - 3660 or nxt <= today then raise exception 'BN:chronic_dates' using errcode = '22023'; end if;
  insert into public.chronic_checks (establishment_id, file_id, seen_on, bp_sys, bp_dia, glucose, glucose_when, hba1c, weight_kg, meds, notes)
  values (p_establishment, p_file, d, nullif(p_x ->> 'bp_sys', '')::smallint, nullif(p_x ->> 'bp_dia', '')::smallint, nullif(p_x ->> 'glucose', '')::smallint,
    case when nullif(p_x ->> 'glucose', '') is not null then coalesce(nullif(p_x ->> 'glucose_when', ''), 'other') end, nullif(p_x ->> 'hba1c', '')::numeric,
    nullif(p_x ->> 'weight_kg', '')::numeric, nullif(p_x ->> 'meds', ''), private.text_or_null(p_x ->> 'notes'))
  returning id into kid;
  -- yon ansyen vizit yo antre an reta pa efase randevou ki deja la
  update public.chronic_files set next_on = coalesce(nxt, case when d >= next_on then null else next_on end), updated_at = now()
  where establishment_id = p_establishment and id = p_file;
  perform private.audit(p_establishment, 'chronic.checked', 'chronic_file', p_file::text, jsonb_build_object('check', kid));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('id', kid));
exception when check_violation or invalid_text_representation or numeric_value_out_of_range or invalid_datetime_format or datetime_field_overflow then
  raise exception 'BN:chronic_invalid' using errcode = '22023';
end $$;

create or replace function public.void_chronic_check(p_establishment uuid, p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_care(p_establishment);
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  update public.chronic_checks set voided_at = now(), voided_by = auth.uid(), void_reason = left(btrim(p_reason), 300)
  where establishment_id = p_establishment and id = p_id and voided_at is null;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.audit(p_establishment, 'chronic.voided', 'chronic_check', p_id::text, jsonb_build_object('reason', btrim(p_reason)));
end $$;

-- Lis swivi a: moun ki an reta yo an premye. Dènye chif chak mezi.
create or replace function public.chronic_list(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'clinical.view');
  perform private.require_care(p_establishment);
  return jsonb_build_object('today', private.haiti_today(),
    'total', (select count(*) from public.chronic_files f join public.patients p on p.establishment_id = f.establishment_id and p.id = f.patient_id
      where f.establishment_id = p_establishment and f.status = 'open' and p.is_active),
    'items', coalesce((select jsonb_agg(x order by x ->> 'next_on' nulls first) from (
      select jsonb_build_object('id', f.id, 'patient', jsonb_build_object('id', p.id, 'first_name', p.first_name, 'last_name', p.last_name, 'record_no', p.record_no, 'phone', p.phone),
        'conditions', f.conditions, 'other', f.other, 'next_on', f.next_on, 'bp_sys_max', f.bp_sys_max, 'bp_dia_max', f.bp_dia_max,
        'glucose_min', f.glucose_min, 'glucose_max', f.glucose_max, 'hba1c_max', f.hba1c_max, 'last_on', l.seen_on,
        'bp_sys', b.bp_sys, 'bp_dia', b.bp_dia, 'glucose', g.glucose, 'hba1c', h.hba1c) x
      from public.chronic_files f
      join public.patients p on p.establishment_id = f.establishment_id and p.id = f.patient_id and p.is_active
      left join lateral (select k.seen_on from public.chronic_checks k where k.establishment_id = f.establishment_id and k.file_id = f.id and k.voided_at is null order by k.seen_on desc limit 1) l on true
      left join lateral (select k.bp_sys, k.bp_dia from public.chronic_checks k where k.establishment_id = f.establishment_id and k.file_id = f.id and k.voided_at is null and k.bp_sys is not null order by k.seen_on desc, k.id desc limit 1) b on true
      left join lateral (select k.glucose from public.chronic_checks k where k.establishment_id = f.establishment_id and k.file_id = f.id and k.voided_at is null and k.glucose_when = 'fasting' order by k.seen_on desc, k.id desc limit 1) g on true
      left join lateral (select k.hba1c from public.chronic_checks k where k.establishment_id = f.establishment_id and k.file_id = f.id and k.voided_at is null and k.hba1c is not null order by k.seen_on desc, k.id desc limit 1) h on true
      where f.establishment_id = p_establishment and f.status = 'open'
      order by f.next_on nulls first
      limit 500) t), '[]'));  -- shortcut: 500 premye yo (total la di si gen plis), mete paj lè yon klinik depase sa
end $$;
revoke all on function public.patient_chronic(uuid, uuid), public.save_chronic_file(uuid, uuid, jsonb), public.add_chronic_check(uuid, uuid, uuid, jsonb),
  public.void_chronic_check(uuid, bigint, text), public.chronic_list(uuid) from public, anon, authenticated;
grant execute on function public.patient_chronic(uuid, uuid), public.save_chronic_file(uuid, uuid, jsonb), public.add_chronic_check(uuid, uuid, uuid, jsonb),
  public.void_chronic_check(uuid, bigint, text), public.chronic_list(uuid) to authenticated;

-- ===== migrations/0040_rx_code.sql =====
-- Kòd sou òdonans lan: nenpòt famasi ki sou BN Santé ka jwenn òdonans lan ak kòd ki ekri sou papye a.
-- Famasi a wè SÈLMAN: klinik la, moun ki ekri l, non pasyan an ak medikaman yo. Pa gen alèji, dyagnostik, telefòn ni nimewo dosye.
-- Kòd la: 10 karaktè owaza (50 bit). Yon moun ki rate 20 kòd nan 10 minit dwe tann.

create or replace function private.rx_code() returns text language sql volatile set search_path = '' as $$
  select string_agg(substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', (get_byte(u.b, i) & 31) + 1, 1), '' order by i)
  from (select uuid_send(gen_random_uuid()) b) u, unnest(array[0,1,2,3,4,5,10,11,12,13]) i;
$$;
-- Ansyen òdonans yo jwenn yon kòd tou (valè pa defo a kalkile pou chak liy)
alter table public.prescriptions add column if not exists code text not null default private.rx_code();
create unique index if not exists prescriptions_code on public.prescriptions (code);

-- Kòd la pa janm chanje
create or replace function private.rx_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or old.status <> 'active'
     or (new.rx_no, new.visit_id, new.patient_id, new.prescriber_id, new.allergy_override, new.created_at, new.code)
        is distinct from (old.rx_no, old.visit_id, old.patient_id, old.prescriber_id, old.allergy_override, old.created_at, old.code) then
    raise exception 'BN:append_only' using errcode = '42501';
  end if;
  return new;
end $$;

-- Ki famasi ki bay ki medikaman. Yon erè pa efase: yo anile l ak yon rezon.
create table if not exists public.rx_fills (
  id bigint generated always as identity primary key,
  establishment_id uuid not null,                   -- klinik ki ekri òdonans lan
  prescription_id uuid not null,
  line_id bigint not null,
  pharmacy_id uuid not null references public.establishments (id) on delete restrict,
  filled_by uuid not null,
  filled_at timestamptz not null default now(),
  voided_by uuid,
  voided_at timestamptz,
  void_reason text check (length(void_reason) <= 300),
  check (voided_at is null or length(btrim(coalesce(void_reason, ''))) >= 3),
  foreign key (establishment_id, prescription_id) references public.prescriptions (establishment_id, id) on delete restrict,
  foreign key (establishment_id, line_id) references public.prescription_lines (establishment_id, id) on delete restrict
);
create unique index if not exists rx_fills_once on public.rx_fills (establishment_id, line_id) where voided_at is null;
create index if not exists rx_fills_rx on public.rx_fills (establishment_id, prescription_id);
create index if not exists rx_fills_pharmacy on public.rx_fills (pharmacy_id);

create table if not exists public.rx_code_misses (
  user_id uuid not null,
  at timestamptz not null default now()
);
create index if not exists rx_code_misses_user on public.rx_code_misses (user_id, at);

alter table public.rx_fills enable row level security;
alter table public.rx_code_misses enable row level security;
revoke all on public.rx_fills, public.rx_code_misses from public, anon, authenticated;

-- Klinik la wè kòd la, ak ki famasi ki bay chak medikaman
create or replace function private.rx_json(x public.prescriptions) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', x.id, 'rx_no', x.rx_no, 'visit_id', x.visit_id, 'patient_id', x.patient_id, 'status', x.status, 'code', x.code,
    'allergy_override', x.allergy_override, 'cancel_reason', x.cancel_reason, 'at', x.created_at, 'closed_at', x.closed_at,
    'prescriber', (select u.email from auth.users u where u.id = x.prescriber_id),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('product_id', l.product_id, 'drug', l.drug, 'dose', l.dose, 'dose_unit', l.dose_unit,
        'route', l.route, 'frequency', l.frequency, 'duration_days', l.duration_days, 'quantity', l.quantity,
        'instructions', l.instructions, 'high_alert', l.high_alert,
        'given', (select jsonb_build_object('at', f.filled_at, 'by', e.name) from public.rx_fills f join public.establishments e on e.id = f.pharmacy_id
          where f.establishment_id = l.establishment_id and f.line_id = l.id and f.voided_at is null)) order by l.id)
      from public.prescription_lines l where l.establishment_id = x.establishment_id and l.prescription_id = x.id), '[]'));
$$;

-- Menm fonksyon ak 0021; li refize tou lè yon famasi deja bay tout medikaman yo
create or replace function public.dispense_prescription(p_establishment uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare rx public.prescriptions;
begin
  perform private.require_write(p_establishment, 'rx.dispense');
  perform private.require_clinic(p_establishment);
  update public.prescriptions set status = 'dispensed', closed_by = auth.uid(), closed_at = now()
  where establishment_id = p_establishment and id = p_id and status = 'active' returning * into rx;
  if not found or not exists (select 1 from public.prescription_lines l where l.establishment_id = p_establishment and l.prescription_id = p_id
      and not exists (select 1 from public.rx_fills f where f.establishment_id = p_establishment and f.line_id = l.id and f.voided_at is null)) then
    raise exception 'BN:rx_state' using errcode = '22023';
  end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, rx.patient_id, auth.uid(), 'rx');
  perform private.audit(p_establishment, 'rx.dispensed', 'prescription', rx.id::text, jsonb_build_object('rx_no', rx.rx_no));
  return private.rx_json(rx);
end $$;

-- ---------- Bò famasi a ----------
-- stock.regulated = pwopriyetè, manadjè, famasyen. Kesye pa wè òdonans.
create or replace function private.rx_find(p uuid, p_code text) returns public.prescriptions
language plpgsql volatile security definer set search_path = '' as $$
declare rx public.prescriptions; c text;
begin
  perform private.require_user();
  if not private.has_permission(p, 'stock.regulated') or not exists (select 1 from public.establishments where id = p and kind = 'pharmacy') then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('rx_code' || auth.uid()::text, 0));  -- demann an paralèl pa ka sote limit la
  if (select count(*) from public.rx_code_misses where user_id = auth.uid() and at > now() - interval '10 minutes') >= 20 then
    raise exception 'BN:rx_code_wait' using errcode = 'P0001';
  end if;
  c := translate(upper(regexp_replace(coalesce(left(p_code, 64), ''), '[^0-9A-Za-z]', '', 'g')), 'OIL', '011');
  select * into rx from public.prescriptions where code = c for update;
  if rx.id is null then
    delete from public.rx_code_misses where user_id = auth.uid() and at < now() - interval '1 day';
    insert into public.rx_code_misses (user_id) values (auth.uid());
  end if;
  return rx;
end $$;

create or replace function private.rx_for_pharmacy(p uuid, x public.prescriptions) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('status', x.status, 'code', x.code, 'rx_no', x.rx_no, 'at', x.created_at,
    'clinic', (select jsonb_build_object('name', e.name, 'phone', e.phone) from public.establishments e where e.id = x.establishment_id),
    'patient', (select jsonb_build_object('first_name', q.first_name, 'last_name', q.last_name) from public.patients q where q.establishment_id = x.establishment_id and q.id = x.patient_id),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'drug', l.drug, 'dose', l.dose, 'dose_unit', l.dose_unit, 'route', l.route,
        'frequency', l.frequency, 'duration_days', l.duration_days, 'quantity', l.quantity, 'instructions', l.instructions, 'high_alert', l.high_alert,
        'given', (select jsonb_build_object('at', f.filled_at, 'here', f.pharmacy_id = p) from public.rx_fills f
          where f.establishment_id = l.establishment_id and f.line_id = l.id and f.voided_at is null)) order by l.id)
      from public.prescription_lines l where l.establishment_id = x.establishment_id and l.prescription_id = x.id), '[]'));
$$;

-- Yon kòd ki pa bon pa leve erè: konsa esè a konte menm si anyen pa jwenn.
create or replace function public.rx_code_open(p_establishment uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare rx public.prescriptions := private.rx_find(p_establishment, p_code);
begin
  if rx.id is null then return jsonb_build_object('status', 'not_found'); end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (rx.establishment_id, rx.patient_id, auth.uid(), 'rx');
  return private.rx_for_pharmacy(p_establishment, rx);
end $$;

create or replace function public.rx_code_give(p_establishment uuid, p_code text, p_lines bigint[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare rx public.prescriptions; n int; ids bigint[] := array(select distinct x from unnest(p_lines) x where x is not null);
begin
  perform private.require_write(p_establishment, 'stock.regulated');
  rx := private.rx_find(p_establishment, p_code);
  if rx.id is null then return jsonb_build_object('status', 'not_found'); end if;
  if rx.status <> 'active' then raise exception 'BN:rx_state' using errcode = '22023'; end if;
  if cardinality(ids) = 0 or cardinality(ids) <> (select count(*) from public.prescription_lines l
      where l.establishment_id = rx.establishment_id and l.prescription_id = rx.id and l.id = any (ids)) then
    raise exception 'BN:rx_invalid' using errcode = '22023';
  end if;
  if exists (select 1 from public.rx_fills f where f.establishment_id = rx.establishment_id and f.line_id = any (ids)
      and f.voided_at is null and f.pharmacy_id <> p_establishment) then
    raise exception 'BN:rx_given' using errcode = '22023';
  end if;
  -- Doub klik oswa repons ki pèdi: sa famasi sa a deja make a pa make de fwa
  insert into public.rx_fills (establishment_id, prescription_id, line_id, pharmacy_id, filled_by)
  select rx.establishment_id, rx.id, i, p_establishment, auth.uid() from unnest(ids) i
  on conflict (establishment_id, line_id) where voided_at is null do nothing;
  get diagnostics n = row_count;
  if n > 0 then
    perform private.audit(rx.establishment_id, 'rx.code_given', 'prescription', rx.id::text, jsonb_build_object('rx_no', rx.rx_no, 'lines', n));
    perform private.audit(p_establishment, 'rx.code_given', 'prescription', rx.id::text, jsonb_build_object('rx_no', rx.rx_no, 'lines', n));
  end if;
  return private.rx_for_pharmacy(p_establishment, rx);
end $$;

-- Famasi a te make yon medikaman pa erè: pasyan an dwe ka jwenn li yon lòt kote
create or replace function public.rx_code_undo(p_establishment uuid, p_code text, p_line bigint, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare rx public.prescriptions;
begin
  perform private.require_write(p_establishment, 'stock.regulated');
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  rx := private.rx_find(p_establishment, p_code);
  if rx.id is null then return jsonb_build_object('status', 'not_found'); end if;
  update public.rx_fills set voided_at = now(), voided_by = auth.uid(), void_reason = left(btrim(p_reason), 300)
  where establishment_id = rx.establishment_id and prescription_id = rx.id and line_id = p_line and pharmacy_id = p_establishment and voided_at is null;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.audit(rx.establishment_id, 'rx.code_undone', 'prescription', rx.id::text, jsonb_build_object('rx_no', rx.rx_no));
  perform private.audit(p_establishment, 'rx.code_undone', 'prescription', rx.id::text, jsonb_build_object('rx_no', rx.rx_no));
  return private.rx_for_pharmacy(p_establishment, rx);
end $$;

revoke all on function private.rx_code(), private.rx_find(uuid, text), private.rx_for_pharmacy(uuid, public.prescriptions) from public, anon, authenticated;
revoke all on function public.rx_code_open(uuid, text), public.rx_code_give(uuid, text, bigint[]), public.rx_code_undo(uuid, text, bigint, text) from public, anon, authenticated;
grant execute on function public.rx_code_open(uuid, text), public.rx_code_give(uuid, text, bigint[]), public.rx_code_undo(uuid, text, bigint, text) to authenticated;

-- ===== migrations/0041_patient_link.sql =====
-- Dosye pasyan an sou telefòn li: yon lyen pèsonèl + yon kòd sekrè 6 chif. Li ka li sèlman.
-- Pasyan an wè: non li, klinik la, pwochen randevou yo, òdonans yo, vaksen yo. PA GEN rezilta laboratwa, nòt, dyagnostik, alèji ni maladi.
-- Baz la kenbe sèlman anprent (hash) lyen an ak kòd la: pèsonn pa ka li yo ankò apre yo fin kreye.
-- 5 move kòd youn apre lòt bloke lyen an nèt; klinik la dwe fè yon lòt. Yon lyen dire 1 an.

create table if not exists public.patient_links (
  establishment_id uuid not null,
  patient_id uuid not null,
  token_hash bytea not null unique,
  pin_hash text not null,
  misses smallint not null default 0,
  opens int not null default 0,
  last_opened_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '1 year',
  primary key (establishment_id, patient_id),          -- yon sèl lyen pa pasyan: yon nouvo ranplase ansyen an
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict
);
alter table public.patient_links enable row level security;
revoke all on public.patient_links from public, anon, authenticated;

-- Doktè ak enfimyè sèlman: moun ki kreye lyen an wè kòd la, kidonk li ta ka louvri dosye a.
create or replace function public.patient_link_make(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare tok text := private.rx_code() || private.rx_code(); b bytea := extensions.gen_random_bytes(4); pin text;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_care(p_establishment);
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient and is_active) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  pin := lpad(((get_byte(b, 0)::bigint * 16777216 + get_byte(b, 1) * 65536 + get_byte(b, 2) * 256 + get_byte(b, 3)) % 1000000)::text, 6, '0');
  insert into public.patient_links (establishment_id, patient_id, token_hash, pin_hash, created_by)
  values (p_establishment, p_patient, extensions.digest(tok, 'sha256'), extensions.crypt(pin, extensions.gen_salt('bf', 8)), auth.uid())
  on conflict (establishment_id, patient_id) do update set token_hash = excluded.token_hash, pin_hash = excluded.pin_hash, misses = 0, opens = 0,
    last_opened_at = null, created_by = excluded.created_by, created_at = now(), expires_at = now() + interval '1 year';
  perform private.audit(p_establishment, 'patient.link_made', 'patient', p_patient::text, '{}');
  return jsonb_build_object('token', tok, 'pin', pin);
end $$;

create or replace function public.patient_link_status(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'clinical.view');
  perform private.require_care(p_establishment);
  return coalesce((select jsonb_build_object('created_at', l.created_at, 'expires_at', l.expires_at, 'last_opened_at', l.last_opened_at, 'opens', l.opens,
      'state', case when l.misses >= 5 then 'blocked' when l.expires_at <= now() then 'expired' else 'open' end)
    from public.patient_links l where l.establishment_id = p_establishment and l.patient_id = p_patient), '{"state":"none"}');
end $$;

-- Fèmen pa mande yon abònman aktif: yon klinik dwe toujou ka koupe yon aksè
create or replace function public.patient_link_close(p_establishment uuid, p_patient uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'clinical.write');
  perform private.require_care(p_establishment);
  delete from public.patient_links where establishment_id = p_establishment and patient_id = p_patient;
  if found then perform private.audit(p_establishment, 'patient.link_closed', 'patient', p_patient::text, '{}'); end if;
end $$;

-- Piblik (san kont). Yon move kòd pa leve erè: konsa esè a konte. "for update" fè esè an paralèl pase youn apre lòt.
create or replace function public.patient_link_open(p_token text, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.patient_links; p public.patients; e public.establishments;
begin
  select * into l from public.patient_links where token_hash = extensions.digest(upper(left(coalesce(p_token, ''), 40)), 'sha256') for update;
  if l.patient_id is null or l.expires_at <= now() then return '{"status":"closed"}'; end if;
  select * into p from public.patients where establishment_id = l.establishment_id and id = l.patient_id and is_active;
  select * into e from public.establishments where id = l.establishment_id and verification <> 'suspended';
  if p.id is null or e.id is null then return '{"status":"closed"}'; end if;
  if l.misses >= 5 then return '{"status":"blocked"}'; end if;
  if coalesce(p_pin, '') !~ '^[0-9]{6}$' or extensions.crypt(p_pin, l.pin_hash) <> l.pin_hash then
    update public.patient_links set misses = misses + 1 where establishment_id = l.establishment_id and patient_id = l.patient_id;
    return case when l.misses >= 4 then '{"status":"blocked"}'::jsonb else jsonb_build_object('status', 'wrong', 'left', 4 - l.misses) end;
  end if;
  update public.patient_links set misses = 0, opens = opens + 1, last_opened_at = now() where establishment_id = l.establishment_id and patient_id = l.patient_id;
  return jsonb_build_object('status', 'ok', 'today', private.haiti_today(),
    'patient', jsonb_build_object('first_name', p.first_name, 'last_name', p.last_name, 'record_no', p.record_no),
    'clinic', jsonb_build_object('name', e.name, 'phone', e.phone),
    'appointments', coalesce((select jsonb_agg(x order by x ->> 'at') from (
      select jsonb_build_object('at', a.starts_at, 'service', s.name) x from public.appointments a
      left join public.services s on s.establishment_id = a.establishment_id and s.id = a.service_id
      where a.establishment_id = p.establishment_id and a.patient_id = p.id and a.status = 'booked' and a.starts_at >= now() - interval '2 hours'
      order by a.starts_at limit 10) q), '[]'),
    'prescriptions', coalesce((select jsonb_agg(x order by x ->> 'at' desc) from (
      select jsonb_build_object('rx_no', r.rx_no, 'at', r.created_at, 'status', r.status, 'code', r.code,
        'lines', (select jsonb_agg(jsonb_build_object('drug', i.drug, 'dose', i.dose, 'dose_unit', i.dose_unit, 'route', i.route, 'frequency', i.frequency,
            'duration_days', i.duration_days, 'quantity', i.quantity, 'instructions', i.instructions,
            'given', exists (select 1 from public.rx_fills f where f.establishment_id = i.establishment_id and f.line_id = i.id and f.voided_at is null)) order by i.id)
          from public.prescription_lines i where i.establishment_id = r.establishment_id and i.prescription_id = r.id)) x
      from public.prescriptions r where r.establishment_id = p.establishment_id and r.patient_id = p.id and r.status <> 'cancelled'
      order by r.created_at desc limit 20) q), '[]'),
    'vaccines', coalesce((select jsonb_agg(jsonb_build_object('series', v.series, 'dose_no', v.dose_no, 'on', g.given_on) order by g.given_on desc, g.id desc)
      from public.vaccinations g join public.vaccines v on v.establishment_id = g.establishment_id and v.id = g.vaccine_id
      where g.establishment_id = p.establishment_id and g.patient_id = p.id
        and not exists (select 1 from public.vaccination_voids d where d.vaccination_id = g.id)), '[]'));
end $$;

revoke all on function public.patient_link_make(uuid, uuid), public.patient_link_status(uuid, uuid), public.patient_link_close(uuid, uuid), public.patient_link_open(text, text) from public, anon, authenticated;
grant execute on function public.patient_link_make(uuid, uuid), public.patient_link_status(uuid, uuid), public.patient_link_close(uuid, uuid) to authenticated;
grant execute on function public.patient_link_open(text, text) to anon, authenticated;

-- ===== migrations/0042_reagents.sql =====
-- Reyaktif ak materyèl laboratwa: menm stock ak famasi a (lo, dat, minimòm), yon kategori ak yon rezon « sèvi nan travay ».
-- Teknisyen an wè stock la epi retire reyaktif sèlman (stock.use); pwopriyetè/manadjè jere pwodui ak acha.
alter table public.products drop constraint if exists products_category_check;
alter table public.products add constraint products_category_check check (category in ('pain','antibiotic','vitamin','digestive','care','reagent','other'));
alter table public.stock_movements drop constraint if exists stock_movements_reason_check;
alter table public.stock_movements add constraint stock_movements_reason_check check (reason in ('used','damaged','expired','loss','supplier_return','other'));
create index if not exists movements_used_idx on public.stock_movements (establishment_id, created_at) where reason = 'used';

insert into public.role_permissions (role, permission) values
  ('lab_tech', 'catalog.view'), ('lab_tech', 'stock.view'), ('lab_tech', 'stock.use') on conflict do nothing;

create or replace function public.stock_out(p_establishment uuid, p_op uuid, p_lot uuid, p_level text, p_quantity bigint, p_reason text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','out','lot',p_lot,'level',p_level,'q',p_quantity,'reason',p_reason,'note',p_note);
  done jsonb; l record; un record; mid bigint; full_move boolean;
begin
  full_move := private.has_permission(p_establishment, 'stock.move');
  perform private.require_write(p_establishment, case when full_move then 'stock.move' else 'stock.use' end);
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  select lt.*, pr.is_regulated, pr.category into l from public.lots lt join public.products pr on pr.establishment_id = lt.establishment_id and pr.id = lt.product_id
    where lt.establishment_id = p_establishment and lt.id = p_lot for update of lt;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  -- Teknisyen lab: reyaktif sèlman, pa medikaman
  if not full_move and l.category <> 'reagent' then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  perform private.require_regulated(p_establishment, l.is_regulated);
  select * into un from public.product_units where establishment_id = p_establishment and product_id = l.product_id and level = p_level;
  if not found then raise exception 'BN:invalid_units' using errcode = '22023'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000000 then raise exception 'BN:invalid_quantity' using errcode = '22023'; end if;
  if p_reason is null then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  if p_reason in ('loss','other') and private.text_or_null(p_note) is null then raise exception 'BN:note_required' using errcode = '22023'; end if;
  insert into public.stock_movements (establishment_id, product_id, lot_id, op_id, kind, delta, unit_level, unit_factor, reason, note, actor_id)
  values (p_establishment, l.product_id, p_lot, p_op, 'out', -(p_quantity * un.factor), un.level, un.factor, p_reason, private.text_or_null(p_note), auth.uid())
  returning id into mid;
  return private.remember(p_establishment, p_op, request, jsonb_build_object('movement_id', mid));
end $$;

create or replace function public.demand_history(p_establishment uuid, p_days int default 90) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare tz constant text := 'America/Port-au-Prince'; today date := private.haiti_today(); res jsonb;
begin
  perform private.require_user();
  if not (private.has_permission(p_establishment, 'catalog.view') and private.has_permission(p_establishment, 'stock.view')) then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  if p_days is null or p_days < 14 or p_days > 365 then raise exception 'BN:invalid_range' using errcode = '22023'; end if;

  with
  -- Yon reyaktif pa vann: sa ki « sèvi nan travay » konte kòm itilizasyon
  s as (select t.product_id, t.ago, sum(t.qty)::bigint as qty from (
    select sl.product_id, (today - (sa.created_at at time zone tz)::date) as ago, sum(sl.quantity * sl.unit_factor)::bigint as qty
    from public.sales sa join public.sale_lines sl on sl.establishment_id = sa.establishment_id and sl.sale_id = sa.id
    where sa.establishment_id = p_establishment
      and (sa.created_at at time zone tz)::date between today - (p_days - 1) and today
      and not exists (select 1 from public.sale_voids v where v.establishment_id = sa.establishment_id and v.sale_id = sa.id)
    group by 1, 2
    union all
    select m.product_id, (today - (m.created_at at time zone tz)::date), sum(-m.delta)::bigint
    from public.stock_movements m
    where m.establishment_id = p_establishment and m.kind = 'out' and m.reason = 'used'
      and (m.created_at at time zone tz)::date between today - (p_days - 1) and today
    group by 1, 2) t group by 1, 2),
  r as (
    select sl.product_id, sum(rl.quantity * sl.unit_factor)::bigint as qty
    from public.sale_returns rt
    join public.return_lines rl on rl.establishment_id = rt.establishment_id and rl.return_id = rt.id
    join public.sale_lines sl on sl.establishment_id = rl.establishment_id and sl.sale_id = rl.sale_id and sl.line_no = rl.line_no
    where rt.establishment_id = p_establishment and (rt.created_at at time zone tz)::date between today - (p_days - 1) and today
    group by 1),
  inc as (
    select pl.product_id,
      sum(greatest(pl.quantity - private.po_received(p_establishment, pl.po_id, pl.line_no), 0)
          * coalesce((select u.factor from public.product_units u where u.establishment_id = pl.establishment_id and u.product_id = pl.product_id and u.level = pl.level), 1))::bigint as qty
    from public.po_lines pl join public.purchase_orders po on po.establishment_id = pl.establishment_id and po.id = pl.po_id
    where pl.establishment_id = p_establishment and po.status in ('ordered', 'partial')
    group by 1)
  select jsonb_build_object(
    'today', today, 'days', p_days,
    'first_sale_day', least((select min((created_at at time zone tz)::date) from public.sales where establishment_id = p_establishment),
      (select min((created_at at time zone tz)::date) from public.stock_movements where establishment_id = p_establishment and reason = 'used')),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', x.product_id, 'daily', x.daily, 'returned', coalesce(r.qty, 0)) order by x.product_id)
      from (select product_id, jsonb_agg(jsonb_build_array(ago, qty) order by ago) daily from s group by product_id) x
      left join r on r.product_id = x.product_id), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('id', product_id, 'qty', qty) order by product_id) from inc where qty > 0), '[]'::jsonb)
  ) into res;
  return res;
end $$;

-- ===== migrations/0043_feedback.sql =====
-- Konsèy, kritik ak pwoblèm: tout manm ekip la ka ekri BN (Mesaj BN rete pou pwopriyetè/manadjè).
-- Yo rive nan menm fil la, ak yon kòd devan ("BN:feedback_advice"), kidonk admin nan ka reponn.
create or replace function public.feedback_send(p_establishment uuid, p_kind text, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare sent int; mine int;
begin
  perform private.require_user();
  if not (p_establishment = any (private.my_establishments())) then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('advice','critique','problem') or char_length(btrim(coalesce(p_body, ''))) not between 3 and 900 then
    raise exception 'BN:invalid_message' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('feedback:' || p_establishment::text, 0));
  -- Limit support_send se 20 pa è: nou kite 5 plas pou pwopriyetè a
  select count(*), count(*) filter (where author_id = auth.uid()) into sent, mine from public.support_messages
    where establishment_id = p_establishment and not from_bn and created_at > now() - interval '1 hour';
  if mine >= 5 or sent >= 15 then raise exception 'BN:rate' using errcode = '22023'; end if;
  insert into public.support_messages (establishment_id, from_bn, body, author_id)
  values (p_establishment, false, 'BN:feedback_' || p_kind || E'\n' || btrim(p_body), auth.uid());
end $$;
revoke all on function public.feedback_send(uuid, text, text) from public, anon;
grant execute on function public.feedback_send(uuid, text, text) to authenticated;

-- ===== migrations/0044_direct_default_categories.sql =====
-- 1) Vann dirèk se mòd nòmal la: pèsonn pa oblije ouvri yon kès. Kès la rete yon chwa, pou tout ekip la oswa pou yon sèl moun.
-- 2) Pwodui ki pa medikaman: kosmetik, ijyèn, tibebe, manje ak bwason, aparèy.
alter table public.sales_settings alter column cash_mode set default 'direct';
insert into public.sales_settings (establishment_id) select id from public.establishments on conflict do nothing;
-- Etablisman ki pa t janm ouvri yon vrè kès epi ki pa t janm chwazi yon mòd: yo pase an dirèk. Lòt yo rete jan yo ye.
update public.sales_settings s set cash_mode = 'direct', updated_at = now()
where s.cash_mode = 'register'
  and not exists (select 1 from public.cash_sessions c where c.establishment_id = s.establishment_id and not c.is_direct)
  and not exists (select 1 from public.audit_log a where a.establishment_id = s.establishment_id and a.action = 'sales.cash_mode');

create or replace function private.default_sales_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.sales_settings (establishment_id) values (new.id) on conflict do nothing;
  return new;
end $$;
revoke all on function private.default_sales_settings() from public, anon, authenticated;
create or replace trigger establishments_sales_settings after insert on public.establishments for each row execute function private.default_sales_settings();

-- Yon moun ki t ap vann dirèk ka ouvri yon vrè kès nenpòt lè: kès dirèk li a fèmen poukont li.
create or replace function public.open_cash(p_establishment uuid, p_op uuid, p_opening jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','cash_open','x',p_opening); done jsonb; sid uuid; amounts jsonb; last_counted jsonb;
begin
  perform private.require_write(p_establishment, 'cash.own');
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  amounts := private.check_cash_amounts(p_opening);
  perform pg_advisory_xact_lock(hashtextextended('cash:' || p_establishment::text || auth.uid()::text, 0));
  -- Lajan ouvèti a se dènye kont kès la. Sèlman yon apwobatè ka ouvri ak yon lòt montan. (Yon kès dirèk pa janm konte.)
  select cs.counted into last_counted from public.cash_sessions cs
    where cs.establishment_id = p_establishment and cs.closed_at is not null and not cs.is_direct order by cs.closed_at desc, cs.id desc limit 1;
  if last_counted is not null and amounts is distinct from private.check_cash_amounts(last_counted)
     and not private.has_permission(p_establishment, 'sales.approve') then
    raise exception 'BN:opening_mismatch' using errcode = '42501';
  end if;
  update public.cash_sessions set closed_by = auth.uid(), closed_at = clock_timestamp()
    where establishment_id = p_establishment and opened_by = auth.uid() and closed_at is null and is_direct;
  if exists (select 1 from public.cash_sessions where establishment_id = p_establishment and opened_by = auth.uid() and closed_at is null) then
    raise exception 'BN:cash_already_open' using errcode = 'P0001';
  end if;
  insert into public.cash_sessions (establishment_id, opened_by, opening) values (p_establishment, auth.uid(), amounts) returning id into sid;
  perform private.audit(p_establishment, 'cash.opened', 'cash', sid::text, jsonb_build_object('opening', amounts));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('session_id', sid));
end $$;
revoke all on function public.open_cash(uuid, uuid, jsonb) from public, anon;
grant execute on function public.open_cash(uuid, uuid, jsonb) to authenticated;

alter table public.products drop constraint if exists products_category_check;
alter table public.products add constraint products_category_check check (category in
  ('pain','antibiotic','vitamin','digestive','care','cosmetic','hygiene','baby','food','equipment','reagent','other'));

-- ===== migrations/0045_accounting.sql =====
-- Kontablite doub ekriti.
--  * Jounal la SOTI nan operasyon yo menm (vant, retou, acha, stock, depans, fakti klinik, kès). Tablo sa yo se ajoute sèlman:
--    menm operasyon = menm ekriti, pa gen anyen pou « senkwonize » epi pèsonn pa ka bliye pase yon ekriti.
--  * Tout montan an HTG, ak to jou operasyon an (private.rate_log), pou yon ansyen rapò pa chanje lè to a chanje.
--  * Sa app la pa ka konnen (apò, prè, ekipman, amòtisman, lajan ki ale labank) antre ak yon ekriti alamen, ki dwe balanse.
--  * Yon koreksyon se yon ekriti envès; anyen pa efase. Yon peryòd fèmen pa aksepte ekriti ni depans nan dat li.
--  * Dwa: menm ak finans yo (reports.finance + costs.view).

-- ---------- To chanj nan tan ----------
create table if not exists private.rate_log (
  id bigint generated always as identity primary key,
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  usd_rate bigint, dop_rate bigint,
  at timestamptz not null default now()
);
create index if not exists rate_log_idx on private.rate_log (establishment_id, at desc, id desc);
revoke all on private.rate_log from public, anon, authenticated;
alter table private.rate_log enable row level security;
create or replace function private.log_rate() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.usd_rate is not null or new.dop_rate is not null) and (tg_op = 'INSERT' or (old.usd_rate, old.dop_rate) is distinct from (new.usd_rate, new.dop_rate)) then
    insert into private.rate_log (establishment_id, usd_rate, dop_rate) values (new.establishment_id, new.usd_rate, new.dop_rate);
  end if;
  return new;
end $$;
create or replace trigger settings_rate_log after insert or update on public.sales_settings for each row execute function private.log_rate();
insert into private.rate_log (establishment_id, usd_rate, dop_rate)
  select establishment_id, usd_rate, dop_rate from public.sales_settings s
  where (usd_rate is not null or dop_rate is not null) and not exists (select 1 from private.rate_log l where l.establishment_id = s.establishment_id);

-- To ki te valab lè operasyon an fèt; si pa t gen to ankò, premye to yo te mete a. Null = pa janm gen to.
create or replace function private.htg_at(p uuid, cur public.currency_code, amount bigint, t timestamptz) returns bigint
language sql stable security definer set search_path = '' as $$
  select case when amount is null or cur = 'HTG' then amount else round(amount::numeric * coalesce(
    (select case cur when 'USD' then usd_rate else dop_rate end from private.rate_log where establishment_id = p and at <= t
      and case cur when 'USD' then usd_rate else dop_rate end is not null order by at desc, id desc limit 1),
    (select case cur when 'USD' then usd_rate else dop_rate end from private.rate_log where establishment_id = p
      and case cur when 'USD' then usd_rate else dop_rate end is not null order by at, id limit 1)) / 1000000)::bigint end;
$$;

-- ---------- Dat ki te manke sou fakti yo ----------
alter table public.invoices add column if not exists voided_at timestamptz;
alter table public.invoices add column if not exists insurer_paid_at timestamptz;
update public.invoices set voided_at = updated_at where status = 'void' and voided_at is null;
update public.invoices set insurer_paid_at = updated_at where insurer_status = 'paid' and insurer_paid_at is null;
create or replace function private.invoice_dates() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'void' and old.status <> 'void' then new.voided_at := now(); end if;
  if new.insurer_status is distinct from old.insurer_status then new.insurer_paid_at := case when new.insurer_status = 'paid' then now() end; end if;
  return new;
end $$;
create or replace trigger invoices_dates before update on public.invoices for each row execute function private.invoice_dates();

-- ---------- Plan kontab: yon modèl, chak etablisman ka chanje kòd ak non yo oswa ajoute kont ----------
create table if not exists public.acc_accounts (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  key text not null check (key ~ '^[a-z0-9_]{2,40}$'),
  code text not null check (code ~ '^[0-9]{1,8}$'),
  name text check (length(btrim(name)) between 2 and 80),
  type text not null check (type in ('asset','liability','equity','income','expense')),
  updated_by uuid, updated_at timestamptz not null default now(),
  primary key (establishment_id, key)
);
create table if not exists public.acc_settings (
  establishment_id uuid primary key references public.establishments(id) on delete restrict,
  fy_month int not null default 10 check (fy_month between 1 and 12),
  updated_at timestamptz not null default now()
);
create table if not exists public.acc_entries (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null, no bigint not null, day date not null,
  memo text not null check (length(btrim(memo)) between 3 and 200),
  ref text check (length(ref) <= 60),
  reverses uuid, actor_id uuid not null, created_at timestamptz not null default now(),
  primary key (establishment_id, id), unique (establishment_id, no), unique (establishment_id, reverses),
  foreign key (establishment_id, reverses) references public.acc_entries (establishment_id, id)
);
create index if not exists acc_entries_day on public.acc_entries (establishment_id, day);
create table if not exists public.acc_lines (
  establishment_id uuid not null, entry_id uuid not null, line_no int not null,
  account text not null, amount bigint not null check (amount <> 0 and abs(amount) <= 100000000000000),   -- + debi, - kredi
  primary key (establishment_id, entry_id, line_no),
  foreign key (establishment_id, entry_id) references public.acc_entries (establishment_id, id)
);
create table if not exists public.acc_closings (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null, closed_to date not null, snapshot jsonb not null, closed_by uuid not null, closed_at timestamptz not null default now(),
  reopened_by uuid, reopened_at timestamptz, reason text check (length(reason) <= 300),
  primary key (establishment_id, id)
);
do $do$ declare t text; begin
  foreach t in array array['acc_entries','acc_lines'] loop
    execute format('create or replace trigger %I before update or delete on public.%I for each row execute function private.forbid_change()', t || '_append_only', t);
    execute format('create or replace trigger %I before truncate on public.%I for each statement execute function private.forbid_change()', t || '_no_truncate', t);
  end loop;
  foreach t in array array['acc_accounts','acc_settings','acc_entries','acc_lines','acc_closings'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $do$;

create or replace function private.acc_chart(p uuid) returns table (key text, code text, name text, type text, custom boolean)
language sql stable security definer set search_path = '' as $$
  with d(key, code, type) as (values
    ('capital','101','equity'),('owner','108','equity'),('retained','120','equity'),('loan','164','liability'),
    ('equipment','215','asset'),('depreciation','281','asset'),('stock','310','asset'),
    ('suppliers','401','liability'),('customers','411','asset'),('patients','412','asset'),('payroll','421','liability'),('tax_sales','445','liability'),
    ('bank','512','asset'),('cash','530','asset'),('moncash','531','asset'),('natcash','532','asset'),
    ('cogs','607','expense'),('used','602','expense'),('stock_loss','609','expense'),('utilities','605','expense'),('supplies','606','expense'),
    ('rent','613','expense'),('maintenance','615','expense'),('transport','624','expense'),('taxes','630','expense'),('salaries','641','expense'),
    ('cash_diff','657','expense'),('other','658','expense'),('interest','661','expense'),('amortization','681','expense'),
    ('services','706','income'),('sales','707','income'),('returns','709','income'),('discounts','708','income'),('other_income','758','income'))
  select coalesce(d.key, a.key), coalesce(a.code, d.code), a.name, coalesce(d.type, a.type), d.key is null
  from d full join (select * from public.acc_accounts where establishment_id = p) a on a.key = d.key;
$$;
create or replace function private.acc_pay(m text) returns text language sql immutable set search_path = '' as $$
  select case m when 'moncash' then 'moncash' when 'natcash' then 'natcash' when 'bank' then 'bank' when 'check' then 'bank' when 'other' then 'owner' else 'cash' end;
$$;

-- ---------- Tout ekriti yo, jiska yon dat. amt: + debi, - kredi. Null = yon montan ki pa ka konvèti oswa yon pri acha ki manke. ----------
create or replace function private.acc_book(p uuid, p_to date)
returns table (day date, src text, sid text, ref text, memo text, acct text, amt bigint)
language sql stable security definer set search_path = '' as $$
  with z as (select 'America/Port-au-Prince'::text tz),
  -- Pri mwayen yon lo an HTG: tout sòti yo itilize l, kidonk yon lo ki fini kite 0 nan stock la
  cost as (select c.lot_id, sum(private.htg_at(p, c.currency, c.cost_minor, m.created_at))::numeric / sum(c.quantity) unit
    from public.stock_receipt_costs c join public.stock_movements m on m.establishment_id = c.establishment_id and m.id = c.movement_id
    where c.establishment_id = p group by c.lot_id),
  mv as (select m.id, m.created_at, m.kind, m.note, m.delta,
      case when c.movement_id is not null then private.htg_at(p, c.currency, c.cost_minor, m.created_at) else round(m.delta * k.unit)::bigint end v,
      case when m.kind in ('sale','void','return') then 'cogs'
        when m.kind = 'in' then case when exists (select 1 from public.receipt_lines r where r.establishment_id = p and r.movement_id = m.id) then 'suppliers' else 'owner' end
        when m.kind = 'out' and m.reason = 'used' then 'used'
        when m.kind = 'out' and m.reason = 'other' and m.note like 'Transfè: %' then 'owner'
        else 'stock_loss' end other
    from public.stock_movements m left join cost k on k.lot_id = m.lot_id
    left join public.stock_receipt_costs c on c.establishment_id = p and c.movement_id = m.id
    where m.establishment_id = p),
  rt as (select r.*, s.receipt_no, r.refund_minor - coalesce(round(r.refund_minor * s.tax_minor::numeric / nullif(s.total_minor, 0))::bigint, 0) net
    from public.sale_returns r join public.sales s on s.establishment_id = p and s.id = r.sale_id where r.establishment_id = p),
  iv as (select x.*, (t ->> 'gross')::bigint gross, (t ->> 'discount')::bigint disc, (t ->> 'insurer')::bigint ins
    from public.invoices x cross join lateral private.invoice_totals(x) t where x.establishment_id = p and (x.status = 'void' or x.insurer_status = 'paid')),
  ex as (select e.id, e.no, e.category, e.method, e.note, e.spent_on, v.voided_at, private.htg_at(p, e.currency, e.amount_minor, (e.spent_on + 1)::timestamp at time zone 'America/Port-au-Prince') v
    from public.expenses e left join public.expense_voids v on v.establishment_id = p and v.expense_id = e.id where e.establishment_id = p),
  raw(at, src, sid, ref, memo, acct, amt) as (
    -- vant
    select s.created_at, 'sale', s.id::text, s.receipt_no::text, null::text, l.a, l.v from public.sales s
      cross join lateral (values ('customers', s.credit_minor), ('sales', -(s.total_minor - s.tax_minor)), ('tax_sales', -s.tax_minor)) l(a, v) where s.establishment_id = p
    union all select s.created_at, 'sale', s.id::text, s.receipt_no::text, null, private.acc_pay(m.method), m.htg_minor
      from public.money_moves m join public.sales s on s.establishment_id = p and s.id = m.sale_id where m.establishment_id = p and m.kind in ('sale','change')
    union all select v.voided_at, 'sale_void', s.id::text, s.receipt_no::text, v.reason, l.a, l.v from public.sale_voids v join public.sales s on s.establishment_id = p and s.id = v.sale_id
      cross join lateral (values ('customers', -s.credit_minor), ('sales', s.total_minor - s.tax_minor), ('tax_sales', s.tax_minor)) l(a, v) where v.establishment_id = p
    union all select v.voided_at, 'sale_void', v.sale_id::text, s.receipt_no::text, v.reason, private.acc_pay(m.method), m.htg_minor
      from public.money_moves m join public.sale_voids v on v.establishment_id = p and v.sale_id = m.sale_id join public.sales s on s.establishment_id = p and s.id = m.sale_id
      where m.establishment_id = p and m.kind = 'void'
    union all select r.created_at, 'return', r.id::text, r.receipt_no::text, r.reason, l.a, l.v from rt r
      cross join lateral (values ('returns', r.net), ('tax_sales', r.refund_minor - r.net), ('customers', -r.debt_part_minor), (private.acc_pay(r.money_method), -(r.refund_minor - r.debt_part_minor))) l(a, v)
    -- kliyan ak pasyan ki peye
    union all select m.created_at, case when m.invoice_id is null then 'debt' else 'invoice_pay' end, m.id::text, coalesce((select i.invoice_no from public.invoices i where i.establishment_id = p and i.id = m.invoice_id), m.reference),
        (select c.name from public.customers c where c.establishment_id = p and c.id = m.customer_id), l.a, l.v
      from public.money_moves m cross join lateral (values (private.acc_pay(m.method), m.htg_minor), (case when m.invoice_id is null then 'customers' else 'patients' end, -m.htg_minor)) l(a, v)
      where m.establishment_id = p and m.kind in ('debt_payment','invoice_payment','invoice_change')
    -- fakti klinik (ni non pasyan an ni non sèvis la: yon tès se yon enfòmasyon medikal)
    union all select n.created_at, 'invoice', n.id::text, i.invoice_no, null, l.a, l.v from public.invoice_lines n join public.invoices i on i.establishment_id = p and i.id = n.invoice_id
      cross join lateral (values ('patients', n.amount_htg), ('services', -n.amount_htg)) l(a, v) where n.establishment_id = p
    union all select d.decided_at, 'invoice_discount', d.id::text, i.invoice_no, d.reason, l.a, l.v from public.invoice_discounts d join public.invoices i on i.establishment_id = p and i.id = d.invoice_id
      cross join lateral (values ('discounts', d.amount_htg), ('patients', -d.amount_htg)) l(a, v) where d.establishment_id = p and d.status = 'approved'
    union all select x.voided_at, 'invoice_void', x.id::text, x.invoice_no, x.void_reason, l.a, l.v from iv x
      cross join lateral (values ('services', x.gross), ('discounts', -x.disc), ('patients', x.disc - x.gross)) l(a, v) where x.status = 'void'
    union all select x.insurer_paid_at, 'insurer_pay', x.id::text, x.invoice_no, (select n.name from public.insurers n where n.establishment_id = p and n.id = x.insurer_id), l.a, l.v from iv x
      cross join lateral (values ('bank', x.ins), ('patients', -x.ins)) l(a, v) where x.status <> 'void' and x.insurer_status = 'paid'
    -- stock
    union all select m.created_at, 'stock_' || m.kind, m.id::text, null, m.note, l.a, l.v from mv m
      cross join lateral (values ('stock', m.v), (m.other, -m.v)) l(a, v)
    -- founisè
    union all select e.created_at, 'supplier_pay', e.id::text, e.reference, (select s.name from public.suppliers s where s.establishment_id = p and s.id = e.supplier_id), l.a, l.v from public.supplier_entries e
      cross join lateral private.htg_at(p, e.currency, -e.amount_minor, e.created_at) h(v)
      cross join lateral (values ('suppliers', h.v), (private.acc_pay(e.method), -h.v)) l(a, v) where e.establishment_id = p and e.kind = 'payment'
    -- depans
    union all select e.spent_on::timestamp at time zone z.tz, 'expense', e.id::text, e.no::text, e.note, l.a, l.v from ex e, z
      cross join lateral (values (case e.category when 'utilities' then 'utilities' when 'supplies' then 'supplies' else e.category end, e.v), (private.acc_pay(e.method), -e.v)) l(a, v)
    union all select e.voided_at, 'expense_void', e.id::text, e.no::text, e.note, l.a, l.v from ex e
      cross join lateral (values (e.category, -e.v), (private.acc_pay(e.method), e.v)) l(a, v) where e.voided_at is not null
    -- diferans kès la lè yo konte l
    union all select c.closed_at, 'cash_count', c.id::text, null, c.close_note, l.a, l.v from public.cash_sessions c
      cross join (values ('HTG'), ('USD'), ('DOP')) k(cur)
      cross join lateral private.htg_at(p, k.cur::public.currency_code, coalesce((c.counted ->> k.cur)::bigint, 0) - coalesce((c.expected ->> k.cur)::bigint, 0), c.closed_at) h(v)
      cross join lateral (values ('cash', h.v), ('cash_diff', -h.v)) l(a, v)
      where c.establishment_id = p and c.closed_at is not null and c.counted is not null and c.expected is not null and not c.is_direct
    -- ekriti alamen
    union all select e.day::timestamp at time zone z.tz, 'manual', e.id::text, coalesce(e.ref, e.no::text), e.memo, l.account, l.amount
      from z, public.acc_entries e join public.acc_lines l on l.establishment_id = p and l.entry_id = e.id where e.establishment_id = p)
  select (r.at at time zone z.tz)::date, r.src, r.sid, r.ref, r.memo, r.acct, r.amt from raw r, z
  where (r.at at time zone z.tz)::date <= p_to and r.amt is distinct from 0;
$$;

create or replace function private.closed_to(p uuid) returns date language sql stable security definer set search_path = '' as $$
  select max(closed_to) from public.acc_closings where establishment_id = p and reopened_at is null;
$$;
create or replace function private.fy_start(p uuid, d date) returns date language sql stable security definer set search_path = '' as $$
  select case when make_date(extract(year from d)::int, m, 1) <= d then make_date(extract(year from d)::int, m, 1) else make_date(extract(year from d)::int - 1, m, 1) end
  from (select coalesce((select fy_month from public.acc_settings where establishment_id = p), 10) m) x;
$$;

-- Balans tout kont yo. open = anvan peryòd la; fy_open / fy_to = anvan ane fiskal ki gen "from" / "to" ladan l (pou rezilta ane pase yo).
create or replace function public.acc_overview(p_establishment uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare fa date; fb date; c record; res jsonb;
begin
  perform private.require_fin_read(p_establishment);
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 400 then raise exception 'BN:invalid_range' using errcode = '22023'; end if;
  fa := private.fy_start(p_establishment, p_from); fb := private.fy_start(p_establishment, p_to);
  select * into c from public.acc_closings where establishment_id = p_establishment and reopened_at is null order by closed_to desc limit 1;
  with b as materialized (select day, src, sid, acct, amt from private.acc_book(p_establishment, greatest(p_to, c.closed_to))),
  s as (select acct, coalesce(sum(amt) filter (where day < p_from), 0)::bigint o,
      coalesce(sum(amt) filter (where day between p_from and p_to and amt > 0), 0)::bigint d, coalesce(-sum(amt) filter (where day between p_from and p_to and amt < 0), 0)::bigint k,
      coalesce(sum(amt) filter (where day < fa), 0)::bigint fa, coalesce(sum(amt) filter (where day < fb), 0)::bigint fb from b group by acct)
  select jsonb_build_object('from', p_from, 'to', p_to, 'fy_from', fb, 'fy_month', coalesce((select fy_month from public.acc_settings where establishment_id = p_establishment), 10),
    'accounts', (select jsonb_agg(jsonb_build_object('key', a.key, 'code', a.code, 'name', a.name, 'type', a.type, 'custom', a.custom,
      'open', coalesce(s.o, 0), 'debit', coalesce(s.d, 0), 'credit', coalesce(s.k, 0), 'fy_open', coalesce(s.fa, 0), 'fy_to', coalesce(s.fb, 0)) order by a.code, a.key)
      from private.acc_chart(p_establishment) a left join s on s.acct = a.key),
    'no_cost', (select count(distinct sid) from b where amt is null and src like 'stock\_%' and day between p_from and p_to),
    'no_rate', (select count(distinct sid) from b where amt is null and src not like 'stock\_%' and day <= p_to),
    'closing', case when c.id is not null then jsonb_build_object('id', c.id, 'to', c.closed_to, 'at', c.closed_at,
      'drift', c.snapshot is distinct from coalesce((select jsonb_object_agg(acct, v) from (select acct, sum(amt)::bigint v from b where day <= c.closed_to group by acct having sum(amt) <> 0) q), '{}'::jsonb)) end)
  into res;
  return res;
end $$;

-- Jounal (tout ekriti yo) oswa gran liv yon kont.
create or replace function public.acc_journal(p_establishment uuid, p_from date, p_to date, p_account text default null, p_offset int default 0, p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_fin_read(p_establishment);
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 400 then raise exception 'BN:invalid_range' using errcode = '22023'; end if;
  return (with b as (select * from private.acc_book(p_establishment, p_to) where day >= p_from and amt is not null),
    l as (select day, src, sid, ref, memo, acct, sum(amt)::bigint v, min(acct) from b group by day, src, sid, ref, memo, acct having sum(amt) <> 0),
    e as (select day, src, sid, max(ref) ref, max(memo) memo, jsonb_agg(jsonb_build_object('k', acct, 'v', v) order by v desc) lines,
        coalesce(sum(v) filter (where acct = p_account), 0)::bigint own from l group by day, src, sid having p_account is null or bool_or(acct = p_account))
    select jsonb_build_object('total', (select count(*) from e), 'rows', coalesce((select jsonb_agg(to_jsonb(q) order by q.day desc, q.src, q.sid) from (
      select e.*, m.no, m.reverses, exists (select 1 from public.acc_entries r where r.establishment_id = p_establishment and e.src = 'manual' and r.reverses = m.id) reversed
      from e left join public.acc_entries m on m.establishment_id = p_establishment and e.src = 'manual' and m.id::text = e.sid
      order by e.day desc, e.src, e.sid offset greatest(coalesce(p_offset, 0), 0) limit least(greatest(coalesce(p_limit, 100), 1), 5000)) q), '[]'::jsonb)));
end $$;

create or replace function public.acc_add_entry(p_establishment uuid, p_op uuid, p_entry jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','acc_entry','x',p_entry); done jsonb; d date := (p_entry ->> 'day')::date; n bigint; l jsonb; i int := 0; total bigint := 0; v bigint; ls jsonb := p_entry -> 'lines';
begin
  perform private.require_write(p_establishment, 'reports.finance'); perform private.require_fin_read(p_establishment);
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  if d is null or d > private.haiti_today() or d < private.haiti_today() - 3660 then raise exception 'BN:invalid_date' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('acc:' || p_establishment::text, 0));
  if d <= private.closed_to(p_establishment) then raise exception 'BN:period_closed' using errcode = 'P0001'; end if;
  if jsonb_typeof(ls) is distinct from 'array' or jsonb_array_length(ls) not between 2 and 60 then raise exception 'BN:invalid_entry' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_entry ->> 'memo', ''))) not between 3 and 200 then raise exception 'BN:invalid_entry' using errcode = '22023'; end if;
  n := private.next_no(p_establishment, 'acc_entry');
  insert into public.acc_entries (establishment_id, id, no, day, memo, ref, actor_id)
  values (p_establishment, p_op, n, d, btrim(p_entry ->> 'memo'), private.text_or_null(p_entry ->> 'ref'), auth.uid());
  for l in select * from jsonb_array_elements(ls) loop
    i := i + 1; v := (l ->> 'amount')::bigint; total := total + v;
    if v is null or v = 0 or not exists (select 1 from private.acc_chart(p_establishment) a where a.key = l ->> 'account' and a.key <> 'retained') then raise exception 'BN:invalid_entry' using errcode = '22023'; end if;
    insert into public.acc_lines (establishment_id, entry_id, line_no, account, amount) values (p_establishment, p_op, i, l ->> 'account', v);
  end loop;
  if total <> 0 then raise exception 'BN:entry_unbalanced' using errcode = '22023'; end if;
  perform private.audit(p_establishment, 'acc.entry', 'acc_entry', p_op::text, jsonb_build_object('no', n, 'day', d));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('id', p_op, 'no', n));
end $$;

create or replace function public.acc_reverse_entry(p_establishment uuid, p_op uuid, p_entry uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb := jsonb_build_object('k','acc_reverse','e',p_entry,'r',p_reason); done jsonb; e public.acc_entries%rowtype; n bigint; d date;
begin
  perform private.require_write(p_establishment, 'reports.finance'); perform private.require_fin_read(p_establishment);
  done := private.replay(p_establishment, p_op, request);
  if done is not null then return done; end if;
  if length(btrim(coalesce(p_reason, ''))) not between 3 and 150 then raise exception 'BN:invalid_reason' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('acc:' || p_establishment::text, 0));
  select * into e from public.acc_entries where establishment_id = p_establishment and id = p_entry;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if e.reverses is not null or exists (select 1 from public.acc_entries where establishment_id = p_establishment and reverses = e.id) then raise exception 'BN:already_voided' using errcode = 'P0001'; end if;
  -- menm dat ak ekriti a, sof si peryòd li a fèmen
  d := case when e.day <= private.closed_to(p_establishment) then private.haiti_today() else e.day end;
  n := private.next_no(p_establishment, 'acc_entry');
  insert into public.acc_entries (establishment_id, id, no, day, memo, ref, reverses, actor_id) values (p_establishment, p_op, n, d, '↺ ' || e.no || ': ' || btrim(p_reason), e.ref, e.id, auth.uid());
  insert into public.acc_lines select establishment_id, p_op, line_no, account, -amount from public.acc_lines where establishment_id = p_establishment and entry_id = e.id;
  perform private.audit(p_establishment, 'acc.reversed', 'acc_entry', e.id::text, jsonb_build_object('no', e.no, 'reason', btrim(p_reason)));
  return private.remember(p_establishment, p_op, request, jsonb_build_object('id', p_op, 'no', n));
end $$;

-- Chanje kòd ak non yon kont, oswa ajoute youn. Kalite yon kont ki deja la pa chanje.
create or replace function public.acc_save_account(p_establishment uuid, p_key text, p_code text, p_name text, p_type text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare ty text; k text := p_key;
begin
  perform private.require_write(p_establishment, 'reports.finance'); perform private.require_fin_read(p_establishment);
  if k is not null then
    select c.type into ty from private.acc_chart(p_establishment) c where c.key = k;
    if ty is null then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  elsif length(btrim(coalesce(p_name, ''))) < 2 or p_type is null then raise exception 'BN:invalid_account' using errcode = '22023';
  else k := 'c_' || replace(gen_random_uuid()::text, '-', ''); end if;
  if coalesce(p_code, '') !~ '^[0-9]{1,8}$' then raise exception 'BN:invalid_account' using errcode = '22023'; end if;
  if exists (select 1 from private.acc_chart(p_establishment) c where c.code = p_code and c.key <> k) then raise exception 'BN:account_code_used' using errcode = 'P0001'; end if;
  insert into public.acc_accounts (establishment_id, key, code, name, type, updated_by) values (p_establishment, k, p_code, private.text_or_null(p_name), coalesce(ty, p_type), auth.uid())
  on conflict (establishment_id, key) do update set code = excluded.code, name = excluded.name, updated_by = excluded.updated_by, updated_at = now();
  perform private.audit(p_establishment, 'acc.account', 'acc_account', k, jsonb_build_object('code', p_code));
  return k;
end $$;
create or replace function public.acc_save_year(p_establishment uuid, p_month int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_write(p_establishment, 'reports.finance'); perform private.require_fin_read(p_establishment);
  if p_month is null or p_month not between 1 and 12 then raise exception 'BN:invalid_date' using errcode = '22023'; end if;
  insert into public.acc_settings (establishment_id, fy_month) values (p_establishment, p_month) on conflict (establishment_id) do update set fy_month = excluded.fy_month, updated_at = now();
  perform private.audit(p_establishment, 'acc.year', 'settings', p_establishment::text, jsonb_build_object('month', p_month));
end $$;

create or replace function public.acc_close(p_establishment uuid, p_id uuid, p_to date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_write(p_establishment, 'establishment.manage'); perform private.require_fin_read(p_establishment);
  perform pg_advisory_xact_lock(hashtextextended('acc:' || p_establishment::text, 0));
  if exists (select 1 from public.acc_closings where establishment_id = p_establishment and id = p_id) then return; end if;
  if p_to is null or p_to >= private.haiti_today() or p_to <= private.closed_to(p_establishment) then raise exception 'BN:invalid_date' using errcode = '22023'; end if;
  insert into public.acc_closings (establishment_id, id, closed_to, snapshot, closed_by) values (p_establishment, p_id, p_to,
    coalesce((select jsonb_object_agg(acct, v) from (select acct, sum(amt)::bigint v from private.acc_book(p_establishment, p_to) group by acct having sum(amt) <> 0) q), '{}'::jsonb), auth.uid());
  perform private.audit(p_establishment, 'acc.closed', 'acc_closing', p_id::text, jsonb_build_object('to', p_to));
end $$;
create or replace function public.acc_reopen(p_establishment uuid, p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_write(p_establishment, 'establishment.manage'); perform private.require_fin_read(p_establishment);
  if length(btrim(coalesce(p_reason, ''))) not between 3 and 300 then raise exception 'BN:invalid_reason' using errcode = '22023'; end if;
  update public.acc_closings set reopened_by = auth.uid(), reopened_at = now(), reason = btrim(p_reason)
    where establishment_id = p_establishment and id = p_id and reopened_at is null and closed_to = private.closed_to(p_establishment);
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.audit(p_establishment, 'acc.reopened', 'acc_closing', p_id::text, jsonb_build_object('reason', btrim(p_reason)));
end $$;

create or replace function private.expense_open_period() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.spent_on <= private.closed_to(new.establishment_id) then raise exception 'BN:period_closed' using errcode = 'P0001'; end if;
  return new;
end $$;
create or replace trigger expenses_open_period before insert on public.expenses for each row execute function private.expense_open_period();

do $do$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'private'::regnamespace
      and p.proname in ('log_rate','htg_at','invoice_dates','acc_chart','acc_pay','acc_book','closed_to','fy_start','expense_open_period') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
  for f in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('acc_overview','acc_journal','acc_add_entry','acc_reverse_entry','acc_save_account','acc_save_year','acc_close','acc_reopen') loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $do$;

-- ===== migrations/0046_inside_pharmacy.sql =====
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

-- ===== migrations/0047_keep_trial_days.sql =====
-- Yon kliyan ki peye pandan 15 jou gratis yo pa pèdi jou ki te rete l yo.
-- Menm fonksyon ak 0020, ak yon sèl règ anplis.
create or replace function private.record_subscription(p_establishment uuid, p_plan_code text, p_cycle text, p_amount_minor bigint,
  p_method text, p_reference text, p_custom_end timestamptz, p_check_price boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pl record; pay uuid := gen_random_uuid(); starts timestamptz; ends timestamptz; covered timestamptz; k public.establishment_kind; trial_end timestamptz;
  cur record; cur_price bigint; new_price bigint; upgrade boolean := false; total_credit numeric := 0;
  src uuid[] := '{}'; vals bigint[] := '{}'; r record;
begin
  select kind, trial_ends_at into k, trial_end from public.establishments where id = p_establishment for no key update;
  if not found then raise exception 'Etablisman an pa egziste' using errcode = 'P0002'; end if;
  select * into pl from public.plans where code = p_plan_code and is_active and kind = k;
  if not found or pl.tier = 'free' then raise exception 'Plan an pa valid' using errcode = '22023'; end if;
  if p_method = 'gift' then raise exception 'Plan an pa valid' using errcode = '22023'; end if;
  if pl.tier = 'custom' then
    if p_cycle <> 'custom' or p_custom_end is null
       or not exists (select 1 from public.custom_contracts where establishment_id = p_establishment) then
      raise exception 'Plan custom bezwen yon kontra ak yon dat fen' using errcode = '22023';
    end if;
  elsif p_cycle not in ('month','quarter','half','year') or p_custom_end is not null
        or (p_check_price and p_amount_minor is distinct from private.plan_amount((pl.prices -> 'HTG' ->> 'month')::bigint, p_cycle))
        or coalesce(p_amount_minor, 0) <= 0 then
    raise exception 'Montan oswa dire a pa matche pri plan an' using errcode = '22023';
  end if;

  select max(period_end) into covered from private.live_payments where establishment_id = p_establishment and period_end > now();
  select e.plan_code, e.status into cur from private.entitlement(p_establishment) e;
  starts := now();
  if covered is not null and cur.status = 'active' then
    select (prices -> 'HTG' ->> 'month')::bigint into cur_price from public.plans where code = cur.plan_code;
    new_price := (pl.prices -> 'HTG' ->> 'month')::bigint;
    if cur.plan_code = pl.code or (cur_price is not null and new_price < cur_price) then
      starts := covered;
    elsif cur_price is not null and new_price > cur_price then
      upgrade := true;
    end if;
  end if;
  ends := coalesce(p_custom_end, starts + private.cycle_interval(p_cycle));

  if upgrade then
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

  -- Peye (oswa monte plan) pandan esè a: plan an louvri tousuit, epi jou gratis ki rete yo ajoute nan fen an.
  -- Yon renouvèlman koumanse apre peryòd ki la deja: jou gratis yo ladan l deja.
  if p_custom_end is null and trial_end > now() and (cur.status = 'trial' or upgrade) then
    ends := ends + (trial_end - now());
  end if;

  insert into public.subscription_payments (id, establishment_id, plan_id, amount_minor, currency, method, reference, period_start, period_end, recorded_by, cycle)
  values (pay, p_establishment, pl.id, p_amount_minor, 'HTG', p_method, upper(btrim(p_reference)), starts, ends, auth.uid(), p_cycle);
  insert into public.subscription_credits (source_payment_id, applied_to_payment_id, establishment_id, credit_minor)
  select s, pay, p_establishment, v from unnest(src, vals) u(s, v);
  perform private.audit(p_establishment, 'subscription.payment', 'payment', pay::text,
    jsonb_build_object('plan', pl.code, 'cycle', p_cycle, 'credit_minor', total_credit));
  return pay;
end $$;
revoke all on function private.record_subscription(uuid,text,text,bigint,text,text,timestamptz,boolean) from public;

-- ===== migrations/0048_ai.sql =====
-- AI connector of BN Santé, behind the one BizNimerik address. Read only, the owner only.
-- Two rights: 'figures' (sums and counts) and 'stock' (names of products that run out or expire). No patient, customer, staff name, prescription or result can come out of here.

create or replace function private.finance_figures(p_establishment uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare res jsonb; tz constant text := 'America/Port-au-Prince';
begin
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 400 then raise exception 'BN:invalid_range' using errcode = '22023'; end if;
  with
  sl as (
    select s.id, (s.created_at at time zone tz)::date as d, s.total_minor, s.tax_minor, s.discount_minor, s.credit_minor
    from public.sales s
    where s.establishment_id = p_establishment and (s.created_at at time zone tz)::date between p_from and p_to
      and not exists (select 1 from public.sale_voids v where v.establishment_id = s.establishment_id and v.sale_id = s.id)),
  sc as (
    select sl.d, c.currency, c.cost_minor from public.sale_costs c join sl on sl.id = c.sale_id where c.establishment_id = p_establishment),
  rt as (
    select (r.created_at at time zone tz)::date as d, r.id, r.refund_minor, s.total_minor, s.tax_minor
    from public.sale_returns r join public.sales s on s.establishment_id = r.establishment_id and s.id = r.sale_id
    where r.establishment_id = p_establishment and (r.created_at at time zone tz)::date between p_from and p_to),
  lc as (
    select sale_id, line_no, currency, sum(cost_minor) as cost_sum from public.sale_costs where establishment_id = p_establishment and cost_minor is not null group by 1, 2, 3),
  rc as (
    select rt.d, lc.currency, round(lc.cost_sum * rl.quantity::numeric / sll.quantity)::bigint as cost_minor
    from rt
    join public.return_lines rl on rl.establishment_id = p_establishment and rl.return_id = rt.id
    join public.return_decisions dd on dd.establishment_id = p_establishment and dd.return_line_id = rl.id and dd.decision = 'restock'
    join public.sale_lines sll on sll.establishment_id = p_establishment and sll.sale_id = rl.sale_id and sll.line_no = rl.line_no
    join lc on lc.sale_id = rl.sale_id and lc.line_no = rl.line_no),
  ex as (
    select e.spent_on as d, e.category, e.currency, e.amount_minor from public.expenses e
    where e.establishment_id = p_establishment and e.spent_on between p_from and p_to
      and not exists (select 1 from public.expense_voids v where v.establishment_id = e.establishment_id and v.expense_id = e.id)),
  days as (select d::date as d from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d),
  sd as (select d, count(*)::int as n, sum(total_minor - tax_minor)::bigint as rev from sl group by d),
  rd as (select d, sum(round(refund_minor * (total_minor - tax_minor)::numeric / nullif(total_minor, 0)))::bigint as ref from rt group by d),
  cd as (select d, sum(v)::bigint as cogs from (
      select d, private.to_htg(p_establishment, currency, cost_minor) as v from sc where cost_minor is not null
      union all select d, -private.to_htg(p_establishment, currency, cost_minor) from rc) q group by d),
  ed as (select d, sum(private.to_htg(p_establishment, currency, amount_minor))::bigint as exp from ex group by d),
  daily as (
    select days.d, coalesce(sd.n, 0) as n, coalesce(sd.rev, 0) as rev, coalesce(rd.ref, 0) as ref, coalesce(cd.cogs, 0) as cogs, coalesce(ed.exp, 0) as exp
    from days left join sd using (d) left join rd using (d) left join cd using (d) left join ed using (d))
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'estimate', true,
    'sales_count', (select coalesce(sum(n), 0) from daily),
    'sales_minor', (select coalesce(sum(rev), 0) from daily),
    'refunds_minor', (select coalesce(sum(ref), 0) from daily),
    'cogs_minor', (select coalesce(sum(cogs), 0) from daily),
    'expenses_minor', (select coalesce(sum(exp), 0) from daily),
    'gross_profit_minor', (select coalesce(sum(rev - ref - cogs), 0) from daily),
    'net_minor', (select coalesce(sum(rev - ref - cogs - exp), 0) from daily),
    'discount_minor', (select coalesce(sum(discount_minor), 0) from sl),
    'tax_minor', (select coalesce(sum(tax_minor), 0) from sl),
    'credit_minor', (select coalesce(sum(credit_minor), 0) from sl),
    'unknown_cost_lines', (select count(*)::int from public.sale_costs c join sl on sl.id = c.sale_id where c.establishment_id = p_establishment and c.cost_minor is null),
    'unconverted', jsonb_build_object(
      'cogs', coalesce((select jsonb_object_agg(currency::text, v) from (select currency, sum(cost_minor)::bigint v from sc where cost_minor is not null and private.to_htg(p_establishment, currency, cost_minor) is null group by currency) q), '{}'::jsonb),
      'expenses', coalesce((select jsonb_object_agg(currency::text, v) from (select currency, sum(amount_minor)::bigint v from ex where private.to_htg(p_establishment, currency, amount_minor) is null group by currency) q), '{}'::jsonb)),
    'expenses_by_category', coalesce((select jsonb_object_agg(category, v) from (select category, sum(private.to_htg(p_establishment, currency, amount_minor))::bigint v from ex group by category having sum(private.to_htg(p_establishment, currency, amount_minor)) is not null) q), '{}'::jsonb),
    'collected', coalesce((select jsonb_object_agg(method, v) from (
        select m.method, sum(m.htg_minor)::bigint v from public.money_moves m
        where m.establishment_id = p_establishment and (m.created_at at time zone tz)::date between p_from and p_to group by m.method) q), '{}'::jsonb),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'count', n, 'sales_minor', rev, 'refunds_minor', ref, 'cogs_minor', cogs, 'expenses_minor', exp) order by d) from daily), '[]'::jsonb)
  ) into res;
  return res;
end $$;
revoke all on function private.finance_figures(uuid, date, date) from public;
create or replace function public.finance_report(p_establishment uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_fin_read(p_establishment);
  return private.finance_figures(p_establishment, p_from, p_to);
end $$;

create table if not exists public.ai_clients (
  id text primary key, name text not null check (char_length(name) between 1 and 60), redirect_uris text[] not null check (cardinality(redirect_uris) between 1 and 10), created_at timestamptz not null default now());
create table if not exists public.ai_connections (
  id uuid primary key default gen_random_uuid(), establishment_id uuid not null references public.establishments(id) on delete cascade, client_id text not null references public.ai_clients(id),
  scopes text[] not null check (cardinality(scopes) > 0 and scopes <@ array['figures','stock']), created_by uuid not null references auth.users(id) on delete cascade, created_at timestamptz not null default now(), revoked_at timestamptz, last_used_at timestamptz,
  refresh_hash text unique, refresh_until timestamptz not null default now() + interval '1 hour', day date not null default current_date, day_hits integer not null default 0);
create index if not exists ai_connections_est on public.ai_connections (establishment_id); create index if not exists ai_connections_by on public.ai_connections (created_by); create index if not exists ai_connections_client on public.ai_connections (client_id);
create table if not exists public.ai_requests (
  id uuid primary key default gen_random_uuid(), client_id text not null references public.ai_clients(id) on delete cascade, redirect_uri text not null, state text, challenge text not null, door boolean not null default false,
  code_hash text unique, connection_id uuid references public.ai_connections(id) on delete cascade, used_at timestamptz, expires_at timestamptz not null default now() + interval '10 minutes');
create index if not exists ai_requests_client on public.ai_requests (client_id); create index if not exists ai_requests_con on public.ai_requests (connection_id);
create table if not exists public.ai_refresh (hash text primary key, connection_id uuid not null references public.ai_connections(id) on delete cascade, parent text, used_at timestamptz, created_at timestamptz not null default now());
create index if not exists ai_refresh_con on public.ai_refresh (connection_id); create index if not exists ai_refresh_parent on public.ai_refresh (parent);
create table if not exists public.ai_tokens (hash text primary key check (hash ~ '^[0-9a-f]{64}$'), connection_id uuid not null references public.ai_connections(id) on delete cascade, created_at timestamptz not null default now(), expires_at timestamptz not null, last_used_at timestamptz);
create index if not exists ai_tokens_con on public.ai_tokens (connection_id);
create table if not exists public.ai_rate (key text not null, minute timestamptz not null, hits integer not null default 1, primary key (key, minute));
do $$ declare t text; begin foreach t in array array['ai_clients','ai_connections','ai_requests','ai_refresh','ai_tokens','ai_rate'] loop
  execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from public, anon, authenticated', t); end loop; end $$;   -- no policy: only the functions below

create or replace function private.ai_rate(p_key text, p_max integer, p_who text) returns void
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  insert into public.ai_rate as r (key, minute) values (p_key || ':' || p_who, date_trunc('minute', now())) on conflict (key, minute) do update set hits = r.hits + 1 returning hits into n;
  if random() < 0.02 then delete from public.ai_rate where minute < now() - interval '1 hour'; end if;
  if n > p_max then raise exception 'rate_limited'; end if;
end $$;

create or replace function public.oauth_uri_ok(p text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(length(p) <= 500 and p !~ '[[:space:]#@\\]' and (p ~ '^https://[a-z0-9.-]+\.[a-z]{2,}(:[0-9]{1,5})?(/|$)' or p ~ '^http://(localhost|127\.0\.0\.1)(:[0-9]{1,5})?(/|$)'), false) $$;

create or replace function public.oauth_register(p_name text, p_uris text[], p_ip text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v text := 'bnc_' || encode(gen_random_bytes(16), 'hex'); u text;
begin
  perform private.ai_rate('oauth-register', 10, coalesce(p_ip, '?')); perform private.ai_rate('oauth-register-all', 200, 'all');
  if p_uris is null or cardinality(p_uris) not between 1 and 10 then raise exception 'invalid_redirect_uri'; end if;
  foreach u in array p_uris loop if not public.oauth_uri_ok(u) then raise exception 'invalid_redirect_uri'; end if; end loop;
  if random() < 0.05 then
    delete from public.ai_requests where expires_at < now() - interval '1 day';
    delete from public.ai_clients c where c.created_at < now() - interval '30 days' and not exists (select 1 from public.ai_connections x where x.client_id = c.id);
  end if;
  insert into public.ai_clients (id, name, redirect_uris) values (v, coalesce(nullif(left(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]<>]', '', 'g')), 60), ''), 'IA'), p_uris);
  return v;
end $$;

create or replace function public.oauth_request(p_client text, p_uri text, p_state text, p_challenge text, p_ip text, p_door boolean default false) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; c public.ai_clients;
begin
  perform private.ai_rate('oauth-request', 30, coalesce(p_ip, '?'));
  select * into c from public.ai_clients where id = p_client; if not found then raise exception 'invalid_client'; end if;
  -- a program on the user's computer may use any port (RFC 8252)
  if not public.oauth_uri_ok(p_uri) or not (p_uri = any(c.redirect_uris) or (p_uri ~ '^http://(localhost|127\.0\.0\.1)' and exists (select 1 from unnest(c.redirect_uris) r where r ~ '^http://(localhost|127\.0\.0\.1)' and regexp_replace(r, '^(http://[^/:]+)(:[0-9]+)?', '\1') = regexp_replace(p_uri, '^(http://[^/:]+)(:[0-9]+)?', '\1')))) then raise exception 'invalid_redirect_uri'; end if;
  if p_challenge is null or p_challenge !~ '^[A-Za-z0-9_-]{43}$' or length(coalesce(p_state, '')) > 1000 then raise exception 'invalid_request'; end if;
  insert into public.ai_requests (client_id, redirect_uri, state, challenge, door) values (p_client, p_uri, p_state, p_challenge, coalesce(p_door, false)) returning id into v; return v;
end $$;

create or replace function public.oauth_token(p_kind text, p_client text, p_hash text, p_uri text, p_challenge text, p_access text, p_refresh text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q public.ai_requests; c public.ai_connections; r public.ai_refresh;
begin
  if p_access !~ '^[0-9a-f]{64}$' or p_refresh !~ '^[0-9a-f]{64}$' then raise exception 'invalid_input'; end if;
  if p_kind = 'code' then
    select * into q from public.ai_requests where code_hash = p_hash and client_id = p_client for update;
    if not found then return null; end if;
    if q.used_at is not null then update public.ai_connections set revoked_at = coalesce(revoked_at, now()) where id = q.connection_id; return null; end if;
    if q.expires_at < now() or q.redirect_uri is distinct from p_uri or q.challenge is distinct from p_challenge then return null; end if;
    update public.ai_requests set used_at = now() where id = q.id;
    select * into c from public.ai_connections where id = q.connection_id and revoked_at is null for update;
  else
    select x.* into c from public.ai_connections x join public.ai_refresh f on f.connection_id = x.id where f.hash = p_hash and x.client_id = p_client and x.revoked_at is null and x.refresh_until > now() for update of x;
    if c.id is null then return null; end if;
    select * into r from public.ai_refresh where hash = p_hash;
    if r.used_at < now() - interval '2 minutes' and (exists (select 1 from public.ai_refresh where parent = p_hash and used_at is not null)
         or exists (select 1 from public.ai_tokens where connection_id = c.id and created_at >= r.used_at and last_used_at is not null)) then
      update public.ai_connections set revoked_at = now() where id = c.id; return null;
    end if;
    update public.ai_refresh set used_at = coalesce(used_at, now()) where hash = p_hash;
  end if;
  if c.id is null then return null; end if;
  insert into public.ai_refresh (hash, connection_id, parent) values (p_refresh, c.id, case when p_kind = 'code' then null else p_hash end);
  update public.ai_connections set refresh_hash = p_refresh, refresh_until = now() + interval '180 days' where id = c.id;
  delete from public.ai_refresh where connection_id = c.id and created_at < now() - interval '200 days';
  delete from public.ai_tokens where connection_id = c.id and expires_at < now() - interval '30 days';
  insert into public.ai_tokens (connection_id, hash, expires_at) values (c.id, p_access, now() + interval '8 hours');
  return jsonb_build_object('expires_in', 28800, 'scope', array_to_string(c.scopes, ' '));
end $$;

-- the owner only, with the second step when it is on
create or replace function private.ai_boss(p_establishment uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.session_ok() or not exists (select 1 from public.memberships m where m.establishment_id = p_establishment and m.user_id = (select auth.uid()) and m.role = 'owner' and m.is_active) then raise exception 'BN:forbidden' using errcode = '42501'; end if;
end $$;

create or replace function public.ai_request_get(p_establishment uuid, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform private.ai_boss(p_establishment);
  select jsonb_build_object('name', c.name, 'host', substring(q.redirect_uri from '^https?://([^/]+)')) into r from public.ai_requests q join public.ai_clients c on c.id = q.client_id where q.id = p_id and q.code_hash is null and q.expires_at > now();
  if r is null then raise exception 'BN:ai_old'; end if; return r;
end $$;

create or replace function public.ai_approve(p_establishment uuid, p_id uuid, p_scopes text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q public.ai_requests; v_con uuid; v_code text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  perform private.ai_boss(p_establishment);
  perform 1 from public.establishments where id = p_establishment and verification <> 'suspended' for update; if not found then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  if p_scopes is null or cardinality(p_scopes) = 0 or array_position(p_scopes, null) is not null or not p_scopes <@ array['figures','stock'] then raise exception 'BN:ai_pick'; end if;
  select * into q from public.ai_requests where id = p_id and code_hash is null and expires_at > now() for update; if not found then raise exception 'BN:ai_old'; end if;
  if (select count(*) from public.ai_connections where establishment_id = p_establishment and revoked_at is null and refresh_until > now()) >= 5 then raise exception 'BN:ai_limit'; end if;
  insert into public.ai_connections (establishment_id, client_id, scopes, created_by) values (p_establishment, q.client_id, array(select distinct unnest(p_scopes) order by 1), (select auth.uid())) returning id into v_con;
  update public.ai_requests set code_hash = encode(extensions.digest(v_code, 'sha256'), 'hex'), connection_id = v_con, expires_at = now() + interval '5 minutes' where id = q.id;
  perform private.audit(p_establishment, 'ai.connect', 'ai_connection', v_con::text, jsonb_build_object('scopes', p_scopes));
  return jsonb_build_object('uri', q.redirect_uri, 'code', v_code, 'state', q.state, 'door', q.door);
end $$;

create or replace function public.ai_connection_list(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.ai_boss(p_establishment);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', c.name, 'scopes', x.scopes, 'last_used_at', x.last_used_at) order by x.created_at desc), '[]') from public.ai_connections x join public.ai_clients c on c.id = x.client_id where x.establishment_id = p_establishment and x.revoked_at is null and x.refresh_until > now());
end $$;

create or replace function public.ai_disconnect(p_establishment uuid, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.ai_boss(p_establishment);
  update public.ai_connections set revoked_at = now() where id = p_id and establishment_id = p_establishment and revoked_at is null; if not found then raise exception 'BN:ai_old'; end if;
  perform private.audit(p_establishment, 'ai.disconnect', 'ai_connection', p_id::text);
end $$;

-- centimes to gourdes, totals only
create or replace function private.ai_money(f jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('sales_count', f -> 'sales_count') || (select jsonb_object_agg(k, round((f ->> (k || '_minor'))::numeric / 100, 2)) from unnest(array['sales','refunds','expenses','gross_profit','net','credit']) k)
    || jsonb_build_object('received_by_method', (select coalesce(jsonb_object_agg(key, round(value::numeric / 100, 2)), '{}') from jsonb_each_text(f -> 'collected')));
$$;

-- The one reading door. The establishment comes from the token, never from the question. It closes by itself when the person who connected is no longer the owner.
-- A clinic's care is never read: only how many visits and appointments, never who, why, or how urgent.
create or replace function public.ai_read(p_hash text, p_ip text, p_what text, p_since date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.ai_connections; s public.establishments; v jsonb; f jsonb; d date := private.haiti_today(); d0 date; tz constant text := 'America/Port-au-Prince';
begin
  begin perform private.ai_rate('read-ip', 240, coalesce(p_ip, '?')); exception when others then return jsonb_build_object('status', 429, 'code', 'RATE_LIMITED'); end;
  select c.* into x from public.ai_connections c join public.ai_tokens k on k.connection_id = c.id where k.hash = p_hash and k.expires_at > now() and c.revoked_at is null and exists (select 1 from public.memberships m where m.establishment_id = c.establishment_id and m.user_id = c.created_by and m.role = 'owner' and m.is_active) for update of c;
  if x.id is null then return jsonb_build_object('status', 401, 'code', 'INVALID_KEY'); end if;
  update public.ai_tokens set last_used_at = now() where hash = p_hash;
  begin perform private.ai_rate('read', 60, x.id::text); exception when others then return jsonb_build_object('status', 429, 'code', 'RATE_LIMITED'); end;
  select * into s from public.establishments where id = x.establishment_id;
  if s.verification = 'suspended' then return jsonb_build_object('status', 403, 'code', 'CLOSED'); end if;
  if p_what = 'hello' then return jsonb_build_object('status', 200, 'data', jsonb_build_object('name', s.name)); end if;
  if p_what = 'stock' and not 'stock' = any(x.scopes) or p_what in ('summary','money') and not 'figures' = any(x.scopes) then return jsonb_build_object('status', 403, 'code', 'MISSING_RIGHT'); end if;
  if x.day = current_date and x.day_hits >= (case when (select e.status from private.entitlement(s.id) e) = 'read_only' then 20 else 2000 end) then return jsonb_build_object('status', 429, 'code', 'DAILY_LIMIT'); end if;
  update public.ai_connections set last_used_at = now(), day = current_date, day_hits = case when day = current_date then day_hits + 1 else 1 end where id = x.id;
  if p_what = 'summary' then
    v := jsonb_build_object('name', s.name, 'kind', s.kind, 'today', d, 'currency', 'HTG',
      'money', jsonb_build_object('today', private.ai_money(private.finance_figures(s.id, d, d)), 'last_7_days', private.ai_money(private.finance_figures(s.id, d - 6, d)), 'this_month', private.ai_money(private.finance_figures(s.id, date_trunc('month', d)::date, d))),
      'stock', (select jsonb_build_object('products', count(*), 'out', count(*) filter (where q <= 0), 'low', count(*) filter (where q > 0 and q <= min_stock)) from (select p.min_stock, coalesce((select sum(l.on_hand) from public.lots l where l.establishment_id = p.establishment_id and l.product_id = p.id), 0) q from public.products p where p.establishment_id = s.id and p.status = 'active') z)
        || (select jsonb_build_object('lots_expired', count(*) filter (where l.expiry_date < d), 'lots_expiring_90_days', count(*) filter (where l.expiry_date >= d and l.expiry_date <= d + 90)) from public.lots l where l.establishment_id = s.id and l.on_hand > 0));
    if s.kind <> 'pharmacy' then v := v || jsonb_build_object('visits', (select jsonb_build_object('today', count(*) filter (where visit_date = d), 'last_7_days', count(*) filter (where visit_date > d - 7), 'this_month', count(*) filter (where visit_date >= date_trunc('month', d)::date)) from public.visits where establishment_id = s.id and status <> 'cancelled' and visit_date between d - 40 and d),
      'appointments', (select jsonb_build_object('today', count(*) filter (where dd = d), 'next_7_days', count(*)) from (select (starts_at at time zone tz)::date dd from public.appointments where establishment_id = s.id and status in ('booked','arrived')) q where dd between d and d + 6)); end if;
  elsif p_what = 'money' then
    d0 := least(greatest(coalesce(p_since, date_trunc('month', d)::date), d - 366), d); f := private.finance_figures(s.id, d0, d);
    v := private.ai_money(f) || jsonb_build_object('from', d0, 'to', d, 'currency', 'HTG', 'products_without_known_cost', f -> 'unknown_cost_lines',
      'expenses_by_category', (select coalesce(jsonb_object_agg(key, round(value::numeric / 100, 2)), '{}') from jsonb_each_text(f -> 'expenses_by_category')),
      'by_month', (select coalesce(jsonb_agg(to_jsonb(q) order by q.month), '[]') from (select left(z.day, 7) as month, sum(z.count) as sales_count, round(sum(z.sales_minor) / 100.0, 2) as sales, round(sum(z.refunds_minor) / 100.0, 2) as refunds, round(sum(z.cogs_minor) / 100.0, 2) as cost_of_goods, round(sum(z.expenses_minor) / 100.0, 2) as expenses
        from jsonb_to_recordset(f -> 'daily') z(day text, count int, sales_minor bigint, refunds_minor bigint, cogs_minor bigint, expenses_minor bigint) group by 1) q));
  elsif p_what = 'stock' then
    -- controlled medicines stay out: a list of them with quantities is worth stealing
    select coalesce(jsonb_agg(to_jsonb(q)), '[]') into v from (select z.name, z.unit, z.on_hand, z.min_stock, case when z.on_hand <= 0 then 'out' when z.on_hand <= z.min_stock then 'low' else 'ok' end as level, z.expired, z.expiring_90_days, z.next_expiry from (
        select p.name, p.base_unit as unit, p.min_stock, coalesce(l.n, 0) as on_hand, coalesce(l.old, 0) as expired, coalesce(l.soon, 0) as expiring_90_days, l.nx as next_expiry from public.products p
        left join lateral (select sum(k.on_hand) n, sum(k.on_hand) filter (where k.expiry_date < d) old, sum(k.on_hand) filter (where k.expiry_date >= d and k.expiry_date <= d + 90) soon, min(k.expiry_date) filter (where k.expiry_date >= d) nx from public.lots k where k.establishment_id = p.establishment_id and k.product_id = p.id and k.on_hand > 0) l on true
        where p.establishment_id = s.id and p.status = 'active' and not p.is_regulated) z where z.on_hand <= z.min_stock or z.expired > 0 or z.expiring_90_days > 0 order by z.on_hand > 0, z.expired = 0, z.next_expiry nulls last, z.name limit 300) q;
  else return jsonb_build_object('status', 404, 'code', 'NOT_FOUND'); end if;
  return jsonb_build_object('status', 200, 'data', v);
end $$;

revoke all on function private.ai_rate(text, integer, text), private.ai_boss(uuid), private.ai_money(jsonb), private.finance_figures(uuid, date, date), public.oauth_uri_ok(text), public.oauth_register(text, text[], text), public.oauth_request(text, text, text, text, text, boolean), public.oauth_token(text, text, text, text, text, text, text), public.ai_read(text, text, text, date),
  public.ai_request_get(uuid, uuid), public.ai_approve(uuid, uuid, text[]), public.ai_connection_list(uuid), public.ai_disconnect(uuid, uuid) from public, anon, authenticated;
grant execute on function public.ai_request_get(uuid, uuid), public.ai_approve(uuid, uuid, text[]), public.ai_connection_list(uuid), public.ai_disconnect(uuid, uuid) to authenticated;
do $$ begin if exists (select 1 from pg_roles where rolname = 'service_role') then
  grant execute on function public.oauth_register(text, text[], text), public.oauth_request(text, text, text, text, text, boolean), public.oauth_token(text, text, text, text, text, text, text), public.ai_read(text, text, text, date) to service_role; end if; end $$;

commit;

notify pgrst, 'reload schema';
select 'BN Santé pare' as rezilta,
  (select count(*) from public.cities) as komin_ak_zon,
  (select count(*) from public.plans) as plan,
  (select count(*) from public.establishments) as famasi;
