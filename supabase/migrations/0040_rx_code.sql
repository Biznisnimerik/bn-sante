-- Kòd sou òdonans lan: nenpòt famasi ki sou BN Santé ka jwenn òdonans lan ak kòd ki ekri sou papye a.
-- Famasi a wè SÈLMAN: klinik la, moun ki ekri l, non pasyan an ak medikaman yo. Pa gen alèji, dyagnostik, telefòn ni nimewo dosye.
-- Kòd la: 10 karaktè owaza (50 bit). Yon moun ki rate 20 kòd nan 10 minit dwe tann.

create or replace function private.rx_code() returns text language sql volatile set search_path = '' as $$
  select string_agg(substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', (get_byte(u.b, i) & 31) + 1, 1), '' order by i)
  from (select uuid_send(gen_random_uuid()) b) u, unnest(array[0,1,2,3,4,5,10,11,12,13]) i;
$$;
-- Ansyen òdonans yo jwenn yon kòd tou (valè pa defo a kalkile pou chak liy)
alter table public.prescriptions add column if not exists code text not null default private.rx_code();
create unique index if not exists prescriptions_code on public.prescriptions (code);

-- Kòd la pa janm chanje
create or replace function private.rx_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or old.status <> 'active'
     or (new.rx_no, new.visit_id, new.patient_id, new.prescriber_id, new.allergy_override, new.created_at, new.code)
        is distinct from (old.rx_no, old.visit_id, old.patient_id, old.prescriber_id, old.allergy_override, old.created_at, old.code) then
    raise exception 'BN:append_only' using errcode = '42501';
  end if;
  return new;
end $$;

-- Ki famasi ki bay ki medikaman. Yon erè pa efase: yo anile l ak yon rezon.
create table if not exists public.rx_fills (
  id bigint generated always as identity primary key,
  establishment_id uuid not null,                   -- klinik ki ekri òdonans lan
  prescription_id uuid not null,
  line_id bigint not null,
  pharmacy_id uuid not null references public.establishments (id) on delete restrict,
  filled_by uuid not null,
  filled_at timestamptz not null default now(),
  voided_by uuid,
  voided_at timestamptz,
  void_reason text check (length(void_reason) <= 300),
  check (voided_at is null or length(btrim(coalesce(void_reason, ''))) >= 3),
  foreign key (establishment_id, prescription_id) references public.prescriptions (establishment_id, id) on delete restrict,
  foreign key (establishment_id, line_id) references public.prescription_lines (establishment_id, id) on delete restrict
);
create unique index if not exists rx_fills_once on public.rx_fills (establishment_id, line_id) where voided_at is null;
create index if not exists rx_fills_rx on public.rx_fills (establishment_id, prescription_id);
create index if not exists rx_fills_pharmacy on public.rx_fills (pharmacy_id);

create table if not exists public.rx_code_misses (
  user_id uuid not null,
  at timestamptz not null default now()
);
create index if not exists rx_code_misses_user on public.rx_code_misses (user_id, at);

alter table public.rx_fills enable row level security;
alter table public.rx_code_misses enable row level security;
revoke all on public.rx_fills, public.rx_code_misses from public, anon, authenticated;

-- Klinik la wè kòd la, ak ki famasi ki bay chak medikaman
create or replace function private.rx_json(x public.prescriptions) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', x.id, 'rx_no', x.rx_no, 'visit_id', x.visit_id, 'patient_id', x.patient_id, 'status', x.status, 'code', x.code,
    'allergy_override', x.allergy_override, 'cancel_reason', x.cancel_reason, 'at', x.created_at, 'closed_at', x.closed_at,
    'prescriber', (select u.email from auth.users u where u.id = x.prescriber_id),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('product_id', l.product_id, 'drug', l.drug, 'dose', l.dose, 'dose_unit', l.dose_unit,
        'route', l.route, 'frequency', l.frequency, 'duration_days', l.duration_days, 'quantity', l.quantity,
        'instructions', l.instructions, 'high_alert', l.high_alert,
        'given', (select jsonb_build_object('at', f.filled_at, 'by', e.name) from public.rx_fills f join public.establishments e on e.id = f.pharmacy_id
          where f.establishment_id = l.establishment_id and f.line_id = l.id and f.voided_at is null)) order by l.id)
      from public.prescription_lines l where l.establishment_id = x.establishment_id and l.prescription_id = x.id), '[]'));
