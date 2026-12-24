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
for (const [n, role] of [['cash', 'cashier'], ['cash2', 'cashier'], ['mgr', 'manager'], ['phar', 'pharmacist'], ['stk', 'stock']]) {
  const inv = await rpc('alice', 'invite_member', A, `${n}@test.ht`, role);
  await rpc(n, 'accept_invitation', inv);
}
for (const [w, id] of [['alice', A], ['bob', B]]) await rpc(w, 'set_cash_mode', id, 'register');   // tès sa yo verifye règ kès la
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

test('san kès louvri pa gen vant; yon sèl kès louvri pa moun; wòl yo respekte', async () => {
  await fails(sell('cash', cart([[P, 1]])), /BN:cash_closed/);
  await fails(open('stk'), /BN:forbidden/);
  await fails(rpc('cash', 'open_cash', A, randomUUID(), { HTG: -1 }), /BN:invalid_amount/);
  await open('cash'); await open('alice', 0); await open('mgr', 0);
  await fails(open('cash'), /BN:cash_already_open/);
});

let first;
test('FEFO: sa ki pral ekspire a soti anvan; monnen, resi ak pri acha anrejistre', async () => {
  first = await sell('cash', cart([[P, 2, 'box']]), { payments: [cashPay(10000)] });   // 2 bwat x 45.00 = 90.00
  assert.equal(first.receipt_no, 1);
  assert.equal(first.change_minor, 1000);
  assert.deepEqual(await lots(P), { LATE: 95, SOON: 0 });
  const d = await detail('cash', first.sale_id);
  assert.equal(d.total_minor, 9000);
  assert.equal(d.lines[0].unit_price_minor, 4500);
  assert.equal(d.establishment.name, 'Famasi A');
  const costs = (await db.query('select cost_minor::int c from sale_costs where sale_id=$1 order by 1', [first.sale_id])).rows;
  assert.deepEqual(costs.map((r) => r.c), [1000, 1500]);
});
test('menm operasyon an de fwa pa vann de fwa; menm id ak lòt panye refize', async () => {
  const op = randomUUID(), c = cart([[P, 3]]);
  const a = await sell('cash', c, { op, total: 1500 }), b = await sell('cash', c, { op, total: 1500 });
  assert.deepEqual(a, b);
  assert.deepEqual(await lots(P), { LATE: 92, SOON: 0 });
  await fails(sell('cash', cart([[P, 4]]), { op }), /BN:operation_conflict/);
});
test('sèvè a deside pri a; stock ensifizan ak lo ekspire pa pase; anyen pa rete mwatye ekri', async () => {
  await fails(sell('cash', cart([[P, 1]]), { total: 1 }), /BN:price_changed/);
  await fails(sell('cash', cart([[P, 93]])), /BN:stock_insufficient/);
  const X = await make('Ekspire', 100, [['E1', 5, 10]]);
  await db.query('update lots set expiry_date = $1 where product_id = $2', [day(-2), X]);
  const before = (await one('select count(*)::int n from sales')).n;
  await fails(sell('cash', cart([[P, 1], [X, 1]])), /BN:stock_insufficient/);
  assert.equal((await one('select count(*)::int n from sales')).n, before);
  assert.deepEqual(await lots(P), { LATE: 92, SOON: 0 });
});
test('de liy menm pwodwi a (bwat + inite) mache ansanm', async () => {
  const D = await make('Doub', 100, [['D1', 12, 100], ['D2', 12, 200]]);
  await sell('cash', cart([[D, 1, 'box'], [D, 5]]));
  assert.deepEqual(await lots(D), { D1: 0, D2: 9 });
});
test('deviz: san to pa gen vant; peman USD konvèti epi monnen an HTG', async () => {
  await fails(sell('cash', cart([[usdP, 1]])), /BN:rate_missing/);
  await fails(rpc('cash', 'save_sales_settings', A, { usd_rate: 130000000 }), /BN:forbidden/);
  await fails(rpc('mgr', 'save_sales_settings', A, { usd_rate: 130000000 }), /BN:forbidden/);
  await rpc('alice', 'save_sales_settings', A, { usd_rate: 130000000 });
  await fails(rpc('mgr', 'save_sales_settings', A, { max_discount_bp: 500 }), /BN:forbidden/);
  assert.equal((await quote('cash', cart([[usdP, 1]]))).total_minor, 26000);   // US$2 x 130
  const s = await sell('cash', cart([[usdP, 1]]), { payments: [cashPay(500, 'USD')] });   // US$5 = 650 G
  assert.equal(s.change_minor, 39000);
});
test('peman: manke, twòp mobil, referans obligatwa ak san doub', async () => {
  const c = cart([[P, 2]]);
  const moncash = (amount_minor, reference) => ({ method: 'moncash', currency: 'HTG', amount_minor, reference });
  await fails(sell('cash', c, { payments: [cashPay(999)] }), /BN:payment_short/);
  await fails(sell('cash', c, { payments: [moncash(1000, '')] }), /BN:reference_required/);
  await fails(sell('cash', c, { payments: [moncash(1100, 'MC-1')] }), /BN:payment_over/);
  await fails(sell('cash', c, { payments: [{ ...moncash(1000, 'MC-1'), currency: 'USD' }] }), /BN:invalid_payment/);
  await sell('cash', c, { payments: [moncash(600, 'MC-1'), cashPay(500)] });
  await fails(sell('cash', c, { payments: [moncash(1000, ' mc-1 ')] }), /mobile_reference_once/);
});

