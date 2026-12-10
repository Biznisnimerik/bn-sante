-- BN Santé, faz S7: kalite etablisman "Laboratwa" (lab endepandan).
-- Li reitilize motè klinik la: pasyan (0015), vizit + fakti otomatik (0017, 0019), laboratwa (0022).
-- Règ yo (plan 2026-12-09):
--   * Pasyan an vini ak yon papye doktè deyò: resepsyon oswa teknisyen kreye demann lan (lab_walk_in), ak non preskriptè a.
--   * Chak demann gen pwòp vizit li (fèmen touswit) pou fakti a mache menm jan ak klinik la.
--   * Teknisyen an wè rezilta pasyan an pou l enprime rapò a; li pa wè dosye medikal klinik (pa gen nan yon lab).
--   * Aplikasyon an se yon zouti jesyon: validasyon rezilta yo rete responsablite pèsonèl lab la.

-- ---------- Kalite, wòl, plan ----------
create or replace function private.role_fits(k public.establishment_kind, r public.member_role) returns boolean
language sql immutable set search_path = '' as $$
  select case k
    when 'pharmacy' then r::text in ('owner','manager','pharmacist','cashier','stock','purchaser')
    when 'clinic'   then r::text in ('owner','manager','doctor','nurse','receptionist','cashier','lab_tech','pharmacist','stock','purchaser')
    when 'laboratory' then r::text in ('owner','manager','lab_tech','receptionist','cashier')
    else r::text in ('owner','manager') end;
$$;

-- Motè klinik la (pasyan, fakti, lab) mache pou yon lab tou. Fonksyon medikal yo (triyaj, nòt, òdonans)
-- rete pwoteje pa dwa yo: pa gen wòl lab ki genyen clinical.write ni vitals.write.
create or replace function private.require_clinic(p uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.establishments where id = p and kind in ('clinic','laboratory')) then
    raise exception 'BN:not_clinic' using errcode = '22023';
  end if;
end $$;
-- Yon lab pa ka make pwopriyetè/manadjè "klinisyen" (sa ta ba yo dwa doktè)
create or replace function public.set_clinician(p_establishment uuid, p_user uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.member_role;
begin
  perform private.require_write(p_establishment, 'members.manage');
  if not exists (select 1 from public.establishments where id = p_establishment and kind = 'clinic') then
    raise exception 'BN:not_clinic' using errcode = '22023';
  end if;
  select role into r from public.memberships where establishment_id = p_establishment and user_id = p_user and is_active;
  if r is null then raise exception 'Anplwaye sa a pa nan ekip la' using errcode = 'P0002'; end if;
  if r not in ('owner','manager') then raise exception 'Sèlman pwopriyetè oswa manadjè (lòt wòl yo gen pèmisyon pa yo deja)' using errcode = '22023'; end if;
  update public.memberships set is_clinician = p_on where establishment_id = p_establishment and user_id = p_user;
  perform private.audit(p_establishment, 'member.clinician', 'membership', p_user::text, jsonb_build_object('on', p_on));
end $$;

insert into public.plans (code, name, kind, tier, prices, max_members, features, is_active) values
 ('laboratory-free','Free','laboratory','free','{}',3,'{"offline":false,"multi_branch":false}',true),
 ('laboratory-basic','Basic','laboratory','basic','{"HTG":{"month":75000}}',6,'{"offline":true,"multi_branch":false}',true),
 ('laboratory-pro','Pro','laboratory','pro','{"HTG":{"month":150000}}',12,'{"offline":true,"multi_branch":false}',true),
 ('laboratory-plus','Plus','laboratory','plus','{"HTG":{"month":250000}}',25,'{"offline":true,"multi_branch":true}',true),
 ('laboratory-custom','Antrepriz','laboratory','custom','{}',null,'{}',true)
on conflict (code) do nothing;

create or replace function public.create_establishment(p_name text, p_city_id bigint, p_locality text default null,
  p_kind public.establishment_kind default 'pharmacy') returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_user(); pid uuid; n int;
begin
  -- Kalite ki poko pare yo parèt "Byento" nan app la; sèvè a refize yo tou.
  if p_kind not in ('pharmacy','clinic','laboratory') then raise exception 'Kalite etablisman sa a poko disponib' using errcode = '22023'; end if;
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

-- lab.order: kreye yon demann pou yon pasyan ki vini dirèkteman nan lab la (sèlman nan kalite "laboratwa")
insert into public.role_permissions (role, permission)
select r.role::public.member_role, p from (values ('receptionist', 'lab.order'), ('lab_tech', 'lab.order')) r(role, list), unnest(string_to_array(r.list, ',')) p
on conflict do nothing;

-- ---------- Preskriptè deyò ----------
alter table public.lab_orders add column if not exists prescriber_name text check (length(prescriber_name) <= 120);

create or replace function private.lab_order_json(o public.lab_orders, with_patient boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'order_no', o.order_no, 'visit_id', o.visit_id, 'patient_id', o.patient_id, 'urgent', o.urgent,
    'note', o.note, 'status', o.status, 'cancel_reason', o.cancel_reason, 'at', o.created_at, 'prescriber_name', o.prescriber_name,
    'by', (select u.email from auth.users u where u.id = o.ordered_by),
    'patient', case when with_patient then (select private.patient_json(pt) from public.patients pt where pt.establishment_id = o.establishment_id and pt.id = o.patient_id) end,
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'kind', i.kind, 'unit', i.unit, 'ref_low', i.ref_low,
        'ref_high', i.ref_high, 'crit_low', i.crit_low, 'crit_high', i.crit_high, 'normal_text', i.normal_text,
        'result', (select jsonb_build_object('id', r.id, 'value_num', r.value_num, 'value_text', r.value_text, 'flag', r.flag, 'at', r.at,
            'corrected', r.corrects is not null, 'reason', r.reason, 'by', (select u.email from auth.users u where u.id = r.recorded_by))
          from public.lab_results r where r.establishment_id = i.establishment_id and r.item_id = i.id order by r.id desc limit 1))
        order by i.name)
      from public.lab_order_items i where i.establishment_id = o.establishment_id and i.order_id = o.id), '[]'));
