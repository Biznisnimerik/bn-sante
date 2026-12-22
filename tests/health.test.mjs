import test from 'node:test';
import assert from 'node:assert/strict';
import { HEALTH } from '../src/core/health.js';
import { DEFAULT_PLANS } from '../src/core/plans.js';

test('ribrik sante: chak sijè konplè nan 3 lang yo, ak sous OMS', () => {
  assert.equal(new Set(HEALTH.map((x) => x.id)).size, HEALTH.length);
  for (const x of HEALTH) {
    assert.match(x.url, /^https:\/\/www\.who\.int\//); assert.match(x.date, /^\d{4}-\d\d-\d\d$/);
    for (const l of ['ht', 'fr', 'en']) { assert.ok(x[l].t && x[l].s && x[l].a, `${x.id}/${l}`); assert.equal(x[l].b.length, 3); }
  }
});
test('Basic gen menm fonksyon ak Plus', () => {
  const f = (c) => DEFAULT_PLANS.find((p) => p.code === c).features;
  for (const k of ['', 'clinic-', 'laboratory-']) assert.deepEqual(f(`${k}basic`), f(`${k}plus`));
});
