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
