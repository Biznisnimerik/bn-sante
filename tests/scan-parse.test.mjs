import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNumber, parseExpiry, parseItemLine, parseInvoice, matchProduct, matchSupplier, similarity, pickLevel } from '../src/core/invoice-parse.js';

test('nonb: fòma ayisyen/fransè/angle', () => {
  assert.equal(parseNumber('1,500.00'), 1500); assert.equal(parseNumber('1.500,00'), 1500); assert.equal(parseNumber('1500'), 1500);
  assert.equal(parseNumber('12,5'), 12.5); assert.equal(parseNumber('150.00'), 150); assert.equal(parseNumber('1,500'), 1500);
  assert.equal(parseNumber('G 2,250.50'), 2250.5); assert.equal(parseNumber('abc'), null); assert.equal(parseNumber('0,500'), 0.5);
});

test('dat ekspirasyon', () => {
  assert.equal(parseExpiry('03/2028'), '2028-03-31'); assert.equal(parseExpiry('02/2028'), '2028-02-29');
  assert.equal(parseExpiry('12/05/2027'), '2027-05-12'); assert.equal(parseExpiry('07/29'), '2029-07-31');
  assert.equal(parseExpiry('13/2028'), null); assert.equal(parseExpiry('31/02/2028'), null); assert.equal(parseExpiry('nenpòt'), null);
});

test('liy pwodwi: non, kantite, pri, total, lot, ekspirasyon', () => {
  const a = parseItemLine('PARACETAMOL 500 MG BTE 20 150.00 3,000.00 LOT: A1234 EXP: 03/2028');
  assert.equal(a.name, 'PARACETAMOL 500 MG'); assert.equal(a.quantity, 20); assert.equal(a.unit_cost, 150); assert.equal(a.total, 3000);
  assert.equal(a.lot, 'A1234'); assert.equal(a.expiry, '2028-03-31'); assert.equal(a.level, 'box'); assert.equal(a.ok, true);
  const b = parseItemLine('Amoxicilline 500mg gel  10  275,00  2 750,00');
  assert.equal(b.quantity, 10); assert.equal(b.unit_cost, 275);                         // total "2 750,00" pa fè 3 kolòn → check
  const c = parseItemLine('IBUPROFENE 400MG 5 300.00');
  assert.equal(c.quantity, 5); assert.equal(c.unit_cost, 300); assert.equal(c.ok, false);   // 2 nonb sèlman: pa sèten
  assert.equal(parseItemLine('---- ** ----'), null);
  const d = parseItemLine('SIROP TOUX 100 ML 12 200.00 2400.00 LT 99X1 EXP 11/2027');
  assert.equal(d.name, 'SIROP TOUX 100 ML'); assert.equal(d.quantity, 12); assert.equal(d.lot, '99X1'); assert.equal(d.expiry, '2027-11-30');
});

test('fakti konplè: antèt, total ak liy lot apa', () => {
  const text = `PHARMA DISTRIBUTION SA
Facture N° FA-2026-0412  Date: 01/12/2026
Désignation   Qté   Prix unit.   Montant
PARACETAMOL 500MG BTE   20   150.00   3000.00
Lot: B7781  Exp: 06/2028
VITAMINE C 1000MG   10   200.00   2000.00 LOT C55 EXP 01/2020
Sous-total  5000.00
TVA 0
TOTAL A PAYER 5000.00 G`;
  const r = parseInvoice(text, { today: '2026-12-03' });
  assert.equal(r.invoice_no, 'FA-2026-0412'); assert.equal(r.currency, 'HTG');
  assert.equal(r.items.length, 2);
  assert.equal(r.items[0].lot, 'B7781'); assert.equal(r.items[0].expiry, '2028-06-30'); assert.equal(r.items[0].check, false);
  assert.ok(r.items[1].warnings.includes('expired')); assert.equal(r.items[1].check, true);
  assert.match(r.supplier_hint, /PHARMA DISTRIBUTION/);
});

test('tèks vid oswa fatra: pa gen liy, avètisman', () => {
  assert.deepEqual(parseInvoice('').items, []); assert.deepEqual(parseInvoice('').warnings, ['no_items']);
  assert.equal(parseInvoice('Merci pour votre confiance\nSignature').items.length, 0);
});

test('USD detekte', () => { assert.equal(parseInvoice('Invoice #889\nAMOXICILLIN 500MG 10 2.50 25.00 $').currency, 'USD'); });

const P = (id, name, status = 'active', units = [{ level: 'base' }, { level: 'box' }]) => ({ id, name, status, units, generic: '' });
test('matche ak katalòg: klè → auto, ambigu → pa gen auto, dòz diferan pa menm pwodwi', () => {
  const cat = [P('1', 'Paracétamol 500 mg'), P('2', 'Paracétamol 1000 mg'), P('3', 'Amoxicilline 500 mg'), P('4', 'Vitamine C 1000 mg'), P('5', 'Ibuprofène 400 mg', 'archived')];
  assert.equal(matchProduct('PARACETAMOL 500MG', cat).auto.id, '1');
  assert.equal(matchProduct('AMOXICILINE 500 MG', cat).auto.id, '3');
  assert.equal(matchProduct('PARACETAMOL', cat).auto, null);                    // 500 oswa 1000 ?
  assert.equal(matchProduct('IBUPROFENE 400MG', cat).auto, null);               // achive
  assert.equal(matchProduct('CHOUKRÈT ZANMI', cat).candidates.length, 0);
  assert.ok(similarity('Vitamine C 1000MG', 'Vitamine C 1000 mg') > 0.9);
  assert.ok(similarity('Paracetamol 500mg', 'Paracetamol 1000mg') < 0.6);
});
test('founisè ak nivo', () => {
  const sups = [{ id: 's1', name: 'Pharma Distribution SA', status: 'active' }, { id: 's2', name: 'Zanmi Medikal', status: 'active' }];
  assert.equal(matchSupplier('PHARMA DISTRIBUTION SA Port-au-Prince', sups).id, 's1'); assert.equal(matchSupplier('Lòt Konpayi', sups), null);
  assert.equal(pickLevel(P('1', 'x'), 'box'), 'box'); assert.equal(pickLevel(P('1', 'x'), 'blister'), 'base'); assert.equal(pickLevel(P('1', 'x'), null), 'base');
});
