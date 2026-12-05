-- BN Klinik, faz S3: wòl klinik, pèmisyon, depatman, sèvis, dosye pasyan ak jounal lekti.
-- Règ yo (desizyon itilizatè a, 2026-12-05):
--   * Pwopriyetè ak manadjè PA wè kontni medikal la, sof si manm nan make "klinisyen" (is_clinician):
--     lè sa a li jwenn pèmisyon yon doktè anplis pa li.
--   * Chak klinik bay pwòp nimewo dosye li: ANE-000123 (egzanp 2026-000123). NIF/CIN ak telefòn opsyonèl.
--   * Chak fwa yon moun louvri yon dosye, sa ekri nan patient_access_log (ajoute sèlman).
--   * Aplikasyon an se yon zouti jesyon: desizyon klinik yo rete responsablite pèsonèl medikal la.

-- ---------- Pèmisyon wòl klinik yo ----------
insert into public.role_permissions (role, permission)
select r.role::public.member_role, p from (values
 ('owner',        'patient.view,patient.edit,queue.manage,emergency.flag,services.manage'),
 ('manager',      'patient.view,patient.edit,queue.manage,emergency.flag,services.manage'),
 ('doctor',       'catalog.view,stock.view,patient.view,patient.edit,clinical.view,clinical.write,vitals.write,queue.manage,emergency.flag,emergency.downgrade,lab.write'),
 ('nurse',        'catalog.view,stock.view,patient.view,patient.edit,clinical.view,clinical.write,vitals.write,queue.manage,emergency.flag,emergency.downgrade'),
 ('receptionist', 'patient.view,patient.edit,queue.manage,emergency.flag'),
 ('cashier',      'patient.view,emergency.flag'),
 ('lab_tech',     'patient.view,lab.write,emergency.flag')
) r(role, list), unnest(string_to_array(r.list, ',')) p
on conflict do nothing;

-- Wòl ki mache pou chak kalite etablisman. Yon klinik ka gen pwòp famasi li (famasyen, stock).
create or replace function private.role_fits(k public.establishment_kind, r public.member_role) returns boolean
language sql immutable set search_path = '' as $$
  select case k
    when 'pharmacy' then r::text in ('owner','manager','pharmacist','cashier','stock','purchaser')
    when 'clinic'   then r::text in ('owner','manager','doctor','nurse','receptionist','cashier','lab_tech','pharmacist','stock','purchaser')
    else r::text in ('owner','manager') end;
$$;
create or replace function private.check_role_fits() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.role_fits((select kind from public.establishments where id = new.establishment_id), new.role) then
    raise exception 'Wòl sa a pa mache pou kalite etablisman sa a' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists memberships_role_fits on public.memberships;
create trigger memberships_role_fits before insert or update of role on public.memberships
  for each row execute function private.check_role_fits();
drop trigger if exists invitations_role_fits on public.member_invitations;
create trigger invitations_role_fits before insert or update of role on public.member_invitations
  for each row execute function private.check_role_fits();

-- ---------- Klinisyen: pwopriyetè oswa manadjè ki se doktè tou ----------
alter table public.memberships add column if not exists is_clinician boolean not null default false;

create or replace function private.has_permission(p uuid, perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.session_ok() and exists (select 1 from public.memberships m
    join public.role_permissions rp on rp.permission = perm
      and (rp.role = m.role or (m.is_clinician and m.role in ('owner','manager') and rp.role = 'doctor'))
    where m.establishment_id = p and m.user_id = (select auth.uid()) and m.is_active);
$$;
create or replace function private.my_establishments(perm text default null) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select case when not private.session_ok() then '{}'::uuid[] else
    (select coalesce(array_agg(m.establishment_id), '{}') from public.memberships m
     where m.user_id = (select auth.uid()) and m.is_active
       and (perm is null or exists (select 1 from public.role_permissions rp where rp.permission = perm
            and (rp.role = m.role or (m.is_clinician and m.role in ('owner','manager') and rp.role = 'doctor'))))) end;
$$;

create or replace function public.set_clinician(p_establishment uuid, p_user uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.member_role;
begin
  perform private.require_write(p_establishment, 'members.manage');
  perform private.require_clinic(p_establishment);
  select role into r from public.memberships where establishment_id = p_establishment and user_id = p_user and is_active;
  if r is null then raise exception 'Anplwaye sa a pa nan ekip la' using errcode = 'P0002'; end if;
  if r not in ('owner','manager') then raise exception 'Sèlman pwopriyetè oswa manadjè (lòt wòl yo gen pèmisyon pa yo deja)' using errcode = '22023'; end if;
  update public.memberships set is_clinician = p_on where establishment_id = p_establishment and user_id = p_user;
  perform private.audit(p_establishment, 'member.clinician', 'membership', p_user::text, jsonb_build_object('on', p_on));
end $$;

create or replace function private.require_clinic(p uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.establishments where id = p and kind = 'clinic') then
    raise exception 'BN:not_clinic' using errcode = '22023';
  end if;
end $$;

-- ---------- Depatman ak sèvis ----------
create table if not exists public.departments (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 80),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id)
);
create unique index if not exists departments_name on public.departments (establishment_id, lower(btrim(name)));

