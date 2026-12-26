-- AI connector of BN Santé, behind the one BizNimerik address. Read only, the owner only.
-- Two rights: 'figures' (sums and counts) and 'stock' (names of products that run out or expire). No patient, customer, staff name, prescription or result can come out of here.

create or replace function private.finance_figures(p_establishment uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare res jsonb; tz constant text := 'America/Port-au-Prince';
begin
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 400 then raise exception 'BN:invalid_range' using errcode = '22023'; end if;
  with
  sl as (
    select s.id, (s.created_at at time zone tz)::date as d, s.total_minor, s.tax_minor, s.discount_minor, s.credit_minor
    from public.sales s
    where s.establishment_id = p_establishment and (s.created_at at time zone tz)::date between p_from and p_to
      and not exists (select 1 from public.sale_voids v where v.establishment_id = s.establishment_id and v.sale_id = s.id)),
  sc as (
    select sl.d, c.currency, c.cost_minor from public.sale_costs c join sl on sl.id = c.sale_id where c.establishment_id = p_establishment),
  rt as (
    select (r.created_at at time zone tz)::date as d, r.id, r.refund_minor, s.total_minor, s.tax_minor
    from public.sale_returns r join public.sales s on s.establishment_id = r.establishment_id and s.id = r.sale_id
    where r.establishment_id = p_establishment and (r.created_at at time zone tz)::date between p_from and p_to),
  lc as (
    select sale_id, line_no, currency, sum(cost_minor) as cost_sum from public.sale_costs where establishment_id = p_establishment and cost_minor is not null group by 1, 2, 3),
  rc as (
    select rt.d, lc.currency, round(lc.cost_sum * rl.quantity::numeric / sll.quantity)::bigint as cost_minor
    from rt
    join public.return_lines rl on rl.establishment_id = p_establishment and rl.return_id = rt.id
    join public.return_decisions dd on dd.establishment_id = p_establishment and dd.return_line_id = rl.id and dd.decision = 'restock'
    join public.sale_lines sll on sll.establishment_id = p_establishment and sll.sale_id = rl.sale_id and sll.line_no = rl.line_no
    join lc on lc.sale_id = rl.sale_id and lc.line_no = rl.line_no),
  ex as (
    select e.spent_on as d, e.category, e.currency, e.amount_minor from public.expenses e
    where e.establishment_id = p_establishment and e.spent_on between p_from and p_to
      and not exists (select 1 from public.expense_voids v where v.establishment_id = e.establishment_id and v.expense_id = e.id)),
  days as (select d::date as d from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d),
  sd as (select d, count(*)::int as n, sum(total_minor - tax_minor)::bigint as rev from sl group by d),
  rd as (select d, sum(round(refund_minor * (total_minor - tax_minor)::numeric / nullif(total_minor, 0)))::bigint as ref from rt group by d),
  cd as (select d, sum(v)::bigint as cogs from (
      select d, private.to_htg(p_establishment, currency, cost_minor) as v from sc where cost_minor is not null
      union all select d, -private.to_htg(p_establishment, currency, cost_minor) from rc) q group by d),
  ed as (select d, sum(private.to_htg(p_establishment, currency, amount_minor))::bigint as exp from ex group by d),
  daily as (
    select days.d, coalesce(sd.n, 0) as n, coalesce(sd.rev, 0) as rev, coalesce(rd.ref, 0) as ref, coalesce(cd.cogs, 0) as cogs, coalesce(ed.exp, 0) as exp
    from days left join sd using (d) left join rd using (d) left join cd using (d) left join ed using (d))
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'estimate', true,
    'sales_count', (select coalesce(sum(n), 0) from daily),
    'sales_minor', (select coalesce(sum(rev), 0) from daily),
    'refunds_minor', (select coalesce(sum(ref), 0) from daily),
    'cogs_minor', (select coalesce(sum(cogs), 0) from daily),
    'expenses_minor', (select coalesce(sum(exp), 0) from daily),
    'gross_profit_minor', (select coalesce(sum(rev - ref - cogs), 0) from daily),
    'net_minor', (select coalesce(sum(rev - ref - cogs - exp), 0) from daily),
    'discount_minor', (select coalesce(sum(discount_minor), 0) from sl),
    'tax_minor', (select coalesce(sum(tax_minor), 0) from sl),
    'credit_minor', (select coalesce(sum(credit_minor), 0) from sl),
    'unknown_cost_lines', (select count(*)::int from public.sale_costs c join sl on sl.id = c.sale_id where c.establishment_id = p_establishment and c.cost_minor is null),
    'unconverted', jsonb_build_object(
      'cogs', coalesce((select jsonb_object_agg(currency::text, v) from (select currency, sum(cost_minor)::bigint v from sc where cost_minor is not null and private.to_htg(p_establishment, currency, cost_minor) is null group by currency) q), '{}'::jsonb),
      'expenses', coalesce((select jsonb_object_agg(currency::text, v) from (select currency, sum(amount_minor)::bigint v from ex where private.to_htg(p_establishment, currency, amount_minor) is null group by currency) q), '{}'::jsonb)),
    'expenses_by_category', coalesce((select jsonb_object_agg(category, v) from (select category, sum(private.to_htg(p_establishment, currency, amount_minor))::bigint v from ex group by category having sum(private.to_htg(p_establishment, currency, amount_minor)) is not null) q), '{}'::jsonb),
    'collected', coalesce((select jsonb_object_agg(method, v) from (
        select m.method, sum(m.htg_minor)::bigint v from public.money_moves m
        where m.establishment_id = p_establishment and (m.created_at at time zone tz)::date between p_from and p_to group by m.method) q), '{}'::jsonb),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'count', n, 'sales_minor', rev, 'refunds_minor', ref, 'cogs_minor', cogs, 'expenses_minor', exp) order by d) from daily), '[]'::jsonb)
  ) into res;
  return res;
