import { useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Coins,
  Eye,
  LogOut,
  MailCheck,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { getTxDateKey, useSyncedStudyData } from './hooks/useSyncedStudyData';
import { getLocalDateKey } from './utils/koreanNormalize';
import type { AccountStatus, AppView, BlankTest, CommunityPost } from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthLanding } from './components/AuthLanding';
import { TopNav } from './components/TopNav';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OfflineIndicator } from './components/OfflineIndicator';
import { DashboardView } from './components/DashboardView';
import { BatchUploadStudio } from './components/BatchUploadStudio';
import { TestLibraryView } from './components/TestLibraryView';
import { WrongNotesView } from './components/WrongNotesView';
import { CommunityView } from './components/CommunityView';
import { StudyWorkspace } from './components/StudyWorkspace';
import { MobileSyncHub } from './components/MobileSyncHub';
import { ShareModal } from './components/ShareModal';
import { SharedTestViewer } from './components/SharedTestViewer';
import { AdminView } from './components/AdminView';
import { TestEditorModal } from './components/TestEditorModal';
import { TutorialModal } from './components/TutorialModal';
import { EventsView } from './components/EventsView';
import { ArenaView } from './components/ArenaView';
import { calculateTierProgress } from './utils/progression';

function MainAppShell() {
  const {
    user,
    authReady,
    emailVerified,
    profile,
    userAccount,
    accountReady,
    isAdmin,
    isPrimaryAdmin,
    resendVerificationEmail,
    refreshVerificationStatus,
    signOutUser,
    updateDailyGoals,
    completeTutorial,
  } = useAuth();
  const {
    tests,
    wrongNotes,
    studyLogs,
    communityPosts,
    allCommunityPosts,
    qnaQuestions,
    allQnaQuestions,
    qnaAnswers,
    allQnaAnswers,
    coinTransactions,
    allUserAccounts,
    allLearnerProfiles,
    leaderboardProfiles,
    myLearnerProfile,
    friends,
    events,
    allEvents,
    battles,
    lastRewardNotice,
    dismissRewardNotice,
    lastProgressionNotice,
    dismissProgressionNotice,
    maintenanceConfig,
    adminRoles,
    loading,
    syncState,
    saveNewTest,
    updateTestContent,
    deleteTest,
    recordTestAttemptStats,
    recordStudySession,
    upsertWrongNotes,
    reviewWrongNoteAttempt,
    toggleWrongNoteStatus,
    deleteWrongNote,
    forkSharedTest,
    publishToCommunity,
    unpublishFromCommunity,
    forkCommunityPost,
    saveMaintenanceConfig,
    adminUpdateCommunityPost,
    adminDeleteCommunityPost,
    grantAdminRole,
    revokeAdminRole,
    createQnaQuestion,
    resolveQnaQuestion,
    adminToggleQnaStatus,
    adminToggleQnaVisibility,
    deleteQnaQuestion,
    createQnaAnswer,
    deleteQnaAnswer,
    awardMissionCoins,
    spendAiCoins,
    adminUpdateUserAccount,
    adminLookupUserAccount,
    addFriendByCode,
    removeFriend,
    createEvent,
    updateEvent,
    deleteEvent,
    createBattle,
    joinBattle,
    joinBattleByInviteCode,
    submitBattleResult,
    claimBattleReward,
    cancelBattle,
    adminUpdateLearnerProfile,
    syncAllRegisteredMembersToLeaderboard,
  } = useSyncedStudyData();

  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [communityTab, setCommunityTab] = useState<'tests' | 'qna'>('tests');
  const [selectedTestId, setSelectedTestId] = useState<string | null>(null);
  const [previewCommunityPost, setPreviewCommunityPost] = useState<CommunityPost | null>(null);
  const [studyMode, setStudyMode] = useState<'memorize' | 'test'>('memorize');
  const [shareTargetTest, setShareTargetTest] = useState<BlankTest | null>(null);
  const [editingFullTest, setEditingFullTest] = useState<BlankTest | null>(null);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [tutorialPromptedUid, setTutorialPromptedUid] = useState<string | null>(null);
  const [shareIdParam, setShareIdParam] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('share');
  });
  const [checkingVerify, setCheckingVerify] = useState(false);
  const [resendingVerify, setResendingVerify] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [userPreviewMode, setUserPreviewMode] = useState(false);
  const [previewAccountStatus, setPreviewAccountStatus] = useState<AccountStatus>('active');
  const [previewZeroCoins, setPreviewZeroCoins] = useState(false);

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('blanknote_theme') === 'dark';
  });

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('blanknote_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('blanknote_theme', 'light');
    }
  }, [isDark]);

  // Auto-open tutorial once for newly signed-up / first-time users
  useEffect(() => {
    if (!user || !emailVerified || !accountReady || !userAccount) return;
    if (tutorialPromptedUid === user.uid) return;
    setTutorialPromptedUid(user.uid);
    const localDone = localStorage.getItem(`blanknote_tutorial_done_${user.uid}`) === '1';
    if (!userAccount.tutorialCompleted && !localDone) {
      setTutorialOpen(true);
    }
  }, [user, emailVerified, accountReady, userAccount, tutorialPromptedUid]);

  // Auto-dismiss coin reward toast
  useEffect(() => {
    if (!lastRewardNotice) return;
    const timer = window.setTimeout(() => {
      dismissRewardNotice();
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [lastRewardNotice, dismissRewardNotice]);

  // Auto-dismiss progression toast
  useEffect(() => {
    if (!lastProgressionNotice) return;
    const timer = window.setTimeout(() => {
      dismissProgressionNotice();
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [lastProgressionNotice, dismissProgressionNotice]);

  const clearShareUrl = () => {
    setShareIdParam(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('share');
    window.history.replaceState({}, '', url.pathname + url.search);
  };

  if (shareIdParam) {
    return (
      <SharedTestViewer
        shareId={shareIdParam}
        onExitShare={clearShareUrl}
        onForkSharedTest={forkSharedTest}
        onOpenForkedTest={(forked) => {
          clearShareUrl();
          setSelectedTestId(forked.id);
          setStudyMode('memorize');
          setActiveView('study');
        }}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-sm text-slate-500 dark:text-slate-400">
          동기화 세션 확인 중...
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthLanding />;
  }

  if (!emailVerified) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 space-y-5 shadow-sm">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <MailCheck className="w-7 h-7" />
          </div>

          <div className="text-center space-y-2">
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              이메일 인증을 완료해 주세요
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              <strong className="text-slate-900 dark:text-slate-100">{user.email}</strong>
              (으)로 본인 확인 메일을 발송했습니다. 메일함(또는 스팸함)의 인증 링크를 클릭한 뒤 아래 확인 버튼을 눌러주세요.
            </p>
          </div>

          {verifyNotice && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{verifyNotice}</span>
            </div>
          )}

          {verifyError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300"
            >
              {verifyError}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={checkingVerify}
              onClick={async () => {
                setCheckingVerify(true);
                setVerifyError(null);
                setVerifyNotice(null);
                try {
                  const ok = await refreshVerificationStatus();
                  if (!ok) {
                    setVerifyError(
                      '아직 이메일 인증이 확인되지 않았습니다. 메일함의 인증 링크를 먼저 클릭해 주세요.'
                    );
                  }
                } catch {
                  setVerifyError('인증 상태를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.');
                } finally {
                  setCheckingVerify(false);
                }
              }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white py-3 px-4 text-sm font-semibold min-h-[44px]"
            >
              <RefreshCw className={`w-4 h-4 ${checkingVerify ? 'animate-spin' : ''}`} />
              {checkingVerify ? '인증 상태 확인 중...' : '인증 완료 확인하고 시작하기'}
            </button>

            <button
              type="button"
              disabled={resendingVerify}
              onClick={async () => {
                setResendingVerify(true);
                setVerifyError(null);
                setVerifyNotice(null);
                try {
                  await resendVerificationEmail();
                  setVerifyNotice('인증 메일을 다시 보냈습니다. 메일함을 확인해 주세요.');
                } catch (err: unknown) {
                  setVerifyError(
                    err instanceof Error
                      ? err.message
                      : '인증 메일 재발송에 실패했습니다. 잠시 후 다시 시도해 주세요.'
                  );
                } finally {
                  setResendingVerify(false);
                }
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 text-slate-700 dark:text-slate-200 py-2.5 px-4 text-xs font-semibold min-h-[42px]"
            >
              {resendingVerify ? '재발송 중...' : '인증 메일 다시 보내기'}
            </button>

            <button
              type="button"
              onClick={() => void signOutUser()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-4 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              <LogOut className="w-3.5 h-3.5" />
              다른 계정으로 로그인
            </button>
          </div>
        </div>
      </div>
    );
  }

  const effectiveIsAdmin = isAdmin && !userPreviewMode;
  const effectiveAccountStatus: AccountStatus =
    isAdmin && userPreviewMode ? previewAccountStatus : userAccount?.accountStatus ?? 'active';
  const effectiveCoins =
    isAdmin && userPreviewMode && previewZeroCoins ? 0 : userAccount?.coins ?? 0;
  const effectiveUserAccount = userAccount
    ? {
        ...userAccount,
        coins: effectiveCoins,
        accountStatus: effectiveAccountStatus,
      }
    : null;

  const enterUserPreview = () => {
    setUserPreviewMode(true);
    setPreviewAccountStatus('active');
    setPreviewZeroCoins(false);
    if (activeView === 'admin') {
      setActiveView('dashboard');
    }
  };

  const exitUserPreview = (returnToAdmin = false) => {
    setUserPreviewMode(false);
    setPreviewAccountStatus('active');
    setPreviewZeroCoins(false);
    if (returnToAdmin && isAdmin) {
      setActiveView('admin');
    }
  };

  const adminPreviewBanner =
    isAdmin && userPreviewMode ? (
      <div className="bg-blue-600 text-white px-4 py-2 text-xs z-40">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 font-medium">
            <Eye className="w-4 h-4 shrink-0" />
            <span>이용자 시점으로 보는 중</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-blue-700/80 p-0.5">
              {(
                [
                  { id: 'active', label: '정상 계정' },
                  { id: 'restricted', label: '기능 제한' },
                  { id: 'suspended', label: '이용 정지' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPreviewAccountStatus(opt.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    previewAccountStatus === opt.id
                      ? 'bg-white text-blue-700'
                      : 'text-blue-100 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setPreviewZeroCoins((v) => !v)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                previewZeroCoins
                  ? 'border-amber-200 bg-amber-300 text-slate-900'
                  : 'border-blue-400/60 bg-blue-700/60 text-blue-50 hover:bg-blue-700'
              }`}
            >
              {previewZeroCoins ? '0코인 체험 중' : '0코인 체험'}
            </button>

            <button
              type="button"
              onClick={() => exitUserPreview(true)}
              className="rounded-lg bg-white text-blue-700 hover:bg-blue-50 px-3 py-1 text-[11px] font-bold transition-colors"
            >
              관리자 시점으로 돌아가기
            </button>
          </div>
        </div>
      </div>
    ) : null;

  // Global maintenance lock blocks non-admin users across the entire app
  if (!effectiveIsAdmin && maintenanceConfig.globalMaintenance) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
        {adminPreviewBanner}
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-amber-200 dark:border-amber-900 bg-white dark:bg-slate-900 p-8 text-center space-y-5 shadow-sm">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center">
              <Wrench className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                서비스 전체 점검 안내
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {maintenanceConfig.maintenanceMessage ||
                  '안정적인 학습 환경을 위해 시스템 점검을 진행 중입니다. 잠시 후 다시 접속해 주세요.'}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white py-2.5 px-4 text-sm font-semibold min-h-[44px]"
              >
                새로고침하여 확인
              </button>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 min-h-[44px]"
              >
                <LogOut className="w-4 h-4" />
                로그아웃
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Suspended account lock blocks non-admin users
  if (!effectiveIsAdmin && effectiveAccountStatus === 'suspended') {
    return (
      <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
        {adminPreviewBanner}
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 p-8 text-center space-y-5 shadow-sm">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center">
              <Ban className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                계정 이용 정지 안내
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                관리자에 의해 현재 계정의 서비스 이용이 정지되었습니다. 문의 사항이 있다면 관리자에게 연락해 주세요.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 min-h-[44px]"
            >
              <LogOut className="w-4 h-4" />
              로그아웃
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isRestrictedUser = !effectiveIsAdmin && effectiveAccountStatus === 'restricted';
  const activeTest = tests.find((t) => t.id === selectedTestId) || null;
  const activeWrongCount = wrongNotes.filter((n) => n.status === 'active').length;
  const hasAnyMaintenanceFlag =
    maintenanceConfig.globalMaintenance ||
    maintenanceConfig.disableAiQuiz ||
    maintenanceConfig.disableLocalCreate ||
    maintenanceConfig.disableCommunity ||
    maintenanceConfig.disableStudy;

  const handleStartStudy = (test: BlankTest, mode: 'memorize' | 'test') => {
    setPreviewCommunityPost(null);
    setSelectedTestId(test.id);
    setStudyMode(mode);
    setActiveView('study');
  };

  const handleOpenCommunityStudy = (post: CommunityPost, mode: 'memorize' | 'test') => {
    setSelectedTestId(null);
    setPreviewCommunityPost(post);
    setStudyMode(mode);
    setActiveView('study');
  };

  const handleFinishTutorial = async () => {
    localStorage.setItem(`blanknote_tutorial_done_${user.uid}`, '1');
    await completeTutorial();
  };

  const navActiveView: AppView =
    activeView === 'study'
      ? previewCommunityPost
        ? 'community'
        : 'library'
      : activeView;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {adminPreviewBanner}
      <TopNav
        activeView={navActiveView}
        onNavigate={(view) => {
          setPreviewCommunityPost(null);
          setActiveView(view);
        }}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
        isAdmin={effectiveIsAdmin}
        canSwitchPreview={isAdmin}
        userPreviewMode={userPreviewMode}
        onToggleUserPreview={() => (userPreviewMode ? exitUserPreview(false) : enterUserPreview())}
        coins={effectiveCoins}
        level={myLearnerProfile?.level || 1}
        tierLabel={calculateTierProgress(myLearnerProfile?.sp || 0).definition.label}
        accountStatus={effectiveAccountStatus}
        onOpenTutorial={() => setTutorialOpen(true)}
      />

      <main className="flex-1 w-full px-4 sm:px-6 pt-6 pb-24 md:pb-12">
        {effectiveIsAdmin && hasAnyMaintenanceFlag && (
          <div className="max-w-7xl mx-auto mb-5 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/35 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                현재 점검 차단이 켜져 있습니다 (일반 사용자는 해당 기능 이용 불가 · 관리자는 정상 이용 가능).
              </span>
            </div>
            {activeView !== 'admin' && (
              <button
                type="button"
                onClick={() => setActiveView('admin')}
                className="font-semibold underline underline-offset-2 hover:opacity-80"
              >
                관리자 탭에서 관리
              </button>
            )}
          </div>
        )}

        {isRestrictedUser && (
          <div className="max-w-7xl mx-auto mb-5 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/35 px-4 py-2.5 flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              현재 계정은 관리자에 의해 기능 제한 상태입니다 (커뮤니티 글 작성 및 AI 문제 출제가 제한되며, 개인 학습·무료 만들기는 이용 가능합니다).
            </span>
          </div>
        )}

        {activeView === 'dashboard' && (
          <DashboardView
            profile={profile}
            userAccount={effectiveUserAccount}
            myLearnerProfile={myLearnerProfile}
            activeEventsCount={events.filter((ev) => {
              const t = getLocalDateKey();
              return ev.startDate <= t && t <= ev.endDate;
            }).length}
            openBattlesCount={battles.filter(
              (b) =>
                (b.status === 'waiting' &&
                  b.opponentId === '' &&
                  b.creatorId !== user.uid &&
                  (b.targetFriendId === '' || b.targetFriendId === user.uid)) ||
                ((b.creatorId === user.uid || b.opponentId === user.uid) &&
                  b.status === 'completed' &&
                  ((b.creatorId === user.uid && !b.creatorRewardClaimed) ||
                    (b.opponentId === user.uid && !b.opponentRewardClaimed)))
            ).length}
            isAdmin={effectiveIsAdmin}
            tests={tests}
            wrongNotes={wrongNotes}
            studyLogs={studyLogs}
            coinTransactions={coinTransactions}
            qnaQuestions={qnaQuestions}
            qnaAnswers={qnaAnswers}
            currentUserId={user.uid}
            onUpdateGoals={updateDailyGoals}
            onOpenTutorial={() => setTutorialOpen(true)}
            onClaimQnaReward={async (qId) => {
              await awardMissionCoins('receive_qna_answer', qId, '질문하고 답변받기 미션 완료');
            }}
            onGoCreate={() => setActiveView('create')}
            onGoQna={() => {
              setPreviewCommunityPost(null);
              setCommunityTab('qna');
              setActiveView('community');
            }}
            onGoWrongNotes={() => setActiveView('wrong-notes')}
            onGoArena={() => setActiveView('arena')}
            onGoEvents={() => setActiveView('events')}
            onStartStudy={handleStartStudy}
          />
        )}

        {activeView === 'create' && (
          <BatchUploadStudio
            wrongNotes={wrongNotes}
            userCoins={effectiveCoins}
            isAdmin={effectiveIsAdmin}
            isRestricted={isRestrictedUser}
            createMissionDoneToday={coinTransactions.some(
              (t) => t.missionKey === 'create_test' && getTxDateKey(t) === getLocalDateKey()
            )}
            aiDisabled={!effectiveIsAdmin && maintenanceConfig.disableAiQuiz}
            localDisabled={!effectiveIsAdmin && maintenanceConfig.disableLocalCreate}
            maintenanceMessage={maintenanceConfig.maintenanceMessage}
            onSpendAiCoins={spendAiCoins}
            onSaveTest={saveNewTest}
            onAfterCreateTest={async (saved) => {
              await awardMissionCoins(
                'create_test',
                saved.id,
                `빈칸 테스트 만들기 (${saved.title})`
              );
            }}
            onStartStudy={handleStartStudy}
            onGoMissions={() => setActiveView('dashboard')}
          />
        )}

        {activeView === 'library' && (
          <TestLibraryView
            tests={tests}
            loading={loading}
            studyDisabled={!effectiveIsAdmin && maintenanceConfig.disableStudy}
            onStartStudy={handleStartStudy}
            onShare={(t) => setShareTargetTest(t)}
            onEditItems={(t) => setEditingFullTest(t)}
            onDelete={deleteTest}
            onUpdateMeta={async (test, nextTitle, nextSubject) => {
              await updateTestContent(test.id, {
                title: nextTitle,
                subject: nextSubject,
                items: test.items,
              });
            }}
            onGoCreate={() => setActiveView('create')}
          />
        )}

        {activeView === 'wrong-notes' && (
          <WrongNotesView
            wrongNotes={wrongNotes}
            aiDisabled={!effectiveIsAdmin && maintenanceConfig.disableAiQuiz}
            maintenanceMessage={maintenanceConfig.maintenanceMessage}
            onReviewAttempt={reviewWrongNoteAttempt}
            onToggleStatus={toggleWrongNoteStatus}
            onDeleteNote={deleteWrongNote}
            onSaveGeneratedTest={saveNewTest}
            onAfterCreateTest={async (saved) => {
              await awardMissionCoins(
                'create_test',
                saved.id,
                `오답 복습 테스트 만들기 (${saved.title})`
              );
            }}
            onStartStudy={handleStartStudy}
            onRecordReviewSession={async ({ durationSeconds, totalBlanks, correctCount }) => {
              const logId = await recordStudySession({
                testId: 'wrong_review_session',
                testTitle: '오답 집중 복습',
                subject: '오답 노트',
                mode: 'wrong_review',
                durationSeconds,
                totalBlanks,
                correctCount,
                accuracy: totalBlanks > 0 ? Math.round((correctCount / totalBlanks) * 100) : 0,
              });
              if (logId && totalBlanks >= 1) {
                await awardMissionCoins('complete_study', logId, '오답 집중 복습 완료 미션');
              }
            }}
          />
        )}

        {activeView === 'community' &&
          (!effectiveIsAdmin && maintenanceConfig.disableCommunity ? (
            <div className="max-w-xl mx-auto rounded-2xl border border-amber-200 dark:border-amber-900 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                <Wrench className="w-6 h-6" />
              </div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                커뮤니티 게시판 점검 중
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {maintenanceConfig.maintenanceMessage ||
                  '커뮤니티 기능이 현재 점검 중입니다. 점검이 끝난 뒤 다시 이용해 주세요.'}
              </p>
              <button
                type="button"
                onClick={() => setActiveView('library')}
                className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 text-sm font-semibold min-h-[42px]"
              >
                내 보관함으로 이동
              </button>
            </div>
          ) : (
            <CommunityView
              posts={communityPosts}
              myTests={tests}
              qnaQuestions={qnaQuestions}
              qnaAnswers={qnaAnswers}
              currentUserId={user.uid}
              isAdmin={effectiveIsAdmin}
              activeTab={communityTab}
              onTabChange={setCommunityTab}
              loading={loading}
              onOpenPostStudy={handleOpenCommunityStudy}
              onForkPost={forkCommunityPost}
              onRequestPublishTest={(t) => setShareTargetTest(t)}
              onUnpublishPost={unpublishFromCommunity}
              onGoCreate={() => setActiveView('create')}
              onCreateQnaQuestion={async (params) => {
                if (isRestrictedUser) {
                  throw new Error('기능이 제한된 계정은 질문 작성을 이용할 수 없습니다.');
                }
                return createQnaQuestion(params);
              }}
              onResolveQnaQuestion={resolveQnaQuestion}
              onDeleteQnaQuestion={deleteQnaQuestion}
              onCreateQnaAnswer={async (params) => {
                if (isRestrictedUser) {
                  throw new Error('기능이 제한된 계정은 답변 작성을 이용할 수 없습니다.');
                }
                return createQnaAnswer(params);
              }}
              onDeleteQnaAnswer={deleteQnaAnswer}
            />
          ))}

        {activeView === 'arena' && (
          <div className="max-w-7xl mx-auto">
            <ArenaView
              currentUserId={user.uid}
              currentUserName={profile?.displayName || user.displayName || '학습자'}
              myTests={tests}
              myLearnerProfile={myLearnerProfile}
              leaderboardProfiles={leaderboardProfiles}
              friends={friends}
              battles={battles}
              onGoCreateTest={() => setActiveView('create')}
              onAddFriendByCode={addFriendByCode}
              onRemoveFriend={removeFriend}
              onCreateBattle={async (params) => {
                if (isRestrictedUser) {
                  throw new Error('기능이 제한된 계정은 대결방 생성이 제한됩니다.');
                }
                return createBattle(params);
              }}
              onJoinBattle={joinBattle}
              onJoinBattleByCode={joinBattleByInviteCode}
              onSubmitBattleResult={submitBattleResult}
              onClaimBattleReward={claimBattleReward}
              onCancelBattle={cancelBattle}
            />
          </div>
        )}

        {activeView === 'events' && (
          <div className="max-w-7xl mx-auto">
            <EventsView
              events={events}
              allEvents={allEvents}
              isAdmin={effectiveIsAdmin}
              onCreateEvent={createEvent}
              onUpdateEvent={updateEvent}
              onDeleteEvent={deleteEvent}
            />
          </div>
        )}

        {activeView === 'sync' && (
          <MobileSyncHub
            syncState={syncState}
            counts={{
              tests: tests.length,
              wrongNotes: wrongNotes.length,
              studyLogs: studyLogs.length,
            }}
          />
        )}

        {activeView === 'admin' && effectiveIsAdmin && (
          <AdminView
            currentUserId={user.uid}
            isPrimaryAdmin={isPrimaryAdmin}
            adminEmail={user.email || ''}
            maintenanceConfig={maintenanceConfig}
            allPosts={isPrimaryAdmin ? allCommunityPosts : communityPosts}
            allQnaQuestions={isPrimaryAdmin ? allQnaQuestions : qnaQuestions}
            allQnaAnswers={isPrimaryAdmin ? allQnaAnswers : qnaAnswers}
            allUserAccounts={allUserAccounts}
            allLearnerProfiles={allLearnerProfiles}
            allEvents={allEvents}
            adminRoles={adminRoles}
            onSaveMaintenance={saveMaintenanceConfig}
            onUpdatePost={adminUpdateCommunityPost}
            onDeletePost={adminDeleteCommunityPost}
            onOpenPostPreview={(post) => handleOpenCommunityStudy(post, 'memorize')}
            onToggleQnaStatus={adminToggleQnaStatus}
            onToggleQnaVisibility={adminToggleQnaVisibility}
            onDeleteQnaQuestion={deleteQnaQuestion}
            onCreateQnaAnswer={createQnaAnswer}
            onDeleteQnaAnswer={deleteQnaAnswer}
            onUpdateUserAccount={adminUpdateUserAccount}
            onLookupUserAccount={adminLookupUserAccount}
            onCreateEvent={createEvent}
            onUpdateEvent={updateEvent}
            onDeleteEvent={deleteEvent}
            onUpdateLearnerProfile={adminUpdateLearnerProfile}
            onSyncLeaderboardMembers={isPrimaryAdmin ? syncAllRegisteredMembersToLeaderboard : undefined}
            onGrantAdmin={grantAdminRole}
            onRevokeAdmin={revokeAdminRole}
            onEnterUserPreview={enterUserPreview}
          />
        )}

        {activeView === 'study' &&
          (!effectiveIsAdmin && maintenanceConfig.disableStudy ? (
            <div className="max-w-xl mx-auto rounded-2xl border border-amber-200 dark:border-amber-900 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                <Wrench className="w-6 h-6" />
              </div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                암기·시험 풀이 기능 점검 중
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {maintenanceConfig.maintenanceMessage ||
                  '현재 학습·시험 응시 기능이 점검 중입니다. 잠시 후 다시 이용해 주세요.'}
              </p>
              <button
                type="button"
                onClick={() => setActiveView('library')}
                className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 text-sm font-semibold min-h-[42px]"
              >
                목록으로 돌아가기
              </button>
            </div>
          ) : previewCommunityPost ? (
            <StudyWorkspace
              test={{
                id: previewCommunityPost.id,
                ownerId: previewCommunityPost.ownerId,
                title: previewCommunityPost.title,
                subject: previewCommunityPost.subject,
                sourcePageCount: 0,
                totalBlanks: previewCommunityPost.totalBlanks,
                bestScore: 0,
                attemptCount: 0,
                items: previewCommunityPost.items,
              }}
              initialMode={studyMode}
              isSharedPreview
              onBack={() => {
                setPreviewCommunityPost(null);
                setActiveView('community');
              }}
              onForkShared={async () => {
                const forked = await forkCommunityPost(previewCommunityPost);
                setPreviewCommunityPost(null);
                setSelectedTestId(forked.id);
                setStudyMode('memorize');
                setActiveView('study');
              }}
            />
          ) : activeTest ? (
            <StudyWorkspace
              test={activeTest}
              initialMode={studyMode}
              onBack={() => setActiveView('library')}
              onEditTest={(t) => setEditingFullTest(t)}
              onShare={(t) => setShareTargetTest(t)}
              onCompleteTestAttempt={async ({
                test,
                score,
                durationSeconds,
                totalBlanks,
                correctCount,
                wrongEntries,
              }) => {
                await recordTestAttemptStats(test, score);
                const logId = await recordStudySession({
                  testId: test.id,
                  testTitle: test.title,
                  subject: test.subject,
                  mode: 'test',
                  durationSeconds,
                  totalBlanks,
                  correctCount,
                  accuracy: score,
                });
                if (wrongEntries.length > 0) {
                  await upsertWrongNotes(wrongEntries);
                }
                if (logId && totalBlanks >= 1) {
                  await awardMissionCoins(
                    'complete_study',
                    logId,
                    `테스트 완료 (${test.title})`
                  );
                }
              }}
              onRecordMemorizeSession={async ({ test, durationSeconds, revealedCount }) => {
                await recordStudySession({
                  testId: test.id,
                  testTitle: test.title,
                  subject: test.subject,
                  mode: 'memorize',
                  durationSeconds,
                  totalBlanks: Math.max(revealedCount, test.totalBlanks),
                  correctCount: Math.max(revealedCount, test.totalBlanks),
                  accuracy: 100,
                });
              }}
              onAddManualWrongNote={async (entry) => {
                await upsertWrongNotes([entry]);
              }}
            />
          ) : null)}
      </main>

      <MobileBottomNav
        activeView={navActiveView}
        onNavigate={(view) => {
          setPreviewCommunityPost(null);
          setActiveView(view);
        }}
        activeWrongCount={activeWrongCount}
      />

      <OfflineIndicator />

      {(lastRewardNotice || lastProgressionNotice) && (
        <div className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-40 flex flex-col gap-2 max-w-sm">
          {lastRewardNotice && (
            <div
              role="status"
              className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 shadow-xl px-4 py-3 flex items-center gap-3"
            >
              <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Coins className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  미션 달성 · +{lastRewardNotice.amount}코인 적립
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                  {lastRewardNotice.message}
                </p>
              </div>
              <button
                type="button"
                onClick={dismissRewardNotice}
                aria-label="알림 닫기"
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {lastProgressionNotice && (
            <div
              role="status"
              className="rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 shadow-xl px-4 py-3 flex items-center gap-3"
            >
              <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 font-bold text-xs font-mono-nums">
                Lv.{lastProgressionNotice.newLevel}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-indigo-700 dark:text-indigo-300 tabular-nums">
                  {lastProgressionNotice.leveledUp
                    ? `레벨 업! Lv.${lastProgressionNotice.newLevel} 달성`
                    : lastProgressionNotice.tieredUp
                      ? `등급 상승! ${lastProgressionNotice.newTierLabel} 승급`
                      : `+${lastProgressionNotice.xpDelta} XP · +${lastProgressionNotice.spDelta} SP`}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                  {lastProgressionNotice.reason}
                  {(lastProgressionNotice.leveledUp || lastProgressionNotice.tieredUp) &&
                    ` (+${lastProgressionNotice.xpDelta} XP / +${lastProgressionNotice.spDelta} SP)`}
                </p>
              </div>
              <button
                type="button"
                onClick={dismissProgressionNotice}
                aria-label="성장 알림 닫기"
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      <ShareModal
        test={shareTargetTest}
        existingPost={
          shareTargetTest
            ? communityPosts.find(
                (p) => p.id === shareTargetTest.communityPostId || p.sourceTestId === shareTargetTest.id
              ) || null
            : null
        }
        communityDisabled={(!effectiveIsAdmin && maintenanceConfig.disableCommunity) || isRestrictedUser}
        maintenanceMessage={
          isRestrictedUser
            ? '현재 계정은 관리자에 의해 커뮤니티 게시가 제한된 상태입니다.'
            : maintenanceConfig.maintenanceMessage
        }
        onClose={() => setShareTargetTest(null)}
        onPublishToCommunity={publishToCommunity}
        onUnpublishFromCommunity={unpublishFromCommunity}
        onGoToCommunity={() => {
          setPreviewCommunityPost(null);
          setActiveView('community');
        }}
      />

      <TestEditorModal
        key={editingFullTest?.id || 'closed'}
        test={editingFullTest}
        onClose={() => setEditingFullTest(null)}
        onSave={async (testId, updates) => {
          await updateTestContent(testId, updates);
        }}
      />

      <TutorialModal
        open={tutorialOpen}
        isAdmin={effectiveIsAdmin}
        onClose={() => setTutorialOpen(false)}
        onComplete={handleFinishTutorial}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <MainAppShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
