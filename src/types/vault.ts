export interface AccountEntry {
  id: string;
  serviceName: string;
  category: string;
  url?: string;
  email: string;
  username?: string;
  password?: string;

  // Authentication & Passkey
  authType: 'password' | 'passkey' | 'totp_only' | 'other';
  passkeyDetails?: {
    enabled: boolean;
    storageLocation: 'apple' | 'google' | 'device_local' | 'security_key' | 'other';
    locationNote?: string;
    otherDeviceLoginNote?: string;
  };

  // Two-Factor Authentication (TOTP)
  totpSecret?: string;
  backupCodes?: string;

  // Security questions / phrases
  securityQuestions?: Array<{
    question: string;
    answer: string;
  }>;

  // Linked payment / bank
  linkedCreditCardId?: string;
  linkedBankAccountId?: string;
  subscriptionNote?: string;

  notes?: string;
  updatedAt: string;
}

export interface CreditCardEntry {
  id: string;
  label: string;
  cardholder: string;
  cardNumber: string;
  expireMonth: string;
  expireYear: string;
  cvv: string;
  pin?: string;
  notes?: string;
  updatedAt: string;
}

export interface BankAccountEntry {
  id: string;
  bankName: string;
  branchName: string;
  branchCode?: string;
  accountType: 'ordinary' | 'current' | 'savings';
  accountNumber: string;
  accountHolder: string;

  // Online banking information
  onlineBanking?: {
    loginId?: string;
    loginPassword?: string;
    securityQuestions?: Array<{ question: string; answer: string }>;
    cardPin?: string;
    notes?: string;
  };

  updatedAt: string;
}

export interface SecureNoteEntry {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
}

export interface VaultData {
  version: number;
  lastUpdated: string;
  emails: string[];
  accounts: AccountEntry[];
  creditCards: CreditCardEntry[];
  bankAccounts: BankAccountEntry[];
  secureNotes: SecureNoteEntry[];
}

export interface EncryptedEnvelope {
  format: 'offline-account-manager-vault';
  version: number;
  kdf: {
    algorithm: 'PBKDF2';
    hash: 'SHA-256';
    iterations: number;
    salt: string; // Base64 encoded
  };
  encryption: {
    algorithm: 'AES-GCM';
    iv: string; // Base64 encoded
    tagLength: number; // 128
  };
  ciphertext: string; // Base64 encoded
}