$$;

-- Kè demann lan (menm pou klinik ak lab): atik yo ak limit pasyan an, epi liy fakti pou tès ki gen pri
create or replace function private.place_lab_order(p uuid, x public.visits, p_tests uuid[], p_urgent boolean, p_note text, p_prescriber text)
returns public.lab_orders language plpgsql security definer set search_path = '' as $$
declare o public.lab_orders; tt public.lab_tests; inv uuid; r bigint; yr text := to_char(private.haiti_today(), 'YYYY'); female boolean;
begin
  if coalesce(cardinality(p_tests), 0) not between 1 and 30 or cardinality(p_tests) <> (select count(distinct t) from unnest(p_tests) t) then
    raise exception 'BN:lab_invalid' using errcode = '22023';
  end if;
  if (select count(*) from public.lab_tests where establishment_id = p and id = any(p_tests) and is_active) <> cardinality(p_tests) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  female := (select sex = 'F' from public.patients where establishment_id = p and id = x.patient_id);
  insert into public.lab_orders (establishment_id, order_no, visit_id, patient_id, ordered_by, urgent, note, prescriber_name)
  values (p, 'L' || yr || '-' || lpad(private.next_no(p, 'lab:' || yr)::text, 6, '0'), x.id, x.patient_id, auth.uid(),
    coalesce(p_urgent, false), nullif(btrim(coalesce(p_note, '')), ''), nullif(btrim(coalesce(p_prescriber, '')), ''))
  returning * into o;
  for tt in select * from public.lab_tests where establishment_id = p and id = any(p_tests) loop
    insert into public.lab_order_items (establishment_id, order_id, test_id, name, kind, unit, ref_low, ref_high, crit_low, crit_high, normal_text)
    values (p, o.id, tt.id, tt.name, tt.kind, tt.unit,
      case when female and tt.ref_low_f is not null then tt.ref_low_f else tt.ref_low end,
      case when female and tt.ref_high_f is not null then tt.ref_high_f else tt.ref_high end, tt.crit_low, tt.crit_high, tt.normal_text);
    -- Fakti: tès ki gen pri ale sou fakti vizit la. shortcut: anile demann lan pa retire liy lan; kesye a anile l ak rezon.
    if tt.price_minor > 0 then
      begin
        inv := private.ensure_invoice(p, x.id);
        r := private.rate_of(p, tt.currency::text);
        insert into public.invoice_lines (establishment_id, invoice_id, label, qty, unit_minor, currency, rate, amount_htg, actor_id)
        select p, inv, left('Lab: ' || tt.name, 160), 1, tt.price_minor, tt.currency, r, private.to_htg(tt.price_minor, r), auth.uid()
        where exists (select 1 from public.invoices where establishment_id = p and id = inv and status = 'open');
      exception when others then null;
      end;
    end if;
  end loop;
  perform private.audit(p, 'lab.ordered', 'lab_order', o.id::text, jsonb_build_object('order_no', o.order_no, 'tests', cardinality(p_tests)));
  return o;
