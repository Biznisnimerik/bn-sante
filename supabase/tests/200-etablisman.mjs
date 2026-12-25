// 100 famasi + 100 klinik ki travay ansanm nan yon sèl baz LOKAL (PGlite, menm migrasyon ak vrè a). Pa janm touche Supabase.
// node supabase/tests/200-etablisman.mjs [kantite chak] : pa nan `npm test`, paske li pran plis pase yon minit.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID as op } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

const N = +(process.argv[2] || 100), PRODUCTS = 25, SALES = 20, PATIENTS = 12;
const src = await readFile(new URL('./sales.test.mjs', import.meta.url), 'utf8'), at = src.indexOf('await db.exec(`');
const db = new PGlite();
await db.exec(src.slice(at + 15, src.indexOf('`);', at)));
await db.exec(await readFile(new URL('../setup.sql', import.meta.url), 'utf8'));
const time = {}, U = {}, one = async (q, p) => (await db.query(q, p)).rows[0], t0 = Date.now();
const user = async (n) => { U[n] = op(); await db.query('insert into auth.users values ($1,$2,now())', [U[n], `${n}@test.ht`]); return n; };
async function as(who, sql, params = [], role = 'authenticated') {
  await db.query(`select set_config('test.uid', $1, false)`, [who ? U[who] : '']); await db.exec(`set role ${role}`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); }
}
async function rpc(who, fn, ...a) {
  const s = performance.now(), r = await as(who, `select ${fn}(${a.map((_, i) => `$${i + 1}`)}) r`, a.map((x) => (x && typeof x === 'object' ? JSON.stringify(x) : x)));
  (time[fn] ??= []).push(performance.now() - s); return r[0].r;
}
const refused = async (p, what) => { let e; try { await p; } catch (x) { e = x; } assert.ok(e, `${what}: li te dwe refize`); assert.match(`${e.code} ${e.message}`, /42501|P0002|not_found|permission|aksè|dwa|jwenn/i, `${what}: ${e.code} ${e.message}`); };
const day = (n) => new Date(Date.now() - 5 * 36e5 + n * 864e5).toISOString().slice(0, 10), today = day(0);
const city = (await one('select id from public.cities where not is_other limit 1')).id;
const hire = async (o, id, n, role) => { await user(n); await rpc(n, 'accept_invitation', await rpc(o, 'invite_member', id, `${n}@test.ht`, role)); return n; };
const htg = (amount_minor) => [{ method: 'cash', currency: 'HTG', amount_minor }];

