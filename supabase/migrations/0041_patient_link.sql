-- Dosye pasyan an sou telefòn li: yon lyen pèsonèl + yon kòd sekrè 6 chif. Li ka li sèlman.
-- Pasyan an wè: non li, klinik la, pwochen randevou yo, òdonans yo, vaksen yo. PA GEN rezilta laboratwa, nòt, dyagnostik, alèji ni maladi.
-- Baz la kenbe sèlman anprent (hash) lyen an ak kòd la: pèsonn pa ka li yo ankò apre yo fin kreye.
-- 5 move kòd youn apre lòt bloke lyen an nèt; klinik la dwe fè yon lòt. Yon lyen dire 1 an.

create table if not exists public.patient_links (
  establishment_id uuid not null,
  patient_id uuid not null,
  token_hash bytea not null unique,
  pin_hash text not null,
  misses smallint not null default 0,
  opens int not null default 0,
  last_opened_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '1 year',
  primary key (establishment_id, patient_id),          -- yon sèl lyen pa pasyan: yon nouvo ranplase ansyen an
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict
);
alter table public.patient_links enable row level security;
revoke all on public.patient_links from public, anon, authenticated;

-- Doktè ak enfimyè sèlman: moun ki kreye lyen an wè kòd la, kidonk li ta ka louvri dosye a.
create or replace function public.patient_link_make(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare tok text := private.rx_code() || private.rx_code(); b bytea := extensions.gen_random_bytes(4); pin text;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_care(p_establishment);
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient and is_active) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  pin := lpad(((get_byte(b, 0)::bigint * 16777216 + get_byte(b, 1) * 65536 + get_byte(b, 2) * 256 + get_byte(b, 3)) % 1000000)::text, 6, '0');
  insert into public.patient_links (establishment_id, patient_id, token_hash, pin_hash, created_by)
  values (p_establishment, p_patient, extensions.digest(tok, 'sha256'), extensions.crypt(pin, extensions.gen_salt('bf', 8)), auth.uid())
  on conflict (establishment_id, patient_id) do update set token_hash = excluded.token_hash, pin_hash = excluded.pin_hash, misses = 0, opens = 0,
    last_opened_at = null, created_by = excluded.created_by, created_at = now(), expires_at = now() + interval '1 year';
  perform private.audit(p_establishment, 'patient.link_made', 'patient', p_patient::text, '{}');
  return jsonb_build_object('token', tok, 'pin', pin);
end $$;

create or replace function public.patient_link_status(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'clinical.view');
  perform private.require_care(p_establishment);
  return coalesce((select jsonb_build_object('created_at', l.created_at, 'expires_at', l.expires_at, 'last_opened_at', l.last_opened_at, 'opens', l.opens,
      'state', case when l.misses >= 5 then 'blocked' when l.expires_at <= now() then 'expired' else 'open' end)
    from public.patient_links l where l.establishment_id = p_establishment and l.patient_id = p_patient), '{"state":"none"}');
end $$;

-- Fèmen pa mande yon abònman aktif: yon klinik dwe toujou ka koupe yon aksè
create or replace function public.patient_link_close(p_establishment uuid, p_patient uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'clinical.write');
  perform private.require_care(p_establishment);
  delete from public.patient_links where establishment_id = p_establishment and patient_id = p_patient;
  if found then perform private.audit(p_establishment, 'patient.link_closed', 'patient', p_patient::text, '{}'); end if;
end $$;

-- Piblik (san kont). Yon move kòd pa leve erè: konsa esè a konte. "for update" fè esè an paralèl pase youn apre lòt.
create or replace function public.patient_link_open(p_token text, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.patient_links; p public.patients; e public.establishments;
begin
  select * into l from public.patient_links where token_hash = extensions.digest(upper(left(coalesce(p_token, ''), 40)), 'sha256') for update;
  if l.patient_id is null or l.expires_at <= now() then return '{"status":"closed"}'; end if;
  select * into p from public.patients where establishment_id = l.establishment_id and id = l.patient_id and is_active;
  select * into e from public.establishments where id = l.establishment_id and verification <> 'suspended';
  if p.id is null or e.id is null then return '{"status":"closed"}'; end if;
  if l.misses >= 5 then return '{"status":"blocked"}'; end if;
  if coalesce(p_pin, '') !~ '^[0-9]{6}$' or extensions.crypt(p_pin, l.pin_hash) <> l.pin_hash then
    update public.patient_links set misses = misses + 1 where establishment_id = l.establishment_id and patient_id = l.patient_id;
    return case when l.misses >= 4 then '{"status":"blocked"}'::jsonb else jsonb_build_object('status', 'wrong', 'left', 4 - l.misses) end;
  end if;
  update public.patient_links set misses = 0, opens = opens + 1, last_opened_at = now() where establishment_id = l.establishment_id and patient_id = l.patient_id;
  return jsonb_build_object('status', 'ok', 'today', private.haiti_today(),
    'patient', jsonb_build_object('first_name', p.first_name, 'last_name', p.last_name, 'record_no', p.record_no),
    'clinic', jsonb_build_object('name', e.name, 'phone', e.phone),
    'appointments', coalesce((select jsonb_agg(x order by x ->> 'at') from (
      select jsonb_build_object('at', a.starts_at, 'service', s.name) x from public.appointments a
      left join public.services s on s.establishment_id = a.establishment_id and s.id = a.service_id
      where a.establishment_id = p.establishment_id and a.patient_id = p.id and a.status = 'booked' and a.starts_at >= now() - interval '2 hours'
      order by a.starts_at limit 10) q), '[]'),
    'prescriptions', coalesce((select jsonb_agg(x order by x ->> 'at' desc) from (
      select jsonb_build_object('rx_no', r.rx_no, 'at', r.created_at, 'status', r.status, 'code', r.code,
        'lines', (select jsonb_agg(jsonb_build_object('drug', i.drug, 'dose', i.dose, 'dose_unit', i.dose_unit, 'route', i.route, 'frequency', i.frequency,
            'duration_days', i.duration_days, 'quantity', i.quantity, 'instructions', i.instructions,
            'given', exists (select 1 from public.rx_fills f where f.establishment_id = i.establishment_id and f.line_id = i.id and f.voided_at is null)) order by i.id)
          from public.prescription_lines i where i.establishment_id = r.establishment_id and i.prescription_id = r.id)) x
      from public.prescriptions r where r.establishment_id = p.establishment_id and r.patient_id = p.id and r.status <> 'cancelled'
      order by r.created_at desc limit 20) q), '[]'),
    'vaccines', coalesce((select jsonb_agg(jsonb_build_object('series', v.series, 'dose_no', v.dose_no, 'on', g.given_on) order by g.given_on desc, g.id desc)
      from public.vaccinations g join public.vaccines v on v.establishment_id = g.establishment_id and v.id = g.vaccine_id
      where g.establishment_id = p.establishment_id and g.patient_id = p.id
        and not exists (select 1 from public.vaccination_voids d where d.vaccination_id = g.id)), '[]'));
end $$;

revoke all on function public.patient_link_make(uuid, uuid), public.patient_link_status(uuid, uuid), public.patient_link_close(uuid, uuid), public.patient_link_open(text, text) from public, anon, authenticated;
grant execute on function public.patient_link_make(uuid, uuid), public.patient_link_status(uuid, uuid), public.patient_link_close(uuid, uuid) to authenticated;
grant execute on function public.patient_link_open(text, text) to anon, authenticated;
