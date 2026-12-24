import test from 'node:test';
import assert from 'node:assert/strict';
import { dueState, targetState, latest, plot } from '../src/core/chronic.js';

test('randevou: an reta, semèn sa a, pi lwen, san dat', () => {
  const T = '2026-12-24';
  assert.deepEqual(['2026-12-23', '2026-12-24', '2026-12-31', '2027-01-01', null].map((d) => dueState(d, T)), ['late', 'soon', 'soon', 'ok', 'none']);
});
test('objektif: limit la ladan, yon sèl chif deyò ase, san objektif pa gen jijman', () => {
  const f = { bp_sys_max: 140, bp_dia_max: 90, glucose_min: 80, glucose_max: 130, hba1c_max: '7.0' };
  assert.equal(targetState(f, { bp_sys: 140, bp_dia: 90 }), 'in'); assert.equal(targetState(f, { bp_sys: 130, bp_dia: 91 }), 'out');
  assert.equal(targetState(f, { bp_sys: 130, bp_dia: 80, glucose: 70 }), 'out'); assert.equal(targetState(f, { hba1c: '7.0' }), 'in');
  assert.equal(targetState({}, { bp_sys: 200, bp_dia: 120 }), 'none'); assert.equal(targetState(f, {}), 'none');
});
test('dènye chif: vizit anile pa konte, sik ki pa a jen pa konpare', () => {
  const k = [{ seen_on: '2026-10-01', bp_sys: 150, bp_dia: 95, glucose: 120, glucose_when: 'fasting' }, { seen_on: '2026-11-01', glucose: 210, glucose_when: 'other' }, { seen_on: '2026-12-01', bp_sys: 99, bp_dia: 60, void_reason: 'x' }];
  assert.deepEqual(latest(k), { last_on: '2026-11-01', bp_sys: 150, bp_dia: 95, glucose: 120, hba1c: null });
  assert.equal(latest([]).last_on, null);
});
test('grafik: tout pwen ak objektif rete nan kad la, menm ak yon sèl mezi', () => {
  for (const [d, l, g] of [[['2026-10-01', '2026-11-01'], [[150, 138], [95, null]], [140, 90]], [['2026-10-01'], [[7]], []], [['2026-10-01', '2026-10-01'], [[7.2, 7.2]], [7]]]) {
    const p = plot(d, l, g);
    for (const q of p.lines.flat()) assert.ok(q.x >= 0 && q.x <= 100 && q.y >= 0 && q.y <= 100, JSON.stringify(q));
    for (const v of g) assert.ok(p.y(v) >= 0 && p.y(v) <= 100);
  }
});
