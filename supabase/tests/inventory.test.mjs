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
const user = async (n) => { U[n] = randomUUID(); await db.query('insert into auth.users values ($1,$2,now())', [U[n], `${n}@test.ht`]); };
for (const n of ['admin', 'alice', 'bob', 'cash', 'stk', 'phar', 'buyer']) await user(n);
await db.query('insert into private.platform_admins values ($1)', [U.admin]);

async function as(who, sql, params = [], role = 'authenticated') {
  await db.query(`select set_config('test.uid', $1, false)`, [who ? U[who] : '']);
  await db.exec(`set role ${role}`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); }
}
const rpc = async (who, fn, ...args) =>
  (await as(who, `select ${fn}(${args.map((_, i) => `$${i + 1}`)}) r`, args.map((a) => (a && typeof a === 'object' ? JSON.stringify(a) : a))))[0].r;
const fails = (promise, pattern) => assert.rejects(promise, pattern);
const city = (await db.query('select id from public.cities where not is_other limit 1')).rows[0].id;
const A = await rpc('alice', 'create_establishment', 'Famasi A', city);
const B = await rpc('bob', 'create_establishment', 'Famasi B', city);
await as('admin', `select admin_record_payment($1,'plus','month',100000,'cash','INV-A')`, [A]);
for (const [n, role] of [['cash', 'cashier'], ['stk', 'stock'], ['phar', 'pharmacist'], ['buyer', 'purchaser']]) {
  const inv = await rpc('alice', 'invite_member', A, `${n}@test.ht`, role);
  await rpc(n, 'accept_invitation', inv);
}
const day = (n) => new Date(Date.now() - 5 * 36e5 + n * 864e5).toISOString().slice(0, 10);
const product = (name, extra = {}) => ({ name, category: 'pain', base_unit: 'tablèt', currency: 'HTG', min_stock: 20,
  units: [{ level: 'base', factor: 1, price_minor: 500 }, { level: 'blister', factor: 10, price_minor: 4500 }, { level: 'box', factor: 100, price_minor: 40000 }], ...extra });
const snap = (who, p = A) => rpc(who, 'inventory_snapshot', p);
const find = async (id, who = 'alice') => (await snap(who)).products.find((p) => p.id === id);
const entry = (id, extra = {}) => ({ product_id: id, level: 'box', quantity: 2, lot_number: 'L1', expiry: day(200), ...extra });
const stockIn = (who, e, op = randomUUID()) => rpc(who, 'stock_in', A, op, e);

const P = await rpc('alice', 'save_product', A, product('Paracetamol 500', { units: [
  { level: 'base', factor: 1, price_minor: 500, barcode: 'TAB-001' }, { level: 'box', factor: 100, price_minor: 40000, barcode: 'BOX-001' }] }));

