// Vant san entènèt: kalkil lokal ak règ yo (san DOM, san rezo). Sèvè a reverifye tout bagay lè li senkwonize.
import { totals, tender, toHtg, ratesOf } from './sales.js';
import { bucket, sortLots } from './inventory.js';

export const MAX_LINES = 100;
export const refOf = (rand = () => crypto.getRandomValues(new Uint8Array(6))) =>
  'OFF-' + [...rand()].map((b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');
export class OfflineError extends Error { constructor(code) { super(code); this.code = code; } }
const fail = (code) => { throw new OfflineError(code); };

/** Menm kalkil ak quote_sale sèvè a, sou kopi lokal la. */
export function localQuote({ products, settings, exempt = [], payload }) {
  if (!payload.lines?.length || payload.lines.length > MAX_LINES) fail('empty_cart');
  if (!(payload.discount_bp >= 0 && payload.discount_bp <= 10000)) fail('invalid_discount');
  const rates = ratesOf(settings), skip = new Set(exempt);
  const lines = payload.lines.map((l) => {
    const p = products.find((x) => x.id === l.product_id) || fail('not_found');
    if (p.status !== 'active') fail('archived');
    const unit = p.units.find((u) => u.level === l.level) || fail('invalid_units');
    if (unit.price_minor === null || unit.price_minor === undefined) fail('no_price');
    if (!Number.isInteger(l.quantity) || l.quantity < 1 || l.quantity > 100000) fail('invalid_quantity');
    const price = toHtg(unit.price_minor, p.currency, rates);
    if (price === null) fail('rate_missing');
    return { product_id: p.id, name: p.name, level: unit.level, factor: unit.factor, base_unit: p.base_unit, quantity: l.quantity,
      unit_price_minor: price, regulated: Boolean(p.is_regulated), tax_exempt: skip.has(p.id) };
  });
  return { ...totals(lines, payload.discount_bp || 0, settings), credit_minor: 0, customer_id: null, needs: [] };
}

/**
 * Règ pou vant san entènèt. Retounen yon kòd erè oswa null.
 * Pa gen kredi, pa gen apwobasyon (rabè pi wo pase limit, pwodwi reglemante): sèvè a ta refize yo.
 */
export function offlineBlock({ quote, payload, settings, session, products, today }) {
  if (!session && settings.cash_mode !== 'direct') return 'cash_closed';   // dirèk: sèvè a ouvri kès dirèk la lè vant lan rive
  if (payload.customer_id || payload.credit_minor) return 'offline_credit';
  if (quote.lines.some((l) => l.regulated)) return 'offline_regulated';
  if ((payload.discount_bp || 0) > (settings.max_discount_bp || 0)) return 'offline_discount';
  const need = new Map();
  for (const l of quote.lines) need.set(l.product_id, (need.get(l.product_id) || 0) + l.quantity * l.factor);
  for (const [id, qty] of need) {
    const p = products.find((x) => x.id === id);
    const usable = p.lots.filter((l) => bucket(l.expiry, today) !== 'expired').reduce((n, l) => n + l.on_hand, 0);
    if (usable < qty) return 'stock_insufficient';
  }
  return null;
}

/** Bese stòk lokal la (FEFO) epi retounen kote li pran. Modifye `products` dirèkteman. */
export function consumeLocal(products, quote, today) {
  const taken = [];
  for (const line of quote.lines) {
    const p = products.find((x) => x.id === line.product_id);
    let left = line.quantity * line.factor;
    for (const lot of sortLots(p.lots.filter((l) => l.on_hand > 0 && bucket(l.expiry, today) !== 'expired'))) {
      if (!left) break;
      const real = p.lots.find((l) => l.id === lot.id);
      const take = Math.min(left, real.on_hand);
      real.on_hand -= take; left -= take;
      taken.push({ line_no: line.line_no, lot: real.id, qty: take });
    }
  }
  return taken;
}

/**
 * Konstwi vant offline la: payload sèvè (sa ki voye) + `local` (resi, sèlman pou aparèy sa a).
 * payments: [{method, currency, amount_minor, reference}]
 */
export function buildOfflineSale({ quote, payload, payments, settings, ref, now = new Date(), establishment, cashier }) {
  const result = tender(payments, quote.total_minor, ratesOf(settings));
  if (result.error) fail(result.error);
  const server = {
    lines: payload.lines.map((l) => ({ product_id: l.product_id, level: l.level, quantity: l.quantity })),
    discount_bp: payload.discount_bp || 0, credit_minor: 0, customer_id: null,
    expected_total_minor: quote.total_minor, offline_at: now.toISOString(), offline_ref: ref,
    payments: payments.map((p) => ({ method: p.method, currency: p.currency, amount_minor: p.amount_minor, ...(p.method !== 'cash' ? { reference: String(p.reference || '').trim() } : {}) })),
  };
  const local = { ...quote, id: `off-${ref}`, offline: true, receipt_no: ref, created_at: now.toISOString(), change_minor: result.change,
    paid_minor: quote.total_minor, void: null, returns: [], establishment, cashier, approved: false, tax_number: settings.tax_number, footer: settings.receipt_footer,
    customer_name: null, session_open: true, payments: server.payments.map((p) => ({ ...p, reference: p.reference || null })) };
  for (const l of local.lines) l.returned = 0;
  return { server, local, change_minor: result.change };
}
