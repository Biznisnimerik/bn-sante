export const EXPIRY_WINDOW_DAYS = 90;
const toDay = (iso) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 864e5);
export const localToday = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// Yon lot valab jiska dat ekspirasyon an enkli.
export function expiryState(expiry, today = localToday()) {
  const left = toDay(expiry) - toDay(today);
  if (left < 0) return 'expired';
  return left <= EXPIRY_WINDOW_DAYS ? 'expiring' : 'ok';
}
export function stockState({ qty, min }) {
  if (qty <= 0) return 'out';
  return qty <= min ? 'low' : 'ok';
}
