import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  HelpCircle,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  BlankItem,
  BlankTest,
  ExamFormatPreset,
  QuizDifficulty,
  QuizStyle,
  WrongNote,
} from '../types';
import { getChosungHint, isAnswerMatch } from '../utils/koreanNormalize';
import { formatUiError } from '../utils/apiClient';
import { generateLocalWrongNotesQuiz } from '../utils/localBlankGenerator';

interface WrongNotesViewProps {
  wrongNotes: WrongNote[];
  aiDisabled?: boolean;
  maintenanceMessage?: string;
  onReviewAttempt: (note: WrongNote, isCorrect: boolean, userAnswer: string) => Promise<void>;
  onToggleStatus: (note: WrongNote) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onRecordReviewSession: (params: {
    durationSeconds: number;
    totalBlanks: number;
    correctCount: number;
  }) => Promise<void>;
  onSaveGeneratedTest: (params: {
    title: string;
    subject: string;
    sourcePageCount: number;
    items: BlankItem[];
  }) => Promise<BlankTest>;
  onAfterCreateTest?: (test: BlankTest) => Promise<void>;
  onStartStudy: (test: BlankTest, mode: 'memorize' | 'test') => void;
}

const BLANK_PRESETS: Array<{ id: QuizDifficulty; label: string; hint: string }> = [
  { id: 'easy', label: '입문 (문항당 1빈칸)', hint: '총 5~10빈칸 · 핵심 개념 위주' },
  { id: 'medium', label: '표준 (문항당 2~4빈칸)', hint: '총 20~50빈칸 · 내신 대비' },
  { id: 'hard', label: '심화 (문항당 5~9빈칸)', hint: '총 80~200빈칸 · 고밀도 서술형' },
  { id: 'extreme', label: '극한 (백지 · 8~18+빈칸)', hint: '총 180~500+빈칸 · 초다량 백지 복습' },
];

const EXAM_PRESETS: Array<{ id: QuizDifficulty; label: string; hint: string }> = [
  { id: 'easy', label: '입문 (개념 확인)', hint: '6~10문항 · 기본 원리 중심' },
  { id: 'medium', label: '표준 (내신 실전)', hint: '10~16문항 · 매력적 오답 선지 포함' },
  { id: 'hard', label: '심화 (<보기> 추론형)', hint: '14~22문항 · ㄱ·ㄴ·ㄷ 및 사례 변형' },
  { id: 'extreme', label: '극한 (킬러 모의고사)', hint: '18~30문항 · 복합 개념·예외 함정' },
];

const EXAM_FORMATS: Array<{ id: ExamFormatPreset; label: string }> = [
  { id: 'mixed', label: '실전 혼합 (객관식+O/X+서술)' },
  { id: 'multiple_choice', label: '5지선다 객관식' },
  { id: 'short_answer', label: '단답·서술형' },
  { id: 'ox', label: 'O/X 진위 판별' },
];

