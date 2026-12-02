import React, { useState } from 'react';
import { ArrowRight, BookOpenCheck, Camera, Globe, LineChart, RefreshCw } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { PWAInstallButton } from './PWAInstallButton';

export const AuthLanding: React.FC = () => {
  const { signInWithGoogle, signingIn, authError } = useAuth();
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
            블랭크노트
          </span>
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-400">
            <a href="#workflow" className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0">
              학습 흐름
            </a>
            <a href="#sync" className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0">
              모바일 동기화
            </a>
          </nav>
          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={signingIn}
            className="rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            {signingIn ? '연결 중...' : 'Google로 시작하기'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 lg:py-16 space-y-16">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-400 tracking-tight">
              AI 사진 인식 빈칸 생성 · 자동 오답 노트 · 모바일 실시간 동기화
            </p>
            <h1
              className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.18]"
              style={{ textWrap: 'balance' }}
            >
              교과서와 학습지 사진으로 바로 만드는 나만의 AI 빈칸 노트
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              여러 장의 필기·프린트 사진을 한 번에 올리면 AI가 핵심 개념을 빈칸 문제로 바꿔줍니다.
              PC에서 만든 테스트를 지하철에서 스마트폰 앱으로 이어서 암기하고, 틀린 문항은 자동으로 오답 노트에 쌓입니다.
            </p>

            {authError && (
              <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
                로그인 오류: {authError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={signInWithGoogle}
                disabled={signingIn}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white px-6 py-3.5 text-sm font-semibold transition-colors min-h-[48px] whitespace-nowrap"
              >
                {signingIn ? '로그인 창 여는 중...' : 'Google 계정으로 동기화 시작'}
                <ArrowRight className="w-4 h-4" />
              </button>
              <PWAInstallButton variant="subtle" />
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 pt-1">
              <span>무료 클라우드 저장</span>
              <span aria-hidden="true">·</span>
              <span>iOS / Android 홈 화면 설치</span>
              <span aria-hidden="true">·</span>
              <span>사이트 내 커뮤니티 공유</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[280px] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
              {!imgFailed ? (
                <img
                  src="/src/assets/images/hero_study_desk_1795703192949.jpg"
                  alt="교과서와 노트, 스마트폰과 노트북이 나란히 놓인 깔끔한 학습 책상"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover min-h-[280px] lg:h-full"
                />
              ) : (
                <div className="w-full h-full min-h-[300px] bg-gradient-to-br from-slate-100 to-blue-50 dark:from-slate-900 dark:to-slate-800 flex flex-col items-center justify-center p-8 text-center">
                  <BookOpenCheck className="w-10 h-10 text-blue-600 mb-3" />
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    학습지 촬영부터 암기, 오답 관리까지 하나의 워크스페이스에서
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>

        <section id="workflow" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-2.5">
            <Camera className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold">여러 사진 일괄 업로드</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              여러 페이지의 교과서와 프린트를 한 번에 올려 단원별 빈칸 세트로 자동 변환합니다.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-2.5">
            <BookOpenCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold">암기·테스트 & 자동 오답</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              초성 힌트 암기 모드와 실전 채점 모드를 오가며 틀린 문항은 오답 노트에 자동 누적됩니다.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-2.5">
            <LineChart className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold">맞춤 피드백 & 목표 추천</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              공부 시간과 성취도를 분석해 매일 실천 가능한 목표 분량과 루틴 팁을 제안합니다.
            </p>
          </div>
          <div id="sync" className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-2.5">
            <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
              <RefreshCw className="w-5 h-5" />
              <Globe className="w-4 h-4" />
            </div>
            <h2 className="text-base font-semibold">모바일·웹 동기화 & 커뮤니티</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              휴대폰과 PC가 실시간 동기화되며 만든 테스트를 커뮤니티에 올려 모두와 함께 풀 수 있습니다.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
};
