import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Loader2,
  MessageSquarePlus,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { QnaAnswer, QnaCategory, QnaQuestion } from '../types';
import { formatUiError } from '../utils/apiClient';

interface QnaBoardPanelProps {
  questions: QnaQuestion[];
  answers: QnaAnswer[];
  currentUserId: string;
  isAdmin: boolean;
  loading: boolean;
  composerOpen: boolean;
  onCloseComposer: () => void;
  onOpenComposer: () => void;
  onCreateQuestion: (params: {
    category: QnaCategory;
    subject: string;
    title: string;
    body: string;
  }) => Promise<string>;
  onResolveQuestion: (question: QnaQuestion) => Promise<void>;
  onDeleteQuestion: (questionId: string) => Promise<void>;
  onCreateAnswer: (params: {
    questionId: string;
    body: string;
    asAdmin?: boolean;
  }) => Promise<string>;
  onDeleteAnswer: (answerId: string) => Promise<void>;
}

const CATEGORY_LABELS: Record<QnaCategory, string> = {
  study: '학습·문제 질문',
  question: '이용 문의',
  suggestion: '건의·제안',
  bug: '오류 제보',
};

const QUICK_SUBJECTS = ['일반', '국어', '영어', '수학', '과학', '사회·한국사'];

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

export const QnaBoardPanel: React.FC<QnaBoardPanelProps> = ({
  questions,
  answers,
  currentUserId,
  isAdmin,
  loading,
  composerOpen,
  onCloseComposer,
  onOpenComposer,
  onCreateQuestion,
  onResolveQuestion,
  onDeleteQuestion,
  onCreateAnswer,
  onDeleteAnswer,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | QnaCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved' | 'mine'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Composer form
  const [newCategory, setNewCategory] = useState<QnaCategory>('study');
  const [newSubject, setNewSubject] = useState('일반');
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [submittingQuestion, setSubmittingQuestion] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);

  // Reply states keyed by questionId
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyAsAdminMap, setReplyAsAdminMap] = useState<Record<string, boolean>>({});
  const [submittingReplyId, setSubmittingReplyId] = useState<string | null>(null);
  const [replyErrorMap, setReplyErrorMap] = useState<Record<string, string | null>>({});

  // Confirmations
  const [confirmDeleteQId, setConfirmDeleteQId] = useState<string | null>(null);
  const [busyQId, setBusyQId] = useState<string | null>(null);
  const [busyAnsId, setBusyAnsId] = useState<string | null>(null);

  const answersByQuestion = useMemo(() => {
    const map = new Map<string, QnaAnswer[]>();
    answers.forEach((ans) => {
      const list = map.get(ans.questionId) || [];
      list.push(ans);
      map.set(ans.questionId, list);
    });
    return map;
  }, [answers]);

  const filteredQuestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return questions.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (statusFilter === 'open' && item.status !== 'open') return false;
      if (statusFilter === 'resolved' && item.status !== 'resolved') return false;
      if (statusFilter === 'mine' && item.ownerId !== currentUserId) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.body.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        item.authorName.toLowerCase().includes(q)
      );
    });
  }, [questions, search, categoryFilter, statusFilter, currentUserId]);

  const handleSubmitQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newBody.trim()) {
      setComposerError('제목과 질문 내용을 모두 입력해 주세요.');
      return;
    }
    setSubmittingQuestion(true);
    setComposerError(null);
    try {
      const createdId = await onCreateQuestion({
        category: newCategory,
        subject: newSubject.trim() || '일반',
        title: newTitle.trim(),
        body: newBody.trim(),
      });
      setNewTitle('');
      setNewBody('');
      setNewSubject('일반');
      setNewCategory('study');
      onCloseComposer();
      setExpandedId(createdId);
    } catch (err: unknown) {
      setComposerError(formatUiError(err, '질문을 등록하지 못했습니다. 다시 시도해 주세요.'));
    } finally {
      setSubmittingQuestion(false);
    }
  };

  const handleSubmitReply = async (questionId: string) => {
    const draft = (replyDrafts[questionId] || '').trim();
    if (!draft) {
      setReplyErrorMap((prev) => ({ ...prev, [questionId]: '답변 내용을 입력해 주세요.' }));
      return;
    }
    setSubmittingReplyId(questionId);
    setReplyErrorMap((prev) => ({ ...prev, [questionId]: null }));
    try {
      await onCreateAnswer({
        questionId,
        body: draft,
        asAdmin: isAdmin ? replyAsAdminMap[questionId] ?? true : false,
      });
      setReplyDrafts((prev) => ({ ...prev, [questionId]: '' }));
    } catch (err: unknown) {
      setReplyErrorMap((prev) => ({
        ...prev,
        [questionId]: formatUiError(err, '답변을 등록하지 못했습니다.'),
      }));
    } finally {
      setSubmittingReplyId(null);
    }
  };

  const handleResolve = async (question: QnaQuestion) => {
    setBusyQId(question.id);
    try {
      await onResolveQuestion(question);
    } finally {
      setBusyQId(null);
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    setBusyQId(questionId);
    try {
      await onDeleteQuestion(questionId);
      setConfirmDeleteQId(null);
      if (expandedId === questionId) setExpandedId(null);
    } finally {
      setBusyQId(null);
    }
  };

  const handleDeleteAnswer = async (answerId: string) => {
    setBusyAnsId(answerId);
    try {
      await onDeleteAnswer(answerId);
    } finally {
      setBusyAnsId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Search & Filters */}
      <div className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="질문 제목, 내용, 과목, 작성자 검색..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-x-auto max-w-full">
              {(
                [
                  { id: 'all', label: '전체 상태' },
                  { id: 'open', label: '답변 대기' },
                  { id: 'resolved', label: '해결 완료' },
                  { id: 'mine', label: '내 질문' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    statusFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-x-auto max-w-full w-fit">
          {(
            [
              { id: 'all', label: '전체 분류' },
              { id: 'study', label: '학습·문제 질문' },
              { id: 'question', label: '이용 문의' },
              { id: 'suggestion', label: '건의·제안' },
              { id: 'bug', label: '오류 제보' },
            ] as const
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                categoryFilter === cat.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Question Feed */}
      {loading && questions.length === 0 ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-28 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 animate-pulse space-y-2.5"
            >
              <div className="h-3.5 w-44 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-5 w-2/3 bg-slate-200 dark:bg-slate-800 rounded" />
            </div>
          ))}
        </div>
      ) : filteredQuestions.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
          <HelpCircle className="w-8 h-8 text-blue-600 dark:text-blue-400 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {questions.length === 0
              ? '아직 등록된 질문이 없습니다'
              : '조건에 맞는 질문이 없습니다'}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {questions.length === 0
              ? '어려운 문제나 학습 방법, 사이트 이용 중 궁금한 점을 남기면 다른 사용자나 관리자의 답변을 받을 수 있습니다.'
              : '검색어나 필터를 초기화하거나 새 질문을 직접 작성해 보세요.'}
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
            {questions.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategoryFilter('all');
                  setStatusFilter('all');
                }}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                필터 초기화
              </button>
            )}
            <button
              type="button"
              onClick={onOpenComposer}
              className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-xs font-semibold"
            >
              첫 질문 올리기
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredQuestions.map((q) => {
            const qAnswers = answersByQuestion.get(q.id) || [];
            const hasAdminReply = qAnswers.some((a) => a.isAdminReply);
            const isExpanded = expandedId === q.id;
            const isMine = q.ownerId === currentUserId;
            const isResolved = q.status === 'resolved';
            const isConfirmingDel = confirmDeleteQId === q.id;
            const replyDraft = replyDrafts[q.id] || '';
            const replyError = replyErrorMap[q.id];
            const isSubmittingReply = submittingReplyId === q.id;

            return (
              <article
                key={q.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : q.id)}
                  className="w-full text-left p-5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors flex items-start justify-between gap-4"
                >
                  <div className="min-w-0 space-y-2 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span
                        className={`font-semibold ${
                          isResolved
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {isResolved ? '해결 완료' : '답변 대기'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-blue-600 dark:text-blue-400">
                        {CATEGORY_LABELS[q.category]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{q.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {q.authorName}
                        {isMine ? ' (나)' : ''}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeTime(q.createdAt)}</span>
                      {hasAdminReply && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            관리자 답변 포함
                          </span>
                        </>
                      )}
                    </div>

                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                      {q.title}
                    </h2>

                    {!isExpanded && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {q.body}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0 pt-0.5">
                    <span className="text-xs font-semibold font-mono-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      답변 {qAnswers.length}
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </div>
                </button>

                {isExpanded && (
                  <div className="border-t border-slate-100 dark:border-slate-800 px-5 pb-5 pt-4 space-y-5">
                    {/* Full Question Body */}
                    <div className="space-y-3">
                      <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {q.body}
                      </p>

                      {(isMine || isAdmin) && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                          <div className="flex flex-wrap items-center gap-2">
                            {isMine && !isResolved && (
                              <button
                                type="button"
                                disabled={busyQId === q.id}
                                onClick={() => void handleResolve(q)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 px-3 py-1.5 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-950/60 disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                해결 완료로 표시
                              </button>
                            )}
                          </div>

                          {isConfirmingDel ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyQId === q.id}
                                onClick={() => void handleDeleteQuestion(q.id)}
                                className="rounded-lg bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 text-xs font-semibold"
                              >
                                삭제 확인
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteQId(null)}
                                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300"
                              >
                                취소
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteQId(q.id)}
                              className="inline-flex items-center gap-1 rounded-lg text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 px-2 py-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              질문 삭제
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Answers Thread */}
                    <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
                      <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                        달린 답변 ({qAnswers.length}건)
                      </h3>

                      {qAnswers.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                          아직 답변이 달리지 않았습니다. 아래 입력창에서 첫 번째 답변을 남겨 주세요.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                          {qAnswers.map((ans) => {
                            const canDeleteAns = ans.ownerId === currentUserId || isAdmin;
                            return (
                              <div
                                key={ans.id}
                                className={`py-3 space-y-1.5 ${
                                  ans.isAdminReply
                                    ? 'bg-blue-50/40 dark:bg-blue-950/20 -mx-3 px-3 rounded-xl'
                                    : ''
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {ans.isAdminReply && (
                                      <span className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-blue-300">
                                        <ShieldCheck className="w-3.5 h-3.5" />
                                        관리자 답변
                                      </span>
                                    )}
                                    {ans.isAdminReply && (
                                      <span aria-hidden="true" className="text-slate-400">
                                        ·
                                      </span>
                                    )}
                                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                                      {ans.authorName}
                                      {ans.ownerId === currentUserId ? ' (나)' : ''}
                                    </span>
                                    <span aria-hidden="true" className="text-slate-400">
                                      ·
                                    </span>
                                    <span className="text-slate-400 dark:text-slate-500 tabular-nums">
                                      {formatRelativeTime(ans.createdAt)}
                                    </span>
                                  </div>

                                  {canDeleteAns && (
                                    <button
                                      type="button"
                                      disabled={busyAnsId === ans.id}
                                      onClick={() => void handleDeleteAnswer(ans.id)}
                                      className="text-[11px] text-slate-400 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-50"
                                    >
                                      삭제
                                    </button>
                                  )}
                                </div>

                                <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                                  {ans.body}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Reply Composer */}
                      <div className="pt-2 space-y-2">
                        {replyError && (
                          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                            {replyError}
                          </p>
                        )}
                        <textarea
                          rows={2}
                          value={replyDraft}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                          }
                          maxLength={3000}
                          placeholder="답변이나 해결 방법을 입력해 주세요..."
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {isAdmin ? (
                            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={replyAsAdminMap[q.id] ?? true}
                                onChange={(e) =>
                                  setReplyAsAdminMap((prev) => ({
                                    ...prev,
                                    [q.id]: e.target.checked,
                                  }))
                                }
                                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                              />
                              관리자 공식 답변으로 표시
                            </label>
                          ) : (
                            <span className="text-[11px] text-slate-400 dark:text-slate-500">
                              다른 학습자들도 볼 수 있는 공개 답변으로 등록됩니다.
                            </span>
                          )}

                          <button
                            type="button"
                            disabled={isSubmittingReply || !replyDraft.trim()}
                            onClick={() => void handleSubmitReply(q.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2 text-xs font-semibold min-h-[38px] whitespace-nowrap"
                          >
                            {isSubmittingReply ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                            답변 등록
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Ask Question Modal */}
      {composerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => void handleSubmitQuestion(e)}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquarePlus className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  질문 올리기
                </h3>
              </div>
              <button
                type="button"
                onClick={onCloseComposer}
                aria-label="닫기"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {composerError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
              >
                {composerError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                질문 분류
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(Object.keys(CATEGORY_LABELS) as QnaCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setNewCategory(cat)}
                    className={`rounded-xl border py-2 px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      newCategory === cat
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                과목 · 주제
              </label>
              <div className="flex flex-wrap gap-1.5 mb-1.5">
                {QUICK_SUBJECTS.map((subj) => (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => setNewSubject(subj)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                      newSubject === subj
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {subj}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                maxLength={60}
                placeholder="직접 입력 (예: 생명과학, 한국사, 이용 문의)"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                제목
              </label>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                maxLength={120}
                placeholder="궁금한 핵심 내용을 한 줄로 적어주세요"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  질문 내용
                </label>
                <span className="text-[11px] font-mono-nums text-slate-400">
                  {newBody.length} / 3000
                </span>
              </div>
              <textarea
                rows={5}
                value={newBody}
                onChange={(e) => setNewBody(e.target.value)}
                maxLength={3000}
                placeholder="헷갈리는 개념, 시험 문항, 또는 사이트 기능에 대한 질문을 자유롭게 적어주세요."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 resize-y"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onCloseComposer}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={submittingQuestion || !newTitle.trim() || !newBody.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-5 py-2.5 text-xs font-semibold min-h-[40px]"
              >
                {submittingQuestion && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                질문 올리기
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
