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
