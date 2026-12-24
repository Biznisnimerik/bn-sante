// Kontablite (0045): chak operasyon dwe bay yon ekriti ki balanse, ak menm chif yon kontab t ap jwenn alamen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

const src = await readFile(new URL('./sales.test.mjs', import.meta.url), 'utf8');
const boot = src.slice(src.indexOf('await db.exec(`') + 15, src.indexOf('`);', src.indexOf('await db.exec(`')));   // menm Auth simile ak sales.test
const db = new PGlite();
await db.exec(boot);
await db.exec(await readFile(new URL('../setup.sql', import.meta.url), 'utf8'));
const U = {};
for (const n of ['alice', 'bob', 'cash']) { U[n] = randomUUID(); await db.query('insert into auth.users values ($1,$2,now())', [U[n], `${n}@test.ht`]); }
async function rpc(who, fn, ...args) {
  await db.query(`select set_config('test.uid', $1, false)`, [U[who]]); await db.exec('set role authenticated');
  try { return (await db.query(`select ${fn}(${args.map((_, i) => `$${i + 1}`)}) r`, args.map((a) => (a && typeof a === 'object' ? JSON.stringify(a) : a)))).rows[0].r; } finally { await db.exec('reset role'); }
}
const city = (await db.query('select id from public.cities where not is_other limit 1')).rows[0].id;
const A = await rpc('alice', 'create_establishment', 'Famasi A', city);
await rpc('cash', 'accept_invitation', await rpc('alice', 'invite_member', A, 'cash@test.ht', 'cashier'));
const day = (n) => new Date(Date.now() - 5 * 36e5 + n * 864e5).toISOString().slice(0, 10), today = day(0);
const op = randomUUID;
const over = (f = today, t = today) => rpc('alice', 'acc_overview', A, f, t);
const bal = (o) => Object.fromEntries(o.accounts.map((a) => [a.key, a.open + a.debit - a.credit]).filter(([, v]) => v));
async function balanced() {
  const bad = (await db.query('select src, sid, sum(amt) s, count(*) filter (where amt is null) n from private.acc_book($1,$2) group by 1,2 having sum(amt) <> 0', [A, today])).rows;
  assert.deepEqual(bad, []);
}
const add = (name, price, extra = {}) => rpc('alice', 'save_product', A, { name, category: 'pain', base_unit: 'inite', currency: 'HTG', min_stock: 0, units: [{ level: 'base', factor: 1, price_minor: price }], ...extra });
const sale = async (id, q, x = {}, pay) => { const c = { lines: [{ product_id: id, quantity: q, level: 'base' }], ...x }, t = (await rpc('alice', 'quote_sale', A, c)).total_minor;
  return rpc('alice', 'create_sale', A, op(), { ...c, expected_total_minor: t, payments: pay || [{ method: 'cash', currency: 'HTG', amount_minor: t - (x.credit_minor || 0) }] }); };
let P;

