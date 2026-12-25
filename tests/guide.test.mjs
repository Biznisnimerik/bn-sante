import test from 'node:test';
import assert from 'node:assert/strict';
import { guideSteps } from '../src/modules/guide.js';
import { ROLES_FOR } from '../src/core/permissions.js';
import ht from '../src/locales/ht.js';

const st = (kind, role, x = {}) => ({ user: { email: 'a@b.c', made: new Date().toISOString() }, account: { establishment: { id: 'e1', kind }, role, clinic_role: null, entitlement: {} }, products: [], clinic: {}, team: [], ...x });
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
  let n = 0; const s = (r, x = {}) => st('pharmacy', r, { user: { email: `m${n++}@b.c`, made: new Date().toISOString() }, online: true, inv: { data: {} }, sales: { data: { today: { count: 0 } } }, ...x });
  assert.equal(firstStep(s('owner')).id, 'identity');
  assert.equal(firstStep(s('owner', { inv: {} })), null);              // done yo poko chaje
  assert.equal(firstStep(s('owner', { online: false })), null);
  assert.equal(firstStep(s('owner', { products: [{ qty: 3 }] })), null);
  // vant yon kòlèg pa konte pou premye pa nouvo kesye a; pwòp premye vant li konte
  const old = s('cashier', { sales: { data: { today: { count: 5 } } } }); assert.equal(firstStep(old).id, 'sell');
  const fresh = s('cashier'); assert.equal(firstStep(fresh).id, 'sell'); fresh.sales.data.today.count = 1; assert.equal(firstStep(fresh), null);
});
test('mèt famasi: idantite, epi premye pwodwi, epi akèy la louvri', async () => {
  const { firstStep } = await import('../src/modules/guide.js');
  const s = st('pharmacy', 'owner', { user: { email: 'nouvo@b.c', made: new Date().toISOString() }, online: true, inv: { data: {} }, sales: { data: { today: { count: 0 } } } });
  assert.equal(firstStep(s).id, 'identity'); Object.assign(s.account.establishment, { address: 'Ri 1', phone: '37' });
  const x = firstStep(s); assert.deepEqual([x.id, x.n, x.all], ['product', 2, 2]);
  s.products = [{ qty: 5 }]; assert.equal(firstStep(s), null);
});
test('paj la eksplike kijan li mache yon sèl fwa', async () => {
  const { guideBar, createGuideController } = await import('../src/modules/guide.js');
  globalThis.location = { hash: '#/sell' };
  const s = st('pharmacy', 'owner', { user: { email: 'tip@b.c', made: new Date().toISOString() }, online: true, products: [{ qty: 5 }], inv: { data: {} }, sales: { data: { today: { count: 0 } } } });
  assert.match(String(guideBar(s)), /seen:sell/);
  createGuideController({ state: s, render() {} }).click('seen:sell'); assert.equal(String(guideBar(s)), '');
});
test('gid la se pou yon nouvo kont sèlman, yon sèl fwa, menm sou yon lòt telefòn', async () => {
  const { guideBar, firstStep, activeStep, createGuideController } = await import('../src/modules/guide.js');
  globalThis.location = { hash: '#/sell' };
  const base = { online: true, products: [{ qty: 5 }], inv: { data: {} }, sales: { data: { today: { count: 0 } } } };
  const old = st('pharmacy', 'owner', { ...base, products: [], user: { email: 'old@b.c', made: '2026-01-01' } });
  assert.equal(firstStep(old), null); assert.equal(activeStep(old), null); assert.equal(String(guideBar(old)), '');
  const made = new Date().toISOString(); let kept = null; const s = st('pharmacy', 'owner', { ...base, user: { email: 'one@b.c', made } });
  assert.ok(activeStep(s)); createGuideController({ state: s, render() {}, remember: (g) => { kept = g; } }).click('seen:sell'); assert.equal(activeStep(s), null);
  if (typeof localStorage !== 'undefined') localStorage.clear?.();
  assert.equal(activeStep(st('pharmacy', 'owner', { ...base, user: { email: 'one@b.c', made, guide: kept } })), null);   // lòt telefòn
});