create table if not exists public.services (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  department_id uuid,
  name text not null check (length(btrim(name)) between 2 and 120),
  price_minor bigint not null default 0 check (price_minor between 0 and 100000000000),
  currency public.currency_code not null default 'HTG',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (establishment_id, id),
  foreign key (establishment_id, department_id) references public.departments (establishment_id, id) on delete restrict
);
create unique index if not exists services_name on public.services (establishment_id, lower(btrim(name)));

-- ---------- Pasyan ----------
create table if not exists public.patients (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  record_no text not null,
  first_name text not null check (length(btrim(first_name)) between 1 and 80),
  last_name text not null check (length(btrim(last_name)) between 1 and 80),
  sex text not null check (sex in ('F','M')),
  birth_date date check (birth_date between date '1900-01-01' and current_date),
  birth_year_estimated boolean not null default false,   -- dat la soti nan yon laj apeprè
  phone text check (phone ~ '^[0-9 +()-]{6,20}$'),
  nif text check (length(btrim(nif)) between 5 and 20),
  cin text check (length(btrim(cin)) between 5 and 20),
  city_id bigint references public.cities(id),
  address text check (length(address) <= 200),
  emergency_name text check (length(emergency_name) <= 120),
  emergency_phone text check (emergency_phone ~ '^[0-9 +()-]{6,20}$'),
  guardian_name text check (length(guardian_name) <= 120),        -- responsab yon timoun oswa yon moun ki pa ka deside
  is_active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (establishment_id, id),
  unique (establishment_id, record_no)
);
create index if not exists patients_name on public.patients (establishment_id, lower(last_name), lower(first_name));
create index if not exists patients_phone on public.patients (establishment_id, phone) where phone is not null;

-- Kiyès ki louvri ki dosye, ak ki lè. Ajoute sèlman.
create table if not exists public.patient_access_log (
  id bigint generated always as identity primary key,
  establishment_id uuid not null,
  patient_id uuid not null,
  actor_id uuid not null,
  action text not null check (action in ('view','create','update')),
  at timestamptz not null default now(),
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict
);
create index if not exists patient_access_patient on public.patient_access_log (establishment_id, patient_id, at desc);
drop trigger if exists patient_access_append_only on public.patient_access_log;
create trigger patient_access_append_only before update or delete on public.patient_access_log
  for each row execute function private.forbid_change();

-- Tout aksè pase nan fonksyon sèvè yo (RPC). Pa gen lekti dirèk sou tablo sa yo.
revoke all on public.departments, public.services, public.patients, public.patient_access_log from public, anon, authenticated;
alter table public.departments enable row level security;
alter table public.services enable row level security;
alter table public.patients enable row level security;
alter table public.patient_access_log enable row level security;

-- ---------- RPC: sèvis ak depatman ----------
create or replace function public.clinic_setup(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.is_member(p_establishment) then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  perform private.require_clinic(p_establishment);
  return jsonb_build_object(
    'departments', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'is_active', d.is_active) order by d.name)
                             from public.departments d where d.establishment_id = p_establishment), '[]'),
    'services', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'department_id', s.department_id,
                             'price_minor', s.price_minor, 'currency', s.currency, 'is_active', s.is_active) order by s.name)
                          from public.services s where s.establishment_id = p_establishment), '[]'));
end $$;

