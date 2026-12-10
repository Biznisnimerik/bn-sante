-- BN Klinik, faz S6c: referans (fiche de référence / contre-référence) ak dokiman medikal.
-- Règ yo (plan 2026-12-09):
--   * Yon referans pa chanje apre l fèt. Li fèmen yon sèl fwa: "fini" (ak repons lòt sant lan) oswa "anile" (ak rezon).
--   * Dokiman yo (PDF, foto) nan yon bucket prive. Yo pa janm efase: yo retire ak yon rezon, fichye a rete (dosye medikal).
--   * Sèlman moun ki gen clinical.view wè yo; chak ouvèti ekri nan jounal aksè a.
--   * Swivi a se yon randevou (0017): pa gen tablo anplis.

alter table public.patient_access_log drop constraint if exists patient_access_log_action_check;
alter table public.patient_access_log add constraint patient_access_log_action_check check (action in ('view','create','update','clinical','rx','document'));

-- ---------- Tablo ----------
create table if not exists public.referrals (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  ref_no text not null,
  visit_id uuid not null,
  patient_id uuid not null,
  to_facility text not null check (length(btrim(to_facility)) between 2 and 160),
  to_service text check (length(to_service) <= 120),
  urgency text not null default 'routine' check (urgency in ('routine','urgent','emergency')),
  reason text not null check (length(btrim(reason)) between 3 and 500),
  summary text check (length(summary) <= 2000),          -- rezime klinik: sa yo jwenn, sa yo bay deja
  status text not null default 'open' check (status in ('open','completed','cancelled')),
  outcome text check (length(outcome) <= 1000),          -- repons lòt sant lan (kontre-referans) oswa rezon anilasyon
  created_by uuid not null,
  created_at timestamptz not null default now(),
  closed_by uuid,
  closed_at timestamptz,
  primary key (establishment_id, id),
  unique (establishment_id, ref_no),
  check (status = 'open' or length(btrim(coalesce(outcome, ''))) >= 3),
  foreign key (establishment_id, visit_id) references public.visits (establishment_id, id) on delete restrict,
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict
);
create index if not exists referrals_patient on public.referrals (establishment_id, patient_id, created_at desc);
create index if not exists referrals_open on public.referrals (establishment_id, created_at) where status = 'open';

create table if not exists public.patient_documents (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  patient_id uuid not null,
  visit_id uuid,
  kind text not null default 'other' check (kind in ('lab_report','imaging','letter','consent','other')),
  title text not null check (length(btrim(title)) between 2 and 120),
  path text not null unique check (length(path) <= 300),
  mime text not null check (mime in ('application/pdf','image/jpeg','image/png','image/webp')),
  size_bytes int not null check (size_bytes between 1 and 10485760),
  is_active boolean not null default true,
  removed_reason text check (length(removed_reason) <= 300),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  removed_by uuid,
  removed_at timestamptz,
  primary key (establishment_id, id),
  check (is_active or length(btrim(coalesce(removed_reason, ''))) >= 3),
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict,
  foreign key (establishment_id, visit_id) references public.visits (establishment_id, id) on delete restrict
);
create index if not exists patient_documents_patient on public.patient_documents (establishment_id, patient_id, created_at desc);

-- Referans: sèl chanjman posib se fèmen l (ouvè → fini/anile)
create or replace function private.referral_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or old.status <> 'open'
     or (new.ref_no, new.visit_id, new.patient_id, new.to_facility, new.to_service, new.urgency, new.reason, new.summary, new.created_by, new.created_at)
        is distinct from (old.ref_no, old.visit_id, old.patient_id, old.to_facility, old.to_service, old.urgency, old.reason, old.summary, old.created_by, old.created_at) then
    raise exception 'BN:append_only' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists referrals_guard on public.referrals;
create trigger referrals_guard before update or delete on public.referrals for each row execute function private.referral_guard();
-- Dokiman: sèl chanjman posib se retire l (aktif → retire)
create or replace function private.document_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or not old.is_active or new.is_active
     or (new.patient_id, new.visit_id, new.kind, new.title, new.path, new.mime, new.size_bytes, new.created_by, new.created_at)
        is distinct from (old.patient_id, old.visit_id, old.kind, old.title, old.path, old.mime, old.size_bytes, old.created_by, old.created_at) then
    raise exception 'BN:append_only' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists patient_documents_guard on public.patient_documents;
