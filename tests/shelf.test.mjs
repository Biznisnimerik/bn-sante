import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { packOf } from '../src/modules/stock-views.js';
import { CATEGORIES } from '../src/core/inventory.js';

const p = (name, base_unit, category = 'other', units = []) => ({ name, base_unit, category, units });
test('anbalaj sou etajè a swiv inite a ak non an', () => {
  assert.equal(packOf(p('Antiasid siwo 200 ml', 'flakon', 'digestive')), 'siro');
  assert.equal(packOf(p('Idrokòtizòn', 'tib', 'care')), 'tib');
  assert.equal(packOf(p('Ceftriaxone 1 g', 'anpoul', 'antibiotic')), 'anpoul');
  assert.equal(packOf(p('Vitamin C', 'tablèt', 'vitamin')), 'poud');
  assert.equal(packOf(p('Amoxicillin 500 mg', 'gelil', 'antibiotic')), 'bwat-antibiotic');
});
test('chak anbalaj gen imaj li', () => {
  for (const x of ['siro', 'tib', 'anpoul', 'poud', 'ranje', ...CATEGORIES.map((c) => `bwat-${c}`)]) assert.ok(existsSync(new URL(`../public/art/et-${x}.webp`, import.meta.url)), x);
});