exception
  when check_violation then raise exception 'BN:lab_invalid' using errcode = '22023';
end $$;

create or replace function public.order_lab(p_establishment uuid, p_op uuid, p_visit uuid, p_tests uuid[], p_urgent boolean default false, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('visit', p_visit, 'tests', p_tests, 'urgent', p_urgent, 'note', p_note); done jsonb; x public.visits; o public.lab_orders;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  x := private.visit_row(p_establishment, p_visit);
  if x.status = 'cancelled' then raise exception 'BN:visit_closed' using errcode = '22023'; end if;
  o := private.place_lab_order(p_establishment, x, p_tests, p_urgent, p_note, null);
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'order', private.lab_order_json(o, false)));
end $$;

-- Pasyan ki vini dirèkteman nan lab la: yon vizit fèmen + demann lan + fakti, nan yon sèl operasyon
create or replace function public.lab_walk_in(p_establishment uuid, p_op uuid, p_patient uuid, p_tests uuid[], p_urgent boolean default false,
  p_note text default null, p_prescriber text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('patient', p_patient, 'tests', p_tests, 'urgent', p_urgent, 'note', p_note, 'prescriber', p_prescriber);
  done jsonb; x public.visits; o public.lab_orders; today date := private.haiti_today();
begin
  if not (private.has_permission(p_establishment, 'lab.order') or private.has_permission(p_establishment, 'lab.manage')) then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  if not private.can_write(p_establishment) then raise exception 'BN:read_only' using errcode = '42501'; end if;
  if not exists (select 1 from public.establishments where id = p_establishment and kind = 'laboratory') then
    raise exception 'BN:not_laboratory' using errcode = '22023';
  end if;
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient and is_active) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  insert into public.visits (establishment_id, patient_id, visit_date, ticket_no, created_by, reason)
  values (p_establishment, p_patient, today, private.next_no(p_establishment, 'ticket:' || today)::int, auth.uid(), 'Laboratoire')
  returning * into x;
  o := private.place_lab_order(p_establishment, x, p_tests, p_urgent, p_note, p_prescriber);
  update public.visits set status = 'done', started_at = now(), ended_at = now(), updated_at = now()
  where establishment_id = p_establishment and id = x.id;
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'order', private.lab_order_json(o, true)));
end $$;

-- Rezilta yon pasyan: doktè/enfimyè (klinik), oswa ekip lab la (lab endepandan) pou enprime rapò a
create or replace function public.patient_labs(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not (private.has_permission(p_establishment, 'clinical.view')
      or (exists (select 1 from public.establishments where id = p_establishment and kind = 'laboratory')
          and (private.has_permission(p_establishment, 'lab.order') or private.has_permission(p_establishment, 'lab.manage')))) then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, p_patient, auth.uid(), 'clinical');
  return coalesce((select jsonb_agg(private.lab_order_json(o, false) order by o.created_at desc)
    from (select * from public.lab_orders where establishment_id = p_establishment and patient_id = p_patient order by created_at desc limit 100) o), '[]');
end $$;

revoke all on function private.place_lab_order(uuid, public.visits, uuid[], boolean, text, text) from public, anon, authenticated;
revoke all on function public.lab_walk_in(uuid, uuid, uuid, uuid[], boolean, text, text) from public, anon;
grant execute on function public.lab_walk_in(uuid, uuid, uuid, uuid[], boolean, text, text) to authenticated;

-- Nan yon lab endepandan, pwopriyetè/manadjè a souvan se biyolojis la: li jwenn dwa teknisyen an (lab.write...).
-- Nan yon klinik sa pa chanje: pwopriyetè a wè done medikal sèlman si li make "klinisyen".
create or replace function private.has_permission(p uuid, perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.session_ok() and exists (select 1 from public.memberships m
    join public.role_permissions rp on rp.permission = perm
      and (rp.role = m.role or (m.is_clinician and m.role in ('owner','manager') and rp.role = 'doctor')
        or (m.role in ('owner','manager') and rp.role = 'lab_tech'
            and exists (select 1 from public.establishments e where e.id = m.establishment_id and e.kind = 'laboratory')))
    where m.establishment_id = p and m.user_id = (select auth.uid()) and m.is_active);
$$;
