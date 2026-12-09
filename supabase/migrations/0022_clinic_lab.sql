-- BN Klinik, faz S6b: laboratwa (katalòg tès, demann, rezilta).
-- Règ yo (plan 2026-12-09, skill lab-result-interpreter):
--   * Chak tès gen limit nòmal li (granmoun; fanm ka gen pa yo) ak limit kritik. Sèvè a kalkile drapo a:
--     normal, low, high, critical_low, critical_high (chif) oswa abnormal (tèks ki pa menm ak valè nòmal la).
--   * Rezilta yo pa janm chanje: yon koreksyon se yon nouvo rezilta ak yon rezon; dènye a se li ki konte.
--   * Doktè/enfimyè mande tès yo (clinical.write). Teknisyen lab la (lab.write) wè lis travay la epi li antre rezilta yo.
--   * Si tès la gen yon pri, li ajoute sou fakti vizit la otomatikman. Yon erè fakti pa janm bloke yon demann.
--   * App la pa fè dyagnostik: li montre drapo a sèlman. Rezilta kritik yo dwe rele bay doktè a dapre pwotokòl klinik la.

insert into public.role_permissions (role, permission)
select r.role::public.member_role, p from (values
 ('owner',    'lab.manage'),
 ('manager',  'lab.manage'),
 ('lab_tech', 'lab.manage,lab.view'),
 ('doctor',   'lab.view'),
 ('nurse',    'lab.view')
) r(role, list), unnest(string_to_array(r.list, ',')) p
on conflict do nothing;

-- ---------- Tablo ----------
create table if not exists public.lab_tests (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 120),
  kind text not null default 'numeric' check (kind in ('numeric','text')),
  unit text check (length(unit) <= 20),
  ref_low numeric(12,3), ref_high numeric(12,3),        -- granmoun (oswa gason si fanm yo gen pa yo)
  ref_low_f numeric(12,3), ref_high_f numeric(12,3),    -- fanm (opsyonèl)
  crit_low numeric(12,3), crit_high numeric(12,3),
  normal_text text check (length(normal_text) <= 60),   -- egz: "Négatif"
  price_minor bigint not null default 0 check (price_minor between 0 and 100000000000),
  currency public.currency_code not null default 'HTG',
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (establishment_id, id),
  check (ref_low is null or ref_high is null or ref_low <= ref_high),
  check (ref_low_f is null or ref_high_f is null or ref_low_f <= ref_high_f),
  check (crit_low is null or crit_high is null or crit_low < crit_high)
);
create unique index if not exists lab_tests_name on public.lab_tests (establishment_id, lower(btrim(name)));

