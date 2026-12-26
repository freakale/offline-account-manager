import React, { useMemo, useState } from 'react';
import { VaultProvider, useVault } from './context/VaultContext';
import { UnlockScreen } from './components/UnlockScreen';
import { Navbar } from './components/Navbar';
import { AccountList } from './components/AccountList';
import { CreditCardList } from './components/CreditCardList';
import { BankAccountList } from './components/BankAccountList';
import { EmailPoolList } from './components/EmailPoolList';
import { SettingsModal } from './components/SettingsModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  ActiveTab,
  filterAccounts,
  filterBankAccounts,
  filterCreditCards,
  groupAccountsByEmail,
} from './utils/search';

const VaultWorkspace: React.FC = () => {
  const { isLocked, vault, lock } = useVault();
  const [activeTab, setActiveTab] = useState<ActiveTab>('accounts');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const accounts = vault?.accounts ?? [];
  const creditCards = vault?.creditCards ?? [];
  const bankAccounts = vault?.bankAccounts ?? [];
  const poolEmails = vault?.emails ?? [];

  const filteredAccounts = useMemo(
    () => filterAccounts(accounts, creditCards, bankAccounts, searchQuery),
    [accounts, creditCards, bankAccounts, searchQuery]
  );

  const filteredCards = useMemo(
    () => filterCreditCards(creditCards, accounts, searchQuery),
    [creditCards, accounts, searchQuery]
  );

  const filteredBanks = useMemo(
    () => filterBankAccounts(bankAccounts, accounts, searchQuery),
    [bankAccounts, accounts, searchQuery]
  );

  const emailCount = useMemo(
    () => groupAccountsByEmail(poolEmails, accounts).length,
    [poolEmails, accounts]
  );

  if (isLocked || !vault) {
    return <UnlockScreen />;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <Navbar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        counts={{
          accounts: accounts.length,
          cards: creditCards.length,
          banks: bankAccounts.length,
          emails: emailCount,
        }}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onLock={lock}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6">
        {activeTab === 'accounts' && (
          <AccountList
            accounts={filteredAccounts}
            searchQuery={searchQuery}
            totalCount={accounts.length}
          />
        )}
        {activeTab === 'cards' && (
          <CreditCardList
            creditCards={filteredCards}
            searchQuery={searchQuery}
            totalCount={creditCards.length}
          />
        )}
        {activeTab === 'banks' && (
          <BankAccountList
            bankAccounts={filteredBanks}
            searchQuery={searchQuery}
            totalCount={bankAccounts.length}
          />
        )}
        {activeTab === 'emails' && <EmailPoolList searchQuery={searchQuery} />}
      </main>

      <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <VaultProvider>
        <VaultWorkspace />
      </VaultProvider>
    </ErrorBoundary>
  );
}
