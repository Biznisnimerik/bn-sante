import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { totals, tender, lineRefund, percentToBp } from '../src/core/sales.js';
import { receiptLines, receiptPdf, PAPER } from '../src/core/receipt.js';
import { createMemoryInventory } from '../src/data/memory-inventory.js';
import { createMemorySales } from '../src/data/memory-sales.js';
import { demoInventory } from '../src/data/demo.js';
import { setLang, t, DICTS } from '../src/core/i18n.js';

const TODAY = '2026-12-01';
const RATES = { USD: 130_000_000, DOP: 2_200_000 };
const cash = (amount_minor, currency = 'HTG') => ({ method: 'cash', currency, amount_minor });
const moncash = (amount_minor, reference = 'REF-1') => ({ method: 'moncash', currency: 'HTG', amount_minor, reference });

test('pousan ak ranbousman: pa gen santim ki pèdi', () => {
  assert.deepEqual(['', '5', '2,5', '100', '101', 'abc', '-1'].map(percentToBp), [0, 500, 250, 10000, null, null, null]);
  for (const [total, qty] of [[1000, 3], [1, 7], [99999, 11]]) {
    let sum = 0;
    for (let i = 0; i < qty; i++) sum += lineRefund(total, qty, i, 1);
    assert.equal(sum, total);
  }
});

test('peman: monnen sèlman sou kach, referans obligatwa, deviz san to refize', () => {
  assert.equal(tender([cash(1000)], 900, {}).change, 100);
  assert.equal(tender([cash(800)], 900, {}).error, 'payment_short');
  assert.equal(tender([moncash(1000)], 900, {}).error, 'payment_over');
  assert.equal(tender([moncash(900, ' ')], 900, {}).error, 'reference_required');
  assert.equal(tender([cash(100, 'USD')], 900, {}).error, 'rate_missing');
  assert.deepEqual(tender([cash(100, 'USD'), moncash(1000)], 14000, RATES), { tendered: 14000, change: 0, short: 0, error: null });
  assert.equal(tender([moncash(900), cash(500)], 900, {}).error, null);
});

test('total: rabè a pataje san pèt, taks andedan oswa deyò', () => {
  const lines = [{ unit_price_minor: 333, quantity: 1 }, { unit_price_minor: 333, quantity: 1 }, { unit_price_minor: 334, quantity: 1 }];
  const q = totals(lines, 1000, { tax_enabled: false });
  assert.equal(q.lines.reduce((n, l) => n + l.discount_minor, 0), 100);
  assert.equal(q.total_minor, 900);
  assert.equal(totals(lines, 0, { tax_enabled: true, tax_rate_bp: 1000, tax_included: false }).total_minor, 1099); // taks la awondi liy pa liy: 33 + 33 + 33
  const inc = totals(lines, 0, { tax_enabled: true, tax_rate_bp: 1000, tax_included: true });
  assert.equal(inc.total_minor, 1000);
  assert.ok(inc.tax_minor > 88 && inc.tax_minor < 93);
});

async function demoSale() {
  const inventory = createMemoryInventory({ products: demoInventory(TODAY), today: () => TODAY });
  const repo = createMemorySales(inventory, { establishment: () => ({ name: 'Famasi Egzanp ki gen yon non trè long anpil', city: 'Cap-Haïtien', phone: '+509 0000', address: null }) });
  const stock = async (id) => (await inventory.snapshot()).products.find((p) => p.id === id).lots.reduce((n, l) => n + l.on_hand, 0);
  const cart = { lines: [{ product_id: 'p1', level: 'blister', quantity: 2 }, { product_id: 'p2', level: 'base', quantity: 3 }], discount_bp: 0, credit_minor: 0 };
  return { repo, stock, cart };
}

