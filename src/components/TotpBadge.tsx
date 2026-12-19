import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, ShieldCheck } from 'lucide-react';
import { generateTOTP, getRemainingSeconds, isValidBase32 } from '../services/totp';

const TOTP_PERIOD = 30;
const CIRCLE_RADIUS = 10;
const CIRCLE_CIRCUMFERENCE = 2 * Math.PI * CIRCLE_RADIUS;

export interface TotpBadgeProps {
  secret: string;
  compact?: boolean;
  label?: string;
  onCopy?: (code: string) => Promise<boolean> | boolean | void;
}

function formatTotpCode(code: string): string {
  if (code.length === 6) {
    return `${code.slice(0, 3)} ${code.slice(3)}`;
  }
  return code;
}

/**
 * Displays a live 6-digit TOTP code with a 30-second circular countdown indicator,
 * one-tap copy (without spaces), and safe validation for invalid Base32 secrets.
 */
export const TotpBadge: React.FC<TotpBadgeProps> = ({
  secret,
  compact = false,
  label = '認証コード (TOTP)',
  onCopy,
}) => {
  const trimmed = secret.trim();
  const isValid = isValidBase32(trimmed);

  const [code, setCode] = useState<string>('');
  const [remaining, setRemaining] = useState<number>(() => getRemainingSeconds(TOTP_PERIOD));
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isValid) {
      setCode('');
      setGenerationError(null);
      return;
    }

    let cancelled = false;
    let lastStep: number | null = null;

    const refresh = async () => {
      const now = Date.now();
      const rem = getRemainingSeconds(TOTP_PERIOD, now);
      if (!cancelled) {
        setRemaining(rem);
      }

      const step = Math.floor(Math.floor(now / 1000) / TOTP_PERIOD);
      if (step === lastStep) {
        return;
      }
      lastStep = step;

      try {
        const nextCode = await generateTOTP(trimmed, now, TOTP_PERIOD, 6);
        if (!cancelled) {
          setCode(nextCode);
          setGenerationError(null);
        }
      } catch {
        if (!cancelled) {
          setCode('');
          setGenerationError('TOTPの生成に失敗しました');
        }
      }
    };

    void refresh();
    const intervalId = setInterval(() => {
      void refresh();
    }, 1000);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [trimmed, isValid]);

  if (!isValid || generationError) {
    return (
      <div
        role="alert"
        className="flex items-center gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300"
      >
        <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" aria-hidden="true" />
        <span>{generationError ?? '無効なTOTPシークレットです'}</span>
      </div>
    );
  }

  const handleCopy = async () => {
    if (!code) return;

    try {
      if (onCopy) {
        const result = await onCopy(code);
        if (result === false) return;
      } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        return;
      }

      setCopied(true);
      if (feedbackTimerRef.current !== null) {
        clearTimeout(feedbackTimerRef.current);
      }
      feedbackTimerRef.current = setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      // Ignore clipboard errors in unsupported contexts
    }
  };

  const progress = Math.max(0, Math.min(1, remaining / TOTP_PERIOD));
  const strokeDashoffset = CIRCLE_CIRCUMFERENCE * (1 - progress);
  const isExpiring = remaining <= 5;

  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-xl border border-slate-700/80 bg-slate-950/80 ${
        compact ? 'px-3 py-2' : 'px-3.5 py-2.5'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="relative w-7 h-7 shrink-0 flex items-center justify-center">
          <svg
            className="w-7 h-7 -rotate-90"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <circle
              cx="12"
              cy="12"
              r={CIRCLE_RADIUS}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              className="text-slate-800"
            />
            <circle
              cx="12"
              cy="12"
              r={CIRCLE_RADIUS}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeDasharray={CIRCLE_CIRCUMFERENCE}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              className={`transition-all duration-500 ${
                isExpiring ? 'text-amber-400' : 'text-indigo-400'
              }`}
            />
          </svg>
          <span
            className={`absolute text-[9px] font-semibold tabular-nums ${
              isExpiring ? 'text-amber-300' : 'text-slate-300'
            }`}
          >
            {remaining}s
          </span>
        </div>

        <div className="min-w-0">
          {!compact && (
            <div className="flex items-center gap-1 text-[11px] text-slate-400">
              <ShieldCheck className="w-3 h-3 text-emerald-400 shrink-0" aria-hidden="true" />
              <span className="truncate">{label}</span>
            </div>
          )}
          <div className="font-mono text-lg sm:text-xl font-bold tracking-wider text-slate-100 tabular-nums">
            {code ? formatTotpCode(code) : '--- ---'}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => void handleCopy()}
        disabled={!code}
        aria-label="TOTPコードをコピー"
        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 active:bg-slate-600 text-slate-200 text-xs font-medium transition-colors shrink-0 disabled:opacity-50"
      >
        {copied ? (
          <>
            <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <span className="text-emerald-300">コピー済み</span>
          </>
        ) : (
          <>
            <Copy className="w-4 h-4" aria-hidden="true" />
            <span>コピー</span>
          </>
        )}
      </button>
    </div>
  );
};