const approve = async (who, c, requester = 'cash') => {
  const id = randomUUID();
  await rpc(requester, 'request_approval', A, id, c);
  await rpc(who, 'decide_approval', A, id, true);
  return id;
};
test('rabè: anba limit la lib; anwo li mande apwobasyon ki mare ak menm panye a, yon sèl fwa', async () => {
  await rpc('alice', 'save_sales_settings', A, { max_discount_bp: 500 });
  assert.deepEqual((await quote('cash', cart([[P, 10]], { discount_bp: 500 }))).needs, []);
  const big = cart([[P, 10]], { discount_bp: 2000 });
  assert.deepEqual((await quote('cash', big)).needs, ['discount']);
  assert.deepEqual((await quote('mgr', big)).needs, []);
  await fails(sell('cash', big), /BN:approval_required/);
  const id = randomUUID();
  await rpc('cash', 'request_approval', A, id, big);
  await fails(sell('cash', { ...big, approval_id: id }), /BN:approval_invalid/);   // poko apwouve
  await fails(rpc('cash', 'decide_approval', A, id, true), /BN:forbidden/);
  await fails(rpc('cash2', 'decide_approval', A, id, true), /BN:forbidden/);
  await fails(rpc('phar', 'decide_approval', A, id, true), /BN:forbidden/);
  assert.equal((await snap('mgr')).approvals.find((a) => a.id === id).can_decide, true);
  await rpc('mgr', 'decide_approval', A, id, true);
  await fails(sell('cash', { ...cart([[P, 20]], { discount_bp: 2000 }), approval_id: id }), /BN:approval_invalid/);   // lòt panye
  await fails(sell('cash2', { ...big, approval_id: id }), /BN:cash_closed|BN:approval_invalid/);
  const s = await sell('cash', { ...big, approval_id: id });
  const d = await detail('cash', s.sale_id);
  assert.equal(d.discount_minor, 1000);
  assert.equal(d.total_minor, 4000);
  assert.equal(d.approved, true);
  await fails(sell('cash', { ...big, approval_id: id }), /BN:approval_invalid/);
});
test('pwodwi reglemante: famasyen ka apwouve; kesye pou kont li pa ka vann li', async () => {
  const c = cart([[R, 1]]);
  assert.deepEqual((await quote('cash', c)).needs, ['regulated']);
  await fails(sell('cash', c), /BN:approval_required/);
  await sell('cash', { ...c, approval_id: await approve('phar', c) });
});

