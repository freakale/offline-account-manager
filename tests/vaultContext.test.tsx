import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  VaultProvider,
  useVault,
  IDLE_TIMEOUT_MS,
  BACKGROUND_GRACE_PERIOD_MS,
} from '../src/context/VaultContext';
import { UnlockScreen } from '../src/components/UnlockScreen';
import { encryptVault, createEmptyVault } from '../src/services/crypto';
import {
  saveEncryptedVault,
  loadEncryptedVault,
  createSafetyBackup,
  loadSafetyBackup,
} from '../src/services/storage';
import { VaultData } from '../src/types/vault';

function VaultConsumer({
  onContext,
}: {
  onContext: (ctx: ReturnType<typeof useVault>) => void;
}) {
  const ctx = useVault();
  onContext(ctx);
  return (
    <div>
      <span data-testid="locked">{String(ctx.isLocked)}</span>
      <span data-testid="loading">{String(ctx.isLoading)}</span>
      <span data-testid="hasVault">{String(ctx.hasVault)}</span>
      <span data-testid="hasBackup">{String(ctx.hasBackup)}</span>
      <span data-testid="storageError">{ctx.storageError ?? ''}</span>
      <span data-testid="accountsCount">{ctx.vault ? ctx.vault.accounts.length : -1}</span>
    </div>
  );
}