end $$;
revoke all on function private.finance_figures(uuid, date, date) from public;
create or replace function public.finance_report(p_establishment uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_fin_read(p_establishment);
  return private.finance_figures(p_establishment, p_from, p_to);
end $$;

create table if not exists public.ai_clients (
  id text primary key, name text not null check (char_length(name) between 1 and 60), redirect_uris text[] not null check (cardinality(redirect_uris) between 1 and 10), created_at timestamptz not null default now());
create table if not exists public.ai_connections (
  id uuid primary key default gen_random_uuid(), establishment_id uuid not null references public.establishments(id) on delete cascade, client_id text not null references public.ai_clients(id),
  scopes text[] not null check (cardinality(scopes) > 0 and scopes <@ array['figures','stock']), created_by uuid not null references auth.users(id) on delete cascade, created_at timestamptz not null default now(), revoked_at timestamptz, last_used_at timestamptz,
  refresh_hash text unique, refresh_until timestamptz not null default now() + interval '1 hour', day date not null default current_date, day_hits integer not null default 0);
create index if not exists ai_connections_est on public.ai_connections (establishment_id); create index if not exists ai_connections_by on public.ai_connections (created_by); create index if not exists ai_connections_client on public.ai_connections (client_id);
create table if not exists public.ai_requests (
  id uuid primary key default gen_random_uuid(), client_id text not null references public.ai_clients(id) on delete cascade, redirect_uri text not null, state text, challenge text not null, door boolean not null default false,
  code_hash text unique, connection_id uuid references public.ai_connections(id) on delete cascade, used_at timestamptz, expires_at timestamptz not null default now() + interval '10 minutes');
create index if not exists ai_requests_client on public.ai_requests (client_id); create index if not exists ai_requests_con on public.ai_requests (connection_id);
create table if not exists public.ai_refresh (hash text primary key, connection_id uuid not null references public.ai_connections(id) on delete cascade, parent text, used_at timestamptz, created_at timestamptz not null default now());
create index if not exists ai_refresh_con on public.ai_refresh (connection_id); create index if not exists ai_refresh_parent on public.ai_refresh (parent);
create table if not exists public.ai_tokens (hash text primary key check (hash ~ '^[0-9a-f]{64}$'), connection_id uuid not null references public.ai_connections(id) on delete cascade, created_at timestamptz not null default now(), expires_at timestamptz not null, last_used_at timestamptz);
create index if not exists ai_tokens_con on public.ai_tokens (connection_id);
create table if not exists public.ai_rate (key text not null, minute timestamptz not null, hits integer not null default 1, primary key (key, minute));
do $$ declare t text; begin foreach t in array array['ai_clients','ai_connections','ai_requests','ai_refresh','ai_tokens','ai_rate'] loop
  execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from public, anon, authenticated', t); end loop; end $$;   -- no policy: only the functions below

create or replace function private.ai_rate(p_key text, p_max integer, p_who text) returns void
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  insert into public.ai_rate as r (key, minute) values (p_key || ':' || p_who, date_trunc('minute', now())) on conflict (key, minute) do update set hits = r.hits + 1 returning hits into n;
  if random() < 0.02 then delete from public.ai_rate where minute < now() - interval '1 hour'; end if;
  if n > p_max then raise exception 'rate_limited'; end if;
end $$;

create or replace function public.oauth_uri_ok(p text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(length(p) <= 500 and p !~ '[[:space:]#@\\]' and (p ~ '^https://[a-z0-9.-]+\.[a-z]{2,}(:[0-9]{1,5})?(/|$)' or p ~ '^http://(localhost|127\.0\.0\.1)(:[0-9]{1,5})?(/|$)'), false) $$;

create or replace function public.oauth_register(p_name text, p_uris text[], p_ip text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v text := 'bnc_' || encode(gen_random_bytes(16), 'hex'); u text;
begin
  perform private.ai_rate('oauth-register', 10, coalesce(p_ip, '?')); perform private.ai_rate('oauth-register-all', 200, 'all');
  if p_uris is null or cardinality(p_uris) not between 1 and 10 then raise exception 'invalid_redirect_uri'; end if;
  foreach u in array p_uris loop if not public.oauth_uri_ok(u) then raise exception 'invalid_redirect_uri'; end if; end loop;
  if random() < 0.05 then
    delete from public.ai_requests where expires_at < now() - interval '1 day';
    delete from public.ai_clients c where c.created_at < now() - interval '30 days' and not exists (select 1 from public.ai_connections x where x.client_id = c.id);
  end if;
  insert into public.ai_clients (id, name, redirect_uris) values (v, coalesce(nullif(left(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]<>]', '', 'g')), 60), ''), 'IA'), p_uris);
  return v;
end $$;

create or replace function public.oauth_request(p_client text, p_uri text, p_state text, p_challenge text, p_ip text, p_door boolean default false) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; c public.ai_clients;
begin
  perform private.ai_rate('oauth-request', 30, coalesce(p_ip, '?'));
  select * into c from public.ai_clients where id = p_client; if not found then raise exception 'invalid_client'; end if;
  -- a program on the user's computer may use any port (RFC 8252)
  if not public.oauth_uri_ok(p_uri) or not (p_uri = any(c.redirect_uris) or (p_uri ~ '^http://(localhost|127\.0\.0\.1)' and exists (select 1 from unnest(c.redirect_uris) r where r ~ '^http://(localhost|127\.0\.0\.1)' and regexp_replace(r, '^(http://[^/:]+)(:[0-9]+)?', '\1') = regexp_replace(p_uri, '^(http://[^/:]+)(:[0-9]+)?', '\1')))) then raise exception 'invalid_redirect_uri'; end if;
  if p_challenge is null or p_challenge !~ '^[A-Za-z0-9_-]{43}$' or length(coalesce(p_state, '')) > 1000 then raise exception 'invalid_request'; end if;
  insert into public.ai_requests (client_id, redirect_uri, state, challenge, door) values (p_client, p_uri, p_state, p_challenge, coalesce(p_door, false)) returning id into v; return v;
end $$;

create or replace function public.oauth_token(p_kind text, p_client text, p_hash text, p_uri text, p_challenge text, p_access text, p_refresh text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q public.ai_requests; c public.ai_connections; r public.ai_refresh;
begin
  if p_access !~ '^[0-9a-f]{64}$' or p_refresh !~ '^[0-9a-f]{64}$' then raise exception 'invalid_input'; end if;
  if p_kind = 'code' then
    select * into q from public.ai_requests where code_hash = p_hash and client_id = p_client for update;
    if not found then return null; end if;
    if q.used_at is not null then update public.ai_connections set revoked_at = coalesce(revoked_at, now()) where id = q.connection_id; return null; end if;
    if q.expires_at < now() or q.redirect_uri is distinct from p_uri or q.challenge is distinct from p_challenge then return null; end if;
    update public.ai_requests set used_at = now() where id = q.id;
    select * into c from public.ai_connections where id = q.connection_id and revoked_at is null for update;
  else
    select x.* into c from public.ai_connections x join public.ai_refresh f on f.connection_id = x.id where f.hash = p_hash and x.client_id = p_client and x.revoked_at is null and x.refresh_until > now() for update of x;
    if c.id is null then return null; end if;
    select * into r from public.ai_refresh where hash = p_hash;
    if r.used_at < now() - interval '2 minutes' and (exists (select 1 from public.ai_refresh where parent = p_hash and used_at is not null)
         or exists (select 1 from public.ai_tokens where connection_id = c.id and created_at >= r.used_at and last_used_at is not null)) then
      update public.ai_connections set revoked_at = now() where id = c.id; return null;
    end if;
    update public.ai_refresh set used_at = coalesce(used_at, now()) where hash = p_hash;
  end if;
  if c.id is null then return null; end if;
  insert into public.ai_refresh (hash, connection_id, parent) values (p_refresh, c.id, case when p_kind = 'code' then null else p_hash end);
  update public.ai_connections set refresh_hash = p_refresh, refresh_until = now() + interval '180 days' where id = c.id;
  delete from public.ai_refresh where connection_id = c.id and created_at < now() - interval '200 days';
  delete from public.ai_tokens where connection_id = c.id and expires_at < now() - interval '30 days';
  insert into public.ai_tokens (connection_id, hash, expires_at) values (c.id, p_access, now() + interval '8 hours');
  return jsonb_build_object('expires_in', 28800, 'scope', array_to_string(c.scopes, ' '));
end $$;

-- the owner only, with the second step when it is on
create or replace function private.ai_boss(p_establishment uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.session_ok() or not exists (select 1 from public.memberships m where m.establishment_id = p_establishment and m.user_id = (select auth.uid()) and m.role = 'owner' and m.is_active) then raise exception 'BN:forbidden' using errcode = '42501'; end if;
end $$;

create or replace function public.ai_request_get(p_establishment uuid, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform private.ai_boss(p_establishment);
  select jsonb_build_object('name', c.name, 'host', substring(q.redirect_uri from '^https?://([^/]+)')) into r from public.ai_requests q join public.ai_clients c on c.id = q.client_id where q.id = p_id and q.code_hash is null and q.expires_at > now();
  if r is null then raise exception 'BN:ai_old'; end if; return r;
end $$;

create or replace function public.ai_approve(p_establishment uuid, p_id uuid, p_scopes text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q public.ai_requests; v_con uuid; v_code text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  perform private.ai_boss(p_establishment);
  perform 1 from public.establishments where id = p_establishment and verification <> 'suspended' for update; if not found then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  if p_scopes is null or cardinality(p_scopes) = 0 or array_position(p_scopes, null) is not null or not p_scopes <@ array['figures','stock'] then raise exception 'BN:ai_pick'; end if;
  select * into q from public.ai_requests where id = p_id and code_hash is null and expires_at > now() for update; if not found then raise exception 'BN:ai_old'; end if;
  if (select count(*) from public.ai_connections where establishment_id = p_establishment and revoked_at is null and refresh_until > now()) >= 5 then raise exception 'BN:ai_limit'; end if;
  insert into public.ai_connections (establishment_id, client_id, scopes, created_by) values (p_establishment, q.client_id, array(select distinct unnest(p_scopes) order by 1), (select auth.uid())) returning id into v_con;
  update public.ai_requests set code_hash = encode(extensions.digest(v_code, 'sha256'), 'hex'), connection_id = v_con, expires_at = now() + interval '5 minutes' where id = q.id;
  perform private.audit(p_establishment, 'ai.connect', 'ai_connection', v_con::text, jsonb_build_object('scopes', p_scopes));
  return jsonb_build_object('uri', q.redirect_uri, 'code', v_code, 'state', q.state, 'door', q.door);
end $$;

create or replace function public.ai_connection_list(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.ai_boss(p_establishment);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', c.name, 'scopes', x.scopes, 'last_used_at', x.last_used_at) order by x.created_at desc), '[]') from public.ai_connections x join public.ai_clients c on c.id = x.client_id where x.establishment_id = p_establishment and x.revoked_at is null and x.refresh_until > now());
end $$;

create or replace function public.ai_disconnect(p_establishment uuid, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.ai_boss(p_establishment);
  update public.ai_connections set revoked_at = now() where id = p_id and establishment_id = p_establishment and revoked_at is null; if not found then raise exception 'BN:ai_old'; end if;
  perform private.audit(p_establishment, 'ai.disconnect', 'ai_connection', p_id::text);
end $$;

-- centimes to gourdes, totals only
create or replace function private.ai_money(f jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('sales_count', f -> 'sales_count') || (select jsonb_object_agg(k, round((f ->> (k || '_minor'))::numeric / 100, 2)) from unnest(array['sales','refunds','expenses','gross_profit','net','credit']) k)
    || jsonb_build_object('received_by_method', (select coalesce(jsonb_object_agg(key, round(value::numeric / 100, 2)), '{}') from jsonb_each_text(f -> 'collected')));
$$;

-- The one reading door. The establishment comes from the token, never from the question. It closes by itself when the person who connected is no longer the owner.
-- A clinic's care is never read: only how many visits and appointments, never who, why, or how urgent.
create or replace function public.ai_read(p_hash text, p_ip text, p_what text, p_since date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.ai_connections; s public.establishments; v jsonb; f jsonb; d date := private.haiti_today(); d0 date; tz constant text := 'America/Port-au-Prince';
begin
  begin perform private.ai_rate('read-ip', 240, coalesce(p_ip, '?')); exception when others then return jsonb_build_object('status', 429, 'code', 'RATE_LIMITED'); end;
  select c.* into x from public.ai_connections c join public.ai_tokens k on k.connection_id = c.id where k.hash = p_hash and k.expires_at > now() and c.revoked_at is null and exists (select 1 from public.memberships m where m.establishment_id = c.establishment_id and m.user_id = c.created_by and m.role = 'owner' and m.is_active) for update of c;
  if x.id is null then return jsonb_build_object('status', 401, 'code', 'INVALID_KEY'); end if;
  update public.ai_tokens set last_used_at = now() where hash = p_hash;
  begin perform private.ai_rate('read', 60, x.id::text); exception when others then return jsonb_build_object('status', 429, 'code', 'RATE_LIMITED'); end;
  select * into s from public.establishments where id = x.establishment_id;
  if s.verification = 'suspended' then return jsonb_build_object('status', 403, 'code', 'CLOSED'); end if;
  if p_what = 'hello' then return jsonb_build_object('status', 200, 'data', jsonb_build_object('name', s.name)); end if;
  if p_what = 'stock' and not 'stock' = any(x.scopes) or p_what in ('summary','money') and not 'figures' = any(x.scopes) then return jsonb_build_object('status', 403, 'code', 'MISSING_RIGHT'); end if;
  if x.day = current_date and x.day_hits >= (case when (select e.status from private.entitlement(s.id) e) = 'read_only' then 20 else 2000 end) then return jsonb_build_object('status', 429, 'code', 'DAILY_LIMIT'); end if;
  update public.ai_connections set last_used_at = now(), day = current_date, day_hits = case when day = current_date then day_hits + 1 else 1 end where id = x.id;
  if p_what = 'summary' then
    v := jsonb_build_object('name', s.name, 'kind', s.kind, 'today', d, 'currency', 'HTG',
      'money', jsonb_build_object('today', private.ai_money(private.finance_figures(s.id, d, d)), 'last_7_days', private.ai_money(private.finance_figures(s.id, d - 6, d)), 'this_month', private.ai_money(private.finance_figures(s.id, date_trunc('month', d)::date, d))),
      'stock', (select jsonb_build_object('products', count(*), 'out', count(*) filter (where q <= 0), 'low', count(*) filter (where q > 0 and q <= min_stock)) from (select p.min_stock, coalesce((select sum(l.on_hand) from public.lots l where l.establishment_id = p.establishment_id and l.product_id = p.id), 0) q from public.products p where p.establishment_id = s.id and p.status = 'active') z)
        || (select jsonb_build_object('lots_expired', count(*) filter (where l.expiry_date < d), 'lots_expiring_90_days', count(*) filter (where l.expiry_date >= d and l.expiry_date <= d + 90)) from public.lots l where l.establishment_id = s.id and l.on_hand > 0));
    if s.kind <> 'pharmacy' then v := v || jsonb_build_object('visits', (select jsonb_build_object('today', count(*) filter (where visit_date = d), 'last_7_days', count(*) filter (where visit_date > d - 7), 'this_month', count(*) filter (where visit_date >= date_trunc('month', d)::date)) from public.visits where establishment_id = s.id and status <> 'cancelled' and visit_date between d - 40 and d),
      'appointments', (select jsonb_build_object('today', count(*) filter (where dd = d), 'next_7_days', count(*)) from (select (starts_at at time zone tz)::date dd from public.appointments where establishment_id = s.id and status in ('booked','arrived')) q where dd between d and d + 6)); end if;
  elsif p_what = 'money' then
    d0 := least(greatest(coalesce(p_since, date_trunc('month', d)::date), d - 366), d); f := private.finance_figures(s.id, d0, d);
    v := private.ai_money(f) || jsonb_build_object('from', d0, 'to', d, 'currency', 'HTG', 'products_without_known_cost', f -> 'unknown_cost_lines',
      'expenses_by_category', (select coalesce(jsonb_object_agg(key, round(value::numeric / 100, 2)), '{}') from jsonb_each_text(f -> 'expenses_by_category')),
      'by_month', (select coalesce(jsonb_agg(to_jsonb(q) order by q.month), '[]') from (select left(z.day, 7) as month, sum(z.count) as sales_count, round(sum(z.sales_minor) / 100.0, 2) as sales, round(sum(z.refunds_minor) / 100.0, 2) as refunds, round(sum(z.cogs_minor) / 100.0, 2) as cost_of_goods, round(sum(z.expenses_minor) / 100.0, 2) as expenses
        from jsonb_to_recordset(f -> 'daily') z(day text, count int, sales_minor bigint, refunds_minor bigint, cogs_minor bigint, expenses_minor bigint) group by 1) q));
  elsif p_what = 'stock' then
    -- controlled medicines stay out: a list of them with quantities is worth stealing
    select coalesce(jsonb_agg(to_jsonb(q)), '[]') into v from (select z.name, z.unit, z.on_hand, z.min_stock, case when z.on_hand <= 0 then 'out' when z.on_hand <= z.min_stock then 'low' else 'ok' end as level, z.expired, z.expiring_90_days, z.next_expiry from (
        select p.name, p.base_unit as unit, p.min_stock, coalesce(l.n, 0) as on_hand, coalesce(l.old, 0) as expired, coalesce(l.soon, 0) as expiring_90_days, l.nx as next_expiry from public.products p
        left join lateral (select sum(k.on_hand) n, sum(k.on_hand) filter (where k.expiry_date < d) old, sum(k.on_hand) filter (where k.expiry_date >= d and k.expiry_date <= d + 90) soon, min(k.expiry_date) filter (where k.expiry_date >= d) nx from public.lots k where k.establishment_id = p.establishment_id and k.product_id = p.id and k.on_hand > 0) l on true
        where p.establishment_id = s.id and p.status = 'active' and not p.is_regulated) z where z.on_hand <= z.min_stock or z.expired > 0 or z.expiring_90_days > 0 order by z.on_hand > 0, z.expired = 0, z.next_expiry nulls last, z.name limit 300) q;
  else return jsonb_build_object('status', 404, 'code', 'NOT_FOUND'); end if;
  return jsonb_build_object('status', 200, 'data', v);
end $$;

revoke all on function private.ai_rate(text, integer, text), private.ai_boss(uuid), private.ai_money(jsonb), private.finance_figures(uuid, date, date), public.oauth_uri_ok(text), public.oauth_register(text, text[], text), public.oauth_request(text, text, text, text, text, boolean), public.oauth_token(text, text, text, text, text, text, text), public.ai_read(text, text, text, date),
  public.ai_request_get(uuid, uuid), public.ai_approve(uuid, uuid, text[]), public.ai_connection_list(uuid), public.ai_disconnect(uuid, uuid) from public, anon, authenticated;
grant execute on function public.ai_request_get(uuid, uuid), public.ai_approve(uuid, uuid, text[]), public.ai_connection_list(uuid), public.ai_disconnect(uuid, uuid) to authenticated;
do $$ begin if exists (select 1 from pg_roles where rolname = 'service_role') then
  grant execute on function public.oauth_register(text, text[], text), public.oauth_request(text, text, text, text, text, boolean), public.oauth_token(text, text, text, text, text, text, text), public.ai_read(text, text, text, date) to service_role; end if; end $$;
