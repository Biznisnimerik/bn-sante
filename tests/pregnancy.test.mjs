import test from 'node:test';
import assert from 'node:assert/strict';
import { dueFrom, ageOn, dayOfWeek, planned } from '../src/core/pregnancy.js';
test('dat ak semèn gwosès', () => {
  assert.equal(dueFrom('2026-01-01'), '2026-10-08'); assert.equal(dueFrom('2027-06-01'), '2028-03-07');   // 2028 bisektil
  assert.deepEqual(ageOn('2026-10-08', '2026-01-01'), { weeks: 0, days: 0, total: 0 });
  assert.deepEqual(ageOn('2026-10-08', '2026-03-28'), { weeks: 12, days: 2, total: 86 }); assert.equal(ageOn('2026-10-08', '2026-10-15').weeks, 41);
  assert.equal(dayOfWeek('2026-10-08', 40), '2026-10-08');
  const p = planned('2026-10-08', [12, 20, 26], [{ seen_on: '2026-04-01' }, { seen_on: '2026-05-25', void_reason: 'x' }], '2026-06-01');
  assert.deepEqual(p.map((x) => x.state), ['done', 'none', 'coming']);
});