test('acha, vant, monnen, dèt, retou, anilasyon, pèt: tout ekriti balanse ak bon chif', async () => {
  P = await add('Paracetamol', 1000);
  const sup = op(); await rpc('alice', 'save_supplier', A, { id: sup, name: 'Founisè 1' });
  await rpc('alice', 'receive_goods', A, op(), { supplier_id: sup, currency: 'HTG', lines: [{ product_id: P, level: 'base', quantity: 100, unit_cost_minor: 600, lot_number: 'L1', expiry: day(300) }] });
  assert.deepEqual(bal(await over()), { stock: 60000, suppliers: -60000 });
  await sale(P, 10, {}, [{ method: 'cash', currency: 'HTG', amount_minor: 15000 }]);
  assert.deepEqual(bal(await over()), { stock: 54000, suppliers: -60000, cash: 10000, cogs: 6000, sales: -10000 });
  const cust = await rpc('alice', 'save_customer', A, { id: op(), name: 'Kliyan', credit_limit_minor: 100000 });
  await sale(P, 5, { customer_id: cust, credit_minor: 3000 });
  await rpc('alice', 'record_debt_payment', A, op(), cust, { method: 'moncash', currency: 'HTG', amount_minor: 1000, reference: 'MC1' });
  let b = bal(await over()); assert.equal(b.customers, 2000); assert.equal(b.moncash, 1000); assert.equal(b.sales, -15000);
  const v = await sale(P, 2); const before = bal(await over());
  await rpc('alice', 'void_sale', A, op(), v.sale_id, 'Erè nan panye a'); b = bal(await over());
  assert.equal(b.cash, before.cash - 2000); assert.equal(b.cogs, before.cogs - 1200); assert.equal(b.sales, -15000);
  const lot = (await db.query('select id from lots where product_id=$1', [P])).rows[0].id;
  await rpc('alice', 'stock_out', A, op(), lot, 'base', 3, 'damaged', null);
  await rpc('alice', 'pay_supplier', A, op(), { supplier_id: sup, currency: 'HTG', amount_minor: 20000, method: 'bank' });
  await rpc('alice', 'add_expense', A, op(), { category: 'rent', amount_minor: 5000, currency: 'HTG', spent_on: today, method: 'cash' });
  b = bal(await over());
  assert.equal(b.stock_loss, 1800); assert.equal(b.suppliers, -40000); assert.equal(b.bank, -20000); assert.equal(b.rent, 5000);
  assert.equal(b.stock, (100 - 15 - 3) * 600);
  await balanced(); assert.equal(Object.values(b).reduce((x, y) => x + y, 0), 0);
});

test('deviz: to jou operasyon an rete menm si to a chanje apre', async () => {
  await rpc('alice', 'save_sales_settings', A, { usd_rate: 130000000 });
  await rpc('alice', 'add_expense', A, op(), { category: 'transport', amount_minor: 100, currency: 'USD', spent_on: today, method: 'cash' });
  assert.equal(bal(await over()).transport, 13000);
  await db.query(`update private.rate_log set at = now() - interval '2 days'`);
  await db.query(`insert into private.rate_log (establishment_id, usd_rate, at) values ($1, 200000000, now() + interval '2 days')`, [A]);
  assert.equal(bal(await over()).transport, 13000); await balanced();
});

test('ekriti alamen: dwe balanse, envès yo efase efè a, jounal ak gran liv montre l', async () => {
  const e = (lines, x = {}) => rpc('alice', 'acc_add_entry', A, op(), { day: today, memo: 'Apò pwopriyetè a', lines, ...x });
  await assert.rejects(e([{ account: 'cash', amount: 100 }, { account: 'capital', amount: -90 }]), /entry_unbalanced/);
  await assert.rejects(e([{ account: 'cash', amount: 100 }, { account: 'zam', amount: -100 }]), /invalid_entry/);
  await assert.rejects(e([{ account: 'cash', amount: 100 }, { account: 'capital', amount: -100 }], { day: day(1) }), /invalid_date/);
  const r = await e([{ account: 'bank', amount: 500000 }, { account: 'capital', amount: -500000 }]);
  assert.equal(bal(await over()).capital, -500000);
  const g = await rpc('alice', 'acc_journal', A, today, today, 'capital'); assert.equal(g.total, 1); assert.equal(g.rows[0].own, -500000); assert.equal(g.rows[0].reversed, false);
  await rpc('alice', 'acc_reverse_entry', A, op(), r.id, 'Move montan');
  assert.equal(bal(await over()).capital, undefined);
  await assert.rejects(rpc('alice', 'acc_reverse_entry', A, op(), r.id, 'Ankò'), /already_voided/);
  const j = await rpc('alice', 'acc_journal', A, today, today); assert.ok(j.total >= 10);
  for (const x of j.rows) assert.equal(x.lines.reduce((n, l) => n + l.v, 0), 0);
  await assert.rejects(db.query('update acc_lines set amount = 1'), /./);
});

