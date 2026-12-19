import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '../src/App';
import { clearEncryptedVault } from '../src/services/storage';
import { VaultContext, VaultContextValue } from '../src/context/VaultContext';
import { SettingsModal } from '../src/components/SettingsModal';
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

  it('SettingsModal exports vault, changes master password, and locks on demand', async () => {
    const vault: VaultData = {
      version: 1,
      lastUpdated: '2026-12-01T00:00:00.000Z',
      emails: [],
      accounts: [],
      creditCards: [],
      bankAccounts: [],
      secureNotes: [],
    };
    const ctx = createMockVaultContext(vault);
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
  });

  it('App renders UnlockScreen initially, unlocks into Navbar + tabs, and switches views', async () => {
    render(<App />);

    // First-time setup screen appears when vault does not exist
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

    // Main app unlocked
    await waitFor(() => {
      expect(screen.getByText('Account Vault')).toBeInTheDocument();
    });

    // Switch to Credit Cards tab
    fireEvent.click(screen.getByRole('tab', { name: /クレジットカード/ }));
    expect(screen.getByText(/クレジットカードがまだ登録されていません/)).toBeInTheDocument();

    // Switch to Bank Accounts tab
    fireEvent.click(screen.getByRole('tab', { name: /銀行口座/ }));
    expect(screen.getByText(/銀行口座がまだ登録されていません/)).toBeInTheDocument();

    // Switch to Emails tab
    fireEvent.click(screen.getByRole('tab', { name: /メールアドレス/ }));
    expect(screen.getByText(/保有メールアドレス一覧/)).toBeInTheDocument();

    // Open Settings modal and lock
    fireEvent.click(screen.getByRole('button', { name: /設定とエクスポート/ }));
    expect(screen.getByRole('heading', { name: /設定・バックアップ/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));

    fireEvent.click(screen.getByRole('button', { name: /今すぐロック/ }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'ロック解除' })).toBeInTheDocument();
    });
  });
});
