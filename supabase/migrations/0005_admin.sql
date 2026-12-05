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
