import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { localQuote, offlineBlock, consumeLocal, buildOfflineSale, refOf, OfflineError } from '../src/core/offline-sale.js';
import { openDatabase } from '../src/data/db.js';
import { queueSale, listQueue, queueSummary, makeSend, syncNow, reopenOp, discardOp } from '../src/data/offline-sales.js';
import { discardedLog } from '../src/data/outbox.js';
import { BackendError } from '../src/data/backend.js';

const today = '2026-12-04';
const mk = () => [
  { id: 'p1', name: 'Para', status: 'active', currency: 'HTG', base_unit: 'tablèt', is_regulated: false,
    units: [{ level: 'base', factor: 1, price_minor: 500 }, { level: 'box', factor: 10, price_minor: 4500 }],
    lots: [{ id: 'late', lot_number: 'L', expiry: '2028-01-01', on_hand: 100 }, { id: 'soon', lot_number: 'S', expiry: '2027-01-01', on_hand: 15 }, { id: 'old', lot_number: 'O', expiry: '2026-01-01', on_hand: 9 }] },
  { id: 'r1', name: 'Reg', status: 'active', currency: 'HTG', base_unit: 'tablèt', is_regulated: true, units: [{ level: 'base', factor: 1, price_minor: 1000 }], lots: [{ id: 'r', lot_number: 'R', expiry: '2028-01-01', on_hand: 5 }] },
];
const settings = { max_discount_bp: 500, tax_enabled: false, tax_rate_bp: 1000, tax_included: true, usd_rate: null, dop_rate: null };
const cart = (lines, extra = {}) => ({ lines: lines.map(([product_id, quantity, level = 'base']) => ({ product_id, quantity, level })), discount_bp: 0, ...extra });
const session = { id: 's1' };

test('kalkil lokal = menm total ak sèvè a, FEFO sou lo ki pi bonè a, lo ekspire a pa touche', () => {
  const products = mk();
  const q = localQuote({ products, settings, payload: cart([['p1', 3], ['p1', 1, 'box']]) });
  assert.equal(q.total_minor, 3 * 500 + 4500);
  assert.equal(offlineBlock({ quote: q, payload: cart([]), settings, session, products, today }), null);
  const taken = consumeLocal(products, q, today);
  assert.deepEqual(taken, [{ line_no: 1, lot: 'soon', qty: 3 }, { line_no: 2, lot: 'soon', qty: 10 }]);
  assert.equal(products[0].lots.find((l) => l.id === 'soon').on_hand, 2);
  assert.equal(products[0].lots.find((l) => l.id === 'old').on_hand, 9);
});
test('règ offline: kès fèmen, kredi, reglemante, rabè, stòk (sèlman lo ki pa ekspire)', () => {
  const products = mk();
  const block = (payload) => { const quote = localQuote({ products, settings, payload }); return offlineBlock({ quote, payload, settings, session, products, today }); };
  assert.equal(offlineBlock({ quote: localQuote({ products, settings, payload: cart([['p1', 1]]) }), payload: cart([]), settings, session: null, products, today }), 'cash_closed');
  assert.equal(block(cart([['p1', 1]], { customer_id: 'c' })), 'offline_credit');
  assert.equal(block(cart([['r1', 1]])), 'offline_regulated');
  assert.equal(block(cart([['p1', 1]], { discount_bp: 600 })), 'offline_discount');
  assert.equal(block(cart([['p1', 1]], { discount_bp: 500 })), null);
  assert.equal(block(cart([['p1', 116]])), 'stock_insufficient');   // 100 + 15 itilizab; 9 ekspire pa konte
  assert.equal(block(cart([['p1', 115]])), null);
  assert.throws(() => localQuote({ products, settings, payload: cart([['nope', 1]]) }), OfflineError);
});
test('vant offline: payload sèvè pa gen done lokal, peman kout refize, referans inik', () => {
  const products = mk();
  const q = localQuote({ products, settings, payload: cart([['p1', 2]]) });
  const a = buildOfflineSale({ quote: q, payload: cart([['p1', 2]]), payments: [{ method: 'cash', currency: 'HTG', amount_minor: 2000 }], settings, ref: 'OFF-ABC123', establishment: { name: 'F' }, cashier: 'k' });
  assert.equal(a.change_minor, 1000);
  assert.equal(a.server.offline_ref, 'OFF-ABC123');
  assert.equal(a.server.expected_total_minor, 1000);
  assert.ok(!('local' in a.server) && !('establishment' in a.server));
  assert.equal(a.local.receipt_no, 'OFF-ABC123');
  assert.throws(() => buildOfflineSale({ quote: q, payload: cart([['p1', 2]]), payments: [{ method: 'cash', currency: 'HTG', amount_minor: 500 }], settings, ref: 'OFF-X', establishment: {}, cashier: '' }), /payment_short/);
  assert.throws(() => buildOfflineSale({ quote: q, payload: cart([['p1', 2]]), payments: [{ method: 'moncash', currency: 'HTG', amount_minor: 1000 }], settings, ref: 'OFF-X', establishment: {}, cashier: '' }), /reference_required/);
  assert.match(refOf(), /^OFF-[A-Z2-9]{6}$/);
});

