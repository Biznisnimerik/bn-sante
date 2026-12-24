// "Jwenn swen": distans, bezwen ak rechèch sou lis piblik la. Tout kalkil fèt sou aparèy la: pozisyon moun nan pa janm soti ladan l.
export function distanceKm(a1, o1, a2, o2) {
  const r = Math.PI / 180, x = Math.sin((a2 - a1) * r / 2) ** 2 + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin((o2 - o1) * r / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(x)));
}
// Bezwen → kalite etablisman ki konn okipe sa. Se yon oryantasyon, pa yon dyagnostik.
const CARE = ['hospital', 'health_center', 'clinic', 'dispensary'];
export const NEEDS = Object.freeze([
  { id: 'ijans', icon: 'siren', kinds: ['hospital'] },
  { id: 'medikaman', icon: 'medicines', kinds: ['pharmacy'] },
  { id: 'lafyev', icon: 'thermo', kinds: CARE },
  { id: 'gwoses', icon: 'pregnant', kinds: ['hospital', 'health_center'] },
  { id: 'timoun', icon: 'baby', kinds: ['hospital', 'health_center', 'clinic'] },
  { id: 'vaksen', icon: 'syringe', kinds: ['health_center', 'dispensary', 'hospital'] },
  { id: 'swivi', icon: 'heart', kinds: ['health_center', 'clinic', 'hospital', 'dispensary'] },
  { id: 'analiz', icon: 'flask', kinds: ['laboratory'] },
  { id: 'dan', icon: 'tooth', kinds: ['dentist'] },
  { id: 'je', icon: 'eyecare', kinds: [] },
]);
const fold = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// near = {a,o} oswa null. Ak pozisyon: pi pre an premye. San pozisyon: lòd alfabè.
export function findCare(rows, { need = '', text = '', near = null } = {}) {
  const n = NEEDS.find((x) => x.id === need), words = fold(text).split(/\s+/).filter(Boolean);
  const list = rows.filter((r) => (!n || n.kinds.includes(r.k) || r.s?.includes(need)) && (!words.length || words.every((w) => fold(`${r.n} ${r.c || ''}`).includes(w))))
    .map((r) => (near ? { ...r, km: distanceKm(near.a, near.o, r.a, r.o) } : r));
  // Pi pre a toujou an premye. San pozisyon, etablisman BN Santé yo (bn) an premye, sof pou yon ijans.
  if (near) return list.sort((x, y) => x.km - y.km);
  return need === 'ijans' ? list : list.sort((x, y) => (y.bn || 0) - (x.bn || 0));
}
// Mete etablisman BN Santé yo nan lis piblik la; menm non a mwens pase 200 m = menm kote, pa montre l 2 fwa.
export const withPartners = (rows, partners) => [...partners.map((p) => ({ ...p, bn: 1 })),
  ...rows.filter((r) => !partners.some((p) => fold(p.n) === fold(r.n) && distanceKm(p.a, p.o, r.a, r.o) < .2))];
// Rechèch Google Maps toupre moun nan: Google itilize pozisyon aparèy la li menm, nou pa voye l.
const GOOGLE = {"ijans":"hôpital urgence","medikaman":"pharmacie","lafyev":"centre de santé","gwoses":"maternité hôpital","timoun":"pédiatre hôpital","vaksen":"centre de santé vaccination","swivi":"clinique médicale","analiz":"laboratoire médical","dan":"dentiste","je":"ophtalmologue"};
export const googleNearUrl = (need, text = '') => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${GOOGLE[need] || 'hôpital clinique'} ${text}`.trim())}`;
export const mapsUrl = (r) => `https://www.google.com/maps/dir/?api=1&destination=${r.a},${r.o}`;