$$;

-- Menm fonksyon ak 0021; li refize tou lè yon famasi deja bay tout medikaman yo
create or replace function public.dispense_prescription(p_establishment uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare rx public.prescriptions;
begin
  perform private.require_write(p_establishment, 'rx.dispense');
  perform private.require_clinic(p_establishment);
  update public.prescriptions set status = 'dispensed', closed_by = auth.uid(), closed_at = now()
  where establishment_id = p_establishment and id = p_id and status = 'active' returning * into rx;
  if not found or not exists (select 1 from public.prescription_lines l where l.establishment_id = p_establishment and l.prescription_id = p_id
      and not exists (select 1 from public.rx_fills f where f.establishment_id = p_establishment and f.line_id = l.id and f.voided_at is null)) then
    raise exception 'BN:rx_state' using errcode = '22023';
  end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (p_establishment, rx.patient_id, auth.uid(), 'rx');
  perform private.audit(p_establishment, 'rx.dispensed', 'prescription', rx.id::text, jsonb_build_object('rx_no', rx.rx_no));
  return private.rx_json(rx);
end $$;

-- ---------- Bò famasi a ----------
-- stock.regulated = pwopriyetè, manadjè, famasyen. Kesye pa wè òdonans.
create or replace function private.rx_find(p uuid, p_code text) returns public.prescriptions
language plpgsql volatile security definer set search_path = '' as $$
declare rx public.prescriptions; c text;
begin
  perform private.require_user();
  if not private.has_permission(p, 'stock.regulated') or not exists (select 1 from public.establishments where id = p and kind = 'pharmacy') then
    raise exception 'BN:forbidden' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('rx_code' || auth.uid()::text, 0));  -- demann an paralèl pa ka sote limit la
  if (select count(*) from public.rx_code_misses where user_id = auth.uid() and at > now() - interval '10 minutes') >= 20 then
    raise exception 'BN:rx_code_wait' using errcode = 'P0001';
  end if;
  c := translate(upper(regexp_replace(coalesce(left(p_code, 64), ''), '[^0-9A-Za-z]', '', 'g')), 'OIL', '011');
  select * into rx from public.prescriptions where code = c for update;
  if rx.id is null then
    delete from public.rx_code_misses where user_id = auth.uid() and at < now() - interval '1 day';
    insert into public.rx_code_misses (user_id) values (auth.uid());
  end if;
  return rx;
end $$;

create or replace function private.rx_for_pharmacy(p uuid, x public.prescriptions) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('status', x.status, 'code', x.code, 'rx_no', x.rx_no, 'at', x.created_at,
    'clinic', (select jsonb_build_object('name', e.name, 'phone', e.phone) from public.establishments e where e.id = x.establishment_id),
    'patient', (select jsonb_build_object('first_name', q.first_name, 'last_name', q.last_name) from public.patients q where q.establishment_id = x.establishment_id and q.id = x.patient_id),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'drug', l.drug, 'dose', l.dose, 'dose_unit', l.dose_unit, 'route', l.route,
        'frequency', l.frequency, 'duration_days', l.duration_days, 'quantity', l.quantity, 'instructions', l.instructions, 'high_alert', l.high_alert,
        'given', (select jsonb_build_object('at', f.filled_at, 'here', f.pharmacy_id = p) from public.rx_fills f
          where f.establishment_id = l.establishment_id and f.line_id = l.id and f.voided_at is null)) order by l.id)
      from public.prescription_lines l where l.establishment_id = x.establishment_id and l.prescription_id = x.id), '[]'));
$$;

