import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { CATEGORIES, OUT_REASONS } from '../src/core/inventory.js';
import { packOf, stockPerms } from '../src/modules/stock-views.js';
import * as ht from '../src/locales/ht.js';
import * as fr from '../src/locales/fr.js';
import * as en from '../src/locales/en.js';

test('chak kategori gen yon imaj etajè ak yon non nan 3 lang yo', () => {
  for (const category of CATEGORIES) assert.ok(existsSync(new URL(`../public/art/et-${packOf({ category, base_unit: 'inite', name: 'X', units: [] })}.webp`, import.meta.url)), category);
  for (const m of [ht, fr, en]) {
    const text = m.default || Object.values(m)[0];
    for (const k of [...CATEGORIES.map((c) => `cat.${c}`), ...OUT_REASONS.map((r) => `inv.reason.${r}`)]) assert.ok(text[k], k);
  }
});
test('teknisyen lab: retire wi, antre stock ak modifye pwodui non', () => {
  const p = stockPerms({ account: { role: 'lab_tech', establishment: { kind: 'clinic' } }, inv: { readOnly: false } });
  assert.deepEqual([p.use, p.move, p.edit, p.adjust, p.costs], [true, false, false, false, false]);
});
