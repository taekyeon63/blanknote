import { useEffect, useState } from 'react';
import { LogOut, ShieldCheck, Wrench } from 'lucide-react';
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
  const { user, authReady, profile, isAdmin, isPrimaryAdmin, signOutUser, updateDailyGoals } =
    useAuth();
  const {
    tests,
    wrongNotes,
    studyLogs,
    latestInsight,
    communityPosts,
    allCommunityPosts,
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
  } = useSyncedStudyData();

  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [selectedTestId, setSelectedTestId] = useState<string | null>(null);
  const [previewCommunityPost, setPreviewCommunityPost] = useState<CommunityPost | null>(null);
  const [studyMode, setStudyMode] = useState<'memorize' | 'test'>('memorize');
  const [shareTargetTest, setShareTargetTest] = useState<BlankTest | null>(null);
  const [editingFullTest, setEditingFullTest] = useState<BlankTest | null>(null);
  const [shareIdParam, setShareIdParam] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('share');
  });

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
              currentUserId={user.uid}
              loading={loading}
              onOpenPostStudy={handleOpenCommunityStudy}
              onForkPost={forkCommunityPost}
              onRequestPublishTest={(t) => setShareTargetTest(t)}
              onUnpublishPost={unpublishFromCommunity}
              onGoCreate={() => setActiveView('create')}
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
            adminRoles={adminRoles}
            onSaveMaintenance={saveMaintenanceConfig}
            onUpdatePost={adminUpdateCommunityPost}
            onDeletePost={adminDeleteCommunityPost}
            onOpenPostPreview={(post) => handleOpenCommunityStudy(post, 'memorize')}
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
