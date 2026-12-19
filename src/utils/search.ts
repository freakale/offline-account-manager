import { AccountEntry, BankAccountEntry, CreditCardEntry } from '../types/vault';

export type ActiveTab = 'accounts' | 'cards' | 'banks' | 'emails';

export interface EmailPoolGroup {
  email: string;
  inPool: boolean;
  accounts: AccountEntry[];
}

const PASSKEY_LOCATION_SEARCH_TERMS: Record<
  NonNullable<AccountEntry['passkeyDetails']>['storageLocation'],
  string
> = {
  apple: 'apple icloud キーチェーン iphone mac',
  google: 'google android パスワードマネージャー',
  device_local: 'device_local local 端末ローカル windows',
  security_key: 'security_key セキュリティキー usb yubikey',
  other: 'other その他',
};

/**
 * Filters accounts by global search query across service name, email, category,
 * passkey location/notes, and linked credit card or bank account names.
 */
export function filterAccounts(
  accounts: AccountEntry[],
  creditCards: CreditCardEntry[],
  bankAccounts: BankAccountEntry[],
  query: string
): AccountEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return accounts;

  const cardById = new Map(creditCards.map((c) => [c.id, c]));
  const bankById = new Map(bankAccounts.map((b) => [b.id, b]));

  return accounts.filter((acc) => {
    const linkedCard = acc.linkedCreditCardId ? cardById.get(acc.linkedCreditCardId) : undefined;
    const linkedBank = acc.linkedBankAccountId ? bankById.get(acc.linkedBankAccountId) : undefined;
    const passkeyTerms = acc.passkeyDetails?.enabled
      ? [
          'パスキー passkey',
          PASSKEY_LOCATION_SEARCH_TERMS[acc.passkeyDetails.storageLocation],
          acc.passkeyDetails.locationNote ?? '',
          acc.passkeyDetails.otherDeviceLoginNote ?? '',
        ]
      : ['未設定'];

    const haystack = [
      acc.serviceName,
      acc.category,
      acc.email,
      acc.username ?? '',
      acc.url ?? '',
      acc.notes ?? '',
      acc.subscriptionNote ?? '',
      ...passkeyTerms,
      linkedCard ? `${linkedCard.label} ${linkedCard.cardNumber.slice(-4)}` : '',
      linkedBank ? `${linkedBank.bankName} ${linkedBank.branchName}` : '',
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(q);
  });
}

/**
 * Filters credit cards across label, cardholder, trailing digits, notes, and linked accounts.
 */
export function filterCreditCards(
  creditCards: CreditCardEntry[],
  accounts: AccountEntry[],
  query: string
): CreditCardEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return creditCards;

  return creditCards.filter((card) => {
    const linkedServices = accounts
      .filter((a) => a.linkedCreditCardId === card.id)
      .map((a) => `${a.serviceName} ${a.email}`)
      .join(' ');
    const haystack = [
      card.label,
      card.cardholder,
      card.cardNumber.replace(/\s+/g, '').slice(-4),
      card.notes ?? '',
      linkedServices,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

/**
 * Filters bank accounts across bank/branch name, branch code, holder, trailing digits, and linked accounts.
 */
export function filterBankAccounts(
  bankAccounts: BankAccountEntry[],
  accounts: AccountEntry[],
  query: string
): BankAccountEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return bankAccounts;

  return bankAccounts.filter((bank) => {
    const linkedServices = accounts
      .filter((a) => a.linkedBankAccountId === bank.id)
      .map((a) => `${a.serviceName} ${a.email}`)
      .join(' ');
    const haystack = [
      bank.bankName,
      bank.branchName,
      bank.branchCode ?? '',
      bank.accountHolder,
      bank.accountNumber.slice(-3),
      bank.onlineBanking?.notes ?? '',
      linkedServices,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

/**
 * Groups all registered accounts by email address, including unused emails stored in the pool.
 */
export function groupAccountsByEmail(
  poolEmails: string[],
  accounts: AccountEntry[]
): EmailPoolGroup[] {
  const groupMap = new Map<string, EmailPoolGroup>();

  for (const rawEmail of poolEmails) {
    const trimmed = rawEmail.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!groupMap.has(key)) {
      groupMap.set(key, { email: trimmed, inPool: true, accounts: [] });
    }
  }

  for (const acc of accounts) {
    const trimmed = acc.email.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    const existing = groupMap.get(key);
    if (existing) {
      existing.accounts.push(acc);
    } else {
      groupMap.set(key, { email: trimmed, inPool: false, accounts: [acc] });
    }
  }

  return Array.from(groupMap.values());
}

/**
 * Filters email groups by email address or linked service name/category.
 */
export function filterEmailGroups(
  groups: EmailPoolGroup[],
  query: string
): EmailPoolGroup[] {
  const q = query.trim().toLowerCase();
  if (!q) return groups;

  return groups.filter((group) => {
    const serviceText = group.accounts
      .map((a) => `${a.serviceName} ${a.category} ${a.username ?? ''}`)
      .join(' ');
    return `${group.email} ${serviceText}`.toLowerCase().includes(q);
  });
}