describe('VaultContext & UnlockScreen', () => {
  let originalVisibilityDescriptor: PropertyDescriptor | undefined;

  function setDocumentVisibility(state: DocumentVisibilityState) {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => state,
    });
  }

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    sessionStorage.clear();
    originalVisibilityDescriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    setDocumentVisibility('visible');
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalVisibilityDescriptor) {
      Object.defineProperty(document, 'visibilityState', originalVisibilityDescriptor);
    } else {
      delete (document as unknown as Record<string, unknown>).visibilityState;
    }
  });

  it('starts in locked setup state when no vault exists and sets up a new vault', async () => {
    let latestCtx!: ReturnType<typeof useVault>;

    render(
      <VaultProvider>
        <VaultConsumer onContext={(ctx) => (latestCtx = ctx)} />
      </VaultProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });

    expect(screen.getByTestId('locked')).toHaveTextContent('true');
    expect(screen.getByTestId('hasVault')).toHaveTextContent('false');
    expect(latestCtx.vault).toBeNull();

    await act(async () => {
      await latestCtx.setupNewVault('master-pass-123');
    });

    expect(screen.getByTestId('locked')).toHaveTextContent('false');
    expect(screen.getByTestId('hasVault')).toHaveTextContent('true');
    expect(latestCtx.vault).not.toBeNull();
    expect(latestCtx.vault?.accounts).toEqual([]);

    // Verify encrypted envelope saved in IndexedDB and zero plaintext in Web Storage
    const stored = await loadEncryptedVault();
    expect(stored).not.toBeNull();
    expect(stored?.format).toBe('offline-account-manager-vault');
    expect(JSON.stringify(stored)).not.toContain('master-pass-123');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('handles unlock success, invalid password failure, and memory purge on lock', async () => {
    const initialVault = createEmptyVault();
    initialVault.emails = ['user@example.com'];
    const envelope = await encryptVault(initialVault, 'correct-horse-battery');
    await saveEncryptedVault(envelope);

    let latestCtx!: ReturnType<typeof useVault>;
    render(
      <VaultProvider>
        <VaultConsumer onContext={(ctx) => (latestCtx = ctx)} />
      </VaultProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });

    expect(screen.getByTestId('hasVault')).toHaveTextContent('true');
    expect(screen.getByTestId('locked')).toHaveTextContent('true');

    // Wrong password returns false without throwing
    let unlockResult = true;
    await act(async () => {
      unlockResult = await latestCtx.unlock('wrong-password');
    });
    expect(unlockResult).toBe(false);
    expect(latestCtx.isLocked).toBe(true);
    expect(latestCtx.vault).toBeNull();

    // Correct password unlocks
    await act(async () => {
      unlockResult = await latestCtx.unlock('correct-horse-battery');
    });
    expect(unlockResult).toBe(true);
    expect(latestCtx.isLocked).toBe(false);
    expect(latestCtx.vault?.emails).toEqual(['user@example.com']);

    // Lock purges in-memory vault and password
    act(() => {
      latestCtx.lock();
    });
    expect(latestCtx.isLocked).toBe(true);
    expect(latestCtx.vault).toBeNull();
    await expect(
      latestCtx.updateVault((v) => ({ ...v, emails: ['leak@example.com'] }))
    ).rejects.toThrow();
  });

  it('re-encrypts and persists vault on updateVault and keeps zero plaintext in storage', async () => {
    let latestCtx!: ReturnType<typeof useVault>;
    render(
      <VaultProvider>
        <VaultConsumer onContext={(ctx) => (latestCtx = ctx)} />
      </VaultProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });

    await act(async () => {
      await latestCtx.setupNewVault('vault-secret-99');
    });

    await act(async () => {
      await latestCtx.updateVault((prev: VaultData) => ({
        ...prev,
        accounts: [
          {
            id: 'acc-1',
            serviceName: 'GitHub',
            category: 'Dev',
            email: 'dev@example.com',
            authType: 'password',
            password: 'super-secret-gh-password',
            updatedAt: new Date().toISOString(),
          },
        ],
      }));
    });

    expect(latestCtx.vault?.accounts).toHaveLength(1);
    expect(latestCtx.vault?.accounts[0].serviceName).toBe('GitHub');

    const stored = await loadEncryptedVault();
    expect(JSON.stringify(stored)).not.toContain('super-secret-gh-password');
    expect(JSON.stringify(stored)).not.toContain('GitHub');

    // Lock and unlock again to verify persisted ciphertext contains updated account
    act(() => {
      latestCtx.lock();
    });

    let unlocked = false;
    await act(async () => {
      unlocked = await latestCtx.unlock('vault-secret-99');
    });
    expect(unlocked).toBe(true);
    expect(latestCtx.vault?.accounts).toHaveLength(1);
    expect(latestCtx.vault?.accounts[0].serviceName).toBe('GitHub');
  });

  it('creates safety backup before overwriting primary vault during importVault, and rejects wrong import password without overwriting', async () => {
    const existingVault = createEmptyVault();
    existingVault.emails = ['existing@example.com'];
    const existingEnvelope = await encryptVault(existingVault, 'existing-pass');
    await saveEncryptedVault(existingEnvelope);

    const importedVault = createEmptyVault();
    importedVault.emails = ['imported@example.com'];
    const importedEnvelope = await encryptVault(importedVault, 'imported-pass');

    let latestCtx!: ReturnType<typeof useVault>;
    render(
      <VaultProvider>
        <VaultConsumer onContext={(ctx) => (latestCtx = ctx)} />
      </VaultProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });

    // Wrong password must fail WITHOUT backing up or overwriting primary
    let importOk = true;
    await act(async () => {
      importOk = await latestCtx.importVault(importedEnvelope, 'bad-import-pass');
    });
    expect(importOk).toBe(false);
    expect(await loadSafetyBackup()).toBeNull();
    expect(await loadEncryptedVault()).toEqual(existingEnvelope);

    // Correct password backs up existing primary and overwrites + unlocks
    await act(async () => {
      importOk = await latestCtx.importVault(importedEnvelope, 'imported-pass');
    });
    expect(importOk).toBe(true);
    expect(latestCtx.isLocked).toBe(false);
    expect(latestCtx.vault?.emails).toEqual(['imported@example.com']);
    expect(latestCtx.hasBackup).toBe(true);
    expect(await loadSafetyBackup()).toEqual(existingEnvelope);
    expect(await loadEncryptedVault()).toEqual(importedEnvelope);
  });

  it('surfaces recovery state when IndexedDB primary vault is corrupted and allows restoring safety backup', async () => {
    const backupVault = createEmptyVault();
    backupVault.emails = ['backup@example.com'];
    const backupEnvelope = await encryptVault(backupVault, 'backup-pass');
    await createSafetyBackup(backupEnvelope);

    // Inject corrupted data directly into primary slot
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = globalThis.indexedDB.open('offline-account-manager-db', 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('vault')) {
          req.result.createObjectStore('vault');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('vault', 'readwrite');
      tx.objectStore('vault').put({ corrupted: true }, 'primary');
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    });

    let latestCtx!: ReturnType<typeof useVault>;
    render(
      <VaultProvider>
        <VaultConsumer onContext={(ctx) => (latestCtx = ctx)} />
      </VaultProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });

    expect(latestCtx.isLocked).toBe(true);
    expect(latestCtx.storageError).not.toBeNull();
    expect(latestCtx.hasBackup).toBe(true);

    let restored = false;
    await act(async () => {
      restored = await latestCtx.restoreFromSafetyBackup('backup-pass');
    });
    expect(restored).toBe(true);
    expect(latestCtx.storageError).toBeNull();
    expect(latestCtx.isLocked).toBe(false);
    expect(latestCtx.vault?.emails).toEqual(['backup@example.com']);
  });

  it('auto-locks after 5 minutes (300,000 ms) of inactivity and resets on user activity', async () => {
    expect(IDLE_TIMEOUT_MS).toBe(300_000);

    let latestCtx!: ReturnType<typeof useVault>;
    render(
      <VaultProvider>
        <VaultConsumer onContext={(ctx) => (latestCtx = ctx)} />
      </VaultProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });

    await act(async () => {
      await latestCtx.setupNewVault('timer-pass');
    });
    expect(latestCtx.isLocked).toBe(false);

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });

    // Advance just shy of 5 minutes
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299_000);
    });
    expect(latestCtx.isLocked).toBe(false);

    // User activity resets the 5-minute idle timer
    act(() => {
      window.dispatchEvent(new Event('keydown'));
    });

    // Advance another 299,000 ms -> still unlocked because timer reset
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299_000);
    });
    expect(latestCtx.isLocked).toBe(false);

    // Advance remaining 1,000 ms -> reaches 300,000 ms idle and locks
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(latestCtx.isLocked).toBe(true);
    expect(latestCtx.vault).toBeNull();
  });

  it('keeps unlocked state within 1.5-minute (90,000 ms) visibilitychange grace period and locks when exceeded', async () => {
    expect(BACKGROUND_GRACE_PERIOD_MS).toBe(90_000);

    let latestCtx!: ReturnType<typeof useVault>;
    render(
      <VaultProvider>
        <VaultConsumer onContext={(ctx) => (latestCtx = ctx)} />
      </VaultProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });

    await act(async () => {
      await latestCtx.setupNewVault('grace-pass');
    });
    expect(latestCtx.isLocked).toBe(false);

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });

    // Switch to hidden
    act(() => {
      setDocumentVisibility('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    });

    // Stay hidden for 89s (< 90s), then return visible
    await act(async () => {
      await vi.advanceTimersByTimeAsync(89_000);
    });
    act(() => {
      setDocumentVisibility('visible');
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(latestCtx.isLocked).toBe(false);
    expect(latestCtx.vault).not.toBeNull();

    // Switch to hidden again and exceed 90s grace period
    act(() => {
      setDocumentVisibility('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(90_000);
    });

    expect(latestCtx.isLocked).toBe(true);
    expect(latestCtx.vault).toBeNull();
  });

  it('locks immediately on visibilitychange visible if elapsed hidden time exceeded 90s during OS sleep', async () => {
    let latestCtx!: ReturnType<typeof useVault>;
    render(
      <VaultProvider>
        <VaultConsumer onContext={(ctx) => (latestCtx = ctx)} />
      </VaultProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });

    await act(async () => {
      await latestCtx.setupNewVault('sleep-pass');
    });
    expect(latestCtx.isLocked).toBe(false);

    const start = Date.now();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(start);

    act(() => {
      setDocumentVisibility('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    });

    // Simulate OS sleep where system clock jumps +95s without timer callback running yet
    vi.setSystemTime(start + 95_000);
    act(() => {
      setDocumentVisibility('visible');
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(latestCtx.isLocked).toBe(true);
    expect(latestCtx.vault).toBeNull();
  });

  it('supports changeMasterPassword with safety backup and re-encryption', async () => {
    let latestCtx!: ReturnType<typeof useVault>;
    render(
      <VaultProvider>
        <VaultConsumer onContext={(ctx) => (latestCtx = ctx)} />
      </VaultProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });

    await act(async () => {
      await latestCtx.setupNewVault('old-master');
    });

    let changed = true;
    await act(async () => {
      changed = await latestCtx.changeMasterPassword('wrong-old', 'new-master');
    });
    expect(changed).toBe(false);

    await act(async () => {
      changed = await latestCtx.changeMasterPassword('old-master', 'new-master');
    });
    expect(changed).toBe(true);
    expect(await loadSafetyBackup()).not.toBeNull();

    act(() => {
      latestCtx.lock();
    });

    let unlockedOld = true;
    let unlockedNew = false;
    await act(async () => {
      unlockedOld = await latestCtx.unlock('old-master');
      unlockedNew = await latestCtx.unlock('new-master');
    });
    expect(unlockedOld).toBe(false);
    expect(unlockedNew).toBe(true);
  });

  it('renders UnlockScreen for first-time setup, unlock with error handling, and file import', async () => {
    const importedVault = createEmptyVault();
    importedVault.emails = ['ui-import@example.com'];
    const importedEnvelope = await encryptVault(importedVault, 'import-ui-pass');

    render(
      <VaultProvider>
        <AppProbe />
      </VaultProvider>
    );

    // Wait for setup screen
    await waitFor(() => {
      expect(screen.getByLabelText('マスターパスワード')).toBeInTheDocument();
    });

    // Password mismatch shows error
    fireEvent.change(screen.getByLabelText('マスターパスワード'), {
      target: { value: 'abc12345' },
    });
    fireEvent.change(screen.getByLabelText('マスターパスワード（確認）'), {
      target: { value: 'different' },
    });
    fireEvent.click(screen.getByRole('button', { name: /保管庫を作成/ }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/一致しません/);
    });

    // Matching passwords creates and unlocks vault
    fireEvent.change(screen.getByLabelText('マスターパスワード（確認）'), {
      target: { value: 'abc12345' },
    });
    fireEvent.click(screen.getByRole('button', { name: /保管庫を作成/ }));

    await waitFor(() => {
      expect(screen.getByTestId('unlocked-view')).toBeInTheDocument();
    });

    // Lock and test unlock screen with wrong then right password
    fireEvent.click(screen.getByRole('button', { name: 'lock-btn' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /ロック解除/ })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('マスターパスワード'), {
      target: { value: 'wrong-pass' },
    });
    fireEvent.click(screen.getByRole('button', { name: /ロック解除/ }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    // Test file import on unlock screen
    const fileInput = screen.getByTestId('vault-file-input') as HTMLInputElement;
    const file = new File([JSON.stringify(importedEnvelope)], 'backup.json', {
      type: 'application/json',
    });
    // Ensure File.prototype.text works in jsdom
    if (!file.text) {
      Object.defineProperty(file, 'text', {
        value: async () => JSON.stringify(importedEnvelope),
      });
    }
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByLabelText(/インポートファイルのパスワード/)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/インポートファイルのパスワード/), {
      target: { value: 'import-ui-pass' },
    });
    fireEvent.click(screen.getByRole('button', { name: /インポートして復元/ }));

    await waitFor(() => {
      expect(screen.getByTestId('unlocked-view')).toBeInTheDocument();
    });
    expect(screen.getByTestId('emails-list')).toHaveTextContent('ui-import@example.com');
  });
});

function AppProbe() {
  const { isLocked, vault, lock } = useVault();
  if (isLocked) {
    return <UnlockScreen />;
  }
  return (
    <div data-testid="unlocked-view">
      <div data-testid="emails-list">{vault?.emails.join(',')}</div>
      <button onClick={lock}>lock-btn</button>
    </div>
  );
}
