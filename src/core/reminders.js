// Rapèl randevou: ki moun pou rele. Anplwaye a voye mesaj la li menm; aplikasyon an pa voye anyen.
const DAY = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Port-au-Prince' });

/** Nimewo pou wa.me: 8 chif = nimewo ayisyen san kòd peyi; lòt nimewo dwe gen kòd peyi a (+ oswa 00). Sinon null. */
export function waNumber(phone) {
  const raw = String(phone || '').trim(), d = raw.replace(/\D/g, '');
  if (/^[2-5]\d{7}$/.test(d)) return `509${d}`;
  if (/^509[2-5]\d{7}$/.test(d)) return d;
  const n = raw.startsWith('+') ? d : raw.startsWith('00') ? d.slice(2) : '';
  return /^[1-9]\d{8,14}$/.test(n) ? n : null;
}

/** appts = randevou 7 dènye jou yo, jodi a ak demen. Moun ki gen yon lòt randevou k ap vini pa nan "rate" ankò. */
export function reminderLists(appts, today, tomorrow) {
  const byTime = [...appts].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const next = byTime.filter((a) => a.status === 'booked' && DAY(a.starts_at) === tomorrow);
  const last = new Map();
  for (const a of byTime) if (DAY(a.starts_at) <= today && a.status !== 'cancelled') last.set(a.patient.id, a);
  const coming = new Set(byTime.filter((a) => a.status === 'booked' && DAY(a.starts_at) >= today).map((a) => a.patient.id));
  const missed = [...last.values()].filter((a) => !coming.has(a.patient.id) && (a.status === 'no_show' || (a.status === 'booked' && DAY(a.starts_at) < today)));
  return { next, missed: missed.reverse() };
}
