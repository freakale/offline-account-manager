import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  HelpCircle,
  Landmark,
  Link2,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { AccountEntry, BankAccountEntry } from '../types/vault';
import { copyWithAutoClear } from './AccountCard';
import { BankAccountModal } from './BankAccountModal';
import { buildBankAccountReverseMap, maskAccountNumber } from '../utils/reverseLookup';

export interface BankAccountListProps {
  bankAccounts?: BankAccountEntry[];
  searchQuery?: string;
  totalCount?: number;
}

const ACCOUNT_TYPE_LABELS: Record<BankAccountEntry['accountType'], string> = {
  ordinary: '普通',
  current: '当座',
  savings: '貯蓄',
};

interface BankAccountItemProps {
  bank: BankAccountEntry;
  linkedAccounts: AccountEntry[];
  onEdit: (bank: BankAccountEntry) => void;
  onDelete: (bank: BankAccountEntry) => void;
}

const BankAccountItem: React.FC<BankAccountItemProps> = ({
  bank,
  linkedAccounts,
  onEdit,
  onDelete,
}) => {
  const [showAccountNumber, setShowAccountNumber] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [revealedAnswers, setRevealedAnswers] = useState<Record<number, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const handleCopy = async (key: string, value: string, isSensitive = true) => {
    const ok = await copyWithAutoClear(value, { isSensitive });
    if (!ok) return;
    setCopiedKey(key);
    if (feedbackTimerRef.current !== null) {
      clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = setTimeout(() => {
      setCopiedKey(null);
      feedbackTimerRef.current = null;
    }, 2000);
  };

  const ob = bank.onlineBanking;

  return (
    <article className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5 flex flex-col gap-4 shadow-lg">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <Landmark className="w-5 h-5 text-emerald-400" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-100 truncate">{bank.bankName}</h3>
            <p className="text-xs text-slate-400 truncate">
              {bank.branchName}
              {bank.branchCode ? ` (店番: ${bank.branchCode})` : ''} • {ACCOUNT_TYPE_LABELS[bank.accountType]}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onEdit(bank)}
            aria-label={`${bank.bankName}を編集`}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-indigo-300 hover:bg-slate-800 transition-colors"
          >
            <Edit3 className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(bank)}
            aria-label={`${bank.bankName}を削除`}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Account Number & Holder */}
      <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="block text-[11px] font-medium text-slate-400">口座番号</span>
            <span className="block mt-0.5 text-sm font-mono text-slate-100 tracking-wider">
              {showAccountNumber ? bank.accountNumber : maskAccountNumber(bank.accountNumber)}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowAccountNumber((prev) => !prev)}
              aria-label={showAccountNumber ? '口座番号を隠す' : '口座番号を表示'}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
            >
              {showAccountNumber ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => void handleCopy('accNum', bank.accountNumber, true)}
              aria-label="口座番号をコピー"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-indigo-300 hover:bg-slate-800 transition-colors"
            >
              {copiedKey === 'accNum' ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {bank.accountHolder && (
          <div className="text-xs text-slate-400 border-t border-slate-800/80 pt-1.5">
            名義: <span className="text-slate-200">{bank.accountHolder}</span>
          </div>
        )}
      </div>

      {/* Online Banking Details */}
      {ob && (
        <div className="space-y-2">
          {ob.loginId && (
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="block text-[11px] text-slate-400">ネットバンキングID</span>
                <span className="block mt-0.5 text-xs font-mono text-slate-100 truncate">
                  {ob.loginId}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy('loginId', ob.loginId!, false)}
                aria-label="ログインIDをコピー"
                className="p-2 rounded-lg text-slate-400 hover:text-indigo-300 shrink-0"
              >
                {copiedKey === 'loginId' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          )}

          {ob.loginPassword && (
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="block text-[11px] text-slate-400">ログインパスワード</span>
                <span className="block mt-0.5 text-xs font-mono text-slate-100 break-all">
                  {showLoginPassword ? ob.loginPassword : '••••••••'}
                </span>
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowLoginPassword((prev) => !prev)}
                  aria-label={showLoginPassword ? 'ログインパスワードを隠す' : 'ログインパスワードを表示'}
                  className="p-2 rounded-lg text-slate-400 hover:text-slate-100"
                >
                  {showLoginPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy('loginPass', ob.loginPassword!, true)}
                  aria-label="ログインパスワードをコピー"
                  className="p-2 rounded-lg text-slate-400 hover:text-indigo-300"
                >
                  {copiedKey === 'loginPass' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          )}

          {ob.cardPin && (
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="block text-[11px] text-slate-400">キャッシュカード暗証番号</span>
                <span className="block mt-0.5 text-xs font-mono text-slate-100">
                  {showPin ? ob.cardPin : '••••'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowPin((prev) => !prev)}
                aria-label={showPin ? 'キャッシュカード暗証番号を隠す' : 'キャッシュカード暗証番号を表示'}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-100 shrink-0"
              >
                {showPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          )}

          {ob.securityQuestions && ob.securityQuestions.length > 0 && (
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                <HelpCircle className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
                <span>合言葉・秘密の質問</span>
              </div>
              <ul className="space-y-1.5">
                {ob.securityQuestions.map((qa, idx) => {
                  const isRevealed = Boolean(revealedAnswers[idx]);
                  return (
                    <li key={idx} className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <span className="block text-slate-400 truncate">Q: {qa.question}</span>
                        <span className="block font-mono text-slate-100">
                          A: {isRevealed ? qa.answer : '••••••'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedAnswers((prev) => ({ ...prev, [idx]: !prev[idx] }))
                        }
                        aria-label={isRevealed ? '回答を隠す' : '回答を表示'}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 shrink-0"
                      >
                        {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {ob.notes && (
            <p className="text-xs text-slate-400 whitespace-pre-wrap pt-1">{ob.notes}</p>
          )}
        </div>
      )}

      {/* Reverse Lookup: Direct Debit / Linked Services */}
      <div className="rounded-xl bg-slate-950/50 border border-slate-800/80 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
            <Link2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
            <span>引き落とし・連携サービス</span>
          </div>
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
            {linkedAccounts.length}件
          </span>
        </div>

        {linkedAccounts.length === 0 ? (
          <p className="text-xs text-slate-500">連携サービスなし</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {linkedAccounts.map((acc) => (
              <li
                key={acc.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-200"
              >
                <span className="font-medium">{acc.serviceName}</span>
                {acc.subscriptionNote && (
                  <span className="text-[10px] text-emerald-300/80">({acc.subscriptionNote})</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  );
};

export const BankAccountList: React.FC<BankAccountListProps> = ({
  bankAccounts,
  searchQuery,
  totalCount,
}) => {
  const { vault, updateVault } = useVault();
  const [localSearch, setLocalSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBank, setEditingBank] = useState<BankAccountEntry | null>(null);
  const [deletingBank, setDeletingBank] = useState<BankAccountEntry | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const baseBanks = bankAccounts ?? vault?.bankAccounts ?? [];
  const effectiveTotalCount = totalCount ?? baseBanks.length;
  const accounts = vault?.accounts ?? [];
  const reverseMap = useMemo(() => buildBankAccountReverseMap(accounts), [accounts]);
  const effectiveLocalSearch = searchQuery === undefined ? localSearch.trim().toLowerCase() : '';

  const filteredBanks = useMemo(() => {
    if (!effectiveLocalSearch) return baseBanks;
    return baseBanks.filter((bank) => {
      const linkedNames = (reverseMap.get(bank.id) ?? [])
        .map((a) => `${a.serviceName} ${a.email}`)
        .join(' ');
      const haystack = [
        bank.bankName,
        bank.branchName,
        bank.branchCode ?? '',
        bank.accountHolder,
        bank.accountNumber.slice(-3),
        bank.onlineBanking?.notes ?? '',
        linkedNames,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(effectiveLocalSearch);
    });
  }, [baseBanks, effectiveLocalSearch, reverseMap]);

  const handleConfirmDelete = async () => {
    if (!deletingBank) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const targetId = deletingBank.id;
      await updateVault((prev) => ({
        ...prev,
        bankAccounts: prev.bankAccounts.filter((b) => b.id !== targetId),
        accounts: prev.accounts.map((acc) =>
          acc.linkedBankAccountId === targetId
            ? { ...acc, linkedBankAccountId: undefined }
            : acc
        ),
      }));
      setDeletingBank(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : '銀行口座の削除に失敗しました');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-100">銀行口座</h2>
          <p className="text-xs text-slate-400">
            全 {effectiveTotalCount} 口座 • 引き落とし先サービスを自動で逆引き表示します
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingBank(null);
            setIsModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors shadow-lg shadow-indigo-950/40"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>銀行口座を追加</span>
        </button>
      </div>

      {searchQuery === undefined && effectiveTotalCount > 0 && (
        <div className="relative">
          <Search
            className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder="銀行名・支店名・連携サービス名で検索..."
            className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-slate-900 border border-slate-800 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      )}

      {effectiveTotalCount === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 sm:p-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto">
            <Landmark className="w-6 h-6 text-emerald-400" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-base font-semibold text-slate-200">
              銀行口座がまだ登録されていません
            </p>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              ネットバンキングのID・パスワード・合言葉や暗証番号をまとめて暗号化保管できます。
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingBank(null);
              setIsModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>最初の銀行口座を追加</span>
          </button>
        </div>
      ) : filteredBanks.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center space-y-3">
          <p className="text-sm font-medium text-slate-300">
            条件に一致する銀行口座が見つかりません
          </p>
          {searchQuery === undefined && (
            <button
              type="button"
              onClick={() => setLocalSearch('')}
              className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors"
            >
              検索をリセット
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
          {filteredBanks.map((bank) => (
            <BankAccountItem
              key={bank.id}
              bank={bank}
              linkedAccounts={reverseMap.get(bank.id) ?? []}
              onEdit={(target) => {
                setEditingBank(target);
                setIsModalOpen(true);
              }}
              onDelete={(target) => {
                setDeleteError(null);
                setDeletingBank(target);
              }}
            />
          ))}
        </div>
      )}

      <BankAccountModal
        isOpen={isModalOpen}
        bankAccount={editingBank}
        onClose={() => {
          setIsModalOpen(false);
          setEditingBank(null);
        }}
      />

      {deletingBank && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-bank-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-rose-400" aria-hidden="true" />
              </div>
              <div>
                <h3 id="delete-bank-title" className="text-base font-bold text-slate-100">
                  銀行口座の削除
                </h3>
                <p className="mt-1 text-sm text-slate-300">
                  「{deletingBank.bankName}」を削除しますか？紐付けられているアカウントの引き落とし設定も解除されます。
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
                onClick={() => setDeletingBank(null)}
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
