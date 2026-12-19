import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AccountEntry, CreditCardEntry, VaultData } from '../src/types/vault';
import { VaultContext, VaultContextValue } from '../src/context/VaultContext';
import { CreditCardList } from '../src/components/CreditCardList';

const sampleCards: CreditCardEntry[] = [
  {
    id: 'cc-1',
    label: '三井住友ゴールド(NL)',
    cardholder: 'TARO YAMADA',
    cardNumber: '4532123456789012',
    expireMonth: '11',
    expireYear: '28',
    cvv: '456',
    pin: '1234',
    notes: 'メイン決済',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'cc-2',
    label: '楽天カード',
    cardholder: 'TARO YAMADA',
    cardNumber: '5412 0000 1111 4321',
    expireMonth: '05',
    expireYear: '29',
    cvv: '789',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

const sampleAccounts: AccountEntry[] = [
  {
    id: 'acc-1',
    serviceName: 'Amazon.co.jp',
    category: 'ショッピング',
    email: 'shop@example.com',
    authType: 'passkey',
    linkedCreditCardId: 'cc-1',
    subscriptionNote: 'Prime 600円/月',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'acc-2',
    serviceName: 'Netflix',
    category: 'エンタメ',
    email: 'media@example.com',
    authType: 'password',
    linkedCreditCardId: 'cc-1',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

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

describe('CreditCardList & CreditCardModal UI', () => {
  beforeEach(() => {
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn(async () => undefined),
        readText: vi.fn(async () => ''),
      },
    });
  });

  it('renders masked card details, toggles unmask, and displays reverse-linked services', () => {
    const vault: VaultData = {
      version: 1,
      lastUpdated: '2026-12-01T00:00:00.000Z',
      emails: [],
      accounts: sampleAccounts,
      creditCards: sampleCards,
      bankAccounts: [],
      secureNotes: [],
    };
    const ctx = createMockVaultContext(vault);

    render(
      <VaultContext.Provider value={ctx}>
        <CreditCardList />
      </VaultContext.Provider>
    );

    expect(screen.getByText('三井住友ゴールド(NL)')).toBeInTheDocument();
    expect(screen.getByText('•••• •••• •••• 9012')).toBeInTheDocument();
    expect(screen.queryByText('4532 1234 5678 9012')).not.toBeInTheDocument();

    // Reverse lookup services shown on card 1
    expect(screen.getByText('Amazon.co.jp')).toBeInTheDocument();
    expect(screen.getByText('Netflix')).toBeInTheDocument();
    // Card 2 has no linked services
    expect(screen.getByText('登録サービスなし')).toBeInTheDocument();

    // Toggle visibility for card 1 number
    const toggleButtons = screen.getAllByRole('button', { name: /番号を表示/ });
    fireEvent.click(toggleButtons[0]);
    expect(screen.getByText('4532 1234 5678 9012')).toBeInTheDocument();
  });

  it('adds a new credit card via CreditCardModal', async () => {
    let latestVault: VaultData = {
      version: 1,
      lastUpdated: '2026-12-01T00:00:00.000Z',
      emails: [],
      accounts: [],
      creditCards: [],
      bankAccounts: [],
      secureNotes: [],
    };
    const ctx = createMockVaultContext(latestVault, (next) => {
      latestVault = next;
    });

    render(
      <VaultContext.Provider value={ctx}>
        <CreditCardList />
      </VaultContext.Provider>
    );

    fireEvent.click(screen.getByRole('button', { name: /最初のカードを追加/ }));
    fireEvent.change(screen.getByLabelText(/^カード名\s*\*/), { target: { value: 'エポスカード' } });
    fireEvent.change(screen.getByLabelText(/^カード名義/), { target: { value: 'TARO YAMADA' } });
    fireEvent.change(screen.getByLabelText(/カード番号/), { target: { value: '4111222233334444' } });
    fireEvent.change(screen.getByLabelText(/有効期限（月）/), { target: { value: '08' } });
    fireEvent.change(screen.getByLabelText(/有効期限（年）/), { target: { value: '30' } });
    fireEvent.change(screen.getByLabelText(/セキュリティコード/), { target: { value: '321' } });
    fireEvent.click(screen.getByRole('button', { name: '保存する' }));

    await waitFor(() => {
      expect(ctx.updateVault).toHaveBeenCalledTimes(1);
    });
    expect(latestVault.creditCards).toHaveLength(1);
    expect(latestVault.creditCards[0].label).toBe('エポスカード');
    expect(latestVault.creditCards[0].cardNumber).toBe('4111222233334444');
  });

  it('deletes a credit card and clears linkedCreditCardId from accounts', async () => {
    let latestVault: VaultData = {
      version: 1,
      lastUpdated: '2026-12-01T00:00:00.000Z',
      emails: [],
      accounts: sampleAccounts.map((a) => ({ ...a })),
      creditCards: sampleCards.map((c) => ({ ...c })),
      bankAccounts: [],
      secureNotes: [],
    };
    const ctx = createMockVaultContext(latestVault, (next) => {
      latestVault = next;
    });

    render(
      <VaultContext.Provider value={ctx}>
        <CreditCardList />
      </VaultContext.Provider>
    );

    const deleteButtons = screen.getAllByRole('button', { name: /削除/ });
    fireEvent.click(deleteButtons[0]);

    expect(screen.getByText(/「三井住友ゴールド\(NL\)」を削除しますか？/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '削除する' }));

    await waitFor(() => {
      expect(ctx.updateVault).toHaveBeenCalledTimes(1);
    });
    expect(latestVault.creditCards.map((c) => c.id)).toEqual(['cc-2']);
    expect(latestVault.accounts.find((a) => a.id === 'acc-1')?.linkedCreditCardId).toBeUndefined();
    expect(latestVault.accounts.find((a) => a.id === 'acc-2')?.linkedCreditCardId).toBeUndefined();
  });
});
