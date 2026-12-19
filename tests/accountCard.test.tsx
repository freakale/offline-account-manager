import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { IDBFactory } from 'fake-indexeddb';
import { AccountCard, copyWithAutoClear } from '../src/components/AccountCard';
import { TotpBadge } from '../src/components/TotpBadge';
import { PasswordGenerator } from '../src/components/PasswordGenerator';
import { AccountList } from '../src/components/AccountList';
import { VaultProvider, useVault } from '../src/context/VaultContext';
import { generateTOTP } from '../src/services/totp';
import { AccountEntry, BankAccountEntry, CreditCardEntry } from '../src/types/vault';

const SAMPLE_SECRET = 'JBSWY3DPEHPK3PXP';

function makeAccount(overrides: Partial<AccountEntry> = {}): AccountEntry {
  return {
    id: 'acc-1',
    serviceName: 'GitHub',
    category: '開発',
    url: 'https://github.com',
    email: 'user@example.com',
    username: 'octocat',
    password: 'SuperSecretPassword!123',
    authType: 'passkey',
    passkeyDetails: {
      enabled: true,
      storageLocation: 'apple',
      locationNote: 'iPhone 15 Pro / MacBook Pro',
      otherDeviceLoginNote: 'WindowsからはパスワードとTOTPでログイン',
    },
    totpSecret: SAMPLE_SECRET,
    backupCodes: '1111-2222\n3333-4444',
    securityQuestions: [
      { question: '最初のペットの名前は？', answer: 'Pochi' },
    ],
    linkedCreditCardId: 'card-1',
    linkedBankAccountId: 'bank-1',
    subscriptionNote: 'Pro月額プラン',
    notes: 'メインの開発用アカウント',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

const SAMPLE_CARDS: CreditCardEntry[] = [
  {
    id: 'card-1',
    label: 'メインVISA',
    cardholder: 'TARO YAMADA',
    cardNumber: '4111111111111234',
    expireMonth: '12',
    expireYear: '2029',
    cvv: '123',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

const SAMPLE_BANKS: BankAccountEntry[] = [
  {
    id: 'bank-1',
    bankName: 'テスト銀行',
    branchName: '渋谷支店',
    accountType: 'ordinary',
    accountNumber: '1234567',
    accountHolder: 'ヤマダ タロウ',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

function setupClipboardMock() {
  let clipboardContent = '';
  const writeText = vi.fn(async (text: string) => {
    clipboardContent = text;
  });
  const readText = vi.fn(async () => clipboardContent);

  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText,
      readText,
    },
  });

  return { writeText, readText, getContent: () => clipboardContent };
}

describe('AccountCard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-01T00:00:10.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders account details, linked payment badges, and Apple passkey badge with other-device note', async () => {
    setupClipboardMock();
    const account = makeAccount();

    render(
      <AccountCard
        account={account}
        creditCards={SAMPLE_CARDS}
        bankAccounts={SAMPLE_BANKS}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    expect(screen.getByText('GitHub')).toBeInTheDocument();
    expect(screen.getByText('開発')).toBeInTheDocument();
    expect(screen.getByText('user@example.com')).toBeInTheDocument();
    expect(screen.getByText('octocat')).toBeInTheDocument();
    expect(screen.getByText(/\[Apple\]/)).toBeInTheDocument();
    expect(screen.getByText(/iPhone 15 Pro \/ MacBook Pro/)).toBeInTheDocument();
    expect(screen.getByText(/WindowsからはパスワードとTOTPでログイン/)).toBeInTheDocument();
    expect(screen.getByText(/メインVISA/)).toBeInTheDocument();
    expect(screen.getByText(/テスト銀行/)).toBeInTheDocument();
    expect(screen.getByText(/Pro月額プラン/)).toBeInTheDocument();
    expect(screen.getByText(/メインの開発用アカウント/)).toBeInTheDocument();

    const link = screen.getByRole('link', { name: /github\.com/i });
    expect(link).toHaveAttribute('href', 'https://github.com');
  });

  it('renders [Google], [Local], [セキュリティキー], and [未設定] passkey badges appropriately', () => {
    const { rerender } = render(
      <AccountCard
        account={makeAccount({
          passkeyDetails: { enabled: true, storageLocation: 'google' },
        })}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );
    expect(screen.getByText(/\[Google\]/)).toBeInTheDocument();

    rerender(
      <AccountCard
        account={makeAccount({
          passkeyDetails: { enabled: true, storageLocation: 'device_local' },
        })}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );
    expect(screen.getByText(/\[Local\]/)).toBeInTheDocument();

    rerender(
      <AccountCard
        account={makeAccount({
          passkeyDetails: { enabled: true, storageLocation: 'security_key' },
        })}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );
    expect(screen.getByText(/\[セキュリティキー\]/)).toBeInTheDocument();

    rerender(
      <AccountCard
        account={makeAccount({
          passkeyDetails: { enabled: false, storageLocation: 'apple' },
        })}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );
    expect(screen.getByText(/\[未設定\]/)).toBeInTheDocument();
  });

  it('does not render unsafe javascript: URLs as clickable links', () => {
    render(
      <AccountCard
        account={makeAccount({ url: 'javascript:alert(1)' })}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('javascript:alert(1)')).toBeInTheDocument();
  });

  it('masks password and security question answers by default, toggles visibility, and copies with 2s feedback and 30s auto-clear', async () => {
    const clipboard = setupClipboardMock();
    const account = makeAccount();

    render(
      <AccountCard
        account={account}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    // Password masked initially
    expect(screen.queryByText('SuperSecretPassword!123')).not.toBeInTheDocument();
    expect(screen.queryByText('Pochi')).not.toBeInTheDocument();

    // Toggle password visibility
    fireEvent.click(screen.getByRole('button', { name: 'パスワードを表示' }));
    expect(screen.getByText('SuperSecretPassword!123')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'パスワードを隠す' }));
    expect(screen.queryByText('SuperSecretPassword!123')).not.toBeInTheDocument();

    // Copy password
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'パスワードをコピー' }));
    });
    expect(clipboard.writeText).toHaveBeenCalledWith('SuperSecretPassword!123');
    expect(screen.getByText('コピー済み')).toBeInTheDocument();

    // Feedback clears after 2s
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByText('コピー済み')).not.toBeInTheDocument();

    // Clipboard auto-clears after 30s total
    await act(async () => {
      vi.advanceTimersByTime(28000);
    });
    expect(clipboard.writeText).toHaveBeenLastCalledWith('');

    // Reveal and copy security question answer
    fireEvent.click(screen.getByRole('button', { name: '回答を表示' }));
    expect(screen.getByText('Pochi')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '回答をコピー' }));
    });
    expect(clipboard.writeText).toHaveBeenCalledWith('Pochi');
  });

  it('calls onEdit and onDelete when action buttons are clicked', () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    const account = makeAccount();

    render(<AccountCard account={account} onEdit={onEdit} onDelete={onDelete} />);

    fireEvent.click(screen.getByRole('button', { name: '編集' }));
    expect(onEdit).toHaveBeenCalledWith(account);

    fireEvent.click(screen.getByRole('button', { name: '削除' }));
    expect(onDelete).toHaveBeenCalledWith(account);
  });

  it('handles missing clipboard API gracefully in copyWithAutoClear', async () => {
    const originalClipboard = navigator.clipboard;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    });

    const result = await copyWithAutoClear('secret');
    expect(result).toBe(false);

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: originalClipboard,
    });
  });
});

