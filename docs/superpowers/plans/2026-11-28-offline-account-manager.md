# Offline Account Manager Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** iPhoneおよびMacで動作し、パスキー登録状況・TOTP・パスワード・クレジットカード・銀行口座を完全オフラインかつ強固なAES-256-GCM暗号化で一元管理するPWAWebアプリケーションを構築する。

**Architecture:** ブラウザ標準のWeb Crypto API（PBKDF2 + AES-GCM 256bit）を用いたクライアント完結の暗号化エンジンを中心に構築。平文データはメモリ（React状態）のみに保持し、暗号文のみをIndexedDBに永続化してPWAとしての即時起動性を確保。エクスポート機能により単一の暗号化ファイル（`vault.enc`）として出力し、AirDropやiCloud Drive経由でのマルチデバイス移行を実現する。

**Architecture Diagram:**

```mermaid
graph TD
    subgraph UI ["UI Layer (React + Tailwind CSS)"]
        Navbar[Navigation & Global Search]
        UnlockView[Unlock & Setup Screen]
        AccView[Accounts & Passkeys View]
        CardView[Credit Cards View]
        BankView[Bank Accounts View]
        EmailView[Email Pool View]
    end

    subgraph State ["Vault State Machine"]
        VaultState[Decrypted Memory State]
        AutoLock[Inactivity & Grace Timer]
    end

    subgraph Core ["Security & Utility Core"]
        CryptoEngine[Web Crypto API: AES-GCM + PBKDF2]
        TOTPEngine[RFC 6238 TOTP Generator]
    end

    subgraph Storage ["Storage & Portability"]
        IDBStorage[IndexedDB: Ciphertext Envelope Only]
        FileIO[Encrypted File Import / Export (.enc)]
    end

    UnlockView -->|Master Password| CryptoEngine
    CryptoEngine -->|Decrypts| IDBStorage
    CryptoEngine -->|Populates| VaultState
    VaultState --> AccView & CardView & BankView & EmailView
    VaultState -->|Encrypts on change| CryptoEngine
    CryptoEngine -->|Saves Ciphertext| IDBStorage
    CryptoEngine <--> FileIO
    AutoLock -->|Purges memory| VaultState
```

**Tech Stack:**
- React 18 / 19, TypeScript, Vite, Tailwind CSS
- Web Crypto API (`window.crypto.subtle`)
- Vitest for unit & integration testing
- Lucide React for UI icons
- `vite-plugin-pwa` for Service Worker offline caching and manifest

