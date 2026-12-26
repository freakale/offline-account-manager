import { EncryptedEnvelope } from '../types/vault';

export const ENVELOPE_FORMAT = 'offline-account-manager-vault';
export const ENVELOPE_VERSION = 1;
export const MIN_PBKDF2_ITERATIONS = 10000;
export const MAX_PBKDF2_ITERATIONS = 2000000;
export const AES_TAG_LENGTH = 128;

export type VaultCryptoErrorCode =
  | 'INVALID_ENVELOPE'
  | 'INVALID_PASSWORD_OR_CORRUPTED_DATA'
  | 'UNSUPPORTED_CRYPTO';

export class VaultCryptoError extends Error {
  readonly code: VaultCryptoErrorCode;

  constructor(code: VaultCryptoErrorCode, message: string) {
    super(message);
    this.name = 'VaultCryptoError';
    this.code = code;
  }
}

function isValidBase64String(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || /\s/.test(value)) {
    return false;
  }
  try {
    const decoded = atob(value);
    return decoded.length > 0;
  } catch {
    return false;
  }
}

/**
 * Validates and normalizes an unknown value into a clean EncryptedEnvelope,
 * stripping unexpected properties so plaintext fields can never leak.
 */
export function validateEncryptedEnvelope(input: unknown): EncryptedEnvelope {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new VaultCryptoError('INVALID_ENVELOPE', 'Invalid vault file format');
  }

  const obj = input as Record<string, unknown>;

  if (obj.format !== ENVELOPE_FORMAT) {
    throw new VaultCryptoError(
      'INVALID_ENVELOPE',
      `Invalid vault file format: unsupported format ${String(obj.format)}`
    );
  }

  if (
    typeof obj.version !== 'number' ||
    !Number.isInteger(obj.version) ||
    obj.version !== ENVELOPE_VERSION
  ) {
    throw new VaultCryptoError(
      'INVALID_ENVELOPE',
      `Unsupported envelope version: ${String(obj.version)}`
    );
  }

  if (!obj.kdf || typeof obj.kdf !== 'object' || Array.isArray(obj.kdf)) {
    throw new VaultCryptoError('INVALID_ENVELOPE', 'Invalid vault file: missing KDF configuration');
  }

  const kdf = obj.kdf as Record<string, unknown>;
  if (kdf.algorithm !== 'PBKDF2' || kdf.hash !== 'SHA-256') {
    throw new VaultCryptoError('INVALID_ENVELOPE', 'Invalid vault file: unsupported KDF algorithm');
  }

  if (
    typeof kdf.iterations !== 'number' ||
    !Number.isInteger(kdf.iterations) ||
    kdf.iterations < MIN_PBKDF2_ITERATIONS ||
    kdf.iterations > MAX_PBKDF2_ITERATIONS
  ) {
    throw new VaultCryptoError(
      'INVALID_ENVELOPE',
      `Invalid PBKDF2 iterations: ${String(kdf.iterations)}. Must be an integer between ${MIN_PBKDF2_ITERATIONS} and ${MAX_PBKDF2_ITERATIONS}.`
    );
  }

  if (!isValidBase64String(kdf.salt)) {
    throw new VaultCryptoError('INVALID_ENVELOPE', 'Invalid Base64 salt in vault envelope');
  }

  if (!obj.encryption || typeof obj.encryption !== 'object' || Array.isArray(obj.encryption)) {
    throw new VaultCryptoError(
      'INVALID_ENVELOPE',
      'Invalid vault file: missing encryption configuration'
    );
  }

  const encryption = obj.encryption as Record<string, unknown>;
  if (encryption.algorithm !== 'AES-GCM') {
    throw new VaultCryptoError(
      'INVALID_ENVELOPE',
      'Invalid vault file: unsupported encryption algorithm'
    );
  }

  if (!isValidBase64String(encryption.iv)) {
    throw new VaultCryptoError('INVALID_ENVELOPE', 'Invalid Base64 IV in vault envelope');
  }

  if (encryption.tagLength !== AES_TAG_LENGTH) {
    throw new VaultCryptoError(
      'INVALID_ENVELOPE',
      `Unsupported tagLength: ${String(encryption.tagLength)}. Expected ${AES_TAG_LENGTH}.`
    );
  }

  if (!isValidBase64String(obj.ciphertext)) {
    throw new VaultCryptoError('INVALID_ENVELOPE', 'Invalid Base64 ciphertext in vault envelope');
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