describe('TotpBadge', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-01T00:00:10.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders formatted 6-digit live TOTP code with remaining seconds and copies without spaces', async () => {
    const clipboard = setupClipboardMock();
    const expected = await generateTOTP(SAMPLE_SECRET, Date.now(), 30, 6);
    const formatted = `${expected.slice(0, 3)} ${expected.slice(3)}`;

    render(<TotpBadge secret={SAMPLE_SECRET} />);

    await waitFor(() => {
      expect(screen.getByText(formatted)).toBeInTheDocument();
    });
    expect(screen.getByText('20s')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'TOTPコードをコピー' }));
    });
    expect(clipboard.writeText).toHaveBeenCalledWith(expected);
  });

  it('updates countdown every second and rotates code after period expires', async () => {
    const firstCode = await generateTOTP(SAMPLE_SECRET, Date.now(), 30, 6);
    const nextCode = await generateTOTP(SAMPLE_SECRET, Date.now() + 30_000, 30, 6);

    const { unmount } = render(<TotpBadge secret={SAMPLE_SECRET} />);

    await waitFor(() => {
      expect(screen.getByText(`${firstCode.slice(0, 3)} ${firstCode.slice(3)}`)).toBeInTheDocument();
    });

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText('19s')).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(20000);
    });

    await waitFor(() => {
      expect(screen.getByText(`${nextCode.slice(0, 3)} ${nextCode.slice(3)}`)).toBeInTheDocument();
    });
    expect(screen.getByText('29s')).toBeInTheDocument();

    unmount();
  });

  it('renders a safe error message for invalid Base32 secret', () => {
    render(<TotpBadge secret="invalid!secret" />);
    expect(screen.getByText(/無効なTOTPシークレット/)).toBeInTheDocument();
  });
});

describe('PasswordGenerator', () => {
  it('generates password of configured length and invokes onSelectPassword', () => {
    const onSelect = vi.fn();
    render(<PasswordGenerator initialLength={20} onSelectPassword={onSelect} />);

    const useButton = screen.getByRole('button', { name: 'このパスワードを使用' });
    fireEvent.click(useButton);

    expect(onSelect).toHaveBeenCalledTimes(1);
    const generated = onSelect.mock.calls[0][0] as string;
    expect(generated).toHaveLength(20);
  });
});

