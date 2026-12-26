import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  FileKey2,
  KeyRound,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { parseVaultFile, previewVaultImport, VaultSummary } from '../services/exportImport';
import { EncryptedEnvelope } from '../types/vault';

interface PasswordStrength {
  label: string;
  colorClass: string;
  barWidthClass: string;
}

function evaluatePasswordStrength(password: string): PasswordStrength {
  if (password.length === 0) {
    return { label: '未入力', colorClass: 'text-slate-400', barWidthClass: 'w-0' };
  }

  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^a-zA-Z0-9]/.test(password)) score += 1;

  if (score <= 1) {
    return { label: '弱い（12文字以上・英数字記号の混在を推奨）', colorClass: 'text-rose-400', barWidthClass: 'w-1/3 bg-rose-500' };
  }
  if (score <= 3) {
    return { label: '普通（さらに長いパスフレーズを推奨）', colorClass: 'text-amber-400', barWidthClass: 'w-2/3 bg-amber-500' };
  }
  return { label: '強い', colorClass: 'text-emerald-400', barWidthClass: 'w-full bg-emerald-500' };
}

export const UnlockScreen: React.FC = () => {
  const {
    isLoading,
    hasVault,
    hasBackup,
    storageError,
    unlock,
    setupNewVault,
    importVault,
    restoreFromSafetyBackup,
    resetVault,
  } = useVault();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // File import state
  const [pendingImport, setPendingImport] = useState<{
    envelope: EncryptedEnvelope;
    fileName: string;
  } | null>(null);
  const [importPassword, setImportPassword] = useState('');
  const [importPreview, setImportPreview] = useState<VaultSummary | null>(null);
  const [showImportPassword, setShowImportPassword] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Recovery state (for corrupted IndexedDB)
  const [backupPassword, setBackupPassword] = useState('');
  const [showBackupPassword, setShowBackupPassword] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const storageErrorRef = useRef<string | null>(storageError);
  storageErrorRef.current = storageError;

  useEffect(() => {
    if (storageError) {
      setError(null);
    }
  }, [storageError]);

  const strength = evaluatePasswordStrength(password);

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!password) {
      setError('マスターパスワードを入力してください');
      return;
    }

    setIsSubmitting(true);
    try {
      const ok = await unlock(password);
      if (!ok) {
        if (!storageErrorRef.current) {
          setError('マスターパスワードが正しくありません');
        }
      } else {
        setPassword('');
      }
    } catch {
      setError('ロック解除中にエラーが発生しました');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!password) {
      setError('マスターパスワードを入力してください');
      return;
    }

    if (password !== confirmPassword) {
      setError('マスターパスワードが一致しません');
      return;
    }

    setIsSubmitting(true);
    try {
      await setupNewVault(password);
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '保管庫の作成に失敗しました');
    } finally {
      setIsSubmitting(false);
    }
  };

  const processSelectedFile = async (file: File) => {
    setError(null);
    try {
      const text = await file.text();
      const envelope = parseVaultFile(text);
      setPendingImport({ envelope, fileName: file.name });
      setImportPassword('');
      setImportPreview(null);
    } catch (err) {
      setPendingImport(null);
      setImportPreview(null);
      setImportPassword('');
      setError(
        err instanceof Error
          ? `ファイルの読み込みに失敗しました: ${err.message}`
          : '無効なバックアップファイルです'
      );
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      await processSelectedFile(file);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isSubmitting) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await processSelectedFile(file);
    }
  };

  const handleImportPreview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingImport) return;
    setError(null);

    if (!importPassword) {
      setError('インポートファイルのマスターパスワードを入力してください');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await previewVaultImport(pendingImport.envelope, importPassword);
      if (!res.ok) {
        setImportPreview(null);
        setError(res.error);
      } else {
        setImportPreview(res.summary);
      }
    } catch {
      setImportPreview(null);
      setError('ファイルの確認中にエラーが発生しました');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport || !importPreview) return;
    setError(null);

    setIsSubmitting(true);
    try {
      const ok = await importVault(pendingImport.envelope, importPassword);
      if (!ok) {
        setError('インポートを完了できませんでした');
      } else {
        setPendingImport(null);
        setImportPreview(null);
        setImportPassword('');
      }
    } catch {
      setError('インポート処理中にエラーが発生しました');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRestoreBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!backupPassword) {
      setError('マスターパスワードを入力してください');
      return;
    }

    setIsSubmitting(true);
    try {
      const ok = await restoreFromSafetyBackup(backupPassword);
      if (!ok) {
        setError('バックアップの復号に失敗しました。パスワードを確認してください');
      } else {
        setBackupPassword('');
      }
    } catch {
      setError('安全バックアップからの復元に失敗しました');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetVault = async () => {
    setError(null);
    setIsSubmitting(true);
    try {
      await resetVault();
      setConfirmReset(false);
      setPendingImport(null);
      setPassword('');
      setConfirmPassword('');
      setBackupPassword('');
    } catch {
      setError('保管庫の初期化に失敗しました');
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderImportDropzone = () => (
    <div className="mt-6 pt-5 border-t border-slate-800">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.relatedTarget || !e.currentTarget.contains(e.relatedTarget as Node)) {
            setIsDragging(false);
          }
        }}
        onDrop={handleDrop}
        className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
          isDragging
            ? 'border-indigo-400 bg-indigo-500/10'
            : 'border-slate-700 bg-slate-950/50 hover:border-slate-600'
        }`}
      >
        <input
          ref={fileInputRef}
          data-testid="vault-file-input"
          type="file"
          accept=".json,.enc,application/json"
          onChange={handleFileChange}
          className="hidden"
        />
        <Upload className="w-5 h-5 mx-auto text-slate-400 mb-2" aria-hidden="true" />
        <p className="text-xs text-slate-300 mb-2">
          暗号化済みバックアップファイル（.json / .enc）をドラッグ＆ドロップ
        </p>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isSubmitting}
          className="inline-flex items-center justify-center min-h-[40px] px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium transition-colors disabled:opacity-50"
        >
          ファイルを選択してインポート
        </button>
      </div>
    </div>
  );

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center shadow-2xl">
          <Lock className="w-10 h-10 mx-auto text-indigo-400 animate-pulse mb-4" aria-hidden="true" />
          <p className="text-slate-300 text-sm">保管庫の状態を確認しています...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-5 sm:p-8">
        {/* Header */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center mb-3">
            {storageError ? (
              <ShieldAlert className="w-6 h-6 text-rose-400" aria-hidden="true" />
            ) : hasVault ? (
              <Lock className="w-6 h-6 text-indigo-400" aria-hidden="true" />
            ) : (
              <KeyRound className="w-6 h-6 text-indigo-400" aria-hidden="true" />
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-100">
            Offline Account Manager
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {pendingImport
              ? 'バックアップファイルのインポート'
              : storageError
                ? '保管庫データの復旧'
                : hasVault
                  ? '保管庫のロック解除'
                  : '初回セットアップ（新規保管庫の作成）'}
          </p>
        </div>

        {/* Error Alert */}
        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300 flex items-start gap-2.5"
          >
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* File Import Password Confirmation View */}
        {pendingImport && !importPreview ? (
          <form onSubmit={handleImportPreview} className="space-y-4">
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3.5 text-sm">
              <div className="flex items-center gap-2 text-indigo-300 font-medium mb-1">
                <FileKey2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{pendingImport.fileName}</span>
              </div>
              {hasVault && (
                <p className="text-xs text-amber-300/90 mt-1">
                  現在の保管庫は上書き前に IndexedDB の安全バックアップへ自動退避されます。
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="import-password"
                className="block text-sm font-medium text-slate-300 mb-1.5"
              >
                インポートファイルのパスワード
              </label>
              <div className="relative">
                <input
                  id="import-password"
                  type={showImportPassword ? 'text' : 'password'}
                  value={importPassword}
                  onChange={(e) => setImportPassword(e.target.value)}
                  autoComplete="current-password"
                  autoFocus
                  placeholder="ファイルのマスターパスワード"
                  className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 pr-11 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                />
                <button
                  type="button"
                  aria-label={showImportPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                  onClick={() => setShowImportPassword((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-200"
                >
                  {showImportPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex-1 min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm px-4 py-2.5 transition-colors disabled:opacity-50"
              >
                {isSubmitting ? '復号中...' : '内容を確認'}
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setPendingImport(null);
                  setImportPreview(null);
                  setImportPassword('');
                  setError(null);
                }}
                className="min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-sm px-4 py-2.5 transition-colors"
              >
                キャンセル
              </button>
            </div>
          </form>
        ) : pendingImport && importPreview ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-950 border border-indigo-500/40 p-4 space-y-2 text-xs">
              <div className="flex items-center gap-2 text-indigo-300 font-semibold">
                <FileKey2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{pendingImport.fileName}</span>
              </div>
              <p className="text-slate-400">
                更新日時: {new Date(importPreview.lastUpdated).toLocaleString('ja-JP')}
              </p>
              <p className="text-slate-200">
                アカウント {importPreview.counts.accounts}件 / カード {importPreview.counts.creditCards}枚 / 銀行 {importPreview.counts.bankAccounts}口座 / メール {importPreview.counts.emails}件
              </p>
              {hasVault && importPreview.counts.total === 0 && (
                <p className="text-rose-300 font-medium pt-1">
                  警告: このファイルは空（0件）です。端末内の既存保管庫を上書きします（既存データは安全バックアップへ退避されます）。
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleConfirmImport()}
                className="flex-1 min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm px-4 py-2.5 transition-colors disabled:opacity-50"
              >
                {isSubmitting ? '復元中...' : 'インポートして復元'}
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setPendingImport(null);
                  setImportPreview(null);
                  setImportPassword('');
                  setError(null);
                }}
                className="min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-sm px-4 py-2.5 transition-colors"
              >
                キャンセル
              </button>
            </div>
          </div>
        ) : storageError ? (
          /* Corrupted Storage Recovery View */
          <div className="space-y-4">
            <div
              role="alert"
              className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 text-xs sm:text-sm text-amber-200"
            >
              <p className="font-semibold mb-1">保存された保管庫データを読み込めませんでした</p>
              <p className="text-amber-300/80 break-words">{storageError}</p>
            </div>

            {hasBackup && (
              <form
                onSubmit={handleRestoreBackup}
                className="rounded-xl bg-slate-950/70 border border-slate-800 p-4 space-y-3"
              >
                <p className="text-sm font-medium text-emerald-300 flex items-center gap-2">
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  安全バックアップが見つかりました
                </p>
                <div>
                  <label
                    htmlFor="backup-password"
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    バックアップのマスターパスワード
                  </label>
                  <div className="relative">
                    <input
                      id="backup-password"
                      type={showBackupPassword ? 'text' : 'password'}
                      value={backupPassword}
                      onChange={(e) => setBackupPassword(e.target.value)}
                      autoComplete="current-password"
                      placeholder="マスターパスワード"
                      className="w-full min-h-[44px] rounded-xl bg-slate-900 border border-slate-700 px-3.5 py-2 pr-11 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      type="button"
                      aria-label={showBackupPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                      onClick={() => setShowBackupPassword((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-200"
                    >
                      {showBackupPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm px-4 py-2.5 transition-colors disabled:opacity-50"
                >
                  {isSubmitting ? '復元中...' : '安全バックアップから復元'}
                </button>
              </form>
            )}

            {renderImportDropzone()}

            <div className="pt-2 border-t border-slate-800">
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="w-full min-h-[44px] rounded-xl bg-rose-950/50 hover:bg-rose-900/50 border border-rose-500/30 text-rose-300 text-sm font-medium px-4 py-2.5 transition-colors"
                >
                  破損した保管庫をリセットして新規作成
                </button>
              ) : (
                <div className="rounded-xl bg-rose-950/40 border border-rose-500/40 p-3.5 space-y-2.5">
                  <p className="text-xs text-rose-200">
                    IndexedDB 内のすべてのデータ（安全バックアップを含む）を削除して初期化します。よろしいですか？
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={handleResetVault}
                      className="flex-1 min-h-[40px] rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold px-3 py-2"
                    >
                      完全に削除してリセット
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="min-h-[40px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium px-3 py-2"
                    >
                      戻る
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : hasVault ? (
          /* Unlock Form */
          <>
            <form onSubmit={handleUnlockSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="unlock-password"
                  className="block text-sm font-medium text-slate-300 mb-1.5"
                >
                  マスターパスワード
                </label>
                <div className="relative">
                  <input
                    id="unlock-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    autoFocus
                    placeholder="マスターパスワードを入力"
                    className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 pr-11 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white font-semibold text-sm px-4 py-3 transition-colors disabled:opacity-50"
              >
                {isSubmitting ? '復号中...' : 'ロック解除'}
              </button>
            </form>

            {renderImportDropzone()}
          </>
        ) : (
          /* First-Time Setup Form */
          <>
            <form onSubmit={handleSetupSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="setup-password"
                  className="block text-sm font-medium text-slate-300 mb-1.5"
                >
                  マスターパスワード
                </label>
                <div className="relative">
                  <input
                    id="setup-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    autoFocus
                    placeholder="強力なマスターパスワードを設定"
                    className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 pr-11 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {/* Strength indicator */}
                <div className="mt-2">
                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${strength.barWidthClass}`}
                    />
                  </div>
                  <p className={`mt-1 text-xs ${strength.colorClass}`}>
                    強度: {strength.label}
                  </p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="setup-confirm-password"
                  className="block text-sm font-medium text-slate-300 mb-1.5"
                >
                  マスターパスワード（確認）
                </label>
                <input
                  id="setup-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="確認のためもう一度入力"
                  className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                />
              </div>

              <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3.5 py-2.5 text-xs text-amber-200/90 leading-relaxed">
                マスターパスワードは端末にもサーバーにも保存されません。忘れるとデータを復元できないため、安全な場所に控えてください。
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white font-semibold text-sm px-4 py-3 transition-colors disabled:opacity-50"
              >
                {isSubmitting ? '暗号化して作成中...' : '保管庫を作成'}
              </button>
            </form>

            {renderImportDropzone()}
          </>
        )}

        {/* Offline Security Footer */}
        <div className="mt-6 pt-4 border-t border-slate-800/70 flex items-center justify-center gap-1.5 text-xs text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500/80" aria-hidden="true" />
          <span>完全オフライン動作 / AES-256-GCM 暗号化</span>
        </div>
      </div>
    </div>
  );
};
