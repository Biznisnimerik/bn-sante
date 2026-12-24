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
