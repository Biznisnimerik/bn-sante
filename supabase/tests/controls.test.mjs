// Kontwòl (0033): dwa, limit, istwa tanperati, lisans.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const U = { alice: '00000000-0000-4000-8000-000000000001', bob: '00000000-0000-4000-8000-000000000002', admin: '00000000-0000-4000-8000-000000000005' };
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema extensions; create extension pgcrypto schema extensions;
  create schema auth; create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal', 'aal2') $$;
  create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null, status text not null);
  grant usage on schema auth, public to anon, authenticated; grant execute on function auth.uid(), auth.jwt() to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;`);
const dir = new URL('../migrations/', import.meta.url);
for (const f of (await readdir(dir)).filter((x) => x.endsWith('.sql')).sort()) await db.exec(await readFile(new URL(f, dir), 'utf8'));
for (const [n, id] of Object.entries(U)) await db.query('insert into auth.users values ($1, $2, now())', [id, `${n}@test.ht`]);
await db.query('insert into private.platform_admins values ($1)', [U.admin]);

async function as(user, sql, params = [], role = 'authenticated') {
  await db.query(`select set_config('test.uid', $1, false)`, [user ? U[user] : '']);
  await db.exec(`set role ${role}`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); }
}
const est = async (who, n) => (await as(who, 'select create_establishment($1, 1) id', [n]))[0].id;
const code = (p, c) => assert.rejects(p, (e) => e.code === c || new RegExp(c).test(e.message));
const A = await est('alice', 'Famasi Alis'), C = await est('bob', 'Famasi Bòb');
await db.query("update public.establishments set trial_ends_at = now() + interval '9 days'");
const snap = async (w, e) => (await as(w, 'select controls_snapshot($1) s', [e]))[0].s;
const save = async (w, e, k, p) => (await as(w, 'select save_control($1, $2, $3) id', [e, k, JSON.stringify(p)]))[0].id;
const read = (w, e, pt, v, op = crypto.randomUUID(), at = null) => as(w, 'select add_cold_reading($1, $2, $3, $4, null, $5)', [e, op, pt, v, at]);

test('frijidè: limit kopye, doub klik yon sèl liy, lòt etablisman pa ka touche', async () => {
  const p = await save('alice', A, 'point', { name: 'Frijidè 1', min_c: 2, max_c: 8 }), op = crypto.randomUUID();
  await read('alice', A, p, 9.5, op); await read('alice', A, p, 9.5, op);
  await save('alice', A, 'point', { id: p, name: 'Frijidè 1', min_c: 2, max_c: 10 });
  const s = await snap('alice', A);
  assert.equal(s.readings.length, 1); assert.equal(Number(s.readings[0].max_c), 8); assert.equal(Number(s.points[0].max_c), 10);
  await code(read('bob', A, p, 5), '42501'); await code(read('bob', C, p, 5), 'P0002'); await code(snap('bob', A), '42501');
  await code(save('bob', C, 'point', { id: p, name: 'x', min_c: 1, max_c: 2 }), 'P0002');
  await code(save('alice', A, 'point', { name: 'x', min_c: 8, max_c: 2 }), '23514');
  await code(as(null, 'select controls_snapshot($1)', [A], 'anon'), '42501'); await code(as('alice', 'select * from cold_readings'), '42501');
});
test('san entènèt: vrè lè a rete, lè ki pa posib refize', async () => {
  const p = await save('alice', A, 'point', { name: 'Chanm', min_c: 10, max_c: 25 }), at = (h) => new Date(Date.now() + h * 36e5).toISOString(), t = at(-5);
  await read('alice', A, p, 20, crypto.randomUUID(), t);
  assert.equal(new Date((await snap('alice', A)).readings.find((r) => r.point_id === p).read_at).toISOString(), t);
  await code(read('alice', A, p, 20, crypto.randomUUID(), at(2)), '22023'); await code(read('alice', A, p, 20, crypto.randomUUID(), at(-24 * 31)), '22023');
  await save('alice', A, 'point', { id: p, remove: true });
  await read('alice', A, p, 21, crypto.randomUUID(), at(-1)); await code(read('alice', A, p, 21), 'P0002');
});
test('lisans: ajoute, renouvle, retire', async () => {
  const id = await save('alice', A, 'licence', { name: 'Lisans egzanp', number: '', expires_on: '2027-01-10', remind_days: 60 });
  await save('alice', A, 'licence', { id, name: 'Lisans egzanp', number: 'A1', expires_on: '2028-01-10', remind_days: 30 });
  assert.deepEqual((await snap('alice', A)).licences.map((l) => [l.number, l.expires_on, l.remind_days]), [['A1', '2028-01-10', 30]]);
  await save('alice', A, 'licence', { id, remove: true });
  assert.deepEqual((await snap('alice', A)).licences, []);
});
test('non pou enprime: chak moun mete pa l, lòt etablisman pa wè l', async () => {
  const K = (await as('alice', "select create_establishment('Klinik Alis', 1, null, 'clinic') id"))[0].id;
  await db.query("update public.establishments set trial_ends_at = now() + interval '9 days' where id = $1", [K]);
  await as('alice', 'select set_my_print_name($1, $2)', [K, ' Dr Alis Egzanp ']);
  assert.deepEqual((await as('alice', 'select print_names($1) n', [K]))[0].n, { 'alice@test.ht': 'Dr Alis Egzanp' });
  await code(as('bob', 'select print_names($1)', [K]), '42501'); await code(as('bob', "select set_my_print_name($1, 'Dr Bob')", [K]), '42501');
  await code(as('alice', "select set_my_print_name($1, ' ')", [K]), '23514'); await code(as(null, 'select print_names($1)', [K], 'anon'), '42501');
  await code(as('alice', 'select * from public.print_names'), '42501');
});
