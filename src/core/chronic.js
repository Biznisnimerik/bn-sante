// Swivi maladi kwonik: konpare dènye chif yo ak objektif klinisyen an te mete. Pa gen okenn limit medikal ki ekri nan aplikasyon an.
export const CONDITIONS = ['hypertension', 'diabetes', 'asthma', 'epilepsy', 'heart', 'sickle', 'kidney', 'other'];
const plus = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** Randevou: late (dat la pase), soon (7 jou), ok, none (pa gen dat). */
export const dueState = (next, today) => (!next ? 'none' : next < today ? 'late' : next <= plus(today, 7) ? 'soon' : 'ok');

/** Chak mezi: true = nan objektif la, false = deyò, null = pa gen chif oswa pa gen objektif. */
export function measures(f, v) {
  const has = (...x) => x.every((y) => y != null);
  return {
    bp: has(f.bp_sys_max, v.bp_sys) ? v.bp_sys <= f.bp_sys_max && v.bp_dia <= f.bp_dia_max : null,
    glucose: v.glucose != null && (f.glucose_min != null || f.glucose_max != null) ? v.glucose >= (f.glucose_min ?? 0) && v.glucose <= (f.glucose_max ?? Infinity) : null,
    hba1c: has(f.hba1c_max, v.hba1c) ? Number(v.hba1c) <= Number(f.hba1c_max) : null,
  };
}
export function targetState(f, v = f) {
  const all = Object.values(measures(f, v));
  return all.includes(false) ? 'out' : all.includes(true) ? 'in' : 'none';
}
/** Dènye chif chak mezi nan yon dosye (sik: sèlman sa ki pran a jen, tankou objektif la). */
export function latest(checks) {
  const ok = checks.filter((k) => !k.void_reason), last = (f) => ok.filter(f).at(-1) || {};
  const bp = last((k) => k.bp_sys != null);
  return { last_on: ok.at(-1)?.seen_on || null, bp_sys: bp.bp_sys ?? null, bp_dia: bp.bp_dia ?? null, glucose: last((k) => k.glucose != null && k.glucose_when === 'fasting').glucose ?? null, hba1c: last((k) => k.hba1c != null).hba1c ?? null };
}
/** Pwen yon grafik an pousantaj. lines = [[valè…]…] menm longè ak dates; goals antre nan echèl la pou liy objektif la toujou parèt. */
export function plot(dates, lines, goals = []) {
  const all = [...lines.flat(), ...goals].filter((v) => v != null).map(Number), day = dates.map((d) => Date.parse(d) / 864e5);
  const step = Math.max(...all) - Math.min(...all) > 40 ? 20 : Math.max(...all) - Math.min(...all) > 8 ? 10 : 1;
  const lo = Math.floor(Math.min(...all) / step) * step - (step === 1 ? 1 : 0), hi = Math.ceil((Math.max(...all) + step / 4) / step) * step;
  const span = day.at(-1) - day[0], x = (i) => (span ? ((day[i] - day[0]) / span) * 100 : 50), y = (v) => ((hi - Number(v)) / (hi - lo)) * 100;
  return { lo, hi, y, x, lines: lines.map((l) => l.map((v, i) => (v == null ? null : { x: x(i), y: y(v), v: Number(v), i })).filter(Boolean)) };
}
