import { describe, it, expect } from 'vitest';
import { encryptVault, decryptVault, createEmptyVault, VaultCryptoError } from '../src/services/crypto';
import { VaultData } from '../src/types/vault';

describe('Crypto Service', () => {
  const sampleVault: VaultData = createEmptyVault();
  sampleVault.accounts.push({
    id: 'test-1',
    serviceName: 'Amazon',
    category: 'Shopping',
    email: 'test@example.com',
    authType: 'password',
    password: 'SuperSecretPassword123!',
    updatedAt: new Date().toISOString(),
  });

  it('should encrypt and decrypt vault data with correct master password', async () => {
    const password = 'CorrectMasterPassword#2026';
    const envelope = await encryptVault(sampleVault, password);
    expect(envelope.format).toBe('offline-account-manager-vault');
    expect(envelope.version).toBe(1);
    expect(envelope.kdf.algorithm).toBe('PBKDF2');
    expect(envelope.kdf.hash).toBe('SHA-256');
    expect(envelope.kdf.iterations).toBe(200000);
    expect(envelope.encryption.algorithm).toBe('AES-GCM');
    expect(envelope.encryption.tagLength).toBe(128);
    expect(envelope.ciphertext).toBeTypeOf('string');

    const decrypted = await decryptVault(envelope, password);
    expect(decrypted.accounts[0].serviceName).toBe('Amazon');
    expect(decrypted.accounts[0].password).toBe('SuperSecretPassword123!');
  });

  it('should fail to decrypt with incorrect master password', async () => {
    const envelope = await encryptVault(sampleVault, 'PasswordA');
    await expect(decryptVault(envelope, 'PasswordB')).rejects.toThrow();
  });

  it('should reject tampered ciphertext', async () => {
    const envelope = await encryptVault(sampleVault, 'PasswordA');
    envelope.ciphertext = envelope.ciphertext.substring(0, envelope.ciphertext.length - 4) + 'AAAA';
    await expect(decryptVault(envelope, 'PasswordA')).rejects.toThrow();
  });

  it('should reject tampered IV', async () => {
    const envelope = await encryptVault(sampleVault, 'PasswordA');
    envelope.encryption.iv = btoa('invalidlengthiv');
    await expect(decryptVault(envelope, 'PasswordA')).rejects.toThrow();
  });

  it('should reject invalid envelope format', async () => {
    const envelope = await encryptVault(sampleVault, 'PasswordA');
    const invalidEnvelope = { ...envelope, format: 'unknown-format' as any };
    await expect(decryptVault(invalidEnvelope, 'PasswordA')).rejects.toThrow();
  });

  it('should preserve unicode and complex vault structures', async () => {
    const complexVault: VaultData = {
      version: 1,
      lastUpdated: new Date().toISOString(),
      emails: ['user@example.com', 'tanaka@domain.jp'],
      accounts: [
        {
          id: 'acc-1',
          serviceName: '楽天市場 🛒',
          category: 'ショッピング',
          email: 'tanaka@domain.jp',
          authType: 'passkey',
          passkeyDetails: {
            enabled: true,
            storageLocation: 'apple',
            locationNote: 'iPhoneのFace IDで登録',
            otherDeviceLoginNote: 'Mac SafariからTouch IDで認証',
          },
          totpSecret: 'JBSWY3DPEHPK3PXP',
          backupCodes: '123456\n789012',
          securityQuestions: [
            { question: '最初のペットの名前は？', answer: 'ポチ' },
          ],
          updatedAt: new Date().toISOString(),
        },
      ],
      creditCards: [
        {
          id: 'cc-1',
          label: '三井住友ゴールド(NL)',
          cardholder: 'TARO TANAKA',
          cardNumber: '4980123456789012',
          expireMonth: '12',
          expireYear: '28',
          cvv: '999',
          updatedAt: new Date().toISOString(),
        },
      ],
      bankAccounts: [
        {
          id: 'bank-1',
          bankName: '三菱UFJ銀行',
          branchName: '渋谷支店',
          branchCode: '123',
          accountType: 'ordinary',
          accountNumber: '1234567',
          accountHolder: 'タナカ タロウ',
          onlineBanking: {
            loginId: 'user123',
            loginPassword: 'bankingPassword!#$',
          },
          updatedAt: new Date().toISOString(),
        },
      ],
      secureNotes: [
        {
          id: 'note-1',
          title: 'Wi-Fi 暗号キー',
          content: 'SSID: MyHome-5G\nPASS: superSecretWifiKey99',
          updatedAt: new Date().toISOString(),
        },
      ],
    };

    const password = '日本語マスターパスワード★2026';
    const envelope = await encryptVault(complexVault, password);
    const decrypted = await decryptVault(envelope, password);

    expect(decrypted).toEqual(complexVault);
  });

  it('should reject unsupported envelope version', async () => {
    const envelope = await encryptVault(sampleVault, 'PasswordA');
    const futureEnvelope = { ...envelope, version: 2 };
    await expect(decryptVault(futureEnvelope, 'PasswordA')).rejects.toThrow('Unsupported envelope version: 2');

    const invalidTypeEnvelope = { ...envelope, version: '1' as any };
    await expect(decryptVault(invalidTypeEnvelope, 'PasswordA')).rejects.toThrow('Unsupported envelope version: 1');
  });

  it('should reject PBKDF2 iterations out of bounds', async () => {
    const envelope = await encryptVault(sampleVault, 'PasswordA');

    const tooFew = { ...envelope, kdf: { ...envelope.kdf, iterations: 9999 } };
    await expect(decryptVault(tooFew, 'PasswordA')).rejects.toThrow(/Invalid PBKDF2 iterations/);

    const tooMany = { ...envelope, kdf: { ...envelope.kdf, iterations: 2000001 } };
    await expect(decryptVault(tooMany, 'PasswordA')).rejects.toThrow(/Invalid PBKDF2 iterations/);
  });

  it('should reject tagLength other than 128', async () => {
    const envelope = await encryptVault(sampleVault, 'PasswordA');
    const invalidTag = {
      ...envelope,
      encryption: { ...envelope.encryption, tagLength: 96 },
    };
    await expect(decryptVault(invalidTag, 'PasswordA')).rejects.toThrow(/Unsupported tagLength/);
  });

  it('should defensively guarantee array properties when decrypting incomplete vault data', async () => {
    const incompleteVault = {
      version: 1,
      lastUpdated: new Date().toISOString(),
    } as VaultData;

    const envelope = await encryptVault(incompleteVault, 'PasswordA');
    const decrypted = await decryptVault(envelope, 'PasswordA');

    expect(decrypted.version).toBe(1);
    expect(Array.isArray(decrypted.emails)).toBe(true);
    expect(Array.isArray(decrypted.accounts)).toBe(true);
    expect(Array.isArray(decrypted.creditCards)).toBe(true);
    expect(Array.isArray(decrypted.bankAccounts)).toBe(true);
    expect(Array.isArray(decrypted.secureNotes)).toBe(true);
  });

  it('should create an empty vault with valid initial fields', () => {
    const empty = createEmptyVault();
    expect(empty.version).toBe(1);
    expect(typeof empty.lastUpdated).toBe('string');
    expect(empty.emails).toEqual([]);
    expect(empty.accounts).toEqual([]);
    expect(empty.creditCards).toEqual([]);
    expect(empty.bankAccounts).toEqual([]);
    expect(empty.secureNotes).toEqual([]);
  });

  it('should reject unsupported kdf hash, non-integer iterations, and invalid or whitespace Base64 fields', async () => {
    const envelope = await encryptVault(sampleVault, 'PasswordA');

    await expect(
      decryptVault({ ...envelope, kdf: { ...envelope.kdf, hash: 'SHA-1' as any } }, 'PasswordA')
    ).rejects.toThrow(VaultCryptoError);

    await expect(
      decryptVault({ ...envelope, kdf: { ...envelope.kdf, iterations: Number.NaN } }, 'PasswordA')
    ).rejects.toThrow(/Invalid PBKDF2 iterations/);

    await expect(
      decryptVault({ ...envelope, kdf: { ...envelope.kdf, iterations: 10000.5 } }, 'PasswordA')
    ).rejects.toThrow(/Invalid PBKDF2 iterations/);

    await expect(
      decryptVault({ ...envelope, kdf: { ...envelope.kdf, salt: '   ' } }, 'PasswordA')
    ).rejects.toThrow(VaultCryptoError);

    await expect(
      decryptVault({ ...envelope, encryption: { ...envelope.encryption, iv: 'not!base64!' } }, 'PasswordA')
    ).rejects.toThrow(VaultCryptoError);

    await expect(
      decryptVault({ ...envelope, ciphertext: '!!!invalid!!!' }, 'PasswordA')
    ).rejects.toThrow(VaultCryptoError);
  });

  it('should distinguish INVALID_ENVELOPE from INVALID_PASSWORD_OR_CORRUPTED_DATA and reject decrypted arrays', async () => {
    const envelope = await encryptVault(sampleVault, 'PasswordA');

    try {
      await decryptVault(envelope, 'WrongPassword');
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(VaultCryptoError);
      expect((err as VaultCryptoError).code).toBe('INVALID_PASSWORD_OR_CORRUPTED_DATA');
    }

    try {
      await decryptVault({ ...envelope, ciphertext: 'not!base64!' }, 'PasswordA');
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(VaultCryptoError);
      expect((err as VaultCryptoError).code).toBe('INVALID_ENVELOPE');
    }

    const arrayEnvelope = await encryptVault([] as unknown as VaultData, 'PasswordA');
    await expect(decryptVault(arrayEnvelope, 'PasswordA')).rejects.toThrow(VaultCryptoError);
  });
});
