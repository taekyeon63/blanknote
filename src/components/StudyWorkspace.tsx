import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookmarkPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  Globe,
  HelpCircle,
  Pencil,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type { BlankItem, BlankTest } from '../types';
import { getChosungHint, isAnswerMatch } from '../utils/koreanNormalize';

interface StudyWorkspaceProps {
  test: BlankTest;
  initialMode: 'memorize' | 'test';
  isSharedPreview?: boolean;
  onBack: () => void;
  onShare?: (test: BlankTest) => void;
  onEditTest?: (test: BlankTest) => void;
  onForkShared?: () => Promise<void>;
  onCompleteTestAttempt?: (params: {
    test: BlankTest;
    score: number;
    durationSeconds: number;
    totalBlanks: number;
    correctCount: number;
    wrongEntries: Array<{
      testId: string;
      testTitle: string;
      subject: string;
      contextText: string;
      correctAnswer: string;
      userAnswer: string;
      explanation: string;
    }>;
  }) => Promise<void>;
  onRecordMemorizeSession?: (params: {
    test: BlankTest;
    durationSeconds: number;
    revealedCount: number;
  }) => Promise<void>;
  onAddManualWrongNote?: (entry: {
    testId: string;
    testTitle: string;
    subject: string;
    contextText: string;
    correctAnswer: string;
    userAnswer: string;
    explanation: string;
  }) => Promise<void>;
}

const CIRCLED_NUMS = ['①', '②', '③', '④', '⑤'];

function isExamQuestion(item: BlankItem): boolean {
  return Boolean(item.questionType && item.questionType !== 'blank');
}

function renderPlainSentence(item: BlankItem): string {
  if (isExamQuestion(item)) {
    const stem = item.passage ? `${item.passage}\n\n${item.textWithBlanks}` : item.textWithBlanks;
    return stem.slice(0, 1400);
  }
  return item.textWithBlanks.replace(/\{\{(\d+)\}\}/g, (_, numStr) => {
    const b = item.blanks.find((x) => x.index === Number(numStr));
    return `[ ${b?.answer || '빈칸'} ]`;
  });
}

