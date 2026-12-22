// Vitrin piblik ak demann randevou (0030): sa anon ka wè, sa li pa ka wè.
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
const A = (await as("alice", "select create_establishment('Famasi Alis', 1) id"))[0].id;
const anon = (sql, params) => as(null, sql, params, "anon");
const code = (p, c) => assert.rejects(p, (e) => e.code === c || new RegExp(c).test(e.message));
const P = { is_listed: true, takes_requests: true, lat: 18.54, lng: -72.33, phone: "3712 0000", about: "Famasi nan katye a", needs: ["medikaman"] };
const save = (who, x) => as(who, "select save_public_profile($1, $2)", [A, JSON.stringify(x)]);
const ask = (tel = "3712-1111", day = 1) => anon("select request_appointment($1, 'Jan Pyè', $2, (now() at time zone 'America/Port-au-Prince')::date + $3::int, 'medikaman')", [A, tel, day]);
const dir_ = async () => (await anon("select public_directory() d"))[0].d;

test("vitrin: responsab sèlman, epi verifye anvan li parèt", async () => {
  await code(save("bob", P), "42501"); await code(anon("select save_public_profile($1, '{}')", [A]), "42501");
  await save("alice", P); assert.deepEqual(await dir_(), []); await code(ask(), "not_available");
  await db.query("update public.establishments set verification = 'verified' where id = $1", [A]);
  const d = await dir_(); assert.equal(d.length, 1); assert.deepEqual(Object.keys(d[0]).sort(), ["a", "about", "book", "c", "h", "id", "k", "n", "o", "p", "s"]);
  await assert.rejects(save("alice", { ...P, needs: ["mirak"] })); await assert.rejects(save("alice", { ...P, lat: 200 }));
});
test("demann: limit, dat ak telefòn; anon pa wè lis la", async () => {
  await code(ask("12"), "invalid_input"); await code(ask("37121111", -1), "invalid_input"); await code(ask("37121111", 400), "invalid_input");
  for (let i = 0; i < 3; i++) await ask(); await code(ask(), "too_many");
  await code(anon("select * from appointment_requests"), "42501"); await code(as("alice", "select * from appointment_requests"), "42501");
  await code(anon("select appointment_requests_inbox($1)", [A]), "42501"); await code(as("bob", "select appointment_requests_inbox($1)", [A]), "42501");
  const l = (await as("alice", "select appointment_requests_inbox($1) l", [A]))[0].l; assert.equal(l.length, 3); assert.equal(l[0].phone, "37121111");
  await code(as("bob", "select answer_appointment_request($1, $2, true)", [A, l[0].id]), "42501");
  await as("alice", "select answer_appointment_request($1, $2, true)", [A, l[0].id]); await code(as("alice", "select answer_appointment_request($1, $2, true)", [A, l[0].id]), "not_found");
});
test("sispann oswa fèmen: li disparèt touswit", async () => {
  await save("alice", { ...P, is_listed: false }); assert.deepEqual(await dir_(), []); await code(ask("37129999"), "not_available"); await save("alice", P);
  await db.query("update public.establishments set verification = 'suspended' where id = $1", [A]); assert.deepEqual(await dir_(), []); await code(ask("37129999"), "not_available");
});
