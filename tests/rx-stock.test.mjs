import test from 'node:test'; import assert from 'node:assert/strict'; import { stockFor } from '../src/core/meds.js';
test('pwodui ki sanble ak non sou òdonans lan', () => {
  const p = [['Amoxicilline 500', null], ['Clamoxyl', 'Amoxicilline'], ['Acide folique 5mg', null], ['Acide ascorbique', null], ['Paracétamol 500', null, 'archived']].map(([name, generic_name, status = 'active']) => ({ name, generic_name, status }));
  const f = (x) => stockFor(p, x).map((y) => y.name);
  assert.deepEqual(f('amoxicilline 500 mg'), ['Amoxicilline 500', 'Clamoxyl']); assert.deepEqual(f('ACIDE FOLIQUE'), ['Acide folique 5mg']);
  assert.deepEqual(f('Paracetamol'), []); assert.deepEqual(f('500'), []); assert.deepEqual(f(''), []);
});