export const WrongNotesView: React.FC<WrongNotesViewProps> = ({
  wrongNotes,
  aiDisabled = false,
  maintenanceMessage,
  onReviewAttempt,
  onToggleStatus,
  onDeleteNote,
  onRecordReviewSession,
  onSaveGeneratedTest,
  onAfterCreateTest,
  onStartStudy,
}) => {
  const [statusFilter, setStatusFilter] = useState<'active' | 'mastered'>('active');
  const [subjectFilter, setSubjectFilter] = useState('전체');

  // Interactive focused wrong-note review quiz
  const [reviewMode, setReviewMode] = useState(false);
  const [showReviewChosung, setShowReviewChosung] = useState(true);
  const [reviewQueue, setReviewQueue] = useState<WrongNote[]>([]);
  const [reviewIdx, setReviewIdx] = useState(0);
  const [reviewInput, setReviewInput] = useState('');
  const [reviewResult, setReviewResult] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [reviewCorrectTotal, setReviewCorrectTotal] = useState(0);
  const [reviewDone, setReviewDone] = useState(false);
  const reviewStartRef = useRef<number>(Date.now());

  // AI Wrong-Concept New Test Generator
  const [showAiGenerator, setShowAiGenerator] = useState(false);
  const [aiQuizStyle, setAiQuizStyle] = useState<QuizStyle>('exam');
  const [aiExamFormat, setAiExamFormat] = useState<ExamFormatPreset>('mixed');
  const [aiDifficulty, setAiDifficulty] = useState<QuizDifficulty>('medium');
  const [includeMasteredInAi, setIncludeMasteredInAi] = useState(false);
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [generatedDraft, setGeneratedDraft] = useState<{
    title: string;
    subject: string;
    items: BlankItem[];
  } | null>(null);
  const [isSavingDraft, setIsSavingDraft] = useState(false);

  const subjects = useMemo(() => {
    const s = new Set<string>();
    wrongNotes.forEach((n) => s.add(n.subject));
    return ['전체', ...Array.from(s)];
  }, [wrongNotes]);

  const activeNotes = useMemo(
    () => wrongNotes.filter((n) => n.status === 'active'),
    [wrongNotes]
  );

  const filtered = useMemo(() => {
    return wrongNotes.filter((n) => {
      if (n.status !== statusFilter) return false;
      if (subjectFilter !== '전체' && n.subject !== subjectFilter) return false;
      return true;
    });
  }, [wrongNotes, statusFilter, subjectFilter]);

  const aiTargetNotes = useMemo(() => {
    return wrongNotes
      .filter((n) => (includeMasteredInAi ? true : n.status === 'active'))
      .filter((n) => (subjectFilter === '전체' ? true : n.subject === subjectFilter))
      .sort((a, b) => b.wrongCount - a.wrongCount)
      .slice(0, 35);
  }, [wrongNotes, includeMasteredInAi, subjectFilter]);

  const startReviewQuiz = () => {
    const pool = (subjectFilter === '전체' ? activeNotes : filtered).slice(0, 15);
    if (pool.length === 0) return;
    setReviewQueue(pool);
    setReviewIdx(0);
    setReviewInput('');
    setReviewResult('idle');
    setReviewCorrectTotal(0);
    setReviewDone(false);
    reviewStartRef.current = Date.now();
    setReviewMode(true);
  };

  const handleGenerateFromWrong = async () => {
    if (aiDisabled) {
      setAiError(maintenanceMessage || '현재 관리자가 문제 생성 기능을 점검 중입니다.');
      return;
    }
    if (aiTargetNotes.length === 0) {
      setAiError('문제를 생성할 오답 항목이 없습니다.');
      return;
    }
    setAiError(null);
    setIsGeneratingAi(true);
    try {
      const generated = generateLocalWrongNotesQuiz({
        wrongNotes: aiTargetNotes,
        difficulty: aiDifficulty,
        quizStyle: aiQuizStyle,
        examFormat: aiExamFormat,
        subjectHint: subjectFilter !== '전체' ? subjectFilter : undefined,
      });
      setGeneratedDraft({
        title: generated.title,
        subject: generated.subject,
        items: generated.items,
      });
    } catch (err: unknown) {
      setAiError(
        formatUiError(err, '문제 생성 중 오류가 발생했습니다. 다시 시도해 주세요.')
      );
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handleSaveAiDraft = async (launchMode?: 'memorize' | 'test') => {
    if (!generatedDraft || generatedDraft.items.length === 0) return;
    setIsSavingDraft(true);
    setAiError(null);
    try {
      const saved = await onSaveGeneratedTest({
        title: generatedDraft.title.trim() || '오답 공략 테스트',
        subject: generatedDraft.subject.trim() || '오답 취약 개념',
        sourcePageCount: 0,
        items: generatedDraft.items,
      });
      if (onAfterCreateTest) {
        await onAfterCreateTest(saved).catch(() => undefined);
      }
      setGeneratedDraft(null);
      setShowAiGenerator(false);
      if (launchMode) {
        onStartStudy(saved, launchMode);
      }
    } catch (err: unknown) {
      setAiError(
        formatUiError(err, '테스트 저장 중 일시적 오류가 발생했습니다. 다시 시도해 주세요.')
      );
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleCheckReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const current = reviewQueue[reviewIdx];
    if (!current || reviewResult !== 'idle') return;
    const matched = isAnswerMatch(reviewInput, current.correctAnswer);
    setReviewResult(matched ? 'correct' : 'wrong');
    if (matched) {
      setReviewCorrectTotal((c) => c + 1);
    }
    await onReviewAttempt(current, matched, reviewInput.trim() || '(미입력)');
  };

  const handleNextReview = async () => {
    if (reviewIdx + 1 >= reviewQueue.length) {
      const duration = Math.max(5, Math.round((Date.now() - reviewStartRef.current) / 1000));
      setReviewDone(true);
      await onRecordReviewSession({
        durationSeconds: duration,
        totalBlanks: reviewQueue.length,
        correctCount: reviewCorrectTotal,
      });
      return;
    }
    setReviewIdx((i) => i + 1);
    setReviewInput('');
    setReviewResult('idle');
  };

  if (reviewMode) {
    const current = reviewQueue[reviewIdx];
    return (
      <div className="max-w-2xl mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            오답 집중 복습 테스트
          </h1>
          <button
            type="button"
            onClick={() => setReviewMode(false)}
            className="text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900"
          >
            오답 노트로 돌아가기
          </button>
        </div>

        {reviewDone ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-4">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <h2 className="text-xl font-bold">오답 복습 완료</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 tabular-nums">
              {reviewQueue.length}개 문항 중 {reviewCorrectTotal}개를 맞혔습니다. 연속 2회 정답을 맞힌 항목은 자동으로 마스터 처리됩니다.
            </p>
            <button
              type="button"
              onClick={() => setReviewMode(false)}
              className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 text-sm font-semibold"
            >
              오답 노트 확인하기
            </button>
          </div>
        ) : current ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>
                {current.subject} · {current.testTitle}
              </span>
              <span className="font-mono-nums">
                {reviewIdx + 1} / {reviewQueue.length}
              </span>
            </div>

            <div className="text-base leading-relaxed text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-950 rounded-xl p-4 border border-slate-200/70 dark:border-slate-800 whitespace-pre-wrap">
              {current.contextText.replace(`[ ${current.correctAnswer} ]`, '[   ?   ]')}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {showReviewChosung ? (
                  <>
                    초성 힌트:{' '}
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {getChosungHint(current.correctAnswer)}
                    </span>
                  </>
                ) : (
                  <span>글자 수: {current.correctAnswer.length}자 (초성 힌트 꺼짐)</span>
                )}
              </p>

              <button
                type="button"
                onClick={() => setShowReviewChosung((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  showReviewChosung
                    ? 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <HelpCircle className="w-3.5 h-3.5" />
                초성 힌트 {showReviewChosung ? 'ON' : 'OFF'}
              </button>
            </div>

            <form onSubmit={(e) => void handleCheckReview(e)} className="space-y-3">
              <input
                type="text"
                autoFocus
                disabled={reviewResult !== 'idle'}
                value={reviewInput}
                onChange={(e) => setReviewInput(e.target.value)}
                placeholder="정답을 입력하세요"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
              />

              {reviewResult === 'idle' ? (
                <button
                  type="submit"
                  className="w-full rounded-xl bg-blue-600 hover:bg-blue-700 text-white py-3 text-sm font-semibold min-h-[46px]"
                >
                  정답 확인하기
                </button>
              ) : (
                <div className="space-y-3">
                  <div
                    className={`rounded-xl p-4 border text-sm space-y-1 ${
                      reviewResult === 'correct'
                        ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                        : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold">
                      {reviewResult === 'correct' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <XCircle className="w-4 h-4 text-red-600" />
                      )}
                      <span>
                        {reviewResult === 'correct'
                          ? '정답입니다!'
                          : `오답입니다 · 정답: ${current.correctAnswer}`}
                      </span>
                    </div>
                    {current.explanation && (
                      <p className="text-xs opacity-90 pt-1">{current.explanation}</p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleNextReview()}
                    className="w-full rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 py-3 text-sm font-semibold min-h-[46px]"
                  >
                    {reviewIdx + 1 >= reviewQueue.length ? '복습 결과 보기' : '다음 문항'}
                  </button>
                </div>
              )}
            </form>
          </div>
        ) : null}
      </div>
    );
  }

  const presets = aiQuizStyle === 'exam' ? EXAM_PRESETS : BLANK_PRESETS;
  const draftTotalBlanks = generatedDraft
    ? generatedDraft.items.reduce((acc, it) => acc + it.blanks.length, 0)
    : 0;
  const draftIsExam = generatedDraft
    ? generatedDraft.items.some((it) => it.questionType && it.questionType !== 'blank')
    : false;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            자동 오답 노트
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
            테스트에서 틀리거나 암기 중 헷갈린 개념이 자동으로 기록됩니다. 연속 2회 정답 시 마스터로 이동합니다.
          </p>
        </div>

        {wrongNotes.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
            <button
              type="button"
              disabled={aiDisabled}
              onClick={() => {
                setShowAiGenerator((v) => !v);
                setAiError(null);
              }}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-950 disabled:opacity-50 text-blue-700 dark:text-blue-300 px-4 py-2.5 text-sm font-semibold min-h-[44px] whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              {aiDisabled ? '틀린 개념 출제 (점검중)' : '틀린 개념으로 새 문제 만들기'}
            </button>

            {activeNotes.length > 0 && (
              <button
                type="button"
                onClick={startReviewQuiz}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 text-sm font-semibold min-h-[44px] whitespace-nowrap"
              >
                <Play className="w-4 h-4" />
                오답 집중 복습 ({activeNotes.length})
              </button>
            )}
          </div>
        )}
      </div>

      {/* Inline New Problem Generator from Wrong Concepts */}
      {showAiGenerator && (
        <div className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                틀린 개념 기반 문제 출제
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {subjectFilter === '전체' ? '전체 과목' : `${subjectFilter} 과목`} 오답{' '}
                {aiTargetNotes.length}개 개념으로 빈칸 테스트 또는 실제 시험 스타일 문제를 생성합니다.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeMasteredInAi}
                onChange={(e) => setIncludeMasteredInAi(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              마스터 완료 항목도 포함
            </label>
          </div>

          {aiError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300"
            >
              {aiError}
            </div>
          )}

          {!generatedDraft ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setAiQuizStyle('exam')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      aiQuizStyle === 'exam'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    실전 시험 문제 (객관식·O/X·단답형)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiQuizStyle('blank')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      aiQuizStyle === 'blank'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    빈칸 채우기 테스트
                  </button>
                </div>

                {aiQuizStyle === 'exam' && (
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-x-auto max-w-full">
                    {EXAM_FORMATS.map((fmt) => (
                      <button
                        key={fmt.id}
                        type="button"
                        onClick={() => setAiExamFormat(fmt.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                          aiExamFormat === fmt.id
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {fmt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {presets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setAiDifficulty(preset.id)}
                    className={`text-left rounded-xl border p-3 transition-colors ${
                      aiDifficulty === preset.id
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 text-slate-900 dark:text-slate-100'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {preset.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {preset.hint}
                    </div>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAiGenerator(false)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 min-h-[42px]"
                >
                  닫기
                </button>
                <button
                  type="button"
                  disabled={isGeneratingAi || aiTargetNotes.length === 0}
                  onClick={() => void handleGenerateFromWrong()}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-5 py-2.5 text-sm font-semibold min-h-[42px]"
                >
                  {isGeneratingAi ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {aiQuizStyle === 'exam'
                        ? `오답 개념 ${aiTargetNotes.length}개로 실전 시험 출제 중...`
                        : `오답 개념 ${aiTargetNotes.length}개로 빈칸 문제 출제 중...`}
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      {aiQuizStyle === 'exam'
                        ? `실전 시험 문제 만들기 (${aiTargetNotes.length}개 개념)`
                        : `빈칸 변형 문제 만들기 (${aiTargetNotes.length}개 개념)`}
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {generatedDraft.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    {generatedDraft.subject} · {generatedDraft.items.length}개 문항 ·{' '}
                    {draftIsExam ? '실전 모의평가' : `총 빈칸 ${draftTotalBlanks}개`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setGeneratedDraft(null)}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[40px]"
                  >
                    다시 설정
                  </button>
                  <button
                    type="button"
                    disabled={isSavingDraft}
                    onClick={() => void handleSaveAiDraft()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 min-h-[40px]"
                  >
                    <Check className="w-3.5 h-3.5" />
                    보관함 저장
                  </button>
                  {!draftIsExam && (
                    <button
                      type="button"
                      disabled={isSavingDraft}
                      onClick={() => void handleSaveAiDraft('memorize')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-xs font-semibold min-h-[40px]"
                    >
                      저장 후 암기 시작
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isSavingDraft}
                    onClick={() => void handleSaveAiDraft('test')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-xs font-semibold min-h-[40px]"
                  >
                    저장 후 시험 보기
                  </button>
                </div>
              </div>

              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {generatedDraft.items.slice(0, 10).map((item, idx) => {
                  const isExamItem = item.questionType && item.questionType !== 'blank';
                  const typeTag =
                    item.questionType === 'multiple_choice'
                      ? '5지선다'
                      : item.questionType === 'ox'
                      ? 'O/X'
                      : item.questionType === 'short_answer'
                      ? '단답·서술'
                      : `${item.blanks.length}빈칸`;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3 text-xs leading-relaxed text-slate-800 dark:text-slate-200 space-y-1"
                    >
                      <div>
                        <span className="font-semibold text-blue-600 dark:text-blue-400 mr-2 tabular-nums">
                          #{idx + 1} ({typeTag})
                        </span>
                        {isExamItem
                          ? item.textWithBlanks
                          : item.textWithBlanks.replace(/\{\{(\d+)\}\}/g, (_, n) => {
                              const b = item.blanks.find((x) => x.index === Number(n));
                              return `[${b?.answer || '빈칸'}]`;
                            })}
                      </div>
                      {isExamItem && item.blanks[0] && (
                        <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                          정답: {item.blanks[0].answer}
                        </div>
                      )}
                    </div>
                  );
                })}
                {generatedDraft.items.length > 10 && (
                  <p className="text-xs text-center text-slate-500 dark:text-slate-400 py-1 tabular-nums">
                    외 {generatedDraft.items.length - 10}개 문항이 함께 저장됩니다.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setStatusFilter('active')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors tabular-nums ${
              statusFilter === 'active'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            복습 필요 ({wrongNotes.filter((n) => n.status === 'active').length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('mastered')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors tabular-nums ${
              statusFilter === 'mastered'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            마스터 완료 ({wrongNotes.filter((n) => n.status === 'mastered').length})
          </button>
        </div>

        {subjects.length > 1 && (
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-x-auto max-w-full">
            {subjects.map((subj) => (
              <button
                key={subj}
                type="button"
                onClick={() => setSubjectFilter(subj)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                  subjectFilter === subj
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {subj}
              </button>
            ))}
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            {statusFilter === 'active'
              ? '복습이 필요한 오답 항목이 없습니다.'
              : '아직 마스터 완료된 오답 항목이 없습니다.'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            테스트 모드에서 채점을 완료하면 틀린 개념이 자동으로 여기에 추가됩니다.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((note) => (
            <div
              key={note.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-blue-600 dark:text-blue-400">
                    {note.subject}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{note.testTitle}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">오답 {note.wrongCount}회</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">복습 연속 {note.correctStreak}/2</span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void onToggleStatus(note)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {note.status === 'active' ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        마스터 처리
                      </>
                    ) : (
                      <>
                        <RotateCcw className="w-3.5 h-3.5" />
                        다시 복습하기
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteNote(note.id)}
                    aria-label="오답 삭제"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <p className="text-sm sm:text-base text-slate-900 dark:text-slate-100 leading-relaxed whitespace-pre-wrap">
                {note.contextText}
              </p>

              <div className="flex flex-wrap items-center gap-4 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 mr-1.5">내 오답:</span>
                  <span className="font-medium text-red-600 dark:text-red-400">
                    {note.lastUserAnswer || '(미입력)'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 mr-1.5">정답:</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {note.correctAnswer}
                  </span>
                </div>
              </div>

              {note.explanation && (
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  해설: {note.explanation}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
