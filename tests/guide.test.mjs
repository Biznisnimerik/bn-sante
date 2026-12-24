import test from 'node:test';
import assert from 'node:assert/strict';
import { guideSteps } from '../src/modules/guide.js';
import { ROLES_FOR } from '../src/core/permissions.js';
import ht from '../src/locales/ht.js';

const st = (kind, role, x = {}) => ({ user: { email: 'a@b.c' }, account: { establishment: { id: 'e1', kind }, role, clinic_role: null, entitlement: {} }, products: [], clinic: {}, team: [], ...x });
const ids = (...a) => guideSteps(st(...a)).map((x) => x.id);

test('chak wòl jwenn omwen yon etap, ak tout tèks li', () => {
  for (const [kind, roles] of Object.entries(ROLES_FOR)) for (const role of roles) {
    const r = ids(kind, role); assert.ok(r.length, `${kind} ${role}`);
    for (const id of r) for (const k of ['', '.why', '.how']) assert.ok(ht[`guide.${id}${k}`], id + k);
  }
});
test('yon kesye vann, li pa envite ekip; yon famasi pa wè pasyan', () => {
  const r = ids('pharmacy', 'cashier'); assert.ok(r.includes('sell')); assert.ok(!r.includes('team') && !r.includes('product'));
  assert.ok(!ids('pharmacy', 'owner').includes('patient')); assert.ok(ids('clinic', 'owner').includes('patient'));
});
test('etap la make fèt poukont li lè pwodwi a la', () => {
  const done = (p) => guideSteps(st('pharmacy', 'owner', { products: p })).filter((x) => x.done).map((x) => x.id);
  assert.deepEqual(done([]), []); assert.deepEqual(done([{ qty: 0 }]), ['product']); assert.deepEqual(done([{ qty: 4 }]), ['product', 'receive']);
});
test('yon doktè jwenn etap konsiltasyon an, yon resepsyonis pa jwenn li', () => {
  const as = (r) => guideSteps(st('clinic', r, { account: { establishment: { id: 'e1', kind: 'clinic' }, role: r, clinic_role: null, clinician: true, entitlement: {} } })).map((x) => x.id);
  assert.ok(as('doctor').includes('consult')); assert.ok(!as('receptionist').includes('consult'));
});