create or replace function public.save_department(p_establishment uuid, p_id uuid, p_name text, p_active boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare rid uuid := p_id;
begin
  perform private.require_write(p_establishment, 'services.manage');
  perform private.require_clinic(p_establishment);
  if rid is null then
    insert into public.departments (establishment_id, name, is_active) values (p_establishment, btrim(p_name), p_active) returning id into rid;
  else
    update public.departments set name = btrim(p_name), is_active = p_active where establishment_id = p_establishment and id = rid;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  end if;
  perform private.audit(p_establishment, 'department.saved', 'department', rid::text, jsonb_build_object('name', btrim(p_name), 'active', p_active));
  return rid;
exception when unique_violation then raise exception 'BN:duplicate_name' using errcode = '23505';
end $$;

create or replace function public.save_service(p_establishment uuid, p_id uuid, p_name text, p_department uuid,
  p_price_minor bigint, p_currency public.currency_code default 'HTG', p_active boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare rid uuid := p_id;
begin
  perform private.require_write(p_establishment, 'services.manage');
  perform private.require_clinic(p_establishment);
  if p_currency not in ('HTG','USD') then raise exception 'BN:currency' using errcode = '22023'; end if;
  if rid is null then
    insert into public.services (establishment_id, name, department_id, price_minor, currency, is_active)
    values (p_establishment, btrim(p_name), p_department, coalesce(p_price_minor, 0), p_currency, p_active) returning id into rid;
  else
    update public.services set name = btrim(p_name), department_id = p_department, price_minor = coalesce(p_price_minor, 0),
      currency = p_currency, is_active = p_active, updated_at = now()
    where establishment_id = p_establishment and id = rid;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  end if;
  perform private.audit(p_establishment, 'service.saved', 'service', rid::text,
    jsonb_build_object('name', btrim(p_name), 'price_minor', p_price_minor, 'currency', p_currency, 'active', p_active));
  return rid;
exception when unique_violation then raise exception 'BN:duplicate_name' using errcode = '23505';
end $$;

-- ---------- RPC: pasyan ----------
-- Idantite sèlman (pa gen kontni medikal): sa resepsyon, kès ak laboratwa bezwen pou jwenn moun nan.
create or replace function private.patient_json(x public.patients) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', x.id, 'record_no', x.record_no, 'first_name', x.first_name, 'last_name', x.last_name,
    'sex', x.sex, 'birth_date', x.birth_date, 'birth_year_estimated', x.birth_year_estimated, 'phone', x.phone,
    'nif', x.nif, 'cin', x.cin, 'city_id', x.city_id, 'address', x.address, 'emergency_name', x.emergency_name,
    'emergency_phone', x.emergency_phone, 'guardian_name', x.guardian_name, 'is_active', x.is_active, 'created_at', x.created_at);
$$;

-- Chèche pa non, telefòn oswa nimewo dosye. Rezilta: lis kout, idantite sèlman.
create or replace function public.search_patients(p_establishment uuid, p_query text, p_limit int default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q text := lower(btrim(coalesce(p_query, ''))); digits text := regexp_replace(coalesce(p_query, ''), '\D', '', 'g');
begin
  perform private.require_user();
  if not private.has_permission(p_establishment, 'patient.view') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  perform private.require_clinic(p_establishment);
  return coalesce((select jsonb_agg(private.patient_json(x) order by x.last_name, x.first_name) from (
    select * from public.patients x where x.establishment_id = p_establishment and x.is_active and (
      q = ''
      or x.record_no = btrim(p_query)
      or lower(x.last_name || ' ' || x.first_name) like '%' || q || '%'
      or lower(x.first_name || ' ' || x.last_name) like '%' || q || '%'
      or (length(digits) >= 6 and regexp_replace(coalesce(x.phone, ''), '\D', '', 'g') like '%' || digits || '%'))
    order by x.updated_at desc limit least(greatest(coalesce(p_limit, 20), 1), 50)) x), '[]');
end $$;

-- Louvri yon dosye: sa toujou ekri nan jounal lekti a.
create or replace function public.patient_file(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.patients;
begin
  perform private.require_user();
  if not private.has_permission(p_establishment, 'patient.view') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  select * into x from public.patients where establishment_id = p_establishment and id = p_patient;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, p_patient, auth.uid(), 'view');
  return jsonb_build_object('patient', private.patient_json(x),
    'clinical_access', private.has_permission(p_establishment, 'clinical.view'));
end $$;

-- Kreye oswa modifye. p_op = idantifyan operasyon an (menm op la 2 fwa = menm rezilta, pou rezo ki koupe).
-- Si p_force = false epi gen yon pasyan ki sanble (menm non + menm dat nesans oswa menm telefòn), nou pa kreye anyen:
-- nou retounen lis moun ki sanble yo pou resepsyonis la verifye.
create or replace function public.save_patient(p_establishment uuid, p_op uuid, p_patient jsonb, p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  req jsonb := jsonb_build_object('patient', p_patient, 'force', p_force);
  done jsonb; pid uuid := nullif(p_patient ->> 'id', '')::uuid; x public.patients; dupes jsonb; yr int; no text;
  fn text := btrim(coalesce(p_patient ->> 'first_name', '')); ln text := btrim(coalesce(p_patient ->> 'last_name', ''));
  bd date := nullif(p_patient ->> 'birth_date', '')::date;
  ph text := nullif(btrim(coalesce(p_patient ->> 'phone', '')), '');
begin
  perform private.require_write(p_establishment, 'patient.edit');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if pid is null and not p_force then
    select jsonb_agg(private.patient_json(d)) into dupes from (
      select * from public.patients d where d.establishment_id = p_establishment and d.is_active
        and lower(d.first_name) = lower(fn) and lower(d.last_name) = lower(ln)
        and ((bd is not null and d.birth_date = bd) or (ph is not null and regexp_replace(d.phone, '\D', '', 'g') = regexp_replace(ph, '\D', '', 'g')))
      limit 5) d;
    if dupes is not null then return jsonb_build_object('status', 'possible_duplicate', 'candidates', dupes); end if;
  end if;
  if pid is null then
    yr := extract(year from private.haiti_today())::int;
    no := yr::text || '-' || lpad(private.next_no(p_establishment, 'patient:' || yr)::text, 6, '0');
    insert into public.patients (establishment_id, record_no, first_name, last_name, sex, birth_date, birth_year_estimated, phone, nif, cin,
      city_id, address, emergency_name, emergency_phone, guardian_name, created_by)
    values (p_establishment, no, fn, ln, p_patient ->> 'sex', bd, coalesce((p_patient ->> 'birth_year_estimated')::boolean, false), ph,
      nullif(btrim(coalesce(p_patient ->> 'nif', '')), ''), nullif(btrim(coalesce(p_patient ->> 'cin', '')), ''),
      nullif(p_patient ->> 'city_id', '')::bigint, nullif(btrim(coalesce(p_patient ->> 'address', '')), ''),
      nullif(btrim(coalesce(p_patient ->> 'emergency_name', '')), ''), nullif(btrim(coalesce(p_patient ->> 'emergency_phone', '')), ''),
      nullif(btrim(coalesce(p_patient ->> 'guardian_name', '')), ''), auth.uid())
    returning * into x;
    insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, x.id, auth.uid(), 'create');
  else
    update public.patients set first_name = fn, last_name = ln, sex = p_patient ->> 'sex', birth_date = bd,
      birth_year_estimated = coalesce((p_patient ->> 'birth_year_estimated')::boolean, false), phone = ph,
      nif = nullif(btrim(coalesce(p_patient ->> 'nif', '')), ''), cin = nullif(btrim(coalesce(p_patient ->> 'cin', '')), ''),
      city_id = nullif(p_patient ->> 'city_id', '')::bigint, address = nullif(btrim(coalesce(p_patient ->> 'address', '')), ''),
      emergency_name = nullif(btrim(coalesce(p_patient ->> 'emergency_name', '')), ''),
      emergency_phone = nullif(btrim(coalesce(p_patient ->> 'emergency_phone', '')), ''),
      guardian_name = nullif(btrim(coalesce(p_patient ->> 'guardian_name', '')), ''), updated_at = now()
    where establishment_id = p_establishment and id = pid
    returning * into x;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, x.id, auth.uid(), 'update');
  end if;
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'patient', private.patient_json(x)));
end $$;

