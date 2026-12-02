import { EncryptedEnvelope } from '../types/vault';
import { validateEncryptedEnvelope } from './exportImport';

const DB_NAME = 'offline-account-manager-db';
const DB_VERSION = 1;
const STORE_NAME = 'vault';
const PRIMARY_KEY = 'primary';
const BACKUP_KEY = 'vault_backup';

function getIndexedDB(): IDBFactory {
  if (typeof globalThis !== 'undefined' && globalThis.indexedDB) {
    return globalThis.indexedDB;
  }
  if (typeof window !== 'undefined' && window.indexedDB) {
    return window.indexedDB;
  }
  throw new Error('IndexedDB is not available in this environment');
}

function openDatabase(): Promise<IDBDatabase> {
  const idb = getIndexedDB();
  return new Promise((resolve, reject) => {
    const request = idb.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
    request.onblocked = () => reject(new Error('IndexedDB open request was blocked'));
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let requestResult: T;
    let hasResult = false;

    const finish = (err?: unknown) => {
      if (settled) return;
      settled = true;
      db.close();
      if (err !== undefined) {
        reject(err);
      } else {
        resolve(hasResult ? requestResult : (undefined as T));
      }
    };

    try {
      const tx = db.transaction(STORE_NAME, mode);
      const store = tx.objectStore(STORE_NAME);
      const request = operation(store);

      request.onsuccess = () => {
        requestResult = request.result;
        hasResult = true;
      };

      request.onerror = () => {
        finish(request.error ?? new Error('IndexedDB request failed'));
      };

      tx.oncomplete = () => finish();
      tx.onerror = () => finish(tx.error ?? new Error('IndexedDB transaction failed'));
      tx.onabort = () => finish(tx.error ?? new Error('IndexedDB transaction aborted'));
    } catch (err) {
      finish(err);
    }
  });
}

/**
 * Persists only the encrypted vault envelope in IndexedDB (never plaintext).
 */
export async function saveEncryptedVault(envelope: EncryptedEnvelope): Promise<void> {
  const sanitized = validateEncryptedEnvelope(envelope);
  await withStore('readwrite', (store) => store.put(sanitized, PRIMARY_KEY));
}

/**
 * Loads the primary encrypted vault envelope from IndexedDB, or null if none exists.
 */
export async function loadEncryptedVault(): Promise<EncryptedEnvelope | null> {
  const result = await withStore<unknown>('readonly', (store) => store.get(PRIMARY_KEY));
  if (result == null) {
    return null;
  }
  return validateEncryptedEnvelope(result);
}

/**
 * Removes all stored encrypted vault data (primary and safety backup) from IndexedDB.
 */
export async function clearEncryptedVault(): Promise<void> {
  await withStore('readwrite', (store) => store.clear());
}

/**
 * Saves an encrypted safety backup in the dedicated `vault_backup` IndexedDB slot.
 */
export async function createSafetyBackup(envelope: EncryptedEnvelope): Promise<void> {
  const sanitized = validateEncryptedEnvelope(envelope);
  await withStore('readwrite', (store) => store.put(sanitized, BACKUP_KEY));
}

/**
 * Loads the encrypted safety backup envelope from IndexedDB, or null if none exists.
 */
export async function loadSafetyBackup(): Promise<EncryptedEnvelope | null> {
  const result = await withStore<unknown>('readonly', (store) => store.get(BACKUP_KEY));
  if (result == null) {
    return null;
  }
  return validateEncryptedEnvelope(result);
}
