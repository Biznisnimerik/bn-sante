-- BN Klinik, faz S5: fakti, asirans, rabè ak kès klinik la.
-- Règ yo (desizyon itilizatè a, 2026-12-05):
--   * Yon fakti kreye otomatikman lè pasyan an rive (check-in), ak pri sèvis la. Swen pa janm tann yon peman:
--     si fakti a pa ka kreye (plan an lekti sèlman, pa gen to dola...), vizit la pase kanmenm.
--   * Asirans: yon pousantaj senp pa asirè. Pati asirè a make "peye" alamen pa pwopriyetè/manadjè.
--   * Balans pasyan an pa gen limit; resepsyon wè yon avètisman.
--   * Rabè ak swen gratis: pwopriyetè/manadjè (invoice.approve) apwouve, toujou ak yon rezon.
--   * Liy fakti ak peman yo ajoute sèlman: yon erè korije ak yon liy anilasyon (cancels + rezon).
--   * Kesye a wè non sèvis yo sèlman, pa janm dyagnostik la.
--   * "billing.view" (0001) se abònman BN; fakti klinik yo itilize "invoice.*".

insert into public.role_permissions (role, permission)
select r.role::public.member_role, p from (values
 ('owner',        'invoice.view,invoice.edit,invoice.collect,invoice.approve'),
 ('manager',      'invoice.view,invoice.edit,invoice.collect,invoice.approve'),
 ('receptionist', 'invoice.view,invoice.edit,invoice.collect,cash.own'),
 ('cashier',      'invoice.view,invoice.edit,invoice.collect'),
 ('doctor',       'invoice.view,invoice.edit'),
 ('nurse',        'invoice.view,invoice.edit')
) r(role, list), unnest(string_to_array(r.list, ',')) p
on conflict do nothing;

-- ---------- Tablo ----------
create table if not exists public.insurers (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 120),
  coverage_bp int not null check (coverage_bp between 0 and 10000),     -- 8000 = 80 %
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (establishment_id, id)
);
create unique index if not exists insurers_name on public.insurers (establishment_id, lower(btrim(name)));

create table if not exists public.patient_coverage (
  establishment_id uuid not null,
  patient_id uuid not null,
  insurer_id uuid not null,
  member_no text check (length(member_no) <= 60),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (establishment_id, patient_id),
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict,
  foreign key (establishment_id, insurer_id) references public.insurers (establishment_id, id) on delete restrict
);

create table if not exists public.invoices (
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  invoice_no text not null,                          -- ANE-000123
  visit_id uuid not null,
  patient_id uuid not null,
  insurer_id uuid,
  coverage_bp int not null default 0 check (coverage_bp between 0 and 10000),   -- foto pousantaj la lè l kreye
  member_no text check (length(member_no) <= 60),
  insurer_status text not null default 'none' check (insurer_status in ('none','pending','paid','rejected')),
  insurer_note text check (length(insurer_note) <= 200),
  status text not null default 'open' check (status in ('open','void')),
  void_reason text check (length(void_reason) <= 200),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (establishment_id, id),
  unique (establishment_id, invoice_no),
  unique (establishment_id, visit_id),
  check (status = 'open' or length(btrim(coalesce(void_reason, ''))) >= 3),
  foreign key (establishment_id, visit_id) references public.visits (establishment_id, id) on delete restrict,
  foreign key (establishment_id, patient_id) references public.patients (establishment_id, id) on delete restrict,
  foreign key (establishment_id, insurer_id) references public.insurers (establishment_id, id) on delete restrict
);
create index if not exists invoices_patient on public.invoices (establishment_id, patient_id, created_at desc);
create index if not exists invoices_open on public.invoices (establishment_id, created_at desc) where status = 'open';

create table if not exists public.invoice_lines (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  invoice_id uuid not null,
  service_id uuid,
  label text not null check (length(btrim(label)) between 1 and 160),
  qty int not null default 1 check (qty between 1 and 1000),
  unit_minor bigint not null check (unit_minor between 0 and 100000000000),
  currency public.currency_code not null default 'HTG',
  rate bigint not null default 1000000,
  amount_htg bigint not null,                        -- siyen: yon anilasyon negatif
  cancels uuid,
  reason text check (length(reason) <= 200),
  actor_id uuid,
  created_at timestamptz not null default now(),
  primary key (establishment_id, id),
  unique (establishment_id, cancels),
  check ((cancels is null and amount_htg >= 0) or (cancels is not null and amount_htg <= 0 and length(btrim(coalesce(reason, ''))) >= 3)),
  foreign key (establishment_id, invoice_id) references public.invoices (establishment_id, id) on delete restrict,
  foreign key (establishment_id, service_id) references public.services (establishment_id, id) on delete restrict,
  foreign key (establishment_id, cancels) references public.invoice_lines (establishment_id, id) on delete restrict
);
create index if not exists invoice_lines_invoice on public.invoice_lines (establishment_id, invoice_id, created_at);