test('antre stock konvèti an inite baz; lo a ak jounal la matche', async () => {
  await stockIn('alice', entry(P, { cost_minor: 60000 }));
  await stockIn('stk', entry(P, { level: 'base', quantity: 5 }));
  const p = await find(P);
  assert.equal(p.lots.length, 1);
  assert.equal(p.lots[0].on_hand, 205);
  assert.deepEqual(p.lots[0].cost, { cost_minor: 60000, quantity: 200, currency: 'HTG' });
  const { rows } = await db.query('select coalesce(sum(delta),0)::int s from stock_movements where lot_id=$1', [p.lots[0].id]);
  assert.equal(rows[0].s, 205);
});
test('menm operasyon an de fwa konte yon sèl fwa; menm id ak lòt done refize', async () => {
  const op = randomUUID(), e = entry(P, { lot_number: 'IDEM', level: 'base', quantity: 7 });
  const a = await stockIn('alice', e, op), b = await stockIn('alice', e, op);
  assert.deepEqual(a, b);
  assert.equal((await find(P)).lots.find((l) => l.lot_number === 'IDEM').on_hand, 7);
  await fails(stockIn('alice', { ...e, quantity: 8 }, op), /BN:operation_conflict/);
});
test('règ lo ak ekspirasyon', async () => {
  await fails(stockIn('alice', entry(P, { lot_number: '' })), /BN:lot_required/);
  await fails(stockIn('alice', entry(P, { expiry: null })), /BN:lot_required/);
  await fails(stockIn('alice', entry(P, { lot_number: 'OLD', expiry: day(-3) })), /BN:already_expired/);
  await fails(stockIn('alice', entry(P, { expiry: day(300) })), /BN:lot_expiry_mismatch/);
  await fails(stockIn('alice', entry(P, { quantity: 0 })), /BN:invalid_quantity/);
  const gauze = await rpc('alice', 'save_product', A, product('Gaz', { tracks_expiry: false, units: [{ level: 'base', factor: 1 }] }));
  await stockIn('alice', { product_id: gauze, level: 'base', quantity: 4 });
  await stockIn('alice', { product_id: gauze, level: 'base', quantity: 4, expiry: day(10) });
  assert.deepEqual((await find(gauze)).lots.map((l) => [l.on_hand, l.expiry, l.lot_number]), [[8, null, null]]);
});
test('sòti: pa janm anba zewo; rezon ak nòt obligatwa', async () => {
  const lot = (await find(P)).lots.find((l) => l.lot_number === 'IDEM').id;
  const out = (q, reason, note = null, level = 'base') => rpc('stk', 'stock_out', A, randomUUID(), lot, level, q, reason, note);
  await fails(out(8, 'damaged'), /BN:stock_insufficient/);
  await fails(out(1, null), /BN:reason_required/);
  await fails(out(1, 'loss'), /BN:note_required/);
  await fails(out(1, 'sale'), /violates check/);
  await fails(out(1, 'damaged', null, 'box'), /BN:stock_insufficient/);
  await out(2, 'damaged');
  assert.equal((await find(P)).lots.find((l) => l.id === lot).on_hand, 5);
});
test('ajisteman: apwobatè sèlman, epi li refize si kantite a chanje antretan', async () => {
  const lot = (await find(P)).lots.find((l) => l.lot_number === 'IDEM');
  const adj = (who, from, to, note = 'verifye') => rpc(who, 'stock_adjust', A, randomUUID(), lot.id, from, to, note);
  await fails(adj('stk', lot.on_hand, 3), /BN:forbidden/);
  await fails(adj('alice', lot.on_hand + 1, 3), /BN:stale/);
  await fails(adj('alice', lot.on_hand, 3, '  '), /BN:note_required/);
  await adj('alice', lot.on_hand, 3);
  assert.equal((await find(P)).lots.find((l) => l.id === lot.id).on_hand, 3);
});
test('kesye a: li wè stock, li pa wè pri acha, li pa ka ekri', async () => {
  const p = await find(P, 'cash');
  assert.ok(p.lots.every((l) => l.cost === null));
  assert.equal((await as('cash', 'select * from stock_receipt_costs')).length, 0);
  assert.ok((await as('buyer', 'select * from stock_receipt_costs')).length > 0);
  await fails(rpc('cash', 'save_product', A, product('Fo')), /BN:forbidden/);
  await fails(stockIn('cash', entry(P)), /BN:forbidden/);
  await fails(stockIn('stk', entry(P, { cost_minor: 1 })), /BN:costs_forbidden/);
  assert.ok((await rpc('alice', 'inventory_snapshot', A)).products.some((x) => x.lots.some((l) => l.cost)));
});
test('ekriti dirèk sou tablo yo entèdi, jounal la pa ka chanje', async () => {
  for (const sql of ['update lots set on_hand = 999', 'delete from stock_movements', 'insert into products (establishment_id,name,base_unit) values (gen_random_uuid(),\'x y\',\'u\')',
    'update stock_receipt_costs set cost_minor = 0', 'select * from count_lines', 'select * from private.stock_ops']) await fails(as('alice', sql), (e) => e.code === '42501');
  await fails(db.exec('update stock_movements set delta = 1'), /ajoute sèlman/);
  await fails(as(null, 'select * from products', [], 'anon'), (e) => e.code === '42501');
  await fails(as('alice', 'select private.write_stock_in($1,$2,$3)', [A, randomUUID(), '{}']), (e) => e.code === '42501');
});
test('izolasyon ant famasi: pa gen lekti ni ekriti, menm ak id la', async () => {
  const lot = (await find(P)).lots[0].id;
  await fails(snap('bob'), /BN:forbidden/);
  for (const t of ['products', 'product_units', 'lots', 'stock_movements', 'stock_receipt_costs']) assert.equal((await as('bob', `select * from ${t}`)).length, 0, t);
  await fails(as('bob', 'select * from stock_history($1,$2)', [A, P]), /BN:forbidden/);
  // Bob sèvi ak PWÒP famasi li men id Famasi A
  await fails(rpc('bob', 'stock_in', B, randomUUID(), entry(P)), /BN:not_found/);
  await fails(rpc('bob', 'stock_out', B, randomUUID(), lot, 'base', 1, 'damaged', null), /BN:not_found/);
  await fails(rpc('bob', 'stock_adjust', B, randomUUID(), lot, 1, 2, 'x'), /BN:not_found/);
  await fails(rpc('bob', 'save_product', B, { ...product('Vole'), id: P }), /BN:not_found/);
  const sid = await rpc('bob', 'count_start', B);
  await fails(rpc('bob', 'count_set', B, sid, lot, 0), /BN:not_found/);
  await rpc('bob', 'count_close', B, sid, false);
});
test('kòd ba inik pa famasi, men de famasi ka gen menm kòd la', async () => {
  await fails(rpc('alice', 'save_product', A, product('Lòt', { units: [{ level: 'base', factor: 1, barcode: 'BOX-001' }] })), /unit_barcode_per_establishment/);
  await rpc('bob', 'save_product', B, product('Paracetamol B', { units: [{ level: 'base', factor: 1, barcode: 'BOX-001' }] }));
});
test('modifye pwodwi: vèsyon an pwoteje, inite baz bloke apre mouvman', async () => {
  const p = await find(P);
  const body = { ...product(p.name), id: P, updated_at: p.updated_at };
  await fails(rpc('alice', 'save_product', A, { ...body, base_unit: 'mg' }), /BN:unit_locked/);
  await fails(rpc('alice', 'save_product', A, { ...body, tracks_expiry: false }), /BN:unit_locked/);
  await fails(rpc('alice', 'save_product', A, { ...body, units: [] }), /BN:invalid_units/);
  await rpc('alice', 'save_product', A, { ...body, min_stock: 30 });
  await fails(rpc('alice', 'save_product', A, { ...body, min_stock: 40 }), /BN:stale/);
});
test('pwodwi reglemante: pwopriyetè, manadjè, famasyen sèlman', async () => {
  await fails(rpc('stk', 'save_product', A, product('R0', { is_regulated: true })), /BN:forbidden/);
  const R = await rpc('phar', 'save_product', A, product('Reglemante', { is_regulated: true }));
  await fails(stockIn('stk', entry(R, { lot_number: 'R1' })), /BN:regulated/);
  await stockIn('phar', entry(R, { lot_number: 'R1' }));
  const lot = (await find(R)).lots[0].id;
  await fails(rpc('stk', 'stock_out', A, randomUUID(), lot, 'base', 1, 'damaged', null), /BN:regulated/);
  const sid = await rpc('stk', 'count_start', A);
  await fails(rpc('stk', 'count_set', A, sid, lot, 1), /BN:regulated/);
  await rpc('stk', 'count_close', A, sid, false);
});
test('envantè fizik: konte san wè, apwobasyon pa efase mouvman ki fèt apre', async () => {
  const lot = (await find(P)).lots.find((l) => l.lot_number === 'L1');
  const sid = await rpc('stk', 'count_start', A);
  assert.equal(await rpc('alice', 'count_start', A), sid);
  await rpc('stk', 'count_set', A, sid, lot.id, lot.on_hand - 3);
  assert.equal((await snap('stk')).count.lines[0].expected, undefined);
  assert.equal((await snap('alice')).count.lines[0].expected, lot.on_hand);
  await rpc('stk', 'stock_out', A, randomUUID(), lot.id, 'base', 10, 'damaged', null);
  await fails(rpc('stk', 'count_close', A, sid, true), /BN:forbidden/);
  assert.equal(await rpc('alice', 'count_close', A, sid, true), 1);
  assert.equal((await find(P)).lots.find((l) => l.id === lot.id).on_hand, lot.on_hand - 13);
  await fails(rpc('alice', 'count_close', A, sid, true), /BN:count_closed/);
  await fails(rpc('stk', 'count_set', A, sid, lot.id, 1), /BN:count_closed/);
  assert.equal((await snap('alice')).count, null);
});
test('enpòtasyon: tout oswa anyen, ak nimewo liy ki gen pwoblèm', async () => {
  const before = (await snap('alice')).products.length;
  const row = (name, extra) => ({ product: product(name, { units: [{ level: 'base', factor: 1, price_minor: 100 }] }), ...extra });
  const good = [row('Imp 1', { entry: { level: 'base', quantity: 5, lot_number: 'I1', expiry: day(100) } }), row('Imp 2')];
  await fails(rpc('alice', 'import_products', A, randomUUID(), [...good, row('PARACETAMOL 500')]), /BN:row:3:BN:duplicate_name/);
  await fails(rpc('alice', 'import_products', A, randomUUID(), [row('Imp 3'), row('Imp 3')]), /BN:row:2:BN:duplicate_name/);
  assert.equal((await snap('alice')).products.length, before);
  const op = randomUUID();
  assert.deepEqual(await rpc('alice', 'import_products', A, op, good), { products: 2, entries: 1 });
  assert.deepEqual(await rpc('alice', 'import_products', A, op, good), { products: 2, entries: 1 });
  assert.equal((await snap('alice')).products.length, before + 2);
  await fails(rpc('alice', 'import_products', A, randomUUID(), []), /BN:import_size/);
});
test('istorik: imèl yo vizib sèlman pou moun ki gen audit.view', async () => {
  const q = (who) => as(who, 'select * from stock_history($1,$2)', [A, P]);
  assert.ok((await q('alice')).every((r) => r.actor_email));
  assert.ok((await q('cash')).every((r) => r.actor_email === null));
});
test('plan lekti sèlman: lekti mache, tout ekriti bloke', async () => {
  const pid = await rpc('bob', 'save_product', B, product('Pou B'));
  await db.query(`update public.establishments set trial_ends_at = now() - interval '1 day' where id = $1`, [B]);
  assert.ok((await snap('bob', B)).products.length);
  await fails(rpc('bob', 'save_product', B, product('Nouvo')), /BN:read_only/);
  await fails(rpc('bob', 'stock_in', B, randomUUID(), entry(pid)), /BN:read_only/);
  await fails(rpc('bob', 'count_start', B), /BN:read_only/);
});

