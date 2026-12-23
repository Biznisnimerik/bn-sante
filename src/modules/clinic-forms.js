// Fòm klinik → objè sèvè a: menm règ pou vizit nòmal ak vizit san entènèt.
import { getLang } from '../core/i18n.js';
import { TIMES, writeTimes } from '../core/dose-times.js';

const VITAL_KEYS = ['bp_sys', 'bp_dia', 'temp_c', 'pulse', 'resp_rate', 'spo2', 'weight_kg', 'height_cm', 'pain'];
const bad = (key) => Object.assign(new Error(key), { key });
// Fòm pasyan → objè sèvè a. Si moun nan bay yon laj olye dat, nou estime 1e janvye ane a.
export function patientFrom(d) {
  let birth = d.birth_date || null, estimated = false;
  if (!birth && d.age !== '' && d.age !== undefined) {
    const y = new Date().getFullYear() - Number(d.age);
    if (Number.isFinite(y)) { birth = `${y}-01-01`; estimated = true; }
  }
  const keep = ['first_name', 'last_name', 'sex', 'phone', 'nif', 'cin', 'address', 'emergency_name', 'emergency_phone', 'guardian_name'];
  const p = Object.fromEntries(keep.map((k) => [k, (d[k] || '').trim()]));
  return { ...p, id: d.id || null, birth_date: birth, birth_year_estimated: estimated };
}
export const vitalsFrom = (d) => Object.fromEntries(VITAL_KEYS.filter((k) => String(d[k] ?? '').trim() !== '').map((k) => [k, Number(d[k])]));
export function rxLinesFrom(data, count, products) {
  const byName = new Map((products || []).map((p) => [p.name.trim().toLowerCase(), p.id]));
  const val = (k, i) => String(data[`${k}_${i}`] ?? '').trim();
  const lines = Array.from({ length: count }, (_, i) => ({ product_id: byName.get(val('drug', i).toLowerCase()) || null,
    drug: val('drug', i), dose: Number(val('dose', i)), dose_unit: val('unit', i), route: val('route', i), frequency: writeTimes(TIMES.filter((k) => data[`time_${k}_${i}`]), val('freq', i), ['ht', 'fr', 'en'].indexOf(getLang())),
    duration_days: val('days', i) ? Number(val('days', i)) : null, quantity: val('qty', i) ? Number(val('qty', i)) : null, instructions: val('note', i) }));
  if (lines.some((l) => !l.frequency)) throw bad('rx.needTime');
  if (lines.some((l) => l.frequency.length > 60)) throw bad('rx.timeLong');
  return lines;
}
