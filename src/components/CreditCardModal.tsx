import React, { useEffect, useState } from 'react';
import { CreditCard, Eye, EyeOff, X } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { CreditCardEntry } from '../types/vault';

export interface CreditCardModalProps {
  isOpen: boolean;
  card?: CreditCardEntry | null;
  onClose: () => void;
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `cc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Modal dialog for adding or editing a credit card entry in the encrypted vault.
 */
export const CreditCardModal: React.FC<CreditCardModalProps> = ({
  isOpen,
  card,
  onClose,
}) => {
  const { updateVault } = useVault();

  const [label, setLabel] = useState('');
  const [cardholder, setCardholder] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [expireMonth, setExpireMonth] = useState('');
  const [expireYear, setExpireYear] = useState('');
  const [cvv, setCvv] = useState('');
  const [pin, setPin] = useState('');
  const [notes, setNotes] = useState('');

  const [showCvv, setShowCvv] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setLabel(card?.label ?? '');
    setCardholder(card?.cardholder ?? '');
    setCardNumber(card?.cardNumber ?? '');
    setExpireMonth(card?.expireMonth ?? '');
    setExpireYear(card?.expireYear ?? '');
    setCvv(card?.cvv ?? '');
    setPin(card?.pin ?? '');
    setNotes(card?.notes ?? '');
    setShowCvv(false);
    setShowPin(false);
    setError(null);
    setIsSaving(false);
  }, [isOpen, card]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedLabel = label.trim();
    const trimmedNumber = cardNumber.replace(/\s+/g, '');
    const trimmedMonth = expireMonth.trim();
    const trimmedYear = expireYear.trim();
    const trimmedCvv = cvv.trim();

    if (!trimmedLabel) {
      setError('カード名を入力してください');
      return;
    }
    if (!trimmedNumber) {
      setError('カード番号を入力してください');
      return;
    }
    if (!/^(0?[1-9]|1[0-2])$/.test(trimmedMonth)) {
      setError('有効期限（月）は01〜12で入力してください');
      return;
    }
    if (!/^\d{2,4}$/.test(trimmedYear)) {
      setError('有効期限（年）は2桁または4桁で入力してください');
      return;
    }
    if (!trimmedCvv) {
      setError('セキュリティコード（CVV）を入力してください');
      return;
    }

    const normalizedMonth = trimmedMonth.padStart(2, '0');
    const normalizedYear = trimmedYear.length === 4 ? trimmedYear.slice(-2) : trimmedYear;
    const now = new Date().toISOString();

    const entry: CreditCardEntry = {
      id: card?.id ?? generateId(),
      label: trimmedLabel,
      cardholder: cardholder.trim(),
      cardNumber: trimmedNumber,
      expireMonth: normalizedMonth,
      expireYear: normalizedYear,
      cvv: trimmedCvv,
      pin: pin.trim() || undefined,
      notes: notes.trim() || undefined,
      updatedAt: now,
    };

    setIsSaving(true);
    try {
      await updateVault((prev) => {
        const exists = prev.creditCards.some((c) => c.id === entry.id);
        const nextCards = exists
          ? prev.creditCards.map((c) => (c.id === entry.id ? entry : c))
          : [...prev.creditCards, entry];
        return {
          ...prev,
          creditCards: nextCards,
        };
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'カードの保存に失敗しました');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="credit-card-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-900/95 backdrop-blur-sm">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
              <CreditCard className="w-4 h-4 text-amber-400" aria-hidden="true" />
            </div>
            <h2 id="credit-card-modal-title" className="text-base font-bold text-slate-100">
              {card ? 'クレジットカードを編集' : 'クレジットカードを追加'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="cc-label" className="block text-xs font-medium text-slate-300 mb-1.5">
              カード名 <span className="text-rose-400">*</span>
            </label>
            <input
              id="cc-label"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="例: 三井住友ゴールド(NL)"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="cc-holder" className="block text-xs font-medium text-slate-300 mb-1.5">
              カード名義
            </label>
            <input
              id="cc-holder"
              type="text"
              value={cardholder}
              onChange={(e) => setCardholder(e.target.value)}
              placeholder="例: TARO YAMADA"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="cc-number" className="block text-xs font-medium text-slate-300 mb-1.5">
              カード番号 <span className="text-rose-400">*</span>
            </label>
            <input
              id="cc-number"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={cardNumber}
              onChange={(e) => setCardNumber(e.target.value)}
              placeholder="例: 4532 1234 5678 9012"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base font-mono text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="cc-exp-month" className="block text-xs font-medium text-slate-300 mb-1.5">
                有効期限（月） <span className="text-rose-400">*</span>
              </label>
              <input
                id="cc-exp-month"
                type="text"
                inputMode="numeric"
                maxLength={2}
                value={expireMonth}
                onChange={(e) => setExpireMonth(e.target.value)}
                placeholder="MM"
                className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-700 text-base font-mono text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label htmlFor="cc-exp-year" className="block text-xs font-medium text-slate-300 mb-1.5">
                有効期限（年） <span className="text-rose-400">*</span>
              </label>
              <input
                id="cc-exp-year"
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={expireYear}
                onChange={(e) => setExpireYear(e.target.value)}
                placeholder="YY"
                className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-700 text-base font-mono text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label htmlFor="cc-cvv" className="block text-xs font-medium text-slate-300 mb-1.5">
                セキュリティコード <span className="text-rose-400">*</span>
              </label>
              <div className="relative flex items-center">
                <input
                  id="cc-cvv"
                  type={showCvv ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  value={cvv}
                  onChange={(e) => setCvv(e.target.value)}
                  placeholder="CVV"
                  className="w-full min-h-[44px] pl-3 pr-10 rounded-xl bg-slate-950 border border-slate-700 text-base font-mono text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowCvv((prev) => !prev)}
                  aria-label={showCvv ? 'CVVを隠す' : 'CVVを表示'}
                  className="absolute right-1.5 p-2 text-slate-400 hover:text-slate-200"
                >
                  {showCvv ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="cc-pin" className="block text-xs font-medium text-slate-300 mb-1.5">
              暗証番号 (PIN)
            </label>
            <div className="relative flex items-center">
              <input
                id="cc-pin"
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="off"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="4桁の暗証番号（任意）"
                className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-slate-950 border border-slate-700 text-base font-mono text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                onClick={() => setShowPin((prev) => !prev)}
                aria-label={showPin ? '暗証番号を隠す' : '暗証番号を表示'}
                className="absolute right-1.5 p-2 text-slate-400 hover:text-slate-200"
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="cc-notes" className="block text-xs font-medium text-slate-300 mb-1.5">
              メモ
            </label>
            <textarea
              id="cc-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="引き落とし銀行口座や締め日・支払日メモなど"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium transition-colors"
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[44px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors disabled:opacity-50"
            >
              {isSaving ? '保存中...' : '保存する'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