-- Yon kòd ki pa bon pa leve erè: konsa esè a konte menm si anyen pa jwenn.
create or replace function public.rx_code_open(p_establishment uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare rx public.prescriptions := private.rx_find(p_establishment, p_code);
begin
  if rx.id is null then return jsonb_build_object('status', 'not_found'); end if;
  insert into public.patient_access_log (establishment_id, patient_id, actor_id, action) values (rx.establishment_id, rx.patient_id, auth.uid(), 'rx');
  return private.rx_for_pharmacy(p_establishment, rx);
end $$;

create or replace function public.rx_code_give(p_establishment uuid, p_code text, p_lines bigint[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare rx public.prescriptions; n int; ids bigint[] := array(select distinct x from unnest(p_lines) x where x is not null);
begin
  perform private.require_write(p_establishment, 'stock.regulated');
  rx := private.rx_find(p_establishment, p_code);
  if rx.id is null then return jsonb_build_object('status', 'not_found'); end if;
  if rx.status <> 'active' then raise exception 'BN:rx_state' using errcode = '22023'; end if;
  if cardinality(ids) = 0 or cardinality(ids) <> (select count(*) from public.prescription_lines l
      where l.establishment_id = rx.establishment_id and l.prescription_id = rx.id and l.id = any (ids)) then
    raise exception 'BN:rx_invalid' using errcode = '22023';
  end if;
  if exists (select 1 from public.rx_fills f where f.establishment_id = rx.establishment_id and f.line_id = any (ids)
      and f.voided_at is null and f.pharmacy_id <> p_establishment) then
    raise exception 'BN:rx_given' using errcode = '22023';
  end if;
  -- Doub klik oswa repons ki pèdi: sa famasi sa a deja make a pa make de fwa
  insert into public.rx_fills (establishment_id, prescription_id, line_id, pharmacy_id, filled_by)
  select rx.establishment_id, rx.id, i, p_establishment, auth.uid() from unnest(ids) i
  on conflict (establishment_id, line_id) where voided_at is null do nothing;
  get diagnostics n = row_count;
  if n > 0 then
    perform private.audit(rx.establishment_id, 'rx.code_given', 'prescription', rx.id::text, jsonb_build_object('rx_no', rx.rx_no, 'lines', n));
    perform private.audit(p_establishment, 'rx.code_given', 'prescription', rx.id::text, jsonb_build_object('rx_no', rx.rx_no, 'lines', n));
  end if;
  return private.rx_for_pharmacy(p_establishment, rx);
end $$;

-- Famasi a te make yon medikaman pa erè: pasyan an dwe ka jwenn li yon lòt kote
create or replace function public.rx_code_undo(p_establishment uuid, p_code text, p_line bigint, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare rx public.prescriptions;
begin
  perform private.require_write(p_establishment, 'stock.regulated');
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  rx := private.rx_find(p_establishment, p_code);
  if rx.id is null then return jsonb_build_object('status', 'not_found'); end if;
  update public.rx_fills set voided_at = now(), voided_by = auth.uid(), void_reason = left(btrim(p_reason), 300)
  where establishment_id = rx.establishment_id and prescription_id = rx.id and line_id = p_line and pharmacy_id = p_establishment and voided_at is null;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.audit(rx.establishment_id, 'rx.code_undone', 'prescription', rx.id::text, jsonb_build_object('rx_no', rx.rx_no));
  perform private.audit(p_establishment, 'rx.code_undone', 'prescription', rx.id::text, jsonb_build_object('rx_no', rx.rx_no));
  return private.rx_for_pharmacy(p_establishment, rx);
end $$;

revoke all on function private.rx_code(), private.rx_find(uuid, text), private.rx_for_pharmacy(uuid, public.prescriptions) from public, anon, authenticated;
revoke all on function public.rx_code_open(uuid, text), public.rx_code_give(uuid, text, bigint[]), public.rx_code_undo(uuid, text, bigint, text) from public, anon, authenticated;
grant execute on function public.rx_code_open(uuid, text), public.rx_code_give(uuid, text, bigint[]), public.rx_code_undo(uuid, text, bigint, text) to authenticated;
