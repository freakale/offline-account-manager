import React from 'react';
import {
  CreditCard,
  KeyRound,
  Landmark,
  Lock,
  type LucideIcon,
  Mail,
  Search,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ActiveTab } from '../utils/search';

export interface NavbarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  counts: {
    accounts: number;
    cards: number;
    banks: number;
    emails: number;
  };
  onOpenSettings: () => void;
  onLock: () => void;
}

const TAB_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
}> = [
  { id: 'accounts', label: 'アカウント', shortLabel: 'アカウント', icon: KeyRound },
  { id: 'cards', label: 'クレジットカード', shortLabel: 'クレカ', icon: CreditCard },
  { id: 'banks', label: '銀行口座', shortLabel: '銀行', icon: Landmark },
  { id: 'emails', label: 'メールアドレス', shortLabel: 'メール', icon: Mail },
];

/**
 * Top responsive navigation bar with global incremental search, quick lock,
 * settings access, and category tabs tailored for iPhone and Mac.
 */
export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onTabChange,
  searchQuery,
  onSearchChange,
  counts,
  onOpenSettings,
  onLock,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 space-y-3">
        {/* Top Row: Brand, Search (wraps to full width on mobile, inline on desktop), Actions */}
        <div className="flex flex-wrap md:flex-nowrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0 order-1">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-indigo-400" aria-hidden={true} />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-slate-100 truncate">
                Account Vault
              </h1>
              <p className="text-[11px] text-emerald-400/90 font-medium hidden sm:block">
                オフライン暗号化保護中
              </p>
            </div>
          </div>

          {/* Single Responsive Global Search Input */}
          <div className="w-full md:w-auto md:flex-1 md:max-w-md order-3 md:order-2">
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden={true}
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="全体検索（サービス・メール・パスキー・カード名）"
                className="w-full min-h-[44px] md:min-h-[40px] pl-10 pr-10 rounded-xl bg-slate-900 border border-slate-800 text-base md:text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="検索をクリア"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 order-2 md:order-3">
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="設定とエクスポート"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs sm:text-sm font-medium transition-colors"
            >
              <Settings className="w-4 h-4 text-slate-400" aria-hidden={true} />
              <span className="hidden sm:inline">設定</span>
            </button>
            <button
              type="button"
              onClick={onLock}
              aria-label="今すぐロック"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs sm:text-sm font-semibold transition-colors"
            >
              <Lock className="w-4 h-4" aria-hidden={true} />
              <span className="hidden sm:inline">今すぐロック</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav aria-label="メインナビゲーション">
          <div role="tablist" className="grid grid-cols-4 gap-1.5 sm:flex sm:gap-2">
            {TAB_ITEMS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              const count = counts[tab.id];
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onTabChange(tab.id)}
                  className={`min-h-[44px] px-2 sm:px-4 py-2 rounded-xl flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-xs sm:text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-950/50'
                      : 'bg-slate-900/80 text-slate-300 hover:bg-slate-800 border border-slate-800/80'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden={true} />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden truncate">{tab.shortLabel}</span>
                  <span
                    className={`text-[11px] px-1.5 py-0.5 rounded-full font-semibold ${
                      isActive
                        ? 'bg-indigo-500/50 text-white'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </header>
  );
};
