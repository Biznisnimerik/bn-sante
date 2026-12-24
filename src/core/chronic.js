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
const RANGES = { bp_sys: [40, 300, 1], bp_dia: [20, 200, 1], glucose: [10, 1500, 1], hba1c: [3, 20], weight_kg: [0.3, 400] };
/** Fòm yon vizit → chaj pou sèvè a. Menm règ ak baz done a (0039), pou yon vizit ki kenbe san entènèt pa refize pita. */
export function checkFrom(d, today) {
  const bad = (key) => { throw Object.assign(new Error(key), { key }); };
  const x = Object.fromEntries(['seen_on', 'next_on', ...Object.keys(RANGES), 'glucose_when', 'meds', 'notes'].map((k) => [k, String(d[k] ?? '').trim()]));
  x.seen_on ||= today;
  if (x.seen_on > today || x.seen_on < plus(today, -3660) || (x.next_on && x.next_on <= today)) bad('inv.err.chronic_dates');
  for (const [k, [lo, hi, whole]] of Object.entries(RANGES)) if (x[k]) { const n = Number(x[k]); if (!(n >= lo && n <= hi) || (whole && !Number.isInteger(n))) bad('chr.badCheck'); }
  if (Boolean(x.bp_sys) !== Boolean(x.bp_dia) || (x.bp_sys && Number(x.bp_sys) <= Number(x.bp_dia))) bad('chr.badCheck');
  if (![...Object.keys(RANGES), 'meds', 'notes'].some((k) => x[k])) bad('chr.badCheck');
  return x;
}
/** Lis la ak vizit ki poko voye yo ladan l, pou pèsonn pa antre menm vizit la de fwa. Menm règ dat ak add_chronic_check. */
export function withPending(items, ops) {
  return items.map((f) => ops.filter((o) => o.status === 'pending' && o.payload.file === f.id).reduce((r, { payload: { check: k } }) => {
    const n = (v) => (v ? Number(v) : null), newest = !r.last_on || k.seen_on >= r.last_on;
    return { ...r, waiting: (r.waiting || 0) + 1, next_on: k.next_on || (k.seen_on >= r.next_on ? null : r.next_on),
      ...(newest ? { last_on: k.seen_on, ...(k.bp_sys ? { bp_sys: n(k.bp_sys), bp_dia: n(k.bp_dia) } : {}), ...(k.glucose && k.glucose_when === 'fasting' ? { glucose: n(k.glucose) } : {}), ...(k.hba1c ? { hba1c: n(k.hba1c) } : {}) } : {}) };
  }, f));
}
/** Pwen yon grafik an pousantaj. lines = [[valè…]…] menm longè ak dates; goals antre nan echèl la pou liy objektif la toujou parèt. */
export function plot(dates, lines, goals = []) {
  const all = [...lines.flat(), ...goals].filter((v) => v != null).map(Number), day = dates.map((d) => Date.parse(d) / 864e5);
  const step = Math.max(...all) - Math.min(...all) > 40 ? 20 : Math.max(...all) - Math.min(...all) > 8 ? 10 : 1;
  const lo = Math.floor(Math.min(...all) / step) * step - (step === 1 ? 1 : 0), hi = Math.ceil((Math.max(...all) + step / 4) / step) * step;
  const span = day.at(-1) - day[0], x = (i) => (span ? ((day[i] - day[0]) / span) * 100 : 50), y = (v) => ((hi - Number(v)) / (hi - lo)) * 100;
  return { lo, hi, y, x, lines: lines.map((l) => l.map((v, i) => (v == null ? null : { x: x(i), y: y(v), v: Number(v), i })).filter(Boolean)) };
}
