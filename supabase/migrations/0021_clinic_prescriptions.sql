-- BN Klinik, faz S6a: alèji pasyan ak preskripsyon (òdonans).
-- Règ yo (plan 2026-12-09, skill medication-administration-safety):
--   * Alèji yo pa efase: yo retire ak yon rezon (istwa a rete).
--   * Yon preskripsyon pa chanje apre l fèt: yon erè korije lè w anile l (rezon) epi fè yon lòt.
--   * Si yon medikaman tonbe sou yon alèji pasyan an (menm sibstans oswa menm fanmi: penisilin, sulfa, AINS, sefalosporin),
--     sèvè a refize l (BN:allergy_conflict) sof si preskriptè a bay yon rezon. Rezon an rete ekri.
--   * Medikaman "gwo risk" (lis ISMP: ensilin, eparin, opyoyid, KCl konsantre...) make high_alert pou tout moun wè l.
--   * Famasyen an wè preskripsyon aktif yo (medikaman + alèji sèlman, pa dyagnostik) epi li make yo "bay".
--   * Aplikasyon an se yon zouti jesyon: desizyon klinik yo rete responsablite pèsonèl medikal la.

insert into public.role_permissions (role, permission)
select r.role::public.member_role, p from (values ('pharmacist', 'rx.dispense')) r(role, list), unnest(string_to_array(r.list, ',')) p
on conflict do nothing;

alter table public.patient_access_log drop constraint if exists patient_access_log_action_check;
alter table public.patient_access_log add constraint patient_access_log_action_check check (action in ('view','create','update','clinical','rx'));

-- ---------- Tablo ----------
create table if not exists public.patient_allergies (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  patient_id uuid not null,
  substance text not null check (length(btrim(substance)) between 2 and 120),
  reaction text check (length(reaction) <= 200),
  severity text not null default 'unknown' check (severity in ('mild','moderate','severe','unknown')),
  is_active boolean not null default true,
  removed_reason text check (length(removed_reason) <= 300),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  removed_by uuid,
  removed_at timestamptz,
  primary key (establishment_id, id),
  check (is_active or length(btrim(coalesce(removed_reason, ''))) >= 3),
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict
);
create index if not exists patient_allergies_patient on public.patient_allergies (establishment_id, patient_id);

create table if not exists public.prescriptions (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  rx_no text not null,
  visit_id uuid not null,
  patient_id uuid not null,
  prescriber_id uuid not null,
  status text not null default 'active' check (status in ('active','dispensed','cancelled')),
  allergy_override text check (length(allergy_override) <= 300),   -- rezon preskriptè a lè gen konfli alèji
  cancel_reason text check (length(cancel_reason) <= 300),
  created_at timestamptz not null default now(),
  closed_by uuid,
  closed_at timestamptz,
  primary key (establishment_id, id),
  unique (establishment_id, rx_no),
  check (status <> 'cancelled' or length(btrim(coalesce(cancel_reason, ''))) >= 3),
  foreign key (establishment_id, visit_id) references public.visits (establishment_id, id) on delete restrict,
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict
);
create index if not exists prescriptions_patient on public.prescriptions (establishment_id, patient_id, created_at desc);
create index if not exists prescriptions_active on public.prescriptions (establishment_id, created_at) where status = 'active';

create table if not exists public.prescription_lines (
  establishment_id uuid not null,
  id bigint generated always as identity,
  prescription_id uuid not null,
  product_id uuid,                                  -- si medikaman an nan stòk klinik la
  drug text not null check (length(btrim(drug)) between 2 and 160),
  dose numeric(10,3) not null check (dose > 0 and dose <= 100000),
  dose_unit text not null check (dose_unit in ('mg','mcg','g','ml','iu','tab','caps','drop','sachet','puff','appl')),
  route text not null check (route in ('po','sl','iv','im','sc','topical','inhaled','rectal','vaginal','eye','ear','nasal')),
  frequency text not null check (length(btrim(frequency)) between 1 and 60),
  duration_days smallint check (duration_days between 1 and 365),
  quantity numeric(10,2) check (quantity > 0 and quantity <= 100000),
  instructions text check (length(instructions) <= 300),
  high_alert boolean not null default false,
  primary key (establishment_id, id),
  foreign key (establishment_id, prescription_id) references public.prescriptions (establishment_id, id) on delete restrict,
  foreign key (establishment_id, product_id) references public.products (establishment_id, id) on delete restrict
);
create index if not exists prescription_lines_rx on public.prescription_lines (establishment_id, prescription_id);

