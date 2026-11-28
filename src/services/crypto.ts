import { EncryptedEnvelope, VaultData } from '../types/vault';

const ENVELOPE_FORMAT = 'offline-account-manager-vault';
const ENVELOPE_VERSION = 1;
const PBKDF2_ITERATIONS = 200000;
const SALT_BYTE_LENGTH = 16;
const IV_BYTE_LENGTH = 12;
const AES_TAG_LENGTH = 128;

function getCrypto(): Crypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    return globalThis.crypto;
  }
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    return window.crypto;
  }
  throw new Error('Web Crypto API is not available in this environment');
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
  if (!envelope || typeof envelope !== 'object') {
    throw new Error('Invalid envelope: payload must be an object');
  }
  if (envelope.format !== ENVELOPE_FORMAT) {
    throw new Error(`Unsupported envelope format: ${envelope.format}`);
  }
  if (typeof envelope.version !== 'number' || envelope.version > ENVELOPE_VERSION) {
    throw new Error(`Unsupported envelope version: ${envelope.version}`);
  }
  if (!envelope.kdf || envelope.kdf.algorithm !== 'PBKDF2') {
    throw new Error('Unsupported or missing KDF configuration');
  }
  if (
    typeof envelope.kdf.iterations !== 'number' ||
    envelope.kdf.iterations < 10000 ||
    envelope.kdf.iterations > 2000000
  ) {
    throw new Error(
      `Invalid PBKDF2 iterations: ${envelope.kdf.iterations}. Must be between 10,000 and 2,000,000.`
    );
  }
  if (!envelope.encryption || envelope.encryption.algorithm !== 'AES-GCM') {
    throw new Error('Unsupported or missing encryption configuration');
  }
  if (envelope.encryption.tagLength !== AES_TAG_LENGTH) {
    throw new Error(
      `Unsupported tagLength: ${envelope.encryption.tagLength}. Expected ${AES_TAG_LENGTH}.`
    );
  }
  if (!envelope.ciphertext || typeof envelope.ciphertext !== 'string') {
    throw new Error('Missing ciphertext in envelope');
  }

  const cryptoInstance = getCrypto();
  const encoder = new TextEncoder();
  const passwordBytes = encoder.encode(password);

  let salt: Uint8Array;
  let iv: Uint8Array;
  let ciphertext: Uint8Array;
  try {
    salt = base64ToUint8Array(envelope.kdf.salt);
    iv = base64ToUint8Array(envelope.encryption.iv);
    ciphertext = base64ToUint8Array(envelope.ciphertext);
  } catch {
    throw new Error('Invalid Base64 encoding in envelope');
  }

  const aesKey = await deriveAesKey(
    cryptoInstance,
    passwordBytes,
    salt,
    envelope.kdf.iterations,
    envelope.kdf.hash,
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
    throw new Error('Decryption failed: Invalid master password or corrupted data');
  }

  try {
    const jsonStr = new TextDecoder().decode(decryptedBuffer);
    const parsed = JSON.parse(jsonStr) as Partial<VaultData>;
    const empty = createEmptyVault();
    const normalized: VaultData = {
      version: typeof parsed.version === 'number' ? parsed.version : empty.version,
      lastUpdated: typeof parsed.lastUpdated === 'string' ? parsed.lastUpdated : empty.lastUpdated,
      emails: Array.isArray(parsed.emails) ? parsed.emails : [],
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
      creditCards: Array.isArray(parsed.creditCards) ? parsed.creditCards : [],
      bankAccounts: Array.isArray(parsed.bankAccounts) ? parsed.bankAccounts : [],
      secureNotes: Array.isArray(parsed.secureNotes) ? parsed.secureNotes : [],
    };
    return normalized;
  } catch (err: unknown) {
    if (err instanceof Error && err.message.startsWith('Unsupported') || err instanceof Error && err.message.startsWith('Invalid')) {
      throw err;
    }
    throw new Error('Failed to parse decrypted data as JSON');
  }
}
