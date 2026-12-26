import { EncryptedEnvelope, VaultData } from '../types/vault';
import {
  AES_TAG_LENGTH,
  ENVELOPE_FORMAT,
  ENVELOPE_VERSION,
  validateEncryptedEnvelope,
  VaultCryptoError,
  type VaultCryptoErrorCode,
} from './envelope';

export { VaultCryptoError, type VaultCryptoErrorCode };

const PBKDF2_ITERATIONS = 200000;
const SALT_BYTE_LENGTH = 16;
const IV_BYTE_LENGTH = 12;

function getCrypto(): Crypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    return globalThis.crypto;
  }
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    return window.crypto;
  }
  throw new VaultCryptoError('UNSUPPORTED_CRYPTO', 'Web Crypto API is not available in this environment');
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const len = bytes.byteLength;
  const chunkSize = 8192;
  for (let i = 0; i < len; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, len));
    binary += String.fromCharCode.apply(null, chunk as unknown as number[]);
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(
  cryptoInstance: Crypto,
  passwordBytes: Uint8Array,
  saltBytes: Uint8Array,
  iterations: number,
  hash: string,
  usage: KeyUsage[]
): Promise<CryptoKey> {
  const baseKey = await cryptoInstance.subtle.importKey(
    'raw',
    passwordBytes as unknown as BufferSource,
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return cryptoInstance.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes as unknown as BufferSource,
      iterations,
      hash,
    },
    baseKey,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    usage
  );
}

export function createEmptyVault(): VaultData {
  return {
    version: 1,
    lastUpdated: new Date().toISOString(),
    emails: [],
    accounts: [],
    creditCards: [],
    bankAccounts: [],
    secureNotes: [],
  };
}

export async function encryptVault(data: VaultData, password: string): Promise<EncryptedEnvelope> {
  const cryptoInstance = getCrypto();
  const encoder = new TextEncoder();
  const passwordBytes = encoder.encode(password);

  const salt = cryptoInstance.getRandomValues(new Uint8Array(SALT_BYTE_LENGTH));
  const iv = cryptoInstance.getRandomValues(new Uint8Array(IV_BYTE_LENGTH));

  const aesKey = await deriveAesKey(
    cryptoInstance,
    passwordBytes,
    salt,
    PBKDF2_ITERATIONS,
    'SHA-256',
    ['encrypt']
  );

  const plaintextBytes = encoder.encode(JSON.stringify(data));

  const ciphertextBuffer = await cryptoInstance.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv as unknown as BufferSource,
      tagLength: AES_TAG_LENGTH,
    },
    aesKey,
    plaintextBytes as unknown as BufferSource
  );

  return {
    format: ENVELOPE_FORMAT,
    version: ENVELOPE_VERSION,
    kdf: {
      algorithm: 'PBKDF2',
      hash: 'SHA-256',
      iterations: PBKDF2_ITERATIONS,
      salt: uint8ArrayToBase64(salt),
    },
    encryption: {
      algorithm: 'AES-GCM',
      iv: uint8ArrayToBase64(iv),
      tagLength: AES_TAG_LENGTH,
    },
    ciphertext: uint8ArrayToBase64(new Uint8Array(ciphertextBuffer)),
  };
}

export async function decryptVault(envelope: EncryptedEnvelope, password: string): Promise<VaultData> {
  const validated = validateEncryptedEnvelope(envelope);

  const cryptoInstance = getCrypto();
  const encoder = new TextEncoder();
  const passwordBytes = encoder.encode(password);

  let salt: Uint8Array;
  let iv: Uint8Array;
  let ciphertext: Uint8Array;
  try {
    salt = base64ToUint8Array(validated.kdf.salt);
    iv = base64ToUint8Array(validated.encryption.iv);
    ciphertext = base64ToUint8Array(validated.ciphertext);
  } catch {
    throw new VaultCryptoError('INVALID_ENVELOPE', 'Invalid Base64 encoding in envelope');
  }

  const aesKey = await deriveAesKey(
    cryptoInstance,
    passwordBytes,
    salt,
    validated.kdf.iterations,
    validated.kdf.hash,
    ['decrypt']
  );

  let decryptedBuffer: ArrayBuffer;
  try {
    decryptedBuffer = await cryptoInstance.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv as unknown as BufferSource,
        tagLength: AES_TAG_LENGTH,
      },
      aesKey,
      ciphertext as unknown as BufferSource
    );
  } catch {
    throw new VaultCryptoError(
      'INVALID_PASSWORD_OR_CORRUPTED_DATA',
      'Decryption failed: Invalid master password or corrupted data'
    );
  }

  let parsedRaw: unknown;
  try {
    const jsonStr = new TextDecoder().decode(decryptedBuffer);
    parsedRaw = JSON.parse(jsonStr);
  } catch {
    throw new VaultCryptoError('INVALID_ENVELOPE', 'Failed to parse decrypted data as JSON');
  }

  if (!parsedRaw || typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) {
    throw new VaultCryptoError('INVALID_ENVELOPE', 'Decrypted payload is not a valid vault object');
  }

  const parsed = parsedRaw as Partial<VaultData>;
  const empty = createEmptyVault();
  return {
    version: typeof parsed.version === 'number' ? parsed.version : empty.version,
    lastUpdated: typeof parsed.lastUpdated === 'string' ? parsed.lastUpdated : empty.lastUpdated,
    emails: Array.isArray(parsed.emails) ? parsed.emails : [],
    accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
    creditCards: Array.isArray(parsed.creditCards) ? parsed.creditCards : [],
    bankAccounts: Array.isArray(parsed.bankAccounts) ? parsed.bankAccounts : [],
    secureNotes: Array.isArray(parsed.secureNotes) ? parsed.secureNotes : [],
  };
}
