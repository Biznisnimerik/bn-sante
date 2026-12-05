import test from 'node:test';
import assert from 'node:assert/strict';
import { periodRange, validRange, groupDaily, marginPct, addDays } from '../src/core/finance.js';
import { createMemoryInventory } from '../src/data/memory-inventory.js';
import { createMemorySales } from '../src/data/memory-sales.js';
import { createMemoryFinance, haitiDay } from '../src/data/memory-finance.js';
import { demoInventory } from '../src/data/demo.js';
import { DICTS } from '../src/core/i18n.js';

test('peryòd: jodi, semèn, mwa, mwa pase', () => {
  assert.deepEqual(periodRange('today', '2026-12-03'), { from: '2026-12-03', to: '2026-12-03' });
  assert.deepEqual(periodRange('week', '2026-12-03'), { from: '2026-11-27', to: '2026-12-03' });
  assert.deepEqual(periodRange('month', '2026-12-03'), { from: '2026-12-01', to: '2026-12-03' });
  assert.deepEqual(periodRange('lastmonth', '2026-03-10'), { from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(periodRange('lastmonth', '2026-01-05'), { from: '2025-12-01', to: '2025-12-31' });
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
});

test('validRange refize move dat, lòd ak plis pase 400 jou', () => {
  assert.equal(validRange('2026-01-01', '2026-01-31'), true);
  assert.equal(validRange('2026-02-01', '2026-01-31'), false);
  assert.equal(validRange('2026-13-01', '2026-13-02'), false);
  assert.equal(validRange('', '2026-01-01'), false);
  assert.equal(validRange('2025-01-01', '2026-12-31'), false);
});

test('groupDaily: jou, semèn (lendi) ak mwa; net kalkile', () => {
  const d = (day, s, c, e) => ({ day, count: 1, sales_minor: s, refunds_minor: 0, cogs_minor: c, expenses_minor: e });
  const daily = [d('2026-11-30', 100, 40, 0), d('2026-12-01', 200, 80, 50), d('2026-12-06', 300, 100, 0), d('2026-12-07', 50, 10, 0)];
  assert.equal(groupDaily(daily, 'day').length, 4);
  const w = groupDaily(daily, 'week');
  assert.deepEqual(w.map((g) => g.key), ['2026-11-30', '2026-12-07']);
  assert.equal(w[0].sales_minor, 600); assert.equal(w[0].net_minor, 600 - 220 - 50);
  assert.deepEqual(groupDaily(daily, 'month').map((g) => g.key), ['2026-11', '2026-12']);
});

test('marginPct', () => {
  assert.equal(marginPct({ sales_minor: 5000, refunds_minor: 1000, gross_profit_minor: 2000 }), 50);
  assert.equal(marginPct({ sales_minor: 0, refunds_minor: 0, gross_profit_minor: 0 }), null);
});

test('demo depans: validasyon, idempotans, anilasyon, rapò', async () => {
  const inv = createMemoryInventory({ products: demoInventory() });
  const fin = createMemoryFinance(createMemorySales(inv), inv);
  const t = haitiDay(new Date().toISOString());
  const x = { category: 'rent', amount_minor: 7000, currency: 'HTG', spent_on: t };
  await assert.rejects(fin.addExpense(0, 'e0', { ...x, category: 'x' }), { key: 'inv.err.invalid_category' });
  await assert.rejects(fin.addExpense(0, 'e0', { ...x, amount_minor: 0 }), { key: 'inv.err.invalid_amount' });
  await assert.rejects(fin.addExpense(0, 'e0', { ...x, spent_on: addDays(t, 2) }), { key: 'inv.err.invalid_date' });
  await fin.addExpense(0, 'e1', x); await fin.addExpense(0, 'e1', x);
  await fin.addExpense(0, 'e2', { ...x, currency: 'USD', amount_minor: 500 });
  assert.equal((await fin.listExpenses(0, t, t)).length, 2);
  const r = await fin.report(0, t, t);
  assert.equal(r.estimate, true); assert.equal(r.expenses_minor, 7000); assert.equal(r.net_minor, -7000);
  assert.deepEqual(r.expenses_by_category, { rent: 7000 });
  await assert.rejects(fin.voidExpense(0, 'v0', 'e1', 'x'), { key: 'inv.err.invalid_reason' });
  await fin.voidExpense(0, 'v1', 'e1', 'erè antre');
  await assert.rejects(fin.voidExpense(0, 'v2', 'e1', 'erè antre'), { key: 'inv.err.already_voided' });
  assert.equal((await fin.report(0, t, t)).expenses_minor, 0);
  await assert.rejects(fin.report(0, t, addDays(t, -1)), { key: 'inv.err.invalid_range' });
});

test('tradiksyon finans yo egal nan 3 lang', () => {
  const keys = (l) => Object.keys(DICTS[l]).filter((k) => /^(fin|expense)\./.test(k));
  assert.ok(keys('ht').length > 40);
  assert.deepEqual(keys('fr'), keys('ht')); assert.deepEqual(keys('en'), keys('ht'));
});
