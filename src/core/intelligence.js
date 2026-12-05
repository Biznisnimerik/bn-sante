// BN Stock Intelligence: estimasyon ki baze SÈLMAN sou istwa vant establishment a. Pa gen konsèy medikal ni dòz.
// Fonksyon pi (san DOM, san rezo): menm done a bay menm repons lan toujou.
import { bucket, usableQty, breakdown } from './inventory.js';

export const LEAD_OPTIONS = Object.freeze([3, 7, 14, 21]);   // jou pou machandiz la rive
export const COVER_OPTIONS = Object.freeze([15, 30, 45, 60]); // jou stòk nou vle kenbe apre sa
export const MIN_OBSERVED_DAYS = 14;                          // anba sa, nou pa fè estimasyon
const RECENT = 28, TREND_AFTER = 56, SLOW_AFTER = 30, OVERSTOCK_DAYS = 180, EXPIRY_HORIZON = 180;

const dayNumber = (iso) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 864e5);
const sum = (list, pick) => list.reduce((n, x) => n + pick(x), 0);

/** Konbyen jou nou gen istwa vrè (soti nan premye vant lan, maksimòm fenèt la). */
export function observedDays(history, today) {
  if (!history?.first_sale_day) return 0;
  const span = dayNumber(today) - dayNumber(history.first_sale_day) + 1;
  return Math.max(0, Math.min(history.days, span));
}

export function confidenceOf(observed, saleDays) {
  if (observed >= 60 && saleDays >= 15) return 'high';
  if (observed >= 28 && saleDays >= 6) return 'medium';
  return 'low';
}

// Kantite ki pa pral vann anvan ekspirasyon (FEFO), selon vitès vant lan.
export function expiryRisk(lots, rate, today) {
  let cum = 0, unsold = 0, first = null;
  const live = lots.filter((l) => l.on_hand > 0 && l.expiry && bucket(l.expiry, today) !== 'expired')
    .sort((a, b) => a.expiry.localeCompare(b.expiry));
  for (const lot of live) {
    const left = dayNumber(lot.expiry) - dayNumber(today);
    cum += lot.on_hand;
    if (left > EXPIRY_HORIZON) continue;
    const risk = Math.min(lot.on_hand, Math.max(0, Math.ceil(cum - rate * left)));
    if (risk > 0) { unsold += risk; first = first === null ? lot.expiry : first; }
  }
  return { unsold, first };
}

/**
 * products: lis pwodwi (snapshot stòk la); history: repons demand_history; lead/cover an jou.
 * Retounen { rows, observed, enough, summary }.
 */
export function analyze({ products, history, today, lead = 7, cover = 30 }) {
  const observed = observedDays(history, today);
  const enough = observed >= MIN_OBSERVED_DAYS;
  const sold = new Map((history?.products || []).map((p) => [p.id, p]));
  const incoming = new Map((history?.incoming || []).map((p) => [p.id, p.qty]));
  const rows = [];
  for (const p of products) {
    if (p.status !== 'active') continue;
    const h = sold.get(p.id);
    const daily = h?.daily || [];
    const gross = sum(daily, (d) => d[1]);
    const total = Math.max(0, gross - (h?.returned || 0));
    const net = gross > 0 ? total / gross : 1;   // retou yo diminye vant resan an menm pwopòsyon
    const saleDays = daily.length;
    const lastAgo = daily.length ? Math.min(...daily.map((d) => d[0])) : null;
    const onHand = usableQty(p, today);
    const inc = incoming.get(p.id) || 0;
    const row = { product: p, on_hand: onHand, incoming: inc, total_sold: total, sale_days: saleDays, last_sale_ago: lastAgo,
      rate: null, days_left: null, trend: null, confidence: null, status: 'nodata', suggest: null, suggest_units: [], expiring: { unsold: 0, first: null } };
    if (!enough) { rows.push(row); continue; }

    const full = total / observed;
    const recentSpan = Math.min(RECENT, observed);
    const recent = (sum(daily.filter((d) => d[0] < RECENT), (d) => d[1]) * net) / recentSpan;
    const longEnough = observed >= TREND_AFTER;
    const rate = longEnough ? 0.6 * recent + 0.4 * full : full;
    row.rate = rate;
    row.confidence = confidenceOf(observed, saleDays);
    if (longEnough && full > 0) row.trend = recent / full > 1.3 ? 'rising' : recent / full < 0.7 ? 'falling' : 'stable';
    row.days_left = rate > 0 ? onHand / rate : null;

    if (rate > 0) {
      row.status = onHand <= 0 ? 'out' : row.days_left < lead ? 'risk' : row.days_left < lead + 7 ? 'watch'
        : row.days_left > OVERSTOCK_DAYS ? 'slow' : 'ok';
      if (row.confidence !== 'low') {
        row.suggest = Math.max(0, Math.ceil(rate * (lead + cover) - onHand - inc));
        row.suggest_units = breakdown(row.suggest, p.units);
      }
    } else {
      row.status = onHand > 0 && observed >= SLOW_AFTER && (lastAgo === null || lastAgo >= SLOW_AFTER) ? 'slow' : 'ok';
    }
    row.expiring = expiryRisk(p.lots, rate, today);
    rows.push(row);
  }
  const count = (s) => rows.filter((r) => r.status === s).length;
  return { rows, observed, enough, lead, cover,
    summary: { out: count('out'), risk: count('risk'), watch: count('watch'), slow: count('slow'),
      reorder: rows.filter((r) => r.suggest > 0).length, expiring: rows.filter((r) => r.expiring.unsold > 0).length } };
}

// Lis pou chak onglè ekran an.
export const TABS = ['risk', 'reorder', 'slow', 'expiry'];
const byDays = (a, b) => (a.days_left ?? Infinity) - (b.days_left ?? Infinity);
export function tabRows(result, tab) {
  const r = result.rows;
  if (tab === 'risk') return r.filter((x) => x.status === 'out' || x.status === 'risk' || x.status === 'watch').sort(byDays);
  if (tab === 'reorder') return r.filter((x) => x.suggest > 0).sort(byDays);
  if (tab === 'slow') return r.filter((x) => x.status === 'slow').sort((a, b) => b.on_hand - a.on_hand);
  return r.filter((x) => x.expiring.unsold > 0).sort((a, b) => a.expiring.first.localeCompare(b.expiring.first));
}