create table if not exists public.lab_orders (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  order_no text not null,
  visit_id uuid not null,
  patient_id uuid not null,
  ordered_by uuid not null,
  urgent boolean not null default false,
  note text check (length(note) <= 300),                -- enfòmasyon klinik pou lab la
  status text not null default 'ordered' check (status in ('ordered','in_progress','done','cancelled')),
  cancel_reason text check (length(cancel_reason) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (establishment_id, id),
  unique (establishment_id, order_no),
  check (status <> 'cancelled' or length(btrim(coalesce(cancel_reason, ''))) >= 3),
  foreign key (establishment_id, visit_id) references public.visits (establishment_id, id) on delete restrict,
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict
);
create index if not exists lab_orders_open on public.lab_orders (establishment_id, created_at) where status in ('ordered','in_progress');
create index if not exists lab_orders_patient on public.lab_orders (establishment_id, patient_id, created_at desc);

-- Chak tès nan demann lan, ak yon foto limit yo lè l te mande (yon chanjman katalòg pa chanje ansyen rezilta)
create table if not exists public.lab_order_items (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  order_id uuid not null,
  test_id uuid not null,
  name text not null, kind text not null, unit text,
  ref_low numeric(12,3), ref_high numeric(12,3), crit_low numeric(12,3), crit_high numeric(12,3), normal_text text,
  primary key (establishment_id, id),
  foreign key (establishment_id, order_id) references public.lab_orders (establishment_id, id) on delete restrict,
  foreign key (establishment_id, test_id) references public.lab_tests (establishment_id, id) on delete restrict
);
create index if not exists lab_order_items_order on public.lab_order_items (establishment_id, order_id);

create table if not exists public.lab_results (
  id bigint generated always as identity primary key,
  establishment_id uuid not null,
  item_id uuid not null,
  value_num numeric(14,4),
  value_text text check (length(value_text) <= 300),
  flag text not null check (flag in ('normal','low','high','critical_low','critical_high','abnormal','none')),
  corrects bigint references public.lab_results(id),
  reason text check (length(reason) <= 300),
  recorded_by uuid not null,
  at timestamptz not null default now(),
  check (value_num is not null or length(btrim(coalesce(value_text, ''))) > 0),
  check (corrects is null or length(btrim(coalesce(reason, ''))) >= 3),
  foreign key (establishment_id, item_id) references public.lab_order_items (establishment_id, id) on delete restrict
);
create index if not exists lab_results_item on public.lab_results (establishment_id, item_id, id desc);

drop trigger if exists lab_order_items_append_only on public.lab_order_items;
create trigger lab_order_items_append_only before update or delete on public.lab_order_items for each row execute function private.forbid_change();
drop trigger if exists lab_results_append_only on public.lab_results;
create trigger lab_results_append_only before update or delete on public.lab_results for each row execute function private.forbid_change();
-- Demann: pa efase; sèl chanjman se eta a (ak rezon an si anile)
create or replace function private.lab_order_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or old.status in ('done','cancelled')
     or (new.order_no, new.visit_id, new.patient_id, new.ordered_by, new.urgent, new.note, new.created_at)
        is distinct from (old.order_no, old.visit_id, old.patient_id, old.ordered_by, old.urgent, old.note, old.created_at) then
    raise exception 'BN:append_only' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists lab_orders_guard on public.lab_orders;
create trigger lab_orders_guard before update or delete on public.lab_orders for each row execute function private.lab_order_guard();

revoke all on public.lab_tests, public.lab_orders, public.lab_order_items, public.lab_results from public, anon, authenticated;
alter table public.lab_tests enable row level security;
alter table public.lab_orders enable row level security;
alter table public.lab_order_items enable row level security;
alter table public.lab_results enable row level security;

-- ---------- Èd ----------
-- Drapo yon rezilta. shortcut: limit granmoun sèlman (fanm separe); timoun yo bezwen limit pa laj, ajoute yo si lab yo mande sa.
create or replace function private.lab_flag(i public.lab_order_items, num numeric, txt text) returns text
language sql immutable set search_path = '' as $$
  select case
    when i.kind = 'text' then case when i.normal_text is null then 'none'
      when lower(btrim(coalesce(txt, ''))) = lower(btrim(i.normal_text)) then 'normal' else 'abnormal' end
    when num is null then 'none'
    when i.crit_low is not null and num < i.crit_low then 'critical_low'
    when i.crit_high is not null and num > i.crit_high then 'critical_high'
    when i.ref_low is not null and num < i.ref_low then 'low'
    when i.ref_high is not null and num > i.ref_high then 'high'
    when i.ref_low is null and i.ref_high is null then 'none'
    else 'normal' end;
$$;

create or replace function private.lab_test_json(x public.lab_tests) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', x.id, 'name', x.name, 'kind', x.kind, 'unit', x.unit, 'ref_low', x.ref_low, 'ref_high', x.ref_high,
    'ref_low_f', x.ref_low_f, 'ref_high_f', x.ref_high_f, 'crit_low', x.crit_low, 'crit_high', x.crit_high, 'normal_text', x.normal_text,
    'price_minor', x.price_minor, 'currency', x.currency, 'is_active', x.is_active);
