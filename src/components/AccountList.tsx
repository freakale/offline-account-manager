import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  KeyRound,
  Plus,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { AccountEntry } from '../types/vault';
import { AccountCard } from './AccountCard';
import { AccountModal } from './AccountModal';

type PasskeyFilter = 'all' | 'enabled' | 'disabled';

export interface AccountListProps {
  accounts?: AccountEntry[];
  searchQuery?: string;
  totalCount?: number;
}

export const AccountList: React.FC<AccountListProps> = ({
  accounts,
  searchQuery,
  totalCount,
}) => {
  const { vault, updateVault } = useVault();

  const [localSearch, setLocalSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [passkeyFilter, setPasskeyFilter] = useState<PasskeyFilter>('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AccountEntry | null>(null);
  const [deletingAccount, setDeletingAccount] = useState<AccountEntry | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const baseAccounts = accounts ?? vault?.accounts ?? [];
  const effectiveTotalCount = totalCount ?? baseAccounts.length;
  const effectiveLocalSearch = searchQuery === undefined ? localSearch.trim().toLowerCase() : '';

  const categories = useMemo(() => {
    const set = new Set<string>();
    baseAccounts.forEach((acc) => {
      if (acc.category.trim()) {
        set.add(acc.category.trim());
      }
    });
    return Array.from(set);
  }, [baseAccounts]);

  const filteredAccounts = useMemo(() => {
    return baseAccounts.filter((acc) => {
      if (selectedCategory !== 'all' && acc.category !== selectedCategory) {
        return false;
      }

      const hasPasskey = Boolean(acc.passkeyDetails?.enabled);
      if (passkeyFilter === 'enabled' && !hasPasskey) return false;
      if (passkeyFilter === 'disabled' && hasPasskey) return false;

      if (effectiveLocalSearch) {
        const haystack = [
          acc.serviceName,
          acc.category,
          acc.email,
          acc.username ?? '',
          acc.url ?? '',
          acc.notes ?? '',
          acc.subscriptionNote ?? '',
          acc.passkeyDetails?.otherDeviceLoginNote ?? '',
          acc.passkeyDetails?.locationNote ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(effectiveLocalSearch)) {
          return false;
        }
      }

      return true;
    });
  }, [baseAccounts, selectedCategory, passkeyFilter, effectiveLocalSearch]);

  const handleOpenAdd = () => {
    setEditingAccount(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (account: AccountEntry) => {
    setEditingAccount(account);
    setIsModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!deletingAccount) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const targetId = deletingAccount.id;
      await updateVault((prev) => ({
        ...prev,
        accounts: prev.accounts.filter((a) => a.id !== targetId),
      }));
      setDeletingAccount(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'アカウントの削除に失敗しました'
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleResetFilters = () => {
    setLocalSearch('');
    setSelectedCategory('all');
    setPasskeyFilter('all');
  };

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center">
            <KeyRound className="w-5 h-5 text-indigo-400" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-100">
              アカウント管理
            </h2>
            <p className="text-xs text-slate-400">
              登録数: {effectiveTotalCount}件
              {filteredAccounts.length !== effectiveTotalCount &&
                `（表示中: ${filteredAccounts.length}件）`}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenAdd}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white text-sm font-semibold transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>アカウントを追加</span>
        </button>
      </div>

      {/* Search & Filter Controls */}
      {effectiveTotalCount > 0 && (
        <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5 sm:p-4">
          {searchQuery === undefined && (
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="サービス名、メールアドレス、メモで検索..."
                aria-label="アカウントを検索"
                className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 pl-10 pr-3.5 py-2 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
              />
            </div>
          )}

          {/* Passkey & Category Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'すべて' },
                  { id: 'enabled', label: 'パスキーあり' },
                  { id: 'disabled', label: 'パスキー未設定' },
                ] as const
              ).map((item) => {
                const active = passkeyFilter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPasskeyFilter(item.id)}
                    className={`inline-flex items-center gap-1 min-h-[36px] px-3 rounded-full text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    {item.id === 'enabled' && (
                      <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {categories.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 sm:pl-2 sm:border-l sm:border-slate-800">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={`min-h-[36px] px-3 rounded-full text-xs font-medium border transition-colors ${
                    selectedCategory === 'all'
                      ? 'bg-indigo-500/20 text-indigo-200 border-indigo-500/40'
                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
                  }`}
                >
                  全カテゴリ
                </button>
                {categories.map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`min-h-[36px] px-3 rounded-full text-xs font-medium border transition-colors ${
                        active
                          ? 'bg-indigo-500/20 text-indigo-200 border-indigo-500/40'
                          : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Account Grid / Empty States */}
      {effectiveTotalCount === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 p-8 sm:p-12 text-center space-y-3">
          <KeyRound className="w-10 h-10 mx-auto text-slate-600" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm sm:text-base font-medium text-slate-300">
              登録されたアカウントはまだありません
            </p>
            <p className="text-xs text-slate-500">
              ログイン情報、パスキーの保存場所、2段階認証(TOTP)を安全にまとめて管理できます。
            </p>
          </div>
          <button
            type="button"
            onClick={handleOpenAdd}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>最初のアカウントを追加</span>
          </button>
        </div>
      ) : filteredAccounts.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center space-y-3">
          <p className="text-sm font-medium text-slate-300">
            条件に一致するアカウントが見つかりません
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors"
          >
            フィルターをリセット
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
          {filteredAccounts.map((acc) => (
            <AccountCard
              key={acc.id}
              account={acc}
              creditCards={vault?.creditCards}
              bankAccounts={vault?.bankAccounts}
              onEdit={handleOpenEdit}
              onDelete={(target) => {
                setDeleteError(null);
                setDeletingAccount(target);
              }}
            />
          ))}
        </div>
      )}

      {/* Add / Edit Modal */}
      <AccountModal
        isOpen={isModalOpen}
        account={editingAccount}
        onClose={() => {
          setIsModalOpen(false);
          setEditingAccount(null);
        }}
      />

      {/* Delete Confirmation Modal */}
      {deletingAccount && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-rose-400" aria-hidden="true" />
              </div>
              <div>
                <h3
                  id="delete-account-title"
                  className="text-base font-bold text-slate-100"
                >
                  アカウントの削除
                </h3>
                <p className="mt-1 text-sm text-slate-300">
                  「{deletingAccount.serviceName}」を削除しますか？この操作は元に戻せません。
                </p>
              </div>
            </div>

            {deleteError && (
              <div
                role="alert"
                className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300"
              >
                {deleteError}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeletingAccount(null)}
                className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium transition-colors"
              >
                キャンセル
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold transition-colors disabled:opacity-50"
              >
                {isDeleting ? '削除中...' : '削除する'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
