// Kopi LEKTI SÈLMAN pou wè stock la san entènèt. Li separe pa famasi ak pa itilizatè,
// pou yon kesye pa janm li yon kopi ki gen pri acha yo.
import { openDatabase, getSetting, setSetting } from './db.js';

export async function saveSnapshot(establishmentId, userId, data) {
  await setSetting(await openDatabase(establishmentId), `inventory:${userId}`, { data, savedAt: Date.now() });
}
export const readSnapshot = async (establishmentId, userId) => getSetting(await openDatabase(establishmentId), `inventory:${userId}`);
export const clearSnapshot = async (establishmentId, userId) => setSetting(await openDatabase(establishmentId), `inventory:${userId}`, null);
