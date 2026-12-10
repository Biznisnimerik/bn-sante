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