test('demo: vann, doub klik, anile, retou an karantèn, kès', async () => {
  const { repo, stock, cart } = await demoSale();
  const q = await repo.quote('x', cart);
  assert.equal(q.total_minor, 22500);
  const input = { ...cart, expected_total_minor: 22500, payments: [cash(25000)] };
  await repo.setCashMode('x', 'register');
  await assert.rejects(repo.create('x', randomUUID(), input), /cash_closed/);
  await repo.openCash('x', randomUUID(), { HTG: 100000 });
  await assert.rejects(repo.create('x', randomUUID(), { ...input, expected_total_minor: 1 }), /price_changed/);
  const op = randomUUID();
  const first = await repo.create('x', op, input);
  assert.equal(first.change_minor, 2500);
  assert.deepEqual(await repo.create('x', op, input), first);
  assert.deepEqual([await stock('p1'), await stock('p2')], [60, 637]);
  assert.equal((await repo.snapshot()).session.expected.HTG, 122500);

  await repo.returnSale('x', randomUUID(), { sale: first.sale_id, lines: [{ line_no: 2, quantity: 1 }], reason: 'move pwodwi', method: 'cash' });
  assert.equal(await stock('p2'), 637, 'karantèn: pa tounen nan stock poukont li');
  const [held] = (await repo.snapshot()).quarantine;
  await assert.rejects(repo.decideReturn('x', randomUUID(), held.id, 'discard', ''), /note_required/);
  await repo.decideReturn('x', randomUUID(), held.id, 'restock', '');
  assert.equal(await stock('p2'), 638);
  await assert.rejects(repo.voidSale('x', randomUUID(), first.sale_id, 'erè'), /has_returns/);

  const second = await repo.create('x', randomUUID(), input);
  await repo.voidSale('x', randomUUID(), second.sale_id, 'erè kesye');
  assert.deepEqual([await stock('p1'), await stock('p2')], [60, 638]);
  const snap = await repo.snapshot();
  assert.equal(snap.session.expected.HTG, 100000 + 22500 - 1500);
  const closed = await repo.closeCash('x', randomUUID(), snap.session.id, { HTG: 121000 }, '');
  assert.equal(closed.expected.HTG, 121000);
});

test('demo: stock ki pa ase pa ekri anyen; kredi ak peman dèt', async () => {
  const { repo, stock, cart } = await demoSale();
  await repo.openCash('x', randomUUID(), {});
  const big = { ...cart, lines: [cart.lines[0], { product_id: 'p2', level: 'base', quantity: 9999 }] };
  const total = (await repo.quote('x', big)).total_minor;
  await assert.rejects(repo.create('x', randomUUID(), { ...big, expected_total_minor: total, payments: [cash(total)] }), /stock_insufficient/);
  assert.equal(await stock('p1'), 80);
  await repo.saveCustomer('x', { id: 'c1', name: 'Kliyan Egzanp', credit_limit_minor: 50000 });
  const credit = { ...cart, credit_minor: 22500, customer_id: 'c1' };
  await repo.create('x', randomUUID(), { ...credit, expected_total_minor: 22500, payments: [] });
  assert.equal((await repo.snapshot()).customers[0].balance_minor, 22500);
  await assert.rejects(repo.debtPayment('x', randomUUID(), 'c1', { method: 'cash', currency: 'HTG', amount_minor: 99999 }), /payment_over/);
  assert.equal((await repo.debtPayment('x', randomUUID(), 'c1', { method: 'cash', currency: 'HTG', amount_minor: 2500 })).balance_minor, 20000);
});

test('resi: lajè 58/80 mm respekte nan 3 lang, epi PDF la byen fòme', async () => {
  const { repo, cart } = await demoSale();
  await repo.openCash('x', randomUUID(), {});
  await repo.saveSettings('x', { tax_enabled: true, tax_included: false, receipt_footer: 'Pa gen retou apre 7 jou (egzanp) pou tout pwodwi ki soti nan famasi a' });
  const total = (await repo.quote('x', { ...cart, discount_bp: 250 })).total_minor;
  const done = await repo.create('x', randomUUID(), { ...cart, discount_bp: 250, expected_total_minor: total, payments: [moncash(total, 'MC-<123>(4)')] });
  const detail = await repo.detail('x', done.sale_id);
  for (const lang of Object.keys(DICTS)) {
    setLang(lang);
    for (const paper of [58, 80]) {
      const lines = receiptLines(detail, t, paper);
      assert.ok(lines.every((l) => l.length <= PAPER[paper].cols), `${lang} ${paper}: ${lines.find((l) => l.length > PAPER[paper].cols)}`);
      assert.ok(!/\b(receipt|pay|sell|inv)\.[a-z]/i.test(lines.join('\n')), lang);
      const pdf = Buffer.from(receiptPdf(lines, paper)).toString('latin1');
      assert.ok(pdf.startsWith('%PDF-1.4') && pdf.trimEnd().endsWith('%%EOF'));
      const xref = Number(/startxref\n(\d+)/.exec(pdf)[1]);
      assert.equal(pdf.slice(xref, xref + 4), 'xref');
      [...pdf.slice(xref).matchAll(/^(\d{10}) 00000 n/gm)].forEach((m, i) => assert.ok(pdf.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`)));
      assert.match(pdf, /MC-<123>\\\(4\\\)/);
    }
  }
  setLang('ht');
});
