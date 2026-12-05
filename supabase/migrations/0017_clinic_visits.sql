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
