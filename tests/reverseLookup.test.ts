import { describe, it, expect } from 'vitest';
import {
  getAccountsByCreditCard,
  getAccountsByBankAccount,
  buildCreditCardReverseMap,
  buildBankAccountReverseMap,
  maskCardNumber,
  maskAccountNumber,
  formatCardNumberDisplay,
} from '../src/utils/reverseLookup';
import { AccountEntry } from '../src/types/vault';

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
  {
    id: 'acc-3',
    serviceName: '東京電力',
    category: 'ライフライン',
    email: 'home@example.com',
    authType: 'password',
    linkedBankAccountId: 'bank-1',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

describe('Reverse Lookup & Masking Helpers', () => {
  it('finds all accounts linked to a specific credit card', () => {
    const cc1Accounts = getAccountsByCreditCard(sampleAccounts, 'cc-1');
    expect(cc1Accounts.map((a) => a.serviceName)).toEqual(['Amazon.co.jp', 'Netflix']);
    expect(getAccountsByCreditCard(sampleAccounts, 'cc-2')).toEqual([]);
    expect(getAccountsByCreditCard(sampleAccounts, '')).toEqual([]);
  });

  it('finds all accounts linked to a specific bank account', () => {
    const bank1Accounts = getAccountsByBankAccount(sampleAccounts, 'bank-1');
    expect(bank1Accounts.map((a) => a.serviceName)).toEqual(['東京電力']);
    expect(getAccountsByBankAccount(sampleAccounts, 'bank-unknown')).toEqual([]);
  });

  it('builds reverse maps for credit cards and bank accounts', () => {
    const cardMap = buildCreditCardReverseMap(sampleAccounts);
    expect(cardMap.get('cc-1')?.length).toBe(2);
    expect(cardMap.get('cc-2')).toBeUndefined();

    const bankMap = buildBankAccountReverseMap(sampleAccounts);
    expect(bankMap.get('bank-1')?.map((a) => a.id)).toEqual(['acc-3']);
  });

  it('masks credit card and bank account numbers keeping only trailing digits', () => {
    expect(maskCardNumber('4532123456789012')).toBe('•••• •••• •••• 9012');
    expect(maskCardNumber('5412 0000 1111 4321')).toBe('•••• •••• •••• 4321');
    expect(maskCardNumber('123')).toBe('••••');

    expect(formatCardNumberDisplay('4532123456789012')).toBe('4532 1234 5678 9012');

    expect(maskAccountNumber('1234567')).toBe('••••567');
    expect(maskAccountNumber('12')).toBe('••••');
  });
});