let customer, creditSale;
test('kredi: kliyan obligatwa; limit la respekte; sèl apwobatè chanje limit', async () => {
  customer = randomUUID();
  await rpc('cash', 'save_customer', A, { id: customer, name: 'Jan Batis', phone: '3700-0000' });
  await rpc('cash', 'save_customer', A, { id: customer, name: 'Jan Batis', phone: '3700-0000' });
  await fails(rpc('cash', 'save_customer', A, { id: customer, name: 'Jan Batis', credit_limit_minor: 999999 }), /BN:forbidden/);
  await fails(sell('cash', cart([[P, 2]], { credit_minor: 1000 })), /BN:customer_required/);
  await fails(sell('cash', cart([[P, 2]], { credit_minor: 1000, customer_id: customer })), /BN:approval_required/);
  await rpc('mgr', 'save_customer', A, { id: customer, name: 'Jan Batis', phone: '3700-0000', credit_limit_minor: 1500 });
  creditSale = await sell('cash', cart([[P, 4]], { credit_minor: 1200, customer_id: customer }));   // 2000: 1200 dèt, 800 kach
  await fails(sell('cash', cart([[P, 2]], { credit_minor: 1000, customer_id: customer })), /BN:approval_required/);
  assert.equal((await snap('cash')).customers[0].balance_minor, 1200);
});
test('peman dèt: pa ka depase balans lan', async () => {
  const pay = (amount_minor, op = randomUUID()) => rpc('cash', 'record_debt_payment', A, op, customer, cashPay(amount_minor));
  await fails(pay(1300), /BN:payment_over/);
  const op = randomUUID();
  assert.equal((await pay(200, op)).balance_minor, 1000);
  assert.equal((await pay(200, op)).balance_minor, 1000);
});

let back;
test('retou: ranbouse dèt la anvan; pwodwi a rete an karantèn, stock la pa chanje', async () => {
  const before = await lots(P);
  const ret = (who, q, method = 'cash', sale = creditSale.sale_id) =>
    rpc(who, 'return_sale', A, randomUUID(), sale, [{ line_no: 1, quantity: q }], 'Kliyan retounen', method);
  await fails(ret('cash', 1), /BN:forbidden/);
  await fails(ret('mgr', 5), /BN:return_too_many/);
  back = await ret('mgr', 3);   // 1500: dèt 1000 (balans la), lajan 500
  assert.deepEqual([back.refund_minor, back.debt_part_minor, back.money_minor], [1500, 1000, 500]);
  assert.deepEqual(await lots(P), before);
  assert.equal((await snap('mgr')).quarantine.length, 1);
  assert.equal((await snap('mgr')).customers[0].balance_minor, 0);
  await fails(ret('mgr', 2), /BN:return_too_many/);
  await fails(rpc('mgr', 'void_sale', A, randomUUID(), creditSale.sale_id, 'erè kès'), /BN:has_returns/);
});
test('karantèn: se famasyen/manadjè ki deside; remèt nan stock yon sèl fwa', async () => {
  const q = (await snap('phar')).quarantine[0];
  const before = (await lots(P)).LATE;
  const decide = (who, d, note = null) => rpc(who, 'decide_return', A, randomUUID(), q.id, d, note);
  await fails(decide('cash', 'restock'), /BN:forbidden/);
  await fails(decide('phar', 'discard'), /BN:note_required/);
  await decide('phar', 'restock');
  assert.equal((await lots(P)).LATE, before + 3);
  await fails(decide('mgr', 'restock'), /BN:already_decided/);
  assert.equal((await snap('phar')).quarantine.length, 0);
});

test('anilasyon: stock, lajan ak dèt tounen; vant lan rete nan istorik la', async () => {
  const before = await lots(P);
  const exp = (await snap('mgr')).sessions.find((s) => s.email === 'cash@test.ht').expected.HTG;
  const s = await sell('cash', cart([[P, 2]]), { payments: [cashPay(2000)] });
  await fails(rpc('cash', 'void_sale', A, randomUUID(), s.sale_id, 'erè kès'), /BN:forbidden/);
  await fails(rpc('mgr', 'void_sale', A, randomUUID(), s.sale_id, ''), /check/);
  await rpc('mgr', 'void_sale', A, randomUUID(), s.sale_id, 'erè kès');
  assert.deepEqual(await lots(P), before);
  assert.equal((await snap('mgr')).sessions.find((x) => x.email === 'cash@test.ht').expected.HTG, exp);
  assert.ok((await detail('cash', s.sale_id)).void);
  await fails(rpc('mgr', 'void_sale', A, randomUUID(), s.sale_id, 'ankò'), /BN:already_voided/);
});

