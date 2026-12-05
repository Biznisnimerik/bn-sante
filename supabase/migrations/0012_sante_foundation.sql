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
