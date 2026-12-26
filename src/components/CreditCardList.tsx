import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  CreditCard,
  Edit3,
  Eye,
  EyeOff,
  Link2,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { AccountEntry, CreditCardEntry } from '../types/vault';
import { copyWithAutoClear } from './AccountCard';
import { CreditCardModal } from './CreditCardModal';
import {
  buildCreditCardReverseMap,
  formatCardNumberDisplay,
  maskCardNumber,
} from '../utils/reverseLookup';

export interface CreditCardListProps {
  creditCards?: CreditCardEntry[];
  searchQuery?: string;
  totalCount?: number;
}

interface CreditCardItemProps {
  card: CreditCardEntry;
  linkedAccounts: AccountEntry[];
  onEdit: (card: CreditCardEntry) => void;
  onDelete: (card: CreditCardEntry) => void;
}

const CreditCardItem: React.FC<CreditCardItemProps> = ({
  card,
  linkedAccounts,
  onEdit,
  onDelete,
}) => {
  const [showNumber, setShowNumber] = useState(false);
  const [showCvv, setShowCvv] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const handleCopy = async (key: string, value: string) => {
    const ok = await copyWithAutoClear(value, { isSensitive: true });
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

  return (
    <article className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5 flex flex-col gap-4 shadow-lg">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
            <CreditCard className="w-5 h-5 text-amber-400" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-100 truncate">{card.label}</h3>
            {card.cardholder && (
              <p className="text-xs text-slate-400 truncate">{card.cardholder}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onEdit(card)}
            aria-label={`${card.label}を編集`}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-indigo-300 hover:bg-slate-800 transition-colors"
          >
            <Edit3 className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(card)}
            aria-label={`${card.label}を削除`}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Card Number */}
      <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="block text-[11px] font-medium text-slate-400">カード番号</span>
            <span className="block mt-0.5 text-sm font-mono text-slate-100 tracking-wider break-all">
              {showNumber ? formatCardNumberDisplay(card.cardNumber) : maskCardNumber(card.cardNumber)}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowNumber((prev) => !prev)}
              aria-label={showNumber ? 'カード番号を隠す' : 'カード番号を表示'}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
            >
              {showNumber ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => void handleCopy('number', card.cardNumber.replace(/\s+/g, ''))}
              aria-label="カード番号をコピー"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-indigo-300 hover:bg-slate-800 transition-colors"
            >
              {copiedKey === 'number' ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Expiry, CVV, PIN */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2">
          <span className="block text-[11px] text-slate-400">有効期限</span>
          <span className="block mt-0.5 text-sm font-mono text-slate-100">
            {card.expireMonth} / {card.expireYear}
          </span>
        </div>

        <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2 flex items-center justify-between gap-1">
          <div className="min-w-0">
            <span className="block text-[11px] text-slate-400">CVV</span>
            <span className="block mt-0.5 text-sm font-mono text-slate-100">
              {showCvv ? card.cvv : '•••'}
            </span>
          </div>
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setShowCvv((prev) => !prev)}
              aria-label={showCvv ? 'CVVを隠す' : 'CVVを表示'}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100"
            >
              {showCvv ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => void handleCopy('cvv', card.cvv)}
              aria-label="CVVをコピー"
              className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-300"
            >
              {copiedKey === 'cvv' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {card.pin && (
          <div className="col-span-2 sm:col-span-1 rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2 flex items-center justify-between gap-1">
            <div className="min-w-0">
              <span className="block text-[11px] text-slate-400">暗証番号</span>
              <span className="block mt-0.5 text-sm font-mono text-slate-100">
                {showPin ? card.pin : '••••'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowPin((prev) => !prev)}
              aria-label={showPin ? '暗証番号を隠す' : '暗証番号を表示'}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 shrink-0"
            >
              {showPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}
      </div>

      {/* Reverse Lookup: Linked Accounts */}
      <div className="rounded-xl bg-slate-950/50 border border-slate-800/80 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
            <Link2 className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
            <span>登録中のサービス</span>
          </div>
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
            {linkedAccounts.length}件
          </span>
        </div>

        {linkedAccounts.length === 0 ? (
          <p className="text-xs text-slate-500">登録サービスなし</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {linkedAccounts.map((acc) => (
              <li
                key={acc.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/25 text-xs text-indigo-200"
              >
                <span className="font-medium">{acc.serviceName}</span>
                {acc.subscriptionNote && (
                  <span className="text-[10px] text-indigo-300/80">({acc.subscriptionNote})</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {card.notes && (
        <p className="text-xs text-slate-400 whitespace-pre-wrap border-t border-slate-800/80 pt-3">
          {card.notes}
        </p>
      )}
    </article>
  );
};

export const CreditCardList: React.FC<CreditCardListProps> = ({
  creditCards,
  searchQuery,
  totalCount,
}) => {
  const { vault, updateVault } = useVault();
  const [localSearch, setLocalSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCardEntry | null>(null);
  const [deletingCard, setDeletingCard] = useState<CreditCardEntry | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const baseCards = creditCards ?? vault?.creditCards ?? [];
  const effectiveTotalCount = totalCount ?? baseCards.length;
  const accounts = vault?.accounts ?? [];
  const reverseMap = useMemo(() => buildCreditCardReverseMap(accounts), [accounts]);
  const effectiveLocalSearch = searchQuery === undefined ? localSearch.trim().toLowerCase() : '';

  const filteredCards = useMemo(() => {
    if (!effectiveLocalSearch) return baseCards;
    return baseCards.filter((card) => {
      const linkedNames = (reverseMap.get(card.id) ?? [])
        .map((a) => `${a.serviceName} ${a.email}`)
        .join(' ');
      const haystack = [
        card.label,
        card.cardholder,
        card.cardNumber.replace(/\s+/g, '').slice(-4),
        card.notes ?? '',
        linkedNames,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(effectiveLocalSearch);
    });
  }, [baseCards, effectiveLocalSearch, reverseMap]);

  const handleConfirmDelete = async () => {
    if (!deletingCard) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const targetId = deletingCard.id;
      await updateVault((prev) => ({
        ...prev,
        creditCards: prev.creditCards.filter((c) => c.id !== targetId),
        accounts: prev.accounts.map((acc) =>
          acc.linkedCreditCardId === targetId
            ? { ...acc, linkedCreditCardId: undefined }
            : acc
        ),
      }));
      setDeletingCard(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'カードの削除に失敗しました');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <section className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-100">クレジットカード</h2>
          <p className="text-xs text-slate-400">
            全 {effectiveTotalCount} 枚 • どのサイトに登録中か自動で逆引き表示します
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingCard(null);
            setIsModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors shadow-lg shadow-indigo-950/40"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>カードを追加</span>
        </button>
      </div>

      {/* Local Search (hidden when controlled by global search) */}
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
            placeholder="カード名・末尾4桁・登録サービス名で検索..."
            className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-slate-900 border border-slate-800 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      )}

      {/* List / Empty states */}
      {effectiveTotalCount === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 sm:p-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mx-auto">
            <CreditCard className="w-6 h-6 text-amber-400" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-base font-semibold text-slate-200">
              クレジットカードがまだ登録されていません
            </p>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              カード情報を登録しておくと、アカウント側で紐付けた際に「どのサイトにどのカードを登録したか」を逆引きできるようになります。
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingCard(null);
              setIsModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>最初のカードを追加</span>
          </button>
        </div>
      ) : filteredCards.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center space-y-3">
          <p className="text-sm font-medium text-slate-300">
            条件に一致するカードが見つかりません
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
          {filteredCards.map((card) => (
            <CreditCardItem
              key={card.id}
              card={card}
              linkedAccounts={reverseMap.get(card.id) ?? []}
              onEdit={(target) => {
                setEditingCard(target);
                setIsModalOpen(true);
              }}
              onDelete={(target) => {
                setDeleteError(null);
                setDeletingCard(target);
              }}
            />
          ))}
        </div>
      )}

      {/* Add / Edit Modal */}
      <CreditCardModal
        isOpen={isModalOpen}
        card={editingCard}
        onClose={() => {
          setIsModalOpen(false);
          setEditingCard(null);
        }}
      />

      {/* Delete Confirmation Modal */}
      {deletingCard && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-card-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-rose-400" aria-hidden="true" />
              </div>
              <div>
                <h3 id="delete-card-title" className="text-base font-bold text-slate-100">
                  クレジットカードの削除
                </h3>
                <p className="mt-1 text-sm text-slate-300">
                  「{deletingCard.label}」を削除しますか？紐付けられているアカウントのカード設定も解除されます。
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
                onClick={() => setDeletingCard(null)}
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
