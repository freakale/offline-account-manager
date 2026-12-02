import { describe, it, expect, vi } from 'vitest';
import { generateTOTP, getRemainingSeconds, isValidBase32 } from '../src/services/totp';

describe('TOTP Service', () => {
  // Standard RFC 6238 Secret: '12345678901234567890' in Base32 is 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
  const rfcBase32Secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

  it('generates expected 6-digit TOTP code for standard timestamp', async () => {
    // Timestamp 59 seconds (step 1)
    const code = await generateTOTP(rfcBase32Secret, 59 * 1000);
    expect(code).toMatch(/^\d{6}$/);
    expect(code).toBe('287082'); // RFC 6238 standard vector
  });

  it('handles spaces, hyphens, lowercase, and padding in Base32 secret', async () => {
    const formattedSecret = ' gezd-gnbv gy3t qojq gezd gnbv gy3t qojq ';
    const code = await generateTOTP(formattedSecret, 59 * 1000);
    expect(code).toBe('287082');

    // RFC 4648 padded Base32 for 'foo' ('MZXW6===') should decode cleanly to the same key as 'MZXW6'
    expect(isValidBase32('MZXW6===')).toBe(true);
    const paddedCode = await generateTOTP('MZXW6===', 59 * 1000);
    const unpaddedCode = await generateTOTP('MZXW6', 59 * 1000);
    expect(paddedCode).toMatch(/^\d{6}$/);
    expect(paddedCode).toBe(unpaddedCode);
  });

  it('rejects invalid base32 characters', () => {
    expect(isValidBase32('INVALID!@#$')).toBe(false);
    expect(isValidBase32('JBSWY3DPEHPK3PXP')).toBe(true);
    expect(isValidBase32('ABC0189')).toBe(false);
    expect(isValidBase32('AB=CD')).toBe(false);
    expect(isValidBase32('A')).toBe(false);
    expect(isValidBase32('A======')).toBe(false);
    expect(isValidBase32('')).toBe(false);
    expect(isValidBase32('   ')).toBe(false);
  });

  it('calculates remaining seconds in 30-second window and boundaries', () => {
    expect(getRemainingSeconds(30, 0)).toBe(30);
    expect(getRemainingSeconds(30, 25000)).toBe(5);
    expect(getRemainingSeconds(30, 29000)).toBe(1);
    expect(getRemainingSeconds(30, 29999)).toBe(1);
    expect(getRemainingSeconds(30, 30000)).toBe(30);
    expect(getRemainingSeconds(30, 59999)).toBe(1);
    expect(getRemainingSeconds(30, 60000)).toBe(30);
    expect(getRemainingSeconds(60, 45000)).toBe(15);
  });

  it('rotates TOTP code across 30-second window boundaries', async () => {
    const endOfWindow0 = await generateTOTP(rfcBase32Secret, 29999);
    const startOfWindow1 = await generateTOTP(rfcBase32Secret, 30000);
    const endOfWindow1 = await generateTOTP(rfcBase32Secret, 59999);
    const startOfWindow2 = await generateTOTP(rfcBase32Secret, 60000);

    expect(startOfWindow1).toBe('287082');
    expect(endOfWindow1).toBe('287082');
    expect(endOfWindow0).not.toBe(startOfWindow1);
    expect(startOfWindow2).not.toBe(endOfWindow1);
  });

  it('calculates remaining seconds using default values', () => {
    const now = 25000;
    vi.spyOn(Date, 'now').mockReturnValue(now);
    expect(getRemainingSeconds()).toBe(5);
    vi.restoreAllMocks();
  });

  it('generates expected TOTP codes across multiple RFC 6238 test vectors', async () => {
    // Test vector: Time = 1111111109 -> 081804 (6-digit)
    const code1 = await generateTOTP(rfcBase32Secret, 1111111109 * 1000);
    expect(code1).toBe('081804');

    // Test vector: Time = 1234567890 -> 005924 (6-digit, verifies leading zero formatting)
    const code2 = await generateTOTP(rfcBase32Secret, 1234567890 * 1000);
    expect(code2).toBe('005924');

    // Test vector: Time = 2000000000 -> 279037 (6-digit)
    const code3 = await generateTOTP(rfcBase32Secret, 2000000000 * 1000);
    expect(code3).toBe('279037');

    // Test vector: Time = 20000000000 -> 353130 (6-digit)
    const code4 = await generateTOTP(rfcBase32Secret, 20000000000 * 1000);
    expect(code4).toBe('353130');

    // Test vector: Time = 59, 8 digits -> 94287082
    const code8 = await generateTOTP(rfcBase32Secret, 59 * 1000, 30, 8);
    expect(code8).toBe('94287082');
  });

  it('generates TOTP using default timestamp (Date.now)', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(59 * 1000);
    const code = await generateTOTP(rfcBase32Secret);
    expect(code).toBe('287082');
    vi.restoreAllMocks();
  });

  it('throws an error when provided an invalid base32 secret', async () => {
    await expect(generateTOTP('INVALID!@#$')).rejects.toThrow(/invalid base32/i);
    await expect(generateTOTP('')).rejects.toThrow(/invalid base32/i);
    await expect(generateTOTP('A')).rejects.toThrow(/invalid base32/i);
    await expect(generateTOTP('A======')).rejects.toThrow(/invalid base32/i);
  });

  it('guards against non-finite timestamp, period, and digits', async () => {
    await expect(generateTOTP(rfcBase32Secret, Number.NaN)).rejects.toThrow(/invalid timestamp/i);
    await expect(generateTOTP(rfcBase32Secret, Number.POSITIVE_INFINITY)).rejects.toThrow(/invalid timestamp/i);
    expect(() => getRemainingSeconds(30, Number.NaN)).toThrow(/invalid timestamp/i);

    // Non-finite period/digits fall back cleanly to defaults (30s, 6 digits)
    expect(getRemainingSeconds(Number.NaN, 25000)).toBe(5);
    expect(getRemainingSeconds(Number.POSITIVE_INFINITY, 25000)).toBe(5);
    const code = await generateTOTP(rfcBase32Secret, 59 * 1000, Number.POSITIVE_INFINITY, Number.NaN);
    expect(code).toBe('287082');
  });
});
