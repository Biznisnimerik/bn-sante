import test from 'node:test';
import assert from 'node:assert/strict';
import { menu } from '../src/modules/menu.js';

const routes = (kind, role) => menu({ account: { establishment: { kind }, role, clinic_role: null, entitlement: {} }, clinic: {} }).flatMap((g) => g.items.map((x) => x.route));

test('chak ekran parèt yon sèl fwa nan meni an', () => {
  for (const kind of ['pharmacy', 'clinic', 'laboratory']) { const r = routes(kind, 'owner'); assert.equal(new Set(r).size, r.length, kind); assert.ok(r.includes('home') && r.includes('jwenn') && r.includes('security')); }
});
test('yon kesye pa wè finans ni acha; yon famasi pa wè ekran klinik', () => {
  const r = routes('pharmacy', 'cashier'); assert.ok(r.includes('sell')); for (const x of ['fin', 'buy']) assert.ok(!r.includes(x), x);
  for (const x of ['queue', 'patients', 'lab', 'vax', 'billing']) assert.ok(!routes('pharmacy', 'owner').includes(x), x);
});
