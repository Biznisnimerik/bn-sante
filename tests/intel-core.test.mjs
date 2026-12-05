import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, tabRows, observedDays, confidenceOf, expiryRisk, MIN_OBSERVED_DAYS } from '../src/core/intelligence.js';
import { createMemoryInventory } from '../src/data/memory-inventory.js';
import { createMemorySales } from '../src/data/memory-sales.js';
import { createMemoryIntelligence } from '../src/data/memory-intelligence.js';
import { demoInventory } from '../src/data/demo.js';
import { DICTS } from '../src/core/i18n.js';

const TODAY = '2026-12-03';
const daysAgo = (n) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - n * 864e5).toISOString().slice(0, 10);
const prod = (id, onHand, expiryIn = 400, extra = {}) => ({ id, name: id, base_unit: 'tablèt', status: 'active', min_stock: 0, units: [{ level: 'base', factor: 1 }, { level: 'box', factor: 10 }],
  lots: onHand ? [{ id: `l-${id}`, expiry: daysAgo(-expiryIn), on_hand: onHand }] : [], ...extra });
// vant chak jou ak menm kantite
const steady = (id, perDay, span, returned = 0) => ({ id, daily: Array.from({ length: span }, (_, i) => [i, perDay]), returned });
const hist = (products, days = 90, firstAgo = 89, incoming = []) => ({ today: TODAY, days, first_sale_day: daysAgo(firstAgo), products, incoming });
const run = (products, history, opts = {}) => analyze({ products, history, today: TODAY, ...opts });
const row = (res, id) => res.rows.find((r) => r.product.id === id);

test('anba 14 jou istwa: pa gen estimasyon, pa gen kantite', () => {
  const res = run([prod('a', 5)], hist([steady('a', 4, 10)], 90, 9));
  assert.equal(res.enough, false);
  assert.equal(res.observed, 10);
  assert.equal(row(res, 'a').status, 'nodata'); assert.equal(row(res, 'a').suggest, null);
  assert.equal(observedDays({ days: 90, first_sale_day: null }, TODAY), 0);
  assert.equal(run([prod('a', 5)], hist([], 90, 5)).rows[0].status, 'nodata');
  assert.ok(MIN_OBSERVED_DAYS >= 14);
});

test('pwodwi ki pral fini, kantite pou kòmande ak jou ki rete', () => {
  const res = run([prod('a', 20), prod('b', 2000), prod('c', 0)], hist([steady('a', 10, 90), steady('b', 10, 90), steady('c', 10, 90)]), { lead: 7, cover: 30 });
  const a = row(res, 'a');
  assert.equal(a.rate, 10); assert.equal(a.days_left, 2); assert.equal(a.status, 'risk'); assert.equal(a.confidence, 'high');
  assert.equal(a.suggest, 10 * 37 - 20);               // 350
  assert.deepEqual(a.suggest_units, [{ level: 'box', n: 35 }]);
  assert.equal(row(res, 'b').status, 'slow');          // 200 jou stòk
  assert.equal(row(res, 'c').status, 'out');
  assert.deepEqual(tabRows(res, 'risk').map((r) => r.product.id), ['c', 'a']);
  assert.deepEqual(tabRows(res, 'reorder').map((r) => r.product.id), ['c', 'a']);
});

test('kantite ki deja kòmande retire nan sa pou kòmande a, retou diminye vant', () => {
  const res = run([prod('a', 20)], hist([steady('a', 10, 90)], 90, 89, [{ id: 'a', qty: 300 }]));
  assert.equal(row(res, 'a').suggest, 50);              // 370 - 20 - 300
  const ret = run([prod('a', 20)], hist([steady('a', 10, 90, 90)]));   // 900 vann, 90 retounen
  assert.equal(row(ret, 'a').rate, 9);
});

test('konfyans ba: gen estimasyon men pa gen kantite pou kòmande', () => {
  const res = run([prod('a', 5)], hist([{ id: 'a', daily: [[1, 6], [3, 6]], returned: 0 }], 90, 20));
  const a = row(res, 'a');
  assert.equal(a.confidence, 'low'); assert.equal(a.suggest, null);
  assert.equal(confidenceOf(60, 15), 'high'); assert.equal(confidenceOf(28, 6), 'medium'); assert.equal(confidenceOf(100, 2), 'low');
});

