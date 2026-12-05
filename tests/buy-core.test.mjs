import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryInventory } from '../src/data/memory-inventory.js';
import { createMemoryPurchasing } from '../src/data/memory-purchasing.js';
import { demoInventory } from '../src/data/demo.js';
import { DICTS } from '../src/core/i18n.js';

const setup = () => {
  const inv = createMemoryInventory({ products: demoInventory() });
  return { inv, buy: createMemoryPurchasing(inv) };
};
const day = (n) => new Date(Date.now() - 5 * 36e5 + n * 864e5).toISOString().slice(0, 10);
const line = (product_id, quantity, unit_cost_minor, extra = {}) => ({ product_id, level: 'base', quantity, unit_cost_minor, ...extra });
const onHand = async (inv, id) => (await inv.snapshot(0)).products.find((p) => p.id === id).lots.reduce((n, l) => n + l.on_hand, 0);

test('demo achte: bon, resepsyon pasyèl, depase kantite, peman', async () => {
  const { inv, buy } = setup();
  await buy.saveSupplier(0, { id: 's1', name: 'Pharma Distri' });
  await assert.rejects(buy.saveSupplier(0, { id: 's2', name: ' pharma distri ' }), { key: 'inv.err.duplicate_name' });
  await buy.savePo(0, { id: 'po1', supplier_id: 's1', currency: 'HTG', lines: [line('p1', 50, 100)] });
  await buy.orderPo(0, 'po1');
  const before = await onHand(inv, 'p1');
  const r = await buy.receive(0, 'op1', { supplier_id: 's1', po_id: 'po1', invoice_no: 'F1', lines: [line('p1', 20, 100, { po_line_no: 1, lot_number: 'L1', expiry: day(300) })] });
  assert.equal(r.po_status, 'partial'); assert.equal(r.total_minor, 2000);
  assert.equal(await onHand(inv, 'p1'), before + 20);
  assert.deepEqual(await buy.receive(0, 'op1', { supplier_id: 's1', po_id: 'po1', invoice_no: 'F1', lines: [line('p1', 20, 100, { po_line_no: 1, lot_number: 'L1', expiry: day(300) })] }), r);
  assert.equal(await onHand(inv, 'p1'), before + 20);
  await assert.rejects(buy.receive(0, 'op2', { supplier_id: 's1', po_id: 'po1', lines: [line('p1', 31, 100, { po_line_no: 1, lot_number: 'L2', expiry: day(300) })] }), { key: 'inv.err.over_receipt' });
  await assert.rejects(buy.receive(0, 'op3', { supplier_id: 's1', currency: 'HTG', invoice_no: 'f1', lines: [line('p1', 1, 1, { lot_number: 'L3', expiry: day(300) })] }), { key: 'inv.err.duplicate_invoice' });
  assert.equal((await buy.receive(0, 'op4', { supplier_id: 's1', po_id: 'po1', lines: [line('p1', 30, 100, { po_line_no: 1, lot_number: 'L4', expiry: day(300) })] })).po_status, 'received');
  const snap = await buy.snapshot(0);
  assert.equal(snap.suppliers[0].balances.HTG, 5000);
  await assert.rejects(buy.paySupplier(0, 'pay1', { supplier_id: 's1', currency: 'HTG', amount_minor: 5001 }), { key: 'inv.err.overpay' });
  assert.equal((await buy.paySupplier(0, 'pay2', { supplier_id: 's1', currency: 'HTG', amount_minor: 5000 })).balance_minor, 0);
  const h = await buy.costHistory(0, 'p1');
  assert.equal(h.history.length, 2); assert.equal(h.average.HTG, 100);
});

test('demo achte: validasyon liy, brouyon, anilasyon', async () => {
  const { buy } = setup();
  await buy.saveSupplier(0, { id: 's1', name: 'Founisè' });
  const po = (lines, extra = {}) => ({ id: 'po', supplier_id: 's1', currency: 'HTG', lines, ...extra });
  await assert.rejects(buy.savePo(0, po([line('p1', 0, 1)])), { key: 'inv.err.invalid_quantity' });
  await assert.rejects(buy.savePo(0, po([line('p1', 1, -1)])), { key: 'inv.err.invalid_cost' });
  await assert.rejects(buy.savePo(0, po([line('p1', 1, 1), line('p1', 2, 1)])), { key: 'inv.err.duplicate_line' });
  await assert.rejects(buy.savePo(0, po([line('p1', 1, 1)], { currency: 'EUR' })), { key: 'inv.err.invalid_currency' });
  await buy.savePo(0, po([line('p1', 1, 1)]));
  await buy.orderPo(0, 'po');
  await assert.rejects(buy.savePo(0, po([line('p1', 2, 1)])), { key: 'inv.err.not_draft' });
  await buy.cancelPo(0, 'po');
  await assert.rejects(buy.cancelPo(0, 'po'), { key: 'inv.err.invalid_state' });
});

test('kle tradiksyon acha yo egziste nan 3 lang', () => {
  const codes = ['over_receipt', 'duplicate_invoice', 'not_draft', 'invalid_state', 'has_receipts', 'po_line_mismatch', 'supplier_mismatch', 'overpay', 'invalid_cost', 'invalid_currency', 'duplicate_line'];
  for (const lang of Object.keys(DICTS)) {
    for (const c of codes) assert.ok(DICTS[lang][`inv.err.${c}`], `${lang} ${c}`);
    for (const s of ['draft', 'ordered', 'partial', 'received', 'closed', 'cancelled']) assert.ok(DICTS[lang][`po.status.${s}`], `${lang} ${s}`);
  }
});
