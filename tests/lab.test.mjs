import test from 'node:test';
import assert from 'node:assert/strict';
import { labFlag, LAB_SEED } from '../src/core/lab.js';

test('drapo lab: menm règ ak private.lab_flag', () => {
  const hb = LAB_SEED.find((x) => x.name === 'Hémoglobine');
  assert.equal(labFlag(hb, '14'), 'normal');
  assert.equal(labFlag(hb, '12,5'), 'low');
  assert.equal(labFlag(hb, '6.5'), 'critical_low');
  assert.equal(labFlag(hb, '18'), 'high');
  assert.equal(labFlag(hb, '21'), 'critical_high');
  assert.equal(labFlag({ kind: 'numeric', ref_low: null, ref_high: null }, '5'), 'none');
  assert.equal(labFlag({ kind: 'numeric', ref_low: null, ref_high: 200 }, '150'), 'normal');
  const malaria = LAB_SEED.find((x) => x.name === 'Paludisme TDR');
  assert.equal(labFlag(malaria, ' négatif '), 'normal');
  assert.equal(labFlag(malaria, 'Positif'), 'abnormal');
  assert.equal(labFlag(LAB_SEED.find((x) => x.name === 'Test de grossesse'), 'Positif'), 'none');
  assert.equal(LAB_SEED.length, 20);
});