test('pwodwi san vant: dousman si gen stòk, nòmal si pa gen', () => {
  const res = run([prod('a', 30), prod('b', 0)], hist([], 90, 89));
  assert.equal(row(res, 'a').status, 'slow'); assert.equal(row(res, 'b').status, 'ok');
  assert.deepEqual(tabRows(res, 'slow').map((r) => r.product.id), ['a']);
  const old = run([prod('a', 30)], hist([{ id: 'a', daily: [[80, 5]], returned: 0 }]));
  assert.equal(row(old, 'a').status, 'slow');
});

test('tandans: vant resan monte oswa bese', () => {
  const up = { id: 'a', daily: [...Array.from({ length: 28 }, (_, i) => [i, 10]), ...Array.from({ length: 30 }, (_, i) => [40 + i, 2])], returned: 0 };
  assert.equal(row(run([prod('a', 500)], hist([up])), 'a').trend, 'rising');
  const down = { id: 'a', daily: [...Array.from({ length: 28 }, (_, i) => [i, 1]), ...Array.from({ length: 50 }, (_, i) => [40 + i, 10])], returned: 0 };
  assert.equal(row(run([prod('a', 500)], hist([down])), 'a').trend, 'falling');
  assert.equal(row(run([prod('a', 500)], hist([steady('a', 5, 90)])), 'a').trend, 'stable');
  assert.equal(row(run([prod('a', 500)], hist([steady('a', 5, 40)], 90, 39)), 'a').trend, null);   // ak mwens pase 56 jou
});

test('risk ekspirasyon: lot ki pa ka vann anvan dat la (FEFO), lot ekspire pa konte', () => {
  const p = { ...prod('a', 0), lots: [{ id: 'l1', expiry: daysAgo(-20), on_hand: 100 }, { id: 'l2', expiry: daysAgo(-200), on_hand: 500 }, { id: 'l3', expiry: daysAgo(5), on_hand: 40 }] };
  const e = expiryRisk(p.lots, 2, TODAY);               // 2/jou: 20 jou = 40 vann → 60 rete nan l1
  assert.equal(e.unsold, 60); assert.equal(e.first, daysAgo(-20));
  assert.equal(expiryRisk(p.lots, 10, TODAY).unsold, 0);
  const res = run([p], hist([steady('a', 2, 90)]));
  assert.equal(row(res, 'a').expiring.unsold, 60);
  assert.deepEqual(tabRows(res, 'expiry').map((r) => r.product.id), ['a']);
});

test('pwodwi achive pa antre nan analiz la', () => {
  assert.equal(run([prod('a', 5, 400, { status: 'archived' })], hist([steady('a', 5, 90)])).rows.length, 0);
});

test('demo: istwa sentetik ki bay yon ti kontni nan chak onglè, apre sa vant demo antre', async () => {
  const inv = createMemoryInventory({ products: demoInventory() });
  const sales = createMemorySales(inv);
  const h = await createMemoryIntelligence(sales, inv).history(0, 90);
  const res = analyze({ products: (await inv.snapshot(0)).products, history: h, today: h.today });
  assert.equal(res.enough, true);
  assert.ok(res.summary.risk + res.summary.out + res.summary.watch > 0);
  assert.ok(res.summary.slow > 0); assert.ok(res.summary.reorder > 0);
  await assert.rejects(createMemoryIntelligence(sales, inv).history(0, 5), { key: 'inv.err.invalid_range' });
});

test('tradiksyon intel yo egal nan 3 lang', () => {
  const keys = (l) => Object.keys(DICTS[l]).filter((k) => /^intel\./.test(k));
  assert.ok(keys('ht').length > 30);
  assert.deepEqual(keys('fr'), keys('ht')); assert.deepEqual(keys('en'), keys('ht'));
});

test('ekran: plan san forecast wè kat ki bloke a, pa gen rezilta', async () => {
  const { intelScreen } = await import('../src/modules/intel-views.js');
  const { setLang } = await import('../src/core/i18n.js');
  setLang('ht');
  const state = { account: { role: 'owner', establishment: { name: 'Famasi' }, entitlement: { plan_code: 'basic', status: 'active' } }, online: true, sync: {}, queue: { pending: 0, review: 0 }, cart: new Map(),
    intel: { lead: 7, cover: 30, tab: 'risk', history: null, loadError: '', blocked: 'plan' }, inv: { data: null } };
  const out = String(intelScreen(state));
  assert.match(out, /href="#\/plans"/); assert.doesNotMatch(out, /data-intel="tab"/);
  const noRight = String(intelScreen({ ...state, account: { ...state.account, role: 'nobody' } }));
  assert.match(noRight, /empty/);
});