describe('AccountList & AccountModal integration', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    sessionStorage.clear();
  });

  function UnlockedAccountListHarness() {
    const { isLocked, isLoading, hasVault, vault, setupNewVault, updateVault } = useVault();
    const [initialized, setInitialized] = React.useState(false);

    React.useEffect(() => {
      if (!isLoading && isLocked && !hasVault && !initialized) {
        setInitialized(true);
        void setupNewVault('master-pass-1234').then(() =>
          updateVault((prev) => ({
            ...prev,
            creditCards: SAMPLE_CARDS,
            bankAccounts: SAMPLE_BANKS,
          }))
        );
      }
    }, [isLoading, isLocked, hasVault, initialized, setupNewVault, updateVault]);

    if (isLocked || !vault) {
      return <div>unlocking...</div>;
    }

    return (
      <div>
        <div data-testid="emails-list">{vault.emails.join(',')}</div>
        <AccountList />
      </div>
    );
  }

  it('adds, filters, and deletes accounts via AccountModal and AccountList', async () => {
    render(
      <VaultProvider>
        <UnlockedAccountListHarness />
      </VaultProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/登録されたアカウントはまだありません/)).toBeInTheDocument();
    });

    // Open Add Modal
    fireEvent.click(screen.getByRole('button', { name: 'アカウントを追加' }));

    fireEvent.change(screen.getByLabelText(/サービス名/), { target: { value: 'Amazon' } });
    fireEvent.change(screen.getByLabelText(/カテゴリ/), { target: { value: 'ショッピング' } });
    fireEvent.change(screen.getByLabelText(/メールアドレス/), { target: { value: 'shop@example.com' } });
    fireEvent.change(screen.getByLabelText('パスワード'), { target: { value: 'AmzPass!99' } });

    // Enable passkey & set Google + other device note
    fireEvent.click(screen.getByLabelText(/パスキーを有効化/));
    fireEvent.change(screen.getByLabelText(/保存場所/), { target: { value: 'google' } });
    fireEvent.change(screen.getByLabelText(/別端末でのログイン方法/), {
      target: { value: 'iPhoneからはChromeパスワードマネージャーを使用' },
    });

    // TOTP live preview in modal
    fireEvent.change(screen.getByLabelText(/TOTPシークレット/), {
      target: { value: SAMPLE_SECRET },
    });
    await waitFor(() => {
      expect(screen.getByText(/\d{3} \d{3}/)).toBeInTheDocument();
    });

    // Dynamic security question
    fireEvent.click(screen.getByRole('button', { name: '秘密の質問を追加' }));
    fireEvent.change(screen.getByPlaceholderText('質問（例: 出身地は？）'), {
      target: { value: '出身校は？' },
    });
    fireEvent.change(screen.getByPlaceholderText('回答'), {
      target: { value: '東京高校' },
    });

    // Linked credit card
    fireEvent.change(screen.getByLabelText(/紐付けクレジットカード/), {
      target: { value: 'card-1' },
    });

    // Save
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '保存する' }));
    });

    await waitFor(() => {
      expect(screen.getByText('Amazon')).toBeInTheDocument();
    });
    expect(screen.getByText(/\[Google\]/)).toBeInTheDocument();
    expect(screen.getByTestId('emails-list')).toHaveTextContent('shop@example.com');

    // Filter by passkey unset -> empty match
    fireEvent.click(screen.getByRole('button', { name: 'パスキー未設定' }));
    expect(screen.getByText(/条件に一致するアカウントが見つかりません/)).toBeInTheDocument();

    // Reset filter -> Amazon appears again
    fireEvent.click(screen.getByRole('button', { name: 'フィルターをリセット' }));
    expect(screen.getByText('Amazon')).toBeInTheDocument();

    // Delete with confirmation
    fireEvent.click(screen.getByRole('button', { name: '削除' }));
    expect(screen.getByText(/「Amazon」を削除しますか？/)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '削除する' }));
    });

    await waitFor(() => {
      expect(screen.getByText(/登録されたアカウントはまだありません/)).toBeInTheDocument();
    });
  });

  it('edits an existing account, uses PasswordGenerator in modal, and validates TOTP secret', async () => {
    render(
      <VaultProvider>
        <UnlockedAccountListHarness />
      </VaultProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'アカウントを追加' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'アカウントを追加' }));
    fireEvent.change(screen.getByLabelText(/サービス名/), { target: { value: 'Notion' } });
    fireEvent.change(screen.getByLabelText(/TOTPシークレット/), { target: { value: 'bad!key' } });
    expect(screen.getByText(/Base32形式/)).toBeInTheDocument();

    // Saving with invalid TOTP should show error and keep modal open
    fireEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();

    // Clear invalid TOTP and use PasswordGenerator
    fireEvent.change(screen.getByLabelText(/TOTPシークレット/), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'パスワード生成' }));
    fireEvent.click(screen.getByRole('button', { name: 'このパスワードを使用' }));
    expect((screen.getByLabelText('パスワード') as HTMLInputElement).value.length).toBe(16);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '保存する' }));
    });

    await waitFor(() => {
      expect(screen.getByText('Notion')).toBeInTheDocument();
    });

    // Edit the saved account
    fireEvent.click(screen.getByRole('button', { name: '編集' }));
    fireEvent.change(screen.getByLabelText(/サービス名/), { target: { value: 'Notion Workspace' } });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '保存する' }));
    });

    await waitFor(() => {
      expect(screen.getByText('Notion Workspace')).toBeInTheDocument();
    });
  });
});
