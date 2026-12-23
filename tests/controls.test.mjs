import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTemp, outOfRange, licenceState, controlAlerts } from '../src/modules/controls.js';

test('kontwòl: tanperati, limit, rapèl lisans', () => {
  assert.deepEqual(['4,5', '-20', ' 8 ', '', '4,55', 'abc', '100'].map(parseTemp), [4.5, -20, 8, null, null, null, null]);
  assert.deepEqual([1.9, 2, 8, 8.1].map((temp_c) => outOfRange({ temp_c, min_c: 2, max_c: 8 })), [true, false, false, true]);
  const st = (d) => licenceState({ expires_on: d, remind_days: 30 }, '2026-12-22');
  assert.deepEqual(['2026-12-21', '2026-12-22', '2027-01-21', '2027-01-22'].map(st), ['expired', 'soon', 'soon', 'ok']);
  // sèl DÈNYE tanperati a konte pou alèt la
  const x = { ready: true, today: '2026-12-22', licences: [], points: [{ id: 'a', name: 'F' }], readings: [{ point_id: 'a', temp_c: 5, min_c: 2, max_c: 8 }, { point_id: 'a', temp_c: 12, min_c: 2, max_c: 8 }] };
  assert.equal(controlAlerts(x).length, 0); assert.equal(controlAlerts({ ...x, readings: x.readings.slice(1) }).length, 1); assert.deepEqual(controlAlerts({}), []);
});
