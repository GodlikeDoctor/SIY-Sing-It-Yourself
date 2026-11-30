/**
 * Minimal promise-based IndexedDB wrapper.
 *
 * Deliberately written against the raw IndexedDB API: no wrapper library
 * until a concrete need exists (see docs/DECISIONS.md, ADR-005/ADR-006).
 *
 * Version history:
 *  v1 — songs store (Milestone 0.1b)
 *  v2 — vocalProfile + arrangements stores (Milestone 0.1c)
 */

const DB_NAME = 'siy';
const DB_VERSION = 2;

export const STORES = {
  songs: 'songs',
  vocalProfile: 'vocalProfile',
  arrangements: 'arrangements',
} as const;

let dbPromise: Promise<IDBDatabase> | null = null;

export function getDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORES.songs)) {
          db.createObjectStore(STORES.songs, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.vocalProfile)) {
          db.createObjectStore(STORES.vocalProfile, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.arrangements)) {
          db.createObjectStore(STORES.arrangements, { keyPath: 'id' });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return dbPromise;
}

export function promisifyRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
