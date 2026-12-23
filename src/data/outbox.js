// Fil datant pou operasyon ki fèt san entènèt (fondasyon Faz 8).
// Règ yo:
//  1. Chak operasyon gen yon opId inik; sèvè a dwe refize aplike l de fwa.
//  2. Yo pati nan lòd yo te kreye a. Yon erè rezo kanpe fil la.
//  3. Yon konfli kanpe fil la tou: operasyon ki dèyè yo ka depann de li.
//  4. Anyen pa efase an silans. Sèlman yon repons "applied" / "duplicate" retire yon operasyon.
import { transaction, wrap } from './db.js';

export async function enqueue(db, { type, payload }, ids = () => crypto.randomUUID()) {
  const op = { opId: ids(), type, payload, status: 'pending', attempts: 0, createdAt: new Date().toISOString() };
  await transaction(db, ['outbox'], 'readwrite', (tx) => { tx.objectStore('outbox').add(op); });
  return op.opId;
}
export const listOperations = (db) =>
  transaction(db, ['outbox'], 'readonly', (tx) => wrap(tx.objectStore('outbox').getAll()));

const save = (db, op) =>
  transaction(db, ['outbox'], 'readwrite', (tx) => { tx.objectStore('outbox').put(op); });
const remove = (db, seq) =>
  transaction(db, ['outbox'], 'readwrite', (tx) => { tx.objectStore('outbox').delete(seq); });

const running = new WeakMap();
/**
 * send(op) dwe retounen { status: 'applied' | 'duplicate' | 'conflict' | 'rejected', reason? }
 * oswa voye yon erè (rezo koupe, sèvè anpàn).
 */
export function flush(db, send, { independent = false } = {}) {
  if (running.has(db)) return running.get(db);
  const run = async () => {
    let sent = 0, held = null;
    for (const op of await listOperations(db)) {
      if (op.status !== 'pending') { if (independent) { held ||= op.status; continue; } return { sent, stoppedBy: op.status }; }
      let reply;
      try { reply = await send(op); }
      catch (err) {
        await save(db, { ...op, attempts: op.attempts + 1, lastError: String(err?.message || err) });
        return { sent, stoppedBy: 'network' };
      }
      if (reply?.status === 'applied' || reply?.status === 'duplicate') { await remove(db, op.seq); sent++; }
      else if (reply?.status === 'conflict' || reply?.status === 'rejected') {
        await save(db, { ...op, status: reply.status, reason: reply.reason || null, details: reply.details || null });
        if (independent) { held ||= reply.status; continue; }
        return { sent, stoppedBy: reply.status };
      } else {
        await save(db, { ...op, attempts: op.attempts + 1, lastError: 'Repons sèvè a pa klè' });
        return { sent, stoppedBy: 'network' };
      }
    }
    return { sent, stoppedBy: independent ? held : null };
  };
  // Web Locks anpeche de onglet voye menm fil la an menm tan
  const locked = globalThis.navigator?.locks
    ? navigator.locks.request(`outbox:${db.name}`, run)
    : run();
  const p = Promise.resolve(locked).finally(() => running.delete(db));
  running.set(db, p);
  return p;
}
/** Remete yon operasyon ki te refize nan fil la (ex: kès la te fèmen, kounya li ouvè ankò). */
export async function reopen(db, seq, change = {}) {
  await transaction(db, ['outbox'], 'readwrite', async (tx) => {
    const op = await wrap(tx.objectStore('outbox').get(seq));
    if (op && op.status !== 'pending') tx.objectStore('outbox').put({ ...op, payload: { ...op.payload, ...change }, status: 'pending', reason: null, details: null, attempts: 0, reopenedAt: new Date().toISOString() });
  });
}
/** Abandone yon operasyon ki pa pase. Obligatwa: yon rezon. Nou kenbe yon trase lokal (pa efase an silans). */
export async function discard(db, seq, reason) {
  if (String(reason || '').trim().length < 3) throw new Error('reason_required');
  await transaction(db, ['outbox', 'settings'], 'readwrite', async (tx) => {
    const op = await wrap(tx.objectStore('outbox').get(seq));
    if (!op || op.status === 'pending') return;
    const log = (await wrap(tx.objectStore('settings').get('discarded')))?.value || [];
    log.push({ opId: op.opId, type: op.type, reason: String(reason).trim(), at: new Date().toISOString(), ref: op.payload?.sale?.offline_ref || null,
      total_minor: op.payload?.sale?.expected_total_minor ?? null, previous: op.reason || op.status });
    tx.objectStore('settings').put({ key: 'discarded', value: log.slice(-200) });
    tx.objectStore('outbox').delete(seq);
  });
}
export const discardedLog = async (db) =>
  (await transaction(db, ['settings'], 'readonly', (tx) => wrap(tx.objectStore('settings').get('discarded'))))?.value || [];
export function summarize(ops) {
  return {
    pending: ops.filter((o) => o.status === 'pending').length,
    review: ops.filter((o) => o.status !== 'pending').length,
  };
}