-- Jounal lekti yon dosye: pwopriyetè/manadjè (audit.view) wè kiyès ki louvri l.
create or replace function public.patient_access(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.has_permission(p_establishment, 'audit.view') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('actor', coalesce(u.email, l.actor_id::text), 'action', l.action, 'at', l.at) order by l.at desc)
    from (select * from public.patient_access_log where establishment_id = p_establishment and patient_id = p_patient order by at desc limit 200) l
    left join auth.users u on u.id = l.actor_id), '[]');
end $$;

-- ---------- Dwa ----------
revoke all on function private.role_fits(public.establishment_kind, public.member_role), private.check_role_fits(),
  private.require_clinic(uuid), private.patient_json(public.patients) from public, anon;
revoke all on function public.set_clinician(uuid, uuid, boolean), public.clinic_setup(uuid), public.save_department(uuid, uuid, text, boolean),
  public.save_service(uuid, uuid, text, uuid, bigint, public.currency_code, boolean), public.search_patients(uuid, text, int),
  public.patient_file(uuid, uuid), public.save_patient(uuid, uuid, jsonb, boolean), public.patient_access(uuid, uuid) from public, anon;
grant execute on function public.set_clinician(uuid, uuid, boolean), public.clinic_setup(uuid), public.save_department(uuid, uuid, text, boolean),
  public.save_service(uuid, uuid, text, uuid, bigint, public.currency_code, boolean), public.search_patients(uuid, text, int),
  public.patient_file(uuid, uuid), public.save_patient(uuid, uuid, jsonb, boolean), public.patient_access(uuid, uuid) to authenticated;

-- Lis ekip la montre tou si yon pwopriyetè/manadjè make klinisyen.
drop function if exists public.list_team(uuid);
create function public.list_team(p_establishment uuid) returns table (user_id uuid, email text, role public.member_role, is_active boolean, is_clinician boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.has_permission(p_establishment, 'members.manage') then raise exception 'Ou pa gen dwa wè ekip la' using errcode = '42501'; end if;
  return query select m.user_id, u.email::text, m.role, m.is_active, m.is_clinician from public.memberships m join auth.users u on u.id = m.user_id
    where m.establishment_id = p_establishment order by m.is_active desc, m.created_at;
end $$;
revoke all on function public.list_team(uuid) from public, anon;
grant execute on function public.list_team(uuid) to authenticated;
