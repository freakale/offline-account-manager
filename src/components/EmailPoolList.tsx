import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Mail, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { copyWithAutoClear } from './AccountCard';
import { filterEmailGroups, groupAccountsByEmail } from '../utils/search';

export interface EmailPoolListProps {
  searchQuery?: string;
}

/**
 * Displays all owned email addresses and reverse-links every account registered under each address.
 */
export const EmailPoolList: React.FC<EmailPoolListProps> = ({ searchQuery = '' }) => {
  const { vault, updateVault } = useVault();
  const [newEmail, setNewEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);

  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const allGroups = useMemo(
    () => groupAccountsByEmail(vault?.emails ?? [], vault?.accounts ?? []),
    [vault?.emails, vault?.accounts]
  );

  const filteredGroups = useMemo(
    () => filterEmailGroups(allGroups, searchQuery),
    [allGroups, searchQuery]
  );

  const handleAddEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = newEmail.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setError('有効なメールアドレスを入力してください');
      return;
    }

    const alreadyInPool = (vault?.emails ?? []).some(
      (email) => email.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (alreadyInPool) {
      setError('このメールアドレスは既に登録されています');
      return;
    }

    setIsSaving(true);
    try {
      await updateVault((prev) => ({
        ...prev,
        emails: [...prev.emails, trimmed],
      }));
      setNewEmail('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'メールアドレスの追加に失敗しました');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveEmail = async (targetEmail: string) => {
    setError(null);
    setIsSaving(true);
    try {
      await updateVault((prev) => ({
        ...prev,
        emails: prev.emails.filter(
          (email) => email.trim().toLowerCase() !== targetEmail.trim().toLowerCase()
        ),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'メールアドレスの削除に失敗しました');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopy = async (email: string) => {
    const ok = await copyWithAutoClear(email, { isSensitive: false });
    if (!ok) return;
    setCopiedEmail(email);
    if (feedbackTimerRef.current !== null) {
      clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = setTimeout(() => {
      setCopiedEmail(null);
      feedbackTimerRef.current = null;
    }, 2000);
  };

  return (
    <section className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-100">保有メールアドレス一覧</h2>
        <p className="text-xs text-slate-400">
          全 {allGroups.length} 件 • どのメールアドレスでどのサービスに登録しているかを逆引き確認できます
        </p>
      </div>

      {/* Add Email Form */}
      <form
        onSubmit={(e) => void handleAddEmail(e)}
        className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-2.5"
      >
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder="新しいメールアドレスを追加（例: shopping@gmail.com）"
            className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors disabled:opacity-50"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>追加</span>
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300"
          >
            {error}
          </div>
        )}
      </form>

      {/* Email Groups */}
      {allGroups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 sm:p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center mx-auto">
            <Mail className="w-6 h-6 text-indigo-400" aria-hidden="true" />
          </div>
          <p className="text-base font-semibold text-slate-200">
            メールアドレスがまだ登録されていません
          </p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            上のフォームから保有メールアドレスを追加するか、アカウントを登録すると自動的に一覧化されます。
          </p>
        </div>
      ) : filteredGroups.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center">
          <p className="text-sm font-medium text-slate-300">
            条件に一致するメールアドレスが見つかりません
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          {filteredGroups.map((group) => (
            <article
              key={group.email.toLowerCase()}
              className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5 space-y-3 shadow-lg"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center shrink-0">
                    <Mail className="w-4 h-4 text-indigo-400" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-mono font-bold text-slate-100 truncate">
                      {group.email}
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      登録サービス {group.accounts.length}件
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopy(group.email)}
                    aria-label={`${group.email}をコピー`}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-indigo-300 hover:bg-slate-800 transition-colors"
                  >
                    {copiedEmail === group.email ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                  {group.inPool && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void handleRemoveEmail(group.email)}
                      aria-label={`${group.email}を一覧から削除`}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {group.accounts.length === 0 ? (
                <p className="text-xs text-slate-500 rounded-xl bg-slate-950/50 border border-slate-800/80 px-3 py-2">
                  このメールアドレスに紐づくアカウントはまだありません
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {group.accounts.map((acc) => (
                    <li
                      key={acc.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/60 border border-slate-800/80 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="font-semibold text-slate-200 truncate">
                          {acc.serviceName}
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 shrink-0">
                          {acc.category}
                        </span>
                      </div>
                      {acc.passkeyDetails?.enabled && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300 shrink-0">
                          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>パスキー</span>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
