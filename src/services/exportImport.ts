import { EncryptedEnvelope, VaultData } from '../types/vault';
import { decryptVault } from './crypto';
import { validateEncryptedEnvelope, VaultCryptoError } from './envelope';

export { validateEncryptedEnvelope };

export interface VaultSummary {
  lastUpdated: string;
  counts: {
    accounts: number;
    creditCards: number;
    bankAccounts: number;
    emails: number;
    total: number;
  };
}

export type PreviewImportResult =
  | { ok: true; summary: VaultSummary }
  | { ok: false; reason: 'invalid_password' | 'corrupted_file'; error: string };

/**
 * Summarizes entry counts and lastUpdated timestamp of a decrypted vault.
 */
export function summarizeVault(vault: VaultData): VaultSummary {
  const accounts = vault.accounts.length;
  const creditCards = vault.creditCards.length;
  const bankAccounts = vault.bankAccounts.length;
  const emailSet = new Set<string>();
  for (const e of vault.emails) {
    const t = e.trim().toLowerCase();
    if (t) emailSet.add(t);
  }
  for (const a of vault.accounts) {
    const t = a.email.trim().toLowerCase();
    if (t) emailSet.add(t);
  }
  const emails = emailSet.size;
  return {
    lastUpdated: vault.lastUpdated,
    counts: {
      accounts,
      creditCards,
      bankAccounts,
      emails,
      total: accounts + creditCards + bankAccounts + emails,
    },
  };
}

/**
 * Decrypts an imported envelope purely in memory to inspect its summary and
 * distinguish corrupted files from wrong master passwords before overwriting storage.
 */
export async function previewVaultImport(
  envelope: EncryptedEnvelope,
  password: string
): Promise<PreviewImportResult> {
  try {
    const decrypted = await decryptVault(envelope, password);
    return { ok: true, summary: summarizeVault(decrypted) };
  } catch (err) {
    if (err instanceof VaultCryptoError && err.code === 'INVALID_ENVELOPE') {
      return {
        ok: false,
        reason: 'corrupted_file',
        error: 'ファイルが破損しているか、形式が不正です',
      };
    }
    return {
      ok: false,
      reason: 'invalid_password',
      error: 'マスターパスワードが正しくありません',
    };
  }
}

/**
 * Triggers a client-side JSON file download containing only the encrypted envelope.
 */
export function exportVaultToFile(envelope: EncryptedEnvelope, filename?: string): void {
  if (typeof document === 'undefined') {
    throw new Error('File export is only supported in a browser environment');
  }

  const normalized = validateEncryptedEnvelope(envelope);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const trimmedFilename = filename?.trim() ?? '';
  const resolvedFilename =
    trimmedFilename.length > 0 ? trimmedFilename : `vault-backup-${dateStamp}.json`;

  const jsonContent = JSON.stringify(normalized, null, 2);
  const blob = new Blob([jsonContent], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = resolvedFilename;
  link.style.display = 'none';

  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
    // Delay revocation slightly so iOS Safari and desktop browsers finish reading the Blob URL.
    setTimeout(() => {
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(url);
      }
    }, 1000);
  }
}

/**
 * Parses and validates an imported encrypted vault file's JSON text.
 */
export function parseVaultFile(fileContent: string): EncryptedEnvelope {
  if (typeof fileContent !== 'string' || fileContent.trim().length === 0) {
    throw new VaultCryptoError('INVALID_ENVELOPE', 'Invalid vault file: empty content');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(fileContent);
  } catch {
    throw new VaultCryptoError('INVALID_ENVELOPE', 'Invalid vault file: malformed JSON');
  }

  return validateEncryptedEnvelope(parsed);
}