**Spec:** [docs/superpowers/specs/2026-11-28-offline-account-manager-design.md](file:///Users/d_yama/projects/emacpa/docs/superpowers/specs/2026-11-28-offline-account-manager-design.md)

## Global Constraints

- **完全オフライン動作**: 外部サーバーへの通信（APIコール、外部スクリプト、CDNフォント、トラッキング）を一切行わない。
- **ゼロ平文永続化**: 平文データおよびマスターパスワードをLocalStorage、SessionStorage、Cookie等に永続化しない（IndexedDBには暗号化されたCiphertextのみを保存）。
- **暗号化仕様**: AES-GCM 256bit, PBKDF2 with SHA-256, 200,000 iterations, 16バイトSalt, 12バイトIV。
- **レスポンシブ対応**: iPhone（390px幅〜）でのタッチ操作およびMac（デスクトップ）でのマルチカラム表示に完全対応。
- **テスト駆動開発 (TDD)**: 暗号化、TOTP生成、ストレージ、データ検証ロジックは必ずテスト先行で実装する。

## Review Focus

1. **不正なマスターパスワードでの復号試行**: 誤ったパスワードが入力された際、未定義エラーやクラッシュにならず、安全に「パスワードが一致しません」として拒絶されること。
2. **破損または改ざんされた暗号文ファイルの読み込み**: 改ざんされたIVや不正なBase64文字列を読み込んだ際に、アプリが白画面にならず、適切なエラーハンドリングを行うこと。
3. **TOTPの計算精度と境界値**: 不正なBase32シークレット（小文字・スペース・不正文字混入）への耐性、および30秒周期の境界（タイムステップ）で正しい6桁数値を計算すること。
4. **モバイルアプリ切り替え時のロック誤動作**: iPhoneで他アプリに切り替えて1分以内に戻った際、入力中のフォームが破棄されず継続できること。
5. **暗号化ファイルのマルチデバイスインポート時の上書き安全性**: インポート前に直前のローカルデータが安全にバックアップ退避され、誤って空のデータで既存の金庫を消去しないこと。

---

### Task 1: Project Scaffolding & Test Environment

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `tsconfig.node.json`, `tailwind.config.js`, `postcss.config.js`, `index.html`, `src/index.css`, `src/main.tsx`, `src/App.tsx`
- Test: `tests/setup.test.ts`

**Interfaces:**
- Produces: 動作するReact + TypeScript + Tailwind CSS開発環境およびVitestテストランナー

- [ ] **Step 1: Write initial test to verify Vitest setup**

```typescript
// tests/setup.test.ts
import { describe, it, expect } from 'vitest';

describe('Project Setup Verification', () => {
  it('should run tests correctly with vitest and DOM support', () => {
    expect(true).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails (before setup)**

Run: `npx vitest run tests/setup.test.ts`
Expected: FAIL (no vitest installed)

- [ ] **Step 3: Initialize Vite React TypeScript project, Tailwind CSS, Lucide, Vitest**

Configure `package.json`, `vite.config.ts` (with `@vitejs/plugin-react` and `vitest/config`), `tailwind.config.js`, `postcss.config.js`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test` or `npx vitest run`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add .
git commit -m "chore: scaffold project with React, TypeScript, Tailwind, and Vitest"
```

---

### Task 2: Data Schema & Web Crypto Encryption Engine

**Files:**
- Create: `src/types/vault.ts`, `src/services/crypto.ts`
- Test: `tests/crypto.test.ts`

**Interfaces:**
- Produces:
  - `VaultData`, `AccountEntry`, `CreditCardEntry`, `BankAccountEntry`, `EncryptedEnvelope` types
  - `encryptVault(data: VaultData, password: string): Promise<EncryptedEnvelope>`
  - `decryptVault(envelope: EncryptedEnvelope, password: string): Promise<VaultData>`
  - `createEmptyVault(): VaultData`

- [ ] **Step 1: Write failing tests for AES-256-GCM + PBKDF2 encryption/decryption and error cases**

```typescript
// tests/crypto.test.ts
import { describe, it, expect } from 'vitest';
import { encryptVault, decryptVault, createEmptyVault } from '../src/services/crypto';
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
    updatedAt: new Date().toISOString()
  });

  it('should encrypt and decrypt vault data with correct master password', async () => {
    const password = 'CorrectMasterPassword#2026';
    const envelope = await encryptVault(sampleVault, password);
    expect(envelope.format).toBe('offline-account-manager-vault');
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
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/crypto.test.ts`
Expected: FAIL (modules not found)

- [ ] **Step 3: Implement `src/types/vault.ts` and `src/services/crypto.ts`**

Implement key derivation via `crypto.subtle.deriveKey` (PBKDF2 with SHA-256, 200,000 iterations), AES-GCM encryption/decryption (256-bit key, 12-byte random IV, 16-byte random Salt), Base64 encoding/decoding utilities.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/crypto.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/types/vault.ts src/services/crypto.ts tests/crypto.test.ts
git commit -m "feat: implement data types and Web Crypto AES-GCM engine"
```

---

### Task 3: RFC 6238 Client-Side TOTP Generator

**Files:**
- Create: `src/services/totp.ts`
- Test: `tests/totp.test.ts`

**Interfaces:**
- Produces:
  - `generateTOTP(secret: string, timestamp?: number, period?: number, digits?: number): Promise<string>`
  - `getRemainingSeconds(period?: number, timestamp?: number): number`
  - `isValidBase32(secret: string): boolean`

- [ ] **Step 1: Write failing tests for RFC 6238 TOTP computation using RFC test vectors**

```typescript
// tests/totp.test.ts
import { describe, it, expect } from 'vitest';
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

  it('handles spaces and lowercase in Base32 secret', async () => {
    const formattedSecret = ' gezd gnbv gy3t qojq gezd gnbv gy3t qojq ';
    const code = await generateTOTP(formattedSecret, 59 * 1000);
    expect(code).toBe('287082');
  });

  it('rejects invalid base32 characters', () => {
    expect(isValidBase32('INVALID!@#$')).toBe(false);
    expect(isValidBase32('JBSWY3DPEHPK3PXP')).toBe(true);
  });

  it('calculates remaining seconds in 30-second window', () => {
    expect(getRemainingSeconds(30, 25000)).toBe(5);
    expect(getRemainingSeconds(30, 30000)).toBe(30);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/totp.test.ts`
Expected: FAIL (modules not found)

- [ ] **Step 3: Implement `src/services/totp.ts`**

Implement Base32 decoder, HMAC-SHA1 using Web Crypto `crypto.subtle.sign`, dynamic truncation, 6-digit zero padding, and countdown calculation.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/totp.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/services/totp.ts tests/totp.test.ts
git commit -m "feat: implement client-side RFC 6238 TOTP generator"
```

---

### Task 4: IndexedDB Storage & Encrypted File Import/Export

**Files:**
- Create: `src/services/storage.ts`, `src/services/exportImport.ts`
- Test: `tests/storage.test.ts`, `tests/exportImport.test.ts`

**Interfaces:**
- Produces:
  - `saveEncryptedVault(envelope: EncryptedEnvelope): Promise<void>`
  - `loadEncryptedVault(): Promise<EncryptedEnvelope | null>`
  - `clearEncryptedVault(): Promise<void>`
  - `exportVaultToFile(envelope: EncryptedEnvelope, filename?: string): void`
  - `parseVaultFile(fileContent: string): EncryptedEnvelope`
  - `createSafetyBackup(envelope: EncryptedEnvelope): Promise<void>`

- [ ] **Step 1: Write failing tests for IndexedDB envelope persistence and file parser**

```typescript
// tests/exportImport.test.ts
import { describe, it, expect } from 'vitest';
import { parseVaultFile } from '../src/services/exportImport';

describe('Export/Import Service', () => {
  it('parses valid vault file content', () => {
    const validJson = JSON.stringify({
      format: 'offline-account-manager-vault',
      version: 1,
      kdf: { algorithm: 'PBKDF2', hash: 'SHA-256', iterations: 200000, salt: 'abc' },
      encryption: { algorithm: 'AES-GCM', iv: 'def', tagLength: 128 },
      ciphertext: 'ghi'
    });
    const parsed = parseVaultFile(validJson);
    expect(parsed.format).toBe('offline-account-manager-vault');
    expect(parsed.ciphertext).toBe('ghi');
  });

  it('throws on invalid or unrecognized file format', () => {
    expect(() => parseVaultFile('{"random": "data"}')).toThrow('Invalid vault file format');
    expect(() => parseVaultFile('corrupted json')).toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/exportImport.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement `src/services/storage.ts` and `src/services/exportImport.ts`**

Implement IndexedDB wrapper using browser native `indexedDB`, safety backup slots (`vault_backup`), Blob/URL download trigger for iOS & desktop, JSON file parsing with schema validation.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/exportImport.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/services/storage.ts src/services/exportImport.ts tests/exportImport.test.ts
git commit -m "feat: implement IndexedDB ciphertext storage and file import/export"
```

---

### Task 5: Auth & Vault State Machine (Lock/Unlock, Inactivity & Background Grace Period)

**Files:**
- Create: `src/context/VaultContext.tsx`, `src/components/UnlockScreen.tsx`
- Test: `tests/vaultContext.test.tsx`

**Interfaces:**
- Produces:
  - `VaultContext` providing: `isLocked: boolean`, `vault: VaultData | null`, `unlock(password): Promise<boolean>`, `lock(): void`, `updateVault(updater): Promise<void>`, `setupNewVault(password): Promise<void>`, `importVault(envelope, password): Promise<boolean>`
  - Auto-lock timer: 5 minutes idle timeout
  - Background grace period: 1.5 minutes on `visibilitychange: hidden`

- [ ] **Step 1: Write test for VaultContext state transitions and lock/unlock**

```typescript
// tests/vaultContext.test.tsx
import { describe, it, expect, vi } from 'vitest';
// test locking, unlocking, and memory purge
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/vaultContext.test.tsx`
Expected: FAIL

- [ ] **Step 3: Implement `src/context/VaultContext.tsx` and `src/components/UnlockScreen.tsx`**

Implement state machine with master password verification, memory cleanup on lock, event listeners for idle tracking and `visibilitychange` with grace period, and responsive Unlock UI.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/vaultContext.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/context/VaultContext.tsx src/components/UnlockScreen.tsx
git commit -m "feat: implement vault state machine, auto-lock, and unlock screen"
```

---

### Task 6: Accounts & Passkey Tracking UI with TOTP Display

**Files:**
- Create:
  - `src/components/AccountList.tsx`
  - `src/components/AccountCard.tsx`
  - `src/components/AccountModal.tsx`
  - `src/components/TotpBadge.tsx`
  - `src/components/PasswordGenerator.tsx`

**Interfaces:**
- Consumes: `VaultContext` (`vault.accounts`, `updateVault`)
- Produces:
  - Account cards displaying service name, email, passkey badge (`[Apple]`, `[Google]`, `[Local]`, `[未設定]`), live TOTP code with 30s countdown wheel
  - Modal for adding/editing account:
    - Service name, Category, URL, Email, User ID, Password (with generator & mask/unmask)
    - Passkey settings (enabled, storage location, login note for other OS)
    - TOTP secret input with instant preview
    - Security Questions & Answers (dynamic list)
    - Linked Credit Card / Bank Account dropdowns

- [ ] **Step 1: Write component tests for AccountCard and Passkey badge rendering**

```typescript
// tests/accountCard.test.tsx
import { describe, it, expect } from 'vitest';
// test passkey badge rendering and copy button actions
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/accountCard.test.tsx`
Expected: FAIL

- [ ] **Step 3: Implement Account management components and password generator**

Build responsive UI with Tailwind CSS, Lucide icons, copy to clipboard with 2-second visual feedback, security question list editor, and passkey guidance notes.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/accountCard.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/Account*.tsx src/components/TotpBadge.tsx src/components/PasswordGenerator.tsx
git commit -m "feat: implement account management UI with passkey tracking and live TOTP"
```

---

### Task 7: Credit Cards & Bank Accounts with Service Cross-Linking

**Files:**
- Create:
  - `src/components/CreditCardList.tsx`
  - `src/components/CreditCardModal.tsx`
  - `src/components/BankAccountList.tsx`
  - `src/components/BankAccountModal.tsx`

**Interfaces:**
- Consumes: `VaultContext` (`vault.creditCards`, `vault.bankAccounts`, `vault.accounts`)
- Produces:
  - Credit Card cards with masked number, expiry, CVV/PIN, and **auto-linked services reverse lookup** ("Registered in: Amazon, Netflix...")
  - Bank Account cards with branch name/code, account type, masked number, online banking credentials, security questions, and **auto-linked direct debit services**
  - Add/Edit modals for cards and banks

- [ ] **Step 1: Write unit test for reverse lookup helper (which accounts use card X or bank Y)**

```typescript
// tests/reverseLookup.test.ts
import { describe, it, expect } from 'vitest';
// test linking accounts to credit card and bank account
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/reverseLookup.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement reverse-lookup logic and CreditCard / BankAccount UI components**

Build clean card-style UI with quick mask/unmask, copy buttons, and list of registered accounts.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/reverseLookup.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/CreditCard*.tsx src/components/BankAccount*.tsx tests/reverseLookup.test.ts
git commit -m "feat: implement credit card and bank account UI with cross-linking"
```

---

### Task 8: Global Search, Email Pool, Settings & PWA Offline Configuration

**Files:**
- Create:
  - `src/components/Navbar.tsx`
  - `src/components/EmailPoolList.tsx`
  - `src/components/SettingsModal.tsx`
  - `src/sw.ts` (or `vite-plugin-pwa` config)
  - `public/manifest.json`, `public/icon.svg`
- Modify: `src/App.tsx`, `vite.config.ts`

**Interfaces:**
- Produces:
  - Top navigation bar with instant global search (filtering accounts, cards, banks, emails)
  - Email Pool view: see all owned emails and every service registered under each
  - Settings modal: Export encrypted file (`.enc`), Import file with safety backup, Change master password, Clear vault
  - PWA Service Worker caching all static assets for 100% offline startup on iPhone & Mac

- [ ] **Step 1: Write test for global search filter logic**

```typescript
// tests/search.test.ts
import { describe, it, expect } from 'vitest';
// test search matches across serviceName, email, category, passkeyLocation, cardLabel
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/search.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement Navbar, EmailPoolList, SettingsModal, integrate in App.tsx, and configure PWA**

Connect all views into `App.tsx` with tab switching, wire up search filter state, implement file download/upload handlers, and configure `vite-plugin-pwa`.

- [ ] **Step 4: Run all tests and build verification**

Run: `npm test && npm run build`
Expected: All tests PASS, build succeeds with offline PWA bundle

- [ ] **Step 5: Commit**

```bash
git add src/ public/ vite.config.ts tests/search.test.ts
git commit -m "feat: complete global search, email pool, settings, and offline PWA config"
```