create table if not exists public.invoice_discounts (
  establishment_id uuid not null,
  id uuid not null default gen_random_uuid(),
  invoice_id uuid not null,
  amount_htg bigint not null check (amount_htg between 1 and 100000000000),
  reason text not null check (length(btrim(reason)) between 3 and 200),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by uuid not null,
  requested_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  primary key (establishment_id, id),
  foreign key (establishment_id, invoice_id) references public.invoices (establishment_id, id) on delete restrict
);
create index if not exists invoice_discounts_invoice on public.invoice_discounts (establishment_id, invoice_id);

drop trigger if exists invoice_lines_append_only on public.invoice_lines;
create trigger invoice_lines_append_only before update or delete on public.invoice_lines for each row execute function private.forbid_change();
drop trigger if exists invoice_lines_no_truncate on public.invoice_lines;
create trigger invoice_lines_no_truncate before truncate on public.invoice_lines for each statement execute function private.forbid_change();

revoke all on public.insurers, public.patient_coverage, public.invoices, public.invoice_lines, public.invoice_discounts from public, anon, authenticated;
alter table public.insurers enable row level security;
alter table public.patient_coverage enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_lines enable row level security;
alter table public.invoice_discounts enable row level security;

-- ---------- Lajan: peman fakti yo antre nan menm kès la ----------
alter table public.money_moves add column if not exists invoice_id uuid;
do $$ begin
  alter table public.money_moves add constraint money_moves_invoice_fk foreign key (establishment_id, invoice_id)
    references public.invoices (establishment_id, id);
exception when duplicate_object then null; end $$;
alter table public.money_moves drop constraint if exists money_moves_kind_check;
alter table public.money_moves add constraint money_moves_kind_check
  check (kind in ('sale','change','void','refund','debt_payment','invoice_payment','invoice_change'));
create index if not exists money_invoice_idx on public.money_moves (establishment_id, invoice_id) where invoice_id is not null;
drop index if exists public.mobile_reference_once;
create unique index if not exists mobile_reference_once on public.money_moves (establishment_id, method, upper(reference))
  where method <> 'cash' and kind in ('sale','debt_payment','invoice_payment');

-- ---------- Èd ----------
create or replace function private.invoice_row(p uuid, i uuid, lock boolean default false) returns public.invoices
language plpgsql security definer set search_path = '' as $$
declare x public.invoices;
begin
  if lock then select * into x from public.invoices where establishment_id = p and id = i for update;
  else select * into x from public.invoices where establishment_id = p and id = i; end if;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  return x;
end $$;

-- Total yo, an goud (santim). Pati pasyan = nèt - pati asirè; rès = pati pasyan - sa l peye.
create or replace function private.invoice_totals(x public.invoices) returns jsonb
language sql stable security definer set search_path = '' as $$
  with g as (select coalesce(sum(amount_htg), 0)::bigint v from public.invoice_lines where establishment_id = x.establishment_id and invoice_id = x.id),
  d as (select least(coalesce(sum(amount_htg), 0), (select v from g))::bigint v from public.invoice_discounts
        where establishment_id = x.establishment_id and invoice_id = x.id and status = 'approved'),
  pd as (select coalesce(sum(amount_htg), 0)::bigint v from public.invoice_discounts
        where establishment_id = x.establishment_id and invoice_id = x.id and status = 'pending'),
  pay as (select coalesce(sum(htg_minor), 0)::bigint v from public.money_moves
        where establishment_id = x.establishment_id and invoice_id = x.id and kind in ('invoice_payment','invoice_change')),
  t as (select g.v gross, d.v discount, g.v - d.v net, pd.v pending_discount, pay.v paid,
          case when x.insurer_status in ('pending','paid') then round((g.v - d.v)::numeric * x.coverage_bp / 10000)::bigint else 0 end insurer
        from g, d, pd, pay)
  select jsonb_build_object('gross', gross, 'discount', discount, 'net', net, 'pending_discount', pending_discount,
    'insurer', insurer, 'patient', net - insurer, 'paid', paid,
    'due', case when x.status = 'void' then 0 else net - insurer - paid end) from t;
$$;

