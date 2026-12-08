/**
 * IndexedDB minimal (sans dépendance) pour l'entraînement hors ligne.
 * - entities : copie locale de tout l'état, clé « type:id »
 * - outbox   : changements pas encore envoyés, même clé (une nouvelle saisie
 *              sur le même objet remplace l'ancienne : on n'envoie que la dernière)
 * - meta     : curseur de synchro, brouillons…
 */
const DB_NAME = "homelab-training";
const VERSION = 1;

let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("entities")) db.createObjectStore("entities", { keyPath: "key" });
      if (!db.objectStoreNames.contains("outbox")) db.createObjectStore("outbox", { keyPath: "key" });
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
    };
    req.onsuccess = () => {
      const db = req.result;
      // Une autre version de l'app ouverte demande une mise à jour : on libère
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => { dbPromise = null; reject(req.error); };
    req.onblocked = () => reject(new Error("Base locale bloquée : fermer les autres onglets"));
  });
  return dbPromise;
}

const done = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error || new Error("Transaction annulée"));
});

const result = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

export async function getAll(store) {
  const db = await open();
  return result(db.transaction(store).objectStore(store).getAll());
}

export async function getMeta(key) {
  const db = await open();
  return result(db.transaction("meta").objectStore("meta").get(key));
}

export async function setMeta(key, value) {
  const db = await open();
  const tx = db.transaction("meta", "readwrite");
  tx.objectStore("meta").put(value, key);
  return done(tx);
}

/**
 * Écrit plusieurs opérations en une transaction : [{ store, put }] ou
 * [{ store, del: key }]. Tout passe ou rien.
 */
export async function write(ops) {
  if (!ops.length) return;
  const db = await open();
  const stores = [...new Set(ops.map((o) => o.store))];
  const tx = db.transaction(stores, "readwrite");
  for (const op of ops) {
    const s = tx.objectStore(op.store);
    if (op.del !== undefined) s.delete(op.del);
    else s.put(op.put);
  }
  return done(tx);
}

