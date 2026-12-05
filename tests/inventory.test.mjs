import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { bucket, sortLots, usableQty, totalQty, statusOf, breakdown, expiryAlerts, valuation, matches, findByBarcode, haitiToday } from '../src/core/inventory.js';
import { parseCsv, readXlsx, readSheet } from '../src/core/spreadsheet.js';
import { mapImport, parseExpiry, TEMPLATE_HEADERS } from '../src/core/import.js';
import { createMemoryInventory } from '../src/data/memory-inventory.js';
import { demoInventory } from '../src/data/demo.js';
import { toError } from '../src/data/backend.js';
import { DICTS } from '../src/core/i18n.js';

const TODAY = '2026-11-30';
const repo = () => createMemoryInventory({ products: demoInventory(TODAY), today: () => TODAY });
const find = async (r, id) => (await r.snapshot()).products.find((p) => p.id === id);

test('ekspirasyon: limit 30/60/90 jou, ak dat Ayiti', () => {
  assert.equal(bucket(null, TODAY), 'none');
  assert.deepEqual(['2026-11-29', '2026-11-30', '2026-12-30', '2026-12-31', '2027-01-29', '2027-01-30', '2027-02-28', '2027-03-01'].map((d) => bucket(d, TODAY)),
    ['expired', 'd30', 'd30', 'd60', 'd60', 'd90', 'd90', 'ok']);
  assert.equal(haitiToday(new Date('2026-12-01T03:00:00Z')), '2026-11-30');
});

test('stock: stock ekspire pa disponib, FEFO, dekonpozisyon ak valè', () => {
  const p = { min_stock: 5, status: 'active', units: [{ level: 'base', factor: 1 }, { level: 'blister', factor: 10 }, { level: 'box', factor: 100 }],
    lots: [{ id: 'a', expiry: '2027-12-01', on_hand: 4, cost: { cost_minor: 100, quantity: 3, currency: 'HTG' } },
      { id: 'b', expiry: '2026-11-01', on_hand: 50, cost: null }] };
  assert.equal(totalQty(p), 54);
  assert.equal(usableQty(p, TODAY), 4);
  assert.equal(statusOf(p, TODAY), 'low');
  assert.deepEqual(sortLots(p.lots).map((l) => l.id), ['b', 'a']);
  assert.deepEqual(breakdown(234, p.units), [{ level: 'box', n: 2 }, { level: 'blister', n: 3 }, { level: 'base', n: 4 }]);
  assert.deepEqual(valuation([p]), { totals: { HTG: 133 }, uncosted: 1 });
  assert.deepEqual(expiryAlerts([p], TODAY).map((a) => a.lot.id), ['b']);
});

test('rechèch ak kòd ba', () => {
  const products = demoInventory(TODAY);
  assert.equal(findByBarcode(products, 'DEMO100001').id, 'p1');
  assert.equal(findByBarcode(products, 'DEMO1'), undefined);
  assert.equal(products.filter((p) => matches(p, 'amox')).length, 1);
});

test('CSV: separatè, gimè, aksan', () => {
  assert.deepEqual(parseCsv('non;inite;pri inite\r\n"Siwo; ""A""";flakon;12,5\r\n'), [['non', 'inite', 'pri inite'], ['Siwo; "A"', 'flakon', '12,5']]);
  assert.deepEqual(parseCsv('non,inite\n"de\nliy",tib')[1], ['de\nliy', 'tib']);
});

test('Excel: vrè fichye .xlsx (dat, tèks, kòd ba ak zewo devan, premye fèy sèlman)', async () => {
  const bytes = new Uint8Array(await readFile(new URL('./fixtures/import.xlsx', import.meta.url)));
  const table = await readXlsx(bytes);
  assert.equal(table.length, 3);
  const out = mapImport(table, { today: TODAY, canCost: true });
  assert.equal(out.fatal, null);
  assert.deepEqual(out.ignored, ['Nòt pèsonèl']);
  assert.deepEqual(out.rows.map((r) => r.errors), [[], []]);
  const [a, b] = out.rows;
  assert.equal(a.data.product.units[0].barcode, '0012345678905');
  assert.equal(a.data.product.units[0].price_minor, 1250);
  assert.equal(a.data.entry.expiry, '2030-03-31');
  assert.equal(b.name, 'Pansman & gaz <A>');
  assert.equal(b.data.product.tracks_expiry, false);
});

test('fichye ki pa bon bay yon erè klè', async () => {
  const file = (name, bytes, size = bytes.length) => ({ name, size, arrayBuffer: async () => bytes.buffer });
  await assert.rejects(readSheet(file('a.xlsx', new Uint8Array([1, 2, 3, 4]))), { key: 'import.badFile' });
  await assert.rejects(readSheet(file('a.pdf', new Uint8Array([1]))), { key: 'import.badType' });
  await assert.rejects(readSheet(file('a.csv', new Uint8Array([1]), 9e6)), { key: 'import.tooBig' });
});

test('dat ekspirasyon: pa janm devine', () => {
  assert.equal(parseExpiry('02/2028'), '2028-02-29');
  assert.equal(parseExpiry('31/03/2027'), '2027-03-31');
  for (const bad of ['31/02/2027', '3/27', 'mas 2027', '13/2027', '2027']) assert.equal(parseExpiry(bad), null, bad);
});