create trigger patient_documents_guard before update or delete on public.patient_documents for each row execute function private.document_guard();

revoke all on public.referrals, public.patient_documents from public, anon, authenticated;
alter table public.referrals enable row level security;
alter table public.patient_documents enable row level security;

create or replace function private.referral_json(r public.referrals) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'ref_no', r.ref_no, 'visit_id', r.visit_id, 'patient_id', r.patient_id, 'to_facility', r.to_facility,
    'to_service', r.to_service, 'urgency', r.urgency, 'reason', r.reason, 'summary', r.summary, 'status', r.status, 'outcome', r.outcome,
    'at', r.created_at, 'closed_at', r.closed_at, 'by', (select u.email from auth.users u where u.id = r.created_by));
$$;
create or replace function private.document_json(d public.patient_documents) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'visit_id', d.visit_id, 'kind', d.kind, 'title', d.title, 'mime', d.mime, 'size', d.size_bytes,
    'is_active', d.is_active, 'removed_reason', d.removed_reason, 'at', d.created_at, 'by', (select u.email from auth.users u where u.id = d.created_by));
$$;

-- ---------- RPC: referans ----------
create or replace function public.create_referral(p_establishment uuid, p_op uuid, p_visit uuid, p_ref jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('visit', p_visit, 'ref', p_ref); done jsonb; x public.visits; r public.referrals;
  yr text := to_char(private.haiti_today(), 'YYYY');
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  x := private.visit_row(p_establishment, p_visit);
  if x.status = 'cancelled' then raise exception 'BN:visit_closed' using errcode = '22023'; end if;
  insert into public.referrals (establishment_id, ref_no, visit_id, patient_id, to_facility, to_service, urgency, reason, summary, created_by)
  values (p_establishment, 'R' || yr || '-' || lpad(private.next_no(p_establishment, 'ref:' || yr)::text, 6, '0'), x.id, x.patient_id,
    btrim(p_ref ->> 'to_facility'), nullif(btrim(coalesce(p_ref ->> 'to_service', '')), ''), coalesce(nullif(p_ref ->> 'urgency', ''), 'routine'),
    btrim(p_ref ->> 'reason'), nullif(btrim(coalesce(p_ref ->> 'summary', '')), ''), auth.uid())
  returning * into r;
  perform private.audit(p_establishment, 'referral.created', 'patient', x.patient_id::text, jsonb_build_object('ref_no', r.ref_no, 'urgency', r.urgency));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'referral', private.referral_json(r)));
exception
  when check_violation or not_null_violation then raise exception 'BN:referral_invalid' using errcode = '22023';
end $$;

create or replace function public.close_referral(p_establishment uuid, p_id uuid, p_status text, p_outcome text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.referrals;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  if p_status not in ('completed','cancelled') then raise exception 'BN:referral_invalid' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_outcome, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  update public.referrals set status = p_status, outcome = btrim(p_outcome), closed_by = auth.uid(), closed_at = now()
  where establishment_id = p_establishment and id = p_id and status = 'open' returning * into r;
  if not found then raise exception 'BN:referral_state' using errcode = '22023'; end if;
  perform private.audit(p_establishment, 'referral.' || p_status, 'patient', r.patient_id::text, jsonb_build_object('ref_no', r.ref_no));
  return private.referral_json(r);
exception
  when check_violation then raise exception 'BN:referral_invalid' using errcode = '22023';
end $$;

-- ---------- RPC: dokiman ----------
-- Kliyan an voye fichye a nan bucket patient-docs (chemen: etablisman/pasyan/non), epi li anrejistre l isit la.
create or replace function public.add_document(p_establishment uuid, p_op uuid, p_patient uuid, p_visit uuid, p_doc jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('patient', p_patient, 'visit', p_visit, 'doc', p_doc); done jsonb; d public.patient_documents;
  pth text := p_doc ->> 'path'; ok boolean;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if pth is null or pth not like p_establishment::text || '/' || p_patient::text || '/%' or pth like '%..%' then
    raise exception 'BN:document_invalid' using errcode = '22023';
  end if;
  if to_regclass('storage.objects') is not null then
    execute 'select exists (select 1 from storage.objects where bucket_id = ''patient-docs'' and name = $1)' into ok using pth;
    if not ok then raise exception 'BN:document_missing' using errcode = '22023'; end if;
  end if;
  if p_visit is not null and not exists (select 1 from public.visits where establishment_id = p_establishment and id = p_visit and patient_id = p_patient) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  insert into public.patient_documents (establishment_id, patient_id, visit_id, kind, title, path, mime, size_bytes, created_by)
  values (p_establishment, p_patient, p_visit, coalesce(nullif(p_doc ->> 'kind', ''), 'other'), btrim(p_doc ->> 'title'), pth,
    p_doc ->> 'mime', (p_doc ->> 'size')::int, auth.uid())
  returning * into d;
  perform private.audit(p_establishment, 'document.added', 'patient', p_patient::text, jsonb_build_object('kind', d.kind));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'document', private.document_json(d)));
