import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { totals } from '../../src/core/sales.js';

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
for (const [w, id] of [['alice', A], ['bob', B]]) await rpc(w, 'set_cash_mode', id, 'register');
for (const [n, role] of [['cash', 'cashier'], ['cash2', 'cashier'], ['mgr', 'manager'], ['phar', 'pharmacist'], ['stk', 'stock']]) {
  const inv = await rpc('alice', 'invite_member', A, `${n}@test.ht`, role);
  await rpc(n, 'accept_invitation', inv);
}
const day = (n) => new Date(Date.now() - 5 * 36e5 + n * 864e5).toISOString().slice(0, 10);
const product = (name, price = 500, extra = {}) => ({ name, category: 'pain', base_unit: 'tablèt', currency: 'HTG', min_stock: 0,
  units: [{ level: 'base', factor: 1, price_minor: price }, { level: 'box', factor: 10, price_minor: price * 9 }], ...extra });
async function make(name, price, lots, extra, ph = A, owner = 'alice') {
  const id = await rpc(owner, 'save_product', ph, product(name, price, extra));
  for (const [num, qty, exp, cost] of lots) await rpc(owner, 'stock_in', ph, randomUUID(),
    { product_id: id, level: 'base', quantity: qty, lot_number: num, expiry: day(exp), ...(cost ? { cost_minor: cost } : {}) });
  return id;
}
const P = await make('Paracetamol', 500, [['LATE', 100, 400, 20000], ['SOON', 15, 40, 1500]]);
const R = await make('Reglemante', 1000, [['R1', 50, 200]], { is_regulated: true });
const usdP = await rpc('alice', 'save_product', A, product('Enpòte', 200, { currency: 'USD' }));
await rpc('alice', 'stock_in', A, randomUUID(), { product_id: usdP, level: 'base', quantity: 20, lot_number: 'U1', expiry: day(100) });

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
const detail = (who, id) => rpc(who, 'sale_detail', A, id);
const open = (who, HTG = 100000, ph = A) => rpc(who, 'open_cash', ph, randomUUID(), { HTG });


const offline = async (who, c, o = {}) => {
  const t = o.total ?? (await quote(who, c, o.ph || A)).total_minor;
  const payload = { ...c, expected_total_minor: t, offline_at: o.at ?? new Date(Date.now() - 36e5).toISOString(), offline_ref: o.ref ?? 'OFF-' + randomUUID().slice(0, 8),
    payments: o.payments ?? (t ? [cashPay(t)] : []) };
  return rpc(who, 'sync_offline_sale', o.ph || A, o.op ?? randomUUID(), payload);
};
const conflicts = (who = 'alice', all = true) => rpc(who, 'list_sync_conflicts', A, !all);

test('vant offline senkwonize: stòk, kès, resi, pa gen doub (menm op ak menm referans)', async () => {
  await open('cash');
  const before = await lots(P);
  const op = randomUUID(), ref = 'OFF-AAA111', at = new Date(Date.now() - 36e5).toISOString();
  const a = await offline('cash', cart([[P, 3]]), { op, ref, at });
  assert.equal(a.conflicts, 0);
  assert.ok(a.receipt_no >= 1);
  const after = await lots(P);
  assert.equal(after.SOON, before.SOON - 3);               // FEFO: lo ki ekspire pi bonè a
  // menm operasyon voye de fwa → menm repons, pa gen dezyèm vant
  const again = await offline('cash', cart([[P, 3]]), { op, ref, at });
  assert.deepEqual(again, a);
  assert.equal((await lots(P)).SOON, before.SOON - 3);
  // menm referans ak yon lòt id operasyon (stokaj netwaye) → refize
  await fails(offline('cash', cart([[P, 3]]), { ref }), /sales_offline_ref_once/);
  assert.equal((await lots(P)).SOON, before.SOON - 3);
  const s = await one('select offline_ref, offline_at, synced_at, cashier_id from sales where id=$1', [a.sale_id]);
  assert.equal(s.offline_ref, ref); assert.ok(s.synced_at); assert.equal(s.cashier_id, U.cash);
});

