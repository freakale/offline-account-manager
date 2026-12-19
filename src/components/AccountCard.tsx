import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  HelpCircle,
  KeyRound,
  Landmark,
  Mail,
  Repeat,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import { AccountEntry, BankAccountEntry, CreditCardEntry } from '../types/vault';
import { TotpBadge } from './TotpBadge';

export const CLIPBOARD_AUTO_CLEAR_MS = 30_000;

let activeClipboardClearTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Copies text to the system clipboard and, for sensitive values, schedules a
 * best-effort clipboard clear after 30 seconds if the clipboard still holds the value.
 */
export async function copyWithAutoClear(
  text: string,
  options: { isSensitive?: boolean; clearAfterMs?: number } = {}
): Promise<boolean> {
  const { isSensitive = true, clearAfterMs = CLIPBOARD_AUTO_CLEAR_MS } = options;

  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
    return false;
  }

  try {
    await navigator.clipboard.writeText(text);
  } catch {
    return false;
  }

  if (activeClipboardClearTimer !== null) {
    clearTimeout(activeClipboardClearTimer);
    activeClipboardClearTimer = null;
  }

  if (isSensitive) {
    const copiedValue = text;
    activeClipboardClearTimer = setTimeout(() => {
      activeClipboardClearTimer = null;
      void (async () => {
        try {
          if (typeof navigator.clipboard?.readText === 'function') {
            const current = await navigator.clipboard.readText();
            if (current !== copiedValue) {
              return;
            }
          }
          await navigator.clipboard?.writeText('');
        } catch {
          // Best-effort clear; ignore permission/focus errors in unsupported browsers
        }
      })();
    }, clearAfterMs);
  }

  return true;
}

function isSafeHttpUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const PASSKEY_STORAGE_LABELS: Record<
  NonNullable<AccountEntry['passkeyDetails']>['storageLocation'],
  { badge: string; detail: string }
> = {
  apple: { badge: '[Apple]', detail: 'Apple (iCloudキーチェーン)' },
  google: { badge: '[Google]', detail: 'Google パスワードマネージャー' },
  device_local: { badge: '[Local]', detail: '端末ローカル' },
  security_key: { badge: '[セキュリティキー]', detail: 'ハードウェアセキュリティキー' },
  other: { badge: '[その他]', detail: 'その他' },
};

const AUTH_TYPE_LABELS: Record<AccountEntry['authType'], string> = {
  password: 'パスワード',
  passkey: 'パスキー中心',
  totp_only: 'TOTP認証',
  other: 'その他',
};

export interface AccountCardProps {
  account: AccountEntry;
  creditCards?: CreditCardEntry[];
  bankAccounts?: BankAccountEntry[];
  onEdit: (account: AccountEntry) => void;
  onDelete: (account: AccountEntry) => void;
}