const sale = (ref, total = 1000) => ({ server: { lines: [{ product_id: 'p1', level: 'base', quantity: 2 }], offline_ref: ref, expected_total_minor: total, offline_at: new Date().toISOString(), payments: [] }, local: { id: `off-${ref}` } });
test('fil datant: lòd kreyasyon, rezo koupe kanpe fil la, pa gen doub, erè pèmanan pa bloke lòt vant', async () => {
  const pid = 'ph-1';
  await queueSale(pid, sale('OFF-1')); await queueSale(pid, sale('OFF-2')); await queueSale(pid, sale('OFF-3'));
  assert.deepEqual(await queueSummary(pid), { pending: 3, review: 0 });
  const seen = [];
  let mode = 'network';
  const remote = { syncOffline: async (_, op, s) => {
    seen.push(s.offline_ref);
    if (mode === 'network') throw new BackendError('error.network');
    if (s.offline_ref === 'OFF-2') throw new BackendError('inv.err.cash_closed');
    return { sale_id: 'x', receipt_no: seen.length };
  } };
  assert.equal((await syncNow(remote, pid)).stoppedBy, 'network');
  assert.deepEqual(seen, ['OFF-1']);                                  // rezo koupe: kanpe nan premye a
  assert.deepEqual(await queueSummary(pid), { pending: 3, review: 0 });
  mode = 'ok'; seen.length = 0;
  const r = await syncNow(remote, pid);
  assert.deepEqual(seen, ['OFF-1', 'OFF-2', 'OFF-3']);                // lòd kreyasyon
  assert.equal(r.sent, 2); assert.equal(r.stoppedBy, 'rejected');     // OFF-2 refize, OFF-3 pase kanmenm
  assert.deepEqual(await queueSummary(pid), { pending: 0, review: 1 });
  const [held] = await listQueue(pid);
  assert.equal(held.reason, 'inv.err.cash_closed');
  // yon vant ki refize pa janm voye ankò pou kont li
  seen.length = 0; await syncNow(remote, pid); assert.deepEqual(seen, []);
  // remèt li: kounya sèvè a aksepte l
  mode = 'ok'; remote.syncOffline = async () => ({ sale_id: 'y', receipt_no: 9 });
  await reopenOp(pid, held.seq);
  assert.equal((await syncNow(remote, pid)).sent, 1);
  assert.deepEqual(await queueSummary(pid), { pending: 0, review: 0 });
});
test('abandone yon vant refize mande yon rezon epi kite yon trase', async () => {
  const pid = 'ph-2';
  await queueSale(pid, sale('OFF-9', 777));
  await syncNow({ syncOffline: async () => { throw new BackendError('inv.err.approval_required'); } }, pid);
  const [op] = await listQueue(pid);
  assert.equal(op.status, 'rejected');
  await assert.rejects(discardOp(pid, op.seq, ' '), /reason_required/);
  await discardOp(pid, op.seq, 'Kliyan an te anile');
  assert.equal((await listQueue(pid)).length, 0);
  const log = await discardedLog(await openDatabase(pid));
  assert.equal(log.length, 1); assert.equal(log[0].ref, 'OFF-9'); assert.equal(log[0].total_minor, 777); assert.equal(log[0].previous, 'inv.err.approval_required');
});
test('erè sèvè gen kle (500) ap eseye ankò; yon vant pending pa ka abandone', async () => {
  const pid = 'ph-3';
  await queueSale(pid, sale('OFF-5'));
  const r = await syncNow({ syncOffline: async () => { throw new BackendError('error.generic'); } }, pid);
  assert.equal(r.stoppedBy, 'network');
  const [op] = await listQueue(pid);
  assert.equal(op.status, 'pending'); assert.equal(op.attempts, 1);
  await discardOp(pid, op.seq, 'tantativ'); assert.equal((await listQueue(pid)).length, 1);
});
