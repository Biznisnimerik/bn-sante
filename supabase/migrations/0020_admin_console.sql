-- Panèl admin BN (menm jan ak BN Kapital):
--   * Metòd peman abònman: MonCash ak NatCash (goud), Binance ak Meru (dola, to BRH admin lan antre ak dat li).
--     Chak metòd gen kont, non, enstriksyon, lyen peman, imaj QR. Etablisman an voye FOTO resi a.
--   * Prèv peman (payment_requests): pwopriyetè oswa manadjè voye l, admin BN apwouve oswa refize.
--     Apwouve = menm lojik ak admin_record_payment (kredi lè yon moun monte plan, kontinyasyon lè l renouvle).
--   * Dashboard (chif + 12 mwa), detay etablisman (kado jou, bannyè, nòt prive, KANTITE sèlman),
--     admin yo (tout egal, 2 etap obligatwa), jounal platfòm (pa ka efase), bwat mesaj de bò.
-- Admin lan PA janm wè pasyan, dyagnostik, vant oswa stock: sèlman kantite.

-- ---------- Pèmisyon nouvo: peye abònman ak pale ak BN (pwopriyetè + manadjè) ----------
insert into public.role_permissions (role, permission) values
  ('owner','subscription.pay'), ('manager','subscription.pay'),
  ('owner','support.chat'), ('manager','support.chat')
on conflict do nothing;

