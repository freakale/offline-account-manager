import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  KeyRound,
  RotateCcw,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import {
  parseVaultFile,
  previewVaultImport,
  summarizeVault,
  VaultSummary,
} from '../services/exportImport';
import { EncryptedEnvelope } from '../types/vault';

export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function formatDateDisplay(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Date(ts).toLocaleString('ja-JP');
}

/**
 * Settings modal for exporting/importing encrypted vault files, restoring safety backups,
 * changing the master password, and resetting local encrypted storage.
 */
export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose }) => {
  const {
    vault,
    hasBackup,
    exportCurrentVault,
    importVault,
    restoreFromSafetyBackup,
    changeMasterPassword,
    resetVault,
  } = useVault();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    envelope: EncryptedEnvelope;
  } | null>(null);
  const [importPassword, setImportPassword] = useState('');
  const [importPreview, setImportPreview] = useState<VaultSummary | null>(null);

  const [backupPassword, setBackupPassword] = useState('');
  const [showBackupRestore, setShowBackupRestore] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const [confirmReset, setConfirmReset] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const currentSummary = useMemo(
    () => (vault ? summarizeVault(vault) : null),
    [vault]
  );

  useEffect(() => {
    if (!isOpen) return;
    setPendingImport(null);
    setImportPassword('');
    setImportPreview(null);
    setBackupPassword('');
    setShowBackupRestore(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setConfirmReset(false);
    setStatusMessage(null);
    setErrorMessage(null);
    setIsBusy(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleExport = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsBusy(true);
    try {
      const dateStr = new Date().toISOString().slice(0, 10);
      await exportCurrentVault(`vault-backup-${dateStr}.enc`);
      setStatusMessage('暗号化ファイルをエクスポートしました（AirDropやiCloud Driveで別端末に共有できます）');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'エクスポートに失敗しました');
    } finally {
      setIsBusy(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const content = await file.text();
      const envelope = parseVaultFile(content);
      setPendingImport({ fileName: file.name, envelope });
      setImportPassword('');
      setImportPreview(null);
    } catch (err) {
      setPendingImport(null);
      setImportPreview(null);
      setImportPassword('');
      setErrorMessage(
        err instanceof Error ? `ファイル形式エラー: ${err.message}` : '有効な暗号化ファイルではありません'
      );
    }
  };

  const handlePreviewImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingImport) return;
    if (!importPassword) {
      setErrorMessage('インポートファイルのマスターパスワードを入力してください');
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);
    setIsBusy(true);
    try {
      const res = await previewVaultImport(pendingImport.envelope, importPassword);
      if (!res.ok) {
        setImportPreview(null);
        setErrorMessage(res.error);
      } else {
        setImportPreview(res.summary);
      }
    } catch (err) {
      setImportPreview(null);
      setErrorMessage(err instanceof Error ? err.message : 'ファイルの確認に失敗しました');
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport || !importPreview || !importPassword) return;

    setErrorMessage(null);
    setStatusMessage(null);
    setIsBusy(true);
    try {
      const ok = await importVault(pendingImport.envelope, importPassword);
      if (!ok) {
        setErrorMessage('インポートを完了できませんでした（ロックまたは状態変化が発生しました）');
      } else {
        setPendingImport(null);
        setImportPreview(null);
        setImportPassword('');
        setStatusMessage('暗号化ファイルをインポートしました（インポート前のデータは安全バックアップに退避されています）');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'インポートに失敗しました');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRestoreBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!backupPassword) {
      setErrorMessage('バックアップのマスターパスワードを入力してください');
      return;
    }
    setErrorMessage(null);
    setStatusMessage(null);
    setIsBusy(true);
    try {
      const ok = await restoreFromSafetyBackup(backupPassword);
      if (!ok) {
        setErrorMessage('安全バックアップの復号に失敗しました。パスワードを確認してください');
      } else {
        setShowBackupRestore(false);
        setBackupPassword('');
        setStatusMessage('安全バックアップからデータを復元しました');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '復元に失敗しました');
    } finally {
      setIsBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    if (!currentPassword) {
      setErrorMessage('現在のマスターパスワードを入力してください');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMessage('新しいマスターパスワードは8文字以上にしてください');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMessage('新しいマスターパスワードが一致しません');
      return;
    }

    setIsBusy(true);
    try {
      const ok = await changeMasterPassword(currentPassword, newPassword);
      if (!ok) {
        setErrorMessage('現在のマスターパスワードが正しくありません');
      } else {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        setStatusMessage('マスターパスワードを変更し、全データを再暗号化しました');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'パスワード変更に失敗しました');
    } finally {
      setIsBusy(false);
    }
  };

  const handleResetVault = async () => {
    setErrorMessage(null);
    setIsBusy(true);
    try {
      await resetVault();
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '金庫の初期化に失敗しました');
      setIsBusy(false);
    }
  };

  const isEmptyIncoming = Boolean(importPreview && importPreview.counts.total === 0);
  const isOlderIncoming = Boolean(
    importPreview &&
      currentSummary &&
      Date.parse(importPreview.lastUpdated) < Date.parse(currentSummary.lastUpdated)
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-900/95 backdrop-blur-sm">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center">
              <Settings className="w-4 h-4 text-indigo-400" aria-hidden="true" />
            </div>
            <h2 id="settings-modal-title" className="text-base font-bold text-slate-100">
              設定・バックアップ
            </h2>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="閉じる"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-6">
          {statusMessage && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-300"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{statusMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300"
            >
              {errorMessage}
            </div>
          )}

          {/* Export / Import Section */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              暗号化ファイルの書き出し・読み込み
            </h3>
            <p className="text-xs text-slate-400">
              現在の保管庫（アカウント {vault?.accounts.length ?? 0}件 / カード {vault?.creditCards.length ?? 0}枚 / 銀行 {vault?.bankAccounts.length ?? 0}口座）
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleExport()}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors disabled:opacity-50"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>暗号化ファイルをエクスポート</span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium transition-colors disabled:opacity-50"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>ファイルからインポート</span>
              </button>
              <input
                ref={fileInputRef}
                data-testid="settings-import-file-input"
                type="file"
                accept=".enc,.json,application/json"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
            </div>

            {pendingImport && !importPreview && (
              <form
                onSubmit={(e) => void handlePreviewImport(e)}
                className="rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-3.5 space-y-3"
              >
                <p className="text-xs text-slate-200">
                  「<span className="font-mono font-semibold">{pendingImport.fileName}</span>」の内容を確認します。パスワードを入力してください。
                </p>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={importPassword}
                  onChange={(e) => setImportPassword(e.target.value)}
                  placeholder="インポートファイルのマスターパスワード"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPendingImport(null);
                      setImportPassword('');
                      setErrorMessage(null);
                    }}
                    className="min-h-[40px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
                  >
                    キャンセル
                  </button>
                  <button
                    type="submit"
                    disabled={isBusy}
                    className="min-h-[40px] px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {isBusy ? '確認中...' : '内容を確認'}
                  </button>
                </div>
              </form>
            )}

            {pendingImport && importPreview && currentSummary && (
              <div className="rounded-xl border border-indigo-500/40 bg-slate-950/80 p-4 space-y-3">
                <h4 className="text-xs font-bold text-indigo-300">
                  インポート前後の比較（{pendingImport.fileName}）
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 space-y-1">
                    <span className="font-semibold text-slate-300 block">現在の保管庫</span>
                    <span className="text-[11px] text-slate-400 block">
                      更新: {formatDateDisplay(currentSummary.lastUpdated)}
                    </span>
                    <span className="text-slate-200 block">
                      アカウント {currentSummary.counts.accounts} / カード {currentSummary.counts.creditCards} / 銀行 {currentSummary.counts.bankAccounts} / メール {currentSummary.counts.emails}
                    </span>
                  </div>
                  <div className="rounded-lg border border-indigo-500/30 bg-indigo-950/20 p-2.5 space-y-1">
                    <span className="font-semibold text-indigo-200 block">インポート予定</span>
                    <span className="text-[11px] text-indigo-300/80 block">
                      更新: {formatDateDisplay(importPreview.lastUpdated)}
                    </span>
                    <span className="text-indigo-100 block">
                      アカウント {importPreview.counts.accounts} / カード {importPreview.counts.creditCards} / 銀行 {importPreview.counts.bankAccounts} / メール {importPreview.counts.emails}
                    </span>
                  </div>
                </div>

                {isEmptyIncoming && currentSummary.counts.total > 0 && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-200"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" aria-hidden="true" />
                    <span>
                      警告: インポートするファイルは空（0件）です。上書きすると現在のデータ（合計 {currentSummary.counts.total}件）が置き換わります（直前データは安全バックアップに退避されます）。
                    </span>
                  </div>
                )}

                {!isEmptyIncoming && isOlderIncoming && (
                  <div className="flex items-start gap-2 rounded-lg bg-amber-500/15 border border-amber-500/40 px-3 py-2 text-xs text-amber-200">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" aria-hidden="true" />
                    <span>
                      注意: インポートファイルの更新日時が現在の保管庫より古くなっています。
                    </span>
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setPendingImport(null);
                      setImportPreview(null);
                      setImportPassword('');
                    }}
                    className="min-h-[40px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
                  >
                    キャンセル
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleConfirmImport()}
                    className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold text-white disabled:opacity-50 ${
                      isEmptyIncoming && currentSummary.counts.total > 0
                        ? 'bg-rose-600 hover:bg-rose-500'
                        : 'bg-indigo-600 hover:bg-indigo-500'
                    }`}
                  >
                    {isBusy ? 'インポート中...' : 'この内容で上書きインポート'}
                  </button>
                </div>
              </div>
            )}

            {hasBackup && (
              <div className="pt-1">
                {!showBackupRestore ? (
                  <button
                    type="button"
                    onClick={() => setShowBackupRestore(true)}
                    className="inline-flex items-center gap-1.5 text-xs text-amber-300 hover:text-amber-200"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>直前の安全バックアップから復元する</span>
                  </button>
                ) : (
                  <form
                    onSubmit={(e) => void handleRestoreBackup(e)}
                    className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3.5 space-y-2.5"
                  >
                    <p className="text-xs text-amber-200">
                      インポート／パスワード変更前の安全バックアップを復元します。
                    </p>
                    <input
                      type="password"
                      autoComplete="current-password"
                      value={backupPassword}
                      onChange={(e) => setBackupPassword(e.target.value)}
                      placeholder="安全バックアップのマスターパスワード"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowBackupRestore(false);
                          setBackupPassword('');
                          setErrorMessage(null);
                        }}
                        className="min-h-[40px] px-3 rounded-lg bg-slate-800 text-xs text-slate-200"
                      >
                        戻る
                      </button>
                      <button
                        type="submit"
                        disabled={isBusy}
                        className="min-h-[40px] px-4 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white"
                      >
                        復元する
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </section>

          {/* Change Master Password */}
          <section className="pt-4 border-t border-slate-800 space-y-3">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-indigo-400" aria-hidden="true" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                マスターパスワードの変更
              </h3>
            </div>

            <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-2.5">
              <div>
                <label htmlFor="settings-current-pw" className="block text-xs text-slate-300 mb-1">
                  現在のマスターパスワード
                </label>
                <input
                  id="settings-current-pw"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label htmlFor="settings-new-pw" className="block text-xs text-slate-300 mb-1">
                  新しいマスターパスワード
                </label>
                <input
                  id="settings-new-pw"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="8文字以上"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label htmlFor="settings-confirm-pw" className="block text-xs text-slate-300 mb-1">
                  新しいマスターパスワード（確認）
                </label>
                <input
                  id="settings-confirm-pw"
                  type="password"
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <button
                type="submit"
                disabled={isBusy}
                className="w-full min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-sm font-semibold transition-colors disabled:opacity-50"
              >
                マスターパスワードを変更
              </button>
            </form>
          </section>

          {/* Danger Zone: Reset Vault */}
          <section className="pt-4 border-t border-slate-800 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-rose-400">
              保管庫の初期化（危険な操作）
            </h3>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center justify-center gap-2 w-full min-h-[44px] px-4 rounded-xl bg-rose-950/40 hover:bg-rose-900/40 border border-rose-500/30 text-rose-300 text-sm font-medium transition-colors"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                <span>端末内の保管庫データをすべて消去</span>
              </button>
            ) : (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3.5 space-y-3">
                <div className="flex items-start gap-2 text-xs text-rose-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" aria-hidden="true" />
                  <span>
                    エクスポートしていないデータは完全に失われます。本当に初期化しますか？
                  </span>
                </div>
                <div className="flex gap-2 justify-end">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="min-h-[40px] px-3 rounded-lg bg-slate-800 text-xs text-slate-200"
                  >
                    キャンセル
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleResetVault()}
                    className="min-h-[40px] px-4 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    すべて消去して初期化
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
