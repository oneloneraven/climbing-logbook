import { browser } from "@wdio/globals";

// Null when there's no cache; aborting the upgrade stops the read from creating an empty database.
export function readCachedEntries(name) {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(name);
    opening.onupgradeneeded = () => opening.transaction.abort();
    opening.onerror = () => resolve(null);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction(["rows", "meta"]);
      const rows = tx.objectStore("rows").getAll();
      const nextSeq = tx.objectStore("meta").get("nextSeq");
      tx.oncomplete = () => {
        db.close();
        resolve(nextSeq.result === undefined ? null : rows.result.sort((a, b) => a.seq - b.seq).map(({ row }) => row));
      };
      tx.onerror = () => reject(tx.error);
    };
  });
}

export const entriesDatabase = username => `logbook_entries:${username.toLowerCase()}`;

export const cachedEntries = username => browser.execute(readCachedEntries, entriesDatabase(username));

// Chrome does this at times: no success, error or blocked event, ever.
export function neverOpenIndexedDb() {
  IDBFactory.prototype.open = () => new EventTarget();
}

// A browser that won't keep site data in IndexedDB, as some privacy settings do.
export function refuseIndexedDb() {
  IDBFactory.prototype.open = () => {
    throw new DOMException("IndexedDB is blocked", "SecurityError");
  };
}
