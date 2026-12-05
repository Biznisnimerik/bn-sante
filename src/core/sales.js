// Règ vant yo (san DOM, san rezo). Sèvè a se li ki deside; isit la sèvi pou ekran an ak mòd demonstrasyon.
import { convert, parseAmount } from './money.js';

export const PAY_METHODS = Object.freeze(['cash', 'moncash', 'natcash']);
export const toHtg = (minor, currency, rates) => convert(minor, currency, 'HTG', rates);
export const ratesOf = (settings) => ({
  ...(settings?.usd_rate ? { USD: settings.usd_rate } : {}),
  ...(settings?.dop_rate ? { DOP: settings.dop_rate } : {}),
});
/** "5" oswa "2,5" (pousan) -> pwen debaz (500, 250). Vid = 0. Null si li pa valid. */
export function percentToBp(text) {
  if (!String(text ?? '').trim()) return 0;
  const bp = parseAmount(text);
  return bp === null || bp > 10000 ? null : bp;
}
const div = (a, b) => Number((BigInt(a) * 2n + BigInt(b)) / (BigInt(b) * 2n));
const mulDiv = (a, m, b) => Number((BigInt(a) * BigInt(m) * 2n + BigInt(b)) / (BigInt(b) * 2n));

/** Menm kalkil ak private.quote_sale. `lines` gen pri HTG a deja. */
export function totals(lines, discountBp, settings) {
  const subtotal = lines.reduce((n, l) => n + l.unit_price_minor * l.quantity, 0);
  const discount = mulDiv(subtotal, discountBp, 10000);
  let running = 0, given = 0, total = 0, taxTotal = 0;
  const out = lines.map((l, i) => {
    const gross = l.unit_price_minor * l.quantity;
    running += gross;
    const share = subtotal ? mulDiv(discount, running, subtotal) - given : 0;
    given += share;
    const net = gross - share;
    let tax = 0, lineTotal = net;
    if (settings.tax_enabled && !l.tax_exempt) {
      const rate = settings.tax_rate_bp;
      if (settings.tax_included) tax = mulDiv(net, rate, 10000 + rate);
      else { tax = mulDiv(net, rate, 10000); lineTotal = net + tax; }
    }
    total += lineTotal; taxTotal += tax;
    return { ...l, line_no: i + 1, gross_minor: gross, discount_minor: share, tax_minor: tax, total_minor: lineTotal };
  });
  return { lines: out, subtotal_minor: subtotal, discount_bp: discountBp, discount_minor: discount, tax_minor: taxTotal,
    tax_rate_bp: settings.tax_enabled ? settings.tax_rate_bp : null, tax_included: settings.tax_included, total_minor: total };
}
export const lineRefund = (total, quantity, before, back) => div(total * (before + back), quantity) - div(total * before, quantity);

/** Peman yo kont montan pou peye a. `payments`: [{method, currency, amount_minor, reference}] */
export function tender(payments, due, rates) {
  let tendered = 0, cash = 0, mobile = 0, error = null;
  for (const p of payments) {
    const htg = toHtg(p.amount_minor, p.currency, rates);
    if (htg === null) { error = 'rate_missing'; continue; }
    if (p.method !== 'cash' && !(p.reference?.trim().length >= 3)) error ||= 'reference_required';
    tendered += htg;
    if (p.method === 'cash') cash += htg; else mobile += htg;
  }
  const change = Math.max(0, tendered - due);
  if (!error && tendered < due) error = 'payment_short';
  if (!error && (mobile > due || change > cash)) error = 'payment_over';
  return { tendered, change, short: Math.max(0, due - tendered), error };
}