-- Sa ki parèt pou yon fakti. Pa gen okenn kontni medikal.
create or replace function private.invoice_json(x public.invoices, detail boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', x.id, 'invoice_no', x.invoice_no, 'visit_id', x.visit_id, 'status', x.status, 'void_reason', x.void_reason,
    'patient', (select private.patient_json(pt) from public.patients pt where pt.establishment_id = x.establishment_id and pt.id = x.patient_id),
    'insurer', (select jsonb_build_object('id', i.id, 'name', i.name) from public.insurers i where i.establishment_id = x.establishment_id and i.id = x.insurer_id),
    'coverage_bp', x.coverage_bp, 'member_no', x.member_no, 'insurer_status', x.insurer_status, 'insurer_note', x.insurer_note,
    'created_at', x.created_at, 'totals', private.invoice_totals(x))
  || case when not detail then '{}'::jsonb else jsonb_build_object(
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'label', l.label, 'qty', l.qty, 'unit_minor', l.unit_minor,
        'currency', l.currency, 'rate', l.rate, 'amount_htg', l.amount_htg, 'cancels', l.cancels, 'reason', l.reason, 'created_at', l.created_at,
        'cancelled', exists (select 1 from public.invoice_lines c where c.establishment_id = l.establishment_id and c.cancels = l.id))
        order by l.created_at, l.id) from public.invoice_lines l where l.establishment_id = x.establishment_id and l.invoice_id = x.id), '[]'),
    'discounts', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'amount_htg', d.amount_htg, 'reason', d.reason, 'status', d.status,
        'requested_at', d.requested_at, 'requested_by', (select split_part(u.email::text, '@', 1) from auth.users u where u.id = d.requested_by),
        'decided_by', (select split_part(u.email::text, '@', 1) from auth.users u where u.id = d.decided_by)) order by d.requested_at)
        from public.invoice_discounts d where d.establishment_id = x.establishment_id and d.invoice_id = x.id), '[]'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'method', m.method, 'currency', m.currency,
        'amount_minor', m.amount_minor, 'htg_minor', m.htg_minor, 'reference', m.reference, 'created_at', m.created_at,
        'by', (select split_part(u.email::text, '@', 1) from auth.users u where u.id = m.actor_id)) order by m.created_at, m.id)
        from public.money_moves m where m.establishment_id = x.establishment_id and m.invoice_id = x.id), '[]')) end;
$$;

-- Kreye fakti yon vizit si l poko genyen (ak liy sèvis la). Retounen id fakti a.
create or replace function private.ensure_invoice(p uuid, v uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare inv uuid; vis public.visits; cov record; svc record; r bigint; yr text := to_char(private.haiti_today(), 'YYYY');
begin
  select id into inv from public.invoices where establishment_id = p and visit_id = v;
  if inv is not null then return inv; end if;
  select * into vis from public.visits where establishment_id = p and id = v;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  select pc.insurer_id, pc.member_no, i.coverage_bp into cov from public.patient_coverage pc
    join public.insurers i on i.establishment_id = pc.establishment_id and i.id = pc.insurer_id and i.is_active
    where pc.establishment_id = p and pc.patient_id = vis.patient_id;
  insert into public.invoices (establishment_id, invoice_no, visit_id, patient_id, insurer_id, coverage_bp, member_no, insurer_status, created_by)
  values (p, yr || '-' || lpad(private.next_no(p, 'invoice:' || yr)::text, 6, '0'), v, vis.patient_id, cov.insurer_id,
    coalesce(cov.coverage_bp, 0), cov.member_no, case when coalesce(cov.coverage_bp, 0) > 0 then 'pending' else 'none' end,
    coalesce(auth.uid(), vis.created_by))
  on conflict (establishment_id, visit_id) do nothing
  returning id into inv;
  if inv is null then   -- yon lòt tranzaksyon fenk kreye l
    select id into inv from public.invoices where establishment_id = p and visit_id = v;
    return inv;
  end if;
  select * into svc from public.services where establishment_id = p and id = vis.service_id;
  if found and svc.price_minor > 0 then
    begin
      r := private.rate_of(p, svc.currency::text);
      insert into public.invoice_lines (establishment_id, invoice_id, service_id, label, qty, unit_minor, currency, rate, amount_htg, actor_id)
      values (p, inv, svc.id, svc.name, 1, svc.price_minor, svc.currency, r, private.to_htg(svc.price_minor, r), coalesce(auth.uid(), vis.created_by));
    exception when others then null;   -- pa gen to dola: resepsyon ajoute liy lan apre
    end;
  end if;
  return inv;
end $$;

-- Lè pasyan an rive: fakti otomatik. Yon erè isit la PA JANM bloke check-in nan ni yon ijans.
create or replace function private.visit_auto_invoice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.can_write(new.establishment_id) then
    begin
      perform private.ensure_invoice(new.establishment_id, new.id);
    exception when others then null;
    end;
  end if;
  return null;
end $$;
drop trigger if exists visits_auto_invoice on public.visits;
create trigger visits_auto_invoice after insert on public.visits for each row execute function private.visit_auto_invoice();

create or replace function private.require_invoice_write(p uuid, perm text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_write(p, perm);
  perform private.require_clinic(p);
end $$;

-- ---------- RPC: asirè ----------
create or replace function public.billing_setup(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'invoice.view');
  return jsonb_build_object(
    'insurers', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'coverage_bp', i.coverage_bp, 'is_active', i.is_active) order by i.name)
      from public.insurers i where i.establishment_id = p_establishment), '[]'),
    'usd_rate', (select s.usd_rate from public.sales_settings s where s.establishment_id = p_establishment),
    'cash_mode', coalesce((select s.cash_mode from public.sales_settings s where s.establishment_id = p_establishment), 'register'),
    'approver', private.has_permission(p_establishment, 'invoice.approve'),
    'collector', private.has_permission(p_establishment, 'invoice.collect'));