$$;

create or replace function private.lab_order_json(o public.lab_orders, with_patient boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'order_no', o.order_no, 'visit_id', o.visit_id, 'patient_id', o.patient_id, 'urgent', o.urgent,
    'note', o.note, 'status', o.status, 'cancel_reason', o.cancel_reason, 'at', o.created_at,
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

-- ---------- RPC: katalòg ----------
create or replace function public.lab_catalog(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.has_permission(p_establishment, 'lab.view') or private.has_permission(p_establishment, 'lab.manage')) then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  perform private.require_clinic(p_establishment);
  return coalesce((select jsonb_agg(private.lab_test_json(x) order by x.is_active desc, x.name) from public.lab_tests x where x.establishment_id = p_establishment), '[]');
end $$;

create or replace function public.save_lab_test(p_establishment uuid, p_test jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.lab_tests; tid uuid := nullif(p_test ->> 'id', '')::uuid;
  n numeric[] := array[nullif(p_test ->> 'ref_low', '')::numeric, nullif(p_test ->> 'ref_high', '')::numeric, nullif(p_test ->> 'ref_low_f', '')::numeric,
    nullif(p_test ->> 'ref_high_f', '')::numeric, nullif(p_test ->> 'crit_low', '')::numeric, nullif(p_test ->> 'crit_high', '')::numeric];
begin
  perform private.require_write(p_establishment, 'lab.manage');
  perform private.require_clinic(p_establishment);
  if tid is null then
    insert into public.lab_tests (establishment_id, name, kind, unit, ref_low, ref_high, ref_low_f, ref_high_f, crit_low, crit_high, normal_text, price_minor, currency)
    values (p_establishment, btrim(p_test ->> 'name'), coalesce(nullif(p_test ->> 'kind', ''), 'numeric'), nullif(btrim(coalesce(p_test ->> 'unit', '')), ''),
      n[1], n[2], n[3], n[4], n[5], n[6], nullif(btrim(coalesce(p_test ->> 'normal_text', '')), ''),
      coalesce(nullif(p_test ->> 'price_minor', '')::bigint, 0), coalesce(nullif(p_test ->> 'currency', ''), 'HTG')::public.currency_code)
    returning * into x;
  else
    update public.lab_tests set name = btrim(p_test ->> 'name'), kind = coalesce(nullif(p_test ->> 'kind', ''), kind), unit = nullif(btrim(coalesce(p_test ->> 'unit', '')), ''),
      ref_low = n[1], ref_high = n[2], ref_low_f = n[3], ref_high_f = n[4], crit_low = n[5], crit_high = n[6],
      normal_text = nullif(btrim(coalesce(p_test ->> 'normal_text', '')), ''), price_minor = coalesce(nullif(p_test ->> 'price_minor', '')::bigint, 0),
      currency = coalesce(nullif(p_test ->> 'currency', ''), 'HTG')::public.currency_code, is_active = coalesce((p_test ->> 'is_active')::boolean, is_active), updated_at = now()
    where establishment_id = p_establishment and id = tid returning * into x;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  end if;
  perform private.audit(p_establishment, 'lab.test_saved', 'lab_test', x.id::text, jsonb_build_object('name', x.name));
  return private.lab_test_json(x);
exception
  when unique_violation then raise exception 'BN:duplicate_name' using errcode = '23505';
  when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then raise exception 'BN:lab_test_invalid' using errcode = '22023';
end $$;

-- Lis debaz (limit granmoun, inite konvansyonèl). Chak lab dwe tcheke yo ak pwòp aparèy li.
create or replace function public.seed_lab_catalog(p_establishment uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  perform private.require_write(p_establishment, 'lab.manage');
  perform private.require_clinic(p_establishment);
  insert into public.lab_tests (establishment_id, name, kind, unit, ref_low, ref_high, ref_low_f, ref_high_f, crit_low, crit_high, normal_text)
  select p_establishment, v.* from (values
    ('Hémoglobine', 'numeric', 'g/dL', 13.0, 17.0, 12.0, 15.5, 7.0, 20.0, null),
    ('Hématocrite', 'numeric', '%', 40.0, 52.0, 36.0, 46.0, 21.0, 60.0, null),
    ('Globules blancs', 'numeric', '10³/µL', 4.0, 11.0, null, null, 2.0, 30.0, null),
    ('Plaquettes', 'numeric', '10³/µL', 150.0, 400.0, null, null, 50.0, 1000.0, null),
    ('Glycémie', 'numeric', 'mg/dL', 70.0, 100.0, null, null, 40.0, 450.0, null),
    ('Créatinine', 'numeric', 'mg/dL', 0.7, 1.3, 0.6, 1.1, null, 7.0, null),
    ('Urée', 'numeric', 'mg/dL', 15.0, 45.0, null, null, null, null, null),
    ('Sodium', 'numeric', 'mEq/L', 135.0, 145.0, null, null, 120.0, 160.0, null),
    ('Potassium', 'numeric', 'mEq/L', 3.5, 5.1, null, null, 2.8, 6.2, null),
    ('Cholestérol total', 'numeric', 'mg/dL', null, 200.0, null, null, null, null, null),
    ('ALAT (SGPT)', 'numeric', 'U/L', 7.0, 56.0, null, null, null, null, null),
    ('Paludisme TDR', 'text', null, null, null, null, null, null, null, 'Négatif'),
    ('Goutte épaisse', 'text', null, null, null, null, null, null, null, 'Négatif'),
    ('VIH test rapide', 'text', null, null, null, null, null, null, null, 'Négatif'),
    ('Syphilis RPR', 'text', null, null, null, null, null, null, null, 'Non réactif'),
    ('Hépatite B (AgHBs)', 'text', null, null, null, null, null, null, null, 'Négatif'),
    ('Typhoïde (Widal)', 'text', null, null, null, null, null, null, null, 'Négatif'),
    ('Test de grossesse', 'text', null, null, null, null, null, null, null, null),
    ('Groupe sanguin et Rhésus', 'text', null, null, null, null, null, null, null, null),
    ('Bandelette urinaire', 'text', null, null, null, null, null, null, null, null)
  ) v(name, kind, unit, rl, rh, rlf, rhf, cl, ch, nt)
  where not exists (select 1 from public.lab_tests t where t.establishment_id = p_establishment and lower(btrim(t.name)) = lower(v.name));
  get diagnostics n = row_count;
  perform private.audit(p_establishment, 'lab.catalog_seeded', 'lab_test', null, jsonb_build_object('added', n));
  return n;
end $$;

-- ---------- RPC: demann ----------
create or replace function public.order_lab(p_establishment uuid, p_op uuid, p_visit uuid, p_tests uuid[], p_urgent boolean default false, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('visit', p_visit, 'tests', p_tests, 'urgent', p_urgent, 'note', p_note); done jsonb;
  x public.visits; o public.lab_orders; tt public.lab_tests; inv uuid; r bigint; yr text := to_char(private.haiti_today(), 'YYYY'); female boolean;
begin
  perform private.require_write(p_establishment, 'clinical.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if coalesce(cardinality(p_tests), 0) not between 1 and 30 or cardinality(p_tests) <> (select count(distinct t) from unnest(p_tests) t) then
    raise exception 'BN:lab_invalid' using errcode = '22023';
  end if;
  x := private.visit_row(p_establishment, p_visit);
  if x.status = 'cancelled' then raise exception 'BN:visit_closed' using errcode = '22023'; end if;
  if (select count(*) from public.lab_tests where establishment_id = p_establishment and id = any(p_tests) and is_active) <> cardinality(p_tests) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  female := (select sex = 'F' from public.patients where establishment_id = p_establishment and id = x.patient_id);
  insert into public.lab_orders (establishment_id, order_no, visit_id, patient_id, ordered_by, urgent, note)
  values (p_establishment, 'L' || yr || '-' || lpad(private.next_no(p_establishment, 'lab:' || yr)::text, 6, '0'), x.id, x.patient_id, auth.uid(),
    coalesce(p_urgent, false), nullif(btrim(coalesce(p_note, '')), ''))
  returning * into o;
  for tt in select * from public.lab_tests where establishment_id = p_establishment and id = any(p_tests) loop
    insert into public.lab_order_items (establishment_id, order_id, test_id, name, kind, unit, ref_low, ref_high, crit_low, crit_high, normal_text)
    values (p_establishment, o.id, tt.id, tt.name, tt.kind, tt.unit,
      case when female and tt.ref_low_f is not null then tt.ref_low_f else tt.ref_low end,
      case when female and tt.ref_high_f is not null then tt.ref_high_f else tt.ref_high end, tt.crit_low, tt.crit_high, tt.normal_text);
    -- Fakti: tès ki gen pri ale sou fakti vizit la. shortcut: anile demann lan pa retire liy lan; kesye a anile l ak rezon.
    if tt.price_minor > 0 then
      begin
        inv := private.ensure_invoice(p_establishment, x.id);
        r := private.rate_of(p_establishment, tt.currency::text);
        insert into public.invoice_lines (establishment_id, invoice_id, label, qty, unit_minor, currency, rate, amount_htg, actor_id)
        select p_establishment, inv, left('Lab: ' || tt.name, 160), 1, tt.price_minor, tt.currency, r, private.to_htg(tt.price_minor, r), auth.uid()
        where exists (select 1 from public.invoices where establishment_id = p_establishment and id = inv and status = 'open');
      exception when others then null;
      end;
    end if;
  end loop;
  perform private.audit(p_establishment, 'lab.ordered', 'lab_order', o.id::text, jsonb_build_object('order_no', o.order_no, 'tests', cardinality(p_tests)));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'order', private.lab_order_json(o, false)));
exception
  when check_violation then raise exception 'BN:lab_invalid' using errcode = '22023';
end $$;

create or replace function public.cancel_lab_order(p_establishment uuid, p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.lab_orders;
begin
  if not (private.has_permission(p_establishment, 'clinical.write') or private.has_permission(p_establishment, 'lab.write')) then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  perform private.require_clinic(p_establishment);
  if not private.can_write(p_establishment) then raise exception 'BN:read_only' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  if exists (select 1 from public.lab_results r join public.lab_order_items i on i.establishment_id = r.establishment_id and i.id = r.item_id
             where i.establishment_id = p_establishment and i.order_id = p_id) then
    raise exception 'BN:lab_has_results' using errcode = '22023';
  end if;
  update public.lab_orders set status = 'cancelled', cancel_reason = btrim(p_reason), updated_at = now()
  where establishment_id = p_establishment and id = p_id and status in ('ordered','in_progress') returning * into o;
  if not found then raise exception 'BN:lab_state' using errcode = '22023'; end if;
  perform private.audit(p_establishment, 'lab.cancelled', 'lab_order', o.id::text, jsonb_build_object('reason', btrim(p_reason)));
  return private.lab_order_json(o, false);
end $$;

-- Teknisyen: demann ouvè yo (ijan an premye) oswa sa ki fini jodi a
create or replace function public.lab_worklist(p_establishment uuid, p_done boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'lab.write');
  return coalesce((select jsonb_agg(private.lab_order_json(o, true) order by o.urgent desc, o.created_at)
    from public.lab_orders o where o.establishment_id = p_establishment
      and case when p_done then o.status = 'done' and o.updated_at > now() - interval '24 hours'
               else o.status in ('ordered','in_progress') end), '[]');
end $$;

-- Antre (oswa korije) rezilta yon tès. Drapo a kalkile isit la.
create or replace function public.record_lab_result(p_establishment uuid, p_op uuid, p_item uuid, p_value text, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('item', p_item, 'value', p_value, 'reason', p_reason); done jsonb;
  i public.lab_order_items; o public.lab_orders; prev bigint; num numeric; txt text := nullif(btrim(coalesce(p_value, '')), ''); f text;
begin
  perform private.require_write(p_establishment, 'lab.write');
  perform private.require_clinic(p_establishment);
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  select * into i from public.lab_order_items where establishment_id = p_establishment and id = p_item;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  select * into o from public.lab_orders where establishment_id = p_establishment and id = i.order_id for update;
  if o.status = 'cancelled' then raise exception 'BN:lab_state' using errcode = '22023'; end if;
  if txt is null then raise exception 'BN:lab_value' using errcode = '22023'; end if;
  if i.kind = 'numeric' then
    begin num := replace(txt, ',', '.')::numeric; txt := null;
    exception when others then raise exception 'BN:lab_value' using errcode = '22023'; end;
  end if;
  select max(id) into prev from public.lab_results where establishment_id = p_establishment and item_id = i.id;
  if prev is not null and length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  f := private.lab_flag(i, num, txt);
  insert into public.lab_results (establishment_id, item_id, value_num, value_text, flag, corrects, reason, recorded_by)
  values (p_establishment, i.id, num, txt, f, prev, case when prev is not null then btrim(p_reason) end, auth.uid());
  update public.lab_orders set status = case when exists (select 1 from public.lab_order_items x where x.establishment_id = p_establishment and x.order_id = o.id
      and not exists (select 1 from public.lab_results r where r.establishment_id = p_establishment and r.item_id = x.id)) then 'in_progress' else 'done' end,
    updated_at = now()
  where establishment_id = p_establishment and id = o.id and status <> 'done' returning * into o;
  select * into o from public.lab_orders where establishment_id = p_establishment and id = i.order_id;
  perform private.audit(p_establishment, case when prev is null then 'lab.resulted' else 'lab.corrected' end, 'lab_order', o.id::text,
    jsonb_build_object('test', i.name, 'flag', f));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'flag', f, 'order', private.lab_order_json(o, true)));
exception
  when check_violation or numeric_value_out_of_range then raise exception 'BN:lab_value' using errcode = '22023';
end $$;

-- Rezilta lab yon pasyan (doktè/enfimyè). Chak lekti ekri nan jounal la.
create or replace function public.patient_labs(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'clinical.view');
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, p_patient, auth.uid(), 'clinical');
  return coalesce((select jsonb_agg(private.lab_order_json(o, false) order by o.created_at desc)
    from (select * from public.lab_orders where establishment_id = p_establishment and patient_id = p_patient order by created_at desc limit 100) o), '[]');
end $$;

-- ---------- Dwa ----------
revoke all on function private.lab_order_guard(), private.lab_flag(public.lab_order_items, numeric, text), private.lab_test_json(public.lab_tests),
  private.lab_order_json(public.lab_orders, boolean) from public, anon;
revoke all on function public.lab_catalog(uuid), public.save_lab_test(uuid, jsonb), public.seed_lab_catalog(uuid),
  public.order_lab(uuid, uuid, uuid, uuid[], boolean, text), public.cancel_lab_order(uuid, uuid, text), public.lab_worklist(uuid, boolean),
  public.record_lab_result(uuid, uuid, uuid, text, text), public.patient_labs(uuid, uuid) from public, anon;
grant execute on function public.lab_catalog(uuid), public.save_lab_test(uuid, jsonb), public.seed_lab_catalog(uuid),
  public.order_lab(uuid, uuid, uuid, uuid[], boolean, text), public.cancel_lab_order(uuid, uuid, text), public.lab_worklist(uuid, boolean),
  public.record_lab_result(uuid, uuid, uuid, text, text), public.patient_labs(uuid, uuid) to authenticated;
