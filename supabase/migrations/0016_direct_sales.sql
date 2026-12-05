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
