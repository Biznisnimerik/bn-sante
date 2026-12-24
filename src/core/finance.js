// Èd pou rapò finansye: peryòd ak gwoupman pa jou / semèn / mwa. Pa gen done sansib isit la.
const iso = (d) => d.toISOString().slice(0, 10);
const utc = (s) => new Date(`${s}T00:00:00Z`);
export const addDays = (s, n) => { const d = utc(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };

export const PERIODS = ['today', 'week', 'month', 'lastmonth', 'year'];

// today = "YYYY-MM-DD" (jou Ayiti). Retounen { from, to }.
export function periodRange(kind, today, fyMonth = 10) {
  if (kind === 'today') return { from: today, to: today };
  if (kind === 'week') return { from: addDays(today, -6), to: today };
  const first = `${today.slice(0, 8)}01`;
  if (kind === 'month') return { from: first, to: today };
  if (kind === 'lastmonth') { const end = addDays(first, -1); return { from: `${end.slice(0, 8)}01`, to: end }; }
  if (kind === 'year') { const y = Number(today.slice(0, 4)), start = (n) => `${n}-${String(fyMonth).padStart(2, '0')}-01`; return { from: start(y) <= today ? start(y) : start(y - 1), to: today }; }
  throw new Error(`peryòd enkoni: ${kind}`);
}

export function validRange(from, to) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from || '') || !/^\d{4}-\d{2}-\d{2}$/.test(to || '')) return false;
  if (Number.isNaN(utc(from).getTime()) || Number.isNaN(utc(to).getTime()) || from > to) return false;
  return (utc(to) - utc(from)) / 864e5 <= 400;
}

const weekStart = (s) => { const d = utc(s), wd = (d.getUTCDay() + 6) % 7; return addDays(s, -wd); };
const keyOf = (day, unit) => (unit === 'month' ? day.slice(0, 7) : unit === 'week' ? weekStart(day) : day);

// Gwoupe lis jou yo. Chak gwoup: { key, count, sales_minor, refunds_minor, cogs_minor, expenses_minor, net_minor }
export function groupDaily(daily, unit = 'day') {
  const out = new Map();
  for (const d of daily) {
    const key = keyOf(d.day, unit);
    const g = out.get(key) || { key, count: 0, sales_minor: 0, refunds_minor: 0, cogs_minor: 0, expenses_minor: 0, net_minor: 0 };
    g.count += d.count; g.sales_minor += d.sales_minor; g.refunds_minor += d.refunds_minor; g.cogs_minor += d.cogs_minor; g.expenses_minor += d.expenses_minor;
    g.net_minor = g.sales_minor - g.refunds_minor - g.cogs_minor - g.expenses_minor;
    out.set(key, g);
  }
  return [...out.values()].sort((a, b) => a.key.localeCompare(b.key));
}

// Pousantaj maj brit (sou vant net). null si pa gen vant net.
export function marginPct(report) {
  const net = report.sales_minor - report.refunds_minor;
  return net > 0 ? Math.round((report.gross_profit_minor / net) * 1000) / 10 : null;
}
