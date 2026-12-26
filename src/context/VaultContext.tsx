import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { EncryptedEnvelope, VaultData } from '../types/vault';
import { createEmptyVault, decryptVault, encryptVault, VaultCryptoError } from '../services/crypto';
import {
  clearEncryptedVault,
  createSafetyBackup,
  loadEncryptedVault,
  loadSafetyBackup,
  saveEncryptedVault,
} from '../services/storage';
import { exportVaultToFile } from '../services/exportImport';

/** Auto-lock idle timeout: 5 minutes (300,000 ms). */
export const IDLE_TIMEOUT_MS = 5 * 60 * 1000;

/** Background grace period when tab/app becomes hidden: 1.5 minutes (90,000 ms). */
export const BACKGROUND_GRACE_PERIOD_MS = 90 * 1000;

const ACTIVITY_EVENTS: ReadonlyArray<keyof WindowEventMap> = [
  'mousedown',
  'mousemove',
  'keydown',
  'touchstart',
  'scroll',
  'click',
  'input',
];

export interface VaultContextValue {
  isLocked: boolean;
  isLoading: boolean;
  hasVault: boolean;
  hasBackup: boolean;
  storageError: string | null;
  vault: VaultData | null;
  unlock: (password: string) => Promise<boolean>;
  lock: () => void;
  updateVault: (updater: (prev: VaultData) => VaultData) => Promise<void>;
  setupNewVault: (password: string) => Promise<void>;
  importVault: (envelope: EncryptedEnvelope, password: string) => Promise<boolean>;
  restoreFromSafetyBackup: (password: string) => Promise<boolean>;
  changeMasterPassword: (currentPassword: string, newPassword: string) => Promise<boolean>;
  exportCurrentVault: (filename?: string) => Promise<void>;
  resetVault: () => Promise<void>;
}

export const VaultContext = createContext<VaultContextValue | undefined>(undefined);

/**
 * Provides encrypted vault state, master-password lifecycle (kept strictly in
 * memory while unlocked), idle auto-lock, and background visibility grace period.
 */
