import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { parseAmount, parseRate, convert, formatMoney, sumLines } from '../src/core/money.js';
import { html } from '../src/core/html.js';
import { DICTS } from '../src/core/i18n.js';
import { expiryState, stockState } from '../src/core/stock-status.js';
import { openDatabase, setSetting, getSetting, transaction } from '../src/data/db.js';
import { enqueue, flush, listOperations } from '../src/data/outbox.js';

test('lajan: lekti ak afichaj egzak', () => {
  assert.equal(parseAmount('12,5'), 1250);
  assert.equal(parseAmount('0.1') + parseAmount('0.2'), 30);
  for (const bad of ['', '-1', '1.234', 'abc', '1e3']) assert.equal(parseAmount(bad), null);
  assert.equal(formatMoney(123456789, 'HTG'), '1,234,567.89 G');
  assert.equal(sumLines([{ unitMinor: 1999, qty: 3 }]), 5997);
  assert.throws(() => sumLines([{ unitMinor: 10.5, qty: 1 }]));
});
test('konvèsyon HTG, USD, DOP; pa gen to envante', () => {
  const rates = { USD: parseRate('125'), DOP: parseRate('2.5') }; // to tès sèlman
  assert.equal(convert(12500, 'HTG', 'USD', rates), 100);
  assert.equal(convert(100, 'USD', 'DOP', rates), 5000);
  assert.equal(convert(1, 'HTG', 'DOP', { DOP: parseRate('2') }), 1); // mwatye monte
  assert.equal(convert(100, 'HTG', 'USD', {}), null);
  assert.equal(parseRate('0'), null);
});
test('HTML: done danjere yo neyitralize', () => {
  assert.equal(String(html`<b>${'<img src=x onerror=1>"'}</b>`), '<b>&lt;img src=x onerror=1&gt;&quot;</b>');
});
test('3 lang yo gen menm kle ak menm varyab', () => {
  const vars = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const l of ['fr', 'en']) {
    assert.deepEqual(Object.keys(DICTS[l]), Object.keys(DICTS.ht));
    for (const k of Object.keys(DICTS.ht)) assert.equal(vars(DICTS[l][k]), vars(DICTS.ht[k]), `${l}:${k}`);
  }
});
test('estati stock ak ekspirasyon', () => {
  assert.equal(expiryState('2026-01-01', '2026-01-01'), 'expiring');
  assert.equal(expiryState('2025-12-31', '2026-01-01'), 'expired');
  assert.equal(expiryState('2027-01-01', '2026-01-01'), 'ok');
  assert.equal(stockState({ qty: 0, min: 1 }), 'out');
  assert.equal(stockState({ qty: 1, min: 1 }), 'low');
});
let n = 0;
const fresh = () => openDatabase(`test-${++n}`);
const add = (db, ...ids) => ids.reduce((p, id) => p.then(() => enqueue(db, { type: 'x', payload: {} }, () => id)), Promise.resolve());

test('chak famasi gen pwòp baz lokal li', async () => {
  const a = await fresh(), b = await fresh();
  await setSetting(a, 'currency', 'USD');
  assert.equal(await getSetting(b, 'currency'), undefined);
  await assert.rejects(openDatabase('../x'));
});
test('tranzaksyon an anile nèt si gen erè', async () => {
  const db = await fresh();
  await assert.rejects(transaction(db, ['settings'], 'readwrite', (tx) => { tx.objectStore('settings').put({ key: 'k', value: 1 }); throw new Error('bam'); }));
  assert.equal(await getSetting(db, 'k'), undefined);
});
test('fil la: lòd, pa gen doub opId', async () => {
  const db = await fresh(); await add(db, 'a', 'b', 'c');
  await assert.rejects(add(db, 'a'));
  const seen = [];
  const r = await flush(db, async (op) => { seen.push(op.opId); return { status: op.opId === 'b' ? 'duplicate' : 'applied' }; });
  assert.deepEqual(seen, ['a', 'b', 'c']); assert.equal(r.sent, 3); assert.equal((await listOperations(db)).length, 0);
});
test('rezo koupe: anyen pa pèdi, epi reprann ak menm opId', async () => {
  const db = await fresh(); await add(db, 'a', 'b');
  assert.equal((await flush(db, async () => { throw new Error('offline'); })).stoppedBy, 'network');
  assert.deepEqual((await listOperations(db)).map((o) => o.opId), ['a', 'b']);
  assert.equal((await flush(db, async () => ({ status: 'applied' }))).sent, 2);
});
test('konfli: fil la kanpe, anyen pa efase', async () => {
  const db = await fresh(); await add(db, 'a', 'b');
  let calls = 0;
  await flush(db, async () => { calls++; return { status: 'conflict', reason: 'stock' }; });
  await flush(db, async () => { calls++; return { status: 'applied' }; });
  assert.equal(calls, 1);
  assert.deepEqual((await listOperations(db)).map((o) => o.status), ['conflict', 'pending']);
});
test('de senkronizasyon an menm tan pa voye de fwa', async () => {
  const db = await fresh(); await add(db, 'a');
  let calls = 0;
  const send = async () => { calls++; await new Promise((r) => setTimeout(r, 20)); return { status: 'applied' }; };
  await Promise.all([flush(db, send), flush(db, send)]);
  assert.equal(calls, 1);
});

test('san entènèt: plan, 7 jou, ekspirasyon, revèy', async () => {
  const { offlineAccess } = await import('../src/core/offline-access.js');
  const t0 = Date.parse('2026-01-01T00:00:00Z'), day = 864e5;
  const e = { features: { offline: true }, status: 'active', can_write: true, offline_max_days: 7, valid_until: '2026-02-01T00:00:00Z' };
  const check = (ent, now, extra = {}) => offlineAccess(ent, { syncedAt: t0, now, ...extra }).reason;
  assert.equal(check(e, t0 + 6 * day), null);
  assert.equal(check(e, t0 + 8 * day), 'sync_required');
  assert.equal(check({ ...e, features: { offline: false } }, t0), 'plan');
  assert.equal(check({ ...e, status: 'read_only' }, t0), 'read_only');
  assert.equal(check({ ...e, status: 'grace', valid_until: '2026-01-02T00:00:00Z' }, t0 + 2 * day), 'expired');
  assert.equal(check(e, t0 + day, { lastSeenAt: t0 + 3 * day }), 'clock');
  assert.equal(offlineAccess(null).reason, 'never_synced');
});

test('sesyon: kopi lokal sèlman si rezo a koupe, ak plan ki pèmèt li', async () => {
  const { loadContext } = await import('../src/data/session.js');
  const { BackendError } = await import('../src/data/backend.js');
  const ent = (offline) => ({ features: { offline }, status: 'active', can_write: true, offline_max_days: 7, valid_until: new Date(Date.now() + 864e6).toISOString() });
  const online = (offline) => ({ memberships: async () => [{ role: 'owner', establishment: { id: 'p1', name: 'A' } }], entitlement: async () => ent(offline) });
  const failing = (key) => ({ memberships: async () => { throw new BackendError(key); } });
  const me = { id: 'u1' };
  assert.equal((await loadContext(online(true), me)).screen, 'app');
  assert.equal((await loadContext(failing('error.network'), me)).offline, true);
  assert.equal((await loadContext(failing('error.network'), { id: 'u2' })).screen, 'offline-blocked');
  assert.equal((await loadContext(failing('error.denied'), me)).screen, 'error');
  await loadContext(online(false), me);
  assert.equal((await loadContext(failing('error.network'), me)).reason, 'plan');
});