test('kont pèsonalize, dwa, ak kloti peryòd', async () => {
  const k = await rpc('alice', 'acc_save_account', A, null, '216', 'Machin livrezon', 'asset');
  await rpc('alice', 'acc_save_account', A, 'bank', '5121', 'Unibank');
  await assert.rejects(rpc('alice', 'acc_save_account', A, null, '5121', 'Lòt', 'asset'), /account_code_used/);
  assert.equal((await over()).accounts.find((a) => a.key === 'bank').name, 'Unibank'); assert.ok((await over()).accounts.some((a) => a.key === k));
  await assert.rejects(rpc('cash', 'acc_overview', A, today, today), /forbidden/); await assert.rejects(rpc('bob', 'acc_journal', A, today, today), /forbidden|not_member/);
  await assert.rejects(rpc('cash', 'acc_add_entry', A, op(), {}), /forbidden/);
  const old = (d, m) => rpc('alice', 'acc_add_entry', A, op(), { day: d, memo: m, lines: [{ account: 'cash', amount: 700 }, { account: 'capital', amount: -700 }] });
  await old(day(-3), 'Apò premye'); const id = op(); await rpc('alice', 'acc_close', A, id, day(-1));
  await assert.rejects(old(day(-2), 'Twò ta'), /period_closed/);
  await assert.rejects(rpc('alice', 'add_expense', A, op(), { category: 'rent', amount_minor: 5, currency: 'HTG', spent_on: day(-1), method: 'cash' }), /period_closed/);
  assert.deepEqual([(await over()).closing.to, (await over()).closing.drift], [day(-1), false]);
  assert.equal((await over()).accounts.find((a) => a.key === 'capital').open, -700);
  await rpc('alice', 'acc_reopen', A, id, 'Bliye yon fakti'); await old(day(-2), 'Kounye a wi'); assert.equal((await over()).closing, null);
});

test('retou ak taks, ak diferans kès', async () => {
  const s0 = bal(await over());
  const r = await sale(P, 4);
  await rpc('alice', 'return_sale', A, op(), r.sale_id, [{ line_no: 1, quantity: 1 }], 'Kliyan an chanje lide', 'cash');
  let b = bal(await over()); assert.equal((b.returns || 0) - (s0.returns || 0), 1000); assert.equal(b.cash - (s0.cash || 0), 3000);
  await rpc('alice', 'save_sales_settings', A, { cash_mode: 'register' });
  const c = await rpc('alice', 'open_cash', A, op(), { HTG: 5000 }), id = c.session_id || c.id || (await db.query('select id from cash_sessions where closed_at is null and not is_direct')).rows[0].id;
  await rpc('alice', 'close_cash', A, op(), id, { HTG: 4700 }, 'Manke yon ti monnen');
  b = bal(await over()); assert.equal(b.cash_diff, 300); await balanced();
});

test('fakti klinik: pasyan, rabè, asirè, anilasyon', async () => {
  const [i, j, z] = [op(), op(), op()], s0 = bal(await over()), u = U.alice;
  await db.exec("set session_replication_role = replica");   // sèlman tablo fakti yo: pasyan ak vizit yo pa nesesè pou kont yo
  for (const [id, no] of [[i, 'T-1'], [j, 'T-2']]) await db.query("insert into invoices (establishment_id, id, invoice_no, visit_id, patient_id, insurer_id, coverage_bp, insurer_status) values ($1,$2,$3,$4,$4,$4,5000,'pending')", [A, id, no, op()]);
  for (const id of [i, j]) await db.query("insert into invoice_lines (establishment_id, invoice_id, label, unit_minor, amount_htg) values ($1,$2,'Konsiltasyon',10000,10000)", [A, id]);
  await db.query("insert into invoice_discounts (establishment_id, id, invoice_id, amount_htg, reason, status, requested_by, decided_at) values ($1,$2,$3,2000,'Fanmi','approved',$4,now())", [A, z, i, u]);
  await db.exec("set session_replication_role = origin");
  let b = bal(await over()); assert.equal(b.services, -20000); assert.equal(b.discounts, 2000); assert.equal(b.patients, 18000);
  await db.query("update invoices set insurer_status = 'paid' where id = $1", [i]); await db.query("update invoices set status = 'void', void_reason = 'Erè' where id = $1", [j]);
  b = bal(await over()); assert.equal(b.services, -10000); assert.equal(b.patients, 4000); assert.equal(b.bank - (s0.bank || 0), 4000);
  const g = await rpc('alice', 'acc_journal', A, today, today, 'services'); assert.ok(!JSON.stringify(g).includes('Konsiltasyon'));
  await balanced();
});