-- Alèji: pa janm efase; sèl chanjman posib se retire l (aktif → retire), rès liy lan pa bouje
create or replace function private.allergy_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or not old.is_active or new.is_active
     or (new.substance, new.reaction, new.severity, new.patient_id, new.created_by, new.created_at)
        is distinct from (old.substance, old.reaction, old.severity, old.patient_id, old.created_by, old.created_at) then
    raise exception 'BN:append_only' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists patient_allergies_guard on public.patient_allergies;
create trigger patient_allergies_guard before update or delete on public.patient_allergies for each row execute function private.allergy_guard();
-- Preskripsyon: sèl chanjman posib se eta a (aktif → bay oswa anile)
create or replace function private.rx_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or old.status <> 'active'
     or (new.rx_no, new.visit_id, new.patient_id, new.prescriber_id, new.allergy_override, new.created_at)
        is distinct from (old.rx_no, old.visit_id, old.patient_id, old.prescriber_id, old.allergy_override, old.created_at) then
    raise exception 'BN:append_only' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists prescriptions_guard on public.prescriptions;
create trigger prescriptions_guard before update or delete on public.prescriptions for each row execute function private.rx_guard();
drop trigger if exists prescription_lines_append_only on public.prescription_lines;
create trigger prescription_lines_append_only before update or delete on public.prescription_lines for each row execute function private.forbid_change();

revoke all on public.patient_allergies, public.prescriptions, public.prescription_lines from public, anon, authenticated;
alter table public.patient_allergies enable row level security;
alter table public.prescriptions enable row level security;
alter table public.prescription_lines enable row level security;

-- ---------- Sekirite medikaman (menm lis ak src/core/meds.js) ----------
-- Tèks pou konpare: miniskil, san aksan, san % ni _ (pou LIKE pa wè yo kòm joker)
create or replace function private.med_key(x text) returns text language sql immutable set search_path = '' as $$
  select translate(lower(btrim(coalesce(x, ''))), 'àâäéèêëîïôöùûüç%_', 'aaaeeeeiioouuuc');
$$;

-- Fanmi medikaman pou alèji kwaze. Chak liy: non fanmi an, epi rasin non medikaman yo (fransè ak angle).
create or replace function private.med_class(x text) returns text language sql immutable set search_path = '' as $$
  select c.name from (values
    ('penicillin', array['penicil','amoxicil','ampicil','cloxacil','oxacil','piperacil','augmentin','benzathine','extencilline']),
    ('cephalosporin', array['cephalo','cefalo','cef','ceph']),
    ('sulfonamide', array['sulfa','cotrimox','co-trimox','bactrim','fansidar']),
    ('nsaid', array['ains','nsaid','anti-inflammatoire','ibupro','diclof','naprox','aspirin','acetylsalicyl','ketopro','indometh','piroxi','meloxi','celecox'])
  ) c(name, stems)
  where exists (select 1 from unnest(c.stems) s where private.med_key(x) like s || '%' or private.med_key(x) like '% ' || s || '%')
  limit 1;
$$;

-- Lis ISMP kout pou swen primè ak klinik
create or replace function private.is_high_alert(x text) returns boolean language sql immutable set search_path = '' as $$
  select exists (select 1 from unnest(array['insulin','insuline','heparin','heparine','enoxaparin','enoxaparine','warfarin','warfarine',
    'morphin','tramadol','codein','fentanyl','pethidin','oxycodon','methadon','potassium chlor','kcl','chlorure de potassium',
    'methotrexat','magnesium sulfat','sulfate de magnesium','oxytocin','ocytocin','digoxin','misoprostol']) s
    where private.med_key(x) like '%' || s || '%');
$$;

-- Konfli ant yon medikaman ak alèji aktif pasyan an
create or replace function private.allergy_hits(p uuid, pt uuid, drug text) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(a.substance order by a.substance), '{}') from public.patient_allergies a
  where a.establishment_id = p and a.patient_id = pt and a.is_active
    and (private.med_key(drug) like '%' || private.med_key(a.substance) || '%'
      or private.med_key(a.substance) like '%' || private.med_key(drug) || '%'
      or private.med_class(a.substance) = private.med_class(drug));
$$;

create or replace function private.allergy_json(a public.patient_allergies) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'substance', a.substance, 'reaction', a.reaction, 'severity', a.severity,
    'is_active', a.is_active, 'removed_reason', a.removed_reason, 'at', a.created_at, 'removed_at', a.removed_at);
$$;

create or replace function private.rx_json(x public.prescriptions) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', x.id, 'rx_no', x.rx_no, 'visit_id', x.visit_id, 'patient_id', x.patient_id, 'status', x.status,
    'allergy_override', x.allergy_override, 'cancel_reason', x.cancel_reason, 'at', x.created_at, 'closed_at', x.closed_at,
    'prescriber', (select u.email from auth.users u where u.id = x.prescriber_id),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('product_id', l.product_id, 'drug', l.drug, 'dose', l.dose, 'dose_unit', l.dose_unit,
        'route', l.route, 'frequency', l.frequency, 'duration_days', l.duration_days, 'quantity', l.quantity,
        'instructions', l.instructions, 'high_alert', l.high_alert) order by l.id)
      from public.prescription_lines l where l.establishment_id = x.establishment_id and l.prescription_id = x.id), '[]'));
