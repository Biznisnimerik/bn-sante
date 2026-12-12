// BN Enterprise link (0028): secret key, totals without patient data, controlled actions, effective suspension.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const U = { alice: '00000000-0000-4000-8000-000000000001', admin: '00000000-0000-4000-8000-000000000005' };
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
const KEY = 'bne_' + 'k'.repeat(60);
await db.query(`insert into bne.keys (key_hash) values (extensions.digest($1, 'sha256'))`, [KEY]);
const A = (await as('alice', `select create_establishment('Famasi Alis', 1) id`))[0].id;
const anon = (sql, params) => as(null, sql, params, 'anon');
const forbidden = (p) => assert.rejects(p, (e) => e.code === '42501');

test('san kle oswa ak move kle: refize', async () => {
  await forbidden(anon('select bne_stats(null)'));
  await forbidden(anon('select bne_stats($1)', ['bne_' + 'x'.repeat(60)]));
  await forbidden(as('alice', `select bne_businesses('kout')`));
  await assert.rejects(anon('select count(*) from bne.keys'));
});
test('ak kle a: total yo, san okenn done pasyan', async () => {
  const s = (await anon('select bne_stats($1) s', [KEY]))[0].s;
  assert.equal(s.businesses, 1);
  assert.ok('revenue_htg' in s && 'active_users' in s && s.by_kind.pharmacy === 1);
  const l = (await anon(`select bne_businesses($1, '', 10, 0) l`, [KEY]))[0].l;
  assert.equal(l.total, 1);
  assert.deepEqual(Object.keys(l.items[0]).sort(), ['created_at', 'id', 'kind', 'name', 'plan', 'plan_expires_at', 'status', 'trial_ends_at', 'tx_30d', 'verification']);
});
test('sispansyon an efikas: etablisman an pase an lekti sèlman, epi l tounen', async () => {
  assert.equal((await as('alice', 'select private.can_write($1) w', [A]))[0].w, true);
  await assert.rejects(anon(`select bne_action($1, 'suspend', $2, '{}', null, null)`, [KEY, A]), /invalid_input/);
  const r = (await anon(`select bne_action($1, 'suspend', $2, '{}', 'Remyson', 'R-2026-001') r`, [KEY, A]))[0].r;
  assert.equal(r.status, 'suspended');
  assert.equal((await as('alice', 'select private.can_write($1) w', [A]))[0].w, false);
  const j = (await db.query(`select details from public.platform_audit where action = 'bne.suspend' and establishment_id = $1`, [A])).rows;
  assert.equal(j.length, 1); assert.equal(j[0].details.ref, 'R-2026-001'); assert.equal(j[0].details.by, 'Remyson');
  await anon(`select bne_action($1, 'unsuspend', $2, '{}', 'Remyson', 'PREZIDAN')`, [KEY, A]);
  assert.equal((await as('alice', 'select private.can_write($1) w', [A]))[0].w, true);
});
test('pwolonje esè, mesaj, epi sa ki pa valab', async () => {
  const before = (await db.query('select trial_ends_at t from public.establishments where id = $1', [A])).rows[0].t;
  await anon(`select bne_action($1, 'extend_trial', $2, '{"days":15}', 'Remyson', 'PREZIDAN')`, [KEY, A]);
  const after = (await db.query('select trial_ends_at t from public.establishments where id = $1', [A])).rows[0].t;
  assert.ok((after - before) / 864e5 > 14.9);
  await anon(`select bne_action($1, 'message', $2, '{"text":"Bonjou"}', 'Remyson', 'PREZIDAN')`, [KEY, A]);
  assert.equal((await db.query('select admin_banner b from public.establishments where id = $1', [A])).rows[0].b, 'Bonjou');
  await assert.rejects(anon(`select bne_action($1, 'extend_trial', $2, '{"days":500}', 'Remyson', 'PREZIDAN')`, [KEY, A]), /invalid_input/);
  await assert.rejects(anon(`select bne_action($1, 'drop', $2, '{}', 'Remyson', 'PREZIDAN')`, [KEY, A]), /invalid_input/);
  await assert.rejects(anon(`select bne_action($1, 'suspend', '00000000-0000-0000-0000-0000000000ff', '{}', 'Remyson', 'PREZIDAN')`, [KEY]), /not_found/);
});
test('pwolonje yon plan ki peye: jou kado ak referans BNE-', async () => {
  await as('admin', `select admin_record_payment($1,'basic','month',50000,'cash','PAY-1')`, [A]);
  await anon(`select bne_action($1, 'extend_trial', $2, '{"days":10}', 'Remyson', 'PREZIDAN')`, [KEY, A]);
  const g = (await db.query(`select method, amount_minor from public.subscription_payments where establishment_id = $1 and reference like 'BNE-%'`, [A])).rows;
  assert.equal(g.length, 1); assert.equal(g[0].method, 'gift'); assert.equal(Number(g[0].amount_minor), 0);
  const s = (await anon('select bne_stats($1) s', [KEY]))[0].s;
  assert.equal(s.paying, 1); assert.equal(s.revenue_htg, 500);
});