test('fèmti kès: kesye a konte san li pa wè montan atann nan; apre sa pa gen anilasyon', async () => {
  const mine = (await snap('cash')).session;
  assert.equal(mine.expected, undefined);
  assert.equal((await snap('cash')).sessions[0].expected, null);
  const money = (await one(`select coalesce(sum(amount_minor),0)::int s from money_moves where session_id=$1 and method='cash' and currency='HTG'`, [mine.id])).s;
  await fails(rpc('cash2', 'close_cash', A, randomUUID(), mine.id, { HTG: 0 }, null), /BN:forbidden/);
  const r = await rpc('cash', 'close_cash', A, randomUUID(), mine.id, { HTG: 100000, USD: 500 }, 'fen jounen');
  assert.equal(r.expected.HTG, 100000 + money);
  assert.equal(r.expected.USD, 500);
  await fails(rpc('cash', 'close_cash', A, randomUUID(), mine.id, { HTG: 0 }, null), /BN:cash_closed/);
  await fails(rpc('mgr', 'void_sale', A, randomUUID(), first.sale_id, 'twò ta'), /BN:void_closed/);
  await fails(sell('cash', cart([[P, 1]])), /BN:cash_closed/);
});

test('taks: etenn pa defo; enkli oswa anplis; pwodwi egzante', async () => {
  await rpc('cash', 'open_cash', A, randomUUID(), { HTG: 100000, USD: 500 });   // = dènye kont
  assert.equal((await quote('cash', cart([[P, 10]]))).tax_minor, 0);
  await rpc('alice', 'save_sales_settings', A, { tax_enabled: true });
  let q = await quote('cash', cart([[P, 11]]));
  assert.deepEqual([q.total_minor, q.tax_minor], [5500, 500]);
  await rpc('alice', 'save_sales_settings', A, { tax_included: false });
  q = await quote('cash', cart([[P, 11]]));
  assert.deepEqual([q.total_minor, q.tax_minor], [6050, 550]);
  await fails(rpc('mgr', 'set_product_tax', A, P, true), /BN:forbidden/);
  await rpc('alice', 'set_product_tax', A, P, true);
  assert.equal((await quote('cash', cart([[P, 11]]))).total_minor, 5500);
});
test('rabè sou plizyè liy: sòm liy yo egal total la; retou an plizyè fwa bay egzakteman liy lan', async () => {
  const T = await make('Tyè', 333, [['T1', 100, 100]]);
  const c = cart([[T, 3], [T, 7], [T, 1]], { discount_bp: 333 });
  const s = await sell('alice', c);
  const d = await detail('alice', s.sale_id);
  assert.equal(d.lines.reduce((n, l) => n + l.total_minor, 0), d.total_minor);
  let sum = 0;
  for (let i = 0; i < 7; i++) sum += (await rpc('alice', 'return_sale', A, randomUUID(), s.sale_id, [{ line_no: 2, quantity: 1 }], 'retou', 'cash')).refund_minor;
  assert.equal(sum, d.lines[1].total_minor);
});

