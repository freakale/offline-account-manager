/**
 * RFC 6238 TOTP (Time-Based One-Time Password) Generator
 * Computes client-side TOTP tokens using standard Web Crypto HMAC-SHA1.
 */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function getCrypto(): Crypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    return globalThis.crypto;
  }
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    return window.crypto;
  }
  throw new Error('Web Crypto API is not available in this environment');
}

function cleanSecret(secret: string): string {
  return secret.replace(/[\s-]/g, '').toUpperCase();
}

/**
 * Validates whether the given string is a valid Base32 encoded secret.
 * Allows standard Base32 characters (A-Z, 2-7), case-insensitive,
 * optional spaces/hyphens, and trailing '=' padding.
 */
export function isValidBase32(secret: string): boolean {
  if (typeof secret !== 'string') return false;
  const cleaned = cleanSecret(secret);
  return /^[A-Z2-7]{2,}={0,6}$/.test(cleaned);
}

/**
 * Decodes a Base32 encoded string into a Uint8Array.
 * Throws an Error if the secret is invalid.
 */
function base32ToUint8Array(secret: string): Uint8Array {
  if (!isValidBase32(secret)) {
    throw new Error('Invalid Base32 secret');
  }

  const cleaned = cleanSecret(secret).replace(/=+$/, '');
  let bits = 0;
  let bitsCount = 0;
  const bytes: number[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const val = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (val === -1) {
      throw new Error(`Invalid Base32 character: ${cleaned[i]}`);
    }

    bits = (bits << 5) | val;
    bitsCount += 5;

    if (bitsCount >= 8) {
      bitsCount -= 8;
      bytes.push((bits >>> bitsCount) & 0xff);
      bits &= (1 << bitsCount) - 1;
    }
  }

  if (bytes.length === 0) {
    throw new Error('Invalid Base32 secret');
  }

  return new Uint8Array(bytes);
}

function resolvePeriod(period: number): number {
  return Number.isFinite(period) && period > 0 ? period : 30;
}

function resolveTimestamp(timestamp?: number): number {
  if (timestamp === undefined) return Date.now();
  if (!Number.isFinite(timestamp)) {
    throw new Error('Invalid timestamp');
  }
  return timestamp;
}

/**
 * Calculates remaining seconds in the current TOTP period.
 *
 * @param period Time-step window in seconds (default 30)
 * @param timestamp Current timestamp in milliseconds (default Date.now())
 * @returns Seconds remaining until the next token rotation (1 to period)
 */
export function getRemainingSeconds(period = 30, timestamp?: number): number {
  const p = resolvePeriod(period);
  const now = resolveTimestamp(timestamp);
  const timeInSeconds = Math.floor(now / 1000);
  const elapsed = ((timeInSeconds % p) + p) % p;
  return p - elapsed;
}

/**
 * Generates an RFC 6238 TOTP code using Web Crypto HMAC-SHA1.
 *
 * @param secret Base32 encoded secret key
 * @param timestamp Timestamp in milliseconds (default: Date.now())
 * @param period Time-step window in seconds (default: 30)
 * @param digits Number of digits in generated code (default: 6)
 * @returns Formatted zero-padded TOTP code string
 */
export async function generateTOTP(
  secret: string,
  timestamp?: number,
  period = 30,
  digits = 6
): Promise<string> {
  const keyBytes = base32ToUint8Array(secret);
  const p = resolvePeriod(period);
  const d = Number.isFinite(digits) && digits > 0 ? Math.floor(digits) : 6;

  const now = resolveTimestamp(timestamp);
  const timeInSeconds = Math.floor(now / 1000);
  const counter = Math.floor(timeInSeconds / p);

  const counterBytes = new Uint8Array(8);
  const view = new DataView(counterBytes.buffer);
  view.setBigUint64(0, BigInt.asUintN(64, BigInt(counter)), false);

  const cryptoInstance = getCrypto();
  const key = await cryptoInstance.subtle.importKey(
    'raw',
    keyBytes as unknown as BufferSource,
    {
      name: 'HMAC',
      hash: { name: 'SHA-1' },
    },
    false,
    ['sign']
  );

  const signature = await cryptoInstance.subtle.sign(
    'HMAC',
    key,
    counterBytes as unknown as BufferSource
  );
  const hmac = new Uint8Array(signature);

  // RFC 4226 Dynamic Truncation
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binaryCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binaryCode % Math.pow(10, d);
  return otp.toString().padStart(d, '0');
}
