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
