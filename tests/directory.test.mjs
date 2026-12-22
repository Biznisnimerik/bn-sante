import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { NEEDS, distanceKm, findCare, googleNearUrl, mapsUrl, withPartners } from '../src/core/directory.js';
const { rows } = JSON.parse(await readFile(new URL('../public/data/etablisman.json', import.meta.url), 'utf8'));

test('distans: Pòtoprens → Okap apeprè 137 km', () => assert.ok(Math.abs(distanceKm(18.5392, -72.335, 19.7579, -72.2045) - 136.2) < 3));
test('lis la: okenn lopital kan, tout pwen yo an Ayiti', () => {
  assert.ok(rows.length > 1000);
  for (const r of rows) { assert.ok(r.a > 17.9 && r.a < 20.2 && r.o > -74.6 && r.o < -71.5, r.n); assert.doesNotMatch(r.n, /field hospital/i); if (r.p) assert.match(r.p, /^\+509\d{8}$/); }
});
test('rechèch: pi pre a an premye, bezwen ak aksan', () => {
  const l = findCare(rows, { need: 'medikaman', near: { a: 19.7579, o: -72.2045 } });
  assert.ok(l.every((r) => r.k === 'pharmacy') && l[0].km <= l[1].km && l[0].km < 5);
  assert.deepEqual(findCare([{ n: 'Hôpital Test', k: 'hospital', c: 'Gonaïves', a: 19, o: -72 }], { text: 'hopital gonaives' }).length, 1);
  for (const n of NEEDS) assert.ok(findCare(rows, { need: n.id }).length > 0, n.id);
  assert.equal(googleNearUrl('medikaman', 'Jacmel'), 'https://www.google.com/maps/search/?api=1&query=pharmacie%20Jacmel');
  assert.equal(mapsUrl({ a: 1, o: 2 }), 'https://www.google.com/maps/dir/?api=1&destination=1,2');
});
test('etablisman BN Santé: pa 2 fwa, an premye san pozisyon, men pa janm pou yon ijans oswa ak pozisyon', () => {
  const osm = [{ n: 'Klinik A', k: 'hospital', a: 19, o: -72 }, { n: 'Lopital B', k: 'hospital', a: 19.01, o: -72 }], bn = [{ id: '1', n: 'KLINIK A', k: 'clinic', s: ['ijans'], a: 19, o: -72.0001 }];
  const all = withPartners(osm, [{ ...bn[0], a: 19.05 }]); assert.equal(withPartners(osm, bn).length, 2);
  assert.equal(findCare([...all].reverse())[0].id, '1'); assert.equal(findCare([...all].reverse(), { need: 'ijans' })[0].n, 'Lopital B');
  assert.equal(findCare(all, { near: { a: 19, o: -72 } })[0].n, 'Klinik A');
});