exception
  when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then raise exception 'BN:document_invalid' using errcode = '22023';
  when unique_violation then raise exception 'BN:document_invalid' using errcode = '23505';
  when foreign_key_violation then raise exception 'BN:not_found' using errcode = 'P0002';
end $$;

create or replace function public.remove_document(p_establishment uuid, p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.patient_documents;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  update public.patient_documents set is_active = false, removed_reason = btrim(p_reason), removed_by = auth.uid(), removed_at = now()
  where establishment_id = p_establishment and id = p_id and is_active returning * into d;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.audit(p_establishment, 'document.removed', 'patient', d.patient_id::text, jsonb_build_object('reason', btrim(p_reason)));
  return private.document_json(d);
end $$;

-- Bay chemen fichye a pou kliyan an siyen yon URL 10 minit. shortcut: bucket la kite moun ki gen clinical.view siyen dirèkteman;
-- jounal la konte ouvèti ki pase nan app la. Pou yon kontwòl total, mete siyen an nan yon Edge Function.
create or replace function public.open_document(p_establishment uuid, p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare d public.patient_documents;
begin
  perform private.require_perm(p_establishment, 'clinical.view');
  select * into d from public.patient_documents where establishment_id = p_establishment and id = p_id;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, d.patient_id, auth.uid(), 'document');
  return d.path;
end $$;

-- Referans + dokiman yon pasyan (doktè/enfimyè). Chak lekti ekri nan jounal la.
create or replace function public.patient_records(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'clinical.view');
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, p_patient, auth.uid(), 'clinical');
  return jsonb_build_object(
    'referrals', coalesce((select jsonb_agg(private.referral_json(r) order by r.created_at desc) from public.referrals r
      where r.establishment_id = p_establishment and r.patient_id = p_patient), '[]'),
    'documents', coalesce((select jsonb_agg(private.document_json(d) order by d.is_active desc, d.created_at desc) from public.patient_documents d
      where d.establishment_id = p_establishment and d.patient_id = p_patient), '[]'));
end $$;

-- ---------- Storage: bucket prive patient-docs ----------
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('patient-docs', 'patient-docs', false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
    execute 'drop policy if exists bn_pdoc_insert on storage.objects';
    execute 'drop policy if exists bn_pdoc_read on storage.objects';
    execute $p$create policy bn_pdoc_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'patient-docs' and (storage.foldername(name))[1] in
        (select unnest(private.my_establishments('clinical.write'))::text))$p$;
    execute $p$create policy bn_pdoc_read on storage.objects for select to authenticated
      using (bucket_id = 'patient-docs' and (storage.foldername(name))[1] in
        (select unnest(private.my_establishments('clinical.view'))::text))$p$;
  end if;
end $$;

-- ---------- Dwa ----------
revoke all on function private.referral_guard(), private.document_guard(), private.referral_json(public.referrals),
  private.document_json(public.patient_documents) from public, anon;
revoke all on function public.create_referral(uuid, uuid, uuid, jsonb), public.close_referral(uuid, uuid, text, text),
  public.add_document(uuid, uuid, uuid, uuid, jsonb), public.remove_document(uuid, uuid, text), public.open_document(uuid, uuid),
  public.patient_records(uuid, uuid) from public, anon;
grant execute on function public.create_referral(uuid, uuid, uuid, jsonb), public.close_referral(uuid, uuid, text, text),
  public.add_document(uuid, uuid, uuid, uuid, jsonb), public.remove_document(uuid, uuid, text), public.open_document(uuid, uuid),
  public.patient_records(uuid, uuid) to authenticated;
