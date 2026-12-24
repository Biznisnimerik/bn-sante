import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleFace } from '../src/modules/labels.js';
import { code128, modules } from '../src/core/code128.js';

const order = (patient, urgent = false) => ({ order_no: 'L2026-000123', urgent, items: [{ name: 'Glisemi' }, { name: 'VIH' }],
  patient: { last_name: 'Egzanp', first_name: '<b>Pasyan', sex: 'F', birth_date: '1990-04-12', record_no: '2026-000001', ...patient } });

test('etikèt echantiyon: 2 idantifyan, nimewo demann, epi non an pa ka antre kòd', () => {
  const s = String(sampleFace(order({})));
  for (const x of ['EGZANP', '12/04/1990', '2026-000001', 'L2026-000123', 'Glisemi']) assert.ok(s.includes(x), x);
  assert.ok(!s.includes('<b>Pasyan'));
});
test('laj apeprè: ane a sèlman, pa yon fo dat', () => {
  const s = String(sampleFace(order({ birth_year_estimated: true })));
  assert.ok(s.includes('1990') && !s.includes('12/04/1990'));
});
test('kòd ba demann nan ase laj pou yon eskanè (200 modil pou 46 mm)', () => assert.ok(modules(code128('L2026-000123')) <= 200));
