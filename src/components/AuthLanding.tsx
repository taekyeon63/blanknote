import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  LineChart,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { PWAInstallButton } from './PWAInstallButton';

type AuthPanelMode = 'login' | 'signup' | 'reset';

export const AuthLanding: React.FC = () => {
  const {
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    signInWithGoogle,
    signingIn,
    authError,
    clearAuthError,
  } = useAuth();

  const [mode, setMode] = useState<AuthPanelMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [resetSentEmail, setResetSentEmail] = useState<string | null>(null);

  const emailInputRef = useRef<HTMLInputElement>(null);

  const switchMode = (nextMode: AuthPanelMode) => {
    setMode(nextMode);
    setLocalError(null);
    setResetSentEmail(null);
    clearAuthError();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setResetSentEmail(null);
    clearAuthError();

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setLocalError('이메일 주소를 입력해 주세요.');
      return;
    }

    if (mode === 'reset') {
      try {
        await sendPasswordReset(trimmedEmail);
        setResetSentEmail(trimmedEmail);
      } catch {
        // Error surfaced via authError
      }
      return;
    }

    if (!password) {
      setLocalError('비밀번호를 입력해 주세요.');
      return;
    }

    if (mode === 'signup') {
      const trimmedName = displayName.trim();
      if (!trimmedName) {
        setLocalError('사용하실 닉네임(이름)을 입력해 주세요.');
        return;
      }
      if (password.length < 6) {
        setLocalError('비밀번호는 6자 이상으로 입력해 주세요.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('비밀번호 확인이 일치하지 않습니다.');
        return;
      }

      try {
        await signUpWithEmail({
          email: trimmedEmail,
          password,
          displayName: trimmedName,
        });
      } catch {
        // Error surfaced via authError
      }
      return;
    }

    try {
      await signInWithEmail(trimmedEmail, password);
    } catch {
      // Error surfaced via authError
    }
  };

  const visibleError = localError || authError;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
            블랭크노트
          </span>
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-400">
            <a
              href="#workflow"
              className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
            >
              학습 흐름
            </a>
            <a
              href="#sync"
              className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
            >
              모바일 동기화
            </a>
          </nav>
          <button
            type="button"
            onClick={() => {
              switchMode('login');
              emailInputRef.current?.focus();
            }}
            className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            로그인
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 lg:py-16 space-y-16">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left 6 cols: Editorial Value Proposition */}
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-400 tracking-tight">
              사진·텍스트 빈칸 생성 · 자동 오답 노트 · 모바일 실시간 동기화
            </p>
            <h1
              className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.18]"
              style={{ textWrap: 'balance' }}
            >
              교과서와 학습지 사진으로 바로 만드는 나만의 빈칸 노트
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              필기·프린트 사진이나 정리된 텍스트를 올리면 핵심 개념이 빈칸 문제와 실전 시험 문제로 바뀝니다.
              블랭크노트 계정을 만들면 PC와 스마트폰에서 학습 기록과 오답 노트가 실시간으로 이어집니다.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <PWAInstallButton variant="subtle" />
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 pt-1">
              <span>무료 클라우드 저장</span>
              <span aria-hidden="true">·</span>
              <span>iOS / Android 홈 화면 설치</span>
              <span aria-hidden="true">·</span>
              <span>커뮤니티 테스트 공유 &amp; 질문답변</span>
            </div>
          </div>

          {/* Right 6 cols: Native Account Login / Signup Card */}
          <div className="lg:col-span-6 flex justify-center lg:justify-end">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm space-y-5">
              {mode === 'reset' ? (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 mb-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    로그인으로 돌아가기
                  </button>
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                    <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                      비밀번호 재설정
                    </h2>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    가입하신 이메일 주소를 입력하면 비밀번호 변경 링크를 보내드립니다.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className={`py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                        mode === 'login'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      로그인
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className={`py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                        mode === 'signup'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      회원가입
                    </button>
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {mode === 'login'
                      ? '블랭크노트 계정 이메일과 비밀번호로 로그인하세요.'
                      : '별도 외부 계정 없이 이메일만으로 새 계정을 만들 수 있습니다.'}
                  </p>
                </div>
              )}

              {visibleError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs text-red-700 dark:text-red-300 leading-relaxed"
                >
                  {visibleError}
                </div>
              )}

              {resetSentEmail && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2 leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    <strong>{resetSentEmail}</strong> 주소로 비밀번호 재설정 메일을 보냈습니다. 메일함(스팸함 포함)을 확인해 주세요.
                  </span>
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
                {mode === 'signup' && (
                  <div className="space-y-1">
                    <label
                      htmlFor="auth-display-name"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      닉네임 (이름)
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-display-name"
                        type="text"
                        autoComplete="name"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        maxLength={100}
                        placeholder="예: 김수험"
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    이메일
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      ref={emailInputRef}
                      id="auth-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      maxLength={200}
                      placeholder="name@example.com"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                {mode !== 'reset' && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="auth-password"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        비밀번호
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('reset')}
                          className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          비밀번호 찾기
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        minLength={6}
                        maxLength={128}
                        placeholder={mode === 'signup' ? '6자 이상 입력' : '비밀번호 입력'}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-10 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                {mode === 'signup' && (
                  <div className="space-y-1">
                    <label
                      htmlFor="auth-password-confirm"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      비밀번호 확인
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-password-confirm"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        minLength={6}
                        maxLength={128}
                        placeholder="비밀번호를 한 번 더 입력"
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 pt-0.5">
                      가입 시 입력하신 이메일로 본인 확인 링크가 1회 발송됩니다.
                    </p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white py-3 px-4 text-sm font-semibold transition-colors min-h-[46px]"
                >
                  {signingIn ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      처리 중...
                    </>
                  ) : mode === 'login' ? (
                    <>
                      이메일로 로그인
                      <ArrowRight className="w-4 h-4" />
                    </>
                  ) : mode === 'signup' ? (
                    <>
                      계정 만들기
                      <ArrowRight className="w-4 h-4" />
                    </>
                  ) : (
                    '재설정 메일 보내기'
                  )}
                </button>
              </form>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center" aria-hidden="true">
                  <div className="w-full border-t border-slate-200 dark:border-slate-800" />
                </div>
                <div className="relative flex justify-center text-[11px]">
                  <span className="bg-white dark:bg-slate-900 px-2.5 text-slate-400">또는</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                disabled={signingIn}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 text-slate-700 dark:text-slate-200 py-2.5 px-4 text-xs font-medium transition-colors min-h-[42px]"
              >
                기존 Google 계정으로 계속하기
              </button>
            </div>
          </div>
        </section>

        <section
          id="workflow"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 pt-4 border-t border-slate-200 dark:border-slate-800"
        >
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-2.5">
            <Camera className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold">사진·텍스트 간편 제작</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              여러 장의 교과서 사진이나 직접 입력한 텍스트로 빈칸·실전 시험 문제를 만듭니다.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-2.5">
            <BookOpenCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold">암기·테스트 &amp; 자동 오답</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              초성 힌트 암기 모드와 실전 채점 모드를 오가며 틀린 문항은 오답 노트에 자동 누적됩니다.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-2.5">
            <LineChart className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold">맞춤 피드백 &amp; 목표 추천</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              공부 시간과 성취도를 분석해 매일 실천 가능한 목표 분량과 루틴 팁을 제안합니다.
            </p>
          </div>
          <div
            id="sync"
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-2.5"
          >
            <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
              <RefreshCw className="w-5 h-5" />
              <Globe className="w-4 h-4" />
            </div>
            <h2 className="text-base font-semibold">커뮤니티 &amp; 질문답변</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              휴대폰과 PC가 실시간 동기화되며 만든 테스트 공유와 질문·답변까지 함께 이용합니다.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
};
