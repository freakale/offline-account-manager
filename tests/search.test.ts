import { describe, it, expect } from 'vitest';
import {
  filterAccounts,
  filterCreditCards,
  filterBankAccounts,
  groupAccountsByEmail,
  filterEmailGroups,
} from '../src/utils/search';
import { AccountEntry, BankAccountEntry, CreditCardEntry } from '../src/types/vault';

const cards: CreditCardEntry[] = [
  {
    id: 'cc-1',
    label: '三井住友ゴールド(NL)',
    cardholder: 'TARO YAMADA',
    cardNumber: '4532123456789012',
    expireMonth: '11',
    expireYear: '28',
    cvv: '456',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

const banks: BankAccountEntry[] = [
  {
    id: 'bank-1',
    bankName: '住信SBIネット銀行',
    branchName: 'イチゴ支店',
    branchCode: '101',
    accountType: 'ordinary',
    accountNumber: '1234567',
    accountHolder: 'ヤマダ タロウ',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

const accounts: AccountEntry[] = [
  {
    id: 'acc-1',
    serviceName: 'Amazon.co.jp',
    category: 'ショッピング',
    email: 'shop@example.com',
    username: 'taro_shop',
    authType: 'passkey',
    passkeyDetails: {
      enabled: true,
      storageLocation: 'apple',
      locationNote: 'iPhone Face ID',
      otherDeviceLoginNote: 'WindowsはQRコードで入る',
    },
    linkedCreditCardId: 'cc-1',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'acc-2',
    serviceName: 'GitHub',
    category: '開発',
    email: 'Dev@Example.com',
    authType: 'password',
    passkeyDetails: {
      enabled: true,
      storageLocation: 'security_key',
      locationNote: 'YubiKey 5C',
    },
    linkedBankAccountId: 'bank-1',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

describe('Global Search Filter Logic', () => {
  it('matches accounts across serviceName, email, category, passkeyLocation, and linked card label', () => {
    expect(filterAccounts(accounts, cards, banks, 'amazon').map((a) => a.id)).toEqual(['acc-1']);
    expect(filterAccounts(accounts, cards, banks, 'dev@example.com').map((a) => a.id)).toEqual(['acc-2']);
    expect(filterAccounts(accounts, cards, banks, 'ショッピング').map((a) => a.id)).toEqual(['acc-1']);
    expect(filterAccounts(accounts, cards, banks, 'apple').map((a) => a.id)).toEqual(['acc-1']);
    expect(filterAccounts(accounts, cards, banks, 'セキュリティキー').map((a) => a.id)).toEqual(['acc-2']);
    expect(filterAccounts(accounts, cards, banks, '三井住友ゴールド').map((a) => a.id)).toEqual(['acc-1']);
    expect(filterAccounts(accounts, cards, banks, '住信SBI').map((a) => a.id)).toEqual(['acc-2']);
    expect(filterAccounts(accounts, cards, banks, '9012').map((a) => a.id)).toEqual(['acc-1']);
    expect(filterAccounts(accounts, cards, banks, '').length).toBe(2);
  });

  it('matches credit cards and bank accounts including linked service names', () => {
    expect(filterCreditCards(cards, accounts, 'amazon').map((c) => c.id)).toEqual(['cc-1']);
    expect(filterCreditCards(cards, accounts, '9012').map((c) => c.id)).toEqual(['cc-1']);
    expect(filterCreditCards(cards, accounts, 'nonexistent')).toEqual([]);

    expect(filterBankAccounts(banks, accounts, 'github').map((b) => b.id)).toEqual(['bank-1']);
    expect(filterBankAccounts(banks, accounts, 'イチゴ').map((b) => b.id)).toEqual(['bank-1']);
    expect(filterBankAccounts(banks, accounts, 'nonexistent')).toEqual([]);
  });

  it('groups accounts by owned email pool case-insensitively and preserves unused pool emails', () => {
    const groups = groupAccountsByEmail(
      ['shop@example.com', 'unused@example.com'],
      accounts
    );
    expect(groups.map((g) => g.email)).toEqual([
      'shop@example.com',
      'unused@example.com',
      'Dev@Example.com',
    ]);
    expect(groups[0].accounts.map((a) => a.serviceName)).toEqual(['Amazon.co.jp']);
    expect(groups[1].accounts).toEqual([]);
    expect(groups[2].accounts.map((a) => a.serviceName)).toEqual(['GitHub']);
  });

  it('filters email groups by email address or linked service name', () => {
    const groups = groupAccountsByEmail(['shop@example.com', 'unused@example.com'], accounts);
    expect(filterEmailGroups(groups, 'github').map((g) => g.email)).toEqual(['Dev@Example.com']);
    expect(filterEmailGroups(groups, 'unused').map((g) => g.email)).toEqual(['unused@example.com']);
  });
});