export const VaultProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isLocked, setIsLocked] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasVault, setHasVault] = useState<boolean>(false);
  const [hasBackup, setHasBackup] = useState<boolean>(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [vault, setVault] = useState<VaultData | null>(null);

  // Kept only in React ref memory while unlocked; cleared immediately on lock/unmount.
  const masterPasswordRef = useRef<string | null>(null);
  const vaultRef = useRef<VaultData | null>(null);
  const lockGenerationRef = useRef<number>(0);
  const vaultSessionGenRef = useRef<number>(0);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());

  const enqueueWrite = useCallback(<T,>(operation: () => Promise<T>): Promise<T> => {
    const task = writeQueueRef.current.then(operation, operation);
    writeQueueRef.current = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  }, []);

  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const graceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hiddenAtRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (idleTimerRef.current !== null) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (graceTimerRef.current !== null) {
      clearTimeout(graceTimerRef.current);
      graceTimerRef.current = null;
    }
    hiddenAtRef.current = null;
  }, []);

  const lock = useCallback(() => {
    lockGenerationRef.current += 1;
    masterPasswordRef.current = null;
    vaultRef.current = null;
    clearTimers();
    setVault(null);
    setIsLocked(true);
  }, [clearTimers]);

  // Initial check of IndexedDB vault & safety backup availability.
  useEffect(() => {
    let cancelled = false;

    async function initialize() {
      let backupExists = false;
      try {
        const backup = await loadSafetyBackup();
        backupExists = backup !== null;
      } catch {
        backupExists = false;
      }

      try {
        const envelope = await loadEncryptedVault();
        if (cancelled) return;
        setHasBackup(backupExists);
        setHasVault(envelope !== null);
        setStorageError(null);
      } catch (err) {
        if (cancelled) return;
        setHasBackup(backupExists);
        setHasVault(true);
        setStorageError(
          err instanceof Error
            ? err.message
            : '保管庫データの読み込みに失敗しました（データが破損している可能性があります）'
        );
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void initialize();

    return () => {
      cancelled = true;
      masterPasswordRef.current = null;
      vaultRef.current = null;
      clearTimers();
    };
  }, [clearTimers]);

  // Idle auto-lock (5 min) and background visibility grace period (1.5 min).
  useEffect(() => {
    if (isLocked) {
      clearTimers();
      return;
    }

    const resetIdleTimer = () => {
      if (idleTimerRef.current !== null) {
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      idleTimerRef.current = setTimeout(() => {
        lock();
      }, IDLE_TIMEOUT_MS);
    };

    const startGraceTimer = () => {
      if (idleTimerRef.current !== null) {
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      if (graceTimerRef.current === null) {
        hiddenAtRef.current = Date.now();
        graceTimerRef.current = setTimeout(() => {
          lock();
        }, BACKGROUND_GRACE_PERIOD_MS);
      }
    };

    const handleActivity = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      resetIdleTimer();
    };

    const handleVisibilityChange = () => {
      if (typeof document === 'undefined') return;

      if (document.visibilityState === 'hidden') {
        startGraceTimer();
      } else {
        if (graceTimerRef.current !== null) {
          clearTimeout(graceTimerRef.current);
          graceTimerRef.current = null;
        }
        const hiddenAt = hiddenAtRef.current;
        hiddenAtRef.current = null;

        // Guard against OS timer throttling/suspension during sleep.
        if (hiddenAt !== null && Date.now() - hiddenAt >= BACKGROUND_GRACE_PERIOD_MS) {
          lock();
          return;
        }
        resetIdleTimer();
      }
    };

    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      startGraceTimer();
    } else {
      resetIdleTimer();
    }

    const passiveOptions: AddEventListenerOptions = { passive: true };
    ACTIVITY_EVENTS.forEach((eventName) => {
      window.addEventListener(eventName, handleActivity, passiveOptions);
    });
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      ACTIVITY_EVENTS.forEach((eventName) => {
        window.removeEventListener(eventName, handleActivity);
      });
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearTimers();
    };
  }, [isLocked, lock, clearTimers]);

  const setupNewVault = useCallback(
    (password: string): Promise<void> => {
      if (!password) {
        return Promise.reject(new Error('Master password is required'));
      }

      const startLockGen = lockGenerationRef.current;
      const startSessionGen = vaultSessionGenRef.current;

      return enqueueWrite(async () => {
        if (vaultSessionGenRef.current !== startSessionGen) {
          return;
        }
        vaultSessionGenRef.current += 1;
        const opSessionGen = vaultSessionGenRef.current;

        const emptyVault = createEmptyVault();
        const envelope = await encryptVault(emptyVault, password);

        if (
          vaultSessionGenRef.current !== opSessionGen ||
          lockGenerationRef.current !== startLockGen
        ) {
          return;
        }

        await saveEncryptedVault(envelope);

        if (
          vaultSessionGenRef.current !== opSessionGen ||
          lockGenerationRef.current !== startLockGen
        ) {
          return;
        }

        masterPasswordRef.current = password;
        vaultRef.current = emptyVault;
        setVault(emptyVault);
        setHasVault(true);
        setStorageError(null);
        setIsLocked(false);
      });
    },
    [enqueueWrite]
  );

  const unlock = useCallback(async (password: string): Promise<boolean> => {
    const startLockGen = lockGenerationRef.current;
    const startSessionGen = vaultSessionGenRef.current;

    let envelope: EncryptedEnvelope | null = null;
    try {
      envelope = await loadEncryptedVault();
    } catch (err) {
      setStorageError(
        err instanceof Error
          ? err.message
          : '保管庫データの読み込みに失敗しました（データが破損している可能性があります）'
      );
      return false;
    }

    if (!envelope) {
      return false;
    }

    let decrypted: VaultData;
    try {
      decrypted = await decryptVault(envelope, password);
    } catch (err) {
      if (err instanceof VaultCryptoError && err.code === 'INVALID_ENVELOPE') {
        setStorageError(err.message);
      }
      return false;
    }

    if (
      lockGenerationRef.current !== startLockGen ||
      vaultSessionGenRef.current !== startSessionGen
    ) {
      return false;
    }

    masterPasswordRef.current = password;
    vaultRef.current = decrypted;
    setVault(decrypted);
    setHasVault(true);
    setStorageError(null);
    setIsLocked(false);
    return true;
  }, []);

  const updateVault = useCallback(
    (updater: (prev: VaultData) => VaultData): Promise<void> => {
      if (masterPasswordRef.current === null || vaultRef.current === null) {
        return Promise.reject(new Error('Vault is locked'));
      }

      return enqueueWrite(async () => {
        const currentPassword = masterPasswordRef.current;
        const currentVault = vaultRef.current;
        if (currentPassword === null || currentVault === null) {
          throw new Error('Vault is locked');
        }

        const startLockGen = lockGenerationRef.current;
        const startSessionGen = vaultSessionGenRef.current;
        const nextVault = updater(currentVault);
        const updatedVault: VaultData = {
          ...nextVault,
          lastUpdated: new Date().toISOString(),
        };

        const envelope = await encryptVault(updatedVault, currentPassword);

        if (vaultSessionGenRef.current !== startSessionGen) {
          return;
        }

        await saveEncryptedVault(envelope);

        if (
          lockGenerationRef.current === startLockGen &&
          vaultSessionGenRef.current === startSessionGen
        ) {
          vaultRef.current = updatedVault;
          setVault(updatedVault);
        }
      });
    },
    [enqueueWrite]
  );

  const importVault = useCallback(
    (envelope: EncryptedEnvelope, password: string): Promise<boolean> => {
      const startLockGen = lockGenerationRef.current;
      const startSessionGen = vaultSessionGenRef.current;

      return enqueueWrite(async () => {
        if (
          vaultSessionGenRef.current !== startSessionGen ||
          lockGenerationRef.current !== startLockGen
        ) {
          return false;
        }

        let decrypted: VaultData;
        try {
          decrypted = await decryptVault(envelope, password);
        } catch {
          return false;
        }

        if (
          vaultSessionGenRef.current !== startSessionGen ||
          lockGenerationRef.current !== startLockGen
        ) {
          return false;
        }

        vaultSessionGenRef.current += 1;
        const opSessionGen = vaultSessionGenRef.current;

        let currentEnvelope: EncryptedEnvelope | null = null;
        try {
          currentEnvelope = await loadEncryptedVault();
        } catch {
          currentEnvelope = null;
        }

        if (
          vaultSessionGenRef.current !== opSessionGen ||
          lockGenerationRef.current !== startLockGen
        ) {
          return false;
        }

        if (currentEnvelope) {
          await createSafetyBackup(currentEnvelope);
          setHasBackup(true);
        }

        if (
          vaultSessionGenRef.current !== opSessionGen ||
          lockGenerationRef.current !== startLockGen
        ) {
          return false;
        }

        await saveEncryptedVault(envelope);

        if (
          vaultSessionGenRef.current !== opSessionGen ||
          lockGenerationRef.current !== startLockGen
        ) {
          return false;
        }

        masterPasswordRef.current = password;
        vaultRef.current = decrypted;
        setVault(decrypted);
        setHasVault(true);
        setStorageError(null);
        setIsLocked(false);
        return true;
      });
    },
    [enqueueWrite]
  );

  const restoreFromSafetyBackup = useCallback(
    (password: string): Promise<boolean> => {
      const startLockGen = lockGenerationRef.current;
      const startSessionGen = vaultSessionGenRef.current;

      return enqueueWrite(async () => {
        if (
          vaultSessionGenRef.current !== startSessionGen ||
          lockGenerationRef.current !== startLockGen
        ) {
          return false;
        }

        let backup: EncryptedEnvelope | null = null;
        try {
          backup = await loadSafetyBackup();
        } catch {
          return false;
        }

        if (!backup) {
          return false;
        }

        let decrypted: VaultData;
        try {
          decrypted = await decryptVault(backup, password);
        } catch {
          return false;
        }

        if (
          vaultSessionGenRef.current !== startSessionGen ||
          lockGenerationRef.current !== startLockGen
        ) {
          return false;
        }

        vaultSessionGenRef.current += 1;
        const opSessionGen = vaultSessionGenRef.current;

        await saveEncryptedVault(backup);

        if (
          vaultSessionGenRef.current !== opSessionGen ||
          lockGenerationRef.current !== startLockGen
        ) {
          return false;
        }

        masterPasswordRef.current = password;
        vaultRef.current = decrypted;
        setVault(decrypted);
        setHasVault(true);
        setStorageError(null);
        setIsLocked(false);
        return true;
      });
    },
    [enqueueWrite]
  );

  const changeMasterPassword = useCallback(
    (currentPassword: string, newPassword: string): Promise<boolean> => {
      if (!newPassword) {
        return Promise.reject(new Error('New master password is required'));
      }

      return enqueueWrite(async () => {
        const activePassword = masterPasswordRef.current;
        const activeVault = vaultRef.current;
        if (activePassword === null || activeVault === null) {
          return false;
        }
        if (currentPassword !== activePassword) {
          return false;
        }

        const startLockGen = lockGenerationRef.current;
        const startSessionGen = vaultSessionGenRef.current;

        try {
          const currentEnvelope = await loadEncryptedVault();
          if (currentEnvelope && vaultSessionGenRef.current === startSessionGen) {
            await createSafetyBackup(currentEnvelope);
            setHasBackup(true);
          }
        } catch {
          // Proceed with re-encryption even if old envelope couldn't be read.
        }

        if (vaultSessionGenRef.current !== startSessionGen) {
          return false;
        }

        const updatedVault: VaultData = {
          ...activeVault,
          lastUpdated: new Date().toISOString(),
        };
        const newEnvelope = await encryptVault(updatedVault, newPassword);

        if (vaultSessionGenRef.current !== startSessionGen) {
          return false;
        }

        await saveEncryptedVault(newEnvelope);

        if (
          lockGenerationRef.current === startLockGen &&
          vaultSessionGenRef.current === startSessionGen
        ) {
          masterPasswordRef.current = newPassword;
          vaultRef.current = updatedVault;
          setVault(updatedVault);
        }
        return true;
      });
    },
    [enqueueWrite]
  );

  const exportCurrentVault = useCallback(
    async (filename?: string): Promise<void> => {
      if (masterPasswordRef.current === null || vaultRef.current === null) {
        throw new Error('Vault is locked');
      }

      await writeQueueRef.current;

      if (masterPasswordRef.current === null || vaultRef.current === null) {
        throw new Error('Vault is locked');
      }

      const envelope = await loadEncryptedVault();
      if (!envelope) {
        throw new Error('No encrypted vault found to export');
      }
      exportVaultToFile(envelope, filename);
    },
    []
  );

  const resetVault = useCallback((): Promise<void> => {
    vaultSessionGenRef.current += 1;
    lockGenerationRef.current += 1;
    masterPasswordRef.current = null;
    vaultRef.current = null;
    clearTimers();
    setVault(null);
    setHasVault(false);
    setHasBackup(false);
    setStorageError(null);
    setIsLocked(true);

    return enqueueWrite(async () => {
      await clearEncryptedVault();
    });
  }, [clearTimers, enqueueWrite]);

  const value = useMemo<VaultContextValue>(
    () => ({
      isLocked,
      isLoading,
      hasVault,
      hasBackup,
      storageError,
      vault,
      unlock,
      lock,
      updateVault,
      setupNewVault,
      importVault,
      restoreFromSafetyBackup,
      changeMasterPassword,
      exportCurrentVault,
      resetVault,
    }),
    [
      isLocked,
      isLoading,
      hasVault,
      hasBackup,
      storageError,
      vault,
      unlock,
      lock,
      updateVault,
      setupNewVault,
      importVault,
      restoreFromSafetyBackup,
      changeMasterPassword,
      exportCurrentVault,
      resetVault,
    ]
  );

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>;
};

export function useVault(): VaultContextValue {
  const ctx = useContext(VaultContext);
  if (!ctx) {
    throw new Error('useVault must be used within a VaultProvider');
  }
  return ctx;
}
