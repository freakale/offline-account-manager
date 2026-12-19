import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AccountEntry, BankAccountEntry, VaultData } from '../src/types/vault';
import { VaultContext, VaultContextValue } from '../src/context/VaultContext';
import { BankAccountList } from '../src/components/BankAccountList';

const sampleBanks: BankAccountEntry[] = [
  {
    id: 'bank-1',
    bankName: '三井住友銀行',
    branchName: '渋谷支店',
    branchCode: '123',
    accountType: 'ordinary',
    accountNumber: '1234567',
    accountHolder: 'ヤマダ タロウ',
    onlineBanking: {
      loginId: '9876543210',
      loginPassword: 'BankLoginPass!',
      cardPin: '5678',
      securityQuestions: [
        { question: '卒業した小学校は？', answer: '第一小学校' },
      ],
      notes: 'ワンタイムパスワードアプリ連携済み',
    },
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

const sampleAccounts: AccountEntry[] = [
  {
    id: 'acc-3',
    serviceName: '東京電力',
    category: 'ライフライン',
    email: 'home@example.com',
    authType: 'password',
    linkedBankAccountId: 'bank-1',
    subscriptionNote: '電気代引き落とし',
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

describe('BankAccountList & BankAccountModal UI', () => {
  beforeEach(() => {
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn(async () => undefined),
        readText: vi.fn(async () => ''),
      },
    });
  });

  it('renders masked bank details, online banking secrets, and reverse-linked services', () => {
    const vault: VaultData = {
      version: 1,
      lastUpdated: '2026-12-01T00:00:00.000Z',
      emails: [],
      accounts: sampleAccounts,
      creditCards: [],
      bankAccounts: sampleBanks,
      secureNotes: [],
    };
    const ctx = createMockVaultContext(vault);

    render(
      <VaultContext.Provider value={ctx}>
        <BankAccountList />
      </VaultContext.Provider>
    );

    expect(screen.getByText('三井住友銀行')).toBeInTheDocument();
    expect(screen.getByText(/渋谷支店/)).toBeInTheDocument();
    expect(screen.getByText('••••567')).toBeInTheDocument();
    expect(screen.queryByText('1234567')).not.toBeInTheDocument();
    expect(screen.queryByText('BankLoginPass!')).not.toBeInTheDocument();
    expect(screen.queryByText('第一小学校')).not.toBeInTheDocument();

    // Reverse lookup linked service
    expect(screen.getByText('東京電力')).toBeInTheDocument();

    // Reveal account number
    fireEvent.click(screen.getByRole('button', { name: /口座番号を表示/ }));
    expect(screen.getByText('1234567')).toBeInTheDocument();

    // Reveal login password
    fireEvent.click(screen.getByRole('button', { name: /ログインパスワードを表示/ }));
    expect(screen.getByText('BankLoginPass!')).toBeInTheDocument();
  });

  it('adds a bank account with online banking and security question via BankAccountModal', async () => {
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
        <BankAccountList />
      </VaultContext.Provider>
    );

    fireEvent.click(screen.getByRole('button', { name: /最初の銀行口座を追加/ }));
    fireEvent.change(screen.getByLabelText(/^銀行名/), { target: { value: '住信SBIネット銀行' } });
    fireEvent.change(screen.getByLabelText(/^支店名/), { target: { value: 'イチゴ支店' } });
    fireEvent.change(screen.getByLabelText(/^店番/), { target: { value: '101' } });
    fireEvent.change(screen.getByLabelText(/^口座番号/), { target: { value: '7654321' } });
    fireEvent.change(screen.getByLabelText(/^口座名義/), { target: { value: 'ヤマダ タロウ' } });
    fireEvent.change(screen.getByLabelText(/ネットバンキングID/), { target: { value: 'sbi-user' } });
    fireEvent.change(screen.getByLabelText(/ログインパスワード/), { target: { value: 'SbiPass!99' } });

    fireEvent.click(screen.getByRole('button', { name: /秘密の質問を追加/ }));
    fireEvent.change(screen.getByPlaceholderText('質問（例: 母親の旧姓は？）'), {
      target: { value: 'ペットの名前は？' },
    });
    fireEvent.change(screen.getByPlaceholderText('回答'), {
      target: { value: 'ポチ' },
    });

    fireEvent.click(screen.getByRole('button', { name: '保存する' }));

    await waitFor(() => {
      expect(ctx.updateVault).toHaveBeenCalledTimes(1);
    });
    expect(latestVault.bankAccounts).toHaveLength(1);
    expect(latestVault.bankAccounts[0].bankName).toBe('住信SBIネット銀行');
    expect(latestVault.bankAccounts[0].onlineBanking?.securityQuestions).toEqual([
      { question: 'ペットの名前は？', answer: 'ポチ' },
    ]);
  });

  it('deletes a bank account and clears linkedBankAccountId from accounts', async () => {
    let latestVault: VaultData = {
      version: 1,
      lastUpdated: '2026-12-01T00:00:00.000Z',
      emails: [],
      accounts: sampleAccounts.map((a) => ({ ...a })),
      creditCards: [],
      bankAccounts: sampleBanks.map((b) => ({ ...b })),
      secureNotes: [],
    };
    const ctx = createMockVaultContext(latestVault, (next) => {
      latestVault = next;
    });

    render(
      <VaultContext.Provider value={ctx}>
        <BankAccountList />
      </VaultContext.Provider>
    );

    fireEvent.click(screen.getByRole('button', { name: /三井住友銀行を削除/ }));
    expect(screen.getByText(/「三井住友銀行」を削除しますか？/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '削除する' }));

    await waitFor(() => {
      expect(ctx.updateVault).toHaveBeenCalledTimes(1);
    });
    expect(latestVault.bankAccounts).toEqual([]);
    expect(latestVault.accounts[0].linkedBankAccountId).toBeUndefined();
  });
});
