// Lajan an toujou yon NONM ANTYE an santim (minor units). Pa janm sèvi ak desimal binè pou kalkil.
export const CURRENCIES = Object.freeze({
  HTG: { symbol: 'G', decimals: 2 },
  USD: { symbol: 'US$', decimals: 2 },
  DOP: { symbol: 'Pèso', decimals: 2 },
});
export const CURRENCY_ORDER = Object.freeze(['HTG', 'USD', 'DOP']);
export const BASE_CURRENCY = 'HTG';
const RATE_SCALE = 1_000_000n;

function assertMinor(v) {
  if (!Number.isSafeInteger(v)) throw new TypeError('Montan an dwe yon nonm antye an santim');
}
function assertCurrency(c) {
  if (!Object.hasOwn(CURRENCIES, c)) throw new RangeError(`Deviz enkoni: ${c}`);
}
function safe(big) {
  const n = Number(big);
  if (!Number.isSafeInteger(n)) throw new RangeError('Montan an twò gwo');
  return n;
}
// Divizyon antye, mwatye monte (lwen zewo)
function divRound(a, b) {
  const neg = a < 0n;
  const x = neg ? -a : a;
  const q = (x * 2n + b) / (b * 2n);
  return neg ? -q : q;
}
/** "12.50" oswa "12,50" -> 1250. Refize tout sa ki pa klè. */
export function parseAmount(text) {
  const m = /^(\d{1,12})(?:[.,](\d{1,2}))?$/.exec(String(text).trim());
  if (!m) return null;
  return safe(BigInt(m[1]) * 100n + BigInt((m[2] || '').padEnd(2, '0') || '0'));
}
/** To a = konbyen HTG pou 1 inite deviz etranje, ak jiska 6 desimal. Retounen null si li pa valid. */
export function parseRate(text) {
  const m = /^(\d{1,7})(?:[.,](\d{1,6}))?$/.exec(String(text).trim());
  if (!m) return null;
  const v = BigInt(m[1]) * RATE_SCALE + BigInt((m[2] || '').padEnd(6, '0'));
  return v > 0n ? safe(v) : null;
}
export const rateToString = (r) => (r / 1e6).toString();

/** rates = { USD: toScaled, DOP: toScaled }. Retounen null si to a poko mete: nou pa envante to. */
export function convert(minor, from, to, rates = {}) {
  assertMinor(minor); assertCurrency(from); assertCurrency(to);
  if (from === to) return minor;
  const rf = from === BASE_CURRENCY ? Number(RATE_SCALE) : rates[from];
  const rt = to === BASE_CURRENCY ? Number(RATE_SCALE) : rates[to];
  if (!rf || !rt) return null;
  return safe(divRound(BigInt(minor) * BigInt(rf), BigInt(rt)));
}
export function formatMoney(minor, currency) {
  assertMinor(minor); assertCurrency(currency);
  const abs = Math.abs(minor);
  const int = String(Math.trunc(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const body = `${int}.${String(abs % 100).padStart(2, '0')}`;
  const { symbol } = CURRENCIES[currency];
  const out = currency === 'HTG' ? `${body} ${symbol}` : `${symbol} ${body}`;
  return minor < 0 ? `−${out}` : out;
}
export function sumLines(lines) {
  return lines.reduce((total, { unitMinor, qty }) => {
    assertMinor(unitMinor);
    if (!Number.isSafeInteger(qty) || qty < 0) throw new TypeError('Kantite a pa valid');
    return safe(BigInt(total) + BigInt(unitMinor) * BigInt(qty));
  }, 0);
}
