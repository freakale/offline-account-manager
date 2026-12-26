import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { parseVaultFile, exportVaultToFile } from '../src/services/exportImport';
import { encryptVault, decryptVault, createEmptyVault } from '../src/services/crypto';
import { EncryptedEnvelope } from '../src/types/vault';

function readBlobAsText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'));
    reader.readAsText(blob);
  });
}

describe('Export/Import Service', () => {
  const validEnvelope: EncryptedEnvelope = {
    format: 'offline-account-manager-vault',
    version: 1,
    kdf: { algorithm: 'PBKDF2', hash: 'SHA-256', iterations: 200000, salt: 'abc' },
    encryption: { algorithm: 'AES-GCM', iv: 'def', tagLength: 128 },
    ciphertext: 'ghi',
  };

  describe('parseVaultFile', () => {
    it('parses valid vault file content', () => {
      const validJson = JSON.stringify(validEnvelope);
      const parsed = parseVaultFile(validJson);
      expect(parsed.format).toBe('offline-account-manager-vault');
      expect(parsed.version).toBe(1);
      expect(parsed.kdf).toEqual(validEnvelope.kdf);
      expect(parsed.encryption).toEqual(validEnvelope.encryption);
      expect(parsed.ciphertext).toBe('ghi');
    });

    it('strips unexpected extra properties from parsed envelope', () => {
      const withExtra = JSON.stringify({
        ...validEnvelope,
        plaintextPassword: 'should-not-be-included',
        extraField: 123,
      });
      const parsed = parseVaultFile(withExtra) as unknown as Record<string, unknown>;
      expect(parsed.plaintextPassword).toBeUndefined();
      expect(parsed.extraField).toBeUndefined();
      expect(parsed.ciphertext).toBe('ghi');
    });

    it('throws on invalid or unrecognized file format', () => {
      expect(() => parseVaultFile('{"random": "data"}')).toThrow('Invalid vault file format');
      expect(() => parseVaultFile('corrupted json')).toThrow();
    });

    it('throws on empty or whitespace-only content', () => {
      expect(() => parseVaultFile('')).toThrow();
      expect(() => parseVaultFile('   \n\t  ')).toThrow();
    });

    it('throws on non-object JSON payloads', () => {
      expect(() => parseVaultFile('null')).toThrow('Invalid vault file format');
      expect(() => parseVaultFile('[]')).toThrow('Invalid vault file format');
      expect(() => parseVaultFile('"hello"')).toThrow('Invalid vault file format');
      expect(() => parseVaultFile('123')).toThrow('Invalid vault file format');
    });

    it('rejects unsupported or invalid version', () => {
      expect(() => parseVaultFile(JSON.stringify({ ...validEnvelope, version: 2 }))).toThrow();
      expect(() => parseVaultFile(JSON.stringify({ ...validEnvelope, version: 0 }))).toThrow();
      expect(() => parseVaultFile(JSON.stringify({ ...validEnvelope, version: '1' }))).toThrow();
    });

    it('rejects invalid or missing kdf fields', () => {
      expect(() => parseVaultFile(JSON.stringify({ ...validEnvelope, kdf: undefined }))).toThrow();
      expect(() =>
        parseVaultFile(
          JSON.stringify({ ...validEnvelope, kdf: { ...validEnvelope.kdf, algorithm: 'scrypt' } })
        )
      ).toThrow();
      expect(() =>
        parseVaultFile(
          JSON.stringify({ ...validEnvelope, kdf: { ...validEnvelope.kdf, hash: 'SHA-512' } })
        )
      ).toThrow();
      expect(() =>
        parseVaultFile(
          JSON.stringify({ ...validEnvelope, kdf: { ...validEnvelope.kdf, iterations: 100 } })
        )
      ).toThrow();
      expect(() =>
        parseVaultFile(
          JSON.stringify({ ...validEnvelope, kdf: { ...validEnvelope.kdf, iterations: 5000000 } })
        )
      ).toThrow();
      expect(() =>
        parseVaultFile(
          JSON.stringify({ ...validEnvelope, kdf: { ...validEnvelope.kdf, salt: '' } })
        )
      ).toThrow();
    });

    it('rejects invalid or missing encryption fields', () => {
      expect(() =>
        parseVaultFile(JSON.stringify({ ...validEnvelope, encryption: undefined }))
      ).toThrow();
      expect(() =>
        parseVaultFile(
          JSON.stringify({
            ...validEnvelope,
            encryption: { ...validEnvelope.encryption, algorithm: 'AES-CBC' },
          })
        )
      ).toThrow();
      expect(() =>
        parseVaultFile(
          JSON.stringify({ ...validEnvelope, encryption: { ...validEnvelope.encryption, iv: '' } })
        )
      ).toThrow();
      expect(() =>
        parseVaultFile(
          JSON.stringify({
            ...validEnvelope,
            encryption: { ...validEnvelope.encryption, tagLength: 64 },
          })
        )
      ).toThrow();
    });

    it('rejects missing or empty ciphertext', () => {
      expect(() =>
        parseVaultFile(JSON.stringify({ ...validEnvelope, ciphertext: '' }))
      ).toThrow();
      expect(() =>
        parseVaultFile(JSON.stringify({ ...validEnvelope, ciphertext: undefined }))
      ).toThrow();
      expect(() =>
        parseVaultFile(JSON.stringify({ ...validEnvelope, ciphertext: 12345 }))
      ).toThrow();
    });

    it('rejects whitespace-only or invalid Base64 salt, iv, and ciphertext', () => {
      expect(() =>
        parseVaultFile(JSON.stringify({ ...validEnvelope, kdf: { ...validEnvelope.kdf, salt: '   ' } }))
      ).toThrow();
      expect(() =>
        parseVaultFile(
          JSON.stringify({ ...validEnvelope, kdf: { ...validEnvelope.kdf, salt: 'bad!base64!' } })
        )
      ).toThrow();
      expect(() =>
        parseVaultFile(
          JSON.stringify({ ...validEnvelope, encryption: { ...validEnvelope.encryption, iv: '   ' } })
        )
      ).toThrow();
      expect(() =>
        parseVaultFile(
          JSON.stringify({
            ...validEnvelope,
            encryption: { ...validEnvelope.encryption, iv: 'bad!iv!' },
          })
        )
      ).toThrow();
      expect(() =>
        parseVaultFile(JSON.stringify({ ...validEnvelope, ciphertext: '   ' }))
      ).toThrow();
      expect(() =>
        parseVaultFile(JSON.stringify({ ...validEnvelope, ciphertext: 'not*base64' }))
      ).toThrow();
    });

    it('round-trips with encryptVault and decryptVault', async () => {
      const vault = createEmptyVault();
      vault.emails.push('user@example.com');
      const encrypted = await encryptVault(vault, 'StrongMasterPass#1');
      const serialized = JSON.stringify(encrypted);
      const parsed = parseVaultFile(serialized);
      const decrypted = await decryptVault(parsed, 'StrongMasterPass#1');
      expect(decrypted.emails).toEqual(['user@example.com']);
    });
  });

  describe('exportVaultToFile', () => {
    let originalCreateObjectURL: typeof URL.createObjectURL;
    let originalRevokeObjectURL: typeof URL.revokeObjectURL;

    beforeEach(() => {
      vi.useFakeTimers();
      originalCreateObjectURL = URL.createObjectURL;
      originalRevokeObjectURL = URL.revokeObjectURL;
      URL.createObjectURL = vi.fn(() => 'blob:mock-vault-url');
      URL.revokeObjectURL = vi.fn();
    });

    afterEach(() => {
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('triggers file download with default filename and cleans up', async () => {
      const createdAnchors: HTMLAnchorElement[] = [];
      const origCreateElement = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
        const el = origCreateElement(tagName);
        if (tagName.toLowerCase() === 'a') {
          vi.spyOn(el, 'click').mockImplementation(() => {});
          createdAnchors.push(el as HTMLAnchorElement);
        }
        return el;
      });

      exportVaultToFile(validEnvelope);

      expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
      const blobArg = (URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls[0][0] as Blob;
      expect(blobArg).toBeInstanceOf(Blob);
      expect(blobArg.type).toBe('application/json');

      expect(createdAnchors).toHaveLength(1);
      const anchor = createdAnchors[0];
      expect(anchor.href).toBe('blob:mock-vault-url');
      expect(anchor.download).toMatch(/^vault-backup-\d{4}-\d{2}-\d{2}\.json$/);
      expect(anchor.click).toHaveBeenCalledTimes(1);
      expect(document.body.contains(anchor)).toBe(false);

      vi.runAllTimers();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-vault-url');

      vi.useRealTimers();
      const blobText = await readBlobAsText(blobArg);
      expect(JSON.parse(blobText)).toEqual(validEnvelope);
    });

    it('uses custom filename when provided and strips extra properties', async () => {
      const createdAnchors: HTMLAnchorElement[] = [];
      const origCreateElement = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
        const el = origCreateElement(tagName);
        if (tagName.toLowerCase() === 'a') {
          vi.spyOn(el, 'click').mockImplementation(() => {});
          createdAnchors.push(el as HTMLAnchorElement);
        }
        return el;
      });

      const dirtyEnvelope = {
        ...validEnvelope,
        secretPlaintext: 'must-not-export',
      } as unknown as EncryptedEnvelope;

      exportVaultToFile(dirtyEnvelope, 'my-custom-vault.json');

      const blobArg = (URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls[0][0] as Blob;
      expect(createdAnchors[0].download).toBe('my-custom-vault.json');

      vi.useRealTimers();
      const exported = JSON.parse(await readBlobAsText(blobArg));
      expect(exported).toEqual(validEnvelope);
      expect(exported.secretPlaintext).toBeUndefined();
    });
  });
});
