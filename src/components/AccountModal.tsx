import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { isValidBase32 } from '../services/totp';
import { AccountEntry } from '../types/vault';
import { PasswordGenerator } from './PasswordGenerator';
import { TotpBadge } from './TotpBadge';
import { copyWithAutoClear } from './AccountCard';

const CATEGORY_SUGGESTIONS = [
  '金融',
  '仕事',
  '開発',
  'SNS',
  'ショッピング',
  'エンタメ',
  'クラウド',
  '行政・公共',
  'その他',
];

const STORAGE_LOCATIONS: Array<{
  value: NonNullable<AccountEntry['passkeyDetails']>['storageLocation'];
  label: string;
}> = [
  { value: 'apple', label: 'Apple (iCloudキーチェーン)' },
  { value: 'google', label: 'Google パスワードマネージャー' },
  { value: 'device_local', label: '端末ローカル (Windows Hello等)' },
  { value: 'security_key', label: 'ハードウェアセキュリティキー' },
  { value: 'other', label: 'その他' },
];

function createAccountId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `acc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface AccountModalProps {
  isOpen: boolean;
  account?: AccountEntry | null;
  onClose: () => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  isOpen,
  account,
  onClose,
}) => {
  const { vault, updateVault } = useVault();
  const isEditing = Boolean(account);

  const [serviceName, setServiceName] = useState('');
  const [category, setCategory] = useState('');
  const [url, setUrl] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showGenerator, setShowGenerator] = useState(false);

  const [authType, setAuthType] = useState<AccountEntry['authType']>('password');
  const [passkeyEnabled, setPasskeyEnabled] = useState(false);
  const [storageLocation, setStorageLocation] =
    useState<NonNullable<AccountEntry['passkeyDetails']>['storageLocation']>('apple');
  const [locationNote, setLocationNote] = useState('');
  const [otherDeviceLoginNote, setOtherDeviceLoginNote] = useState('');

  const [totpSecret, setTotpSecret] = useState('');
  const [backupCodes, setBackupCodes] = useState('');
  const [securityQuestions, setSecurityQuestions] = useState<
    Array<{ question: string; answer: string }>
  >([]);
  const [revealedSqAnswers, setRevealedSqAnswers] = useState<Record<number, boolean>>({});

  const [linkedCreditCardId, setLinkedCreditCardId] = useState('');
  const [linkedBankAccountId, setLinkedBankAccountId] = useState('');
  const [subscriptionNote, setSubscriptionNote] = useState('');
  const [notes, setNotes] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const emailSuggestions = useMemo(() => {
    const set = new Set<string>();
    (vault?.emails ?? []).forEach((e) => {
      if (e.trim()) set.add(e.trim());
    });
    (vault?.accounts ?? []).forEach((acc) => {
      if (acc.email.trim()) set.add(acc.email.trim());
    });
    return Array.from(set);
  }, [vault?.emails, vault?.accounts]);

  useEffect(() => {
    if (!isOpen) return;

    if (account) {
      setServiceName(account.serviceName);
      setCategory(account.category);
      setUrl(account.url ?? '');
      setEmail(account.email);
      setUsername(account.username ?? '');
      setPassword(account.password ?? '');
      setAuthType(account.authType);
      setPasskeyEnabled(Boolean(account.passkeyDetails?.enabled));
      setStorageLocation(account.passkeyDetails?.storageLocation ?? 'apple');
      setLocationNote(account.passkeyDetails?.locationNote ?? '');
      setOtherDeviceLoginNote(account.passkeyDetails?.otherDeviceLoginNote ?? '');
      setTotpSecret(account.totpSecret ?? '');
      setBackupCodes(account.backupCodes ?? '');
      setSecurityQuestions(
        account.securityQuestions ? account.securityQuestions.map((q) => ({ ...q })) : []
      );
      setLinkedCreditCardId(account.linkedCreditCardId ?? '');
      setLinkedBankAccountId(account.linkedBankAccountId ?? '');
      setSubscriptionNote(account.subscriptionNote ?? '');
      setNotes(account.notes ?? '');
    } else {
      setServiceName('');
      setCategory('');
      setUrl('');
      setEmail('');
      setUsername('');
      setPassword('');
      setAuthType('password');
      setPasskeyEnabled(false);
      setStorageLocation('apple');
      setLocationNote('');
      setOtherDeviceLoginNote('');
      setTotpSecret('');
      setBackupCodes('');
      setSecurityQuestions([]);
      setLinkedCreditCardId('');
      setLinkedBankAccountId('');
      setSubscriptionNote('');
      setNotes('');
    }

    setShowPassword(false);
    setShowGenerator(false);
    setRevealedSqAnswers({});
    setError(null);
    setIsSubmitting(false);
  }, [isOpen, account]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) {
    return null;
  }

  const trimmedTotp = totpSecret.trim();
  const isTotpInvalid = trimmedTotp !== '' && !isValidBase32(trimmedTotp);

  const handleAddSecurityQuestion = () => {
    setSecurityQuestions((prev) => [...prev, { question: '', answer: '' }]);
  };

  const handleUpdateSecurityQuestion = (
    index: number,
    field: 'question' | 'answer',
    value: string
  ) => {
    setSecurityQuestions((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );
  };

  const handleRemoveSecurityQuestion = (index: number) => {
    setSecurityQuestions((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedService = serviceName.trim();
    if (!trimmedService) {
      setError('サービス名を入力してください');
      return;
    }

    if (isTotpInvalid) {
      setError('TOTPシークレットは有効なBase32形式（A-Z, 2-7）で入力してください');
      return;
    }

    const cleanedQuestions = securityQuestions
      .map((item) => ({
        question: item.question.trim(),
        answer: item.answer.trim(),
      }))
      .filter((item) => item.question !== '' || item.answer !== '');

    const trimmedEmail = email.trim();
    const trimmedOtherNote = otherDeviceLoginNote.trim();
    const trimmedLocationNote = locationNote.trim();

    const entry: AccountEntry = {
      id: account?.id ?? createAccountId(),
      serviceName: trimmedService,
      category: category.trim() || 'その他',
      url: url.trim() || undefined,
      email: trimmedEmail,
      username: username.trim() || undefined,
      password: password || undefined,
      authType,
      passkeyDetails:
        passkeyEnabled || trimmedOtherNote || trimmedLocationNote
          ? {
              enabled: passkeyEnabled,
              storageLocation,
              locationNote: trimmedLocationNote || undefined,
              otherDeviceLoginNote: trimmedOtherNote || undefined,
            }
          : undefined,
      totpSecret: trimmedTotp || undefined,
      backupCodes: backupCodes.trim() || undefined,
      securityQuestions: cleanedQuestions.length > 0 ? cleanedQuestions : undefined,
      linkedCreditCardId: linkedCreditCardId || undefined,
      linkedBankAccountId: linkedBankAccountId || undefined,
      subscriptionNote: subscriptionNote.trim() || undefined,
      notes: notes.trim() || undefined,
      updatedAt: new Date().toISOString(),
    };

    setIsSubmitting(true);
    try {
      await updateVault((prev) => {
        const exists = prev.accounts.some((a) => a.id === entry.id);
        const nextAccounts = exists
          ? prev.accounts.map((a) => (a.id === entry.id ? entry : a))
          : [entry, ...prev.accounts];

        const nextEmails =
          trimmedEmail && !prev.emails.includes(trimmedEmail)
            ? [...prev.emails, trimmedEmail]
            : prev.emails;

        return {
          ...prev,
          emails: nextEmails,
          accounts: nextAccounts,
        };
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'アカウント情報の保存に失敗しました'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputClass =
    'w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        {/* Modal Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/95 backdrop-blur px-4 sm:px-6 py-4">
          <h2 id="account-modal-title" className="text-lg font-bold text-slate-100">
            {isEditing ? 'アカウントを編集' : 'アカウントを追加'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="閉じる"
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-5">
          {error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Basic Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="acc-service-name"
                className="block text-sm font-medium text-slate-300 mb-1.5"
              >
                サービス名 <span className="text-rose-400">*</span>
              </label>
              <input
                id="acc-service-name"
                type="text"
                required
                value={serviceName}
                onChange={(e) => setServiceName(e.target.value)}
                placeholder="例: Google, Amazon, 三井住友銀行"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor="acc-category"
                className="block text-sm font-medium text-slate-300 mb-1.5"
              >
                カテゴリ
              </label>
              <input
                id="acc-category"
                type="text"
                list="account-category-suggestions"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="例: 金融, 仕事, SNS"
                className={inputClass}
              />
              <datalist id="account-category-suggestions">
                {CATEGORY_SUGGESTIONS.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <label
              htmlFor="acc-url"
              className="block text-sm font-medium text-slate-300 mb-1.5"
            >
              ログインURL
            </label>
            <input
              id="acc-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              className={inputClass}
            />
          </div>

          {/* Credentials */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="acc-email"
                className="block text-sm font-medium text-slate-300 mb-1.5"
              >
                メールアドレス
              </label>
              <input
                id="acc-email"
                type="email"
                list="account-email-suggestions"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="user@example.com"
                className={inputClass}
              />
              <datalist id="account-email-suggestions">
                {emailSuggestions.map((em) => (
                  <option key={em} value={em} />
                ))}
              </datalist>
              {emailSuggestions.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {emailSuggestions.slice(0, 4).map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setEmail(em)}
                      className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-300 transition-colors"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="acc-username"
                className="block text-sm font-medium text-slate-300 mb-1.5"
              >
                ユーザーID / ユーザー名
              </label>
              <input
                id="acc-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="任意のID"
                className={inputClass}
              />
            </div>
          </div>

          {/* Password + Generator */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="acc-password"
                className="block text-sm font-medium text-slate-300"
              >
                パスワード
              </label>
              <button
                type="button"
                onClick={() => setShowGenerator((prev) => !prev)}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-xs font-medium transition-colors"
              >
                <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{showGenerator ? '生成器を閉じる' : 'パスワード生成'}</span>
              </button>
            </div>
            <div className="relative">
              <input
                id="acc-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="パスワードを入力または生成"
                className={`${inputClass} pr-12 font-mono`}
              />
              <button
                type="button"
                aria-label={showPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-w-[40px] min-h-[40px] text-slate-400 hover:text-slate-200"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>

            {showGenerator && (
              <PasswordGenerator
                onCopy={(pw) => copyWithAutoClear(pw, { isSensitive: true })}
                onSelectPassword={(pw) => {
                  setPassword(pw);
                  setShowGenerator(false);
                }}
              />
            )}
          </div>

          {/* Auth Type & Passkey Tracking */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div>
                <label
                  htmlFor="acc-auth-type"
                  className="block text-sm font-medium text-slate-300 mb-1.5"
                >
                  主な認証方式
                </label>
                <select
                  id="acc-auth-type"
                  value={authType}
                  onChange={(e) =>
                    setAuthType(e.target.value as AccountEntry['authType'])
                  }
                  className={inputClass}
                >
                  <option value="password">パスワード</option>
                  <option value="passkey">パスキー</option>
                  <option value="totp_only">TOTP認証</option>
                  <option value="other">その他</option>
                </select>
              </div>

              <label className="flex items-center gap-3 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-800 bg-slate-900 cursor-pointer sm:mt-6">
                <input
                  type="checkbox"
                  checked={passkeyEnabled}
                  onChange={(e) => setPasskeyEnabled(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-600 bg-slate-950 text-emerald-500 focus:ring-emerald-500"
                />
                <span className="text-sm font-medium text-slate-200">
                  パスキーを有効化
                </span>
              </label>
            </div>

            {passkeyEnabled && (
              <div className="space-y-3 pt-2 border-t border-slate-800">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="acc-passkey-location"
                      className="block text-xs font-medium text-slate-300 mb-1"
                    >
                      保存場所
                    </label>
                    <select
                      id="acc-passkey-location"
                      value={storageLocation}
                      onChange={(e) =>
                        setStorageLocation(
                          e.target.value as NonNullable<
                            AccountEntry['passkeyDetails']
                          >['storageLocation']
                        )
                      }
                      className={inputClass}
                    >
                      {STORAGE_LOCATIONS.map((loc) => (
                        <option key={loc.value} value={loc.value}>
                          {loc.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="acc-passkey-location-note"
                      className="block text-xs font-medium text-slate-300 mb-1"
                    >
                      登録端末・補足メモ
                    </label>
                    <input
                      id="acc-passkey-location-note"
                      type="text"
                      value={locationNote}
                      onChange={(e) => setLocationNote(e.target.value)}
                      placeholder="例: iPhone 15 Pro / MacBook Pro"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="acc-passkey-other-device"
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    別端末でのログイン方法（Windows / 別OS向け）
                  </label>
                  <textarea
                    id="acc-passkey-other-device"
                    rows={2}
                    value={otherDeviceLoginNote}
                    onChange={(e) => setOtherDeviceLoginNote(e.target.value)}
                    placeholder="例: Windowsからはパスワード＋TOTPでログイン／QRコードでiPhone読み取り"
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            )}
          </div>

          {/* TOTP & Backup Codes */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
            <div>
              <label
                htmlFor="acc-totp-secret"
                className="block text-sm font-medium text-slate-300 mb-1.5"
              >
                TOTPシークレット（2段階認証キー / Base32）
              </label>
              <input
                id="acc-totp-secret"
                type="text"
                value={totpSecret}
                onChange={(e) => setTotpSecret(e.target.value)}
                placeholder="例: JBSWY3DPEHPK3PXP"
                className={`${inputClass} font-mono`}
              />
              {isTotpInvalid && (
                <p className="mt-1.5 text-xs text-rose-400">
                  Base32形式（A-Z, 2-7）で入力してください
                </p>
              )}
            </div>

            {trimmedTotp !== '' && !isTotpInvalid && (
              <div>
                <p className="text-xs text-slate-400 mb-1.5">ライブプレビュー</p>
                <TotpBadge
                  secret={trimmedTotp}
                  compact
                  onCopy={(code) => copyWithAutoClear(code, { isSensitive: true })}
                />
              </div>
            )}

            <div>
              <label
                htmlFor="acc-backup-codes"
                className="block text-sm font-medium text-slate-300 mb-1.5"
              >
                バックアップコード / リカバリーコード
              </label>
              <textarea
                id="acc-backup-codes"
                rows={2}
                value={backupCodes}
                onChange={(e) => setBackupCodes(e.target.value)}
                placeholder="1行ごとにバックアップコードを記録"
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-base font-mono text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Dynamic Security Questions */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-slate-300">
                秘密の質問と回答
              </span>
              <button
                type="button"
                onClick={handleAddSecurityQuestion}
                className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>秘密の質問を追加</span>
              </button>
            </div>

            {securityQuestions.length === 0 ? (
              <p className="text-xs text-slate-500">
                登録された秘密の質問はありません
              </p>
            ) : (
              <div className="space-y-3">
                {securityQuestions.map((item, idx) => {
                  const isShown = Boolean(revealedSqAnswers[idx]);
                  return (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-800 bg-slate-900 p-3 space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={item.question}
                          onChange={(e) =>
                            handleUpdateSecurityQuestion(idx, 'question', e.target.value)
                          }
                          placeholder="質問（例: 出身地は？）"
                          className={inputClass}
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveSecurityQuestion(idx)}
                          aria-label="秘密の質問を削除"
                          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          type={isShown ? 'text' : 'password'}
                          value={item.answer}
                          onChange={(e) =>
                            handleUpdateSecurityQuestion(idx, 'answer', e.target.value)
                          }
                          placeholder="回答"
                          className={`${inputClass} pr-12`}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedSqAnswers((prev) => ({
                              ...prev,
                              [idx]: !prev[idx],
                            }))
                          }
                          aria-label={isShown ? '回答を隠す' : '回答を表示'}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-w-[40px] min-h-[40px] text-slate-400 hover:text-slate-200"
                        >
                          {isShown ? (
                            <EyeOff className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <Eye className="w-4 h-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Linked Payment & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="acc-linked-card"
                className="block text-sm font-medium text-slate-300 mb-1.5"
              >
                紐付けクレジットカード
              </label>
              <select
                id="acc-linked-card"
                value={linkedCreditCardId}
                onChange={(e) => setLinkedCreditCardId(e.target.value)}
                className={inputClass}
              >
                <option value="">未選択</option>
                {(vault?.creditCards ?? []).map((card) => (
                  <option key={card.id} value={card.id}>
                    {card.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="acc-linked-bank"
                className="block text-sm font-medium text-slate-300 mb-1.5"
              >
                紐付け銀行口座
              </label>
              <select
                id="acc-linked-bank"
                value={linkedBankAccountId}
                onChange={(e) => setLinkedBankAccountId(e.target.value)}
                className={inputClass}
              >
                <option value="">未選択</option>
                {(vault?.bankAccounts ?? []).map((bank) => (
                  <option key={bank.id} value={bank.id}>
                    {bank.bankName} ({bank.branchName})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="acc-subscription-note"
              className="block text-sm font-medium text-slate-300 mb-1.5"
            >
              契約・サブスクメモ
            </label>
            <input
              id="acc-subscription-note"
              type="text"
              value={subscriptionNote}
              onChange={(e) => setSubscriptionNote(e.target.value)}
              placeholder="例: 月額 ¥1,380 / 毎月15日更新"
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="acc-notes"
              className="block text-sm font-medium text-slate-300 mb-1.5"
            >
              その他メモ
            </label>
            <textarea
              id="acc-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ログイン時の注意点や契約情報など"
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Footer Buttons */}
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="min-h-[44px] px-5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium transition-colors"
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-[44px] px-6 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors disabled:opacity-50"
            >
              {isSubmitting ? '保存中...' : '保存する'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
