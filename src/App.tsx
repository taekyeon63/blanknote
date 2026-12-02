import { useEffect, useState } from 'react';
import { CheckCircle2, LogOut, MailCheck, RefreshCw, ShieldCheck, Wrench } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { useSyncedStudyData } from './hooks/useSyncedStudyData';
import type { AppView, BlankTest, CommunityPost } from './types';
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

function MainAppShell() {
  const {
    user,
    authReady,
    emailVerified,
    profile,
    isAdmin,
    isPrimaryAdmin,
    resendVerificationEmail,
    refreshVerificationStatus,
    signOutUser,
    updateDailyGoals,
  } = useAuth();
  const {
    tests,
    wrongNotes,
    studyLogs,
    latestInsight,
    communityPosts,
    allCommunityPosts,
    qnaQuestions,
    allQnaQuestions,
    qnaAnswers,
    allQnaAnswers,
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
    saveAiInsight,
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
  } = useSyncedStudyData();

  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [communityTab, setCommunityTab] = useState<'tests' | 'qna'>('tests');
  const [selectedTestId, setSelectedTestId] = useState<string | null>(null);
  const [previewCommunityPost, setPreviewCommunityPost] = useState<CommunityPost | null>(null);
  const [studyMode, setStudyMode] = useState<'memorize' | 'test'>('memorize');
  const [shareTargetTest, setShareTargetTest] = useState<BlankTest | null>(null);
  const [editingFullTest, setEditingFullTest] = useState<BlankTest | null>(null);
  const [shareIdParam, setShareIdParam] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('share');
  });
  const [checkingVerify, setCheckingVerify] = useState(false);
  const [resendingVerify, setResendingVerify] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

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

  // Global maintenance lock blocks non-admin users across the entire app
  if (!isAdmin && maintenanceConfig.globalMaintenance) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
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
    );
  }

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

  const navActiveView: AppView =
    activeView === 'study'
      ? previewCommunityPost
        ? 'community'
        : 'library'
      : activeView;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <TopNav
        activeView={navActiveView}
        onNavigate={(view) => {
          setPreviewCommunityPost(null);
          setActiveView(view);
        }}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
        isAdmin={isAdmin}
      />

      <main className="flex-1 w-full px-4 sm:px-6 pt-6 pb-24 md:pb-12">
        {isAdmin && hasAnyMaintenanceFlag && (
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

        {activeView === 'dashboard' && (
          <DashboardView
            profile={profile}
            tests={tests}
            wrongNotes={wrongNotes}
            studyLogs={studyLogs}
            latestInsight={latestInsight}
            aiDisabled={!isAdmin && maintenanceConfig.disableAiQuiz}
            maintenanceMessage={maintenanceConfig.maintenanceMessage}
            onSaveInsight={saveAiInsight}
            onUpdateGoals={updateDailyGoals}
            onGoCreate={() => setActiveView('create')}
            onGoQna={() => {
              setPreviewCommunityPost(null);
              setCommunityTab('qna');
              setActiveView('community');
            }}
            onStartStudy={handleStartStudy}
          />
        )}

        {activeView === 'create' && (
          <BatchUploadStudio
            wrongNotes={wrongNotes}
            aiDisabled={!isAdmin && maintenanceConfig.disableAiQuiz}
            localDisabled={!isAdmin && maintenanceConfig.disableLocalCreate}
            maintenanceMessage={maintenanceConfig.maintenanceMessage}
            onSaveTest={saveNewTest}
            onStartStudy={handleStartStudy}
          />
        )}

        {activeView === 'library' && (
          <TestLibraryView
            tests={tests}
            loading={loading}
            studyDisabled={!isAdmin && maintenanceConfig.disableStudy}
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
            aiDisabled={!isAdmin && maintenanceConfig.disableAiQuiz}
            maintenanceMessage={maintenanceConfig.maintenanceMessage}
            onReviewAttempt={reviewWrongNoteAttempt}
            onToggleStatus={toggleWrongNoteStatus}
            onDeleteNote={deleteWrongNote}
            onSaveGeneratedTest={saveNewTest}
            onStartStudy={handleStartStudy}
            onRecordReviewSession={async ({ durationSeconds, totalBlanks, correctCount }) => {
              await recordStudySession({
                testId: 'wrong_review_session',
                testTitle: '오답 집중 복습',
                subject: '오답 노트',
                mode: 'wrong_review',
                durationSeconds,
                totalBlanks,
                correctCount,
                accuracy: totalBlanks > 0 ? Math.round((correctCount / totalBlanks) * 100) : 0,
              });
            }}
          />
        )}

        {activeView === 'community' &&
          (!isAdmin && maintenanceConfig.disableCommunity ? (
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
              isAdmin={isAdmin}
              activeTab={communityTab}
              onTabChange={setCommunityTab}
              loading={loading}
              onOpenPostStudy={handleOpenCommunityStudy}
              onForkPost={forkCommunityPost}
              onRequestPublishTest={(t) => setShareTargetTest(t)}
              onUnpublishPost={unpublishFromCommunity}
              onGoCreate={() => setActiveView('create')}
              onCreateQnaQuestion={createQnaQuestion}
              onResolveQnaQuestion={resolveQnaQuestion}
              onDeleteQnaQuestion={deleteQnaQuestion}
              onCreateQnaAnswer={createQnaAnswer}
              onDeleteQnaAnswer={deleteQnaAnswer}
            />
          ))}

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

        {activeView === 'admin' && isAdmin && (
          <AdminView
            isPrimaryAdmin={isPrimaryAdmin}
            adminEmail={user.email || ''}
            maintenanceConfig={maintenanceConfig}
            allPosts={isPrimaryAdmin ? allCommunityPosts : communityPosts}
            allQnaQuestions={isPrimaryAdmin ? allQnaQuestions : qnaQuestions}
            allQnaAnswers={isPrimaryAdmin ? allQnaAnswers : qnaAnswers}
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
            onGrantAdmin={grantAdminRole}
            onRevokeAdmin={revokeAdminRole}
          />
        )}

        {activeView === 'study' &&
          (!isAdmin && maintenanceConfig.disableStudy ? (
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
                await recordStudySession({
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

      <ShareModal
        test={shareTargetTest}
        existingPost={
          shareTargetTest
            ? communityPosts.find(
                (p) => p.id === shareTargetTest.communityPostId || p.sourceTestId === shareTargetTest.id
              ) || null
            : null
        }
        communityDisabled={!isAdmin && maintenanceConfig.disableCommunity}
        maintenanceMessage={maintenanceConfig.maintenanceMessage}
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