test('sèvè a pa fè telefòn nan konfyans: kredi, apwobasyon, dat, deviz, kès fèmen', async () => {
  const cust = randomUUID();
  await rpc('alice', 'save_customer', A, { id: cust, name: 'Jan', credit_limit_minor: 100000 });
  await fails(offline('cash', cart([[P, 1]], { customer_id: cust })), /BN:offline_not_allowed/);
  await fails(offline('cash', cart([[R, 1]])), /BN:approval_required/);                       // pwodwi reglemante
  await fails(offline('cash', cart([[P, 1]], { discount_bp: 5000 })), /BN:approval_required/);   // rabè twò gwo
  await fails(offline('cash', cart([[P, 1]]), { at: new Date(Date.now() + 36e5).toISOString() }), /BN:invalid_date/);
  await fails(offline('cash', cart([[P, 1]]), { at: new Date(Date.now() - 20 * 864e5).toISOString() }), /BN:invalid_date/);
  await fails(offline('cash', cart([[P, 1]]), { ref: 'x' }), /BN:invalid_operation/);
  await fails(offline('cash', cart([[P, 1]]), { payments: [{ method: 'moncash', currency: 'USD', amount_minor: 500, reference: 'MC123' }] }), /BN:invalid_payment/);
  await fails(offline('cash', cart([[P, 1]]), { payments: [{ method: 'moncash', currency: 'HTG', amount_minor: 500 }] }), /BN:reference_required/);
  await fails(offline('cash2', cart([[P, 1]])), /BN:cash_closed/);                              // kesye ki pa gen kès ouvè
  await fails(offline('stk', cart([[P, 1]])), /BN:forbidden/);
  await fails(offline('bob', cart([[P, 1]])), /BN:forbidden|BN:not_member/);                      // lòt famasi
  const none = await db.query('select count(*)::int n from sales where offline_ref is not null');
  assert.equal(none.rows[0].n, 1);                                                                // sèlman premye vant lan
});

test('pa gen ase stòk: vant lan aksepte + konfli stock_short, pa gen stòk negatif', async () => {
  const X = await make('Ra', 100, [['X1', 2, 100]]);
  const out = await offline('cash', cart([[X, 5]]));
  assert.equal(out.conflicts, 1);
  assert.equal((await lots(X)).X1, 0);
  const list = await conflicts();
  const c = list.find((x) => x.kind === 'stock_short' && x.detail.product_id === X);
  assert.equal(c.detail.missing_base_qty, 3);
  assert.equal(c.resolved, false);
  const sale = await one('select total_minor::int t from sales where id=$1', [out.sale_id]);
  assert.equal(sale.t, 500);                                                                      // vant lan genyen tout total li
});

test('pri chanje pandan offline: vant aksepte ak pri sèvè + konfli price_changed; peman kout → payment_short', async () => {
  const Y = await make('Pri', 300, [['Y1', 50, 100]]);
  const out = await offline('cash', cart([[Y, 2]]), { total: 400, payments: [cashPay(400)] });    // telefòn te wè 200/inite
  assert.equal(out.conflicts, 2);                                                                 // price_changed + payment_short (600 vs 400)
  const kinds = (await conflicts()).filter((x) => x.receipt_no === out.receipt_no).map((x) => x.kind).sort();
  assert.deepEqual(kinds, ['payment_short', 'price_changed']);
  const pc = (await conflicts()).find((x) => x.kind === 'price_changed' && x.receipt_no === out.receipt_no);
  assert.deepEqual([pc.detail.phone_total_minor, pc.detail.server_total_minor], [400, 600]);
  const money = await one(`select sum(htg_minor)::int s from money_moves where sale_id=$1`, [out.sale_id]);
  assert.equal(money.s, 400);                                                                     // kès la gen sa ki te vrèman antre
});

test('rezoud konfli: sèlman sales.approve, nòt obligatwa, yon sèl fwa, idanpotan, jounal odit', async () => {
  const list = await conflicts('alice', false);
  assert.ok(list.length >= 3);
  const c = list[0].id;
  await fails(rpc('cash', 'list_sync_conflicts', A, true), /BN:forbidden/);
  await fails(rpc('cash', 'resolve_sync_conflict', A, randomUUID(), c, 'nòt la'), /BN:forbidden/);
  await fails(rpc('mgr', 'resolve_sync_conflict', A, randomUUID(), c, ' '), /BN:reason_required/);
  const op = randomUUID();
  await rpc('mgr', 'resolve_sync_conflict', A, op, c, 'Mwen konte stòk la, ajiste');
  await rpc('mgr', 'resolve_sync_conflict', A, op, c, 'Mwen konte stòk la, ajiste');              // menm op = pa gen erè
  await fails(rpc('mgr', 'resolve_sync_conflict', A, randomUUID(), c, 'dezyèm fwa'), /BN:already_resolved/);
  assert.equal((await conflicts('alice', false)).length, list.length - 1);
  assert.ok((await conflicts('alice', true)).find((x) => x.id === c).resolved);
  assert.equal((await one(`select count(*)::int n from audit_log where action='sync.conflict_resolved'`)).n, 1);
  await fails(db.query('update sync_conflicts set kind=$1', ['stock_short']), /./);               // pa ka modifye
  await fails(db.query('delete from sync_conflict_resolutions'), /./);
});

test('izolasyon: lòt famasi pa wè konfli yo; anon pa ka rele fonksyon yo', async () => {
  await fails(rpc('bob', 'list_sync_conflicts', A, true), /BN:forbidden/);
  await fails(as(null, 'select sync_offline_sale($1,$2,$3) r', [A, randomUUID(), '{}'], 'anon'), /permission denied|42501/);
  await fails(as('bob', 'select * from sync_conflicts'), /permission denied/);
});
