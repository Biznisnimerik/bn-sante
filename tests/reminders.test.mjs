import test from 'node:test';
import assert from 'node:assert/strict';
import { waNumber, reminderLists } from '../src/core/reminders.js';

test('nimewo WhatsApp: kòd peyi a pa janm devine pou nimewo etranje', () => {
  assert.equal(waNumber('3712-0000'), '50937120000'); assert.equal(waNumber('+509 3712 0000'), '50937120000');
  assert.equal(waNumber('+1 (809) 555-0100'), '18095550100'); assert.equal(waNumber('001 809 555 0100'), '18095550100');
  for (const x of ['809 555 0100', '123', '', null, '99999999']) assert.equal(waNumber(x), null);
});
test('rapèl demen ak moun ki rate', () => {
  const a = (id, day, status, h = '14:00') => ({ id: id + day, patient: { id }, status, starts_at: `${day}T${h}:00Z` });
  const r = reminderLists([a('A', '2026-12-23', 'booked'), a('B', '2026-12-23', 'cancelled'), a('C', '2026-12-20', 'no_show'), a('D', '2026-12-20', 'booked'),
    a('E', '2026-12-19', 'no_show'), a('E', '2026-12-21', 'arrived'), a('A', '2026-12-18', 'no_show'), a('F', '2026-12-22', 'booked'), a('G', '2026-12-24', 'booked', '02:00')], '2026-12-22', '2026-12-23');
  assert.deepEqual(r.next.map((x) => x.patient.id), ['A', 'G']);   // 02:00Z 24 = 21:00 lè Ayiti 23
  assert.deepEqual(r.missed.map((x) => x.patient.id).sort(), ['C', 'D']);
});
