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
test('premye etap la kenbe nouvo mèt la; yon biznis ki deja ap mache pa bloke', async () => {
  const { firstStep } = await import('../src/modules/guide.js');
  let n = 0; const s = (r, x = {}) => st('pharmacy', r, { user: { email: `m${n++}@b.c` }, online: true, inv: { data: {} }, sales: { data: { today: { count: 0 } } }, ...x });
  assert.equal(firstStep(s('owner')).id, 'identity');
  assert.equal(firstStep(s('owner', { inv: {} })), null);              // done yo poko chaje
  assert.equal(firstStep(s('owner', { online: false })), null);
  assert.equal(firstStep(s('owner', { products: [{ qty: 3 }] })), null);
  // vant yon kòlèg pa konte pou premye pa nouvo kesye a; pwòp premye vant li konte
  const old = s('cashier', { sales: { data: { today: { count: 5 } } } }); assert.equal(firstStep(old).id, 'sell');
  const fresh = s('cashier'); assert.equal(firstStep(fresh).id, 'sell'); fresh.sales.data.today.count = 1; assert.equal(firstStep(fresh), null);
});
