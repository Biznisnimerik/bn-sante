import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
await db.exec(`create role anon nologin; create role authenticated nologin; create schema auth;
  create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;`);
await db.exec(await readFile(new URL('../setup.sql', import.meta.url), 'utf8'));
const U = {};
for (const n of ['admin', 'alice', 'bob', 'cash', 'cash2', 'mgr', 'phar', 'stk']) {
  U[n] = randomUUID(); await db.query('insert into auth.users values ($1,$2,now())', [U[n], `${n}@test.ht`]);
}
await db.query('insert into private.platform_admins values ($1)', [U.admin]);
async function as(who, sql, params = [], role = 'authenticated') {
  await db.query(`select set_config('test.uid', $1, false)`, [who ? U[who] : '']);
  await db.exec(`set role ${role}`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); }
}
const rpc = async (who, fn, ...args) =>
  (await as(who, `select ${fn}(${args.map((_, i) => `$${i + 1}`)}) r`, args.map((a) => (a && typeof a === 'object' ? JSON.stringify(a) : a))))[0].r;
const fails = (promise, pattern) => assert.rejects(promise, pattern);
const one = async (sql, p = []) => (await db.query(sql, p)).rows[0];
const city = (await one('select id from public.cities where not is_other limit 1')).id;
const A = await rpc('alice', 'create_establishment', 'Famasi A', city);
const B = await rpc('bob', 'create_establishment', 'Famasi B', city);
await as('admin', `select admin_record_payment($1,'plus','month',100000,'cash','INV-A')`, [A]);
await as('admin', `select admin_record_payment($1,'basic','month',50000,'cash','INV-B')`, [B]);
for (const [n, role] of [['cash', 'cashier'], ['cash2', 'cashier'], ['mgr', 'manager'], ['phar', 'pharmacist'], ['stk', 'stock']]) {
  const inv = await rpc('alice', 'invite_member', A, `${n}@test.ht`, role);
  await rpc(n, 'accept_invitation', inv);
}
const day = (n) => new Date(Date.now() - 5 * 36e5 + n * 864e5).toISOString().slice(0, 10);
const product = (name, price = 500) => ({ name, category: 'pain', base_unit: 'tablèt', currency: 'HTG', min_stock: 0,
  units: [{ level: 'base', factor: 1, price_minor: price }, { level: 'box', factor: 10, price_minor: price * 9 }] });
async function make(name, qty) {
  const id = await rpc('alice', 'save_product', A, product(name));
  await rpc('alice', 'stock_in', A, randomUUID(), { product_id: id, level: 'base', quantity: qty, lot_number: 'L1', expiry: day(300), cost_minor: 100 });
  return id;
}
const cart = (lines) => ({ lines: lines.map(([product_id, quantity, level = 'base']) => ({ product_id, quantity, level })) });
async function sell(c) {
  const q = await rpc('cash', 'quote_sale', A, c);
  return rpc('cash', 'create_sale', A, randomUUID(), { ...c, expected_total_minor: q.total_minor, payments: [{ method: 'cash', currency: 'HTG', amount_minor: q.total_minor }] });
}
const hist = (who = 'alice', ph = A, days = 90) => rpc(who, 'demand_history', ph, days);
const P = await make('Pwodwi P', 500);
const Q = await make('Pwodwi Q', 500);
await rpc('cash', 'open_cash', A, randomUUID(), { HTG: 100000 });

test('dwa ak plan: Basic pa gen aksè, moun deyò pa gen aksè, jou valab', async () => {
  await fails(hist('bob', B), /BN:plan_required/);
  await fails(hist('bob', A), /BN:forbidden/);
  await fails(hist('alice', A, 5), /BN:invalid_range/);
  await fails(hist('alice', A, 400), /BN:invalid_range/);
  await fails(as(null, `select demand_history($1, 90)`, [A], 'anon'), /permission denied|Ou dwe konekte|forbidden/i);
  for (const who of ['cash', 'stk', 'phar', 'mgr']) await hist(who);
});

test('vant konte an inite baz (bwat = 10), vant anile pa konte, retou make apa', async () => {
  const before = await hist();
  assert.deepEqual(before.products, []);
  assert.equal(before.first_sale_day, null);
  await sell(cart([[P, 3]]));
  const box = await sell(cart([[P, 2, 'box']]));       // 20 tablèt
  const voided = await sell(cart([[Q, 4]]));
  await rpc('alice', 'void_sale', A, randomUUID(), voided.sale_id, 'erè kès');
  const h = await hist();
  const p = h.products.find((x) => x.id === P);
  assert.deepEqual(p.daily, [[0, 23]]);
  assert.equal(p.returned, 0);
  assert.equal(h.products.find((x) => x.id === Q), undefined);
  assert.ok(h.first_sale_day);
  assert.equal(typeof h.today, 'string');
  assert.ok(box.sale_id);
});

test('kantite ki deja kòmande men poko resevwa parèt kòm "incoming"', async () => {
  const sup = randomUUID();
  await rpc('alice', 'save_supplier', A, { id: sup, name: 'Founisè Test' });
  const po = randomUUID();
  await rpc('alice', 'save_po', A, { id: po, supplier_id: sup, currency: 'HTG',
    lines: [{ product_id: P, level: 'box', quantity: 5, unit_cost_minor: 900 }] });
  assert.deepEqual((await hist()).incoming, []);          // brouyon pa konte
  await rpc('alice', 'order_po', A, po);
  assert.deepEqual((await hist()).incoming, [{ id: P, qty: 50 }]);
  await rpc('alice', 'cancel_po', A, po, 'tès');
  assert.deepEqual((await hist()).incoming, []);
});

test('izolasyon: famasi B pa wè done famasi A', async () => {
  await as('admin', `select admin_record_payment($1,'plus','month',100000,'cash','INV-B2')`, [B]);
  const h = await hist('bob', B);
  assert.deepEqual(h.products, []);
  assert.equal(h.first_sale_day, null);
});