test('menm kreyasyon pwodwi voye de fwa pa fè doub; modifikasyon toujou pase', async () => {
  await rpc('alice', 'save_product', A, product('Doub Egzanp', { units: [{ level: 'base', factor: 1 }] }));
  await fails(rpc('alice', 'save_product', A, product('  doub egzanp ', { units: [{ level: 'base', factor: 1 }] })), /BN:duplicate_name/);
  const old = (await snap('alice')).products.find((p) => p.name === 'Doub Egzanp');
  await rpc('alice', 'save_product', A, { ...product('Doub Egzanp', { units: [{ level: 'base', factor: 1 }] }), id: old.id, updated_at: old.updated_at, status: 'active' });
});

async function countFixture(name) {
  const id = await rpc('alice', 'save_product', A, product(name, { tracks_expiry: false, units: [{ level: 'base', factor: 1 }] }));
  await stockIn('alice', { product_id: id, level: 'base', quantity: 10, lot_number: 'C' });
  const lot = (await find(id)).lots[0].id;
  const sid = await rpc('stk', 'count_start', A);
  const qty = async () => (await find(id)).lots[0]?.on_hand;
  return { id, lot, sid, qty };
}
const out = (who, lot, q, reason, op = randomUUID()) => rpc(who, 'stock_out', A, op, lot, 'base', q, reason, 'tès');