-- ---------- Jounal platfòm (chak aksyon admin) ----------
create table if not exists public.platform_audit (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  establishment_id uuid,                -- pa gen FK: jounal la dwe siviv
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists platform_audit_time_idx on public.platform_audit (created_at desc, id desc);
revoke all on public.platform_audit from public, anon, authenticated;
alter table public.platform_audit enable row level security;
drop trigger if exists platform_audit_append_only on public.platform_audit;
create trigger platform_audit_append_only before update or delete on public.platform_audit
  for each row execute function private.forbid_change();
drop trigger if exists platform_audit_no_truncate on public.platform_audit;
create trigger platform_audit_no_truncate before truncate on public.platform_audit
  for each statement execute function private.forbid_change();

create or replace function private.plog(act text, est uuid, info jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.platform_audit (actor_id, action, establishment_id, details) values (auth.uid(), act, est, coalesce(info, '{}'));
$$;
revoke all on function private.plog(text, uuid, jsonb) from public;

-- ---------- Paramèt platfòm: to dola BRH ----------
create table if not exists public.platform_settings (
  id boolean primary key default true check (id),
  usd_rate numeric(10,4) check (usd_rate is null or usd_rate between 50 and 1000),
  usd_rate_date date,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
insert into public.platform_settings (id) values (true) on conflict do nothing;
revoke all on public.platform_settings from public, anon, authenticated;
alter table public.platform_settings enable row level security;

-- ---------- Metòd peman ----------
create table if not exists public.payment_methods (
  code text primary key check (code in ('moncash','natcash','binance','meru')),
  label text not null,
  currency text not null check (currency in ('HTG','USD')),
  account_kind text not null check (account_kind in ('phone','agent','pay_id','email')),
  account_number text not null default '' check (char_length(account_number) <= 80),
  account_name text not null default '' check (char_length(account_name) <= 60),
  instructions text not null default '' check (char_length(instructions) <= 500),
  pay_link text not null default '' check (pay_link = '' or (pay_link ~ '^https://[^[:space:]]{4,}$' and char_length(pay_link) <= 300)),
  qr_path text not null default '' check (qr_path = '' or qr_path ~ '^(moncash|natcash|binance|meru)/[A-Za-z0-9._-]{4,80}$'),
  active boolean not null default false,
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.payment_methods (code, label, currency, account_kind, sort) values
  ('moncash','MonCash','HTG','phone',1), ('natcash','NatCash','HTG','phone',2),
  ('binance','Binance Pay','USD','pay_id',3), ('meru','Meru','USD','email',4)
on conflict (code) do nothing;
revoke all on public.payment_methods from public, anon, authenticated;
alter table public.payment_methods enable row level security;

-- Peman ki anrejistre: 2 nouvo metòd + "gift" (kado jou, montan 0)
alter table public.subscription_payments drop constraint if exists subscription_payments_method_check;
alter table public.subscription_payments add constraint subscription_payments_method_check
  check (method in ('moncash','natcash','cash','bank','binance','meru','gift'));
alter table public.subscription_payments drop constraint if exists subscription_payments_amount_minor_check;
alter table public.subscription_payments add constraint subscription_payments_amount_minor_check
  check (amount_minor > 0 or (method = 'gift' and amount_minor = 0));

-- ---------- Prèv peman ----------
create table if not exists public.payment_requests (
  id uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  plan_code text not null,
  cycle text not null check (cycle in ('month','quarter','half','year')),
  amount_htg bigint not null check (amount_htg > 0),               -- santim goud
  currency text not null check (currency in ('HTG','USD')),
  amount_usd_cents bigint check (amount_usd_cents is null or amount_usd_cents > 0),
  usd_rate numeric(10,4),
  method text not null references public.payment_methods(code),
  sender text not null check (char_length(btrim(sender)) between 3 and 80),
  reference text not null check (char_length(reference) between 4 and 40),
  proof_path text not null check (char_length(proof_path) between 10 and 200),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_note text check (char_length(admin_note) <= 200),
  payment_id uuid references public.subscription_payments(id),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  unique (method, reference),
  unique (proof_path),
  check ((currency = 'USD') = (amount_usd_cents is not null and usd_rate is not null))
);
create index if not exists payreq_establishment_idx on public.payment_requests (establishment_id, created_at desc);
create index if not exists payreq_status_idx on public.payment_requests (status, created_at);
revoke all on public.payment_requests from public, anon, authenticated;
alter table public.payment_requests enable row level security;

-- ---------- Detay admin sou chak etablisman ----------
alter table public.establishments add column if not exists admin_banner text check (char_length(admin_banner) <= 300);
create table if not exists public.establishment_admin_notes (
  establishment_id uuid primary key references public.establishments(id) on delete cascade,
  note text not null check (char_length(note) <= 2000),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
revoke all on public.establishment_admin_notes from public, anon, authenticated;
alter table public.establishment_admin_notes enable row level security;

alter table private.platform_admins add column if not exists added_at timestamptz not null default now();
alter table private.platform_admins add column if not exists added_by uuid;

-- ---------- Mesaj ant etablisman an ak BN ----------
create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments(id) on delete cascade,
  from_bn boolean not null,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  author_id uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists support_thread_idx on public.support_messages (establishment_id, created_at desc);
create index if not exists support_unread_idx on public.support_messages (from_bn, read_at) where read_at is null;
revoke all on public.support_messages from public, anon, authenticated;
alter table public.support_messages enable row level security;

-- =====================================================================
-- Anrejistre yon peman: yon sèl lojik pou admin lan ak pou prèv ki apwouve yo.
-- p_check_price = false: prèv la te voye ak pri ki te valab lè sa a (admin lan ka chanje pri a apre).
-- =====================================================================
create or replace function private.record_subscription(p_establishment uuid, p_plan_code text, p_cycle text, p_amount_minor bigint,
  p_method text, p_reference text, p_custom_end timestamptz, p_check_price boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pl record; pay uuid := gen_random_uuid(); starts timestamptz; ends timestamptz; covered timestamptz; k public.establishment_kind;
  cur record; cur_price bigint; new_price bigint; upgrade boolean := false; total_credit numeric := 0;
  src uuid[] := '{}'; vals bigint[] := '{}'; r record;
begin
  select kind into k from public.establishments where id = p_establishment for no key update;
  if not found then raise exception 'Etablisman an pa egziste' using errcode = 'P0002'; end if;
  select * into pl from public.plans where code = p_plan_code and is_active and kind = k;
  if not found or pl.tier = 'free' then raise exception 'Plan an pa valid' using errcode = '22023'; end if;
  if p_method = 'gift' then raise exception 'Plan an pa valid' using errcode = '22023'; end if;
  if pl.tier = 'custom' then
    if p_cycle <> 'custom' or p_custom_end is null
       or not exists (select 1 from public.custom_contracts where establishment_id = p_establishment) then
      raise exception 'Plan custom bezwen yon kontra ak yon dat fen' using errcode = '22023';
    end if;
  elsif p_cycle not in ('month','quarter','half','year') or p_custom_end is not null
        or (p_check_price and p_amount_minor is distinct from private.plan_amount((pl.prices -> 'HTG' ->> 'month')::bigint, p_cycle))
        or coalesce(p_amount_minor, 0) <= 0 then
    raise exception 'Montan oswa dire a pa matche pri plan an' using errcode = '22023';
  end if;

  select max(period_end) into covered from private.live_payments where establishment_id = p_establishment and period_end > now();
  select e.plan_code, e.status into cur from private.entitlement(p_establishment) e;
  starts := now();
  if covered is not null and cur.status = 'active' then
    select (prices -> 'HTG' ->> 'month')::bigint into cur_price from public.plans where code = cur.plan_code;
    new_price := (pl.prices -> 'HTG' ->> 'month')::bigint;
    if cur.plan_code = pl.code or (cur_price is not null and new_price < cur_price) then
      starts := covered;
    elsif cur_price is not null and new_price > cur_price then
      upgrade := true;
    end if;
  end if;
  ends := coalesce(p_custom_end, starts + private.cycle_interval(p_cycle));

  if upgrade then
    for r in
      select sp.id, (sp.amount_minor + coalesce((select sum(c.credit_minor) from public.subscription_credits c where c.applied_to_payment_id = sp.id), 0))
               * extract(epoch from (sp.period_end - greatest(now(), sp.period_start)))
               / extract(epoch from (sp.period_end - sp.period_start)) as value
      from private.live_payments sp join public.plans old on old.id = sp.plan_id
      where sp.establishment_id = p_establishment and sp.period_end > now()
        and (old.prices -> 'HTG' ->> 'month')::bigint < new_price
    loop
      src := src || r.id; vals := vals || floor(r.value)::bigint; total_credit := total_credit + floor(r.value);
    end loop;
    ends := ends + make_interval(secs => floor(extract(epoch from (ends - starts)) * total_credit / p_amount_minor)::double precision);
  end if;

  insert into public.subscription_payments (id, establishment_id, plan_id, amount_minor, currency, method, reference, period_start, period_end, recorded_by, cycle)
  values (pay, p_establishment, pl.id, p_amount_minor, 'HTG', p_method, upper(btrim(p_reference)), starts, ends, auth.uid(), p_cycle);
  insert into public.subscription_credits (source_payment_id, applied_to_payment_id, establishment_id, credit_minor)
  select s, pay, p_establishment, v from unnest(src, vals) u(s, v);
  perform private.audit(p_establishment, 'subscription.payment', 'payment', pay::text,
    jsonb_build_object('plan', pl.code, 'cycle', p_cycle, 'credit_minor', total_credit));
  return pay;
end $$;
revoke all on function private.record_subscription(uuid,text,text,bigint,text,text,timestamptz,boolean) from public;

create or replace function public.admin_record_payment(p_establishment uuid, p_plan_code text, p_cycle text, p_amount_minor bigint,
  p_method text, p_reference text, p_custom_end timestamptz default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pay uuid;
begin
  if not private.is_platform_admin() then raise exception 'Sèlman admin BN' using errcode = '42501'; end if;
  pay := private.record_subscription(p_establishment, p_plan_code, p_cycle, p_amount_minor, p_method, p_reference, p_custom_end, true);
  perform private.plog('payment.record', p_establishment, jsonb_build_object('plan', p_plan_code, 'cycle', p_cycle,
    'amount_minor', p_amount_minor, 'method', p_method, 'reference', upper(btrim(p_reference))));
  return pay;
end $$;

create or replace function public.admin_set_verification(p_establishment uuid, p_state public.verification_state) returns void
language plpgsql security definer set search_path = '' as $$
declare before public.verification_state;
begin
  if not private.is_platform_admin() then raise exception 'Sèlman admin BN' using errcode = '42501'; end if;
  select verification into before from public.establishments where id = p_establishment for update;
  if not found then raise exception 'Famasi a pa egziste' using errcode = 'P0002'; end if;
  update public.establishments set verification = p_state where id = p_establishment;
  perform private.plog('establishment.verification', p_establishment, jsonb_build_object('from', before, 'to', p_state));
end $$;

-- =====================================================================
-- Bò etablisman an: metòd, to, prèv
-- =====================================================================
create or replace function private.method_json(m public.payment_methods, admin boolean) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('code', m.code, 'label', m.label, 'currency', m.currency, 'account_kind', m.account_kind,
    'account_number', m.account_number, 'account_name', m.account_name, 'instructions', m.instructions,
    'pay_link', m.pay_link, 'qr_path', m.qr_path, 'active', m.active) || case when admin then jsonb_build_object('updated_at', m.updated_at) else '{}' end;
$$;
revoke all on function private.method_json(public.payment_methods, boolean) from public;

create or replace function private.request_json(r public.payment_requests) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'plan_code', r.plan_code, 'cycle', r.cycle, 'amount_htg', r.amount_htg, 'currency', r.currency,
    'amount_usd_cents', r.amount_usd_cents, 'usd_rate', r.usd_rate, 'method', r.method, 'sender', r.sender,
    'reference', case when r.reference like 'FOTO-%' then null else r.reference end, 'proof_path', r.proof_path, 'status', r.status,
    'admin_note', r.admin_note, 'created_at', r.created_at, 'reviewed_at', r.reviewed_at,
    'by', (select u.email from auth.users u where u.id = r.created_by));
$$;
revoke all on function private.request_json(public.payment_requests) from public;

create or replace function public.subscription_options(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare st public.platform_settings;
begin
  if not private.has_permission(p_establishment, 'subscription.pay') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  select * into st from public.platform_settings where id;
  return jsonb_build_object(
    'methods', coalesce((select jsonb_agg(private.method_json(m, false) - 'active' order by m.sort) from public.payment_methods m where m.active), '[]'),
    'usd_rate', st.usd_rate, 'usd_rate_date', st.usd_rate_date,
    'requests', coalesce((select jsonb_agg(private.request_json(r) order by r.created_at desc)
       from (select * from public.payment_requests where establishment_id = p_establishment order by created_at desc limit 20) r), '[]'));
end $$;

create or replace function public.submit_payment(p_establishment uuid, p_plan_code text, p_cycle text, p_method text,
  p_sender text, p_reference text, p_proof text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.payment_methods; pl record; k public.establishment_kind; htg bigint; rate numeric; ref text := upper(btrim(coalesce(p_reference, '')));
  r public.payment_requests; ok boolean; digits text := regexp_replace(coalesce(p_sender, ''), '\D', '', 'g');
begin
  if not private.has_permission(p_establishment, 'subscription.pay') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  perform 1 from public.establishments where id = p_establishment for no key update;
  select kind into k from public.establishments where id = p_establishment;
  select * into pl from public.plans where code = p_plan_code and is_active and kind = k;
  if not found or pl.tier in ('free','custom') or p_cycle not in ('month','quarter','half','year') then raise exception 'BN:invalid_plan' using errcode = '22023'; end if;
  select * into m from public.payment_methods where code = p_method and active;
  if not found then raise exception 'BN:method_unavailable' using errcode = '22023'; end if;
  if m.currency = 'HTG' and char_length(digits) not between 8 and 15 then raise exception 'BN:invalid_sender' using errcode = '22023'; end if;
  if m.currency = 'USD' and char_length(btrim(coalesce(p_sender, ''))) not between 3 and 80 then raise exception 'BN:invalid_sender' using errcode = '22023'; end if;
  -- MonCash / NatCash: foto a ase (ID a opsyonèl). Binance / Meru: ID tranzaksyon an obligatwa.
  if ref = '' and m.currency = 'HTG' then ref := 'FOTO-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  elsif char_length(ref) not between 4 and 40 then raise exception 'BN:reference_required' using errcode = '22023';
  end if;
  if (select count(*) from public.payment_requests where establishment_id = p_establishment and status = 'pending') >= 3 then
    raise exception 'BN:too_many_pending' using errcode = '22023';
  end if;
  if (select count(*) from public.payment_requests where establishment_id = p_establishment and created_at > now() - interval '1 hour') >= 6 then
    raise exception 'BN:rate' using errcode = '22023';
  end if;
  if exists (select 1 from public.payment_requests where method = p_method and reference = ref)
     or exists (select 1 from public.subscription_payments where method = p_method and reference = ref) then
    raise exception 'BN:reference_used' using errcode = '23505';
  end if;
  -- foto a dwe nan pwòp dosye etablisman an
  if p_proof is null or p_proof !~ ('^' || p_establishment::text || '/[A-Za-z0-9._-]{4,120}$') then raise exception 'BN:proof_required' using errcode = '22023'; end if;
  if to_regclass('storage.objects') is not null then
    execute 'select exists (select 1 from storage.objects where bucket_id = ''payment-proofs'' and name = $1)' into ok using p_proof;
    if not ok then raise exception 'BN:proof_required' using errcode = '22023'; end if;
  end if;
  if exists (select 1 from public.payment_requests where proof_path = p_proof) then raise exception 'BN:reference_used' using errcode = '23505'; end if;
  htg := private.plan_amount((pl.prices -> 'HTG' ->> 'month')::bigint, p_cycle);
  if htg is null or htg <= 0 then raise exception 'BN:invalid_plan' using errcode = '22023'; end if;
  if m.currency = 'USD' then
    select usd_rate into rate from public.platform_settings where id;
    if rate is null then raise exception 'BN:rate_missing' using errcode = '22023'; end if;
  end if;
  insert into public.payment_requests (establishment_id, plan_code, cycle, amount_htg, currency, amount_usd_cents, usd_rate, method, sender,
    reference, proof_path, created_by)
  values (p_establishment, pl.code, p_cycle, htg, m.currency, case when rate is not null then round(htg / rate)::bigint end, rate, m.code,
    btrim(p_sender), ref, p_proof, auth.uid())
  returning * into r;
  perform private.audit(p_establishment, 'subscription.proof', 'payment_request', r.id::text, jsonb_build_object('plan', pl.code, 'method', m.code));
  return private.request_json(r);
end $$;

-- ---------- Mesaj (bò etablisman an) ----------
create or replace function public.support_status(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_member(p_establishment) then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  return jsonb_build_object('banner', (select admin_banner from public.establishments where id = p_establishment),
    'unread', case when private.has_permission(p_establishment, 'support.chat') then
      (select count(*) from public.support_messages where establishment_id = p_establishment and from_bn and read_at is null) else 0 end);
end $$;

create or replace function public.support_thread(p_establishment uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission(p_establishment, 'support.chat') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  update public.support_messages set read_at = now() where establishment_id = p_establishment and from_bn and read_at is null;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'from_bn', x.from_bn, 'body', x.body, 'created_at', x.created_at,
      'by', case when x.from_bn then null else (select u.email from auth.users u where u.id = x.author_id) end) order by x.created_at)
    from (select * from public.support_messages where establishment_id = p_establishment order by created_at desc limit 100) x), '[]');
end $$;

create or replace function public.support_send(p_establishment uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission(p_establishment, 'support.chat') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 1000 then raise exception 'BN:invalid_message' using errcode = '22023'; end if;
  if (select count(*) from public.support_messages where establishment_id = p_establishment and not from_bn and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'BN:rate' using errcode = '22023';
  end if;
  insert into public.support_messages (establishment_id, from_bn, body, author_id) values (p_establishment, false, btrim(p_body), auth.uid());
  return public.support_thread(p_establishment);
end $$;

-- =====================================================================
-- Admin
-- =====================================================================
create or replace function public.admin_payment_settings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare st public.platform_settings;
begin
  perform private.require_admin();
  select * into st from public.platform_settings where id;
  return jsonb_build_object('methods', (select jsonb_agg(private.method_json(m, true) order by m.sort) from public.payment_methods m),
    'usd_rate', st.usd_rate, 'usd_rate_date', st.usd_rate_date, 'rate_updated_at', st.updated_at);
end $$;

create or replace function public.admin_set_usd_rate(p_rate numeric, p_date date) returns void
language plpgsql security definer set search_path = '' as $$
declare before numeric;
begin
  perform private.require_admin();
  if p_rate is null or p_rate not between 50 and 1000 or p_date is null
     or p_date > (now() at time zone 'America/Port-au-Prince')::date then raise exception 'BN:invalid_rate' using errcode = '22023'; end if;
  select usd_rate into before from public.platform_settings where id for update;
  update public.platform_settings set usd_rate = round(p_rate, 4), usd_rate_date = p_date, updated_by = auth.uid(), updated_at = now() where id;
  perform private.plog('settings.usd_rate', null, jsonb_build_object('from', before, 'to', round(p_rate, 4), 'date', p_date));
end $$;

-- MonCash / NatCash: telefòn (8-11 chif) oswa ajan (6 chif + non). Binance: Pay ID (6-12 chif). Meru: imèl.
-- Binance / Meru: yon ID/imèl, yon lyen OSWA yon QR (omwen youn).
create or replace function public.admin_set_payment_method(p_code text, p_kind text, p_number text, p_name text,
  p_instructions text, p_link text, p_active boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare old public.payment_methods; m public.payment_methods; digits text := regexp_replace(coalesce(p_number, ''), '\D', '', 'g');
  num text := btrim(coalesce(p_number, '')); nm text := btrim(coalesce(p_name, '')); link text := btrim(coalesce(p_link, ''));
begin
  perform private.require_admin();
  select * into old from public.payment_methods where code = p_code for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if (p_code in ('moncash','natcash') and p_kind not in ('phone','agent')) or (p_code = 'binance' and p_kind <> 'pay_id')
     or (p_code = 'meru' and p_kind <> 'email') then raise exception 'BN:invalid_input' using errcode = '22023'; end if;
  if link <> '' and (link !~ '^https://[^[:space:]]{4,}$' or char_length(link) > 300) then raise exception 'BN:invalid_link' using errcode = '22023'; end if;
  if char_length(nm) > 60 or char_length(btrim(coalesce(p_instructions, ''))) > 500 then raise exception 'BN:invalid_input' using errcode = '22023'; end if;
  if p_active then
    if p_kind = 'phone' and char_length(digits) not between 8 and 11 then raise exception 'BN:invalid_phone' using errcode = '22023'; end if;
    if p_kind = 'agent' and (digits !~ '^\d{6}$' or char_length(nm) < 2) then raise exception 'BN:invalid_agent' using errcode = '22023'; end if;
    if p_kind = 'pay_id' and ((num = '' and link = '' and old.qr_path = '') or (num <> '' and digits !~ '^\d{6,12}$')) then raise exception 'BN:invalid_pay_id' using errcode = '22023'; end if;
    if p_kind = 'email' and ((num = '' and link = '' and old.qr_path = '') or (num <> '' and num !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')) then raise exception 'BN:invalid_email' using errcode = '22023'; end if;
  end if;
  update public.payment_methods set account_kind = p_kind,
    account_number = case when p_kind in ('agent','pay_id') then digits when p_kind = 'email' then lower(num) else num end,
    account_name = nm, instructions = btrim(coalesce(p_instructions, '')), pay_link = link, active = p_active, updated_at = now()
  where code = p_code returning * into m;
  perform private.plog('settings.payment_method', null, jsonb_build_object('code', p_code, 'active', p_active,
    'account_number', m.account_number, 'before', old.account_number));
  return private.method_json(m, true);
end $$;

create or replace function public.admin_set_payment_qr(p_code text, p_path text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.payment_methods; path text := btrim(coalesce(p_path, ''));
begin
  perform private.require_admin();
  if path <> '' and path !~ ('^' || p_code || '/[A-Za-z0-9._-]{4,80}$') then raise exception 'BN:invalid_input' using errcode = '22023'; end if;
  select * into m from public.payment_methods where code = p_code for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  -- Binance / Meru aktif san ID ni lyen: QR a pa ka retire
  if path = '' and m.active and m.currency = 'USD' and m.account_number = '' and m.pay_link = '' then raise exception 'BN:invalid_pay_id' using errcode = '22023'; end if;
  update public.payment_methods set qr_path = path, updated_at = now() where code = p_code returning * into m;
  perform private.plog('settings.payment_qr', null, jsonb_build_object('code', p_code, 'qr', path <> ''));
  return private.method_json(m, true);
end $$;

-- Prèv peman: k ap tann yo an premye (pi ansyen an anwo)
create or replace function public.admin_payment_requests(p_status text default 'pending') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if p_status not in ('pending','approved','rejected','all') then raise exception 'BN:invalid_input' using errcode = '22023'; end if;
  return coalesce((select jsonb_agg(private.request_json(r) || jsonb_build_object('establishment_id', r.establishment_id,
      'establishment', e.name, 'kind', e.kind, 'reference_full', r.reference,
      'reviewer', (select u.email from auth.users u where u.id = r.reviewed_by))
      order by case when r.status = 'pending' then r.created_at end asc, r.created_at desc)
    from (select * from public.payment_requests where p_status = 'all' or status = p_status
          order by case when status = 'pending' then created_at end asc, created_at desc limit 200) r
    join public.establishments e on e.id = r.establishment_id), '[]');
end $$;

create or replace function public.admin_review_payment(p_id uuid, p_approve boolean, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.payment_requests; pay uuid; note text := nullif(left(btrim(coalesce(p_note, '')), 200), '');
begin
  perform private.require_admin();
  select * into r from public.payment_requests where id = p_id for update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if r.status <> 'pending' then raise exception 'BN:already_reviewed' using errcode = '22023'; end if;
  if not p_approve and note is null then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  if p_approve then
    pay := private.record_subscription(r.establishment_id, r.plan_code, r.cycle, r.amount_htg, r.method, r.reference, null, false);
  end if;
  update public.payment_requests set status = case when p_approve then 'approved' else 'rejected' end, admin_note = note,
    payment_id = pay, reviewed_by = auth.uid(), reviewed_at = now() where id = p_id returning * into r;
  perform private.plog(case when p_approve then 'payment.approve' else 'payment.reject' end, r.establishment_id,
    jsonb_build_object('request', r.id, 'plan', r.plan_code, 'cycle', r.cycle, 'amount_htg', r.amount_htg, 'method', r.method, 'note', note));
  -- etablisman an resevwa yon mesaj otomatik
  insert into public.support_messages (establishment_id, from_bn, body, author_id)
  values (r.establishment_id, true, case when p_approve then 'BN:payment_approved' else 'BN:payment_rejected' || coalesce(': ' || note, '') end, auth.uid());
  return private.request_json(r);
end $$;

-- ---------- Dashboard ----------
create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare res jsonb; tz text := 'America/Port-au-Prince'; first_month date;
begin
  perform private.require_admin();
  first_month := (date_trunc('month', now() at time zone tz) - interval '11 months')::date;
  with ent as (
    select e.id, e.kind, e.verification, e.created_at, x.status, x.valid_until, x.plan_code
    from public.establishments e left join lateral private.entitlement(e.id) x on true
  ), months as (
    select generate_series(first_month, (date_trunc('month', now() at time zone tz))::date, interval '1 month')::date m
  )
  select jsonb_build_object(
    'generated_at', now(),
    'establishments', (select count(*) from ent),
    'by_kind', (select coalesce(jsonb_object_agg(kind, n), '{}') from (select kind::text, count(*) n from ent group by kind) k),
    'by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from (select coalesce(status, 'trial') status, count(*) n from ent group by 1) s),
    'pending_verification', (select count(*) from ent where verification = 'pending'),
    'expiring', (select count(*) from ent where status in ('active','grace') and valid_until <= now() + interval '7 days'),
    'pending_payments', (select count(*) from public.payment_requests where status = 'pending'),
    'unread_messages', (select count(*) from public.support_messages where not from_bn and read_at is null),
    'users', (select count(distinct user_id) from public.memberships where is_active),
    'revenue_month', (select coalesce(sum(amount_minor), 0) from public.subscription_payments
                      where method <> 'gift' and recorded_at >= date_trunc('month', now() at time zone tz) at time zone tz),
    'revenue_by_method', (select coalesce(jsonb_object_agg(method, total), '{}') from (select method, sum(amount_minor) total
                      from public.subscription_payments where method <> 'gift' and recorded_at > now() - interval '30 days' group by method) mm),
    'series', (select jsonb_agg(jsonb_build_object('month', to_char(mo.m, 'YYYY-MM'),
        'signups', (select count(*) from public.establishments e where (e.created_at at time zone tz)::date >= mo.m
                    and (e.created_at at time zone tz)::date < (mo.m + interval '1 month')::date),
        'revenue', (select coalesce(sum(sp.amount_minor), 0) from public.subscription_payments sp where sp.method <> 'gift'
                    and (sp.recorded_at at time zone tz)::date >= mo.m and (sp.recorded_at at time zone tz)::date < (mo.m + interval '1 month')::date))
        order by mo.m) from months mo),
    'usd_rate', (select usd_rate from public.platform_settings where id),
    'usd_rate_date', (select usd_rate_date from public.platform_settings where id)
  ) into res;
  return res;
end $$;

-- ---------- Detay yon etablisman (pa gen okenn done pasyan, vant oswa stock: KANTITE sèlman) ----------
create or replace function public.admin_establishment_detail(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e record; x record; res jsonb;
begin
  perform private.require_admin();
  select es.*, c.department, case when c.is_other then null else c.name end as city_name into e
  from public.establishments es join public.cities c on c.id = es.city_id where es.id = p_establishment;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  select * into x from private.entitlement(p_establishment);
  res := jsonb_build_object(
    'id', e.id, 'name', e.name, 'kind', e.kind, 'verification', e.verification, 'department', e.department, 'city', e.city_name,
    'locality', e.locality, 'created_at', e.created_at, 'trial_ends_at', e.trial_ends_at, 'banner', e.admin_banner,
    'plan_code', x.plan_code, 'status', x.status, 'valid_until', x.valid_until, 'max_members', x.max_members,
    'note', (select note from public.establishment_admin_notes where establishment_id = p_establishment),
    'members', coalesce((select jsonb_agg(jsonb_build_object('email', u.email, 'role', m.role, 'active', m.is_active,
        'mfa', private.has_factor(m.user_id), 'since', m.created_at) order by m.is_active desc, m.role, u.email)
      from public.memberships m join auth.users u on u.id = m.user_id where m.establishment_id = p_establishment), '[]'),
    'usage', jsonb_build_object(
      'members', private.active_members(p_establishment),
      'products', (select count(*) from public.products where establishment_id = p_establishment),
      'patients', (select count(*) from public.patients where establishment_id = p_establishment),
      'visits_30d', (select count(*) from public.visits where establishment_id = p_establishment and arrived_at > now() - interval '30 days'),
      'sales_30d', (select count(*) from public.sales where establishment_id = p_establishment and created_at > now() - interval '30 days')),
    'requests', coalesce((select jsonb_agg(private.request_json(r) || jsonb_build_object('reference_full', r.reference) order by r.created_at desc)
      from (select * from public.payment_requests where establishment_id = p_establishment order by created_at desc limit 20) r), '[]'),
    'unread', (select count(*) from public.support_messages where establishment_id = p_establishment and not from_bn and read_at is null));
  return res;
end $$;

-- Kado jou: prolonje san peman (plan ki peye a, oswa esè gratis la si l poko janm peye)
create or replace function public.admin_grant_days(p_establishment uuid, p_days int, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare last record; starts timestamptz; reason text := btrim(coalesce(p_reason, ''));
begin
  perform private.require_admin();
  if p_days is null or p_days not between 1 and 365 then raise exception 'BN:invalid_days' using errcode = '22023'; end if;
  if char_length(reason) not between 3 and 200 then raise exception 'BN:reason_required' using errcode = '22023'; end if;
  perform 1 from public.establishments where id = p_establishment for no key update;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  select sp.plan_id, sp.period_end into last from private.live_payments sp join public.plans p on p.id = sp.plan_id
   where sp.establishment_id = p_establishment and p.tier <> 'custom' order by sp.period_end desc limit 1;
  if found then
    starts := greatest(now(), last.period_end);
    insert into public.subscription_payments (establishment_id, plan_id, amount_minor, currency, method, reference, period_start, period_end, recorded_by, cycle)
    values (p_establishment, last.plan_id, 0, 'HTG', 'gift', 'GIFT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
      starts, starts + make_interval(days => p_days), auth.uid(), 'custom');
  else
    update public.establishments set trial_ends_at = greatest(now(), trial_ends_at) + make_interval(days => p_days) where id = p_establishment;
  end if;
  perform private.plog('establishment.gift_days', p_establishment, jsonb_build_object('days', p_days, 'reason', reason));
  return public.admin_establishment_detail(p_establishment);
end $$;

create or replace function public.admin_set_banner(p_establishment uuid, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := nullif(btrim(coalesce(p_text, '')), '');
begin
  perform private.require_admin();
  if char_length(v) > 300 then raise exception 'BN:invalid_input' using errcode = '22023'; end if;
  update public.establishments set admin_banner = v where id = p_establishment;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.plog('establishment.banner', p_establishment, jsonb_build_object('text', v));
end $$;

create or replace function public.admin_set_note(p_establishment uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := btrim(coalesce(p_note, ''));
begin
  perform private.require_admin();
  if char_length(v) > 2000 then raise exception 'BN:invalid_input' using errcode = '22023'; end if;
  if not exists (select 1 from public.establishments where id = p_establishment) then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  if v = '' then delete from public.establishment_admin_notes where establishment_id = p_establishment;
  else insert into public.establishment_admin_notes (establishment_id, note, updated_by) values (p_establishment, v, auth.uid())
       on conflict (establishment_id) do update set note = excluded.note, updated_by = excluded.updated_by, updated_at = now();
  end if;
  perform private.plog('establishment.note', p_establishment, '{}');
end $$;

-- ---------- Admin BN yo (tout egal) ----------
create or replace function public.admin_list_admins() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'email', u.email, 'mfa', private.has_factor(a.user_id),
      'added_at', a.added_at, 'added_by', (select b.email from auth.users b where b.id = a.added_by), 'me', a.user_id = auth.uid()) order by a.added_at)
    from private.platform_admins a join auth.users u on u.id = a.user_id), '[]');
end $$;

create or replace function public.admin_add_admin(p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  perform private.require_admin();
  select id into u from auth.users where lower(email) = lower(btrim(coalesce(p_email, '')));
  if u is null then raise exception 'Pa gen kont ak imèl sa a' using errcode = 'P0002'; end if;
  if exists (select 1 from private.platform_admins where user_id = u) then raise exception 'BN:already_admin' using errcode = '23505'; end if;
  insert into private.platform_admins (user_id, added_by) values (u, auth.uid());
  perform private.plog('admin.add', null, jsonb_build_object('email', lower(btrim(p_email))));
  return public.admin_list_admins();
end $$;

create or replace function public.admin_remove_admin(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare em text;
begin
  perform private.require_admin();
  if p_user = auth.uid() then raise exception 'BN:admin_self' using errcode = '42501'; end if;
  perform 1 from private.platform_admins for update;
  if (select count(*) from private.platform_admins) <= 1 then raise exception 'BN:admin_last' using errcode = '22023'; end if;
  select email into em from auth.users where id = p_user;
  delete from private.platform_admins where user_id = p_user;
  if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  perform private.plog('admin.remove', null, jsonb_build_object('email', em));
  return public.admin_list_admins();
end $$;

-- ---------- Jounal: aksyon platfòm + sekirite + chanjman plan ----------
create or replace function public.admin_journal(p_before timestamptz default null, p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare lim int := least(greatest(coalesce(p_limit, 100), 1), 200);
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(j order by (j->>'at')::timestamptz desc) from (
    select jsonb_build_object('at', x.at, 'action', x.action, 'actor', (select u.email from auth.users u where u.id = x.actor),
      'establishment', (select e.name from public.establishments e where e.id = x.est), 'establishment_id', x.est, 'details', x.details) j
    from (
      select created_at at, action, actor_id actor, establishment_id est, details from public.platform_audit
      union all
      select created_at, action, actor_id, null, jsonb_build_object('email', target_email) from public.admin_security_log
      union all
      select changed_at, 'plan.update', changed_by, null, jsonb_build_object('plan', plan_code, 'before', before, 'after', after) from public.plan_changes
    ) x where p_before is null or x.at < p_before
    order by x.at desc limit lim) q), '[]');
end $$;

-- ---------- Bwat mesaj admin ----------
create or replace function public.admin_inbox() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(t order by (t->>'last_at')::timestamptz desc) from (
    select jsonb_build_object('establishment_id', e.id, 'name', e.name, 'kind', e.kind,
      'last_at', l.created_at, 'last', l.body, 'last_from_bn', l.from_bn,
      'unread', (select count(*) from public.support_messages s where s.establishment_id = e.id and not s.from_bn and s.read_at is null)) t
    from public.establishments e
    join lateral (select * from public.support_messages s where s.establishment_id = e.id order by s.created_at desc limit 1) l on true
    order by l.created_at desc limit 200) q), '[]');
end $$;

create or replace function public.admin_thread(p_establishment uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.support_messages set read_at = now() where establishment_id = p_establishment and not from_bn and read_at is null;
  return jsonb_build_object('establishment', (select jsonb_build_object('id', id, 'name', name, 'kind', kind) from public.establishments where id = p_establishment),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'from_bn', x.from_bn, 'body', x.body, 'created_at', x.created_at,
      'by', (select u.email from auth.users u where u.id = x.author_id), 'read_at', x.read_at) order by x.created_at)
    from (select * from public.support_messages where establishment_id = p_establishment order by created_at desc limit 200) x), '[]'));
end $$;

create or replace function public.admin_msg_send(p_establishment uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 1000 then raise exception 'BN:invalid_message' using errcode = '22023'; end if;
  if not exists (select 1 from public.establishments where id = p_establishment) then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  insert into public.support_messages (establishment_id, from_bn, body, author_id) values (p_establishment, true, btrim(p_body), auth.uid());
  perform private.plog('message.send', p_establishment, '{}');
  return public.admin_thread(p_establishment);
end $$;

-- ---------- Depo foto (Supabase Storage) ----------
-- payment-proofs (prive): <id etablisman>/<non>.jpg. Etablisman an ekri/li pwòp dosye li; admin BN li tout.
-- pay-qr (piblik): <metòd>/<non>.png. Se sèlman admin BN ki ekri.
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('payment-proofs', 'payment-proofs', false, 3145728, array['image/jpeg','image/png','image/webp'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('pay-qr', 'pay-qr', true, 1048576, array['image/png','image/jpeg','image/webp'])
    on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
    execute 'drop policy if exists bn_proof_insert on storage.objects';
    execute 'drop policy if exists bn_proof_read on storage.objects';
    execute 'drop policy if exists bn_qr_insert on storage.objects';
    execute 'drop policy if exists bn_qr_update on storage.objects';
    execute 'drop policy if exists bn_qr_delete on storage.objects';
    execute $p$create policy bn_proof_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'payment-proofs' and (storage.foldername(name))[1] in
        (select unnest(private.my_establishments('subscription.pay'))::text))$p$;
    execute $p$create policy bn_proof_read on storage.objects for select to authenticated
      using (bucket_id = 'payment-proofs' and ((storage.foldername(name))[1] in
        (select unnest(private.my_establishments('subscription.pay'))::text) or (select private.is_platform_admin())))$p$;
    execute $p$create policy bn_qr_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'pay-qr' and (select private.is_platform_admin()))$p$;
    execute $p$create policy bn_qr_update on storage.objects for update to authenticated
      using (bucket_id = 'pay-qr' and (select private.is_platform_admin()))$p$;
    execute $p$create policy bn_qr_delete on storage.objects for delete to authenticated
      using (bucket_id = 'pay-qr' and (select private.is_platform_admin()))$p$;
  end if;
end $$;

-- ---------- Dwa egzekisyon ----------
revoke all on function public.subscription_options(uuid), public.submit_payment(uuid,text,text,text,text,text,text),
  public.support_status(uuid), public.support_thread(uuid), public.support_send(uuid,text),
  public.admin_payment_settings(), public.admin_set_usd_rate(numeric,date), public.admin_set_payment_method(text,text,text,text,text,text,boolean),
  public.admin_set_payment_qr(text,text), public.admin_payment_requests(text), public.admin_review_payment(uuid,boolean,text),
  public.admin_stats(), public.admin_establishment_detail(uuid), public.admin_grant_days(uuid,int,text), public.admin_set_banner(uuid,text),
  public.admin_set_note(uuid,text), public.admin_list_admins(), public.admin_add_admin(text), public.admin_remove_admin(uuid),
  public.admin_journal(timestamptz,int), public.admin_inbox(), public.admin_thread(uuid), public.admin_msg_send(uuid,text),
  public.admin_record_payment(uuid,text,text,bigint,text,text,timestamptz), public.admin_set_verification(uuid,public.verification_state)
  from public, anon;
grant execute on function public.subscription_options(uuid), public.submit_payment(uuid,text,text,text,text,text,text),
  public.support_status(uuid), public.support_thread(uuid), public.support_send(uuid,text),
  public.admin_payment_settings(), public.admin_set_usd_rate(numeric,date), public.admin_set_payment_method(text,text,text,text,text,text,boolean),
  public.admin_set_payment_qr(text,text), public.admin_payment_requests(text), public.admin_review_payment(uuid,boolean,text),
  public.admin_stats(), public.admin_establishment_detail(uuid), public.admin_grant_days(uuid,int,text), public.admin_set_banner(uuid,text),
  public.admin_set_note(uuid,text), public.admin_list_admins(), public.admin_add_admin(text), public.admin_remove_admin(uuid),
  public.admin_journal(timestamptz,int), public.admin_inbox(), public.admin_thread(uuid), public.admin_msg_send(uuid,text),
  public.admin_record_payment(uuid,text,text,bigint,text,text,timestamptz), public.admin_set_verification(uuid,public.verification_state)
  to authenticated;