$$;

-- ---------- RPC: alèji ----------
create or replace function public.save_allergy(p_establishment uuid, p_op uuid, p_patient uuid, p_allergy jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('patient', p_patient, 'allergy', p_allergy); done jsonb; a public.patient_allergies;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if exists (select 1 from public.patient_allergies where establishment_id = p_establishment and patient_id = p_patient and is_active
      and private.med_key(substance) = private.med_key(p_allergy ->> 'substance')) then
    raise exception 'BN:allergy_exists' using errcode = '22023';
  end if;
  insert into public.patient_allergies (establishment_id, patient_id, substance, reaction, severity, created_by)
  values (p_establishment, p_patient, btrim(p_allergy ->> 'substance'), nullif(btrim(coalesce(p_allergy ->> 'reaction', '')), ''),
    coalesce(nullif(p_allergy ->> 'severity', ''), 'unknown'), auth.uid())
  returning * into a;
  perform private.audit(p_establishment, 'allergy.added', 'patient', p_patient::text, '{}');
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'allergy', private.allergy_json(a)));
exception
  when check_violation or not_null_violation then raise exception 'BN:allergy_invalid' using errcode = '22023';
  when foreign_key_violation then raise exception 'BN:not_found' using errcode = 'P0002';
end $$;

create or replace function public.remove_allergy(p_establishment uuid, p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.patient_allergies;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  update public.patient_allergies set is_active = false, removed_reason = btrim(p_reason), removed_by = auth.uid(), removed_at = now()
  where establishment_id = p_establishment and id = p_id and is_active returning * into a;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.audit(p_establishment, 'allergy.removed', 'patient', a.patient_id::text, jsonb_build_object('reason', btrim(p_reason)));
  return private.allergy_json(a);
end $$;

-- ---------- RPC: preskripsyon ----------
-- p_lines: [{product_id?, drug, dose, dose_unit, route, frequency, duration_days?, quantity?, instructions?}]
create or replace function public.create_prescription(p_establishment uuid, p_op uuid, p_visit uuid, p_lines jsonb, p_override text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('visit', p_visit, 'lines', p_lines, 'override', p_override); done jsonb;
  x public.visits; rx public.prescriptions; l jsonb; drug text; hits jsonb := '[]'; h text[]; yr text := to_char(private.haiti_today(), 'YYYY');
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 20 then raise exception 'BN:rx_invalid' using errcode = '22023'; end if;
  x := private.visit_row(p_establishment, p_visit);
  if x.status = 'cancelled' then raise exception 'BN:visit_closed' using errcode = '22023'; end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    drug := btrim(coalesce(l ->> 'drug', ''));
    h := private.allergy_hits(p_establishment, x.patient_id, drug);
    if cardinality(h) > 0 then hits := hits || jsonb_build_object('drug', drug, 'allergies', to_jsonb(h)); end if;
  end loop;
  if jsonb_array_length(hits) > 0 and length(btrim(coalesce(p_override, ''))) < 3 then
    raise exception 'BN:allergy_conflict' using errcode = '22023', detail = hits::text;
  end if;
  insert into public.prescriptions (establishment_id, rx_no, visit_id, patient_id, prescriber_id, allergy_override)
  values (p_establishment, yr || '-' || lpad(private.next_no(p_establishment, 'rx:' || yr)::text, 6, '0'), x.id, x.patient_id, auth.uid(),
    case when jsonb_array_length(hits) > 0 then btrim(p_override) end)
  returning * into rx;
  for l in select * from jsonb_array_elements(p_lines) loop
    insert into public.prescription_lines (establishment_id, prescription_id, product_id, drug, dose, dose_unit, route, frequency,
      duration_days, quantity, instructions, high_alert)
    values (p_establishment, rx.id, nullif(l ->> 'product_id', '')::uuid, btrim(l ->> 'drug'), (l ->> 'dose')::numeric, l ->> 'dose_unit', l ->> 'route',
      btrim(l ->> 'frequency'), nullif(l ->> 'duration_days', '')::smallint, nullif(l ->> 'quantity', '')::numeric,
      nullif(btrim(coalesce(l ->> 'instructions', '')), ''),
      private.is_high_alert(l ->> 'drug') or private.is_high_alert((select pr.generic_name from public.products pr
        where pr.establishment_id = p_establishment and pr.id = nullif(l ->> 'product_id', '')::uuid)));
  end loop;
  perform private.audit(p_establishment, 'rx.created', 'prescription', rx.id::text,
    jsonb_build_object('rx_no', rx.rx_no, 'allergy_override', jsonb_array_length(hits) > 0));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'prescription', private.rx_json(rx), 'conflicts', hits));
