import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '../src/App';
import { clearEncryptedVault, saveEncryptedVault } from '../src/services/storage';
import { createEmptyVault, encryptVault } from '../src/services/crypto';
import { VaultContext, VaultContextValue } from '../src/context/VaultContext';
import { SettingsModal } from '../src/components/SettingsModal';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { VaultData } from '../src/types/vault';

function createMockVaultContext(vault: VaultData): VaultContextValue {
  return {
    isLocked: false,
    isLoading: false,
    hasVault: true,
    hasBackup: false,
    storageError: null,
    vault,
    unlock: vi.fn(async () => true),
    lock: vi.fn(),
    updateVault: vi.fn(async () => undefined),
    setupNewVault: vi.fn(async () => undefined),
    importVault: vi.fn(async () => true),
    restoreFromSafetyBackup: vi.fn(async () => true),
    changeMasterPassword: vi.fn(async () => true),
    exportCurrentVault: vi.fn(async () => undefined),
    resetVault: vi.fn(async () => undefined),
  };
}

describe('SettingsModal & Full App Integration', () => {
  beforeEach(async () => {
    await clearEncryptedVault();
  });

  it('SettingsModal exports vault, changes master password, and enforces two-step import comparison & stale-file clearing', async () => {
    const currentVault: VaultData = {
      version: 1,
      lastUpdated: '2026-12-10T10:00:00.000Z',
      emails: ['user@example.com'],
      accounts: [
        {
          id: 'acc-1',
          serviceName: 'Amazon.co.jp',
          category: 'ショッピング',
          email: 'user@example.com',
          authType: 'passkey',
          updatedAt: '2026-12-10T10:00:00.000Z',
        },
      ],
      creditCards: [],
      bankAccounts: [],
      secureNotes: [],
    };
    const ctx = createMockVaultContext(currentVault);
    const onClose = vi.fn();

    render(
      <VaultContext.Provider value={ctx}>
        <SettingsModal isOpen={true} onClose={onClose} />
      </VaultContext.Provider>
    );

    // Export vault
    fireEvent.click(screen.getByRole('button', { name: /暗号化ファイルをエクスポート/ }));
    await waitFor(() => {
      expect(ctx.exportCurrentVault).toHaveBeenCalledTimes(1);
    });

    // Change master password
    fireEvent.change(screen.getByLabelText(/現在のマスターパスワード/), {
      target: { value: 'OldMasterPass#1' },
    });
    fireEvent.change(screen.getByLabelText(/^新しいマスターパスワード$/), {
      target: { value: 'NewMasterPass#2' },
    });
    fireEvent.change(screen.getByLabelText(/新しいマスターパスワード（確認）/), {
      target: { value: 'NewMasterPass#2' },
    });
    fireEvent.click(screen.getByRole('button', { name: /マスターパスワードを変更/ }));

    await waitFor(() => {
      expect(ctx.changeMasterPassword).toHaveBeenCalledWith('OldMasterPass#1', 'NewMasterPass#2');
    });

    // Select valid empty vault file A
    const emptyVault = createEmptyVault();
    emptyVault.lastUpdated = '2026-12-01T00:00:00.000Z';
    const emptyEnvelope = await encryptVault(emptyVault, 'ImportPass#1');
    const validFile = new File([JSON.stringify(emptyEnvelope)], 'empty-backup.enc', {
      type: 'application/json',
    });
    if (!validFile.text) {
      Object.defineProperty(validFile, 'text', {
        value: async () => JSON.stringify(emptyEnvelope),
      });
    }

    const fileInput = screen.getByTestId('settings-import-file-input') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(screen.getByText('empty-backup.enc')).toBeInTheDocument();
    });

    // Select corrupted file B -> must clear file A's pendingImport!
    const corruptFile = new File(['{corrupt json'], 'corrupt.enc', { type: 'application/json' });
    if (!corruptFile.text) {
      Object.defineProperty(corruptFile, 'text', {
        value: async () => '{corrupt json',
      });
    }
    fireEvent.change(fileInput, { target: { files: [corruptFile] } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    expect(screen.queryByText('empty-backup.enc')).not.toBeInTheDocument();

    // Re-select empty file A, preview comparison, see empty warning, then confirm overwrite
    fireEvent.change(fileInput, { target: { files: [validFile] } });
    await waitFor(() => {
      expect(screen.getByText('empty-backup.enc')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText('インポートファイルのマスターパスワード'), {
      target: { value: 'ImportPass#1' },
    });
    fireEvent.click(screen.getByRole('button', { name: '内容を確認' }));

    await waitFor(() => {
      expect(screen.getByText(/インポート前後の比較/)).toBeInTheDocument();
      expect(screen.getByText(/空（0件）/)).toBeInTheDocument();
    });
    expect(ctx.importVault).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'この内容で上書きインポート' }));
    await waitFor(() => {
      expect(ctx.importVault).toHaveBeenCalledTimes(1);
    });
  });

  it('App global search matches passkey location and linked card labels without misleading empty-vault CTA', async () => {
    const seededVault: VaultData = {
      version: 1,
      lastUpdated: '2026-12-10T10:00:00.000Z',
      emails: ['shop@example.com'],
      creditCards: [
        {
          id: 'cc-1',
          label: '三井住友ゴールド(NL)',
          cardholder: 'TARO YAMADA',
          cardNumber: '4532123456789012',
          expireMonth: '11',
          expireYear: '28',
          cvv: '456',
          updatedAt: '2026-12-10T10:00:00.000Z',
        },
      ],
      bankAccounts: [],
      accounts: [
        {
          id: 'acc-1',
          serviceName: 'Amazon.co.jp',
          category: 'ショッピング',
          email: 'shop@example.com',
          authType: 'passkey',
          passkeyDetails: {
            enabled: true,
            storageLocation: 'apple',
            locationNote: 'iPhone Face ID',
          },
          linkedCreditCardId: 'cc-1',
          updatedAt: '2026-12-10T10:00:00.000Z',
        },
      ],
      secureNotes: [],
    };
    const envelope = await encryptVault(seededVault, 'MasterVaultPass#2026');
    await saveEncryptedVault(envelope);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'ロック解除' })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('マスターパスワード'), {
      target: { value: 'MasterVaultPass#2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'ロック解除' }));

    await waitFor(() => {
      expect(screen.getByText('Amazon.co.jp')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText(/全体検索/);

    // Match by passkey location ("apple")
    fireEvent.change(searchInput, { target: { value: 'apple' } });
    expect(screen.getByText('Amazon.co.jp')).toBeInTheDocument();

    // Match by linked credit card label ("三井住友ゴールド")
    fireEvent.change(searchInput, { target: { value: '三井住友ゴールド' } });
    expect(screen.getByText('Amazon.co.jp')).toBeInTheDocument();

    // Non-matching query shows "no matches" NOT "no accounts registered yet"
    fireEvent.change(searchInput, { target: { value: 'no-such-query-xyz' } });
    expect(screen.getByText('条件に一致するアカウントが見つかりません')).toBeInTheDocument();
    expect(screen.queryByText(/アカウントがまだ登録されていません/)).not.toBeInTheDocument();

    // On Cards tab with non-matching query, shows "no matches" NOT "no cards registered yet"
    fireEvent.click(screen.getByRole('tab', { name: /クレジットカード/ }));
    expect(screen.getByText('条件に一致するカードが見つかりません')).toBeInTheDocument();
    expect(screen.queryByText(/クレジットカードがまだ登録されていません/)).not.toBeInTheDocument();
  });

  it('App renders UnlockScreen initially, unlocks into Navbar + tabs, and switches views', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '保管庫を作成' })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/^マスターパスワード$/), {
      target: { value: 'MasterVaultPass#2026' },
    });
    fireEvent.change(screen.getByLabelText(/マスターパスワード（確認）/), {
      target: { value: 'MasterVaultPass#2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保管庫を作成' }));

    await waitFor(() => {
      expect(screen.getByText('Account Vault')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('tab', { name: /クレジットカード/ }));
    expect(screen.getByText(/クレジットカードがまだ登録されていません/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /銀行口座/ }));
    expect(screen.getByText(/銀行口座がまだ登録されていません/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /メールアドレス/ }));
    expect(screen.getByText(/保有メールアドレス一覧/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /設定とエクスポート/ }));
    expect(screen.getByRole('heading', { name: /設定・バックアップ/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));

    fireEvent.click(screen.getByRole('button', { name: /今すぐロック/ }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'ロック解除' })).toBeInTheDocument();
    });
  });

  it('ErrorBoundary catches unexpected render errors and displays a safe fallback UI', () => {
    const Boom = () => {
      throw new Error('unexpected render failure');
    };
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    );

    expect(screen.getByRole('alert')).toHaveTextContent(/予期しないエラーが発生しました/);
    spy.mockRestore();
  });
});