end $$;

create or replace function public.save_insurer(p_establishment uuid, p_id uuid, p_name text, p_coverage_bp int, p_active boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare rid uuid := p_id;
begin
  perform private.require_invoice_write(p_establishment, 'invoice.approve');
  if p_coverage_bp is null or p_coverage_bp not between 0 and 10000 then raise exception 'BN:coverage' using errcode = '22023'; end if;
  if rid is null then
    insert into public.insurers (establishment_id, name, coverage_bp, is_active) values (p_establishment, btrim(p_name), p_coverage_bp, coalesce(p_active, true))
    returning id into rid;
  else
    update public.insurers set name = btrim(p_name), coverage_bp = p_coverage_bp, is_active = coalesce(p_active, true), updated_at = now()
    where establishment_id = p_establishment and id = rid;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  end if;
  perform private.audit(p_establishment, 'insurer.saved', 'insurer', rid::text, jsonb_build_object('name', btrim(p_name), 'coverage_bp', p_coverage_bp, 'active', p_active));
  return rid;
exception when unique_violation then raise exception 'BN:duplicate_name' using errcode = '23505';
end $$;

-- Asirans yon pasyan. Fakti ouvè ki poko peye yo pran nouvo asirans lan.
create or replace function public.set_patient_coverage(p_establishment uuid, p_patient uuid, p_insurer uuid, p_member_no text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare bp int; x public.invoices;
begin
  perform private.require_invoice_write(p_establishment, 'invoice.edit');
  if not exists (select 1 from public.patients where establishment_id = p_establishment and id = p_patient) then
    raise exception 'BN:not_found' using errcode = 'P0002';
  end if;
  if p_insurer is null then
    delete from public.patient_coverage where establishment_id = p_establishment and patient_id = p_patient;
  else
    select coverage_bp into bp from public.insurers where establishment_id = p_establishment and id = p_insurer and is_active;
    if bp is null then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    insert into public.patient_coverage (establishment_id, patient_id, insurer_id, member_no, updated_by)
    values (p_establishment, p_patient, p_insurer, private.text_or_null(p_member_no), auth.uid())
    on conflict (establishment_id, patient_id) do update set insurer_id = excluded.insurer_id, member_no = excluded.member_no,
      updated_by = excluded.updated_by, updated_at = now();
  end if;
  for x in select * from public.invoices i where i.establishment_id = p_establishment and i.patient_id = p_patient and i.status = 'open'
      and i.insurer_status in ('none','pending')
      and not exists (select 1 from public.money_moves m where m.establishment_id = p_establishment and m.invoice_id = i.id) for update loop
    update public.invoices set insurer_id = p_insurer, coverage_bp = coalesce(bp, 0), member_no = private.text_or_null(p_member_no),
      insurer_status = case when coalesce(bp, 0) > 0 then 'pending' else 'none' end, updated_at = now()
    where establishment_id = p_establishment and id = x.id;
  end loop;
  perform private.audit(p_establishment, 'patient.coverage', 'patient', p_patient::text, jsonb_build_object('insurer', p_insurer));
  return public.patient_billing(p_establishment, p_patient);
end $$;

-- ---------- RPC: fakti ----------
-- Balans pasyan an (tout fakti ouvè) + dènye fakti li yo. Resepsyon sèvi ak sa pou avètisman an.
create or replace function public.patient_billing(p_establishment uuid, p_patient uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'invoice.view');
  return jsonb_build_object(
    'coverage', (select jsonb_build_object('insurer_id', pc.insurer_id, 'name', i.name, 'coverage_bp', i.coverage_bp, 'member_no', pc.member_no)
      from public.patient_coverage pc join public.insurers i on i.establishment_id = pc.establishment_id and i.id = pc.insurer_id
      where pc.establishment_id = p_establishment and pc.patient_id = p_patient),
    'balance', coalesce((select sum((private.invoice_totals(x) ->> 'due')::bigint) from public.invoices x
      where x.establishment_id = p_establishment and x.patient_id = p_patient and x.status = 'open'), 0),
    'invoices', coalesce((select jsonb_agg(private.invoice_json(x, false) order by x.created_at desc) from (
      select * from public.invoices x where x.establishment_id = p_establishment and x.patient_id = p_patient
      order by x.created_at desc limit 20) x), '[]'));
end $$;

create or replace function public.invoice_detail(p_establishment uuid, p_invoice uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm(p_establishment, 'invoice.view');
  return private.invoice_json(private.invoice_row(p_establishment, p_invoice), true);
end $$;

-- Fakti yon vizit. Si l manke (vizit anvan S5, oswa plan te an lekti sèlman), li kreye l si sa posib.
create or replace function public.visit_invoice(p_establishment uuid, p_visit uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare inv uuid;
begin
  perform private.require_perm(p_establishment, 'invoice.view');
  select id into inv from public.invoices where establishment_id = p_establishment and visit_id = p_visit;
  if inv is null then
    if not exists (select 1 from public.visits where establishment_id = p_establishment and id = p_visit) then
      raise exception 'BN:not_found' using errcode = 'P0002';
    end if;
    if not private.can_write(p_establishment) or not private.has_permission(p_establishment, 'invoice.edit') then return null; end if;
    inv := private.ensure_invoice(p_establishment, p_visit);
  end if;
  return private.invoice_json(private.invoice_row(p_establishment, inv), true);
end $$;

-- Ajoute yon liy. Pri sèvis la soti nan katalòg la; yon lòt pri (oswa yon liy san sèvis) mande invoice.approve.
create or replace function public.add_invoice_line(p_establishment uuid, p_op uuid, p_invoice uuid, p_line jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('k', 'inv_line', 'i', p_invoice, 'x', p_line); done jsonb; x public.invoices; svc record;
  qty int; unit bigint; cur text := 'HTG'; label text; r bigint; custom boolean; sid uuid;
begin
  perform private.require_invoice_write(p_establishment, 'invoice.edit');
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  x := private.invoice_row(p_establishment, p_invoice, true);
  if x.status <> 'open' then raise exception 'BN:invoice_closed' using errcode = 'P0001'; end if;
  qty := coalesce(nullif(p_line ->> 'qty', '')::int, 1);
  if qty not between 1 and 1000 then raise exception 'BN:invalid_line' using errcode = '22023'; end if;
  if nullif(p_line ->> 'service_id', '') is not null then
    select * into svc from public.services where establishment_id = p_establishment and id = (p_line ->> 'service_id')::uuid and is_active;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
    label := svc.name; cur := svc.currency::text; sid := svc.id;
    unit := coalesce(nullif(p_line ->> 'unit_minor', '')::bigint, svc.price_minor);
    custom := unit <> svc.price_minor;
  else
    label := private.text_or_null(p_line ->> 'label');
    unit := nullif(p_line ->> 'unit_minor', '')::bigint;
    custom := true;
  end if;
  if label is null or unit is null or unit < 0 or unit > 100000000000 then raise exception 'BN:invalid_line' using errcode = '22023'; end if;
  if custom and not private.has_permission(p_establishment, 'invoice.approve') then raise exception 'BN:approval_required' using errcode = '42501'; end if;
  r := private.rate_of(p_establishment, cur);
  insert into public.invoice_lines (establishment_id, invoice_id, service_id, label, qty, unit_minor, currency, rate, amount_htg, actor_id)
  values (p_establishment, x.id, sid, left(label, 160), qty, unit, cur::public.currency_code, r, private.to_htg(unit * qty, r), auth.uid());
  update public.invoices set updated_at = now() where establishment_id = p_establishment and id = x.id;
  perform private.audit(p_establishment, 'invoice.line_added', 'invoice', x.id::text, jsonb_build_object('label', label, 'qty', qty, 'unit', unit, 'currency', cur, 'custom', custom));
  return private.remember(p_establishment, p_op, req, private.invoice_json(private.invoice_row(p_establishment, x.id), true));
end $$;

-- Anile yon liy (yon liy negatif, ak rezon). Apre yon peman, sèlman yon apwobatè; rès la pa ka vin negatif.
create or replace function public.cancel_invoice_line(p_establishment uuid, p_op uuid, p_line uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('k', 'inv_cancel', 'l', p_line, 'r', p_reason); done jsonb; l public.invoice_lines; x public.invoices; t jsonb;
begin
  perform private.require_invoice_write(p_establishment, 'invoice.edit');
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  select * into l from public.invoice_lines where establishment_id = p_establishment and id = p_line;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  x := private.invoice_row(p_establishment, l.invoice_id, true);
  if x.status <> 'open' then raise exception 'BN:invoice_closed' using errcode = 'P0001'; end if;
  if l.cancels is not null or exists (select 1 from public.invoice_lines where establishment_id = p_establishment and cancels = l.id) then
    raise exception 'BN:line_cancelled' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.money_moves where establishment_id = p_establishment and invoice_id = x.id)
     and not private.has_permission(p_establishment, 'invoice.approve') then
    raise exception 'BN:approval_required' using errcode = '42501';
  end if;
  insert into public.invoice_lines (establishment_id, invoice_id, service_id, label, qty, unit_minor, currency, rate, amount_htg, cancels, reason, actor_id)
  values (p_establishment, x.id, l.service_id, l.label, l.qty, l.unit_minor, l.currency, l.rate, -l.amount_htg, l.id, btrim(p_reason), auth.uid());
  t := private.invoice_totals(x);
  if (t ->> 'due')::bigint < 0 then raise exception 'BN:invoice_overpaid' using errcode = 'P0001'; end if;
  update public.invoices set updated_at = now() where establishment_id = p_establishment and id = x.id;
  perform private.audit(p_establishment, 'invoice.line_cancelled', 'invoice', x.id::text, jsonb_build_object('line', l.id, 'reason', btrim(p_reason)));
  return private.remember(p_establishment, p_op, req, private.invoice_json(private.invoice_row(p_establishment, x.id), true));
end $$;

-- Rabè oswa swen gratis: toujou ak yon rezon. Si moun nan se apwobatè, li apwouve touswit.
create or replace function public.request_discount(p_establishment uuid, p_op uuid, p_invoice uuid, p_amount_htg bigint, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('k', 'inv_disc', 'i', p_invoice, 'a', p_amount_htg, 'r', p_reason); done jsonb; x public.invoices;
  approver boolean; t jsonb; did uuid;
begin
  perform private.require_invoice_write(p_establishment, 'invoice.edit');
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  x := private.invoice_row(p_establishment, p_invoice, true);
  if x.status <> 'open' then raise exception 'BN:invoice_closed' using errcode = 'P0001'; end if;
  t := private.invoice_totals(x);
  if p_amount_htg is null or p_amount_htg < 1 or p_amount_htg > (t ->> 'net')::bigint then raise exception 'BN:discount_amount' using errcode = '22023'; end if;
  approver := private.has_permission(p_establishment, 'invoice.approve');
  insert into public.invoice_discounts (establishment_id, invoice_id, amount_htg, reason, status, requested_by, decided_by, decided_at)
  values (p_establishment, x.id, p_amount_htg, btrim(p_reason), case when approver then 'approved' else 'pending' end, auth.uid(),
    case when approver then auth.uid() end, case when approver then now() end)
  returning id into did;
  if approver and (private.invoice_totals(x) ->> 'due')::bigint < 0 then raise exception 'BN:invoice_overpaid' using errcode = 'P0001'; end if;
  perform private.audit(p_establishment, case when approver then 'invoice.discount_approved' else 'invoice.discount_requested' end, 'invoice', x.id::text,
    jsonb_build_object('discount', did, 'amount', p_amount_htg, 'reason', btrim(p_reason)));
  return private.remember(p_establishment, p_op, req, private.invoice_json(private.invoice_row(p_establishment, x.id), true));
end $$;

create or replace function public.decide_discount(p_establishment uuid, p_discount uuid, p_approve boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.invoice_discounts; x public.invoices;
begin
  perform private.require_invoice_write(p_establishment, 'invoice.approve');
  select * into d from public.invoice_discounts where establishment_id = p_establishment and id = p_discount;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  x := private.invoice_row(p_establishment, d.invoice_id, true);
  if d.status <> 'pending' or x.status <> 'open' then raise exception 'BN:discount_state' using errcode = 'P0001'; end if;
  update public.invoice_discounts set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now()
  where establishment_id = p_establishment and id = d.id;
  if p_approve and (private.invoice_totals(x) ->> 'due')::bigint < 0 then raise exception 'BN:invoice_overpaid' using errcode = 'P0001'; end if;
  perform private.audit(p_establishment, case when p_approve then 'invoice.discount_approved' else 'invoice.discount_rejected' end, 'invoice', x.id::text,
    jsonb_build_object('discount', d.id, 'amount', d.amount_htg));
  return private.invoice_json(private.invoice_row(p_establishment, x.id), true);
end $$;

-- Peman (yon pati oswa tout). Menm règ ak kès famasi a: kach ka bay monnen, mobil mande yon referans inik.
create or replace function public.pay_invoice(p_establishment uuid, p_op uuid, p_invoice uuid, p_payments jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare req jsonb := jsonb_build_object('k', 'inv_pay', 'i', p_invoice, 'x', p_payments); done jsonb; x public.invoices; sid uuid;
  pay jsonb; method text; cur text; amount bigint; rate bigint; htg bigint; due bigint;
  tendered bigint := 0; cash_htg bigint := 0; mobile_htg bigint := 0; change bigint := 0;
begin
  perform private.require_invoice_write(p_establishment, 'invoice.collect');
  done := private.replay(p_establishment, p_op, req);
  if done is not null then return done; end if;
  sid := private.my_open_cash(p_establishment);
  x := private.invoice_row(p_establishment, p_invoice, true);
  if x.status <> 'open' then raise exception 'BN:invoice_closed' using errcode = 'P0001'; end if;
  due := (private.invoice_totals(x) ->> 'due')::bigint;
  if due <= 0 then raise exception 'BN:invoice_settled' using errcode = 'P0001'; end if;
  if jsonb_typeof(coalesce(p_payments, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_payments, '[]'::jsonb)) not between 1 and 6 then
    raise exception 'BN:invalid_payment' using errcode = '22023';
  end if;
  for pay in select * from jsonb_array_elements(p_payments) loop
    method := pay ->> 'method'; cur := coalesce(pay ->> 'currency', 'HTG'); amount := (pay ->> 'amount_minor')::bigint;
    if method is null or method not in ('cash','moncash','natcash') or cur not in ('HTG','USD','DOP')
       or amount is null or amount < 1 or amount > 100000000000 then raise exception 'BN:invalid_payment' using errcode = '22023'; end if;
    if method <> 'cash' then
      if cur <> 'HTG' then raise exception 'BN:invalid_payment' using errcode = '22023'; end if;
      if length(coalesce(btrim(pay ->> 'reference'), '')) < 3 then raise exception 'BN:reference_required' using errcode = '22023'; end if;
    end if;
    htg := private.to_htg(amount, private.rate_of(p_establishment, cur));
    tendered := tendered + htg;
    if method = 'cash' then cash_htg := cash_htg + htg; else mobile_htg := mobile_htg + htg; end if;
  end loop;
  if tendered > due then change := tendered - due; end if;
  -- Se sèlman kach ki ka bay monnen; mobil pa ka depase sa ki rete a.
  if mobile_htg > due or change > cash_htg then raise exception 'BN:payment_over' using errcode = 'P0001'; end if;
  for pay in select * from jsonb_array_elements(p_payments) loop
    method := pay ->> 'method'; cur := coalesce(pay ->> 'currency', 'HTG'); amount := (pay ->> 'amount_minor')::bigint;
    rate := private.rate_of(p_establishment, cur);
    insert into public.money_moves (establishment_id, session_id, kind, method, currency, amount_minor, htg_minor, rate, reference, invoice_id, actor_id)
    values (p_establishment, sid, 'invoice_payment', method, cur::public.currency_code, amount, private.to_htg(amount, rate), rate,
      case when method <> 'cash' then btrim(pay ->> 'reference') end, x.id, auth.uid());
  end loop;
  if change > 0 then
    insert into public.money_moves (establishment_id, session_id, kind, method, currency, amount_minor, htg_minor, rate, invoice_id, actor_id)
    values (p_establishment, sid, 'invoice_change', 'cash', 'HTG', -change, -change, 1000000, x.id, auth.uid());
  end if;
  update public.invoices set updated_at = now() where establishment_id = p_establishment and id = x.id;
  perform private.audit(p_establishment, 'invoice.paid', 'invoice', x.id::text, jsonb_build_object('amount_htg', tendered - change, 'change', change));
  return private.remember(p_establishment, p_op, req, jsonb_build_object('status', 'saved', 'change', change,
    'invoice', private.invoice_json(private.invoice_row(p_establishment, x.id), true)));
exception when unique_violation then raise exception 'BN:reference_used' using errcode = '23505';
end $$;

-- Pati asirè a: an atant, peye (resevwa alamen) oswa rejte (pasyan an peye tout).
create or replace function public.set_insurer_status(p_establishment uuid, p_invoice uuid, p_status text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.invoices;
begin
  perform private.require_invoice_write(p_establishment, 'invoice.approve');
  if p_status not in ('pending','paid','rejected') then raise exception 'BN:invalid_status' using errcode = '22023'; end if;
  x := private.invoice_row(p_establishment, p_invoice, true);
  if x.insurer_id is null or x.coverage_bp = 0 or x.status <> 'open' then raise exception 'BN:invoice_state' using errcode = 'P0001'; end if;
  update public.invoices set insurer_status = p_status, insurer_note = private.text_or_null(p_note), updated_at = now()
  where establishment_id = p_establishment and id = x.id returning * into x;
  if (private.invoice_totals(x) ->> 'due')::bigint < 0 then raise exception 'BN:invoice_overpaid' using errcode = 'P0001'; end if;
  perform private.audit(p_establishment, 'invoice.insurer_status', 'invoice', x.id::text, jsonb_build_object('status', p_status, 'note', p_note));
  return private.invoice_json(x, true);
end $$;

-- Anile yon fakti: sèlman si pèsonn poko peye anyen.
create or replace function public.void_invoice(p_establishment uuid, p_invoice uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.invoices;
begin
  perform private.require_invoice_write(p_establishment, 'invoice.approve');
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  x := private.invoice_row(p_establishment, p_invoice, true);
  if x.status <> 'open' then raise exception 'BN:invoice_closed' using errcode = 'P0001'; end if;
  if exists (select 1 from public.money_moves where establishment_id = p_establishment and invoice_id = x.id) then
    raise exception 'BN:invoice_has_payments' using errcode = 'P0001';
  end if;
  update public.invoices set status = 'void', void_reason = btrim(p_reason), updated_at = now()
  where establishment_id = p_establishment and id = x.id returning * into x;
  perform private.audit(p_establishment, 'invoice.voided', 'invoice', x.id::text, jsonb_build_object('reason', btrim(p_reason)));
  return private.invoice_json(x, true);
end $$;

-- Tablo kès klinik la: rezime + lis (unpaid | today | insurance | discounts) + kès moun nan.
create or replace function public.billing_board(p_establishment uuid, p_filter text default 'unpaid') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare today date := private.haiti_today(); day_start timestamptz; approver boolean; mine public.cash_sessions;
begin
  perform private.require_perm(p_establishment, 'invoice.view');
  approver := private.has_permission(p_establishment, 'invoice.approve');
  day_start := today::timestamp at time zone 'America/Port-au-Prince';
  select * into mine from public.cash_sessions where establishment_id = p_establishment and opened_by = auth.uid() and closed_at is null;
  return jsonb_build_object(
    'today', today,
    'summary', (select jsonb_build_object(
        'open_count', count(*) filter (where (t ->> 'due')::bigint > 0),
        'unpaid_total', coalesce(sum(greatest((t ->> 'due')::bigint, 0)), 0),
        'insurer_pending', coalesce(sum((t ->> 'insurer')::bigint) filter (where x.insurer_status = 'pending'), 0),
        'pending_discounts', count(*) filter (where (t ->> 'pending_discount')::bigint > 0))
      from public.invoices x cross join lateral private.invoice_totals(x) t
      where x.establishment_id = p_establishment and x.status = 'open')
      || jsonb_build_object('collected_today', coalesce((select sum(m.htg_minor) from public.money_moves m
          where m.establishment_id = p_establishment and m.invoice_id is not null and m.created_at >= day_start
            and (approver or m.actor_id = auth.uid())), 0)),
    'invoices', coalesce((select jsonb_agg(private.invoice_json(x, false) order by x.created_at desc) from (
        select x.* from public.invoices x cross join lateral private.invoice_totals(x) t
        where x.establishment_id = p_establishment and case coalesce(p_filter, 'unpaid')
          when 'today' then x.created_at >= day_start
          when 'insurance' then x.status = 'open' and x.insurer_status = 'pending'
          when 'discounts' then x.status = 'open' and (t ->> 'pending_discount')::bigint > 0
          else x.status = 'open' and (t ->> 'due')::bigint > 0 end
        order by x.created_at desc limit 60) x), '[]'),
    'cash', jsonb_build_object(
      'can_own', private.has_permission(p_establishment, 'cash.own'),
      'mode', coalesce((select s.cash_mode from public.sales_settings s where s.establishment_id = p_establishment), 'register'),
      'last_counted', (select cs.counted from public.cash_sessions cs where cs.establishment_id = p_establishment and cs.closed_at is not null
        order by cs.closed_at desc, cs.id desc limit 1),
      'session', case when mine.id is not null then jsonb_build_object('id', mine.id, 'opened_at', mine.opened_at, 'opening', mine.opening,
          'is_direct', mine.is_direct,
          'collected', coalesce((select sum(m.htg_minor) from public.money_moves m where m.establishment_id = p_establishment and m.session_id = mine.id
            and m.invoice_id is not null), 0))
        || case when approver then jsonb_build_object('expected', private.cash_expected(p_establishment, mine.id)) else '{}'::jsonb end end));
end $$;

-- ---------- Dwa ----------
revoke all on function private.invoice_row(uuid, uuid, boolean), private.invoice_totals(public.invoices), private.invoice_json(public.invoices, boolean),
  private.ensure_invoice(uuid, uuid), private.visit_auto_invoice(), private.require_invoice_write(uuid, text) from public, anon, authenticated;
revoke all on function public.billing_setup(uuid), public.save_insurer(uuid, uuid, text, int, boolean), public.set_patient_coverage(uuid, uuid, uuid, text),
  public.patient_billing(uuid, uuid), public.invoice_detail(uuid, uuid), public.visit_invoice(uuid, uuid),
  public.add_invoice_line(uuid, uuid, uuid, jsonb), public.cancel_invoice_line(uuid, uuid, uuid, text),
  public.request_discount(uuid, uuid, uuid, bigint, text), public.decide_discount(uuid, uuid, boolean),
  public.pay_invoice(uuid, uuid, uuid, jsonb), public.set_insurer_status(uuid, uuid, text, text), public.void_invoice(uuid, uuid, text),
  public.billing_board(uuid, text) from public, anon;
grant execute on function public.billing_setup(uuid), public.save_insurer(uuid, uuid, text, int, boolean), public.set_patient_coverage(uuid, uuid, uuid, text),
  public.patient_billing(uuid, uuid), public.invoice_detail(uuid, uuid), public.visit_invoice(uuid, uuid),
  public.add_invoice_line(uuid, uuid, uuid, jsonb), public.cancel_invoice_line(uuid, uuid, uuid, text),
  public.request_discount(uuid, uuid, uuid, bigint, text), public.decide_discount(uuid, uuid, boolean),
  public.pay_invoice(uuid, uuid, uuid, jsonb), public.set_insurer_status(uuid, uuid, text, text), public.void_invoice(uuid, uuid, text),
  public.billing_board(uuid, text) to authenticated;
