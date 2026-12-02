import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'primary' | 'subtle';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'primary' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
        <Smartphone className="w-4 h-4 shrink-0" />
        앱 모드 실행 중
      </span>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'primary'
            ? 'inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 min-h-[44px]'
            : 'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 min-h-[44px]'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        모바일/데스크톱 앱 설치
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={
          variant === 'primary'
            ? 'inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 min-h-[44px]'
            : 'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 min-h-[44px]'
        }
      >
        <Smartphone className="w-4 h-4 shrink-0" />
        {isIOS ? 'iPhone 홈 화면에 추가' : '홈 화면 앱으로 설치'}
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                모바일 앱으로 설치하기
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="닫기"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <ol className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed list-decimal list-inside">
                <li>Safari 하단의 <strong>공유(네모+화살표)</strong> 버튼을 누르세요.</li>
                <li>메뉴를 내려 <strong>홈 화면에 추가</strong>를 선택하세요.</li>
                <li>추가된 앱 아이콘으로 실행하면 웹과 실시간 동기화됩니다.</li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed list-decimal list-inside">
                <li>모바일 브라우저(Chrome/Edge/삼성 인터넷) 우측 상단 메뉴를 여세요.</li>
                <li><strong>앱 설치</strong> 또는 <strong>홈 화면에 추가</strong>를 선택하세요.</li>
                <li>동일한 Google 계정으로 로그인하면 웹에서 만든 테스트가 즉시 나타납니다.</li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 py-2.5 text-sm font-medium"
            >
              확인
            </button>
          </div>
        </div>
      )}
    </>
  );
};
