// Kalkil dat gwosès (280 jou apre premye jou dènye règ). Se yon kalkil kalandriye, pa yon dyagnostik.
const n = (d) => Date.parse(`${d}T00:00:00Z`) / 864e5;
const iso = (x) => new Date(x * 864e5).toISOString().slice(0, 10);
export const dueFrom = (lmp) => iso(n(lmp) + 280);
export const dayOfWeek = (due, week) => iso(n(due) - 280 + week * 7);
/** Laj gwosès la nan yon dat: { weeks, days } */
export function ageOn(due, date) { const d = 280 - (n(due) - n(date)); return { weeks: Math.floor(d / 7), days: ((d % 7) + 7) % 7, total: d }; }
/** Kalandriye klinik la: chak vizit prevwa ak dat li; "done" si gen yon vizit ant semèn sa a ak pwochen an. */
export const planned = (due, weeks, visits, today) => weeks.map((w, i) => {
  const from = dayOfWeek(due, w), to = weeks[i + 1] ? dayOfWeek(due, weeks[i + 1]) : '9999-12-31';
  return { week: w, on: from, state: visits.some((v) => !v.void_reason && v.seen_on >= from && v.seen_on < to) ? 'done' : from > today ? 'coming' : 'none' };
});
