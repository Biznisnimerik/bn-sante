// Règ stock yo (san DOM, san rezo). Sèvè a aplike menm règ yo ankò: sa a pa yon sekirite.
export const LEVELS = Object.freeze(['base', 'blister', 'box']);
export const CATEGORIES = Object.freeze(['pain', 'antibiotic', 'vitamin', 'digestive', 'care', 'cosmetic', 'hygiene', 'baby', 'food', 'equipment', 'reagent', 'other']);
export const OUT_REASONS = Object.freeze(['used', 'damaged', 'expired', 'loss', 'supplier_return', 'other']);

const dayNumber = (iso) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 864e5);
// Dat la an Ayiti, menm si aparèy la sou yon lòt fizo.
export const haitiToday = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Port-au-Prince', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

/** Yon lot valab jiska dat ekspirasyon an enkli. */
export function bucket(expiry, today) {
  if (!expiry) return 'none';
  const left = dayNumber(expiry) - dayNumber(today);
  if (left < 0) return 'expired';
  if (left <= 30) return 'd30';
  if (left <= 60) return 'd60';
  return left <= 90 ? 'd90' : 'ok';
}
/** Premye ki pou ekspire a anvan (FEFO). Lot san dat yo an dènye. */
export const sortLots = (lots) => [...lots].sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999'));
const sum = (lots) => lots.reduce((n, l) => n + l.on_hand, 0);
export const totalQty = (p) => sum(p.lots);
export const usableQty = (p, today) => sum(p.lots.filter((l) => bucket(l.expiry, today) !== 'expired'));
export function statusOf(p, today) {
  const q = usableQty(p, today);
  if (q <= 0) return 'out';
  return q <= p.min_stock ? 'low' : 'ok';
}
export const unitOf = (p, level) => p.units.find((u) => u.level === level);

/** 234 ak bwat=100, plakèt=10 → [{box,2},{blister,3},{base,4}] */
export function breakdown(qty, units) {
  let left = qty;
  const out = [];
  for (const u of [...units].sort((a, b) => b.factor - a.factor)) {
    const n = Math.floor(left / u.factor);
    if (n > 0) { out.push({ level: u.level, n }); left -= n * u.factor; }
  }
  return out;
}

/** Lot ki gen stock epi ki ekspire oswa ap ekspire nan 90 jou. */
export function expiryAlerts(products, today) {
  const list = [];
  for (const p of products) {
    if (p.status !== 'active') continue;
    for (const lot of p.lots) {
      const when = bucket(lot.expiry, today);
      if (lot.on_hand > 0 && when !== 'ok' && when !== 'none') list.push({ product: p, lot, when });
    }
  }
  return list.sort((a, b) => a.lot.expiry.localeCompare(b.lot.expiry));
}

/** Valè stock la pa deviz, selon pri acha mwayen chak lot. Nou pa konvèti epi nou pa devine pri ki manke. */
export function valuation(products) {
  const totals = {};
  let uncosted = 0;
  for (const p of products) for (const lot of p.lots) {
    if (lot.on_hand <= 0) continue;
    if (!lot.cost) { uncosted++; continue; }
    const q = BigInt(lot.cost.quantity);
    const value = Number((BigInt(lot.on_hand) * BigInt(lot.cost.cost_minor) * 2n + q) / (q * 2n));
    totals[lot.cost.currency] = (totals[lot.cost.currency] || 0) + value;
  }
  return { totals, uncosted };
}

export function matches(p, query) {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return true;
  return [p.name, p.generic_name, p.brand, ...p.units.map((u) => u.barcode), ...p.lots.map((l) => l.lot_number)]
    .some((v) => v && v.toLocaleLowerCase().includes(q));
}
export const findByBarcode = (products, code) => products.find((p) => p.units.some((u) => u.barcode === code));