exception
  when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then
    raise exception 'BN:rx_invalid' using errcode = '22023';
  when foreign_key_violation then raise exception 'BN:not_found' using errcode = 'P0002';
end $$;

create or replace function public.cancel_prescription(p_establishment uuid, p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare rx public.prescriptions;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  update public.prescriptions set status = 'cancelled', cancel_reason = btrim(p_reason), closed_by = auth.uid(), closed_at = now()
  where establishment_id = p_establishment and id = p_id and status = 'active' returning * into rx;
  if not found then raise exception 'BN:rx_state' using errcode = '22023'; end if;
  perform private.audit(p_establishment, 'rx.cancelled', 'prescription', rx.id::text, jsonb_build_object('reason', btrim(p_reason)));
  return private.rx_json(rx);
end $$;

-- Famasyen: preskripsyon aktif yo, ak idantite pasyan an ak alèji li yo (pa gen dyagnostik).
create or replace function public.rx_to_dispense(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'rx.dispense');
  return coalesce((select jsonb_agg(private.rx_json(r) || jsonb_build_object('patient', private.patient_json(pt),
      'allergies', coalesce((select jsonb_agg(a.substance order by a.substance) from public.patient_allergies a
        where a.establishment_id = p_establishment and a.patient_id = r.patient_id and a.is_active), '[]'))
    order by r.created_at)
    from public.prescriptions r join public.patients pt on pt.establishment_id = r.establishment_id and pt.id = r.patient_id
    where r.establishment_id = p_establishment and r.status = 'active' and r.created_at > now() - interval '30 days'), '[]');
end $$;

-- shortcut: pa lye ak vant lan (sale_id); famasyen an vann nan kès la epi li make l bay. Lye yo si yo mande rapò pa preskripsyon.
create or replace function public.dispense_prescription(p_establishment uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare rx public.prescriptions;
begin
  perform private.require_write(p_establishment, 'rx.dispense');
  perform private.require_clinic(p_establishment);
  update public.prescriptions set status = 'dispensed', closed_by = auth.uid(), closed_at = now()
  where establishment_id = p_establishment and id = p_id and status = 'active' returning * into rx;
  if not found then raise exception 'BN:rx_state' using errcode = '22023'; end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, rx.patient_id, auth.uid(), 'rx');
  perform private.audit(p_establishment, 'rx.dispensed', 'prescription', rx.id::text, jsonb_build_object('rx_no', rx.rx_no));
  return private.rx_json(rx);
end $$;

-- Dosye medikaman yon pasyan: alèji (aktif + retire) ak preskripsyon. Chak lekti ekri nan jounal la.
create or replace function public.patient_meds(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'clinical.view');
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, p_patient, auth.uid(), 'clinical');
  return jsonb_build_object(
    'allergies', coalesce((select jsonb_agg(private.allergy_json(a) order by a.is_active desc, a.created_at desc)
      from public.patient_allergies a where a.establishment_id = p_establishment and a.patient_id = p_patient), '[]'),
    'prescriptions', coalesce((select jsonb_agg(private.rx_json(r) order by r.created_at desc)
      from (select * from public.prescriptions where establishment_id = p_establishment and patient_id = p_patient
            order by created_at desc limit 100) r), '[]'));
end $$;

-- ---------- Dwa ----------
revoke all on function private.med_key(text), private.med_class(text), private.is_high_alert(text), private.allergy_hits(uuid, uuid, text),
  private.allergy_json(public.patient_allergies), private.rx_json(public.prescriptions), private.allergy_guard(), private.rx_guard() from public, anon;
revoke all on function public.save_allergy(uuid, uuid, uuid, jsonb), public.remove_allergy(uuid, uuid, text),
  public.create_prescription(uuid, uuid, uuid, jsonb, text), public.cancel_prescription(uuid, uuid, text),
  public.rx_to_dispense(uuid), public.dispense_prescription(uuid, uuid), public.patient_meds(uuid, uuid) from public, anon;
grant execute on function public.save_allergy(uuid, uuid, uuid, jsonb), public.remove_allergy(uuid, uuid, text),
  public.create_prescription(uuid, uuid, uuid, jsonb, text), public.cancel_prescription(uuid, uuid, text),
  public.rx_to_dispense(uuid), public.dispense_prescription(uuid, uuid), public.patient_meds(uuid, uuid) to authenticated;
