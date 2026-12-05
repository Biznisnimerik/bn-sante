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
const day = (n) => new Date(Date.now() - 5 * 36e5 + n * 864e5).toISOString().slice(0, 10);   // dat Ayiti (UTC-5)
const product = (name, price = 500, extra = {}) => ({ name, category: 'pain', base_unit: 'tablèt', currency: 'HTG', min_stock: 0,
  units: [{ level: 'base', factor: 1, price_minor: price }, { level: 'box', factor: 10, price_minor: price * 9 }], ...extra });
async function make(name, price, lots, extra, ph = A, owner = 'alice') {
  const id = await rpc(owner, 'save_product', ph, product(name, price, extra));
  for (const [num, qty, exp, cost] of lots) await rpc(owner, 'stock_in', ph, randomUUID(),
    { product_id: id, level: 'base', quantity: qty, lot_number: num, expiry: day(exp), ...(cost ? { cost_minor: cost } : {}) });
  return id;
}

const lots = async (pid) => Object.fromEntries((await db.query('select lot_number, on_hand::int from lots where product_id=$1', [pid])).rows.map((r) => [r.lot_number, r.on_hand]));
const cart = (lines, extra = {}) => ({ lines: lines.map(([product_id, quantity, level = 'base']) => ({ product_id, quantity, level })), ...extra });
const cashPay = (amount_minor, currency = 'HTG') => ({ method: 'cash', currency, amount_minor });
const quote = (who, c, ph = A) => rpc(who, 'quote_sale', ph, c);
// vant ak peman kach egzak pa defo
async function sell(who, c, { op = randomUUID(), payments, ph = A, total } = {}) {
  const t = total ?? (await quote(who, c, ph)).total_minor;
  const due = t - (c.credit_minor || 0);
  return rpc(who, 'create_sale', ph, op, { ...c, expected_total_minor: t, payments: payments ?? (due ? [cashPay(due)] : []) });
}
const snap = (who, ph = A) => rpc(who, 'sales_snapshot', ph);
const open = (who, HTG = 100000, ph = A) => rpc(who, 'open_cash', ph, randomUUID(), { HTG });
const X = await make('Pwodwi X', 500, [['X1', 100, 300, 20000]]);          // 200 pa inite
const Y = await make('Pwodwi san pri', 300, [['Y1', 10, 300]]);               // pa gen pri acha
const today = new Date(Date.now() - 5 * 36e5).toISOString().slice(0, 10);   // dat Ayiti apwoksimatif
const rep = (who, from = day(-1), to = day(1), ph = A) => rpc(who, 'finance_report', ph, from, to);
const exp = (extra = {}) => ({ category: 'rent', amount_minor: 1000, currency: 'HTG', spent_on: today, ...extra });
const addExp = (who, e = exp(), op = randomUUID(), ph = A) => rpc(who, 'add_expense', ph, op, e);

test('sèlman pwopriyetè ak manadjè wè rapò a ak antre depans', async () => {
  for (const who of ['cash', 'phar', 'stk']) {
    await fails(rep(who), /BN:forbidden/);
    await fails(addExp(who), /BN:forbidden/);
  }
  await rep('alice'); await rep('mgr');
  await fails(rep('bob'), /BN:forbidden/);
  await fails(rep('alice', day(5), day(1)), /BN:invalid_range/);
  await fails(rep('alice', day(-500), day(1)), /BN:invalid_range/);
  await fails(rpc('bob', 'list_expenses', A, day(-1), day(1)), /BN:forbidden/);
});

test('depans: validasyon, idanpotans, anile ak rezon, pa ka modifye', async () => {
  const fresh = (await rep('alice')).expenses_minor;
  await fails(addExp('alice', exp({ category: 'bonbon' })), /BN:invalid_category/);
  await fails(addExp('alice', exp({ amount_minor: 0 })), /BN:invalid_amount/);
  await fails(addExp('alice', exp({ amount_minor: '5' })), /BN:invalid_amount/);
  await fails(addExp('alice', exp({ currency: 'EUR' })), /BN:invalid_currency/);
  await fails(addExp('alice', exp({ spent_on: day(3) })), /BN:invalid_date/);
  await fails(addExp('alice', exp({ spent_on: day(-401) })), /BN:invalid_date/);
  const op = randomUUID(), a = await addExp('alice', exp(), op), b = await addExp('alice', exp(), op);
  assert.deepEqual(a, b);
  await fails(addExp('alice', exp({ amount_minor: 2 }), op), /BN:operation_conflict/);
  assert.equal((await rep('alice')).expenses_minor, fresh + 1000);
  await fails(rpc('mgr', 'void_expense', A, randomUUID(), a.id, 'x'), /BN:invalid_reason/);
  await rpc('mgr', 'void_expense', A, randomUUID(), a.id, 'Erè antre');
  await fails(rpc('mgr', 'void_expense', A, randomUUID(), a.id, 'Ankò yon fwa'), /BN:already_voided/);
  await fails(rpc('mgr', 'void_expense', A, randomUUID(), randomUUID(), 'Pa egziste'), /BN:not_found/);
  await fails(rpc('bob', 'void_expense', B, randomUUID(), a.id, 'Lòt famasi'), /BN:not_found|BN:forbidden/);
  assert.equal((await rep('alice')).expenses_minor, fresh);
  const list = await rpc('alice', 'list_expenses', A, day(-1), day(1));
  assert.equal(list.find((e) => e.id === a.id).voided, true);
  await fails(db.query('update expenses set amount_minor = 1'), /ajoute/i);
  await fails(db.query('delete from expense_voids'), /ajoute/i);
  await fails(as('alice', 'select * from public.expenses'), /permission denied/);
});

