import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Coins,
  Flame,
  HelpCircle,
  Megaphone,
  MessageSquare,
  Plus,
  Swords,
  Trophy,
} from 'lucide-react';
import type {
  BlankTest,
  CoinTransaction,
  LearnerProfile,
  QnaAnswer,
  QnaQuestion,
  StudyLog,
  UserAccount,
  UserProfile,
  WrongNote,
} from '../types';
import { getLocalDateKey } from '../utils/koreanNormalize';
import { getTxDateKey } from '../hooks/useSyncedStudyData';
import { calculateLevelProgress, calculateTierProgress } from '../utils/progression';

interface DashboardViewProps {
  profile: UserProfile | null;
  userAccount: UserAccount | null;
  myLearnerProfile?: LearnerProfile | null;
  activeEventsCount?: number;
  openBattlesCount?: number;
  isAdmin?: boolean;
  tests: BlankTest[];
  wrongNotes: WrongNote[];
  studyLogs: StudyLog[];
  coinTransactions: CoinTransaction[];
  qnaQuestions: QnaQuestion[];
  qnaAnswers: QnaAnswer[];
  currentUserId: string;
  onUpdateGoals: (minutes: number, blanks: number) => Promise<void>;
  onOpenTutorial: () => void;
  onClaimQnaReward?: (questionId: string) => Promise<void>;
  onGoCreate: () => void;
  onGoQna: () => void;
  onGoWrongNotes: () => void;
  onGoArena?: () => void;
  onGoEvents?: () => void;
  onStartStudy: (test: BlankTest, mode: 'memorize' | 'test') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  profile,
  userAccount,
  myLearnerProfile = null,
  activeEventsCount = 0,
  openBattlesCount = 0,
  isAdmin = false,
  tests,
  wrongNotes,
  studyLogs,
  coinTransactions,
  qnaQuestions,
  qnaAnswers,
  currentUserId,
  onUpdateGoals,
  onOpenTutorial,
  onClaimQnaReward,
  onGoCreate,
  onGoQna,
  onGoWrongNotes,
  onGoArena,
  onGoEvents,
  onStartStudy,
}) => {
  const [chartDays, setChartDays] = useState<7 | 14>(7);
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);
  const [claimingQId, setClaimingQId] = useState<string | null>(null);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalMinInput, setGoalMinInput] = useState(profile?.dailyGoalMinutes || 30);
  const [goalBlanksInput, setGoalBlanksInput] = useState(profile?.dailyGoalBlanks || 25);

  const todayKey = getLocalDateKey();
  const goalMinutes = profile?.dailyGoalMinutes || 30;
  const goalBlanks = profile?.dailyGoalBlanks || 25;

  const metrics = useMemo(() => {
    let todaySec = 0;
    let todayBlanks = 0;
    let totalSec7d = 0;
    let accuracySum = 0;
    let accuracyCount = 0;

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
    const sevenDayKey = getLocalDateKey(sevenDaysAgo);

    const subjMap = new Map<string, { sessions: number; accSum: number; sec: number }>();

    studyLogs.forEach((log) => {
      if (log.dateKey === todayKey) {
        todaySec += log.durationSeconds;
        todayBlanks += log.totalBlanks;
      }
      if (log.dateKey >= sevenDayKey) {
        totalSec7d += log.durationSeconds;
      }
      if (log.mode !== 'memorize') {
        accuracySum += log.accuracy;
        accuracyCount += 1;
      }
      const prev = subjMap.get(log.subject) || { sessions: 0, accSum: 0, sec: 0 };
      subjMap.set(log.subject, {
        sessions: prev.sessions + 1,
        accSum: prev.accSum + log.accuracy,
        sec: prev.sec + log.durationSeconds,
      });
    });

    const subjectBreakdown = Array.from(subjMap.entries()).map(([subject, v]) => ({
      subject,
      sessions: v.sessions,
      avgAccuracy: Math.round(v.accSum / v.sessions),
      minutes: Math.max(1, Math.round(v.sec / 60)),
    }));

    return {
      todayMinutes: Math.round(todaySec / 60),
      todayBlanks,
      totalMinutes7d: Math.round(totalSec7d / 60),
      avgAccuracy: accuracyCount > 0 ? Math.round(accuracySum / accuracyCount) : 0,
      activeWrongCount: wrongNotes.filter((n) => n.status === 'active').length,
      masteredWrongCount: wrongNotes.filter((n) => n.status === 'mastered').length,
      subjectBreakdown,
    };
  }, [studyLogs, wrongNotes, todayKey]);

  // Daily bar chart data
  const dailySeries = useMemo(() => {
    const arr: Array<{ dateKey: string; label: string; minutes: number; blanks: number }> = [];
    for (let i = chartDays - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = getLocalDateKey(d);
      const dayLogs = studyLogs.filter((l) => l.dateKey === key);
      const sec = dayLogs.reduce((acc, l) => acc + l.durationSeconds, 0);
      const blanks = dayLogs.reduce((acc, l) => acc + l.totalBlanks, 0);
      arr.push({
        dateKey: key,
        label: `${d.getMonth() + 1}/${d.getDate()}`,
        minutes: Math.round(sec / 60),
        blanks,
      });
    }
    return arr;
  }, [studyLogs, chartDays]);

  const maxMinutes = Math.max(goalMinutes, ...dailySeries.map((d) => d.minutes), 10);

  // Accuracy trend across last 10 scored attempts
  const accuracyPoints = useMemo(() => {
    const scored = studyLogs
      .filter((l) => l.mode !== 'memorize')
      .slice(0, 10)
      .reverse();
    return scored.map((l, idx) => ({
      idx,
      label: l.testTitle.slice(0, 10),
      accuracy: l.accuracy,
      dateKey: l.dateKey,
    }));
  }, [studyLogs]);

  // 28-day routine consistency grid
  const heatmapDays = useMemo(() => {
    const map = new Map<string, number>();
    studyLogs.forEach((l) => {
      map.set(l.dateKey, (map.get(l.dateKey) || 0) + l.durationSeconds);
    });
    const list: Array<{ dateKey: string; minutes: number }> = [];
    for (let i = 27; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = getLocalDateKey(d);
      list.push({ dateKey: key, minutes: Math.round((map.get(key) || 0) / 60) });
    }
    return list;
  }, [studyLogs]);

  const minutePct = Math.min(100, Math.round((metrics.todayMinutes / goalMinutes) * 100));
  const blankPct = Math.min(100, Math.round((metrics.todayBlanks / goalBlanks) * 100));

  const missionSummary = useMemo(() => {
    const createTxs = coinTransactions.filter((t) => t.missionKey === 'create_test');
    const receiveTxs = coinTransactions.filter((t) => t.missionKey === 'receive_qna_answer');
    const answerTxs = coinTransactions.filter((t) => t.missionKey === 'answer_qna');
    const studyTxs = coinTransactions.filter((t) => t.missionKey === 'complete_study');

    const createToday = createTxs.some((t) => getTxDateKey(t) === todayKey);
    const receiveToday = receiveTxs.some((t) => getTxDateKey(t) === todayKey);
    const answerToday = answerTxs.some((t) => getTxDateKey(t) === todayKey);
    const studyToday = studyTxs.some((t) => getTxDateKey(t) === todayKey);

    const todayCompletedCount =
      Number(createToday) + Number(receiveToday) + Number(answerToday) + Number(studyToday);

    const unclaimedAnsweredQuestion = receiveToday
      ? undefined
      : qnaQuestions.find((q) => {
          if (q.ownerId !== currentUserId) return false;
          const hasExternalReply = qnaAnswers.some(
            (a) => a.questionId === q.id && (a.ownerId !== currentUserId || a.isAdminReply)
          );
          if (!hasExternalReply) return false;
          return !receiveTxs.some((t) => t.refId === q.id);
        });

    return {
      createCount: createTxs.length,
      receiveCount: receiveTxs.length,
      answerCount: answerTxs.length,
      studyCount: studyTxs.length,
      createToday,
      receiveToday,
      answerToday,
      studyToday,
      todayCompletedCount,
      unclaimedAnsweredQuestion,
    };
  }, [coinTransactions, qnaQuestions, qnaAnswers, currentUserId, todayKey]);

  const currentCoins = userAccount?.coins ?? 0;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Top Row: Greeting & Quick CTA */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            학습 루틴 &amp; 진행 상황 대시보드
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            오늘 공부한 시간과 성취도를 확인하고 미션으로 코인을 모아보세요.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={onOpenTutorial}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 px-3.5 py-2.5 text-sm font-medium transition-colors min-h-[44px] whitespace-nowrap"
          >
            <HelpCircle className="w-4 h-4 text-slate-500" />
            사용 가이드
          </button>

          <button
            type="button"
            onClick={onGoQna}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 px-4 py-2.5 text-sm font-semibold transition-colors min-h-[44px] whitespace-nowrap"
          >
            <MessageSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            질문 · 답변
          </button>

          <button
            type="button"
            onClick={onGoCreate}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 text-sm font-semibold transition-colors min-h-[44px] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            빈칸 만들기
          </button>
        </div>
      </div>

      {/* 4-Column KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            오늘 학습 시간
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold font-mono-nums text-slate-900 dark:text-slate-100">
              {metrics.todayMinutes}분
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-nums">
              / {goalMinutes}분 ({minutePct}%)
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-2">
            <div
              className="h-full bg-blue-600 rounded-full transition-all"
              style={{ width: `${minutePct}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            오늘 푼 빈칸 수
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold font-mono-nums text-slate-900 dark:text-slate-100">
              {metrics.todayBlanks}개
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-nums">
              / {goalBlanks}개 ({blankPct}%)
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-2">
            <div
              className="h-full bg-emerald-600 rounded-full transition-all"
              style={{ width: `${blankPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            평균 테스트 정답률
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold font-mono-nums text-slate-900 dark:text-slate-100">
              {metrics.avgAccuracy}%
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              오답 대기 {metrics.activeWrongCount}개
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 pt-1 tabular-nums">
            최근 7일 누적 {metrics.totalMinutes7d}분
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            연속 학습 루틴
          </span>
          <div className="flex items-center gap-2">
            <Flame className="w-6 h-6 text-amber-500 shrink-0" />
            <span className="text-2xl sm:text-3xl font-bold font-mono-nums text-slate-900 dark:text-slate-100">
              {profile?.streakDays || 0}일째
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setGoalMinInput(goalMinutes);
              setGoalBlanksInput(goalBlanks);
              setEditingGoal((v) => !v);
            }}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline pt-1"
          >
            일일 목표 직접 설정
          </button>
        </div>
      </div>

      {/* XP Level, SP Tier & Quick Arena/Events Strip */}
      {(() => {
        const lvl = calculateLevelProgress(myLearnerProfile?.xp || 0);
        const tier = calculateTierProgress(myLearnerProfile?.sp || 0);
        return (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  경험치 레벨 (XP)
                </span>
                <span className="text-base font-bold font-mono-nums text-indigo-600 dark:text-indigo-400">
                  Lv.{lvl.level}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-indigo-600 dark:bg-indigo-500 rounded-full transition-all"
                  style={{ width: `${lvl.progressPercent}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono-nums">
                <span>{lvl.xp.toLocaleString()} XP</span>
                <span>
                  다음 레벨까지 {(lvl.nextLevelRequiredXp - lvl.currentLevelXp).toLocaleString()} XP
                </span>
              </div>
            </div>

            <div className={`rounded-2xl border p-4 sm:p-5 space-y-2 ${tier.definition.surfaceClass}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Award className={`w-3.5 h-3.5 ${tier.definition.textClass}`} />
                  Study Point 등급 (SP)
                </span>
                <span className={`text-base font-bold ${tier.definition.textClass}`}>
                  {tier.definition.label}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${tier.definition.accentBarClass}`}
                  style={{ width: `${tier.progressPercent}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 font-mono-nums">
                <span>{tier.sp.toLocaleString()} SP</span>
                <span>
                  {tier.nextTier
                    ? `${tier.nextTier.label}까지 ${tier.spNeededForNext.toLocaleString()} SP`
                    : '최고 등급 달성'}
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  대결 · 랭킹 · 이벤트
                </span>
                <span className="font-mono-nums text-slate-500 dark:text-slate-400">
                  대결 {myLearnerProfile?.battleWins || 0}승 {myLearnerProfile?.battleLosses || 0}패
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {onGoArena && (
                  <button
                    type="button"
                    onClick={onGoArena}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-950/60 px-3 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer"
                  >
                    <Swords className="w-3.5 h-3.5 shrink-0" />
                    <span>대결·랭킹</span>
                    {openBattlesCount > 0 && (
                      <span className="font-mono-nums">({openBattlesCount})</span>
                    )}
                  </button>
                )}
                {onGoEvents && (
                  <button
                    type="button"
                    onClick={onGoEvents}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <Megaphone className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>이벤트</span>
                    {activeEventsCount > 0 && (
                      <span className="font-mono-nums text-amber-600 dark:text-amber-400">
                        ({activeEventsCount})
                      </span>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {editingGoal && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-end gap-4">
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-500">하루 목표 공부 시간 (분)</label>
            <input
              type="number"
              min={5}
              max={600}
              value={goalMinInput}
              onChange={(e) => setGoalMinInput(Number(e.target.value))}
              className="w-36 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono-nums"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-500">하루 목표 빈칸 수 (개)</label>
            <input
              type="number"
              min={1}
              max={500}
              value={goalBlanksInput}
              onChange={(e) => setGoalBlanksInput(Number(e.target.value))}
              className="w-36 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono-nums"
            />
          </div>
          <button
            type="button"
            onClick={async () => {
              await onUpdateGoals(goalMinInput, goalBlanksInput);
              setEditingGoal(false);
            }}
            className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-sm font-semibold min-h-[40px]"
          >
            목표 저장
          </button>
        </div>
      )}

      {/* Main Split: Charts + Personalized AI Coach */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 cols: Progress Graphs */}
        <div className="lg:col-span-7 space-y-6">
          {/* Study Time Bar Chart */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  일별 학습 시간 추이 (분)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  점선은 일일 목표({goalMinutes}분) 기준선입니다.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setChartDays(7)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                    chartDays === 7
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  7일
                </button>
                <button
                  type="button"
                  onClick={() => setChartDays(14)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                    chartDays === 14
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  14일
                </button>
              </div>
            </div>

            <div className="relative h-52 pt-4">
              {/* Target Goal Horizontal Line */}
              <div
                className="absolute left-0 right-0 border-t border-dashed border-blue-400/70 pointer-events-none"
                style={{
                  bottom: `${Math.min(92, (goalMinutes / maxMinutes) * 80 + 14)}%`,
                }}
              />

              <div className="h-full flex items-end justify-between gap-1.5 sm:gap-2.5">
                {dailySeries.map((day, idx) => {
                  const barHeightPct = Math.max(4, Math.round((day.minutes / maxMinutes) * 80));
                  const reached = day.minutes >= goalMinutes;
                  return (
                    <div
                      key={day.dateKey}
                      onMouseEnter={() => setHoveredDayIdx(idx)}
                      onMouseLeave={() => setHoveredDayIdx(null)}
                      className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 relative group"
                    >
                      {hoveredDayIdx === idx && (
                        <div className="absolute -top-2 z-10 whitespace-nowrap rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-2.5 py-1 text-[11px] font-mono-nums shadow-md">
                          {day.label}: {day.minutes}분 · {day.blanks}빈칸
                        </div>
                      )}
                      <span className="text-[10px] font-mono-nums text-slate-500 dark:text-slate-400">
                        {day.minutes > 0 ? `${day.minutes}` : ''}
                      </span>
                      <div
                        className={`w-full max-w-[34px] rounded-t-lg transition-all ${
                          reached
                            ? 'bg-blue-600 dark:bg-blue-500'
                            : day.minutes > 0
                            ? 'bg-blue-300 dark:bg-blue-800'
                            : 'bg-slate-100 dark:bg-slate-800'
                        }`}
                        style={{ height: `${barHeightPct}%` }}
                      />
                      <span className="text-[10px] font-mono-nums text-slate-500 dark:text-slate-400">
                        {day.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Accuracy Trend SVG Line Chart & 28-Day Streak Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                최근 테스트 성취도 변화
              </h3>
              {accuracyPoints.length < 2 ? (
                <div className="h-32 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 text-center">
                  테스트 모드를 2회 이상 완료하면 성취도 그래프가 표시됩니다.
                </div>
              ) : (
                <svg viewBox="0 0 280 120" className="w-full h-32 overflow-visible">
                  {[25, 50, 75, 100].map((v) => {
                    const y = 100 - v * 0.85;
                    return (
                      <g key={v}>
                        <line
                          x1="24"
                          y1={y}
                          x2="270"
                          y2={y}
                          stroke="currentColor"
                          className="text-slate-100 dark:text-slate-800"
                          strokeWidth="1"
                        />
                        <text
                          x="0"
                          y={y + 3}
                          className="fill-slate-400 text-[9px] font-mono-nums"
                        >
                          {v}
                        </text>
                      </g>
                    );
                  })}
                  <polyline
                    fill="none"
                    stroke="#2563EB"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={accuracyPoints
                      .map((pt, i) => {
                        const x =
                          28 + (i / Math.max(1, accuracyPoints.length - 1)) * 236;
                        const y = 100 - pt.accuracy * 0.85;
                        return `${x},${y}`;
                      })
                      .join(' ')}
                  />
                  {accuracyPoints.map((pt, i) => {
                    const x =
                      28 + (i / Math.max(1, accuracyPoints.length - 1)) * 236;
                    const y = 100 - pt.accuracy * 0.85;
                    return (
                      <circle
                        key={pt.idx}
                        cx={x}
                        cy={y}
                        r="3.5"
                        className="fill-blue-600 stroke-white dark:stroke-slate-900"
                        strokeWidth="1.5"
                      >
                        <title>{`${pt.label}: ${pt.accuracy}%`}</title>
                      </circle>
                    );
                  })}
                </svg>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  최근 28일 학습 잔디
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">4주 루틴</span>
              </div>
              <div className="grid grid-cols-7 gap-1.5 pt-1">
                {heatmapDays.map((d) => {
                  let tone = 'bg-slate-100 dark:bg-slate-800';
                  if (d.minutes >= goalMinutes) tone = 'bg-blue-600 dark:bg-blue-500';
                  else if (d.minutes >= 10) tone = 'bg-blue-400 dark:bg-blue-700';
                  else if (d.minutes > 0) tone = 'bg-blue-200 dark:bg-blue-900';
                  return (
                    <div
                      key={d.dateKey}
                      title={`${d.dateKey}: ${d.minutes}분 학습`}
                      className={`aspect-square rounded-md ${tone}`}
                    />
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                진할수록 목표 시간에 근접한 날입니다.
              </p>
            </div>
          </div>

          {/* Subject Mastery Breakdown */}
          {metrics.subjectBreakdown.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                과목별 성취 현황
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {metrics.subjectBreakdown.map((item) => (
                  <div
                    key={item.subject}
                    className="py-2.5 flex items-center justify-between gap-4 text-sm"
                  >
                    <div>
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {item.subject}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 ml-2 tabular-nums">
                        {item.sessions}회 · {item.minutes}분
                      </span>
                    </div>
                    <div className="flex items-center gap-3 w-40">
                      <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-blue-600 rounded-full"
                          style={{ width: `${item.avgAccuracy}%` }}
                        />
                      </div>
                      <span className="text-xs font-mono-nums font-semibold w-9 text-right">
                        {item.avgAccuracy}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right 5 cols: Mission & Coin Status */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    미션 · 코인 현황
                  </h2>
                  <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                    오늘 {missionSummary.todayCompletedCount} / 4 완료
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  AI 빈칸 테스트 1회 출제 = 10코인 · 미션당 하루 1회 +5코인 적립 (최대 20코인/일)
                </p>
              </div>
              <Coins className="w-5 h-5 text-amber-500 shrink-0" />
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-4 flex items-center justify-between gap-3">
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">보유 코인</span>
                <span className="text-2xl font-bold font-mono-nums text-slate-900 dark:text-slate-100">
                  {isAdmin ? '무제한 (관리자)' : `${currentCoins} 코인`}
                </span>
              </div>
              <button
                type="button"
                onClick={onGoCreate}
                className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 text-xs font-semibold whitespace-nowrap min-h-[38px]"
              >
                {isAdmin || currentCoins >= 10 ? 'AI 출제하기' : '만들기 이동'}
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              <div className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    {missionSummary.createToday && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    빈칸 테스트 만들기
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    {missionSummary.createToday
                      ? `오늘 완료 (+5코인 적립됨 · 누적 ${missionSummary.createCount}회)`
                      : `+5코인 · 오늘 0/1 (누적 ${missionSummary.createCount}회)`}
                  </p>
                </div>
                {missionSummary.createToday ? (
                  <span className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0 whitespace-nowrap">
                    오늘 완료
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={onGoCreate}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 shrink-0 whitespace-nowrap"
                  >
                    만들기
                  </button>
                )}
              </div>

              <div className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    {missionSummary.receiveToday && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    질문하고 답변받기
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    {missionSummary.receiveToday
                      ? `오늘 완료 (+5코인 적립됨 · 누적 ${missionSummary.receiveCount}회)`
                      : `+5코인 · 오늘 0/1 (누적 ${missionSummary.receiveCount}회)`}
                  </p>
                </div>
                {missionSummary.receiveToday ? (
                  <span className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0 whitespace-nowrap">
                    오늘 완료
                  </span>
                ) : missionSummary.unclaimedAnsweredQuestion && onClaimQnaReward ? (
                  <button
                    type="button"
                    disabled={claimingQId === missionSummary.unclaimedAnsweredQuestion.id}
                    onClick={async () => {
                      const qid = missionSummary.unclaimedAnsweredQuestion?.id;
                      if (!qid) return;
                      setClaimingQId(qid);
                      try {
                        await onClaimQnaReward(qid);
                      } finally {
                        setClaimingQId(null);
                      }
                    }}
                    className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3 py-1.5 text-xs font-semibold shrink-0 whitespace-nowrap"
                  >
                    보상 받기 (+5)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onGoQna}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 shrink-0 whitespace-nowrap"
                  >
                    질문하기
                  </button>
                )}
              </div>

              <div className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    {missionSummary.answerToday && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    다른 사람 질문에 답변하기
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    {missionSummary.answerToday
                      ? `오늘 완료 (+5코인 적립됨 · 누적 ${missionSummary.answerCount}회)`
                      : `+5코인 · 오늘 0/1 (누적 ${missionSummary.answerCount}회)`}
                  </p>
                </div>
                {missionSummary.answerToday ? (
                  <span className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0 whitespace-nowrap">
                    오늘 완료
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={onGoQna}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 shrink-0 whitespace-nowrap"
                  >
                    답변하기
                  </button>
                )}
              </div>

              <div className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    {missionSummary.studyToday && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    테스트 · 오답 복습 완료하기
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    {missionSummary.studyToday
                      ? `오늘 완료 (+5코인 적립됨 · 누적 ${missionSummary.studyCount}회)`
                      : `+5코인 · 오늘 0/1 (누적 ${missionSummary.studyCount}회)`}
                  </p>
                </div>
                {missionSummary.studyToday ? (
                  <span className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0 whitespace-nowrap">
                    오늘 완료
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={onGoWrongNotes}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 shrink-0 whitespace-nowrap"
                  >
                    복습하기
                  </button>
                )}
              </div>
            </div>

            {coinTransactions.length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  최근 코인 내역
                </h3>
                <div className="space-y-1.5">
                  {coinTransactions.slice(0, 4).map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300"
                    >
                      <span className="truncate">{tx.description}</span>
                      <span
                        className={`font-mono-nums font-semibold shrink-0 ${
                          tx.amount >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {tx.amount > 0 ? `+${tx.amount}` : tx.amount}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Quick Resume Recent Tests */}
          {tests.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                최근 테스트 바로 이어하기
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {tests.slice(0, 3).map((t) => (
                  <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {t.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {t.subject} · 빈칸 {t.totalBlanks}개 · 최고 {t.bestScore}%
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onStartStudy(t, 'memorize')}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 shrink-0"
                    >
                      학습
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
