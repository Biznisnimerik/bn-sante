// IndexedDB. Chak famasi gen PWÒP baz li sou aparèy la, pou done yo pa janm melanje.
export const SCHEMA_VERSION = 1;
// Chak chanjman schema = yon nouvo etap nan lis sa a. Pa janm modifye yon etap ki deja pibliye.
const UPGRADES = [
  (db) => {
    db.createObjectStore('settings', { keyPath: 'key' });
    const products = db.createObjectStore('products', { keyPath: 'id' });
    products.createIndex('barcode', 'barcode');
    products.createIndex('category', 'category');
    const outbox = db.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
    outbox.createIndex('opId', 'opId', { unique: true });
    outbox.createIndex('status', 'status');
  },
];
export const wrap = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
export function openDatabase(establishmentId, idb = globalThis.indexedDB) {
  if (!/^[A-Za-z0-9-]{1,64}$/.test(establishmentId)) return Promise.reject(new Error('establishmentId pa valid'));
  return new Promise((resolve, reject) => {
    const req = idb.open(`bnpharma:${establishmentId}`, SCHEMA_VERSION);
    req.onupgradeneeded = (e) => {
      for (let v = e.oldVersion; v < SCHEMA_VERSION; v++) UPGRADES[v](req.result, req.transaction);
    };
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  });
}
/** Rezoud sèlman lè tranzaksyon an fin ekri nèt. */
export function transaction(db, stores, mode, work) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error || new Error('Tranzaksyon anile'));
    new Promise((done) => done(work(tx))).then((r) => { result = r; }, (e) => { try { tx.abort(); } catch {} reject(e); });
  });
}
export const getSetting = (db, key) =>
  transaction(db, ['settings'], 'readonly', async (tx) => (await wrap(tx.objectStore('settings').get(key)))?.value);
export const setSetting = (db, key, value) =>
  transaction(db, ['settings'], 'readwrite', (tx) => { tx.objectStore('settings').put({ key, value }); });