let sale;
test('rapò: vant, pri koutan, retou ki retounen nan stock, depans, pwofi estime', async () => {
  const base = await rep('alice');
  await open('alice', 0);
  sale = await sell('alice', cart([[X, 10]]));              // 5000 vant, 2000 pri koutan
  const r1 = await rep('alice');
  assert.equal(r1.estimate, true);
  assert.equal(r1.sales_minor - base.sales_minor, 5000);
  assert.equal(r1.cogs_minor - base.cogs_minor, 2000);
  assert.equal(r1.gross_profit_minor - base.gross_profit_minor, 3000);
  const back = await rpc('alice', 'return_sale', A, randomUUID(), sale.sale_id, [{ line_no: 1, quantity: 3 }], 'Kliyan retounen', 'cash');
  assert.equal(back.refund_minor, 1500);
  const r2 = await rep('alice');
  assert.equal(r2.refunds_minor - base.refunds_minor, 1500);
  assert.equal(r2.cogs_minor - base.cogs_minor, 2000);   // an karantèn: machandiz la pa retounen nan stock
  const q = (await snap('phar')).quarantine[0];
  await rpc('phar', 'decide_return', A, randomUUID(), q.id, 'restock', null);
  const r3 = await rep('alice');
  assert.equal(r3.cogs_minor - base.cogs_minor, 1400);    // 3 x 200 retounen nan stock
  assert.equal(r3.gross_profit_minor - base.gross_profit_minor, 5000 - 1500 - 1400);
  await addExp('alice', exp({ amount_minor: 700, category: 'transport' }));
  const r4 = await rep('alice');
  assert.equal(r4.net_minor - base.net_minor, 2100 - 700);
  assert.equal(r4.expenses_by_category.transport, 700);
  assert.equal(r4.daily.length, 3);
  assert.equal(r4.daily.reduce((n, d) => n + d.sales_minor, 0), r4.sales_minor);
  assert.ok(r4.collected.cash !== undefined);
});

test('pwodwi san pri acha: konte nan vant, men make kòm enkoni; pa gen pri envante', async () => {
  const before = await rep('alice');
  await sell('alice', cart([[Y, 2]]));
  const after = await rep('alice');
  assert.equal(after.sales_minor - before.sales_minor, 600);
  assert.equal(after.cogs_minor, before.cogs_minor);
  assert.equal(after.unknown_cost_lines - before.unknown_cost_lines, 1);
});

test('vant anile pa konte; depans USD san to parèt apa epi konvèti lè gen to', async () => {
  const before = await rep('alice');
  const s2 = await sell('alice', cart([[X, 2]]));
  await rpc('alice', 'void_sale', A, randomUUID(), s2.sale_id, 'Erè kasye');
  const after = await rep('alice');
  assert.equal(after.sales_minor, before.sales_minor); assert.equal(after.cogs_minor, before.cogs_minor);
  await addExp('alice', exp({ amount_minor: 500, currency: 'USD', category: 'supplies' }));
  const noRate = await rep('alice');
  assert.equal(noRate.unconverted.expenses.USD, 500);
  assert.equal(noRate.expenses_minor, after.expenses_minor);
  await db.query(`insert into sales_settings (establishment_id, usd_rate) values ($1, 130000000) on conflict (establishment_id) do update set usd_rate = excluded.usd_rate`, [A]);
  const withRate = await rep('alice');
  assert.deepEqual(withRate.unconverted.expenses, {});
  assert.equal(withRate.expenses_minor - after.expenses_minor, 65000);
});

test('izolasyon: famasi B pa wè done A; rapò vid', async () => {
  const r = await rep('bob', day(-1), day(1), B);
  assert.equal(r.sales_minor, 0); assert.equal(r.expenses_minor, 0); assert.equal(r.sales_count, 0);
  assert.deepEqual(await rpc('bob', 'list_expenses', B, day(-30), day(1)), []);
  await fails(addExp('bob', exp(), randomUUID(), A), /BN:forbidden/);
});
