import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { parseTemp, outOfRange, licenceState, controlAlerts, withQueue } from '../src/modules/controls.js';

test('kontwòl: tanperati, limit, rapèl lisans', () => {
  assert.deepEqual(['4,5', '-20', ' 8 ', '', '4,55', 'abc', '100'].map(parseTemp), [4.5, -20, 8, null, null, null, null]);
  assert.deepEqual([1.9, 2, 8, 8.1].map((temp_c) => outOfRange({ temp_c, min_c: 2, max_c: 8 })), [true, false, false, true]);
  const st = (d) => licenceState({ expires_on: d, remind_days: 30 }, '2026-12-22');
  assert.deepEqual(['2026-12-21', '2026-12-22', '2027-01-21', '2027-01-22'].map(st), ['expired', 'soon', 'soon', 'ok']);
  // sèl DÈNYE tanperati a konte pou alèt la
  const x = { ready: true, today: '2026-12-22', licences: [], points: [{ id: 'a', name: 'F' }], readings: [{ point_id: 'a', temp_c: 5, min_c: 2, max_c: 8 }, { point_id: 'a', temp_c: 12, min_c: 2, max_c: 8 }] };
  assert.equal(controlAlerts(x).length, 0); assert.equal(controlAlerts({ ...x, readings: x.readings.slice(1) }).length, 1); assert.deepEqual(controlAlerts({}), []);
});

test('san entènèt: tanperati a rete nan fil la, li voye yon sèl fwa ak menm nimewo a', async () => {
  const { queueReading, listQueue, syncNow } = await import('../src/data/offline-sales.js');
  const reading = { point: 'a', name: 'F', temp: 9, min_c: 2, max_c: 8, note: null, at: '2026-12-22T10:00:00.000Z' }, sent = [];
  await queueReading('scope-t', 'op-1', reading);
  const old = { id: 'x', point_id: 'a', temp_c: 5, min_c: 2, max_c: 8, read_at: '2026-12-22T08:00:00Z' };
  const x = withQueue({ readings: [old] }, await listQueue('scope-t'));
  assert.deepEqual(x.readings.map((r) => [r.id, Boolean(r.waiting)]), [['op-1', true], ['x', false]]);
  assert.equal(withQueue({ readings: [{ ...old, id: 'op-1' }] }, await listQueue('scope-t')).readings.length, 1);
  await syncNow({ readTemp: async () => { throw Object.assign(new Error(), { key: 'error.network' }); } }, 'scope-t', () => {}, 'est');
  assert.equal((await listQueue('scope-t')).length, 1);
  await syncNow({ readTemp: async (...a) => { sent.push(a); } }, 'scope-t', () => {}, 'est');
  assert.deepEqual(sent, [['est', 'op-1', reading]]); assert.equal((await listQueue('scope-t')).length, 0);
});
