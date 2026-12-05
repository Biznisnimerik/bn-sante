// Èske kès la ka ekri san entènèt? entitlement = repons my_entitlement() ki sove sou aparèy la.
// Kontwòl sa a ede itilizatè onèt yo; yon moun ka twoke aparèy li, kidonk sèvè a
// dwe reverifye chak operasyon lè li senkronize (Faz 8).
const DAY = 864e5;
const SKEW = 5 * 60 * 1000;
export function offlineAccess(entitlement, { syncedAt, lastSeenAt, now = Date.now() } = {}) {
  const no = (reason) => ({ allowed: false, reason });
  if (!entitlement || !Number.isFinite(syncedAt)) return no('never_synced');
  if (entitlement.features?.offline !== true) return no('plan');
  if (!entitlement.can_write || entitlement.status === 'read_only') return no('read_only');
  if (now + SKEW < Math.max(syncedAt, lastSeenAt ?? syncedAt)) return no('clock');
  if (now - syncedAt > entitlement.offline_max_days * DAY) return no('sync_required');
  // yon plan aktif toujou gen 7 jou gras apre dat fen li
  const end = Date.parse(entitlement.valid_until) + (entitlement.status === 'active' ? 7 * DAY : 0);
  if (!(now < end)) return no('expired');
  return { allowed: true, reason: null };
}