test('izolasyon: yon lòt famasi pa wè ni manyen anyen; pa gen aksè dirèk sou tablo yo', async () => {
  for (const [fn, ...args] of [['sales_snapshot', A], ['sales_list', A], ['sale_detail', A, first.sale_id], ['quote_sale', A, cart([[P, 1]])],
    ['create_sale', A, randomUUID(), cart([[P, 1]])], ['void_sale', A, randomUUID(), first.sale_id, 'xxx'], ['open_cash', A, randomUUID(), { HTG: 0 }],
    ['save_customer', A, { id: customer, name: 'Vòlè' }], ['record_debt_payment', A, randomUUID(), customer, cashPay(1)]]) {
    await fails(rpc('bob', fn, ...args), /BN:forbidden/, fn);
  }
  await open('bob', 0, B);
  await fails(sell('bob', cart([[P, 1]]), { ph: B, total: 500 }), /BN:not_found/);
  await fails(rpc('bob', 'sale_detail', B, first.sale_id), /BN:not_found/);
  for (const t of ['sales', 'sale_lines', 'sale_costs', 'money_moves', 'customers', 'cash_sessions', 'sales_settings', 'customer_entries']) {
    await fails(as('alice', `select * from public.${t}`), /permission denied/);
    await fails(as(null, `select * from public.${t}`, [], 'anon'), /permission denied/);
  }
  await fails(as(null, 'select sales_snapshot($1)', [A], 'anon'), /permission denied/);
  await fails(as('alice', `select private.next_no($1,'receipt')`, [A]), /permission denied/);
  await fails(db.query('update sales set total_minor = 0'), /ajoute sèlman/);
  await fails(db.query('delete from money_moves'), /ajoute sèlman/);
});
test('nimero mouvman ak resi yo pa famasi: B pa ka devine aktivite A', async () => {
  const Q = await make('Pwodwi B', 100, [['B1', 5, 100]], {}, B, 'bob');
  assert.equal((await one('select min(id)::int m from stock_movements where establishment_id=$1', [B])).m, 1);
  const s = await sell('bob', cart([[Q, 1]]), { ph: B });
  assert.equal(s.receipt_no, 1);
});
test('kesye wè sèlman vant pa li; manadjè wè tout', async () => {
  const mine = await rpc('cash', 'sales_list', A), all = await rpc('mgr', 'sales_list', A);
  assert.ok(all.length > mine.length);
  await rpc('cash2', 'open_cash', A, randomUUID(), { HTG: 100000, USD: 500 });
  assert.equal((await rpc('cash2', 'sales_list', A)).length, 0);
  await fails(detail('cash2', first.sale_id), /BN:not_found/);
  await fails(rpc('stk', 'sales_snapshot', A), /BN:forbidden/);
});
test('retou: menm liy ekri plizyè fason pa ranbouse plizyè fwa', async () => {
  const id = await make('Dwb liy', 500, [['D1', 10, 300]]);
  const sale = await sell('alice', cart([[id, 2]]));
  for (const bad of [[{ line_no: '1', quantity: 2 }, { line_no: '01', quantity: 2 }], [{ line_no: 1, quantity: 1 }, { line_no: 1, quantity: 1 }], [{ line_no: '1', quantity: 1 }], [{ line_no: 1.5, quantity: 1 }]]) {
    await fails(rpc('alice', 'return_sale', A, randomUUID(), sale.sale_id, bad, 'test dwb', 'cash'), /BN:invalid_quantity/).catch((e) => { throw new Error(JSON.stringify(bad) + ' ' + e.message); });
  }
  const ok = await rpc('alice', 'return_sale', A, randomUUID(), sale.sale_id, [{ line_no: 1, quantity: 2 }], 'bon retou', 'cash');
  assert.equal(Number(ok.refund_minor), (await detail('alice', sale.sale_id)).total_minor);
});

test('kès: lajan ouvèti a se dènye kont; famasyen ka ouvri kès', async () => {
  await rpc('phar', 'open_cash', A, randomUUID(), { HTG: 100000, USD: 500 });
  const mine = (await snap('phar')).session;
  await rpc('phar', 'close_cash', A, randomUUID(), mine.id, { HTG: 5000 });
  assert.equal((await snap('phar')).last_counted.HTG, 5000);
  await fails(open('phar', 0), /BN:opening_mismatch/);
  await fails(open('phar', 4999), /BN:opening_mismatch/);
  await open('phar', 5000);
});