test('envantè: re-voye menm kantite a pa anile yon sòti ki fèt apre', async () => {
  const { lot, sid, qty } = await countFixture('Konte repete');
  await rpc('stk', 'count_set', A, sid, lot, 10);
  await out('stk', lot, 3, 'damaged');
  await rpc('stk', 'count_set', A, sid, lot, 10);
  assert.equal(await rpc('alice', 'count_close', A, sid, true), 0);
  assert.equal(await qty(), 7);
});
test('envantè: yon ajisteman oswa yon pèt apre konte a bloke apwobasyon an jiskaske yo konte ankò', async () => {
  for (const [i, correct] of [async (lot) => rpc('alice', 'stock_adjust', A, randomUUID(), lot, 10, 7, 'koreksyon'), async (lot) => out('alice', lot, 3, 'loss')].entries()) {
    const { lot, sid, qty } = await countFixture(`Konte konfli ${i}`);
    await rpc('stk', 'count_set', A, sid, lot, 7);
    await correct(lot);
    assert.equal((await snap('alice')).count.lines[0].conflict, true);
    await fails(rpc('alice', 'count_close', A, sid, true), /BN:count_conflict/);
    assert.equal(await qty(), 7);
    await rpc('stk', 'count_set', A, sid, lot, null);
    await rpc('stk', 'count_set', A, sid, lot, 7);
    assert.equal(await rpc('alice', 'count_close', A, sid, true), 0);
    assert.equal(await qty(), 7);
  }
});
test('envantè: moun k ap konte a pa ka bloke apwobasyon an ak id sesyon an', async () => {
  const { lot, sid, qty } = await countFixture('Konte bloke');
  await out('stk', lot, 1, 'damaged', sid);
  await rpc('stk', 'count_set', A, sid, lot, 8);
  assert.equal(await rpc('alice', 'count_close', A, sid, true), 1);
  assert.equal(await qty(), 8);
});
test('chanje non yon pwodwi pa ka kreye yon doub', async () => {
  const id = await rpc('alice', 'save_product', A, product('Non Inik', { units: [{ level: 'base', factor: 1 }] }));
  const p = await find(id);
  await fails(rpc('alice', 'save_product', A, { ...product(' paracetamol 500 ', { units: [{ level: 'base', factor: 1 }] }), id, updated_at: p.updated_at, status: 'active' }), /products_name_per_establishment/);
});