const shops = [], clinics = [];
async function pharmacy(i) {
  const o = await user(`f${i}`), id = await rpc(o, 'create_establishment', `Famasi ${i}`, city), cash = await hire(o, id, `f${i}k`, 'cashier'), P = [], sup = op();
  for (let k = 0; k < PRODUCTS; k++) P.push(await rpc(o, 'save_product', id, { name: `Pwodwi ${k}`, category: 'pain', base_unit: 'inite', currency: 'HTG', min_stock: 5, units: [{ level: 'base', factor: 1, price_minor: 1000 + k * 100 + i }] }));
  await rpc(o, 'save_supplier', id, { id: sup, name: 'Founisè' });
  await rpc(o, 'receive_goods', id, op(), { supplier_id: sup, currency: 'HTG', lines: P.map((p) => ({ product_id: p, level: 'base', quantity: 100, unit_cost_minor: 600, lot_number: 'L1', expiry: day(300) })) });
  const cust = await rpc(o, 'save_customer', id, { id: op(), name: 'Kliyan', credit_limit_minor: 1e7 });
  let sales = 0, debt = 0, sold = 0, last;
  for (let s = 0; s < SALES; s++) {
    const lines = [0, 1, 2].map((j) => ({ product_id: P[(s + j * 7) % PRODUCTS], quantity: 1 + ((s + j) % 3), level: 'base' })), who = s % 2 ? cash : o;
    const hand = lines.reduce((t, l) => t + l.quantity * (1000 + P.indexOf(l.product_id) * 100 + i), 0), credit = s % 5 === 4 ? 500 : 0, c = { lines, ...(credit ? { customer_id: cust, credit_minor: credit } : {}) };
    assert.equal((await rpc(who, 'quote_sale', id, c)).total_minor, hand, 'total vant lan');
    const x = op(), sale = { ...c, expected_total_minor: hand, payments: htg(hand - credit) }; last = await rpc(who, 'create_sale', id, x, sale);
    if (!s) assert.equal((await rpc(who, 'create_sale', id, x, sale)).sale_id, last.sale_id, 'menm operasyon 2 fwa = 1 vant');
    sales += hand; debt += credit; sold += lines.reduce((t, l) => t + l.quantity, 0); last = { ...last, hand, credit, n: lines.reduce((t, l) => t + l.quantity, 0) };
  }
  await rpc(o, 'void_sale', id, op(), last.sale_id, 'Erè nan panye a'); sales -= last.hand; debt -= last.credit; sold -= last.n;
  await rpc(o, 'add_expense', id, op(), { category: 'rent', amount_minor: 5000, currency: 'HTG', spent_on: today, method: 'cash' });
  shops.push({ i, id, o, cash, P, sales, debt, sold });
}
async function clinic(i) {
  const o = await user(`k${i}`), id = (await as(o, `select create_establishment($1,$2,null,'clinic') r`, [`Klinik ${i}`, city]))[0].r;
  const [doc, rec, kes] = [await hire(o, id, `k${i}d`, 'doctor'), await hire(o, id, `k${i}r`, 'receptionist'), await hire(o, id, `k${i}c`, 'cashier')];
  const price = 50000 + i, svc = await rpc(o, 'save_service', id, null, 'Konsiltasyon', null, price), pats = []; let paid = 0;
  for (let n = 0; n < PATIENTS; n++) {
    const r = await rpc(rec, 'save_patient', id, op(), { first_name: `Rose${n}`, last_name: `Pierre${i}`, sex: 'F', birth_date: `19${60 + n}-05-01`, phone: `3712-${String(n).padStart(4, '0')}` }), pid = r.id ?? r.patient?.id;
    if (!n) assert.match(JSON.stringify(r), /-000001"/, 'chak klinik kòmanse dosye l nan 000001');
    const v = (await rpc(rec, 'check_in', id, op(), pid, svc)).visit;
    await rpc(doc, 'save_note', id, op(), v.id, { subjective: 'Lafyèv', diagnosis: 'Malarya', icd10: 'b54' });
    await rpc(doc, 'create_prescription', id, op(), v.id, [{ drug: 'Paracétamol 500 mg', dose: 500, dose_unit: 'mg', route: 'po', frequency: '3 fwa pa jou', duration_days: 3, quantity: 9 }]);
    const inv = await rpc(rec, 'visit_invoice', id, v.id); assert.equal(inv.totals.due, price);
    if (n % 3) { await rpc(kes, 'pay_invoice', id, op(), inv.id, htg(price)); paid += price; }
    pats.push(pid);
  }
  clinics.push({ i, id, o, doc, rec, kes, pats, paid, owed: price * Math.ceil(PATIENTS / 3), svc });
}
// youn apre lòt, melanje: famasi 1, klinik 1, famasi 2...
for (let i = 1; i <= N; i++) { await pharmacy(i); await clinic(i); if (i % 25 === 0) console.log(`${i} famasi + ${i} klinik, ${Math.round((Date.now() - t0) / 1000)} s`); }

// 1. chif yo: chak etablisman jwenn pwòp chif pa l
for (const s of shops) {
  const a = Object.fromEntries((await rpc(s.o, 'acc_overview', s.id, today, today)).accounts.map((x) => [x.key, x.open + x.debit - x.credit]));
  assert.equal(a.sales, -s.sales); assert.equal(a.customers || 0, s.debt); assert.equal(a.stock, (PRODUCTS * 100 - s.sold) * 600); assert.equal(a.cash, s.sales - s.debt - 5000);
  assert.equal(Object.values(a).reduce((x, y) => x + y, 0), 0, 'kontablite a balanse');
}
for (const c of clinics) {
  const a = Object.fromEntries((await rpc(c.o, 'acc_overview', c.id, today, today)).accounts.map((y) => [y.key, y.open + y.debit - y.credit]).filter(([, v]) => v));
  if (c.i === 1) console.log('kontablite klinik 1', a);
  assert.equal(a.cash, c.paid); assert.equal(Object.values(a).reduce((p, q) => p + q, 0), 0); assert.ok(Object.values(a).includes(c.owed), 'sa pasyan yo dwe');
  assert.equal((await rpc(c.rec, 'search_patients', c.id, 'pierre')).length > 0, true);
  assert.equal((await rpc(c.o, 'queue_today', c.id)) !== null, true);
}
console.log('chif: tout bon');

// 2. separasyon: mèt yon etablisman eseye antre lakay vwazen l
const tables = (await db.query(`select c.table_name n from information_schema.columns c join information_schema.tables t using (table_schema, table_name) where c.table_schema='public' and c.column_name='establishment_id' and t.table_type='BASE TABLE'`)).rows.map((r) => r.n);
let tries = 0, readable = 0;
for (let i = 0; i < N; i++) {
  const s = shops[i], c = clinics[i], s2 = shops[(i + 1) % N], c2 = clinics[(i + 1) % N];
  if (N > 1) for (const [w, p] of [
    ['wè stock', rpc(s.o, 'inventory_snapshot', s2.id)], ['wè kontablite', rpc(s.o, 'acc_overview', s2.id, today, today)], ['vann', rpc(s.cash, 'quote_sale', s2.id, { lines: [{ product_id: s2.P[0], quantity: 1, level: 'base' }] })],
  ].map(([w, p]) => [w, p])) { await refused(p, w); tries++; }
  if (N > 1) { await refused(rpc(c.doc, 'patient_file', c2.id, c2.pats[0]), 'dosye vwazen'); await refused(rpc(c.doc, 'patient_file', c.id, c2.pats[0]), 'dosye vwazen ak pwòp id'); await refused(rpc(s.o, 'search_patients', c2.id, 'pierre'), 'famasi chèche pasyan'); tries += 3; }
}
for (const who of [shops[0].o, shops.at(-1).cash, clinics[0].o, clinics.at(-1).doc]) {
  const mine = [...shops, ...clinics].find((x) => [x.o, x.cash, x.doc].includes(who)).id;
  for (const t of tables) { try { assert.equal((await as(who, `select count(*)::int n from public.${t} where establishment_id <> $1`, [mine]))[0].n, 0, `${who} wè ${t} lòt moun`); readable++; } catch (e) { if (e.code !== '42501') throw e; } }
}
for (const t of tables) { try { assert.equal((await as(null, `select count(*)::int n from public.${t}`, [], 'anon'))[0].n, 0, `anon wè ${t}`); } catch (e) { if (e.code !== '42501') throw e; } }
console.log(`separasyon: ${tries} esè refize, ${tables.length} tab gade (${readable} lekti, 0 liy lòt moun)`);

// 3. vitès: premye 10% apèl yo kont dènye 10% yo
const mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
console.log('vitès (ms, mitan): fonksyon, kantite, kòmansman, fen');
for (const [f, a] of Object.entries(time).filter(([, a]) => a.length >= N).sort((x, y) => mid(y[1].slice(-Math.ceil(y[1].length / 10))) - mid(x[1].slice(-Math.ceil(x[1].length / 10)))).slice(0, 12)) { const k = Math.ceil(a.length / 10); console.log(' ', f, a.length, mid(a.slice(0, k)).toFixed(1), mid(a.slice(-k)).toFixed(1)); }
const c = await one(`select (select count(*) from establishments)::int e, (select count(*) from products)::int p, (select count(*) from sales)::int s, (select count(*) from patients)::int pa, (select count(*) from visits)::int v`);
console.log(JSON.stringify(c), Math.round((Date.now() - t0) / 1000) + ' s');
