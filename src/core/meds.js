// Sekirite medikaman: menm règ ak private.med_key / med_class / is_high_alert nan 0021_clinic_prescriptions.sql.
// Isit la se pou avèti doktè a davans (ak apèsi a). Se sèvè a ki deside an dènye.
export const DOSE_UNITS = Object.freeze(['mg', 'mcg', 'g', 'ml', 'iu', 'tab', 'caps', 'drop', 'sachet', 'puff', 'appl']);
export const ROUTES = Object.freeze(['po', 'sl', 'iv', 'im', 'sc', 'topical', 'inhaled', 'rectal', 'vaginal', 'eye', 'ear', 'nasal']);
const CLASSES = [
  ['penicillin', ['penicil', 'amoxicil', 'ampicil', 'cloxacil', 'oxacil', 'piperacil', 'augmentin', 'benzathine', 'extencilline']],
  ['cephalosporin', ['cephalo', 'cefalo', 'cef', 'ceph']],
  ['sulfonamide', ['sulfa', 'cotrimox', 'co-trimox', 'bactrim', 'fansidar']],
  ['nsaid', ['ains', 'nsaid', 'anti-inflammatoire', 'ibupro', 'diclof', 'naprox', 'aspirin', 'acetylsalicyl', 'ketopro', 'indometh', 'piroxi', 'meloxi', 'celecox']],
];
const HIGH_ALERT = ['insulin', 'insuline', 'heparin', 'heparine', 'enoxaparin', 'enoxaparine', 'warfarin', 'warfarine', 'morphin', 'tramadol', 'codein',
  'fentanyl', 'pethidin', 'oxycodon', 'methadon', 'potassium chlor', 'kcl', 'chlorure de potassium', 'methotrexat', 'magnesium sulfat',
  'sulfate de magnesium', 'oxytocin', 'ocytocin', 'digoxin', 'misoprostol'];
const FROM = 'àâäéèêëîïôöùûüç', TO = 'aaaeeeeiioouuuc';
export const medKey = (x) => [...String(x ?? '').trim().toLowerCase()].map((ch) => (FROM.includes(ch) ? TO[FROM.indexOf(ch)] : ch)).filter((ch) => ch !== '%' && ch !== '_').join('');
export function medClass(x) {
  const k = medKey(x);
  return CLASSES.find(([, stems]) => stems.some((s) => k.startsWith(s) || k.includes(` ${s}`)))?.[0] || null;
}
export const isHighAlert = (x) => HIGH_ALERT.some((s) => medKey(x).includes(s));
// Alèji aktif ki touche yon medikaman (menm sibstans oswa menm fanmi)
export function allergyHits(allergies, drug) {
  const d = medKey(drug), c = medClass(drug);
  return allergies.filter((a) => a.is_active !== false).map((a) => a.substance)
    .filter((s) => d.includes(medKey(s)) || medKey(s).includes(d) || (c && medClass(s) === c)).sort();
}
// Pwodui nan stòk ki sanble ak non sou òdonans lan: tout mo ki gen 4 lèt oswa plis dwe ladan. Se famasyen an ki konfime.
export function stockFor(products, drug) {
  const words = medKey(drug).split(/[^a-z]+/).filter((w) => w.length > 3);
  return words.length ? products.filter((p) => { const k = medKey(`${p.name} ${p.generic_name || ''}`); return p.status === 'active' && words.every((w) => k.includes(w)); }) : [];
}
