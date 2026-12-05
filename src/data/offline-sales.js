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

export async function queueSale(pharmacyId, { server, local }) {
  const db = await openDatabase(pharmacyId);
  return enqueue(db, { type: 'sale', payload: { sale: server, local } });
}
export const listQueue = async (pharmacyId) => listOperations(await openDatabase(pharmacyId));
export const queueSummary = async (pharmacyId) => summarize(await listQueue(pharmacyId));
export const reopenOp = async (pharmacyId, seq) => reopen(await openDatabase(pharmacyId), seq);
export const discardOp = async (pharmacyId, seq, reason) => discard(await openDatabase(pharmacyId), seq, reason);

export function makeSend(remote, pharmacyId, onApplied = () => {}) {   // pharmacyId = vrè id famasi a (pou sèvè a)
  return async (op) => {
    if (op.type !== 'sale') return { status: 'rejected', reason: 'inv.err.invalid_operation' };
    try {
      const result = await remote.syncOffline(pharmacyId, op.opId, op.payload.sale);
      onApplied(op, result);
      return { status: 'applied', result };
    } catch (err) {
      if (RETRY.has(err?.key) || !err?.key) throw err;
      return { status: 'rejected', reason: err.key };
    }
  };
}
// scope = non baz lokal la (famasi + itilizatè): yon kesye pa janm voye vant yon lòt kesye
export async function syncNow(remote, scope, onApplied, pharmacyId = scope) {
  const db = await openDatabase(scope);
  return flush(db, makeSend(remote, pharmacyId, onApplied), { independent: true });
}
