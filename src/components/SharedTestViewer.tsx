import React, { useEffect, useState } from 'react';
import { ArrowLeft, BookmarkPlus, Loader2 } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import type { BlankTest, SharedTest } from '../types';
import { StudyWorkspace } from './StudyWorkspace';

interface SharedTestViewerProps {
  shareId: string;
  onExitShare: () => void;
  onForkSharedTest: (shared: SharedTest) => Promise<BlankTest>;
  onOpenForkedTest: (test: BlankTest) => void;
}

export const SharedTestViewer: React.FC<SharedTestViewerProps> = ({
  shareId,
  onExitShare,
  onForkSharedTest,
  onOpenForkedTest,
}) => {
  const { user, signInWithGoogle, signingIn } = useAuth();
  const [sharedTest, setSharedTest] = useState<SharedTest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getDoc(doc(db, 'sharedTests', shareId))
      .then((snap) => {
        if (cancelled) return;
        if (!snap.exists()) {
          setError('공유된 테스트를 찾을 수 없거나 삭제되었습니다.');
          return;
        }
        setSharedTest(snap.data() as SharedTest);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : '공유 테스트를 불러오는 중 오류가 발생했습니다.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [shareId]);

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300">
        <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        <p className="text-sm">친구가 공유한 빈칸 테스트를 불러오는 중...</p>
      </div>
    );
  }

  if (error || !sharedTest) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center space-y-4">
          <p className="text-sm text-slate-700 dark:text-slate-200">
            {error || '공유 테스트를 열 수 없습니다.'}
          </p>
          <button
            type="button"
            onClick={onExitShare}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 text-sm font-semibold"
          >
            <ArrowLeft className="w-4 h-4" />
            블랭크노트 홈으로 이동
          </button>
        </div>
      </div>
    );
  }

  const mappedAsBlankTest: BlankTest = {
    id: sharedTest.id,
    ownerId: sharedTest.ownerId,
    title: sharedTest.title,
    subject: sharedTest.subject,
    sourcePageCount: 0,
    totalBlanks: sharedTest.totalBlanks,
    bestScore: 0,
    attemptCount: 0,
    items: sharedTest.items,
  };

  const handleFork = async () => {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    const forked = await onForkSharedTest(sharedTest);
    onOpenForkedTest(forked);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-12">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 sm:px-6 h-14 flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onExitShare}
            className="text-sm font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap"
          >
            블랭크노트
          </button>
          <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {sharedTest.authorName}님이 공유한 테스트
          </span>
        </div>

        <button
          type="button"
          onClick={() => void handleFork()}
          disabled={signingIn}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
        >
          <BookmarkPlus className="w-3.5 h-3.5" />
          {user ? '내 보관함에 복사' : '로그인 후 내 보관함에 저장'}
        </button>
      </header>

      <main className="px-4 sm:px-6 pt-6">
        <StudyWorkspace
          test={mappedAsBlankTest}
          initialMode="memorize"
          isSharedPreview
          onBack={onExitShare}
          onForkShared={handleFork}
        />
      </main>
    </div>
  );
};
