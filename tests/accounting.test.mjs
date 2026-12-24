import test from 'node:test';
import assert from 'node:assert/strict';
import { trialBalance, incomeStatement, balanceSheet, toCsv, TEMPLATES } from '../src/core/accounting.js';
import { periodRange } from '../src/core/finance.js';
import { createMemoryInventory } from '../src/data/memory-inventory.js';
import { createMemorySales } from '../src/data/memory-sales.js';
import { createMemoryFinance, haitiDay } from '../src/data/memory-finance.js';
import * as ht from '../src/locales/ht.js';

const a = (key, type, open, debit = 0, credit = 0, fy_open = 0, fy_to = fy_open) => ({ key, code: '1', type, open, debit, credit, fy_open, fy_to });
test('bilan balanse epi rezilta ane pase a antre nan kont rapòte a', () => {
  const o = { accounts: [a('cash', 'asset', 1000, 500, 200), a('capital', 'equity', -400), a('retained', 'equity', 0), a('sales', 'income', -900, 0, 500, -700), a('rent', 'expense', 300, 200, 0, 100)] };
  const b = balanceSheet(o), r = incomeStatement(o), tr = trialBalance(o);
  assert.equal(b.gap, 0); assert.equal(b.totalAssets, 1300); assert.equal(b.equity.find((x) => x.key === 'retained').value, 600); assert.equal(b.result, 300);
  assert.equal(r.net, 300); assert.equal(tr.debit, tr.credit); assert.equal(tr.openGap, 0); assert.equal(tr.closeDebit, tr.closeCredit);
});
test('ane fiskal ak CSV san fòmil', () => {
  assert.deepEqual(periodRange('year', '2026-12-24', 10), { from: '2026-10-01', to: '2026-12-24' }); assert.equal(periodRange('year', '2026-03-02', 10).from, '2025-10-01');
  assert.match(toCsv([['=1+1', 5]]), /"'=1\+1";5/);
});
test('demo a: vant, depans ak ekriti alamen bay yon jounal ki balanse', async () => {
  const inv = createMemoryInventory(), fin = createMemoryFinance(createMemorySales(inv), inv), acc = fin.accounting, d = haitiDay(new Date().toISOString());
  await fin.addExpense('x', 'e1', { category: 'rent', amount_minor: 5000, currency: 'HTG', spent_on: d, method: 'cash' });
  const e = await acc.addEntry('x', 'm1', { day: d, memo: 'Kapital', lines: [{ account: 'cash', amount: 9000 }, { account: 'capital', amount: -9000 }] });
  await assert.rejects(acc.addEntry('x', 'm2', { day: d, memo: 'Move', lines: [{ account: 'cash', amount: 9000 }, { account: 'capital', amount: -1 }] }), { key: 'inv.err.entry_unbalanced' });
  let o = await acc.overview('x', d, d); assert.equal(balanceSheet(o).gap, 0); assert.equal(o.accounts.find((x) => x.key === 'rent').debit, 5000);
  for (const x of (await acc.journal('x', d, d)).rows) assert.equal(x.lines.reduce((n, l) => n + l.v, 0), 0);
  await acc.reverseEntry('x', 'm3', e.id, 'Erè'); o = await acc.overview('x', d, d); const c = o.accounts.find((x) => x.key === 'capital'); assert.equal(c.debit, c.credit);
  const keys = Object.values(ht).find((v) => v && v['fin.title']); for (const x of o.accounts) assert.ok(keys[`acc.a.${x.key}`], x.key); for (const k of Object.keys(TEMPLATES)) assert.ok(keys[`acc.t.${k}`], k);
});
