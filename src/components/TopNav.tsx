import React, { useState, useRef, useEffect } from 'react';
import {
  ChevronDown,
  Coins,
  Eye,
  HelpCircle,
  LogOut,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
} from 'lucide-react';
import type { AccountStatus, AppView } from '../types';
import { useAuth } from '../contexts/AuthContext';

interface TopNavProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  isAdmin?: boolean;
  canSwitchPreview?: boolean;
  userPreviewMode?: boolean;
  onToggleUserPreview?: () => void;
  coins?: number;
  level?: number;
  tierLabel?: string;
  accountStatus?: AccountStatus;
  onOpenTutorial: () => void;
}

const BASE_NAV_ITEMS: Array<{ id: AppView; label: string }> = [
  { id: 'dashboard', label: '대시보드' },
  { id: 'create', label: '만들기' },
  { id: 'library', label: '내 보관함' },
  { id: 'wrong-notes', label: '오답 노트' },
  { id: 'community', label: '커뮤니티' },
  { id: 'arena', label: '대결·랭킹' },
  { id: 'events', label: '이벤트' },
];

export const TopNav: React.FC<TopNavProps> = ({
  activeView,
  onNavigate,
  isDark,
  onToggleTheme,
  isAdmin = false,
  canSwitchPreview = false,
  userPreviewMode = false,
  onToggleUserPreview,
  coins = 0,
  level = 1,
  tierLabel = '브론즈 3',
  accountStatus = 'active',
  onOpenTutorial,
}) => {
  const { user, profile, signOutUser } = useAuth();
  const navItems = isAdmin
    ? [...BASE_NAV_ITEMS, { id: 'admin' as AppView, label: '관리자' }]
    : BASE_NAV_ITEMS;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const displayName = profile?.displayName || user?.displayName || '내 계정';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-12 md:h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 rounded-md"
        >
          블랭크노트
        </button>

        {/* Zone 2: concise single-line nav links (desktop) */}
        <nav className="hidden md:flex items-center gap-4 lg:gap-6 text-xs lg:text-sm font-medium" aria-label="주 메뉴">
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                  isActive
                    ? 'border-blue-600 text-blue-700 dark:text-blue-400 font-semibold'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary account/action control */}
        <div className="relative shrink-0" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-3 py-1.5 md:px-4 md:py-2 text-xs md:text-sm font-medium text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0 min-h-[36px] md:min-h-[40px]"
          >
            <span className="max-w-[96px] truncate">{displayName}</span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              ·
            </span>
            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold tabular-nums">
              <Coins className="w-3.5 h-3.5 shrink-0" />
              {isAdmin ? '무제한' : `${coins}`}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-2 w-60 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg py-1.5 z-50">
              <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {displayName}
                  </p>
                  {!isAdmin && accountStatus === 'restricted' && (
                    <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      기능 제한
                    </span>
                  )}
                </div>
                {user?.email && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {user.email}
                  </p>
                )}
                <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums pt-0.5">
                  Lv.{level} · {tierLabel} ·{' '}
                  {isAdmin
                    ? '코인 무제한'
                    : `코인 ${coins}`}
                </p>
              </div>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('admin');
                    setMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors"
                >
                  <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  관리자 페이지
                </button>
              )}

              {canSwitchPreview && onToggleUserPreview && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onToggleUserPreview();
                  }}
                  className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                    userPreviewMode
                      ? 'text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {userPreviewMode ? (
                    <>
                      <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      관리자 시점으로 돌아가기
                    </>
                  ) : (
                    <>
                      <Eye className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                      이용자 시점으로 보기
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenTutorial();
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <HelpCircle className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                사용 가이드 (튜토리얼)
              </button>

              <button
                type="button"
                onClick={() => {
                  onNavigate('sync');
                  setMenuOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Smartphone className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                모바일 동기화 및 앱 설치
              </button>

              <button
                type="button"
                onClick={() => {
                  onToggleTheme();
                  setMenuOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                {isDark ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-slate-500" />}
                {isDark ? '라이트 모드로 전환' : '다크 모드로 전환'}
              </button>

              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  void signOutUser();
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                로그아웃
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
