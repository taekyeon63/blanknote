import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  RefreshCw,
  Smartphone,
  WifiOff,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useAuth } from '../contexts/AuthContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type { SyncMetadataState } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface MobileSyncHubProps {
  syncState: SyncMetadataState;
  counts: {
    tests: number;
    wrongNotes: number;
    studyLogs: number;
  };
}

export const MobileSyncHub: React.FC<MobileSyncHubProps> = ({ syncState, counts }) => {
  const { user, profile } = useAuth();
  const isOnline = useOnlineStatus();
  const [copied, setCopied] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const handleCopyUrl = async () => {
    if (!appUrl) return;
    await navigator.clipboard.writeText(appUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  };

  const formattedLastSync = syncState.lastSyncedAt
    ? new Date(syncState.lastSyncedAt).toLocaleTimeString('ko-KR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '-';

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          모바일 앱 · 웹 실시간 동기화
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          PC에서 만든 빈칸 테스트와 오답 노트가 스마트폰 앱에서도 지연 없이 즉시 동기화됩니다.
        </p>
      </div>

      {/* Hero Sync Status & Visual */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {!isOnline ? (
                  <WifiOff className="w-5 h-5 text-amber-600" />
                ) : syncState.hasPendingWrites ? (
                  <RefreshCw className="w-5 h-5 text-blue-600 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                )}
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {!isOnline
                    ? '오프라인 캐시 모드 (재연결 시 자동 동기화)'
                    : syncState.hasPendingWrites
                    ? '클라우드 변경사항 동기화 중...'
                    : '모바일 · 웹 클라우드 실시간 연결됨'}
                </h2>
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              현재 <strong className="text-slate-900 dark:text-slate-100">{user?.email || profile?.displayName}</strong> 계정으로
              기기 내 오프라인 저장소와 실시간 클라우드 동기화가 함께 켜져 있습니다.
              지하철이나 비행기 모드에서 푼 문제도 인터넷이 연결되는 즉시 다른 기기와 안전하게 맞춰집니다.
            </p>

            <div className="grid grid-cols-3 gap-3 pt-2">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-3.5">
                <span className="text-xs text-slate-500 dark:text-slate-400">동기화된 테스트</span>
                <p className="text-xl font-bold font-mono-nums text-slate-900 dark:text-slate-100 mt-1">
                  {counts.tests}개
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-3.5">
                <span className="text-xs text-slate-500 dark:text-slate-400">동기화된 오답</span>
                <p className="text-xl font-bold font-mono-nums text-slate-900 dark:text-slate-100 mt-1">
                  {counts.wrongNotes}개
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-3.5">
                <span className="text-xs text-slate-500 dark:text-slate-400">학습 세션 로그</span>
                <p className="text-xl font-bold font-mono-nums text-slate-900 dark:text-slate-100 mt-1">
                  {counts.studyLogs}회
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <Cloud className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span className="font-mono-nums">마지막 동기화 확인: {formattedLastSync}</span>
            </div>
            <PWAInstallButton variant="primary" />
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900 min-h-[260px]">
          {!imgFailed ? (
            <img
              src="/src/assets/images/mobile_sync_companion_1795703193881.jpg"
              alt="스마트폰과 태블릿이 나란히 놓인 모바일 동기화 이미지"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover min-h-[260px] lg:h-full"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-slate-100 dark:bg-slate-800">
              <Smartphone className="w-10 h-10 text-blue-600 mb-3" />
              <p className="text-sm font-medium">모바일과 웹 어디서나 이어서 학습하세요</p>
            </div>
          )}
        </div>
      </div>

      {/* QR Code Mobile Hand-off & PWA Setup Guide */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        <div className="md:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col items-center text-center space-y-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            스마트폰 카메라로 바로 열기
          </h3>
          <div className="p-4 rounded-xl bg-white border border-slate-200">
            {appUrl ? <QRCodeSVG value={appUrl} size={156} level="M" /> : null}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            QR 코드를 스캔해 모바일 브라우저에서 열고 홈 화면에 추가하면 네이티브 앱처럼 전체 화면으로 실행됩니다.
          </p>
          <div className="w-full flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={appUrl}
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-700 dark:text-slate-300"
            />
            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? '복사됨' : '복사'}
            </button>
          </div>
        </div>

        <div className="md:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            기기간 1초 실시간 동기화 사용 방법
          </h3>
          <ol className="space-y-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed list-decimal list-inside">
            <li>
              <strong className="text-slate-900 dark:text-slate-100">동일한 Google 계정 로그인:</strong>{' '}
              PC 웹과 모바일 앱에서 같은 Google 계정(<span className="font-mono text-xs">{user?.email}</span>)으로 로그인하면 즉시 같은 학습 데이터로 동기화됩니다.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-slate-100">사진은 폰으로, 정리는 웹으로:</strong>{' '}
              스마트폰 카메라로 학습지를 일괄 촬영해 올리면 PC 대시보드와 보관함에 별도 새로고침 없이 바로 나타납니다.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-slate-100">오프라인 캐시 지원:</strong>{' '}
              한 번 불러온 테스트와 오답 노트는 기기 내부에 안전하게 캐싱되어 지하철 등 통신이 불안정한 환경에서도 암기 모드를 이용할 수 있습니다.
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
};