export const AccountCard: React.FC<AccountCardProps> = ({
  account,
  creditCards = [],
  bankAccounts = [],
  onEdit,
  onDelete,
}) => {
  const [showPassword, setShowPassword] = useState(false);
  const [showBackupCodes, setShowBackupCodes] = useState(false);
  const [revealedAnswers, setRevealedAnswers] = useState<Record<number, boolean>>({});
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const handleCopyField = async (fieldKey: string, value: string, isSensitive = true) => {
    const ok = await copyWithAutoClear(value, { isSensitive });
    if (!ok) return;

    setCopiedField(fieldKey);
    if (feedbackTimerRef.current !== null) {
      clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = setTimeout(() => {
      setCopiedField(null);
    }, 2000);
  };

  const toggleAnswerVisibility = (index: number) => {
    setRevealedAnswers((prev) => ({ ...prev, [index]: !prev[index] }));
  };

  const passkeyEnabled = Boolean(account.passkeyDetails?.enabled);
  const passkeyStorage = account.passkeyDetails?.storageLocation
    ? PASSKEY_STORAGE_LABELS[account.passkeyDetails.storageLocation]
    : null;

  const linkedCard = account.linkedCreditCardId
    ? creditCards.find((c) => c.id === account.linkedCreditCardId)
    : undefined;
  const linkedBank = account.linkedBankAccountId
    ? bankAccounts.find((b) => b.id === account.linkedBankAccountId)
    : undefined;

  const safeUrl = account.url && isSafeHttpUrl(account.url) ? account.url.trim() : null;

  return (
    <article className="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 sm:p-5 shadow-lg flex flex-col gap-3.5">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base sm:text-lg font-bold text-slate-100 truncate">
              {account.serviceName}
            </h3>
            {account.category && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                {account.category}
              </span>
            )}
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-800 text-slate-300 border border-slate-700">
              {AUTH_TYPE_LABELS[account.authType]}
            </span>
          </div>

          {account.url && (
            <div className="mt-1 text-xs truncate">
              {safeUrl ? (
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 hover:underline max-w-full truncate"
                >
                  <span className="truncate">{safeUrl}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                </a>
              ) : (
                <span className="text-slate-400">{account.url}</span>
              )}
            </div>
          )}
        </div>

        {/* Edit / Delete actions */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onEdit(account)}
            aria-label="編集"
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          >
            <Edit3 className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(account)}
            aria-label="削除"
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Passkey Status Badge & Other-Device Guidance */}
      <div
        className={`rounded-xl border px-3 py-2.5 text-xs space-y-1.5 ${
          passkeyEnabled
            ? 'border-emerald-500/30 bg-emerald-500/10'
            : 'border-slate-800 bg-slate-950/60'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-medium">
            {passkeyEnabled ? (
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            ) : (
              <KeyRound className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            )}
            <span className={passkeyEnabled ? 'text-emerald-200' : 'text-slate-400'}>
              パスキー:
            </span>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-md font-semibold ${
                passkeyEnabled
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
              }`}
            >
              {passkeyEnabled && passkeyStorage ? passkeyStorage.badge : '[未設定]'}
            </span>
          </div>

          {passkeyEnabled && passkeyStorage && (
            <span className="text-[11px] text-emerald-300/80">{passkeyStorage.detail}</span>
          )}
        </div>

        {passkeyEnabled && account.passkeyDetails?.locationNote && (
          <p className="text-slate-300">
            登録端末/場所: {account.passkeyDetails.locationNote}
          </p>
        )}

        {account.passkeyDetails?.otherDeviceLoginNote && (
          <div className="flex items-start gap-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 px-2.5 py-1.5 text-amber-200">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>別端末ログイン: {account.passkeyDetails.otherDeviceLoginNote}</span>
          </div>
        )}
      </div>

      {/* Credentials Section */}
      <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
        {/* Email */}
        <div className="flex items-center justify-between gap-2 min-h-[36px]">
          <div className="flex items-center gap-2 min-w-0">
            <Mail className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-[11px] text-slate-400">メールアドレス</div>
              <div className="text-sm text-slate-100 truncate">
                {account.email || '未設定'}
              </div>
            </div>
          </div>
          {account.email && (
            <button
              type="button"
              onClick={() => void handleCopyField('email', account.email, false)}
              aria-label="メールアドレスをコピー"
              className="inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg text-xs text-slate-300 hover:bg-slate-800 transition-colors shrink-0"
            >
              {copiedField === 'email' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span className="text-emerald-300">コピー済み</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>コピー</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Username / User ID */}
        {account.username && (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/70 min-h-[36px]">
            <div className="flex items-center gap-2 min-w-0">
              <User className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">ユーザーID</div>
                <div className="text-sm text-slate-100 truncate">{account.username}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyField('username', account.username ?? '', false)}
              aria-label="ユーザーIDをコピー"
              className="inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg text-xs text-slate-300 hover:bg-slate-800 transition-colors shrink-0"
            >
              {copiedField === 'username' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span className="text-emerald-300">コピー済み</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>コピー</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Password */}
        {account.password && (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/70 min-h-[36px]">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <KeyRound className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="text-[11px] text-slate-400">パスワード</div>
                <div className="text-sm font-mono text-slate-100 break-all">
                  {showPassword ? account.password : '••••••••'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleCopyField('password', account.password ?? '', true)}
                aria-label="パスワードをコピー"
                className="inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg text-xs text-slate-300 hover:bg-slate-800 transition-colors"
              >
                {copiedField === 'password' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    <span className="text-emerald-300">コピー済み</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>コピー</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Live TOTP Display */}
      {account.totpSecret && account.totpSecret.trim() !== '' && (
        <TotpBadge
          secret={account.totpSecret}
          onCopy={(code) => copyWithAutoClear(code, { isSensitive: true })}
        />
      )}

      {/* Backup Codes */}
      {account.backupCodes && account.backupCodes.trim() !== '' && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-300">バックアップコード</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowBackupCodes((v) => !v)}
                aria-label={
                  showBackupCodes ? 'バックアップコードを隠す' : 'バックアップコードを表示'
                }
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
              >
                {showBackupCodes ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleCopyField('backupCodes', account.backupCodes ?? '', true)
                }
                aria-label="バックアップコードをコピー"
                className="inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg text-xs text-slate-300 hover:bg-slate-800 transition-colors"
              >
                {copiedField === 'backupCodes' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    <span className="text-emerald-300">コピー済み</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>コピー</span>
                  </>
                )}
              </button>
            </div>
          </div>
          {showBackupCodes ? (
            <pre className="text-xs font-mono text-slate-200 whitespace-pre-wrap break-all bg-slate-900 rounded-lg p-2.5 border border-slate-800">
              {account.backupCodes}
            </pre>
          ) : (
            <p className="text-xs font-mono text-slate-500">••••••••（非表示）</p>
          )}
        </div>
      )}

      {/* Security Questions */}
      {account.securityQuestions && account.securityQuestions.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <HelpCircle className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
            <span>秘密の質問 ({account.securityQuestions.length})</span>
          </div>
          <div className="space-y-2">
            {account.securityQuestions.map((sq, index) => {
              const isShown = Boolean(revealedAnswers[index]);
              const copyKey = `sq-${index}`;
              return (
                <div
                  key={`${sq.question}-${index}`}
                  className="rounded-lg bg-slate-900/80 border border-slate-800/80 p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-slate-400 break-words">{sq.question}</div>
                    <div className="text-sm font-mono text-slate-100 mt-0.5 break-all">
                      {isShown ? sq.answer : '••••••••'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleAnswerVisibility(index)}
                      aria-label={isShown ? '回答を隠す' : '回答を表示'}
                      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
                    >
                      {isShown ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyField(copyKey, sq.answer, true)}
                      aria-label="回答をコピー"
                      className="inline-flex items-center gap-1 min-h-[44px] px-2 rounded-lg text-xs text-slate-300 hover:bg-slate-800 transition-colors"
                    >
                      {copiedField === copyKey ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Linked Payment / Subscription / Notes */}
      {(linkedCard || linkedBank || account.subscriptionNote || account.notes) && (
        <div className="space-y-2 pt-1">
          {(linkedCard || linkedBank || account.subscriptionNote) && (
            <div className="flex flex-wrap gap-1.5">
              {linkedCard && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/90 border border-slate-700 text-xs text-slate-200">
                  <CreditCard className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                  <span>{linkedCard.label}</span>
                </span>
              )}
              {linkedBank && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/90 border border-slate-700 text-xs text-slate-200">
                  <Landmark className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>
                    {linkedBank.bankName} {linkedBank.branchName}
                  </span>
                </span>
              )}
              {account.subscriptionNote && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-500/15 border border-purple-500/30 text-xs text-purple-200">
                  <Repeat className="w-3.5 h-3.5 text-purple-400 shrink-0" aria-hidden="true" />
                  <span>{account.subscriptionNote}</span>
                </span>
              )}
            </div>
          )}

          {account.notes && (
            <div className="flex items-start gap-2 rounded-xl bg-slate-950/50 border border-slate-800/80 px-3 py-2 text-xs text-slate-300 whitespace-pre-wrap break-words">
              <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{account.notes}</span>
            </div>
          )}
        </div>
      )}
    </article>
  );
};