test('enpòtasyon: erè pa liy, dwa, modèl la rekonèt tèt li', () => {
  const table = [['non', 'inite', 'kantite', 'lot', 'ekspirasyon', 'pri acha total', 'reglemante'],
    ['A1', 'tablèt', '10', '', '', '', ''], ['B1', 'tablèt', '10', 'L', '01/2020', '5', 'wi'], ['A1', '', '', '', '', '', 'petèt']];
  const out = mapImport(table, { today: TODAY, canCost: false, canRegulate: false });
  assert.deepEqual(out.rows[0].errors, ['inv.err.lot_required']);
  assert.deepEqual(out.rows[1].errors, ['inv.err.regulated', 'inv.err.already_expired', 'inv.err.costs_forbidden']);
  assert.deepEqual(out.rows[2].errors, ['import.e.duplicateName', 'import.e.unit', 'import.e.regulated']);
  const template = mapImport([TEMPLATE_HEADERS, ['X1', ...Array(TEMPLATE_HEADERS.length - 1).fill('')]].map((r, i) => (i ? r.map((c, j) => (TEMPLATE_HEADERS[j] === 'inite' ? 'tib' : c)) : r)), { today: TODAY });
  assert.deepEqual(template.ignored, []);
  assert.deepEqual(template.rows[0].errors, []);
  assert.equal(mapImport([['non']], { today: TODAY }).fatal, 'import.missingColumns');
});

test('mòd demonstrasyon: idanpotans, FEFO, enpòtasyon tout-oswa-anyen, envantè', async () => {
  const r = repo();
  const entry = { product_id: 'p1', level: 'box', quantity: 2, lot_number: 'N1', expiry: '2028-01-01' };
  await r.stockIn(0, 'op1', entry); await r.stockIn(0, 'op1', entry);
  assert.equal(totalQty(await find(r, 'p1')), 280);
  await assert.rejects(r.stockIn(0, 'op1', { ...entry, quantity: 3 }), { key: 'inv.err.operation_conflict' });
  await assert.rejects(r.stockOut(0, 'op2', { lot: 'l1', level: 'box', quantity: 1, reason: 'damaged' }), { key: 'inv.err.stock_insufficient' });
  await assert.rejects(r.saveProduct(0, { name: 'paracetamol 500 MG', base_unit: 'tib', units: [{ level: 'base', factor: 1 }] }), { key: 'inv.err.duplicate_name' });
  const row = (name) => ({ product: { name, category: 'other', base_unit: 'tib', currency: 'HTG', min_stock: 0, is_regulated: false, tracks_expiry: false, units: [{ level: 'base', factor: 1, price_minor: null, barcode: null }] }, entry: null });
  await assert.rejects(r.importProducts(0, 'op3', [row('Nouvo'), row('Multivitamin')]), (e) => e.key === 'inv.err.row' && e.row === 2 && e.inner === 'inv.err.duplicate_name');
  assert.equal((await r.snapshot()).products.length, 9);
  const session = await r.countStart();
  await r.countSet(0, session, 'l2', 600);
  assert.equal(await r.countClose(0, session, true), 1);
  assert.equal(totalQty(await find(r, 'p2')), 600);
  assert.equal((await r.history(0, 'p2'))[0].delta, -40);
});

test('mòd demonstrasyon: envantè a pa korije de fwa', async () => {
  const r = repo(), session = await r.countStart();
  await r.countSet(0, session, 'l2', 630);
  await r.stockAdjust(0, 'a1', { lot: 'l2', expected: 640, next: 630, note: 'x' });
  assert.equal((await r.snapshot()).count.lines[0].conflict, true);
  await assert.rejects(r.countClose(0, session, true), { key: 'inv.err.count_conflict' });
  assert.equal(totalQty(await find(r, 'p2')), 630);
});

test('erè sèvè yo tradui nan 3 lang', () => {
  const e = toError({ message: 'BN:row:3:BN:duplicate_name', code: 'P0001' });
  assert.deepEqual([e.key, e.row, e.inner], ['inv.err.row', 3, 'inv.err.duplicate_name']);
  const codes = ['stock_insufficient', 'regulated', 'not_found', 'stale', 'unit_locked', 'invalid_units', 'archived', 'invalid_quantity', 'lot_required', 'already_expired',
    'lot_expiry_mismatch', 'costs_forbidden', 'cost_currency_mismatch', 'invalid_operation', 'operation_conflict', 'reason_required', 'note_required', 'import_size', 'duplicate_name', 'count_closed', 'count_conflict'];
  for (const lang of Object.keys(DICTS)) for (const c of codes) assert.ok(DICTS[lang][`inv.err.${c}`], `${lang} ${c}`);
});

test('chak kle tradiksyon ki ekri nan kòd la egziste', async () => {
  const files = ['modules/stock-views.js', 'modules/stock-controller.js', 'modules/scanner.js', 'modules/views.js', 'modules/ui.js', 'core/import.js', 'core/spreadsheet.js', 'main.js', 'modules/sales-views.js', 'modules/sales-controller.js', 'core/receipt.js', 'modules/buy-views.js', 'modules/buy-controller.js', 'modules/fin-views.js', 'modules/fin-controller.js', 'modules/intel-views.js', 'modules/intel-controller.js', 'modules/scan-views.js', 'modules/scan-controller.js', 'modules/sync-views.js'];
  for (const f of files) {
    const source = await readFile(new URL(`../src/${f}`, import.meta.url), 'utf8');
    for (const [, key] of source.matchAll(/(?:\bt\(|:stk\b|\bfail\(|formError\(|SheetError\()\s*'((?:inv|import|scan|count|stock|sell|home|more|auth|error|sale|cash|pay|receipt|return|void|customer|approval|settings|buy|po|rc|supplier|mod|fin|expense|intel|nav|sync)\.[\w.]+)'/g)) assert.ok(DICTS.ht[key], `${f}: ${key}`);
  }
});
