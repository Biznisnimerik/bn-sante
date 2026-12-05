// Vant offline: fil datant + kopi lokal. Sèvè a reverifye tout bagay (sync_offline_sale).
import { openDatabase, getSetting, setSetting } from './db.js';
import { enqueue, flush, listOperations, summarize, reopen, discard } from './outbox.js';

// Erè rezo oswa sèvè an pann = nou eseye ankò pita. Tout lòt erè = vant lan rete pou revizyon.
const RETRY = new Set(['error.network', 'error.generic', 'error.rate']);

export const saveSalesCache = async (scope, userId, data) => {
  // Kopi sa a pa gen kliyan, ni apwobasyon, ni lòt kès (pa gen done pèsonèl).
  const { settings, exempt, session } = data;
  await setSetting(await openDatabase(scope), `sales:${userId}`, { data: { settings, exempt, session: session && { id: session.id, opened_at: session.opened_at, opening: session.opening, sales_count: session.sales_count } }, savedAt: Date.now() });
};
export const readSalesCache = async (scope, userId) => getSetting(await openDatabase(scope), `sales:${userId}`);
export const clearOfflineCaches = async (scope, userId) => {
  const db = await openDatabase(scope);
  await setSetting(db, `sales:${userId}`, null);
};

export async function queueSale(establishmentId, { server, local }) {
  const db = await openDatabase(establishmentId);
  return enqueue(db, { type: 'sale', payload: { sale: server, local } });
}
export const listQueue = async (establishmentId) => listOperations(await openDatabase(establishmentId));
export const queueSummary = async (establishmentId) => summarize(await listQueue(establishmentId));
export const reopenOp = async (establishmentId, seq) => reopen(await openDatabase(establishmentId), seq);
export const discardOp = async (establishmentId, seq, reason) => discard(await openDatabase(establishmentId), seq, reason);

export function makeSend(remote, establishmentId, onApplied = () => {}) {   // establishmentId = vrè id famasi a (pou sèvè a)
  return async (op) => {
    if (op.type !== 'sale') return { status: 'rejected', reason: 'inv.err.invalid_operation' };
    try {
      const result = await remote.syncOffline(establishmentId, op.opId, op.payload.sale);
      onApplied(op, result);
      return { status: 'applied', result };
    } catch (err) {
      if (RETRY.has(err?.key) || !err?.key) throw err;
      return { status: 'rejected', reason: err.key };
    }
  };
}
// scope = non baz lokal la (famasi + itilizatè): yon kesye pa janm voye vant yon lòt kesye
export async function syncNow(remote, scope, onApplied, establishmentId = scope) {
  const db = await openDatabase(scope);
  return flush(db, makeSend(remote, establishmentId, onApplied), { independent: true });
}
