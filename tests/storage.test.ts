import { describe, it, expect, beforeEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  saveEncryptedVault,
  loadEncryptedVault,
  clearEncryptedVault,
  createSafetyBackup,
  loadSafetyBackup,
} from '../src/services/storage';
import { encryptVault, decryptVault, createEmptyVault } from '../src/services/crypto';
import { EncryptedEnvelope } from '../src/types/vault';

describe('IndexedDB Storage Service', () => {
  const sampleEnvelope: EncryptedEnvelope = {
    format: 'offline-account-manager-vault',
    version: 1,
    kdf: {
      algorithm: 'PBKDF2',
      hash: 'SHA-256',
      iterations: 200000,
      salt: 'c2FsdF92YWx1ZQ==',
    },
    encryption: {
      algorithm: 'AES-GCM',
      iv: 'aXZfdmFsdWU=',
      tagLength: 128,
    },
    ciphertext: 'Y2lwaGVydGV4dF92YWx1ZQ==',
  };

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('returns null when no vault is saved', async () => {
    const loaded = await loadEncryptedVault();
    expect(loaded).toBeNull();
  });

  it('saves and loads an encrypted vault envelope', async () => {
    await saveEncryptedVault(sampleEnvelope);
    const loaded = await loadEncryptedVault();
    expect(loaded).toEqual(sampleEnvelope);
  });

  it('overwrites existing vault when saving again', async () => {
    await saveEncryptedVault(sampleEnvelope);
    const updatedEnvelope: EncryptedEnvelope = {
      ...sampleEnvelope,
      ciphertext: 'dXBkYXRlZF9jaXBoZXJ0ZXh0',
    };
    await saveEncryptedVault(updatedEnvelope);
    const loaded = await loadEncryptedVault();
    expect(loaded).toEqual(updatedEnvelope);
  });

  it('strips unexpected non-envelope properties before persisting', async () => {
    const dirtyEnvelope = {
      ...sampleEnvelope,
      plaintextPassword: 'leak',
    } as unknown as EncryptedEnvelope;

    await saveEncryptedVault(dirtyEnvelope);
    const loaded = (await loadEncryptedVault()) as unknown as Record<string, unknown>;
    expect(loaded.plaintextPassword).toBeUndefined();
    expect(loaded).toEqual(sampleEnvelope);
  });

  it('clears saved vault and safety backup', async () => {
    await saveEncryptedVault(sampleEnvelope);
    await createSafetyBackup(sampleEnvelope);
    await clearEncryptedVault();

    expect(await loadEncryptedVault()).toBeNull();
    expect(await loadSafetyBackup()).toBeNull();
  });

  it('creates and loads a safety backup without overwriting the primary vault', async () => {
    const backupEnvelope: EncryptedEnvelope = {
      ...sampleEnvelope,
      ciphertext: 'YmFja3VwX2NpcGhlcnRleHQ=',
    };
    const newPrimaryEnvelope: EncryptedEnvelope = {
      ...sampleEnvelope,
      ciphertext: 'bmV3X3ByaW1hcnlfY2lwaGVydGV4dA==',
    };

    await saveEncryptedVault(backupEnvelope);
    await createSafetyBackup(backupEnvelope);
    await saveEncryptedVault(newPrimaryEnvelope);

    expect(await loadEncryptedVault()).toEqual(newPrimaryEnvelope);
    expect(await loadSafetyBackup()).toEqual(backupEnvelope);
  });

  it('persists and restores a real encrypted VaultData end-to-end', async () => {
    const vault = createEmptyVault();
    vault.accounts.push({
      id: 'acc-1',
      serviceName: 'GitHub',
      category: 'Dev',
      email: 'dev@example.com',
      authType: 'password',
      password: 'MySecretPassword!99',
      updatedAt: '2026-12-02T00:00:00.000Z',
    });

    const envelope = await encryptVault(vault, 'MasterPass#2026');
    await saveEncryptedVault(envelope);

    const loaded = await loadEncryptedVault();
    expect(loaded).not.toBeNull();

    const decrypted = await decryptVault(loaded!, 'MasterPass#2026');
    expect(decrypted.accounts).toHaveLength(1);
    expect(decrypted.accounts[0].serviceName).toBe('GitHub');
    expect(decrypted.accounts[0].password).toBe('MySecretPassword!99');
  });

  it('rejects invalid envelopes on save and corrupted stored data on load', async () => {
    await expect(
      saveEncryptedVault({ ...sampleEnvelope, ciphertext: '   ' })
    ).rejects.toThrow();

    // Inject corrupted data directly into IndexedDB
    await new Promise<void>((resolve, reject) => {
      const req = globalThis.indexedDB.open('offline-account-manager-db', 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('vault')) {
          req.result.createObjectStore('vault');
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('vault', 'readwrite');
        tx.objectStore('vault').put({ corrupted: true }, 'primary');
        tx.objectStore('vault').put('not-an-envelope', 'vault_backup');
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      };
      req.onerror = () => reject(req.error);
    });

    await expect(loadEncryptedVault()).rejects.toThrow();
    await expect(loadSafetyBackup()).rejects.toThrow();
  });
});
