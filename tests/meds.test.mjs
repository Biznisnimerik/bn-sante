import test from 'node:test';
import assert from 'node:assert/strict';
import { medClass, isHighAlert, allergyHits, medKey } from '../src/core/meds.js';

test('fanmi medikaman: fransè, angle, aksan', () => {
  assert.equal(medClass('Amoxicilline 500 mg'), 'penicillin');
  assert.equal(medClass('Pénicilline'), 'penicillin');
  assert.equal(medClass('Ceftriaxone'), 'cephalosporin');
  assert.equal(medClass('Cotrimoxazole'), 'sulfonamide');
  assert.equal(medClass('Ibuprofène 400 mg'), 'nsaid');
  assert.equal(medClass('AINS'), 'nsaid');
  assert.equal(medClass('Paracétamol'), null);
  assert.equal(medKey('50%_x'), '50x');
});
test('alèji kwaze: menm sibstans oswa menm fanmi; alèji retire pa konte', () => {
  const al = [{ substance: 'Pénicilline' }, { substance: 'AINS', is_active: false }];
  assert.deepEqual(allergyHits(al, 'Amoxicilline 500 mg'), ['Pénicilline']);
  assert.deepEqual(allergyHits(al, 'Ibuprofène'), []);
  assert.deepEqual(allergyHits(al, 'Métronidazole'), []);
  assert.deepEqual(allergyHits([{ substance: 'metronidazole' }], 'Métronidazole 250 mg'), ['metronidazole']);
});
test('medikaman gwo risk (ISMP)', () => {
  for (const d of ['Insuline rapide', 'Héparine', 'Morphine', 'Chlorure de potassium 10%', 'Ocytocine']) assert.ok(isHighAlert(d), d);
  for (const d of ['Paracétamol', 'Amoxicilline']) assert.ok(!isHighAlert(d), d);
});
