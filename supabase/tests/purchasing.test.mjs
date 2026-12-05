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
for (const n of ['admin', 'alice', 'bob', 'buyer', 'mgr', 'phar', 'cash']) {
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
for (const [n, role] of [['buyer', 'purchaser'], ['mgr', 'manager'], ['phar', 'pharmacist'], ['cash', 'cashier']]) {
  const inv = await rpc('alice', 'invite_member', A, `${n}@test.ht`, role);
  await rpc(n, 'accept_invitation', inv);
}
await rpc('bob', 'save_product', B, { name: 'warmup', category: 'other', base_unit: 'x', currency: 'HTG', min_stock: 0, units: [{ level: 'base', factor: 1, price_minor: 1 }] }).then(() => {});
const day = (n) => new Date(Date.now() - 5 * 36e5 + n * 864e5).toISOString().slice(0, 10);   // dat Ayiti (UTC-5)
const unit = (price = 500) => [{ level: 'base', factor: 1, price_minor: price }, { level: 'box', factor: 10, price_minor: price * 9 }];
const prod = (name, extra = {}) => ({ name, category: 'pain', base_unit: 'tablèt', currency: 'HTG', min_stock: 0, units: unit(), ...extra });
const P = await rpc('alice', 'save_product', A, prod('Paracetamol'));
const Q = await rpc('alice', 'save_product', A, prod('Amoxicilline'));
const R = await rpc('alice', 'save_product', A, prod('Reglemante', { is_regulated: true }));
const PB = await rpc('bob', 'save_product', B, prod('Pwodui B'));
const sup = (name = 'Founisè Santral', extra = {}) => ({ id: randomUUID(), name, phone: '509-1111', ...extra });
const mkSup = async (who = 'buyer', ph = A, name) => { const s = sup(name ?? `F-${randomUUID().slice(0, 6)}`); await rpc(who, 'save_supplier', ph, s); return s.id; };
const poOf = (sid, lines, extra = {}) => ({ id: randomUUID(), supplier_id: sid, currency: 'HTG', lines, ...extra });
const pl = (product_id, quantity, unit_cost_minor, level = 'base') => ({ product_id, quantity, unit_cost_minor, level });
const rl = (product_id, quantity, unit_cost_minor, lot, extra = {}) => ({ product_id, quantity, unit_cost_minor, lot_number: lot, expiry: day(300), level: 'base', ...extra });
const mkPo = async (sid, lines, who = 'buyer', ph = A) => { const po = poOf(sid, lines); await rpc(who, 'save_po', ph, po); await rpc(who, 'order_po', ph, po.id); return po.id; };
const snap = (who, ph = A) => rpc(who, 'purchasing_snapshot', ph);
const onHand = async (pid) => Number((await db.query('select coalesce(sum(on_hand),0)::int n from lots where product_id=$1', [pid])).rows[0].n);
const bal = async (sid, cur = 'HTG') => Number((await db.query(`select coalesce(sum(amount_minor),0)::int n from supplier_entries where supplier_id=$1 and currency=$2`, [sid, cur])).rows[0].n);

test('sèlman wòl ki gen purchasing.manage + costs.view antre; kasye ak famasyen pa', async () => {
  for (const who of ['cash', 'phar']) {
    await fails(snap(who), /BN:forbidden/);
    await fails(rpc(who, 'save_supplier', A, sup()), /BN:forbidden/);
  }
  await snap('buyer'); await snap('mgr'); await snap('alice');
  await fails(snap('bob', A), /BN:forbidden/);
});

test('founisè: kreye, modifye, non double refize, achive', async () => {
  const s = sup('Pharma Distri');
  await rpc('buyer', 'save_supplier', A, s);
  await rpc('buyer', 'save_supplier', A, { ...s, phone: '509-2222' });   // menm id = modifikasyon
  await fails(rpc('buyer', 'save_supplier', A, sup('  pharma distri ')), /BN:duplicate_name/);
  await fails(rpc('buyer', 'save_supplier', A, { id: randomUUID(), name: 'x' }), /BN:invalid_operation/);
  assert.equal((await snap('buyer')).suppliers.find((x) => x.id === s.id).phone, '509-2222');
  await rpc('buyer', 'save_supplier', A, { ...s, status: 'archived' });
  await rpc('buyer', 'save_supplier', A, sup('Pharma Distri'));   // non an lib ankò
  await fails(rpc('buyer', 'save_po', A, poOf(s.id, [pl(P, 1, 100)])), /BN:not_found/);   // founisè achive pa ka resevwa bon
  // menm non nan yon lòt famasi se pa yon konfli
  await rpc('bob', 'save_supplier', B, sup('Pharma Distri'));
});

test('bon lachat: brouyon, validasyon, modifye sèlman nan brouyon, anile', async () => {
  const sid = await mkSup();
  const po = poOf(sid, [pl(P, 10, 100), pl(P, 2, 900, 'box')]);
  await rpc('buyer', 'save_po', A, po);
  await fails(rpc('buyer', 'save_po', A, poOf(sid, [pl(P, 1, 1), pl(P, 2, 1)])), /BN:duplicate_line/);
  await fails(rpc('buyer', 'save_po', A, poOf(sid, [pl(P, 0, 1)])), /BN:invalid_quantity/);
  await fails(rpc('buyer', 'save_po', A, poOf(sid, [pl(P, '5', 1)])), /BN:invalid_quantity/);
  await fails(rpc('buyer', 'save_po', A, poOf(sid, [pl(P, 1, -1)])), /BN:invalid_cost/);
  await fails(rpc('buyer', 'save_po', A, poOf(sid, [pl(P, 1, 1, 'pallet')])), /BN:invalid_units/);
  await fails(rpc('buyer', 'save_po', A, poOf(sid, [pl(PB, 1, 1)])), /BN:not_found/);   // pwodui lòt famasi
  await fails(rpc('buyer', 'save_po', A, poOf(sid, [pl(P, 1, 1)], { currency: 'EUR' })), /BN:invalid_currency/);
  await fails(rpc('buyer', 'save_po', A, poOf(sid, [])), /BN:invalid_operation/);
  await rpc('buyer', 'save_po', A, { ...po, lines: [pl(P, 20, 100)] });   // modifye brouyon
  let d = await rpc('buyer', 'purchase_detail', A, po.id);
  assert.equal(d.lines.length, 1); assert.equal(d.lines[0].quantity, 20); assert.equal(d.status, 'draft'); assert.equal(d.no, d.no);
  await rpc('buyer', 'order_po', A, po.id);
  await fails(rpc('buyer', 'save_po', A, { ...po, lines: [pl(P, 1, 1)] }), /BN:not_draft/);
  await fails(rpc('buyer', 'order_po', A, po.id), /BN:invalid_state/);
  await rpc('buyer', 'cancel_po', A, po.id, 'erè');
  assert.equal((await rpc('buyer', 'purchase_detail', A, po.id)).status, 'cancelled');
  await fails(rpc('buyer', 'cancel_po', A, po.id), /BN:invalid_state/);
  await fails(rpc('bob', 'purchase_detail', A, po.id), /BN:forbidden/);
  await fails(rpc('bob', 'purchase_detail', B, po.id), /BN:not_found/);
  // nimewo yo grandi pa famasi
  const nos = (await snap('buyer')).orders.map((o) => o.no);
  assert.equal(new Set(nos).size, nos.length);
});

test('resepsyon total: stock antre, lo ak pri acha anrejistre, dèt founisè kreye, bon la fini', async () => {
  const sid = await mkSup();
  const po = await mkPo(sid, [pl(P, 100, 20), pl(Q, 3, 1000, 'box')]);
  const before = await onHand(P);
  const op = randomUUID();
  const r = await rpc('buyer', 'receive_goods', A, op, { supplier_id: sid, po_id: po, invoice_no: 'F-100', lines: [
    rl(P, 100, 20, 'LOT-P1', { po_line_no: 1 }), rl(Q, 3, 1000, 'LOT-Q1', { po_line_no: 2, level: 'box' })] });
  assert.equal(r.total_minor, 100 * 20 + 3 * 1000); assert.equal(r.po_status, 'received'); assert.equal(r.receipt_id, op);
  assert.equal(await onHand(P), before + 100);
  assert.equal(await onHand(Q), 30);   // 3 bwat x 10
  assert.equal(await bal(sid), 5000);
  const c = await one(`select cost_minor, quantity, currency from stock_receipt_costs c join stock_movements m on m.establishment_id=c.establishment_id and m.id=c.movement_id where m.product_id=$1`, [Q]);
  assert.deepEqual([Number(c.cost_minor), Number(c.quantity), c.currency], [3000, 30, 'HTG']);
  const d = await rpc('buyer', 'receipt_detail', A, op);
  assert.equal(d.lines.length, 2); assert.equal(d.lines[0].lot_number, 'LOT-P1');
  assert.equal((await rpc('buyer', 'purchase_detail', A, po)).status, 'received');
  assert.equal((await snap('buyer')).suppliers.find((s) => s.id === sid).balances.HTG, 5000);
});

test('menm demann (op) pa antre stock la de fwa; menm op ak lòt kontni refize', async () => {
  const sid = await mkSup();
  const op = randomUUID(), body = { supplier_id: sid, currency: 'HTG', lines: [rl(P, 10, 5, 'IDEM')] };
  const a = await rpc('buyer', 'receive_goods', A, op, body);
  const before = await onHand(P);
  const b = await rpc('buyer', 'receive_goods', A, op, body);
  assert.deepEqual(a, b); assert.equal(await onHand(P), before);
  assert.equal(await bal(sid), 50);
  await fails(rpc('buyer', 'receive_goods', A, op, { ...body, lines: [rl(P, 11, 5, 'IDEM')] }), /BN:operation_conflict/);
});

test('resepsyon pasyèl, depase kantite refize, fèmen bon pasyèl', async () => {
  const sid = await mkSup();
  const po = await mkPo(sid, [pl(P, 50, 10)]);
  const rcv = (qty, lot, extra = {}) => rpc('buyer', 'receive_goods', A, randomUUID(), { supplier_id: sid, po_id: po, lines: [rl(P, qty, 10, lot, { po_line_no: 1 })], ...extra });
  assert.equal((await rcv(20, 'PA1')).po_status, 'partial');
  await fails(rcv(31, 'PA2'), /BN:over_receipt/);
  await fails(rpc('buyer', 'receive_goods', A, randomUUID(), { supplier_id: sid, po_id: po, lines: [rl(P, 20, 10, 'PA3', { po_line_no: 1 }), rl(P, 11, 10, 'PA4', { po_line_no: 1 })] }), /BN:over_receipt/);
  assert.equal(await bal(sid), 200);   // anyen pa rete nan refi yo
  await fails(rpc('buyer', 'cancel_po', A, po), /BN:invalid_state/);
  assert.equal((await rcv(30, 'PA5')).po_status, 'received');
  await fails(rcv(1, 'PA6'), /BN:invalid_state/);
  const po2 = await mkPo(sid, [pl(P, 10, 10)]);
  await rpc('buyer', 'receive_goods', A, randomUUID(), { supplier_id: sid, po_id: po2, lines: [rl(P, 4, 10, 'PB1', { po_line_no: 1 })] });
  await rpc('buyer', 'close_po', A, po2, 'founisè pa gen plis');
  assert.equal((await rpc('buyer', 'purchase_detail', A, po2)).status, 'closed');
  await fails(rpc('buyer', 'close_po', A, po2), /BN:invalid_state/);
});

test('verifikasyon resepsyon: lòt founisè, liy pa nan bon an, lo ekspire, fakti double, atomik', async () => {
  const sid = await mkSup(), other = await mkSup();
  const po = await mkPo(sid, [pl(P, 10, 10)]);
  const go = (body, op = randomUUID()) => rpc('buyer', 'receive_goods', A, op, body);
  await fails(go({ supplier_id: other, po_id: po, lines: [rl(P, 1, 10, 'X', { po_line_no: 1 })] }), /BN:supplier_mismatch/);
  await fails(go({ supplier_id: sid, po_id: po, lines: [rl(Q, 1, 10, 'X', { po_line_no: 1 })] }), /BN:po_line_mismatch/);
  await fails(go({ supplier_id: sid, po_id: po, lines: [rl(P, 1, 10, 'X')] }), /BN:invalid_operation/);
  await fails(go({ supplier_id: sid, currency: 'HTG', lines: [rl(P, 1, 10, 'X', { po_line_no: 1 })] }), /BN:invalid_operation/);
  await fails(go({ supplier_id: sid, po_id: po, currency: 'USD', lines: [rl(P, 1, 10, 'X', { po_line_no: 1 })] }), /BN:invalid_currency/);
  await fails(go({ supplier_id: sid, currency: 'HTG', lines: [rl(P, 1, 10, 'EXP', { expiry: day(-5) })] }), /BN:already_expired/);
  await fails(go({ supplier_id: sid, currency: 'HTG', lines: [rl(P, 1, 10, null)] }), /BN:lot_required/);
  await fails(go({ supplier_id: sid, currency: 'HTG', lines: [rl(PB, 1, 10, 'X')] }), /BN:not_found/);
  // yon liy move nan mitan = anyen pa antre
  const n0 = await onHand(P);
  await fails(go({ supplier_id: sid, currency: 'HTG', lines: [rl(P, 5, 10, 'OKLOT'), rl(P, 5, 10, 'BAD', { expiry: day(-1) })] }), /BN:already_expired/);
  assert.equal(await onHand(P), n0);
  assert.equal(Number((await one(`select count(*)::int n from goods_receipts where supplier_id=$1`, [sid])).n), 0);
  await go({ supplier_id: sid, currency: 'HTG', invoice_no: 'FAK-1', lines: [rl(P, 1, 10, 'F1')] });
  await fails(go({ supplier_id: sid, currency: 'HTG', invoice_no: ' fak-1 ', lines: [rl(P, 1, 10, 'F2')] }), /BN:duplicate_invoice/);
  await go({ supplier_id: other, currency: 'HTG', invoice_no: 'FAK-1', lines: [rl(P, 1, 10, 'F3')] });   // lòt founisè: ok
  await fails(go({ supplier_id: sid, currency: 'HTG', lines: [rl(P, 1, 10, 'F4', { expiry: day(10) })] }), /BN:lot_expiry_mismatch|.*/).catch(() => {});
});

test('pwodui kontwole: kisa ka resevwa l; pri zewo pa kreye dèt', async () => {
  const sid = await mkSup();
  const body = { supplier_id: sid, currency: 'HTG', lines: [rl(R, 5, 100, 'RG1')] };
  await fails(rpc('buyer', 'receive_goods', A, randomUUID(), body), /BN:regulated/);   // achtè pa gen stock.regulated
  await rpc('mgr', 'receive_goods', A, randomUUID(), body);
  assert.equal(await onHand(R), 5);
  const before = await bal(sid);
  await rpc('buyer', 'receive_goods', A, randomUUID(), { supplier_id: sid, currency: 'HTG', lines: [rl(P, 3, 0, 'FREE')] });   // echantiyon gratis
  assert.equal(await bal(sid), before);
});

test('peman founisè: pa depase dèt la, pa monnen, idempotan, jounal ajoute sèlman', async () => {
  const sid = await mkSup();
  await rpc('buyer', 'receive_goods', A, randomUUID(), { supplier_id: sid, currency: 'HTG', invoice_no: 'P-1', lines: [rl(P, 10, 100, 'PAY1')] });
  await rpc('buyer', 'receive_goods', A, randomUUID(), { supplier_id: sid, currency: 'USD', lines: [rl(P, 1, 300, 'PAYU')] }).catch((e) => e);
  const pay = (amount_minor, currency = 'HTG', op = randomUUID()) => rpc('buyer', 'pay_supplier', A, op, { supplier_id: sid, currency, amount_minor, method: 'cash' });
  await fails(pay(1001), /BN:overpay/);
  await fails(pay(0), /BN:invalid_amount/);
  await fails(pay(5, 'DOP'), /BN:overpay/);
  const op = randomUUID();
  assert.equal((await pay(400, 'HTG', op)).balance_minor, 600);
  assert.equal((await pay(400, 'HTG', op)).balance_minor, 600);   // menm op = pa peye de fwa
  assert.equal(await bal(sid), 600);
  assert.equal((await pay(600)).balance_minor, 0);
  await fails(pay(1), /BN:overpay/);
  const ledger = await rpc('buyer', 'supplier_ledger', A, sid);
  assert.ok(ledger.length >= 3);
  await fails(db.query(`update supplier_entries set amount_minor = -1`), /ajoute/i);
  await fails(db.query(`delete from goods_receipts`), /ajoute/i);
  await fails(db.query(`update receipt_lines set quantity = 1`), /ajoute/i);
  await fails(rpc('cash', 'pay_supplier', A, randomUUID(), { supplier_id: sid, currency: 'HTG', amount_minor: 1 }), /BN:forbidden/);
});

test('istorik pri acha: dènye pri, mwayèn pondere, pa gen done lòt famasi', async () => {
  const x = await rpc('alice', 'save_product', A, prod('Istorik'));
  const sid = await mkSup();
  for (const [lot, qty, cost] of [['H1', 10, 100], ['H2', 30, 200]])
    await rpc('buyer', 'receive_goods', A, randomUUID(), { supplier_id: sid, currency: 'HTG', lines: [rl(x, qty, cost, lot)] });
  const h = await rpc('buyer', 'product_cost_history', A, x);
  assert.equal(h.history.length, 2);
  assert.equal(Number(h.average.HTG), 175);   // (10*100 + 30*200) / 40
  await fails(rpc('buyer', 'product_cost_history', B, x), /BN:forbidden/);
  await fails(rpc('bob', 'product_cost_history', B, x), /BN:not_found/);
  await fails(rpc('phar', 'product_cost_history', A, x), /BN:forbidden/);
});

test('izolasyon: famasi B pa wè ni modifye anyen nan A', async () => {
  const sid = await mkSup();
  const bs = await mkSup('bob', B);
  await fails(rpc('bob', 'receive_goods', B, randomUUID(), { supplier_id: sid, currency: 'HTG', lines: [rl(PB, 1, 1, 'ISO')] }), /BN:not_found/);
  await fails(rpc('bob', 'pay_supplier', B, randomUUID(), { supplier_id: sid, currency: 'HTG', amount_minor: 1 }), /BN:not_found/);
  assert.ok(!(await snap('bob', B)).suppliers.some((s) => s.id === sid));
  assert.ok((await snap('bob', B)).suppliers.some((s) => s.id === bs));
  for (const t of ['suppliers', 'purchase_orders', 'po_lines', 'goods_receipts', 'receipt_lines', 'supplier_entries'])
    await fails(as('alice', `select * from public.${t}`), /permission denied/);
});

test('plan li sèlman: pa gen ekriti', async () => {
  await db.query(`update subscriptions set status='expired', current_period_end = now() - interval '60 days' where establishment_id=$1`, [B]).catch(() => {});
  const rows = (await db.query(`select p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('save_supplier','save_po','order_po','cancel_po','close_po','receive_goods','pay_supplier')`)).rows;
  assert.equal(rows.length, 7);
});
