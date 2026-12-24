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
/** Baz lokal la: yon sèl pa etablisman + itilizatè. */
export const scopeOf = (state) => `${(state.account?.establishment.id || 'demo').slice(0, 8)}-${state.user?.id || 'demo'}`;
/** Tanperati san entènèt. opId la se menm nimewo demann nan: si sèvè a te deja resevwa l, li pa antre de fwa. */
export const queueReading = async (scope, opId, reading) => enqueue(await openDatabase(scope), { type: 'temp', payload: { reading } }, () => opId);
// Kopi lokal kontwòl yo: san non anplwaye yo
export const saveControls = async (scope, { today, points, readings, licences }) =>
  setSetting(await openDatabase(scope), 'controls', { today, points, licences, readings: readings.map(({ by, ...r }) => r) });
export const readControls = async (scope) => getSetting(await openDatabase(scope), 'controls');
/** Vizit klinik san entènèt (done medikal): yo rete nan baz lokal moun ki ekri yo a, epi yo efase lè sèvè a resevwa yo. */
export const queueVisit = async (scope, visit) => enqueue(await openDatabase(scope), { type: 'visit', payload: visit });
/** Vizit swivi kwonik san entènèt: menm nimewo ak demann nan, konsa sèvè a pa janm antre l de fwa. */
export const queueCheck = async (scope, opId, payload) => enqueue(await openDatabase(scope), { type: 'chronic', payload }, () => opId);
/** Kopi lis swivi a (done medikal): sèlman nan baz lokal moun ki konekte a, epi li efase lè moun nan dekonekte. */
export const saveChronic = async (scope, data) => setSetting(await openDatabase(scope), 'chronic', data && { data, savedAt: Date.now() });
export const readChronic = async (scope) => getSetting(await openDatabase(scope), 'chronic');
export const listQueue = async (establishmentId) => listOperations(await openDatabase(establishmentId));
export const queueSummary = async (establishmentId) => summarize(await listQueue(establishmentId));
export const reopenOp = async (establishmentId, seq, change) => reopen(await openDatabase(establishmentId), seq, change);
export const discardOp = async (establishmentId, seq, reason) => discard(await openDatabase(establishmentId), seq, reason);

export function makeSend(remote, establishmentId, onApplied = () => {}) {   // establishmentId = vrè id famasi a (pou sèvè a)
  return async (op) => {
    if (!['sale', 'temp', 'visit', 'chronic'].includes(op.type)) return { status: 'rejected', reason: 'inv.err.invalid_operation' };
    try {
      const result = op.type === 'chronic' ? await remote.addCheck(establishmentId, op.opId, op.payload.file, op.payload.check) : op.type === 'visit' ? await remote.syncVisit(establishmentId, op.opId, op.payload) : op.type === 'temp' ? await remote.readTemp(establishmentId, op.opId, op.payload.reading) : await remote.syncOffline(establishmentId, op.opId, op.payload.sale);
      onApplied(op, result);
      return { status: 'applied', result };
    } catch (err) {
      // Baz done a poko gen fonksyon an: vizit la ap tann, li pa bloke vant ki dèyè l yo
      if (op.type === 'visit' && /could not find the function/i.test(err?.message || '')) return { status: 'rejected', reason: 'off.needUpdate' };
      if (RETRY.has(err?.key) || !err?.key) throw err;
      return { status: 'rejected', reason: err.key, details: err.details };
    }
  };
}
// scope = non baz lokal la (famasi + itilizatè): yon kesye pa janm voye vant yon lòt kesye
export async function syncNow(remote, scope, onApplied, establishmentId = scope) {
  const db = await openDatabase(scope);
  return flush(db, makeSend(remote, establishmentId, onApplied), { independent: true });
}
