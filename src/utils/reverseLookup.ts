import { AccountEntry } from '../types/vault';

/**
 * Returns all accounts linked to the specified credit card ID.
 */
export function getAccountsByCreditCard(
  accounts: AccountEntry[],
  creditCardId: string
): AccountEntry[] {
  if (!creditCardId) return [];
  return accounts.filter((account) => account.linkedCreditCardId === creditCardId);
}

/**
 * Returns all accounts linked to the specified bank account ID.
 */
export function getAccountsByBankAccount(
  accounts: AccountEntry[],
  bankAccountId: string
): AccountEntry[] {
  if (!bankAccountId) return [];
  return accounts.filter((account) => account.linkedBankAccountId === bankAccountId);
}

function buildReverseMap(
  accounts: AccountEntry[],
  getKey: (account: AccountEntry) => string | undefined
): Map<string, AccountEntry[]> {
  const map = new Map<string, AccountEntry[]>();
  for (const account of accounts) {
    const key = getKey(account);
    if (!key) continue;
    const existing = map.get(key);
    if (existing) {
      existing.push(account);
    } else {
      map.set(key, [account]);
    }
  }
  return map;
}

/**
 * Builds a lookup map from creditCardId to linked accounts.
 */
export function buildCreditCardReverseMap(
  accounts: AccountEntry[]
): Map<string, AccountEntry[]> {
  return buildReverseMap(accounts, (account) => account.linkedCreditCardId);
}

/**
 * Builds a lookup map from bankAccountId to linked accounts.
 */
export function buildBankAccountReverseMap(
  accounts: AccountEntry[]
): Map<string, AccountEntry[]> {
  return buildReverseMap(accounts, (account) => account.linkedBankAccountId);
}

/**
 * Masks a credit card number, revealing only the last 4 digits.
 */
export function maskCardNumber(cardNumber: string): string {
  const digits = cardNumber.replace(/\s+/g, '');
  if (digits.length < 4) {
    return '••••';
  }
  const last4 = digits.slice(-4);
  return `•••• •••• •••• ${last4}`;
}

/**
 * Formats a raw card number into 4-digit groups for readable display.
 */
export function formatCardNumberDisplay(cardNumber: string): string {
  const compact = cardNumber.replace(/\s+/g, '');
  if (!compact) return '';
  return compact.match(/.{1,4}/g)?.join(' ') ?? compact;
}

/**
 * Masks a bank account number, revealing only the last 3 digits.
 */
export function maskAccountNumber(accountNumber: string): string {
  const trimmed = accountNumber.trim();
  if (trimmed.length < 4) {
    return '••••';
  }
  return `••••${trimmed.slice(-3)}`;
}