test('paritè: kalkil JavaScript la bay egzakteman menm santim ak sèvè a sou panye o aza', async () => {
  let seed = 7;
  const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push(await make(`Paritè ${i}`, 1 + rnd(99999), [[`X${i}`, 500, 300]]));
  await rpc('alice', 'set_product_tax', A, ids[1], true);
  await rpc('alice', 'set_product_tax', A, ids[4], true);
  let compared = 0;
  for (const tax of [{ tax_enabled: false }, { tax_enabled: true, tax_included: true, tax_rate_bp: 1000 }, { tax_enabled: true, tax_included: false, tax_rate_bp: 1275 }]) {
    await rpc('alice', 'save_sales_settings', A, tax);
    const settings = (await snap('alice')).settings;
    for (let n = 0; n < 25; n++) {
      const lines = ids.slice(0, 1 + rnd(6)).map((id) => [id, 1 + rnd(9)]);
      const bp = n % 5 === 0 ? 0 : rnd(10001);
      const server = await quote('alice', cart(lines, { discount_bp: bp }));
      const local = totals(server.lines.map((l) => ({ unit_price_minor: l.unit_price_minor, quantity: l.quantity, tax_exempt: ids.indexOf(l.product_id) === 1 || ids.indexOf(l.product_id) === 4 })), bp, settings);
      for (const key of ['subtotal_minor', 'discount_minor', 'tax_minor', 'total_minor']) assert.equal(local[key], server[key], `${key} bp=${bp} ${JSON.stringify(tax)}`);
      local.lines.forEach((l, k) => { for (const key of ['gross_minor', 'discount_minor', 'tax_minor', 'total_minor']) assert.equal(l[key], server.lines[k][key], `liy ${k} ${key}`); });
      compared++;
    }
  }
  assert.equal(compared, 75);
  await rpc('alice', 'save_sales_settings', A, { tax_enabled: false, tax_included: true, tax_rate_bp: 1000 });
});

test('plan ki fini: lekti rete, vant bloke', async () => {
  await db.query(`update establishments set trial_ends_at = now() - interval '1 day' where id=$1`, [B]);
  await db.query(`alter table subscription_payments disable trigger payments_append_only`);
  await db.query(`update subscription_payments set period_start = now() - interval '60 days', period_end = now() - interval '30 days' where establishment_id=$1`, [B]);
  await db.query(`alter table subscription_payments enable trigger payments_append_only`);
  assert.ok(await snap('bob', B));
  await fails(rpc('bob', 'open_cash', B, randomUUID(), { HTG: 0 }), /BN:read_only/);
});

test('mòd vann dirèk: san kès ouvè, sèvè a ouvri yon kès dirèk; mòd kès la toujou mande kès', async () => {
  const u = 'cash2';
  await db.query(`update public.cash_sessions set closed_at = now(), closed_by = opened_by where establishment_id = $1 and opened_by = $2 and closed_at is null`, [A, U[u]]);
  await fails(sell(u, cart([[P, 1]])), /BN:cash_closed/);
  await fails(rpc('cash', 'set_cash_mode', A, 'direct'), /42501|forbidden/);
  await rpc('alice', 'set_cash_mode', A, 'direct');
  await sell(u, cart([[P, 1]]));
  await sell(u, cart([[P, 1]]));
  const s = await one(`select count(*)::int n, bool_and(is_direct) d from public.cash_sessions where establishment_id = $1 and opened_by = $2 and closed_at is null`, [A, U[u]]);
  assert.deepEqual(s, { n: 1, d: true });
  await rpc('alice', 'set_cash_mode', A, 'register');
});

test('0044: nouvo etablisman vann dirèk; yon moun ka ouvri yon vrè kès kanmenm, epi tounen vann dirèk', async () => {
  const C = await rpc('phar', 'create_establishment', 'Famasi C', city);
  const id = await rpc('phar', 'save_product', C, product('Krèm po', 700, { category: 'cosmetic' }));
  await rpc('phar', 'stock_in', C, randomUUID(), { product_id: id, level: 'base', quantity: 9, lot_number: 'K1', expiry: day(300) });
  const buy = () => sell('phar', cart([[id, 1]]), { ph: C });
  const sess = async () => (await db.query('select is_direct d, closed_at is null o, counted from public.cash_sessions where establishment_id=$1 order by opened_at', [C])).rows;
  await buy(); assert.deepEqual(await sess(), [{ d: true, o: true, counted: null }]);
  await open('phar', 5000, C); await buy();
  assert.deepEqual((await sess()).map((x) => [x.d, x.o]), [[true, false], [false, true]]);
  await fails(open('phar', 5000, C), /BN:cash_already_open/);
  const s = await one('select id from public.cash_sessions where establishment_id=$1 and closed_at is null', [C]);
  const r = await rpc('phar', 'close_cash', C, randomUUID(), s.id, { HTG: 5700 }, null);
  assert.equal(r.expected.HTG, 5700);
  await buy(); assert.equal((await sess()).length, 3);
  await fails(rpc('phar', 'save_product', C, product('X', 1, { category: 'zam' })), /check|invalid/);
});
