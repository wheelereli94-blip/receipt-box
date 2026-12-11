// Tiny IndexedDB wrapper. Everything stays in this browser.

const DB_NAME = 'receipt-box';
const DB_VERSION = 1;
const STORES = ['receipts', 'trips'];

let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) {
      reject(new Error('This browser cannot save data (no IndexedDB). Try another browser, and do not use private mode.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => { dbPromise = null; reject(req.error || new Error('Could not open saved data.')); };
    req.onblocked = () => reject(new Error('Saved data is busy in another tab. Close other Receipt Box tabs and reload.'));
  });
  return dbPromise;
}

function run(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const os = tx.objectStore(store);
    let result;
    const req = fn(os);
    if (req) req.onsuccess = () => { result = req.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || new Error('Could not save. Your device may be out of space.'));
    tx.onabort = () => reject(tx.error || new Error('Could not save. Your device may be out of space.'));
  }));
}

export function getAll(store) {
  return run(store, 'readonly', (os) => os.getAll()).then((rows) => rows || []);
}

export function get(store, id) {
  return run(store, 'readonly', (os) => os.get(id));
}

export function put(store, record) {
  return run(store, 'readwrite', (os) => os.put(record));
}

export function remove(store, id) {
  return run(store, 'readwrite', (os) => os.delete(id));
}

export function clear(store) {
  return run(store, 'readwrite', (os) => os.clear());
}

/** Replace everything in both stores in one transaction. */
export function replaceAll(receipts, trips) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORES, 'readwrite');
    const r = tx.objectStore('receipts');
    const t = tx.objectStore('trips');
    r.clear();
    t.clear();
    for (const rec of receipts) r.put(rec);
    for (const trip of trips) t.put(trip);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not restore. Your device may be out of space.'));
    tx.onabort = () => reject(tx.error || new Error('Could not restore. Your device may be out of space.'));
  }));
}

/** Delete the whole database. */
export function destroy() {
  return open().catch(() => null).then((db) => {
    if (db) db.close();
    dbPromise = null;
    return new Promise((resolve, reject) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error || new Error('Could not delete saved data.'));
      req.onblocked = () => resolve(); // finishes once other tabs close
    });
  });
}

export function newId() {
  if (globalThis.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Ask the browser not to clear our data under storage pressure. */
export function askPersist() {
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persisted().then((p) => (p ? true : navigator.storage.persist())).catch(() => {});
  }
}
