// AI connector (0048): the owner only, sums only, no patient can ever come out, one establishment never sees another.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const U = { own: '00000000-0000-4000-8000-000000000001', own2: '00000000-0000-4000-8000-000000000002', cash: '00000000-0000-4000-8000-000000000003', other: '00000000-0000-4000-8000-000000000004' };
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema extensions; create extension pgcrypto schema extensions;
  create schema auth; create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal', coalesce(nullif(current_setting('test.aal', true), ''), 'aal2')) $$;
  create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null, status text not null);
  grant usage on schema auth, public to anon, authenticated; grant execute on function auth.uid(), auth.jwt() to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;`);
const dir = new URL('../migrations/', import.meta.url);
for (const f of (await readdir(dir)).filter((x) => x.endsWith('.sql')).sort()) await db.exec(await readFile(new URL(f, dir), 'utf8'));
for (const [n, id] of Object.entries(U)) await db.query('insert into auth.users values ($1, $2, now())', [id, `${n}@test.ht`]);

const q = async (s, p) => (await db.query(s, p)).rows, ok = assert.ok, same = assert.deepEqual;
const as = async (u, fn, aal = '') => { await db.query("select set_config('test.uid', $1, false), set_config('test.aal', $2, false)", [u ? U[u] : '', aal]); await db.exec(u ? 'set role authenticated' : 'set role anon'); try { return await fn(); } finally { await db.exec('reset role'); await db.query("select set_config('test.uid', '', false), set_config('test.aal', '', false)"); } };
const err = async (fn) => { try { await fn(); return ''; } catch (e) { return e.message; } };
const src = await build({ entryPoints: [new URL('../functions/ia/handler.ts', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'warning' });
const { handle } = await import('data:text/javascript;base64,' + Buffer.from(src.outputFiles[0].contents).toString('base64'));
const city = (await q('select id from public.cities limit 1'))[0].id, D = "private.haiti_today()";
const est = async (n, kind, u) => { const id = (await q("insert into public.establishments (name, city_id, kind, created_by, trial_ends_at, verification) values ($1, $2, $3, $4, now() + interval '9 days', 'verified') returning id", [n, city, kind, U[u]]))[0].id; await q("insert into public.memberships (establishment_id, user_id, role) values ($1, $2, 'owner') on conflict do nothing", [id, U[u]]); return id; };
const A = await est('Klinik Espwa', 'clinic', 'own'), B = await est('Famasi Lavalè', 'pharmacy', 'other');
await db.exec('set session_replication_role = replica');   // seed rows directly: the app's own rules are tested elsewhere
await q("insert into public.memberships (establishment_id, user_id, role) values ($1, $2, 'cashier'), ($1, $3, 'owner')", [A, U.cash, U.own2]);
for (const [E, by, name] of [[A, 'own', 'Parasetamòl'], [B, 'other', 'Sekrè B']]) {
  const se = (await q('select gen_random_uuid() id'))[0].id, sale = async (n, total, ago) => (await q("insert into public.sales (establishment_id, receipt_no, session_id, cashier_id, subtotal_minor, discount_bp, discount_minor, tax_minor, tax_included, total_minor, paid_minor, credit_minor, change_minor, created_at) values ($1, $2, $3, $4, $5, 0, 0, 0, true, $5, $5, 0, 0, now() - $6 * interval '1 day') returning id", [E, n, se, U[by], total, ago]))[0].id;
  await sale(1, 150050, 0); const no = await sale(2, 99900, 0); await sale(3, 20000, 70);
  await q("insert into public.sale_voids (establishment_id, sale_id, reason, voided_by) values ($1, $2, 'erè', $3)", [E, no, U[by]]);
  await q(`insert into public.expenses (establishment_id, id, no, category, amount_minor, currency, spent_on, actor_id) values ($1, gen_random_uuid(), 1, 'rent', 50000, 'HTG', ${D}, $2)`, [E, U[by]]);
  const prod = async (n, min, reg) => (await q('insert into public.products (establishment_id, name, base_unit, min_stock, is_regulated) values ($1, $2, $3, $4, $5) returning id', [E, n, 'grenn', min, reg]))[0].id, lot = (p, n, days) => q(`insert into public.lots (establishment_id, product_id, lot_number, expiry_date, on_hand) values ($1, $2, 'L' || $3::int, ${D} + $3::int, $4)`, [E, p, days, n]);
  const low = await prod(name, 10, false); await lot(low, 4, 200); const fine = await prod('Vitamin C', 1, false); await lot(fine, 50, 400); const soon = await prod('Siwo', 1, false); await lot(soon, 9, 30); await lot(soon, 2, -3); await prod('Tramadòl', 5, true); await prod('Gan', 5, false);
}
const pt = (await q('select gen_random_uuid() id'))[0].id;
await q(`insert into public.visits (establishment_id, patient_id, visit_date, ticket_no, status, reason) values ($1, $2, ${D}, 1, 'waiting', 'VIH pozitif'), ($1, $2, ${D}, 2, 'cancelled', 'x'), ($1, $2, ${D} - 3, 1, 'done', 'gwosès')`, [A, pt]);
await q("insert into public.appointments (establishment_id, patient_id, starts_at, note) values ($1, $2, now(), 'Madan Pyè')", [A, pt]);
await db.exec('set session_replication_role = origin');
const rpc = async (fn, a) => { const k = Object.keys(a); return (await q(`select public.${fn}(${k.map((x, i) => x + ' => $' + (i + 1)).join(', ')}) r`, Object.values(a)))[0].r; };
const URL0 = 'https://x.supabase.co/functions/v1/ia/v1/', sha = (s) => createHash('sha256').update(s), V = 'v'.repeat(50), CB = 'https://claude.ai/cb';
let ip = 1; const call = (p, o = {}) => handle(new Request(URL0 + p, { redirect: 'manual', ...o, headers: { 'x-forwarded-for': '10.0.0.' + ip, ...o.headers } }), rpc);
const reg = await (await call('oauth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude', redirect_uris: [CB] }) })).json(); ok(reg.client_id, 'register');
const asked = async () => { const r = await call('oauth/authorize?' + new URLSearchParams({ client_id: reg.client_id, redirect_uri: CB, response_type: 'code', state: 's', code_challenge: sha(V).digest('base64url'), code_challenge_method: 'S256', resource: 'https://ia.biznimerik.com/mcp' })); return /konekte\/([0-9a-f-]{36})/.exec(r.headers.get('location') ?? '')?.[1]; };
const yes = (u, S, r, s) => as(u, async () => (await q('select public.ai_approve($1, $2, $3) r', [S, r, s]))[0].r);
const tok = async (o) => { const r = await call('oauth/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: reg.client_id, ...o }).toString() }); return { status: r.status, ...(await r.json()) }; };
const connect = async (u, S, s) => { const c = await yes(u, S, await asked(), s); ok(c.door === true, 'came through the door'); return tok({ grant_type: 'authorization_code', code: c.code, redirect_uri: CB, code_verifier: V }); };
const mcp = async (t, method, params) => { const r = await call('mcp', { method: 'POST', headers: { authorization: 'Bearer ' + t }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }); return { status: r.status, ...(await r.json()) }; };
const tool = async (t, name, args = {}) => { const r = await mcp(t, 'tools/call', { name, arguments: args }); return r.result ? { bad: r.result.isError, text: r.result.content[0].text, data: r.result.isError ? null : name === 'how_to_use_app' ? null : JSON.parse(r.result.content[0].text).data } : r; };

test('only the owner says yes, with the second step, for their own establishment', async () => {
  const R = await asked(); ok(R);
  for (const [u, S] of [['cash', A], ['other', A], ['own', B], [null, A]]) ok(/BN:forbidden|permission denied/.test(await err(() => yes(u, S, R, ['figures']))), String(u));
  for (const s of [[], ['patients'], ['figures', 'all'], null]) ok(/ai_pick/.test(await err(() => yes('own', A, R, s))));
  await q("insert into auth.mfa_factors (user_id, status) values ($1, 'verified')", [U.own2]);
  ok(/BN:forbidden/.test(await err(() => as('own2', () => q('select public.ai_approve($1,$2,$3)', [A, R, ['figures']]), 'aal1'))));
  for (const x of ['ai_clients', 'ai_connections', 'ai_requests', 'ai_refresh', 'ai_tokens', 'ai_rate']) for (const u of ['own', null]) ok(/permission denied/.test(await err(() => as(u, () => q('select 1 from public.' + x)))), x);
  for (const f of ["public.ai_read('x', null, 'summary')", "public.oauth_token('code','x','x','x','x','x','x')", "public.oauth_register('x', array['https://a.ht'], null)", `private.finance_figures('${A}', current_date, current_date)`]) for (const u of ['own', null]) ok(/permission denied/.test(await err(() => as(u, () => q('select ' + f)))), f);
});
test('right sums, and nothing about a patient', async () => {
  const F = await connect('own', A, ['figures']); ok(/^snt_live_[0-9a-f]{48}$/.test(F.access_token) && F.refresh_token.startsWith('snt_ref_'));
  const s = (await tool(F.access_token, 'business_summary')).data, m = (await tool(F.access_token, 'money_report')).data;
  same([s.name, s.money.today.sales, s.money.today.expenses, s.money.today.net, s.money.today.sales_count], ['Klinik Espwa', 1500.5, 500, 1000.5, 1]);
  same([s.stock.products, s.stock.out, s.stock.low, s.stock.lots_expired, s.stock.lots_expiring_90_days], [5, 2, 1, 1, 1]);
  same([s.visits.today, s.visits.last_7_days, s.appointments.today], [1, 2, 1]);
  same(m.expenses_by_category, { rent: 500 }); same(m.by_month.reduce((a, x) => a + x.sales, 0), 1500.5);
  const long = (await tool(F.access_token, 'money_report', { since: '2020-01-01' })).data; same(long.sales, 1700.5); ok(long.by_month.length >= 12);
  ok(!/VIH|gwos|Pyè|Parasetam|Tramad|cashier|patient|reason/i.test(JSON.stringify([s, m, long])));
  const no = await tool(F.access_token, 'list_stock_alerts'); ok(no.bad && !/Parasetam/.test(no.text), 'stock needs its own right');
  const P = await connect('own', A, ['figures', 'stock']), k = await tool(P.access_token, 'list_stock_alerts');
  same(k.data.map((x) => [x.name, x.level]), [['Gan', 'out'], ['Siwo', 'ok'], ['Parasetamòl', 'low']]); same([k.data[1].expired, k.data[1].expiring_90_days], [2, 9]); ok(!/Tramad|Sekrè/.test(k.text), 'no controlled medicine, no other pharmacy');
});
test('the screen report still gives the same figures and keeps its own lock', async () => {
  const r = await as('own', () => q(`select public.finance_report($1, ${D.replace('private.haiti_today()', "(now() at time zone 'America/Port-au-Prince')::date")}, (now() at time zone 'America/Port-au-Prince')::date) r`, [A])); same(r[0].r.sales_minor, 150050);
  for (const u of ['cash', 'other']) ok(/BN:forbidden/.test(await err(() => as(u, () => q('select public.finance_report($1, current_date, current_date)', [A])))));
});
test('strange calls, refresh, limits, and it stops when it must', async () => {
  const P = await connect('own', A, ['figures', 'stock']);
  for (const [n, a] of [['business_summary', { establishment: B }], ['money_report', { since: '2026-02-31' }], ['money_report', { since: "x' or 1=1" }], ['constructor', {}], ['list_patients', {}], ['how_to_use_app', { topic: '__proto__' }]]) { const r = await mcp(P.access_token, 'tools/call', { name: n, arguments: a }); same(r.error?.code, -32602, n); }
  const tools = (await mcp(P.access_token, 'tools/list')).result.tools; ok(tools.length === 4 && tools.every((x) => x.annotations.readOnlyHint));
  for (const t of ['', 'snt_live_' + 'a'.repeat(48), P.refresh_token]) same((await mcp(t, 'tools/list')).status, 401);
  const again = () => tok({ grant_type: 'refresh_token', refresh_token: P.refresh_token }), n1 = await again(), n2 = await again(); ok(n1.status === 200 && n2.status === 200, 'a refresh sent twice does not disconnect');
  await db.exec('set session_replication_role = replica'); await q("update public.establishments set verification = 'suspended' where id = $1", [A]); same((await mcp(n1.access_token, 'tools/list')).status, 403); await q("update public.establishments set verification = 'verified', trial_ends_at = now() - interval '1 day' where id = $1", [A]);
  await q('update public.ai_connections set day = current_date, day_hits = 20 where establishment_id = $1', [A]); ok(/daily limit/i.test((await tool(n1.access_token, 'business_summary')).text)); await q("update public.establishments set trial_ends_at = now() + interval '9 days' where id = $1", [A]); ok((await tool(n1.access_token, 'business_summary')).data);
  await q('delete from public.ai_rate'); let last; for (let i = 0; i < 62; i++) last = await mcp(n1.access_token, 'ping'); same(last.status, 429); await q('delete from public.ai_rate');
  const list = await as('own', async () => (await q('select public.ai_connection_list($1) r', [A]))[0].r); ok(list.length >= 1); ok(/BN:forbidden/.test(await err(() => as('other', () => q('select public.ai_disconnect($1,$2)', [A, list[0].id])))));
  await as('own', () => q('select public.ai_disconnect($1,$2)', [A, list[0].id])); same((await mcp(n1.access_token, 'tools/list')).status, 401); ok((await tok({ grant_type: 'refresh_token', refresh_token: n1.refresh_token })).status !== 200);
  const G = await connect('own2', A, ['stock']); ok((await tool(G.access_token, 'list_stock_alerts')).data); await q("update public.memberships set role = 'manager' where user_id = $1", [U.own2]); same((await mcp(G.access_token, 'tools/list')).status, 401, 'no longer the owner');
  await db.exec('set session_replication_role = origin'); ok((await q("select count(*)::int n from public.audit_log where action in ('ai.connect','ai.disconnect')"))[0].n >= 4);
});
test('the guide only names buttons that exist', async () => {
  const words = new Set(Object.values((await import('../../src/locales/ht.js')).default)), said = [...(await readFile(new URL('../functions/ia/guide.ts', import.meta.url), 'utf8')).matchAll(/«([^»]+)»/g)].map((m) => m[1]).filter((x) => x.trim());
  same(said.filter((x) => !words.has(x)), []);
});
