// Transfè stock ant sikisal (0031): dwa, stock ki pa pèdi, doub klik.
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
const A = await est('alice', 'Famasi Alis'), B = await est('alice', 'Famasi Alis Delma'), C = await est('bob', 'Famasi Bòb');
await db.query("update public.establishments set trial_ends_at = now() + interval '9 days'");
const op = () => crypto.randomUUID(), today = "((now() at time zone 'America/Port-au-Prince')::date + 200)::text";
const pid = (await as('alice', 'select save_product($1, $2) id', [A, JSON.stringify({ name: 'Paracetamol', base_unit: 'tablèt', units: [{ level: 'base', factor: 1, price_minor: 500, barcode: 'PARA1' }, { level: 'box', factor: 100, price_minor: 40000 }] })]))[0].id;
await as('alice', `select stock_in($1, $2, jsonb_build_object('product_id', $3::text, 'level', 'base', 'quantity', 100, 'lot_number', 'L1', 'expiry', ${today}, 'cost_minor', 20000))`, [A, op(), pid]);
const lot = (await db.query('select id from public.lots where establishment_id = $1', [A])).rows[0].id;
const stock = async (e) => Number((await db.query('select coalesce(sum(on_hand),0) n from public.lots where establishment_id = $1', [e])).rows[0].n);
const send = (who, from, to, q, o = op()) => as(who, 'select send_transfer($1, $2, $3, $4, $5, null) r', [from, o, to, lot, q]).then((r) => r[0].r.transfer_id);
const close = (fn, who, e, t, o = op()) => as(who, `select ${fn}($1, $2, $3) r`, [e, o, t]);
const snap = async (who, e) => (await as(who, 'select transfers_snapshot($1) s', [e]))[0].s;

test('dwa: menm pwopriyetè sèlman, anon ak lòt moun pa wè anyen', async () => {
  await code(send('alice', A, C, 5), '42501'); await code(send('bob', A, C, 5), '42501'); await code(send('alice', A, A, 5), '42501');
  await code(as(null, 'select transfers_snapshot($1)', [A], 'anon'), '42501'); await code(snap('bob', A), '42501');
  await code(as('alice', 'select * from public.stock_transfers'), '42501');
  assert.deepEqual((await snap('alice', A)).places.map((x) => x.id), [B]); assert.deepEqual((await snap('bob', C)).places, []);
});
test('voye, resevwa: total la pa chanje, pwodwi a kreye ak pri acha l, doub klik pa double', async () => {
  await assert.rejects(send('alice', A, B, 101)); assert.equal(await stock(A), 100); await code(send('alice', A, B, 0), 'invalid_quantity');
  const o = op(), t = await send('alice', A, B, 30, o); assert.equal(await send('alice', A, B, 30, o), t); assert.equal(await stock(A), 70); assert.equal(await stock(B), 0);
  assert.equal((await snap('alice', B)).transfers[0].outgoing, false);
  await code(close('receive_transfer', 'bob', C, t), 'not_found'); await code(close('receive_transfer', 'alice', A, t), 'not_found');
  const o2 = op(); await close('receive_transfer', 'alice', B, t, o2); await close('receive_transfer', 'alice', B, t, o2); assert.equal(await stock(B), 30);
  await code(close('receive_transfer', 'alice', B, t), 'stale'); await code(close('cancel_transfer', 'alice', A, t), 'stale');
  const c = (await db.query('select cost_minor, quantity from public.stock_receipt_costs where establishment_id = $1', [B])).rows[0]; assert.equal(Number(c.cost_minor), 6000); assert.equal(Number(c.quantity), 30);
  await close('receive_transfer', 'alice', B, await send('alice', A, B, 10)); assert.equal(await stock(B), 40);
  assert.equal((await db.query('select count(*)::int n from public.products where establishment_id = $1', [B])).rows[0].n, 1);
});
test('anile: stock la tounen, lòt kote a pa ka resevwa l ankò', async () => {
  const t = await send('alice', A, B, 20); assert.equal(await stock(A), 40); await code(close('cancel_transfer', 'alice', B, t), 'not_found');
  await close('cancel_transfer', 'alice', A, t); assert.equal(await stock(A), 60); await code(close('receive_transfer', 'alice', B, t), 'stale');
});
