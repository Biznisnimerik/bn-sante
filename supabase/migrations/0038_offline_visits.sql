-- Vizit ki fèt san entènèt: pasyan, alèji, siy vital, nòt ak òdonans antre ansanm, nèt oswa ditou.
-- Dwa, dedoublaj ak alèji pase pa menm fonksyon ak vizit nòmal yo. Dat klinik yo se dat moun nan te ekri a; jounal la kenbe dat li rive a.
create or replace function private.happened_at() returns trigger language plpgsql set search_path = '' as $$
declare h text := nullif(current_setting('bn.happened_at', true), '');
begin
  if h is not null then
    if tg_table_name = 'vitals' then new.at := h::timestamptz; else new.created_at := h::timestamptz; end if;
  end if;
  return new;
end $$;
drop trigger if exists vitals_happened_at on public.vitals;
create trigger vitals_happened_at before insert on public.vitals for each row execute function private.happened_at();
drop trigger if exists clinical_notes_happened_at on public.clinical_notes;
create trigger clinical_notes_happened_at before insert on public.clinical_notes for each row execute function private.happened_at();
drop trigger if exists prescriptions_happened_at on public.prescriptions;
create trigger prescriptions_happened_at before insert on public.prescriptions for each row execute function private.happened_at();

create or replace function public.sync_offline_visit(p_establishment uuid, p_op uuid, p_visit jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('offline_visit', p_visit); done jsonb; r jsonb; a jsonb; happened timestamptz; d date;
  pid uuid; vid uuid; fresh boolean; ln text; rx text; pt jsonb := (p_visit -> 'patient') - 'id';
  no text := nullif(btrim(coalesce(p_visit ->> 'record_no', '')), '');
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_perm(p_establishment, 'vitals.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  happened := (p_visit ->> 'at')::timestamptz;
  if happened is null or happened > now() + interval '1 hour' or happened < now() - interval '60 days' then
    raise exception 'BN:offline_date' using errcode = '22023';
  end if;
  happened := least(happened, now());
  d := (happened at time zone 'America/Port-au-Prince')::date;
  if no is not null then
    select p.id, p.last_name into pid, ln from public.patients p where p.establishment_id = p_establishment and p.record_no = no and p.is_active;
    -- Yon chif mal tape pa dwe mete vizit la nan dosye yon lòt moun
    if pid is null or lower(btrim(ln)) <> lower(btrim(coalesce(pt ->> 'last_name', ''))) then
      raise exception 'BN:record_mismatch' using errcode = '22023';
    end if;
  else
    r := public.save_patient(p_establishment, gen_random_uuid(), pt, coalesce((p_visit ->> 'is_new')::boolean, false));
    if r ->> 'status' = 'possible_duplicate' then
      raise exception 'BN:offline_duplicate' using errcode = '22023', detail = (r -> 'candidates')::text;
    end if;
    pid := (r -> 'patient' ->> 'id')::uuid;
  end if;
  for a in select * from jsonb_array_elements(coalesce(p_visit -> 'allergies', '[]')) loop
    if not exists (select 1 from public.patient_allergies x where x.establishment_id = p_establishment and x.patient_id = pid and x.is_active
        and private.med_key(x.substance) = private.med_key(a #>> '{}')) then
      perform public.save_allergy(p_establishment, gen_random_uuid(), pid, jsonb_build_object('substance', a #>> '{}'));
    end if;
  end loop;
  r := public.check_in(p_establishment, gen_random_uuid(), pid);
  vid := (r -> 'visit' ->> 'id')::uuid; fresh := r ->> 'status' = 'saved';
  perform set_config('bn.happened_at', happened::text, true);
  perform private.add_vitals(p_establishment, vid, p_visit -> 'vitals');
  if exists (select 1 from jsonb_each_text(coalesce(p_visit -> 'note', '{}')) e where nullif(btrim(e.value), '') is not null) then
    perform public.save_note(p_establishment, gen_random_uuid(), vid, (p_visit -> 'note') - 'amends');
  end if;
  if jsonb_array_length(coalesce(p_visit -> 'lines', '[]')) > 0 then
    rx := public.create_prescription(p_establishment, gen_random_uuid(), vid, p_visit -> 'lines', p_visit ->> 'override') -> 'prescription' ->> 'rx_no';
  end if;
  perform set_config('bn.happened_at', '', true);
  -- Si pasyan an te deja gen yon vizit ouvè, enfòmasyon yo antre ladan l epi moun ki sou plas la ap fèmen l
  if fresh then
    update public.visits set status = 'done', visit_date = d, arrived_at = happened, started_at = happened, ended_at = happened,
      clinician_id = auth.uid(), reason = nullif(btrim(coalesce(p_visit ->> 'reason', '')), ''), updated_at = now(),
      ticket_no = case when d = visit_date then ticket_no else private.next_no(p_establishment, 'ticket:' || d)::int end
    where establishment_id = p_establishment and id = vid;
  end if;
  perform private.audit(p_establishment, 'visit.offline', 'visit', vid::text, jsonb_build_object('happened_at', happened));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'visit', vid, 'patient', pid, 'rx_no', rx));
exception
  when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range or invalid_datetime_format or datetime_field_overflow then
    raise exception 'BN:offline_invalid' using errcode = '22023';
end $$;
revoke all on function public.sync_offline_visit(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.sync_offline_visit(uuid, uuid, jsonb) to authenticated;
