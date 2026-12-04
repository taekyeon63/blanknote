import React from 'react';
import { BarChart3, BookOpen, Camera, FileWarning, Globe, Megaphone, Swords } from 'lucide-react';
import type { AppView } from '../types';

interface MobileBottomNavProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  activeWrongCount: number;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeView,
  onNavigate,
  activeWrongCount,
}) => {
  const tabs: Array<{
    id: AppView;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'dashboard', label: '홈', icon: BarChart3 },
    { id: 'create', label: '만들기', icon: Camera },
    { id: 'library', label: '보관함', icon: BookOpen },
    { id: 'wrong-notes', label: '오답', icon: FileWarning, badge: activeWrongCount },
    { id: 'community', label: '커뮤니티', icon: Globe },
    { id: 'arena', label: '대결', icon: Swords },
    { id: 'events', label: '이벤트', icon: Megaphone },
  ];

  return (
    <nav
      aria-label="모바일 하단 탐색"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md pb-safe"
    >
      <div className="grid grid-cols-7 h-[60px] items-center">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onNavigate(tab.id)}
              className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active
                  ? 'text-blue-600 dark:text-blue-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] leading-none tracking-tight whitespace-nowrap">
                {tab.label}
              </span>
              {tab.badge && tab.badge > 0 ? (
                <span className="absolute top-1 right-3 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                  {tab.badge > 99 ? '99+' : tab.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
