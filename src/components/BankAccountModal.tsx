import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Landmark, Plus, Trash2, X } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { BankAccountEntry } from '../types/vault';

export interface BankAccountModalProps {
  isOpen: boolean;
  bankAccount?: BankAccountEntry | null;
  onClose: () => void;
}

interface SecurityQuestionDraft {
  question: string;
  answer: string;
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `bank-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Modal dialog for adding or editing a bank account entry and its online banking credentials.
 */
export const BankAccountModal: React.FC<BankAccountModalProps> = ({
  isOpen,
  bankAccount,
  onClose,
}) => {
  const { updateVault } = useVault();

  const [bankName, setBankName] = useState('');
  const [branchName, setBranchName] = useState('');
  const [branchCode, setBranchCode] = useState('');
  const [accountType, setAccountType] = useState<BankAccountEntry['accountType']>('ordinary');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');

  const [loginId, setLoginId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [cardPin, setCardPin] = useState('');
  const [onlineNotes, setOnlineNotes] = useState('');
  const [securityQuestions, setSecurityQuestions] = useState<SecurityQuestionDraft[]>([]);

  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showCardPin, setShowCardPin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setBankName(bankAccount?.bankName ?? '');
    setBranchName(bankAccount?.branchName ?? '');
    setBranchCode(bankAccount?.branchCode ?? '');
    setAccountType(bankAccount?.accountType ?? 'ordinary');
    setAccountNumber(bankAccount?.accountNumber ?? '');
    setAccountHolder(bankAccount?.accountHolder ?? '');

    setLoginId(bankAccount?.onlineBanking?.loginId ?? '');
    setLoginPassword(bankAccount?.onlineBanking?.loginPassword ?? '');
    setCardPin(bankAccount?.onlineBanking?.cardPin ?? '');
    setOnlineNotes(bankAccount?.onlineBanking?.notes ?? '');
    setSecurityQuestions(
      bankAccount?.onlineBanking?.securityQuestions?.map((q) => ({ ...q })) ?? []
    );

    setShowLoginPassword(false);
    setShowCardPin(false);
    setError(null);
    setIsSaving(false);
  }, [isOpen, bankAccount]);

  if (!isOpen) return null;

  const handleAddQuestion = () => {
    setSecurityQuestions((prev) => [...prev, { question: '', answer: '' }]);
  };

  const handleUpdateQuestion = (
    index: number,
    field: 'question' | 'answer',
    value: string
  ) => {
    setSecurityQuestions((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );
  };

  const handleRemoveQuestion = (index: number) => {
    setSecurityQuestions((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedBank = bankName.trim();
    const trimmedBranch = branchName.trim();
    const trimmedNumber = accountNumber.trim();
    const trimmedHolder = accountHolder.trim();

    if (!trimmedBank) {
      setError('銀行名を入力してください');
      return;
    }
    if (!trimmedBranch) {
      setError('支店名を入力してください');
      return;
    }
    if (!trimmedNumber) {
      setError('口座番号を入力してください');
      return;
    }

    const cleanedQuestions = securityQuestions
      .map((item) => ({
        question: item.question.trim(),
        answer: item.answer.trim(),
      }))
      .filter((item) => item.question.length > 0 || item.answer.length > 0);

    const hasIncompleteQuestion = cleanedQuestions.some(
      (item) => !item.question || !item.answer
    );
    if (hasIncompleteQuestion) {
      setError('秘密の質問と回答の両方を入力してください');
      return;
    }

    const hasOnlineData =
      loginId.trim() ||
      loginPassword ||
      cardPin.trim() ||
      onlineNotes.trim() ||
      cleanedQuestions.length > 0;

    const entry: BankAccountEntry = {
      id: bankAccount?.id ?? generateId(),
      bankName: trimmedBank,
      branchName: trimmedBranch,
      branchCode: branchCode.trim() || undefined,
      accountType,
      accountNumber: trimmedNumber,
      accountHolder: trimmedHolder,
      onlineBanking: hasOnlineData
        ? {
            loginId: loginId.trim() || undefined,
            loginPassword: loginPassword || undefined,
            cardPin: cardPin.trim() || undefined,
            securityQuestions: cleanedQuestions.length > 0 ? cleanedQuestions : undefined,
            notes: onlineNotes.trim() || undefined,
          }
        : undefined,
      updatedAt: new Date().toISOString(),
    };

    setIsSaving(true);
    try {
      await updateVault((prev) => {
        const exists = prev.bankAccounts.some((b) => b.id === entry.id);
        const nextBanks = exists
          ? prev.bankAccounts.map((b) => (b.id === entry.id ? entry : b))
          : [...prev.bankAccounts, entry];
        return {
          ...prev,
          bankAccounts: nextBanks,
        };
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '銀行口座の保存に失敗しました');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bank-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-900/95 backdrop-blur-sm">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <Landmark className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            </div>
            <h2 id="bank-modal-title" className="text-base font-bold text-slate-100">
              {bankAccount ? '銀行口座を編集' : '銀行口座を追加'}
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
            <label htmlFor="bank-name" className="block text-xs font-medium text-slate-300 mb-1.5">
              銀行名 <span className="text-rose-400">*</span>
            </label>
            <input
              id="bank-name"
              type="text"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              placeholder="例: 三井住友銀行"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label htmlFor="bank-branch" className="block text-xs font-medium text-slate-300 mb-1.5">
                支店名 <span className="text-rose-400">*</span>
              </label>
              <input
                id="bank-branch"
                type="text"
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
                placeholder="例: 渋谷支店"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label htmlFor="bank-branch-code" className="block text-xs font-medium text-slate-300 mb-1.5">
                店番
              </label>
              <input
                id="bank-branch-code"
                type="text"
                inputMode="numeric"
                value={branchCode}
                onChange={(e) => setBranchCode(e.target.value)}
                placeholder="123"
                className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-700 text-base font-mono text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="bank-type" className="block text-xs font-medium text-slate-300 mb-1.5">
                口座種別
              </label>
              <select
                id="bank-type"
                value={accountType}
                onChange={(e) => setAccountType(e.target.value as BankAccountEntry['accountType'])}
                className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="ordinary">普通</option>
                <option value="current">当座</option>
                <option value="savings">貯蓄</option>
              </select>
            </div>

            <div>
              <label htmlFor="bank-number" className="block text-xs font-medium text-slate-300 mb-1.5">
                口座番号 <span className="text-rose-400">*</span>
              </label>
              <input
                id="bank-number"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder="1234567"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base font-mono text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="bank-holder" className="block text-xs font-medium text-slate-300 mb-1.5">
              口座名義
            </label>
            <input
              id="bank-holder"
              type="text"
              value={accountHolder}
              onChange={(e) => setAccountHolder(e.target.value)}
              placeholder="例: ヤマダ タロウ"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Online Banking Section */}
          <div className="pt-2 border-t border-slate-800 space-y-3">
            <h3 className="text-xs font-semibold text-slate-300">
              ネットバンキング・暗証番号
            </h3>

            <div>
              <label htmlFor="bank-login-id" className="block text-xs font-medium text-slate-300 mb-1.5">
                ネットバンキングID / 契約者番号
              </label>
              <input
                id="bank-login-id"
                type="text"
                autoComplete="off"
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                placeholder="契約者番号やログインID"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base font-mono text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="bank-login-pass" className="block text-xs font-medium text-slate-300 mb-1.5">
                  ログインパスワード
                </label>
                <div className="relative flex items-center">
                  <input
                    id="bank-login-pass"
                    type={showLoginPassword ? 'text' : 'password'}
                    autoComplete="off"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="ネットバンキング用"
                    className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-slate-950 border border-slate-700 text-base font-mono text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    aria-label={showLoginPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                    className="absolute right-1.5 p-2 text-slate-400 hover:text-slate-200"
                  >
                    {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="bank-card-pin" className="block text-xs font-medium text-slate-300 mb-1.5">
                  キャッシュカード暗証番号
                </label>
                <div className="relative flex items-center">
                  <input
                    id="bank-card-pin"
                    type={showCardPin ? 'text' : 'password'}
                    inputMode="numeric"
                    autoComplete="off"
                    value={cardPin}
                    onChange={(e) => setCardPin(e.target.value)}
                    placeholder="4桁の暗証番号"
                    className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-slate-950 border border-slate-700 text-base font-mono text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCardPin((prev) => !prev)}
                    aria-label={showCardPin ? '暗証番号を隠す' : '暗証番号を表示'}
                    className="absolute right-1.5 p-2 text-slate-400 hover:text-slate-200"
                  >
                    {showCardPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Security Questions */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-300">合言葉・秘密の質問</span>
                <button
                  type="button"
                  onClick={handleAddQuestion}
                  className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-indigo-300 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>秘密の質問を追加</span>
                </button>
              </div>

              {securityQuestions.map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">質問 {idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveQuestion(idx)}
                      aria-label={`質問 ${idx + 1} を削除`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={item.question}
                    onChange={(e) => handleUpdateQuestion(idx, 'question', e.target.value)}
                    placeholder="質問（例: 母親の旧姓は？）"
                    className="w-full min-h-[44px] px-3 rounded-lg bg-slate-950 border border-slate-700 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <input
                    type="text"
                    value={item.answer}
                    onChange={(e) => handleUpdateQuestion(idx, 'answer', e.target.value)}
                    placeholder="回答"
                    className="w-full min-h-[44px] px-3 rounded-lg bg-slate-950 border border-slate-700 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              ))}
            </div>

            <div>
              <label htmlFor="bank-notes" className="block text-xs font-medium text-slate-300 mb-1.5">
                メモ
              </label>
              <textarea
                id="bank-notes"
                rows={2}
                value={onlineNotes}
                onChange={(e) => setOnlineNotes(e.target.value)}
                placeholder="ワンタイムパスワードアプリや振込限度額などのメモ"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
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
