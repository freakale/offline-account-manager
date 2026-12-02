import { EncryptedEnvelope } from '../types/vault';

const ENVELOPE_FORMAT = 'offline-account-manager-vault';
const ENVELOPE_VERSION = 1;
const MIN_PBKDF2_ITERATIONS = 10000;
const MAX_PBKDF2_ITERATIONS = 2000000;
const AES_TAG_LENGTH = 128;

/**
 * Validates and normalizes an unknown value into a clean EncryptedEnvelope,
 * stripping any unexpected properties so plaintext fields can never leak.
 */
export function validateEncryptedEnvelope(input: unknown): EncryptedEnvelope {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Invalid vault file format');
  }

  const obj = input as Record<string, unknown>;

  if (obj.format !== ENVELOPE_FORMAT) {
    throw new Error('Invalid vault file format');
  }

  if (
    typeof obj.version !== 'number' ||
    !Number.isInteger(obj.version) ||
    obj.version !== ENVELOPE_VERSION
  ) {
    throw new Error(`Unsupported vault file version: ${String(obj.version)}`);
  }

  if (!obj.kdf || typeof obj.kdf !== 'object' || Array.isArray(obj.kdf)) {
    throw new Error('Invalid vault file: missing KDF configuration');
  }

  const kdf = obj.kdf as Record<string, unknown>;
  if (kdf.algorithm !== 'PBKDF2' || kdf.hash !== 'SHA-256') {
    throw new Error('Invalid vault file: unsupported KDF algorithm');
  }

  if (
    typeof kdf.iterations !== 'number' ||
    !Number.isInteger(kdf.iterations) ||
    kdf.iterations < MIN_PBKDF2_ITERATIONS ||
    kdf.iterations > MAX_PBKDF2_ITERATIONS
  ) {
    throw new Error('Invalid vault file: invalid KDF iterations');
  }

  if (typeof kdf.salt !== 'string' || kdf.salt.length === 0) {
    throw new Error('Invalid vault file: missing KDF salt');
  }

  if (!obj.encryption || typeof obj.encryption !== 'object' || Array.isArray(obj.encryption)) {
    throw new Error('Invalid vault file: missing encryption configuration');
  }

  const encryption = obj.encryption as Record<string, unknown>;
  if (encryption.algorithm !== 'AES-GCM') {
    throw new Error('Invalid vault file: unsupported encryption algorithm');
  }

  if (typeof encryption.iv !== 'string' || encryption.iv.length === 0) {
    throw new Error('Invalid vault file: missing encryption IV');
  }

  if (encryption.tagLength !== AES_TAG_LENGTH) {
    throw new Error('Invalid vault file: unsupported AES tagLength');
  }

  if (typeof obj.ciphertext !== 'string' || obj.ciphertext.length === 0) {
    throw new Error('Invalid vault file: missing ciphertext');
  }

  return {
    format: ENVELOPE_FORMAT,
    version: obj.version,
    kdf: {
      algorithm: 'PBKDF2',
      hash: 'SHA-256',
      iterations: kdf.iterations,
      salt: kdf.salt,
    },
    encryption: {
      algorithm: 'AES-GCM',
      iv: encryption.iv,
      tagLength: AES_TAG_LENGTH,
    },
    ciphertext: obj.ciphertext,
  };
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
  const resolvedFilename =
    filename && filename.trim().length > 0 ? filename : `vault-backup-${dateStamp}.json`;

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
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/**
 * Parses and validates an imported encrypted vault file's JSON text.
 */
export function parseVaultFile(fileContent: string): EncryptedEnvelope {
  if (typeof fileContent !== 'string' || fileContent.trim().length === 0) {
    throw new Error('Invalid vault file: empty content');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(fileContent);
  } catch {
    throw new Error('Invalid vault file: malformed JSON');
  }

  return validateEncryptedEnvelope(parsed);
}
