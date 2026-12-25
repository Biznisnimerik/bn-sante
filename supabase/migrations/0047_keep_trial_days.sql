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
