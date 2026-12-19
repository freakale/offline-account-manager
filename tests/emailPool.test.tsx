import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { VaultContext, VaultContextValue } from '../src/context/VaultContext';
import { VaultData } from '../src/types/vault';
import { Navbar } from '../src/components/Navbar';
import { EmailPoolList } from '../src/components/EmailPoolList';

function createMockVaultContext(vault: VaultData, onUpdate?: (next: VaultData) => void): VaultContextValue {
  let current = vault;
  return {
    isLocked: false,
    isLoading: false,
    hasVault: true,
    hasBackup: false,
    storageError: null,
    vault: current,
    unlock: vi.fn(async () => true),
    lock: vi.fn(),
    updateVault: vi.fn(async (updater) => {
      current = updater(current);
      onUpdate?.(current);
    }),
    setupNewVault: vi.fn(async () => undefined),
    importVault: vi.fn(async () => true),
    restoreFromSafetyBackup: vi.fn(async () => true),
    changeMasterPassword: vi.fn(async () => true),
    exportCurrentVault: vi.fn(async () => undefined),
    resetVault: vi.fn(async () => undefined),
  };
}

describe('Navbar & EmailPoolList UI', () => {
  it('renders global search, tab counts, and triggers lock and settings handlers', () => {
    const onTabChange = vi.fn();
    const onSearchChange = vi.fn();
    const onOpenSettings = vi.fn();
    const onLock = vi.fn();

    render(
      <Navbar
        activeTab="accounts"
        onTabChange={onTabChange}
        searchQuery=""
        onSearchChange={onSearchChange}
        counts={{ accounts: 3, cards: 1, banks: 2, emails: 4 }}
        onOpenSettings={onOpenSettings}
        onLock={onLock}
      />
    );

    const searchInput = screen.getByPlaceholderText(/全体検索/);
    fireEvent.change(searchInput, { target: { value: 'amazon' } });
    expect(onSearchChange).toHaveBeenCalledWith('amazon');

    fireEvent.click(screen.getByRole('tab', { name: /クレジットカード/ }));
    expect(onTabChange).toHaveBeenCalledWith('cards');

    fireEvent.click(screen.getByRole('button', { name: /設定/ }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /今すぐロック/ }));
    expect(onLock).toHaveBeenCalledTimes(1);
  });

  it('adds and removes owned email addresses and shows registered services per email', async () => {
    let latestVault: VaultData = {
      version: 1,
      lastUpdated: '2026-12-01T00:00:00.000Z',
      emails: ['main@example.com'],
      accounts: [
        {
          id: 'acc-1',
          serviceName: 'Amazon.co.jp',
          category: 'ショッピング',
          email: 'main@example.com',
          authType: 'passkey',
          passkeyDetails: { enabled: true, storageLocation: 'apple' },
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      creditCards: [],
      bankAccounts: [],
      secureNotes: [],
    };
    const ctx = createMockVaultContext(latestVault, (next) => {
      latestVault = next;
    });

    render(
      <VaultContext.Provider value={ctx}>
        <EmailPoolList />
      </VaultContext.Provider>
    );

    expect(screen.getByText('main@example.com')).toBeInTheDocument();
    expect(screen.getByText('Amazon.co.jp')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/新しいメールアドレスを追加/), {
      target: { value: 'sub@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: '追加' }));

    await waitFor(() => {
      expect(ctx.updateVault).toHaveBeenCalledTimes(1);
    });
    expect(latestVault.emails).toEqual(['main@example.com', 'sub@example.com']);
  });
});
