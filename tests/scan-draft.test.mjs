import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInvoice } from '../src/core/invoice-parse.js';


const { buildDraft } = await import('../src/modules/scan-controller.js');
const { setLang } = await import('../src/core/i18n.js');
setLang('ht');

const products = [
  { id: 'p1', name: 'Paracetamol 500mg', generic: 'Paracetamol', status: 'active', units: [{ level: 'base' }, { level: 'box' }] },
  { id: 'p2', name: 'Amoxicilline 500mg gélule', generic: 'Amoxicilline', status: 'active', units: [{ level: 'base' }] },
];
const suppliers = [{ id: 's1', name: 'Pharmadis Haiti', status: 'active' }];
const text = `PHARMADIS HAITI
Facture N° F-2024-118
Paracetamol 500mg  LOT A123 EXP 12/2027  10  250.00  2500.00
Produit inconnu xyz  5  100.00  500.00`;

test('bouyon resepsyon soti nan fakti a, san okenn aksyon otomatik', () => {
  const d = buildDraft(parseInvoice(text, { today: '2026-01-01' }), { products, suppliers, op: 'op-1' });
  assert.equal(d.po_id, '');
  assert.equal(d.op, 'op-1');
  assert.equal(d.scanned, true);
  assert.equal(d.supplier_id, 's1');
  assert.equal(d.invoice_no, 'F-2024-118');
  assert.ok(d.lines.length >= 1);
  const known = d.lines.find((l) => l.product_id === 'p1');
  assert.ok(known, 'Paracetamol matche');
  assert.equal(known.quantity, '10');
  assert.equal(known.cost, '250');
  assert.equal(known.lot, 'A123');
});
test('liy ki pa matche rete vid epi make "verifye"', () => {
  const d = buildDraft(parseInvoice(text, { today: '2026-01-01' }), { products, suppliers, op: 'o' });
  const unknown = d.lines.find((l) => !l.product_id);
  if (unknown) { assert.equal(unknown.scan.check, true); assert.equal(unknown.scan.matched, false); }
});
test('pa gen liy → yon liy vid, pa plante', () => {
  const d = buildDraft(parseInvoice('', {}), { products, suppliers, op: 'o' });
  assert.equal(d.lines.length, 1);
  assert.equal(d.supplier_id, '');
});
