import test from 'node:test';
import assert from 'node:assert/strict';
import { rxNeed } from '../src/modules/meds-views.js';
import { can, setInsidePharmacy } from '../src/core/permissions.js';
import { menu } from '../src/modules/menu.js';
const unit = (price) => [{ level: 'base', factor: 1, price_minor: price }];
const s = { inv: { data: { today: '2026-12-24', products: [
  { id: 'a', status: 'active', units: unit(500), lots: [{ id: '1', on_hand: 10, expiry: '2027-05-01' }, { id: '2', on_hand: 50, expiry: '2026-01-01' }] },
  { id: 'b', status: 'active', units: unit(null), lots: [{ id: '3', on_hand: 9, expiry: null }] }] } } };
test('famasi entèn: yon lo ki ekspire pa konte, epi nou pa janm pran plis pase stock la', () => {
  assert.equal(rxNeed(s, { product_id: 'a', quantity: '21' }).take, 10);
  assert.equal(rxNeed(s, { product_id: 'a', quantity: 2.5 }).take, 3);
  assert.equal(rxNeed(s, { product_id: 'a', quantity: null }).take, 1);
});
test('famasi entèn: pwodwi san pri oswa ki pa nan klinik la pa antre nan panye a', () => {
  assert.equal(rxNeed(s, { product_id: 'b', quantity: 2 }).take, 0);
  assert.equal(rxNeed(s, { drug: 'Lòt', quantity: 2 }).take, 0);
});
test('famasi entèn: yon klinik gen Vann ak Òdonans; yon laboratwa pa genyen l', () => {
  setInsidePharmacy(false); assert.ok(!can('nurse', 'sales.create') && !can('nurse', 'rx.dispense'));
  setInsidePharmacy(true); assert.ok(can('nurse', 'sales.create') && can('nurse', 'rx.dispense') && !can('nurse', 'members.manage'));
  const r = (kind) => menu({ account: { role: 'owner', clinician: true, establishment: { kind } } }).flatMap((g) => g.items.map((i) => i.route));
  assert.ok(r('clinic').includes('sell') && r('clinic').includes('rx')); setInsidePharmacy(false); assert.ok(!r('laboratory').includes('sell'));
});
test('yon mèt klinik ki poko ouvri famasi a wè bouton pou ouvri l; yon mis pa wè l', async () => {
  const { canOpenPharmacy } = await import('../src/modules/meds-views.js'), { setInsidePharmacy } = await import('../src/core/permissions.js'), { menu } = await import('../src/modules/menu.js');
  const s = (role, kind = 'clinic') => ({ account: { role, establishment: { kind }, entitlement: {} }, clinic: {}, products: [] });
  setInsidePharmacy(false);
  assert.ok(canOpenPharmacy(s('owner'))); assert.ok(!canOpenPharmacy(s('nurse'))); assert.ok(!canOpenPharmacy(s('owner', 'pharmacy')));
  assert.ok(menu(s('owner')).some((g) => g.items.some((x) => x.route === 'rx')));
  setInsidePharmacy(true); assert.ok(!canOpenPharmacy(s('owner'))); setInsidePharmacy(false);
});
