import test from 'node:test';
import assert from 'node:assert/strict';
import { visitFrom } from '../src/modules/offvisit.js';
import { makeSend } from '../src/data/offline-sales.js';

const base = { last_name: 'Egzanp', first_name: 'Tès', sex: 'F', age: '30', temp_c: '38.5', allergies: 'Penisilin, ' };
const rx = { drug_0: 'Penisilin V', dose_0: '1', unit_0: 'tab', route_0: 'po', time_morning_0: '1' };
test('vizit san entènèt: egzije kontni, epi li bloke yon medikaman pasyan an alèjik', () => {
  assert.deepEqual(visitFrom(base, [], 'x').allergies, ['Penisilin']);
  assert.throws(() => visitFrom({ ...base, temp_c: '' }, [], 'x'), { key: 'off.empty' });
  assert.throws(() => visitFrom({ ...base, bp_sys: '120' }, [], 'x'), { key: 'care.bpBoth' });
  assert.throws(() => visitFrom({ ...base, ...rx }, [], 'x'), { key: 'off.allergy' });
  assert.equal(visitFrom({ ...base, ...rx, override: 'pa gen lòt' }, [], 'x').lines.length, 1);
});
test('vizit la rete nan fil la si baz done a poko pare, epi li pa bloke lòt operasyon', async () => {
  const send = makeSend({ syncVisit: async () => { throw Object.assign(new Error('Could not find the function public.sync_offline_visit'), { key: 'error.generic' }); } }, 'e');
  assert.deepEqual(await send({ type: 'visit', opId: 'o', payload: {} }), { status: 'rejected', reason: 'off.needUpdate' });
});
