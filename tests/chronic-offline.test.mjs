import test from 'node:test';
import assert from 'node:assert/strict';
import { checkFrom, withPending } from '../src/core/chronic.js';
import { makeSend } from '../src/data/offline-sales.js';

const today = '2026-12-24', ok = { bp_sys: '130', bp_dia: '80' };
test('yon vizit ki pa bon refize anvan li kenbe sou aparèy la', () => {
  assert.equal(checkFrom(ok, today).seen_on, today);
  for (const d of [{}, { bp_sys: '130' }, { bp_sys: '80', bp_dia: '130' }, { bp_sys: '130.5', bp_dia: '80' }, { glucose: '9999' }, { hba1c: 'x' }]) assert.throws(() => checkFrom(d, today), { key: 'chr.badCheck' });
  for (const d of [{ ...ok, seen_on: '2026-12-25' }, { ...ok, next_on: today }]) assert.throws(() => checkFrom(d, today), { key: 'inv.err.chronic_dates' });
});
test('lis la montre vizit ki poko voye, san yon ansyen vizit pa ranplase dènye chif yo', () => {
  const f = { id: 'a', last_on: '2026-12-01', next_on: '2026-12-20', bp_sys: 150, bp_dia: 90 };
  const op = (check, status = 'pending') => ({ status, payload: { file: 'a', check } });
  const now = withPending([f], [op({ ...ok, seen_on: today, next_on: '2027-01-24' })])[0];
  assert.deepEqual([now.bp_sys, now.next_on, now.last_on, now.waiting], [130, '2027-01-24', today, 1]);
  const old = withPending([f], [op({ ...ok, seen_on: '2026-11-01' })])[0];
  assert.deepEqual([old.bp_sys, old.next_on, old.waiting], [150, '2026-12-20', 1]);
  assert.equal(withPending([f], [op({ ...ok, seen_on: today }, 'rejected')])[0].waiting, undefined);
});
test('vizit la voye ak menm nimewo a; yon dat ki pase rete pou moun nan korije', async () => {
  const calls = [], op = { type: 'chronic', opId: 'o1', payload: { file: 'a', check: ok } };
  assert.equal((await makeSend({ addCheck: async (...a) => { calls.push(a); } }, 'e')(op)).status, 'applied');
  assert.deepEqual(calls, [['e', 'o1', 'a', ok]]);
  const no = makeSend({ addCheck: async () => { throw Object.assign(new Error('x'), { key: 'inv.err.chronic_dates' }); } }, 'e');
  assert.equal((await no(op)).reason, 'inv.err.chronic_dates');
  await assert.rejects(makeSend({ addCheck: async () => { throw Object.assign(new Error('x'), { key: 'error.network' }); } }, 'e')(op));
});