export const StudyWorkspace: React.FC<StudyWorkspaceProps> = ({
  test,
  initialMode,
  isSharedPreview = false,
  onBack,
  onShare,
  onEditTest,
  onForkShared,
  onCompleteTestAttempt,
  onRecordMemorizeSession,
  onAddManualWrongNote,
}) => {
  const [mode, setMode] = useState<'memorize' | 'test'>(initialMode);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Memorize state
  const [cardMode, setCardMode] = useState(false);
  const [currentCardIdx, setCurrentCardIdx] = useState(0);
  const [showChosung, setShowChosung] = useState(true);
  const [revealedMap, setRevealedMap] = useState<Record<string, boolean>>({});
  const [bookmarkedMap, setBookmarkedMap] = useState<Record<string, boolean>>({});
  const [memorizeSavedToast, setMemorizeSavedToast] = useState<string | null>(null);

  // Test mode state
  const [questionFormat, setQuestionFormat] = useState<'typing' | 'choice'>('typing');
  const [answersMap, setAnswersMap] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [forking, setForking] = useState(false);

  const sessionStartRef = useRef<number>(Date.now());

  const hasBlankItems = useMemo(() => test.items.some((it) => !isExamQuestion(it)), [test.items]);
  const isPureExam = useMemo(() => test.items.every((it) => isExamQuestion(it)), [test.items]);

  useEffect(() => {
    sessionStartRef.current = Date.now();
    setElapsedSeconds(0);
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - sessionStartRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [test.id, mode]);

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const blankKey = (itemId: string, blankIdx: number) => `${itemId}__${blankIdx}`;

  const toggleReveal = (itemId: string, blankIdx: number) => {
    const key = blankKey(itemId, blankIdx);
    setRevealedMap((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setAllRevealed = (reveal: boolean) => {
    const next: Record<string, boolean> = {};
    test.items.forEach((item) => {
      item.blanks.forEach((b) => {
        next[blankKey(item.id, b.index)] = reveal;
      });
    });
    setRevealedMap(next);
  };

  const handleBookmarkWrong = async (item: BlankItem, blankIdx: number) => {
    const blank = item.blanks.find((b) => b.index === blankIdx);
    if (!blank || !onAddManualWrongNote) return;
    const key = blankKey(item.id, blankIdx);
    setBookmarkedMap((prev) => ({ ...prev, [key]: true }));
    await onAddManualWrongNote({
      testId: test.id,
      testTitle: test.title,
      subject: test.subject,
      contextText: renderPlainSentence(item),
      correctAnswer: blank.answer,
      userAnswer: '(암기 모드에서 헷갈림 표시)',
      explanation: blank.explanation || blank.hint,
    });
  };

  const handleFinishMemorize = async () => {
    if (onRecordMemorizeSession) {
      const duration = Math.max(5, elapsedSeconds);
      const revealedCount = Object.values(revealedMap).filter(Boolean).length;
      await onRecordMemorizeSession({
        test,
        durationSeconds: duration,
        revealedCount,
      });
      setMemorizeSavedToast(`${formatDuration(duration)} 암기 기록이 동기화되었습니다.`);
      window.setTimeout(() => setMemorizeSavedToast(null), 3000);
    }
  };

  const testEvaluation = useMemo(() => {
    let total = 0;
    let correct = 0;
    const wrongEntries: Array<{
      testId: string;
      testTitle: string;
      subject: string;
      contextText: string;
      correctAnswer: string;
      userAnswer: string;
      explanation: string;
    }> = [];

    const itemResults: Record<string, boolean> = {};

    test.items.forEach((item) => {
      const exam = isExamQuestion(item);
      item.blanks.forEach((b) => {
        const key = blankKey(item.id, b.index);
        total += 1;
        const userAns = answersMap[key] || '';

        let matched = false;
        if (exam) {
          if (item.questionType === 'multiple_choice' || item.questionType === 'ox') {
            matched = userAns.trim() === b.answer.trim();
          } else {
            matched = isAnswerMatch(userAns, b.answer);
          }
        } else {
          matched =
            questionFormat === 'choice'
              ? userAns.trim() === b.answer.trim()
              : isAnswerMatch(userAns, b.answer);
        }

        itemResults[key] = matched;
        if (matched) {
          correct += 1;
        } else {
          wrongEntries.push({
            testId: test.id,
            testTitle: test.title,
            subject: test.subject,
            contextText: renderPlainSentence(item),
            correctAnswer: b.answer,
            userAnswer: userAns.trim() || '(미입력)',
            explanation: b.explanation || b.hint,
          });
        }
      });
    });

    const score = total > 0 ? Math.round((correct / total) * 100) : 0;
    return { total, correct, score, wrongEntries, itemResults };
  }, [test, answersMap, questionFormat]);

  const handleSubmitTest = async () => {
    setSubmitting(true);
    try {
      setSubmitted(true);
      if (onCompleteTestAttempt) {
        await onCompleteTestAttempt({
          test,
          score: testEvaluation.score,
          durationSeconds: Math.max(1, elapsedSeconds),
          totalBlanks: testEvaluation.total,
          correctCount: testEvaluation.correct,
          wrongEntries: testEvaluation.wrongEntries,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetTest = () => {
    setAnswersMap({});
    setSubmitted(false);
    sessionStartRef.current = Date.now();
    setElapsedSeconds(0);
  };

  const visibleItems =
    cardMode && mode === 'memorize'
      ? [test.items[Math.min(currentCardIdx, test.items.length - 1)]]
      : test.items;

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white min-h-[40px]"
        >
          <ArrowLeft className="w-4 h-4" />
          목록으로
        </button>

        <div className="flex items-center gap-3">
          <div className="inline-flex items-center gap-1.5 text-sm font-mono-nums text-slate-700 dark:text-slate-200 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{formatDuration(elapsedSeconds)}</span>
          </div>

          {!isSharedPreview && onEditTest && (
            <button
              type="button"
              onClick={() => onEditTest(test)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[40px] whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              빈칸 수정
            </button>
          )}

          {!isSharedPreview && onShare && (
            <button
              type="button"
              onClick={() => onShare(test)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[40px] whitespace-nowrap"
            >
              <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              {test.communityPostId ? '커뮤니티 관리' : '커뮤니티 올리기'}
            </button>
          )}

          {isSharedPreview && onForkShared && (
            <button
              type="button"
              disabled={forking}
              onClick={async () => {
                setForking(true);
                try {
                  await onForkShared();
                } finally {
                  setForking(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-xs font-semibold min-h-[40px] whitespace-nowrap"
            >
              <BookmarkPlus className="w-4 h-4" />
              {forking ? '담는 중...' : '내 보관함에 담기'}
            </button>
          )}
        </div>
      </div>

      {/* Header & Mode Switch */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-blue-600 dark:text-blue-400">{test.subject}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{test.items.length}문항</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {isPureExam ? '실전 모의평가' : `빈칸 ${test.totalBlanks}개`}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
              {test.title}
            </h1>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 self-start">
            <button
              type="button"
              onClick={() => {
                setMode('memorize');
                setSubmitted(false);
              }}
              className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                mode === 'memorize'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              {isPureExam ? '해설·암기' : '암기 모드'}
            </button>
            <button
              type="button"
              onClick={() => setMode('test')}
              className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                mode === 'test'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              {isPureExam ? '실전 시험' : '테스트 모드'}
            </button>
          </div>
        </div>

        {/* Contextual Toolbar */}
        {mode === 'memorize' ? (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAllRevealed(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[36px]"
              >
                <EyeOff className="w-3.5 h-3.5" />
                모두 가리기
              </button>
              <button
                type="button"
                onClick={() => setAllRevealed(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[36px]"
              >
                <Eye className="w-3.5 h-3.5" />
                모두 보기
              </button>
              {hasBlankItems && (
                <button
                  type="button"
                  onClick={() => setShowChosung((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium min-h-[36px] transition-colors ${
                    showChosung
                      ? 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  초성 힌트 {showChosung ? 'ON' : 'OFF'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setCardMode((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium min-h-[36px] transition-colors ${
                  cardMode
                    ? 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {cardMode ? '전체 목록 보기' : '한 문항씩 집중 보기'}
              </button>
            </div>

            {onRecordMemorizeSession && (
              <button
                type="button"
                onClick={() => void handleFinishMemorize()}
                className="rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-2 text-xs font-semibold hover:opacity-90 transition-opacity min-h-[36px]"
              >
                학습 시간 저장하기
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              {hasBlankItems ? (
                <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    disabled={submitted}
                    onClick={() => setQuestionFormat('typing')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      questionFormat === 'typing'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    직접 입력 (주관식)
                  </button>
                  <button
                    type="button"
                    disabled={submitted}
                    onClick={() => setQuestionFormat('choice')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      questionFormat === 'choice'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    선다형 보기
                  </button>
                </div>
              ) : (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  각 문항의 유형(5지선다 · O/X · 단답형)에 맞게 답안을 선택·입력하세요.
                </span>
              )}

              {(hasBlankItems || test.items.some((it) => it.questionType === 'short_answer')) &&
                questionFormat === 'typing' && (
                  <button
                    type="button"
                    onClick={() => setShowChosung((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium min-h-[36px] transition-colors whitespace-nowrap ${
                      showChosung
                        ? 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    초성 힌트 {showChosung ? 'ON' : 'OFF'}
                  </button>
                )}
            </div>

            {submitted && (
              <button
                type="button"
                onClick={handleResetTest}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                다시 풀기
              </button>
            )}
          </div>
        )}
      </div>

      {memorizeSavedToast && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm font-medium text-emerald-800 dark:text-emerald-200">
          {memorizeSavedToast}
        </div>
      )}

      {/* Test Result Summary Banner */}
      {mode === 'test' && submitted && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              채점 완료 · 소요 시간 {formatDuration(elapsedSeconds)}
            </p>
            <div className="flex items-baseline gap-3">
              <span className="text-3xl font-bold font-mono-nums text-blue-600 dark:text-blue-400">
                {testEvaluation.score}점
              </span>
              <span className="text-sm text-slate-600 dark:text-slate-300 tabular-nums">
                {testEvaluation.total}개 중 {testEvaluation.correct}개 정답
              </span>
            </div>
            {testEvaluation.wrongEntries.length > 0 ? (
              <p className="text-xs text-red-600 dark:text-red-400 font-medium pt-1">
                틀린 {testEvaluation.wrongEntries.length}개 개념이 오답 노트에 자동으로 저장되었습니다.
              </p>
            ) : (
              <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium pt-1">
                모든 문항을 완벽하게 맞혔습니다!
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleResetTest}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 text-sm font-semibold min-h-[44px]"
          >
            <RotateCcw className="w-4 h-4" />
            재도전하기
          </button>
        </div>
      )}

      {/* Items List */}
      <div className="space-y-4">
        {visibleItems.map((item, idx) => {
          const displayNumber = cardMode && mode === 'memorize' ? currentCardIdx + 1 : idx + 1;
          const examItem = isExamQuestion(item);

          if (examItem) {
            const firstBlank = item.blanks[0];
            const key = blankKey(item.id, firstBlank.index);
            const userVal = answersMap[key] || '';
            const isCorrect = testEvaluation.itemResults[key];
            const isRevealed = !!revealedMap[key];
            const isBookmarked = !!bookmarkedMap[key];

            const qTypeLabel =
              item.questionType === 'multiple_choice'
                ? '5지선다 객관식'
                : item.questionType === 'ox'
                ? 'O/X 진위 판별'
                : '단답·서술형';

            return (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                    문제 {String(displayNumber).padStart(2, '0')} ·{' '}
                    <span className="text-blue-600 dark:text-blue-400">{qTypeLabel}</span>
                  </span>
                </div>

                {item.passage && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {item.passage}
                  </div>
                )}

                <p className="text-base sm:text-[17px] font-medium leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-wrap">
                  {item.textWithBlanks}
                </p>

                {mode === 'memorize' ? (
                  <div className="space-y-3">
                    {firstBlank.options && firstBlank.options.length > 0 && (
                      <div className="grid grid-cols-1 gap-2">
                        {firstBlank.options.map((opt, oIdx) => {
                          const isAns = opt.trim() === firstBlank.answer.trim();
                          return (
                            <div
                              key={`${key}_mem_${oIdx}`}
                              className={`rounded-xl border px-3.5 py-2.5 text-sm flex items-start gap-2.5 ${
                                isRevealed && isAns
                                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-semibold'
                                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {item.questionType !== 'ox' && (
                                <span className="font-mono-nums text-slate-500 shrink-0">
                                  {CIRCLED_NUMS[oIdx] || `${oIdx + 1}.`}
                                </span>
                              )}
                              <span>{opt}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => toggleReveal(item.id, firstBlank.index)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300"
                      >
                        {isRevealed ? '정답·해설 숨기기' : '정답·해설 확인하기'}
                      </button>

                      {onAddManualWrongNote && (
                        <button
                          type="button"
                          disabled={isBookmarked}
                          onClick={() => void handleBookmarkWrong(item, firstBlank.index)}
                          className={`text-xs underline underline-offset-2 ${
                            isBookmarked
                              ? 'text-emerald-600 dark:text-emerald-400 no-underline font-medium'
                              : 'text-blue-600 dark:text-blue-400 hover:text-blue-700'
                          }`}
                        >
                          {isBookmarked ? '오답노트 추가됨' : '헷갈림 표시'}
                        </button>
                      )}
                    </div>

                    {isRevealed && (
                      <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 text-xs space-y-1">
                        <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                          정답: {firstBlank.answer}
                        </p>
                        {firstBlank.explanation && (
                          <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                            {firstBlank.explanation}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {item.questionType === 'ox' ? (
                      <div className="grid grid-cols-2 gap-3">
                        {['O', 'X'].map((choice) => {
                          const selected = userVal === choice;
                          const isAns = choice === firstBlank.answer.trim();
                          let style =
                            'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 hover:border-blue-400';
                          if (!submitted && selected) {
                            style =
                              'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300';
                          } else if (submitted && isAns) {
                            style =
                              'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200';
                          } else if (submitted && selected && !isAns) {
                            style =
                              'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-200';
                          }
                          return (
                            <button
                              key={choice}
                              type="button"
                              disabled={submitted}
                              onClick={() => setAnswersMap((prev) => ({ ...prev, [key]: choice }))}
                              className={`rounded-xl border py-3.5 text-base font-bold transition-colors min-h-[52px] ${style}`}
                            >
                              {choice === 'O' ? 'O (옳다)' : 'X (틀리다)'}
                            </button>
                          );
                        })}
                      </div>
                    ) : item.questionType === 'multiple_choice' && firstBlank.options.length > 0 ? (
                      <div className="grid grid-cols-1 gap-2">
                        {firstBlank.options.map((opt, oIdx) => {
                          const selected = userVal === opt;
                          const isAns = opt.trim() === firstBlank.answer.trim();
                          let style =
                            'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:border-blue-400';
                          if (!submitted && selected) {
                            style =
                              'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold';
                          } else if (submitted && isAns) {
                            style =
                              'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 font-semibold';
                          } else if (submitted && selected && !isAns) {
                            style =
                              'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-200';
                          }

                          return (
                            <button
                              key={`${key}_${oIdx}`}
                              type="button"
                              disabled={submitted}
                              onClick={() => setAnswersMap((prev) => ({ ...prev, [key]: opt }))}
                              className={`text-left rounded-xl border px-4 py-3 text-sm transition-colors flex items-start gap-2.5 min-h-[46px] ${style}`}
                            >
                              <span className="font-mono-nums shrink-0 opacity-80">
                                {CIRCLED_NUMS[oIdx] || `${oIdx + 1}.`}
                              </span>
                              <span>{opt}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <input
                          type="text"
                          disabled={submitted}
                          value={userVal}
                          onChange={(e) =>
                            setAnswersMap((prev) => ({ ...prev, [key]: e.target.value }))
                          }
                          placeholder={
                            showChosung
                              ? `정답 입력 (초성·힌트: ${firstBlank.hint || getChosungHint(firstBlank.answer)})`
                              : '정답 또는 핵심 서술어를 입력하세요'
                          }
                          className={`w-full rounded-xl border px-4 py-3 text-sm font-medium focus:outline-none focus:ring-2 transition-colors ${
                            !submitted
                              ? 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:ring-blue-600'
                              : isCorrect
                              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
                              : 'border-red-500 bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-200'
                          }`}
                        />
                      </div>
                    )}

                    {submitted && (
                      <div className="flex items-start gap-2 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                        {isCorrect ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        )}
                        <div className="text-slate-600 dark:text-slate-300 leading-relaxed">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {isCorrect ? '정답' : '오답'} ({firstBlank.answer})
                          </span>
                          {firstBlank.explanation ? ` — ${firstBlank.explanation}` : ''}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          }

          return (
            <div
              key={item.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                  문항 {String(displayNumber).padStart(2, '0')}
                </span>
              </div>

              <div className="text-base sm:text-[17px] leading-[1.9] text-slate-900 dark:text-slate-100">
                {item.textWithBlanks.split(/(\{\{\d+\}\})/g).map((part, pIdx) => {
                  const match = part.match(/^\{\{(\d+)\}\}$/);
                  if (!match) return <span key={pIdx}>{part}</span>;
                  const blankIdx = Number(match[1]);
                  const blank = item.blanks.find((b) => b.index === blankIdx);
                  if (!blank) return null;

                  const key = blankKey(item.id, blank.index);

                  if (mode === 'memorize') {
                    const isRevealed = !!revealedMap[key];
                    const chosung = showChosung
                      ? getChosungHint(blank.answer)
                      : `${blank.answer.length}자`;
                    return (
                      <button
                        key={pIdx}
                        type="button"
                        onClick={() => toggleReveal(item.id, blank.index)}
                        className={`inline-flex items-center mx-1 px-3 py-0.5 rounded-lg border text-sm font-semibold transition-colors align-baseline min-h-[34px] ${
                          isRevealed
                            ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                            : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-blue-400'
                        }`}
                      >
                        {isRevealed ? blank.answer : chosung}
                      </button>
                    );
                  }

                  // Test Mode (Fill-in-the-blank)
                  const userVal = answersMap[key] || '';
                  const isCorrect = testEvaluation.itemResults[key];

                  if (questionFormat === 'typing') {
                    return (
                      <span
                        key={pIdx}
                        className="inline-flex flex-wrap items-center gap-1.5 mx-1 align-baseline"
                      >
                        <input
                          type="text"
                          disabled={submitted}
                          value={userVal}
                          onChange={(e) =>
                            setAnswersMap((prev) => ({ ...prev, [key]: e.target.value }))
                          }
                          placeholder={
                            showChosung
                              ? `힌트: ${blank.hint || getChosungHint(blank.answer)}`
                              : '정답 입력'
                          }
                          style={{
                            width: `${Math.max(110, Math.min(240, blank.answer.length * 16 + 44))}px`,
                          }}
                          className={`rounded-lg border px-3 py-1 text-sm font-medium focus:outline-none focus:ring-2 transition-colors ${
                            !submitted
                              ? 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:ring-blue-600'
                              : isCorrect
                              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
                              : 'border-red-500 bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-200'
                          }`}
                        />
                        {submitted && !isCorrect && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            정답: {blank.answer}
                          </span>
                        )}
                      </span>
                    );
                  }

                  return (
                    <span
                      key={pIdx}
                      className={`inline-flex items-center mx-1 px-3 py-0.5 rounded-lg border text-sm font-semibold ${
                        !submitted
                          ? userVal
                            ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                            : 'border-dashed border-slate-300 dark:border-slate-700 text-slate-400'
                          : isCorrect
                          ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                          : 'border-red-500 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
                      }`}
                    >
                      {userVal || `(${blank.index + 1}) 선택`}
                    </span>
                  );
                })}
              </div>

              {/* Choice options list when Test Mode + Choice */}
              {mode === 'test' && questionFormat === 'choice' && (
                <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {item.blanks.map((b) => {
                    const key = blankKey(item.id, b.index);
                    const userVal = answersMap[key] || '';
                    const opts = b.options && b.options.length > 0 ? b.options : [b.answer];
                    return (
                      <div key={key} className="space-y-1.5">
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                          빈칸 ({b.index + 1}) 보기 선택
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {opts.map((opt) => {
                            const selected = userVal === opt;
                            const isAns = opt.trim() === b.answer.trim();
                            let style =
                              'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:border-blue-400';
                            if (!submitted && selected) {
                              style =
                                'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold';
                            } else if (submitted && isAns) {
                              style =
                                'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 font-semibold';
                            } else if (submitted && selected && !isAns) {
                              style =
                                'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-200';
                            }

                            return (
                              <button
                                key={opt}
                                type="button"
                                disabled={submitted}
                                onClick={() =>
                                  setAnswersMap((prev) => ({ ...prev, [key]: opt }))
                                }
                                className={`text-left rounded-xl border px-3.5 py-2.5 text-sm transition-colors min-h-[44px] ${style}`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Memorize Mode quick actions */}
              {mode === 'memorize' && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex flex-wrap items-center gap-3">
                    {item.blanks.map((b) => {
                      const key = blankKey(item.id, b.index);
                      const isBookmarked = !!bookmarkedMap[key];
                      return (
                        <div key={key} className="flex items-center gap-2">
                          <span>
                            {showChosung
                              ? `#${b.index + 1} 힌트: ${b.hint || getChosungHint(b.answer)}`
                              : `#${b.index + 1} (${b.answer.length}자)`}
                          </span>
                          {onAddManualWrongNote && (
                            <button
                              type="button"
                              disabled={isBookmarked}
                              onClick={() => void handleBookmarkWrong(item, b.index)}
                              className={`underline underline-offset-2 ${
                                isBookmarked
                                  ? 'text-emerald-600 dark:text-emerald-400 no-underline font-medium'
                                  : 'text-blue-600 dark:text-blue-400 hover:text-blue-700'
                              }`}
                            >
                              {isBookmarked ? '오답노트 추가됨' : '헷갈림 표시'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Test Mode post-submit explanation */}
              {mode === 'test' && submitted && (
                <div className="space-y-1.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                  {item.blanks.map((b) => {
                    const key = blankKey(item.id, b.index);
                    const ok = testEvaluation.itemResults[key];
                    return (
                      <div key={key} className="flex items-start gap-2 text-xs">
                        {ok ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        )}
                        <div className="text-slate-600 dark:text-slate-300 leading-relaxed">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {ok ? '정답' : '오답'} ({b.answer})
                          </span>
                          {b.explanation ? ` — ${b.explanation}` : ''}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Card Mode Pagination */}
      {mode === 'memorize' && cardMode && test.items.length > 1 && (
        <div className="flex items-center justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3">
          <button
            type="button"
            disabled={currentCardIdx === 0}
            onClick={() => setCurrentCardIdx((i) => Math.max(0, i - 1))}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 disabled:opacity-30 min-h-[44px]"
          >
            <ChevronLeft className="w-4 h-4" />
            이전 문항
          </button>
          <span className="text-sm font-mono-nums text-slate-600 dark:text-slate-300">
            {currentCardIdx + 1} / {test.items.length}
          </span>
          <button
            type="button"
            disabled={currentCardIdx >= test.items.length - 1}
            onClick={() => setCurrentCardIdx((i) => Math.min(test.items.length - 1, i + 1))}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 disabled:opacity-30 min-h-[44px]"
          >
            다음 문항
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Test Mode Submit Bar */}
      {mode === 'test' && !submitted && (
        <div className="pt-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmitTest()}
            className="w-full rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white py-3.5 px-6 text-sm font-semibold transition-colors min-h-[48px]"
          >
            {submitting ? '채점 및 오답노트 반영 중...' : '답안 제출 및 자동 채점하기'}
          </button>
        </div>
      )}
    </div>
  );
};
