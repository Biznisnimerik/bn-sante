// Laboratwa (0022_clinic_lab.sql): menm drapo ak private.lab_flag, pou vèsyon demonstrasyon an ak tès yo.
export const LAB_FLAGS = ['normal', 'low', 'high', 'critical_low', 'critical_high', 'abnormal', 'none'];

export function labFlag(item, value) {
  const txt = String(value ?? '').trim();
  if (item.kind === 'text') {
    if (item.normal_text == null) return 'none';
    return txt.toLowerCase() === String(item.normal_text).trim().toLowerCase() ? 'normal' : 'abnormal';
  }
  const num = txt === '' ? null : Number(txt.replace(',', '.'));
  if (num == null || !Number.isFinite(num)) return 'none';
  const has = (x) => x != null && x !== '';
  if (has(item.crit_low) && num < item.crit_low) return 'critical_low';
  if (has(item.crit_high) && num > item.crit_high) return 'critical_high';
  if (has(item.ref_low) && num < item.ref_low) return 'low';
  if (has(item.ref_high) && num > item.ref_high) return 'high';
  if (!has(item.ref_low) && !has(item.ref_high)) return 'none';
  return 'normal';
}

// Menm lis debaz ak seed_lab_catalog (limit granmoun). Chak lab dwe tcheke yo ak pwòp aparèy li.
const N = (name, unit, ref_low, ref_high, ref_low_f, ref_high_f, crit_low, crit_high) => ({ name, kind: 'numeric', unit, ref_low, ref_high, ref_low_f, ref_high_f, crit_low, crit_high, normal_text: null });
const T = (name, normal_text = null) => ({ name, kind: 'text', unit: null, ref_low: null, ref_high: null, ref_low_f: null, ref_high_f: null, crit_low: null, crit_high: null, normal_text });
export const LAB_SEED = [
  N('Hémoglobine', 'g/dL', 13, 17, 12, 15.5, 7, 20), N('Hématocrite', '%', 40, 52, 36, 46, 21, 60),
  N('Globules blancs', '10³/µL', 4, 11, null, null, 2, 30), N('Plaquettes', '10³/µL', 150, 400, null, null, 50, 1000),
  N('Glycémie', 'mg/dL', 70, 100, null, null, 40, 450), N('Créatinine', 'mg/dL', 0.7, 1.3, 0.6, 1.1, null, 7),
  N('Urée', 'mg/dL', 15, 45, null, null, null, null), N('Sodium', 'mEq/L', 135, 145, null, null, 120, 160),
  N('Potassium', 'mEq/L', 3.5, 5.1, null, null, 2.8, 6.2), N('Cholestérol total', 'mg/dL', null, 200, null, null, null, null),
  N('ALAT (SGPT)', 'U/L', 7, 56, null, null, null, null),
  T('Paludisme TDR', 'Négatif'), T('Goutte épaisse', 'Négatif'), T('VIH test rapide', 'Négatif'), T('Syphilis RPR', 'Non réactif'),
  T('Hépatite B (AgHBs)', 'Négatif'), T('Typhoïde (Widal)', 'Négatif'), T('Test de grossesse'), T('Groupe sanguin et Rhésus'), T('Bandelette urinaire'),
];
