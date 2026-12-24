// Deside ki ekran pou montre, ak sa ki posib san entènèt.
import { isClinicLike } from '../core/permissions.js';
import { openDatabase, getSetting, setSetting } from './db.js';
import { offlineAccess } from '../core/offline-access.js';

const account = () => openDatabase('account');
export async function saveContext(userId, context) {
  const db = await account();
  await setSetting(db, 'context', { userId, ...context });
}
export const readContext = async () => getSetting(await account(), 'context');
export const clearContext = async () => setSetting(await account(), 'context', null);

/**
 * Rezilta: { screen: 'app' | 'onboarding' | 'offline-blocked' | 'error', ... }
 * Kopi lokal la sèvi SÈLMAN lè rezo a pa disponib; yon refi sèvè a pa janm kontoune.
 */
export async function loadContext(backend, user, now = Date.now(), prefer = null) {
  const cached = await readContext().catch(() => null);
  const mine = cached?.userId === user.id ? cached : null;
  try {
    const memberships = (await backend.memberships(user.id)).filter((m) => m.establishment);
    if (!memberships.length) {
      await clearContext().catch(() => {});
      return { screen: 'onboarding' };
    }
    const chosen = memberships.find((m) => m.establishment.id === prefer) || memberships.find((m) => m.establishment.id === mine?.establishment.id) || memberships[0];
    const entitlement = await backend.entitlement(chosen.establishment.id);
    const context = { establishment: chosen.establishment, role: chosen.role, clinician: Boolean(chosen.is_clinician), pharmacy: Boolean(chosen.in_pharmacy) && isClinicLike(chosen.establishment.kind), entitlement, syncedAt: now, lastSeenAt: now };
    await saveContext(user.id, context).catch(() => {});
    return { screen: 'app', ...context, memberships, offline: false };
  } catch (err) {
    if (err.key !== 'error.network') return { screen: 'error', key: err.key || 'error.generic' };
    if (!mine) return { screen: 'offline-blocked', reason: 'never_synced' };
    const access = offlineAccess(mine.entitlement, { syncedAt: mine.syncedAt, lastSeenAt: mine.lastSeenAt, now });
    if (!access.allowed) return { screen: 'offline-blocked', reason: access.reason };
    await saveContext(user.id, { ...mine, lastSeenAt: Math.max(now, mine.lastSeenAt) }).catch(() => {});
    return { screen: 'app', ...mine, memberships: [{ role: mine.role, establishment: mine.establishment }], offline: true };
  }
}
