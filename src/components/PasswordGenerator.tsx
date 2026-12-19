import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, RefreshCw, Wand2 } from 'lucide-react';

export interface PasswordGeneratorOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
}

export interface PasswordGeneratorProps {
  onSelectPassword?: (password: string) => void;
  onCopy?: (password: string) => Promise<boolean> | boolean | void;
  initialLength?: number;
}

const CHARSETS = {
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  numbers: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{}|;:,.<>?',
} as const;

function getRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.getRandomValues) {
    throw new Error('Web Crypto getRandomValues is not available');
  }
  const maxUint32 = 0xffffffff;
  const limit = maxUint32 - (maxUint32 % maxExclusive);
  const buffer = new Uint32Array(1);
  let rand = 0;
  do {
    cryptoObj.getRandomValues(buffer);
    rand = buffer[0];
  } while (rand >= limit);
  return rand % maxExclusive;
}

/**
 * Generates a cryptographically random password using `crypto.getRandomValues`
 * with rejection sampling and Fisher-Yates shuffle.
 */
export function generateRandomPassword(options: PasswordGeneratorOptions): string {
  const activeSets: string[] = [];
  if (options.uppercase) activeSets.push(CHARSETS.uppercase);
  if (options.lowercase) activeSets.push(CHARSETS.lowercase);
  if (options.numbers) activeSets.push(CHARSETS.numbers);
  if (options.symbols) activeSets.push(CHARSETS.symbols);

  if (activeSets.length === 0) {
    activeSets.push(CHARSETS.lowercase);
  }

  const targetLength = Math.max(4, Math.min(128, Math.floor(options.length)));
  const combined = activeSets.join('');
  const chars: string[] = [];

  // Ensure at least one character from each enabled set when length permits
  for (let i = 0; i < activeSets.length && chars.length < targetLength; i++) {
    const set = activeSets[i];
    chars.push(set[getRandomInt(set.length)]);
  }

  while (chars.length < targetLength) {
    chars.push(combined[getRandomInt(combined.length)]);
  }

  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = getRandomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

const CHARSET_TOGGLES: Array<{
  key: keyof Omit<PasswordGeneratorOptions, 'length'>;
  label: string;
}> = [
  { key: 'uppercase', label: '英大文字 (A-Z)' },
  { key: 'lowercase', label: '英小文字 (a-z)' },
  { key: 'numbers', label: '数字 (0-9)' },
  { key: 'symbols', label: '記号 (!@#...)' },
];

export const PasswordGenerator: React.FC<PasswordGeneratorProps> = ({
  onSelectPassword,
  onCopy,
  initialLength = 16,
}) => {
  const [options, setOptions] = useState<PasswordGeneratorOptions>({
    length: initialLength,
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: true,
  });
  const [generated, setGenerated] = useState<string>(() =>
    generateRandomPassword({
      length: initialLength,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: true,
    })
  );
  const [copied, setCopied] = useState(false);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const regenerate = (nextOptions: PasswordGeneratorOptions = options) => {
    setGenerated(generateRandomPassword(nextOptions));
    setCopied(false);
  };

  const handleLengthChange = (nextLength: number) => {
    const nextOptions = { ...options, length: nextLength };
    setOptions(nextOptions);
    regenerate(nextOptions);
  };

  const handleToggleSet = (key: keyof Omit<PasswordGeneratorOptions, 'length'>) => {
    const enabledCount = CHARSET_TOGGLES.filter((item) => options[item.key]).length;
    if (options[key] && enabledCount <= 1) {
      // Keep at least one character set active
      return;
    }
    const nextOptions = { ...options, [key]: !options[key] };
    setOptions(nextOptions);
    regenerate(nextOptions);
  };

  const handleCopy = async () => {
    try {
      if (onCopy) {
        const result = await onCopy(generated);
        if (result === false) return;
      } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(generated);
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
      // Best-effort clipboard copy
    }
  };

  return (
    <div className="rounded-xl border border-slate-700/80 bg-slate-950 p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-indigo-300">
          <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>ランダムパスワード生成</span>
        </div>
        <span className="text-xs font-semibold text-slate-300 tabular-nums">
          {options.length}文字
        </span>
      </div>

      {/* Generated Password Preview */}
      <div className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2.5 font-mono text-sm sm:text-base text-slate-100 break-all select-all">
        {generated}
      </div>

      {/* Length Slider */}
      <div>
        <label
          htmlFor="pw-gen-length"
          className="block text-xs text-slate-400 mb-1"
        >
          文字数: {options.length}
        </label>
        <input
          id="pw-gen-length"
          type="range"
          min={8}
          max={64}
          value={options.length}
          onChange={(e) => handleLengthChange(Number(e.target.value))}
          className="w-full accent-indigo-500 cursor-pointer"
        />
      </div>

      {/* Character Sets */}
      <div className="grid grid-cols-2 gap-2">
        {CHARSET_TOGGLES.map((item) => {
          const checked = options[item.key];
          return (
            <label
              key={item.key}
              className={`flex items-center gap-2 min-h-[40px] px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                checked
                  ? 'border-indigo-500/40 bg-indigo-500/10 text-slate-200'
                  : 'border-slate-800 bg-slate-900/50 text-slate-400'
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => handleToggleSet(item.key)}
                className="rounded border-slate-600 bg-slate-900 text-indigo-500 focus:ring-indigo-500"
              />
              <span>{item.label}</span>
            </label>
          );
        })}
      </div>

      {/* Actions */}
      <div className="flex flex-wrap gap-2 pt-1">
        <button
          type="button"
          onClick={() => regenerate()}
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>再生成</span>
        </button>

        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors"
        >
          {copied ? (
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

        {onSelectPassword && (
          <button
            type="button"
            onClick={() => onSelectPassword(generated)}
            className="flex-1 inline-flex items-center justify-center min-h-[44px] px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
          >
            このパスワードを使用
          </button>
        )}
      </div>
    </div>
  );
};
