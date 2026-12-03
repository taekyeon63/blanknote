import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ClipboardCheck,
  Globe,
  MousePointerClick,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { BlankTest } from '../types';

interface TestLibraryViewProps {
  tests: BlankTest[];
  loading: boolean;
  studyDisabled?: boolean;
  onStartStudy: (test: BlankTest, mode: 'memorize' | 'test') => void;
  onShare: (test: BlankTest) => void;
  onEditItems: (test: BlankTest) => void;
  onDelete: (testId: string) => Promise<void>;
  onUpdateMeta: (test: BlankTest, nextTitle: string, nextSubject: string) => Promise<void>;
  onGoCreate: () => void;
}

export const TestLibraryView: React.FC<TestLibraryViewProps> = ({
  tests,
  loading,
  studyDisabled = false,
  onStartStudy,
  onShare,
  onEditItems,
  onDelete,
  onUpdateMeta,
  onGoCreate,
}) => {
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('전체');
  const [editingTest, setEditingTest] = useState<BlankTest | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [imgFailed, setImgFailed] = useState(false);

  const subjects = useMemo(() => {
    const set = new Set<string>();
    tests.forEach((t) => set.add(t.subject));
    return ['전체', ...Array.from(set)];
  }, [tests]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tests.filter((t) => {
      if (subjectFilter !== '전체' && t.subject !== subjectFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) || t.subject.toLowerCase().includes(q)
      );
    });
  }, [tests, search, subjectFilter]);

  const openEdit = (test: BlankTest) => {
    setEditingTest(test);
    setEditTitle(test.title);
    setEditSubject(test.subject);
  };

  const handleSaveEdit = async () => {
    if (!editingTest) return;
    await onUpdateMeta(editingTest, editTitle, editSubject);
    setEditingTest(null);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            저장된 빈칸 테스트 보관함
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
            총 {tests.length}개의 테스트가 모바일과 웹에 실시간 동기화되어 있습니다.
          </p>
        </div>

        <button
          type="button"
          onClick={onGoCreate}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 text-sm font-semibold transition-colors min-h-[44px] self-start sm:self-auto whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          새 빈칸 만들기
        </button>
      </div>

      {tests.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="테스트 제목 또는 과목 검색..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-x-auto max-w-full">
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
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-48 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 animate-pulse space-y-3"
            >
              <div className="h-4 w-24 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-6 w-3/4 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-10 w-full bg-slate-100 dark:bg-slate-800 rounded mt-6" />
            </div>
          ))}
        </div>
      ) : tests.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch">
          <div className="md:col-span-5 min-h-[220px] bg-slate-100 dark:bg-slate-800">
            {!imgFailed ? (
              <img
                src="/src/assets/images/empty_library_notebook_1795703193117.jpg"
                alt="인덱스 탭이 정리된 학습 노트와 펜"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover min-h-[220px]"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center p-8">
                <BookOpen className="w-10 h-10 text-blue-600" />
              </div>
            )}
          </div>
          <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-center space-y-4">
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              아직 저장된 빈칸 테스트가 없습니다
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              교과서나 학습지 사진을 올리거나 본문을 입력하면 빈칸 문제를 만들어 바로 이곳에 저장합니다.
              저장된 노트는 스마트폰과 PC 어디서나 즉시 열어볼 수 있습니다.
            </p>
            <div>
              <button
                type="button"
                onClick={onGoCreate}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-5 py-3 text-sm font-semibold transition-colors min-h-[44px]"
              >
                <Plus className="w-4 h-4" />
                첫 번째 빈칸 테스트 만들기
              </button>
            </div>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            검색 조건에 맞는 테스트가 없습니다.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSubjectFilter('전체');
            }}
            className="text-xs font-medium text-blue-600 hover:underline"
          >
            필터 초기화
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((test) => {
            const isExamTest = test.items.every(
              (it) => it.questionType && it.questionType !== 'blank'
            );
            return (
              <article
                key={test.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                      <span className="font-semibold text-blue-600 dark:text-blue-400">
                        {test.subject}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {isExamTest ? `실전 ${test.items.length}문항` : `빈칸 ${test.totalBlanks}개`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">최고 {test.bestScore}%</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onEditItems(test)}
                        aria-label="빈칸 위치·문항 수정"
                        title="빈칸 위치·문항 수정"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                      >
                        <MousePointerClick className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(test)}
                        aria-label="제목·과목 수정"
                        title="제목·과목 수정"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onShare(test)}
                        aria-label={test.communityPostId ? '커뮤니티 게시 관리' : '커뮤니티에 올리기'}
                        title={test.communityPostId ? '커뮤니티 게시됨 (관리)' : '커뮤니티에 올리기'}
                        className={`p-1.5 rounded-lg transition-colors ${
                          test.communityPostId
                            ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40'
                            : 'text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40'
                        }`}
                      >
                        <Globe className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDelete(test.id)}
                        aria-label="삭제"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug">
                    {test.title}
                  </h2>

                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {test.items.length}문항 · 응시 {test.attemptCount}회
                    {test.sourcePageCount > 0 ? ` · 사진 ${test.sourcePageCount}장` : ''}
                    {test.communityPostId ? ' · 커뮤니티 게시됨' : ''}
                  </p>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onEditItems(test)}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 py-2 px-3 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors min-h-[36px]"
                  >
                    <MousePointerClick className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    빈칸 위치 · 문항 수정
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={studyDisabled}
                      onClick={() => onStartStudy(test, 'memorize')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 py-2.5 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors min-h-[42px]"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      {studyDisabled ? '점검중' : isExamTest ? '해설·암기' : '암기 모드'}
                    </button>
                    <button
                      type="button"
                      disabled={studyDisabled}
                      onClick={() => onStartStudy(test, 'test')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 py-2.5 px-3 text-xs font-semibold text-white transition-colors min-h-[42px]"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      {studyDisabled ? '점검중' : isExamTest ? '실전 시험' : '테스트 모드'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editingTest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">테스트 정보 수정</h3>
              <button
                type="button"
                onClick={() => setEditingTest(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-500">제목</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  maxLength={110}
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-500">과목</label>
                <input
                  type="text"
                  value={editSubject}
                  onChange={(e) => setEditSubject(e.target.value)}
                  maxLength={50}
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingTest(null)}
                className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-2.5 text-sm font-medium"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => void handleSaveEdit()}
                className="flex-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white py-2.5 text-sm font-semibold"
              >
                저장
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
