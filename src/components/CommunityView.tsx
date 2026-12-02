import React, { useMemo, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  ClipboardCheck,
  Globe,
  MessageSquarePlus,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { BlankTest, CommunityPost, QnaAnswer, QnaCategory, QnaQuestion } from '../types';
import { QnaBoardPanel } from './QnaBoardPanel';

interface CommunityViewProps {
  posts: CommunityPost[];
  myTests: BlankTest[];
  qnaQuestions: QnaQuestion[];
  qnaAnswers: QnaAnswer[];
  currentUserId: string;
  isAdmin?: boolean;
  activeTab: 'tests' | 'qna';
  onTabChange: (tab: 'tests' | 'qna') => void;
  loading: boolean;
  onOpenPostStudy: (post: CommunityPost, mode: 'memorize' | 'test') => void;
  onForkPost: (post: CommunityPost) => Promise<BlankTest>;
  onRequestPublishTest: (test: BlankTest) => void;
  onUnpublishPost: (postId: string, sourceTestId?: string) => Promise<void>;
  onGoCreate: () => void;
  onCreateQnaQuestion: (params: {
    category: QnaCategory;
    subject: string;
    title: string;
    body: string;
  }) => Promise<string>;
  onResolveQnaQuestion: (question: QnaQuestion) => Promise<void>;
  onDeleteQnaQuestion: (questionId: string) => Promise<void>;
  onCreateQnaAnswer: (params: {
    questionId: string;
    body: string;
    asAdmin?: boolean;
  }) => Promise<string>;
  onDeleteQnaAnswer: (answerId: string) => Promise<void>;
}

function formatRelativeTime(ts: unknown): string {
  if (!ts || typeof ts !== 'object' || !('toMillis' in ts)) return '방금 전';
  const ms = (ts as { toMillis: () => number }).toMillis();
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return '방금 전';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}분 전`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}시간 전`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay}일 전`;
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export const CommunityView: React.FC<CommunityViewProps> = ({
  posts,
  myTests,
  qnaQuestions,
  qnaAnswers,
  currentUserId,
  isAdmin = false,
  activeTab,
  onTabChange,
  loading,
  onOpenPostStudy,
  onForkPost,
  onRequestPublishTest,
  onUnpublishPost,
  onGoCreate,
  onCreateQnaQuestion,
  onResolveQnaQuestion,
  onDeleteQnaQuestion,
  onCreateQnaAnswer,
  onDeleteQnaAnswer,
}) => {
  const [qnaComposerOpen, setQnaComposerOpen] = useState(false);

  const [search, setSearch] = useState('');
  const [styleFilter, setStyleFilter] = useState<'all' | 'blank' | 'exam'>('all');
  const [subjectFilter, setSubjectFilter] = useState('전체');
  const [sortBy, setSortBy] = useState<'latest' | 'volume' | 'mine'>('latest');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [forkingId, setForkingId] = useState<string | null>(null);
  const [forkedIds, setForkedIds] = useState<Record<string, boolean>>({});
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const openUnansweredCount = useMemo(() => {
    const answeredIds = new Set(qnaAnswers.map((a) => a.questionId));
    return qnaQuestions.filter((q) => q.status === 'open' && !answeredIds.has(q.id)).length;
  }, [qnaQuestions, qnaAnswers]);

  const subjects = useMemo(() => {
    const set = new Set<string>();
    posts.forEach((p) => {
      if (p.subject) set.add(p.subject);
    });
    return ['전체', ...Array.from(set)];
  }, [posts]);

  const filteredPosts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = posts.filter((p) => {
      if (styleFilter !== 'all' && p.quizStyle !== styleFilter) return false;
      if (subjectFilter !== '전체' && p.subject !== subjectFilter) return false;
      if (sortBy === 'mine' && p.ownerId !== currentUserId) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.subject.toLowerCase().includes(q) ||
        p.authorName.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      );
    });

    if (sortBy === 'volume') {
      return [...list].sort(
        (a, b) => b.totalBlanks + b.itemCount - (a.totalBlanks + a.itemCount)
      );
    }
    return list;
  }, [posts, search, styleFilter, subjectFilter, sortBy, currentUserId]);

  const handleFork = async (post: CommunityPost) => {
    setForkingId(post.id);
    try {
      await onForkPost(post);
      setForkedIds((prev) => ({ ...prev, [post.id]: true }));
    } finally {
      setForkingId(null);
    }
  };

  const handleUnpublish = async (post: CommunityPost) => {
    setDeletingId(post.id);
    try {
      await onUnpublishPost(post.id, post.sourceTestId);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            커뮤니티 · 질문 답변
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
            {activeTab === 'tests'
              ? `사이트 안에서 바로 공유된 빈칸 노트와 실전 모의평가 ${posts.length}개를 풀거나 내 보관함으로 담을 수 있습니다.`
              : `궁금한 학습 내용이나 사이트 이용 문의를 올리고 다른 학습자 및 관리자의 답변을 받아보세요.`}
          </p>
        </div>

        {activeTab === 'tests' ? (
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 text-sm font-semibold transition-colors min-h-[44px] self-start sm:self-auto whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            내 테스트 올리기
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setQnaComposerOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 text-sm font-semibold transition-colors min-h-[44px] self-start sm:self-auto whitespace-nowrap shrink-0"
          >
            <MessageSquarePlus className="w-4 h-4" />
            질문 올리기
          </button>
        )}
      </div>

      {/* Primary Section Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 w-fit max-w-full overflow-x-auto">
        <button
          type="button"
          onClick={() => onTabChange('tests')}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors tabular-nums ${
            activeTab === 'tests'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          테스트 광장 ({posts.length})
        </button>
        <button
          type="button"
          onClick={() => onTabChange('qna')}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors tabular-nums ${
            activeTab === 'qna'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          질문 · 답변 ({qnaQuestions.length}
          {openUnansweredCount > 0 ? ` · 미답변 ${openUnansweredCount}` : ''})
        </button>
      </div>

      {activeTab === 'qna' ? (
        <QnaBoardPanel
          questions={qnaQuestions}
          answers={qnaAnswers}
          currentUserId={currentUserId}
          isAdmin={isAdmin}
          loading={loading}
          composerOpen={qnaComposerOpen}
          onCloseComposer={() => setQnaComposerOpen(false)}
          onOpenComposer={() => setQnaComposerOpen(true)}
          onCreateQuestion={onCreateQnaQuestion}
          onResolveQuestion={onResolveQnaQuestion}
          onDeleteQuestion={onDeleteQnaQuestion}
          onCreateAnswer={onCreateQnaAnswer}
          onDeleteAnswer={onDeleteQnaAnswer}
        />
      ) : (
        <>
      {/* Filters & Search */}
      <div className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="제목, 과목, 작성자, 한 줄 소개 검색..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              {(
                [
                  { id: 'all', label: '전체 유형' },
                  { id: 'blank', label: '빈칸 테스트' },
                  { id: 'exam', label: '실전 시험' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStyleFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    styleFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              {(
                [
                  { id: 'latest', label: '최신순' },
                  { id: 'volume', label: '분량순' },
                  { id: 'mine', label: '내가 올린 글' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSortBy(s.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    sortBy === s.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {subjects.length > 1 && (
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-x-auto max-w-full w-fit">
            {subjects.map((subj) => (
              <button
                key={subj}
                type="button"
                onClick={() => setSubjectFilter(subj)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  subjectFilter === subj
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {subj}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Community Feed */}
      {loading && posts.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-52 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 animate-pulse space-y-3"
            >
              <div className="h-4 w-32 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-6 w-3/4 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-10 w-full bg-slate-100 dark:bg-slate-800 rounded mt-6" />
            </div>
          ))}
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
          <Globe className="w-8 h-8 text-blue-600 dark:text-blue-400 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {posts.length === 0
              ? '아직 커뮤니티에 올라온 테스트가 없습니다'
              : '조건에 맞는 커뮤니티 테스트가 없습니다'}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {posts.length === 0
              ? '내 보관함의 빈칸 노트나 실전 모의평가 중 첫 번째 테스트를 올려 친구들과 함께 풀어보세요.'
              : '검색어 또는 필터를 초기화하거나 내 테스트를 새로 올려보세요.'}
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
            {posts.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStyleFilter('all');
                  setSubjectFilter('전체');
                  setSortBy('latest');
                }}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                필터 초기화
              </button>
            )}
            <button
              type="button"
              onClick={() => (myTests.length > 0 ? setPickerOpen(true) : onGoCreate())}
              className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-xs font-semibold"
            >
              {myTests.length > 0 ? '내 테스트 올리기' : '새 테스트 만들러 가기'}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPosts.map((post) => {
            const isMine = post.ownerId === currentUserId;
            const isExam = post.quizStyle === 'exam';
            const isForked = !!forkedIds[post.id];
            const isForking = forkingId === post.id;
            const isDeleting = deletingId === post.id;

            return (
              <article
                key={post.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                      <span className="font-semibold text-blue-600 dark:text-blue-400">
                        {post.subject}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {isExam ? `실전 ${post.itemCount}문항` : `빈칸 ${post.totalBlanks}개`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{post.authorName}</span>
                    </div>

                    {isMine && (
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void handleUnpublish(post)}
                        aria-label="커뮤니티에서 내리기"
                        title="커뮤니티에서 내리기"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug">
                    {post.title}
                  </h2>

                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed min-h-[2.25rem]">
                    {post.description || `${post.itemCount}문항으로 구성된 ${isExam ? '실전 문제집' : '빈칸 암기 노트'}입니다.`}
                  </p>

                  <p className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                    {formatRelativeTime(post.updatedAt)}
                    {isMine ? ' · 내 게시물' : ''}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onOpenPostStudy(post, 'test')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 py-2.5 px-3 text-xs font-semibold text-white transition-colors min-h-[42px] whitespace-nowrap"
                  >
                    {isExam ? (
                      <ClipboardCheck className="w-3.5 h-3.5" />
                    ) : (
                      <BookOpen className="w-3.5 h-3.5" />
                    )}
                    바로 풀기
                  </button>

                  <button
                    type="button"
                    disabled={isForking}
                    onClick={() => void handleFork(post)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl border py-2.5 px-3 text-xs font-semibold transition-colors min-h-[42px] whitespace-nowrap ${
                      isForked
                        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {isForked ? (
                      <BookmarkCheck className="w-3.5 h-3.5" />
                    ) : (
                      <BookmarkPlus className="w-3.5 h-3.5" />
                    )}
                    {isForking ? '담는 중...' : isForked ? '보관함에 담김' : '보관함 담기'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
        </>
      )}

      {/* Picker Modal: Choose one of user's saved tests to publish */}
      {pickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 max-h-[82vh] flex flex-col">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  커뮤니티에 올릴 테스트 선택
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  내 보관함의 빈칸 노트나 실전 모의평가 중 하나를 선택해 바로 게시할 수 있습니다.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="닫기"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {myTests.length === 0 ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  보관함에 저장된 테스트가 아직 없습니다.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPickerOpen(false);
                    onGoCreate();
                  }}
                  className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-xs font-semibold"
                >
                  새 테스트 만들기
                </button>
              </div>
            ) : (
              <div className="overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 -mx-2 px-2">
                {myTests.map((t) => {
                  const isExam = t.items.every(
                    (it) => it.questionType && it.questionType !== 'blank'
                  );
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setPickerOpen(false);
                        onRequestPublishTest(t);
                      }}
                      className="w-full text-left py-3.5 px-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-xl transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {t.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {t.subject} · {isExam ? `실전 ${t.items.length}문항` : `빈칸 ${t.totalBlanks}개`}
                          {t.communityPostId ? ' · 게시됨' : ''}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 shrink-0 whitespace-nowrap">
                        {t.communityPostId ? '업데이트' : '선택'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
