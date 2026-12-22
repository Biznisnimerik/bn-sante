// Konvèti yon ekstrè OpenStreetMap (Overpass JSON) an public/data/etablisman.json, lis piblik pou "Jwenn swen".
// node scripts/directory.mjs <overpass.json>    Done: © kontribitè OpenStreetMap, lisans ODbL.
import { readFile, writeFile } from 'node:fs/promises';
import { distanceKm } from '../src/core/directory.js';
const raw = JSON.parse(await readFile(process.argv[2], 'utf8'));
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const title = (s) => clean(s).toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase());
const phone = (s) => { const d = clean(s).split(/[;,/]/)[0].replace(/\D/g, '').replace(/^00/, ''); return d.length === 8 ? `+509${d}` : /^509\d{8}$/.test(d) ? `+${d}` : ''; };
function kind(t) {
  const a = [t['health_facility:type'], t.health_facility_type, t.hfac_type, t.healthcare].join(' ').toLowerCase(), n = clean(t.name).toLowerCase();
  if (t.amenity === 'pharmacy') return 'pharmacy';
  if (t.amenity === 'dentist' || t.healthcare === 'dentist') return 'dentist';
  if (/laborato/.test(a) || /^labo/.test(n)) return 'laboratory';
  if (/dispensary/.test(a) || /dispensaire|dispans/.test(n)) return 'dispensary';
  if (/health_cent|centre de sant|_health_center/.test(a) || /centre de sant|centre medic|centre médic|sant sante/.test(n)) return 'health_center';
  if (/clinic|clinique|mch/.test(a) || ['clinic', 'doctors'].includes(t.amenity) || /cliniq|klinik|cabinet/.test(n)) return 'clinic';
  return 'hospital';
}
const rows = [];
for (const e of raw.elements) {
  const t = e.tags || {}, lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon, all = JSON.stringify(t).toLowerCase();
  // Lopital kan 2010 yo ak sa ki fèmen yo pa ladan l: yo ta voye malad kote ki pa egziste ankò
  if (/^(inconnue?|unknown|unnamed|sans nom|..?|hospital|hopital|hôpital|clinic|clinique|pharmacy|pharmacie|dispensaire|dispensary|doctors)?$/i.test(clean(t.name)) || lat == null || /field.?hospital|field_hospital|cholera_treatment/.test(all) || /closed|destroyed|collapsed/.test(`${t.operational_status} ${t.damage_status}`) || t.disused || t.abandoned || /veterin/.test(all)) continue;
  const has = [];
  if (t.emergency === 'yes' || /emergency|urgence/.test(`${t['healthcare:speciality']} ${t.name}`.toLowerCase())) has.push('ijans');
  if (/maternit|gyna?ecolog/.test(all)) has.push('gwoses');
  if (/paediatric|pediatri|pédiatri/.test(all)) has.push('timoun');
  if (/"healthcare_departments:medical_laboratory":"yes"|"health_service:laboratory":"yes"|laboratoire/.test(all)) has.push('analiz');
  if (/ophtalmo|ophthalmo|optique|opticien/.test(all)) has.push('je');
  if (/dentiste|dentaire/.test(all)) has.push('dan');
  rows.push({ n: clean(t.name).slice(0, 90), k: kind(t), a: +lat.toFixed(5), o: +lng.toFixed(5), c: title(t['paho:commune'] || t['addr:city'] || ''), p: phone(t.phone || t['contact:phone'] || t['phone:business']), ...(t.opening_hours === '24/7' ? { h: 1 } : {}), ...(has.length ? { s: has } : {}) });
}
// menm non a mwens pase 150 m = menm kote; komin ki manke = komin vwazen ki pi pre a (8 km)
const out = [];
for (const r of rows.sort((x, y) => (y.p ? 1 : 0) - (x.p ? 1 : 0))) if (!out.some((q) => q.n.toLowerCase() === r.n.toLowerCase() && distanceKm(q.a, q.o, r.a, r.o) < .15)) out.push(r);
const known = out.filter((r) => r.c);
for (const r of out) if (!r.c) { let best = 8; for (const q of known) { const d = distanceKm(q.a, q.o, r.a, r.o); if (d < best) { best = d; r.c = q.c; } } }
for (const r of out) { if (!r.p) delete r.p; if (!r.c) delete r.c; }
out.sort((x, y) => x.n.localeCompare(y.n));
await writeFile(new URL('../public/data/etablisman.json', import.meta.url), JSON.stringify({ date: raw.osm3s.timestamp_osm_base.slice(0, 10), rows: out }));
console.log(out.length, 'etablisman', Object.entries(out.reduce((c, r) => ({ ...c, [r.k]: (c[r.k] || 0) + 1 }), {})), 'telefòn', out.filter((r) => r.p).length, 'san komin', out.filter((r) => !r.c).length);
