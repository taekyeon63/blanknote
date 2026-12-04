import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  HelpCircle,
  Plus,
  Search,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  BlankTest,
  FriendBattle,
  FriendConnection,
  LearnerProfile,
} from '../types';
import { getChosungHint, isAnswerMatch } from '../utils/koreanNormalize';
import {
  STUDY_TIERS,
  buildFriendCode,
  calculateLevelProgress,
  calculateTierProgress,
  computeBattleReward,
} from '../utils/progression';

interface ArenaViewProps {
  currentUserId: string;
  currentUserName: string;
  myTests: BlankTest[];
  myLearnerProfile: LearnerProfile | null;
  leaderboardProfiles: LearnerProfile[];
  friends: FriendConnection[];
  battles: FriendBattle[];
  onGoCreateTest: () => void;
  onAddFriendByCode: (codeOrUid: string) => Promise<LearnerProfile>;
  onRemoveFriend: (friendUid: string) => Promise<void>;
  onCreateBattle: (params: {
    test: BlankTest;
    questionCount: number;
    isPublic: boolean;
    targetFriendId?: string;
  }) => Promise<FriendBattle>;
  onJoinBattle: (battleId: string) => Promise<FriendBattle>;
  onJoinBattleByCode: (inviteCode: string) => Promise<FriendBattle>;
  onSubmitBattleResult: (params: {
    battleId: string;
    score: number;
    correctCount: number;
    durationSeconds: number;
  }) => Promise<FriendBattle>;
  onClaimBattleReward: (battle: FriendBattle) => Promise<void>;
  onCancelBattle: (battleId: string) => Promise<void>;
}

type ArenaTab = 'battle' | 'leaderboard' | 'friends';
type LeaderboardSort = 'sp' | 'xp' | 'wins' | 'blanks';

const CIRCLED_NUMS = ['①', '②', '③', '④', '⑤'];

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const ArenaView: React.FC<ArenaViewProps> = ({
  currentUserId,
  currentUserName,
  myTests,
  myLearnerProfile,
  leaderboardProfiles,
  friends,
  battles,
  onGoCreateTest,
  onAddFriendByCode,
  onRemoveFriend,
  onCreateBattle,
  onJoinBattle,
  onJoinBattleByCode,
  onSubmitBattleResult,
  onClaimBattleReward,
  onCancelBattle,
}) => {
  const [activeTab, setActiveTab] = useState<ArenaTab>('battle');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Battle creation state
  const [selectedTestId, setSelectedTestId] = useState<string>(myTests[0]?.id || '');
  const [questionCount, setQuestionCount] = useState<number>(5);
  const [targetFriendUid, setTargetFriendUid] = useState<string>('');
  const [creatingBattle, setCreatingBattle] = useState(false);
  const [battleFeedback, setBattleFeedback] = useState<string | null>(null);
  const [battleError, setBattleError] = useState<string | null>(null);

  // Join by code state
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [joiningBattle, setJoiningBattle] = useState(false);

  // Active battle match player state
  const [activeBattleId, setActiveBattleId] = useState<string | null>(null);
  const [battleAnswers, setBattleAnswers] = useState<Record<string, string>>({});
  const [showChosungHint, setShowChosungHint] = useState(false);
  const [battleStartedAt, setBattleStartedAt] = useState<number>(Date.now());
  const [elapsedSec, setElapsedSec] = useState(0);
  const [submittingResult, setSubmittingResult] = useState(false);
  const [claimingBattleId, setClaimingBattleId] = useState<string | null>(null);

  // Leaderboard state
  const [leaderboardScope, setLeaderboardScope] = useState<'all' | 'friends'>('all');
  const [leaderboardSort, setLeaderboardSort] = useState<LeaderboardSort>('sp');
  const [leaderboardSearch, setLeaderboardSearch] = useState('');

  // Friends state
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [addingFriend, setAddingFriend] = useState(false);
  const [friendFeedback, setFriendFeedback] = useState<string | null>(null);
  const [friendError, setFriendError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedTestId && myTests.length > 0) {
      setSelectedTestId(myTests[0].id);
    }
  }, [myTests, selectedTestId]);

  const myXp = myLearnerProfile?.xp || 0;
  const mySp = myLearnerProfile?.sp || 0;
  const levelInfo = calculateLevelProgress(myXp);
  const tierInfo = calculateTierProgress(mySp);
  const myFriendCode = myLearnerProfile?.friendCode || buildFriendCode(currentUserId);

  const activeBattle = useMemo(
    () => (activeBattleId ? battles.find((b) => b.id === activeBattleId) || null : null),
    [activeBattleId, battles]
  );

  // Timer when solving an active battle
  const needsToSolveActiveBattle = useMemo(() => {
    if (!activeBattle) return false;
    if (activeBattle.creatorId === currentUserId) return !activeBattle.creatorSubmitted;
    if (activeBattle.opponentId === currentUserId) return !activeBattle.opponentSubmitted;
    return false;
  }, [activeBattle, currentUserId]);

  useEffect(() => {
    if (!activeBattle || !needsToSolveActiveBattle) return;
    const timer = window.setInterval(() => {
      setElapsedSec(Math.max(1, Math.floor((Date.now() - battleStartedAt) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeBattle, needsToSolveActiveBattle, battleStartedAt]);

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const openBattlePlay = (battle: FriendBattle) => {
    setActiveBattleId(battle.id);
    setBattleAnswers({});
    setBattleStartedAt(Date.now());
    setElapsedSec(0);
    setBattleError(null);
  };

  const handleCreateBattle = async (e: React.FormEvent) => {
    e.preventDefault();
    setBattleError(null);
    setBattleFeedback(null);
    const chosenTest = myTests.find((t) => t.id === selectedTestId);
    if (!chosenTest) {
      setBattleError('대결에 사용할 테스트를 선택해 주세요.');
      return;
    }

    setCreatingBattle(true);
    try {
      const created = await onCreateBattle({
        test: chosenTest,
        questionCount,
        isPublic: targetFriendUid === '',
        targetFriendId: targetFriendUid || undefined,
      });
      setBattleFeedback(
        `대결방이 생성되었습니다 (초대 코드: ${created.inviteCode}). 지금 바로 내 풀이를 먼저 완료할 수 있습니다.`
      );
      openBattlePlay(created);
    } catch (err) {
      setBattleError(err instanceof Error ? err.message : '대결방 생성에 실패했습니다.');
    } finally {
      setCreatingBattle(false);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBattleError(null);
    setBattleFeedback(null);
    if (!inviteCodeInput.trim()) {
      setBattleError('6자리 초대 코드를 입력해 주세요.');
      return;
    }
    setJoiningBattle(true);
    try {
      const joined = await onJoinBattleByCode(inviteCodeInput);
      setInviteCodeInput('');
      openBattlePlay(joined);
    } catch (err) {
      setBattleError(err instanceof Error ? err.message : '초대 코드 입장에 실패했습니다.');
    } finally {
      setJoiningBattle(false);
    }
  };

  const handleAcceptChallenge = async (battle: FriendBattle) => {
    setBattleError(null);
    setBattleFeedback(null);
    try {
      const joined = await onJoinBattle(battle.id);
      openBattlePlay(joined);
    } catch (err) {
      setBattleError(err instanceof Error ? err.message : '대결 참여에 실패했습니다.');
    }
  };

  const handleSubmitBattle = async () => {
    if (!activeBattle) return;
    let total = 0;
    let correct = 0;

    activeBattle.items.forEach((item) => {
      const isExam = Boolean(item.questionType && item.questionType !== 'blank');
      item.blanks.forEach((b) => {
        total += 1;
        const key = `${item.id}_${b.index}`;
        const userAns = battleAnswers[key] || '';
        const matched =
          isExam && (item.questionType === 'multiple_choice' || item.questionType === 'ox')
            ? userAns.trim() === b.answer.trim()
            : isAnswerMatch(userAns, b.answer);
        if (matched) correct += 1;
      });
    });

    const score = total > 0 ? Math.round((correct / total) * 100) : 0;
    const duration = Math.max(1, Math.floor((Date.now() - battleStartedAt) / 1000));

    setSubmittingResult(true);
    setBattleError(null);
    try {
      await onSubmitBattleResult({
        battleId: activeBattle.id,
        score,
        correctCount: correct,
        durationSeconds: duration,
      });
      setBattleFeedback(
        `제출 완료 (${score}점 · ${correct}/${total}개 · ${formatDuration(duration)}).`
      );
    } catch (err) {
      setBattleError(err instanceof Error ? err.message : '대결 결과 제출에 실패했습니다.');
    } finally {
      setSubmittingResult(false);
    }
  };

  const handleClaimReward = async (battle: FriendBattle) => {
    setClaimingBattleId(battle.id);
    setBattleError(null);
    try {
      await onClaimBattleReward(battle);
    } catch (err) {
      setBattleError(err instanceof Error ? err.message : '보상 수령에 실패했습니다.');
    } finally {
      setClaimingBattleId(null);
    }
  };

  const handleAddFriend = async (e?: React.FormEvent, directCode?: string) => {
    if (e) e.preventDefault();
    setFriendError(null);
    setFriendFeedback(null);
    const input = (directCode ?? friendCodeInput).trim();
    if (!input) {
      setFriendError('친구의 코드 또는 UID를 입력해 주세요.');
      return;
    }
    setAddingFriend(true);
    try {
      const added = await onAddFriendByCode(input);
      if (!directCode) setFriendCodeInput('');
      setFriendFeedback(`${added.displayName}님을 친구로 추가했습니다.`);
    } catch (err) {
      setFriendError(err instanceof Error ? err.message : '친구 추가에 실패했습니다.');
    } finally {
      setAddingFriend(false);
    }
  };

  const friendUidSet = useMemo(() => new Set(friends.map((f) => f.friendUid)), [friends]);

  const effectiveLeaderboardProfiles = useMemo(() => {
    const byId = new Map<string, LearnerProfile>();
    leaderboardProfiles.forEach((p) => {
      if (p.visibility === 'public') {
        byId.set(p.ownerId, p);
      }
    });
    if (myLearnerProfile && myLearnerProfile.visibility === 'public' && !byId.has(myLearnerProfile.ownerId)) {
      byId.set(myLearnerProfile.ownerId, myLearnerProfile);
    }
    return Array.from(byId.values());
  }, [leaderboardProfiles, myLearnerProfile]);

  const profileMap = useMemo(() => {
    const map = new Map<string, LearnerProfile>();
    effectiveLeaderboardProfiles.forEach((p) => map.set(p.ownerId, p));
    return map;
  }, [effectiveLeaderboardProfiles]);

  const compareLeaderboardEntries = (a: LearnerProfile, b: LearnerProfile): number => {
    const aSp = Number(a.sp || 0);
    const bSp = Number(b.sp || 0);
    const aXp = Number(a.xp || 0);
    const bXp = Number(b.xp || 0);
    const aWins = Number(a.battleWins || 0);
    const bWins = Number(b.battleWins || 0);
    const aBlanks = Number(a.totalStudiedBlanks || 0);
    const bBlanks = Number(b.totalStudiedBlanks || 0);

    if (leaderboardSort === 'sp') {
      if (bSp !== aSp) return bSp - aSp;
      if (bXp !== aXp) return bXp - aXp;
    } else if (leaderboardSort === 'xp') {
      if (bXp !== aXp) return bXp - aXp;
      if (bSp !== aSp) return bSp - aSp;
    } else if (leaderboardSort === 'wins') {
      if (bWins !== aWins) return bWins - aWins;
      if (bSp !== aSp) return bSp - aSp;
    } else {
      if (bBlanks !== aBlanks) {
        return bBlanks - aBlanks;
      }
      if (bSp !== aSp) return bSp - aSp;
    }
    const nameOrder = (a.displayName || '').localeCompare(b.displayName || '', 'ko');
    if (nameOrder !== 0) return nameOrder;
    return a.ownerId.localeCompare(b.ownerId);
  };

  const allSortedLeaderboard = useMemo(
    () => [...effectiveLeaderboardProfiles].sort(compareLeaderboardEntries),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveLeaderboardProfiles, leaderboardSort]
  );

  const sortedLeaderboard = useMemo(() => {
    const q = leaderboardSearch.trim().toLowerCase();
    return allSortedLeaderboard.filter((p) => {
      if (leaderboardScope === 'friends' && p.ownerId !== currentUserId && !friendUidSet.has(p.ownerId)) {
        return false;
      }
      if (!q) return true;
      return (
        (p.displayName || '').toLowerCase().includes(q) ||
        (p.friendCode || '').toLowerCase().includes(q)
      );
    });
  }, [allSortedLeaderboard, leaderboardScope, leaderboardSearch, currentUserId, friendUidSet]);

  const myRankIndex = useMemo(
    () => allSortedLeaderboard.findIndex((p) => p.ownerId === currentUserId),
    [allSortedLeaderboard, currentUserId]
  );

  // Split battles cleanly for user
  const myBattles = useMemo(
    () =>
      battles.filter(
        (b) => b.creatorId === currentUserId || b.opponentId === currentUserId
      ),
    [battles, currentUserId]
  );

  const openChallengeBattles = useMemo(
    () =>
      battles.filter(
        (b) =>
          b.status === 'waiting' &&
          b.opponentId === '' &&
          b.creatorId !== currentUserId &&
          (b.targetFriendId === '' || b.targetFriendId === currentUserId)
      ),
    [battles, currentUserId]
  );

  const unclaimedCompletedCount = useMemo(
    () =>
      myBattles.filter((b) => {
        if (b.status !== 'completed') return false;
        if (b.creatorId === currentUserId && !b.creatorRewardClaimed) return true;
        if (b.opponentId === currentUserId && !b.opponentRewardClaimed) return true;
        return false;
      }).length,
    [myBattles, currentUserId]
  );

  const renderBattleCard = (battle: FriendBattle) => {
    const isCreator = battle.creatorId === currentUserId;
    const isOpponent = battle.opponentId === currentUserId;
    const isParticipant = isCreator || isOpponent;
    const mySubmitted = isCreator ? battle.creatorSubmitted : battle.opponentSubmitted;
    const myRewardClaimed = isCreator ? battle.creatorRewardClaimed : battle.opponentRewardClaimed;
    const isDirectToMe = battle.targetFriendId === currentUserId;
    const canJoin =
      !isParticipant &&
      battle.status === 'waiting' &&
      battle.opponentId === '' &&
      (battle.targetFriendId === '' || isDirectToMe);

    const outcome: 'win' | 'draw' | 'loss' | null =
      battle.status !== 'completed'
        ? null
        : battle.winnerId === 'draw'
          ? 'draw'
          : battle.winnerId === currentUserId
            ? 'win'
            : 'loss';

    return (
      <div
        key={battle.id}
        className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-3"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
              <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                {battle.subject}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-nums">{battle.questionCount}문항</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-nums">코드 {battle.inviteCode}</span>
              {isDirectToMe && battle.status === 'waiting' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-amber-600 dark:text-amber-400">
                    친구 지정 도전장
                  </span>
                </>
              )}
            </div>
            <h3 className="mt-1 text-base font-bold text-stone-900 dark:text-stone-100">
              {battle.testTitle}
            </h3>
          </div>

          <span
            className={`text-xs font-semibold ${
              battle.status === 'completed'
                ? outcome === 'win'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : outcome === 'draw'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-stone-500 dark:text-stone-400'
                : battle.status === 'in_progress'
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-teal-600 dark:text-teal-400'
            }`}
          >
            {battle.status === 'completed'
              ? outcome === 'win'
                ? '승리'
                : outcome === 'draw'
                  ? '무승부'
                  : '아쉬운 패배'
              : battle.status === 'in_progress'
                ? '대결 진행 중'
                : '도전자 대기 중'}
          </span>
        </div>

        {/* Players VS Row */}
        <div className="grid grid-cols-2 gap-3 rounded-lg bg-stone-50 dark:bg-stone-950/70 border border-stone-200/80 dark:border-stone-800 p-3 text-xs">
          <div>
            <p className="font-semibold text-stone-800 dark:text-stone-100 truncate">
              {battle.creatorName} {battle.creatorId === currentUserId ? '(나)' : ''}
            </p>
            <p className="mt-0.5 text-stone-500 dark:text-stone-400 font-mono-nums">
              Lv.{battle.creatorLevel} ·{' '}
              {battle.creatorSubmitted
                ? `${battle.creatorScore}점 (${formatDuration(battle.creatorDurationSec)})`
                : '풀이 대기'}
            </p>
          </div>
          <div className="text-right">
            <p className="font-semibold text-stone-800 dark:text-stone-100 truncate">
              {battle.opponentId
                ? `${battle.opponentName} ${battle.opponentId === currentUserId ? '(나)' : ''}`
                : battle.targetFriendId
                  ? '지정 친구 대기'
                  : '상대 모집 중'}
            </p>
            <p className="mt-0.5 text-stone-500 dark:text-stone-400 font-mono-nums">
              {battle.opponentId
                ? `Lv.${battle.opponentLevel} · ${
                    battle.opponentSubmitted
                      ? `${battle.opponentScore}점 (${formatDuration(battle.opponentDurationSec)})`
                      : '풀이 대기'
                  }`
                : '초대 코드로 입장 가능'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => void copyText(battle.inviteCode, `bat_${battle.id}`)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
          >
            {copiedKey === `bat_${battle.id}` ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                코드 복사됨
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                초대 코드 복사
              </>
            )}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {canJoin && (
              <button
                type="button"
                onClick={() => void handleAcceptChallenge(battle)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Swords className="w-3.5 h-3.5" />
                대결 수락하기
              </button>
            )}

            {isParticipant && !mySubmitted && battle.status !== 'completed' && (
              <button
                type="button"
                onClick={() => openBattlePlay(battle)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Swords className="w-3.5 h-3.5" />
                지금 문제 풀기
              </button>
            )}

            {isParticipant && mySubmitted && battle.status !== 'completed' && (
              <button
                type="button"
                onClick={() => openBattlePlay(battle)}
                className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                현황 보기
              </button>
            )}

            {isCreator && battle.status === 'waiting' && battle.opponentId === '' && (
              <button
                type="button"
                onClick={() => void onCancelBattle(battle.id)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-stone-500 hover:text-rose-600 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                방 취소
              </button>
            )}

            {isParticipant && battle.status === 'completed' && !myRewardClaimed && outcome && (
              <button
                type="button"
                disabled={claimingBattleId === battle.id}
                onClick={() => void handleClaimReward(battle)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {claimingBattleId === battle.id
                  ? '지급 중...'
                  : `보상 받기 (+${computeBattleReward(outcome).xp} XP / +${computeBattleReward(outcome).sp} SP)`}
              </button>
            )}

            {isParticipant && battle.status === 'completed' && myRewardClaimed && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                보상 수령 완료
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header + Player Progression Card */}
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
              친구 대결 · 리더보드
            </h1>
            <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
              학습으로 XP 레벨을 올리고, SP(Study Point)를 모아 등급과 순위를 겨루세요.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 flex items-center gap-2 text-xs">
              <span className="text-stone-500 dark:text-stone-400">내 친구 코드</span>
              <span className="font-mono-nums font-bold text-stone-900 dark:text-stone-100">
                {myFriendCode}
              </span>
              <button
                type="button"
                onClick={() => void copyText(myFriendCode, 'my_code')}
                className="text-indigo-600 dark:text-indigo-400 hover:underline font-semibold cursor-pointer"
              >
                {copiedKey === 'my_code' ? '복사됨' : '복사'}
              </button>
            </div>
          </div>
        </div>

        {/* XP / SP / Battle Record 3-column metrics */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* XP Level Bar */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/60 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-stone-600 dark:text-stone-300">
                경험치 레벨 (XP)
              </span>
              <span className="text-base font-bold font-mono-nums text-indigo-600 dark:text-indigo-400">
                Lv.{levelInfo.level}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
              <div
                className="h-full bg-indigo-600 dark:bg-indigo-500 rounded-full transition-all"
                style={{ width: `${levelInfo.progressPercent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400 font-mono-nums">
              <span>누적 {levelInfo.xp.toLocaleString()} XP</span>
              <span>
                다음 레벨까지 {(levelInfo.nextLevelRequiredXp - levelInfo.currentLevelXp).toLocaleString()} XP
              </span>
            </div>
          </div>

          {/* SP Tier Bar */}
          <div className={`rounded-xl border p-4 space-y-2 ${tierInfo.definition.surfaceClass}`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Study Point 등급 (SP)
              </span>
              <span className={`text-base font-bold ${tierInfo.definition.textClass}`}>
                {tierInfo.definition.label}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-stone-200/80 dark:bg-stone-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${tierInfo.definition.accentBarClass}`}
                style={{ width: `${tierInfo.progressPercent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-stone-600 dark:text-stone-300 font-mono-nums">
              <span>{tierInfo.sp.toLocaleString()} SP</span>
              <span>
                {tierInfo.nextTier
                  ? `${tierInfo.nextTier.label}까지 ${tierInfo.spNeededForNext.toLocaleString()} SP`
                  : '최고 등급 달성'}
              </span>
            </div>
          </div>

          {/* Battle Record */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/60 p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-stone-600 dark:text-stone-300">
                친구 대결 전적
              </span>
              <Swords className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono-nums text-stone-900 dark:text-stone-100">
                {myLearnerProfile?.battleWins || 0}승 {myLearnerProfile?.battleLosses || 0}패
              </span>
              <span className="text-xs text-stone-500 dark:text-stone-400 font-mono-nums">
                총 {myLearnerProfile?.battlePlayed || 0}전
              </span>
            </div>
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
              등록된 친구 <span className="font-semibold font-mono-nums">{friends.length}명</span>
              {myRankIndex >= 0
                ? ` · 전체 회원 중 ${myRankIndex + 1}위 / ${allSortedLeaderboard.length}명`
                : ''}
            </p>
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-stone-200 dark:border-stone-800">
        {(
          [
            {
              id: 'battle',
              label: unclaimedCompletedCount > 0 ? `친구 대결 (${unclaimedCompletedCount})` : '친구 대결',
              Icon: Swords,
            },
            {
              id: 'leaderboard',
              label: `리더보드 랭킹 (${allSortedLeaderboard.length})`,
              Icon: Trophy,
            },
            { id: 'friends', label: `친구 · 등급 안내 (${friends.length})`, Icon: Users },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
                  : 'border-transparent text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: FRIEND BATTLE */}
      {activeTab === 'battle' && (
        <div className="space-y-6">
          {battleError && (
            <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
              {battleError}
            </div>
          )}
          {battleFeedback && (
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">
              {battleFeedback}
            </div>
          )}

          {/* Active Battle Match Player */}
          {activeBattle && (
            <section className="rounded-xl border-2 border-indigo-500/60 dark:border-indigo-500/50 bg-white dark:bg-stone-900 p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-200 dark:border-stone-800">
                <div>
                  <div className="flex items-center gap-2 text-xs text-indigo-600 dark:text-indigo-400 font-semibold">
                    <Swords className="w-4 h-4" />
                    <span>실시간 친구 대결</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-nums">초대 코드 {activeBattle.inviteCode}</span>
                  </div>
                  <h2 className="mt-1 text-lg sm:text-xl font-bold text-stone-900 dark:text-stone-100">
                    {activeBattle.testTitle}
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  {needsToSolveActiveBattle && (
                    <>
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-xs font-mono-nums text-stone-700 dark:text-stone-200">
                        <Clock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        {formatDuration(elapsedSec)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowChosungHint((v) => !v)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                          showChosungHint
                            ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                            : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300'
                        }`}
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                        초성힌트 {showChosungHint ? 'ON' : 'OFF'}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveBattleId(null)}
                    className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                  >
                    대결방 닫기
                  </button>
                </div>
              </div>

              {needsToSolveActiveBattle ? (
                <div className="space-y-4">
                  {activeBattle.items.map((item, idx) => {
                    const isExam = Boolean(item.questionType && item.questionType !== 'blank');
                    const firstBlank = item.blanks[0];

                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/60 p-4 space-y-3"
                      >
                        <p className="text-xs font-semibold text-stone-500 dark:text-stone-400 font-mono-nums">
                          문제 {idx + 1} / {activeBattle.items.length}
                        </p>

                        {item.passage && (
                          <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-3 text-sm text-stone-700 dark:text-stone-300 whitespace-pre-wrap">
                            {item.passage}
                          </div>
                        )}

                        {isExam && firstBlank ? (
                          <div className="space-y-3">
                            <p className="text-sm sm:text-base font-medium text-stone-900 dark:text-stone-100">
                              {item.textWithBlanks}
                            </p>
                            {item.questionType === 'ox' ? (
                              <div className="grid grid-cols-2 gap-2.5">
                                {['O', 'X'].map((choice) => {
                                  const key = `${item.id}_${firstBlank.index}`;
                                  const selected = battleAnswers[key] === choice;
                                  return (
                                    <button
                                      key={choice}
                                      type="button"
                                      onClick={() =>
                                        setBattleAnswers((prev) => ({ ...prev, [key]: choice }))
                                      }
                                      className={`py-2.5 rounded-lg border text-sm font-bold cursor-pointer ${
                                        selected
                                          ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                                          : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-100'
                                      }`}
                                    >
                                      {choice}
                                    </button>
                                  );
                                })}
                              </div>
                            ) : item.questionType === 'multiple_choice' && firstBlank.options.length > 0 ? (
                              <div className="space-y-2">
                                {firstBlank.options.map((opt, oIdx) => {
                                  const key = `${item.id}_${firstBlank.index}`;
                                  const selected = battleAnswers[key] === opt;
                                  return (
                                    <button
                                      key={`${key}_${oIdx}`}
                                      type="button"
                                      onClick={() =>
                                        setBattleAnswers((prev) => ({ ...prev, [key]: opt }))
                                      }
                                      className={`w-full text-left rounded-lg border px-3.5 py-2.5 text-sm flex items-start gap-2 cursor-pointer ${
                                        selected
                                          ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-semibold'
                                          : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-200'
                                      }`}
                                    >
                                      <span className="font-mono-nums shrink-0">
                                        {CIRCLED_NUMS[oIdx] || `${oIdx + 1}.`}
                                      </span>
                                      <span>{opt}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            ) : (
                              <input
                                type="text"
                                value={battleAnswers[`${item.id}_${firstBlank.index}`] || ''}
                                onChange={(e) =>
                                  setBattleAnswers((prev) => ({
                                    ...prev,
                                    [`${item.id}_${firstBlank.index}`]: e.target.value,
                                  }))
                                }
                                placeholder={
                                  showChosungHint
                                    ? `힌트: ${firstBlank.hint || getChosungHint(firstBlank.answer)}`
                                    : '정답 입력'
                                }
                                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2 text-sm text-stone-900 dark:text-stone-100"
                              />
                            )}
                          </div>
                        ) : (
                          <div className="text-sm sm:text-base leading-loose text-stone-900 dark:text-stone-100">
                            {item.textWithBlanks.split(/(\{\{\d+\}\})/g).map((part, pIdx) => {
                              const match = part.match(/^\{\{(\d+)\}\}$/);
                              if (!match) return <span key={pIdx}>{part}</span>;
                              const bIdx = Number(match[1]);
                              const blank = item.blanks.find((b) => b.index === bIdx);
                              if (!blank) return null;
                              const key = `${item.id}_${blank.index}`;
                              return (
                                <input
                                  key={pIdx}
                                  type="text"
                                  value={battleAnswers[key] || ''}
                                  onChange={(e) =>
                                    setBattleAnswers((prev) => ({ ...prev, [key]: e.target.value }))
                                  }
                                  placeholder={
                                    showChosungHint
                                      ? blank.hint || getChosungHint(blank.answer)
                                      : `${blank.answer.length}글자`
                                  }
                                  className="inline-block w-36 sm:w-44 mx-1 rounded-md border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-stone-900 px-2.5 py-1 text-sm font-medium text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      disabled={submittingResult}
                      onClick={() => void handleSubmitBattle()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      {submittingResult ? '채점 및 기록 중...' : '대결 답안 제출하기'}
                    </button>
                  </div>
                </div>
              ) : (
                /* Submitted / Result View inside Active Match */
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-stone-200 dark:border-stone-800 p-4">
                      <p className="text-xs text-stone-500 dark:text-stone-400">방장</p>
                      <p className="mt-1 text-base font-bold text-stone-900 dark:text-stone-100">
                        {activeBattle.creatorName}
                      </p>
                      <p className="mt-2 text-2xl font-bold font-mono-nums text-indigo-600 dark:text-indigo-400">
                        {activeBattle.creatorSubmitted ? `${activeBattle.creatorScore}점` : '진행 전'}
                      </p>
                      <p className="text-xs text-stone-500 dark:text-stone-400 font-mono-nums">
                        {activeBattle.creatorSubmitted
                          ? `정답 ${activeBattle.creatorCorrect}개 · ${formatDuration(activeBattle.creatorDurationSec)}`
                          : '풀이 대기 중'}
                      </p>
                    </div>

                    <div className="rounded-xl border border-stone-200 dark:border-stone-800 p-4">
                      <p className="text-xs text-stone-500 dark:text-stone-400">도전자</p>
                      <p className="mt-1 text-base font-bold text-stone-900 dark:text-stone-100">
                        {activeBattle.opponentId ? activeBattle.opponentName : '참가자 대기 중'}
                      </p>
                      <p className="mt-2 text-2xl font-bold font-mono-nums text-teal-600 dark:text-teal-400">
                        {activeBattle.opponentSubmitted ? `${activeBattle.opponentScore}점` : '진행 전'}
                      </p>
                      <p className="text-xs text-stone-500 dark:text-stone-400 font-mono-nums">
                        {activeBattle.opponentSubmitted
                          ? `정답 ${activeBattle.opponentCorrect}개 · ${formatDuration(activeBattle.opponentDurationSec)}`
                          : activeBattle.opponentId
                            ? '풀이 중...'
                            : `초대 코드 ${activeBattle.inviteCode} 공유`}
                      </p>
                    </div>
                  </div>

                  {activeBattle.status === 'completed' ? (
                    <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
                          {activeBattle.winnerId === 'draw'
                            ? '대결 결과: 무승부입니다!'
                            : activeBattle.winnerId === currentUserId
                              ? '축하합니다! 대결에서 승리했습니다.'
                              : '아쉽지만 다음 대결에서 승리해 보세요!'}
                        </p>
                        <p className="text-xs text-stone-600 dark:text-stone-300 mt-0.5">
                          동점일 경우 더 빠르게 제출한 학습자가 승리합니다.
                        </p>
                      </div>
                      {(() => {
                        const isCreator = activeBattle.creatorId === currentUserId;
                        const claimed = isCreator
                          ? activeBattle.creatorRewardClaimed
                          : activeBattle.opponentRewardClaimed;
                        const outcome: 'win' | 'draw' | 'loss' =
                          activeBattle.winnerId === 'draw'
                            ? 'draw'
                            : activeBattle.winnerId === currentUserId
                              ? 'win'
                              : 'loss';
                        if (claimed) {
                          return (
                            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                              보상 수령 완료
                            </span>
                          );
                        }
                        const reward = computeBattleReward(outcome);
                        return (
                          <button
                            type="button"
                            disabled={claimingBattleId === activeBattle.id}
                            onClick={() => void handleClaimReward(activeBattle)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            보상 수령 (+{reward.xp} XP / +{reward.sp} SP)
                          </button>
                        );
                      })()}
                    </div>
                  ) : (
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      상대방이 풀이를 제출하면 실시간으로 승패가 결정되고 보상을 수령할 수 있습니다.
                    </p>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Create Battle & Join by Code */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <form
              onSubmit={handleCreateBattle}
              className="lg:col-span-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  새 친구 대결 만들기
                </h2>
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  승리 +120 XP / +90 SP
                </span>
              </div>

              {myTests.length === 0 ? (
                <div className="rounded-lg border border-dashed border-stone-300 dark:border-stone-700 p-5 text-center space-y-2">
                  <p className="text-sm font-medium text-stone-700 dark:text-stone-200">
                    대결에 사용할 테스트가 아직 없습니다.
                  </p>
                  <button
                    type="button"
                    onClick={onGoCreateTest}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    테스트 만들러 가기
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1">
                        대결 문제집 선택
                      </label>
                      <select
                        value={selectedTestId}
                        onChange={(e) => setSelectedTestId(e.target.value)}
                        className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
                      >
                        {myTests.map((t) => (
                          <option key={t.id} value={t.id}>
                            [{t.subject}] {t.title} ({t.items.length}문항)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1">
                        출제 문항 수
                      </label>
                      <select
                        value={questionCount}
                        onChange={(e) => setQuestionCount(Number(e.target.value))}
                        className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
                      >
                        {[3, 5, 8, 10, 15].map((cnt) => (
                          <option key={cnt} value={cnt}>
                            최대 {cnt}문항
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                    <div className="flex-1">
                      <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1">
                        상대 지정
                      </label>
                      <select
                        value={targetFriendUid}
                        onChange={(e) => setTargetFriendUid(e.target.value)}
                        className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
                      >
                        <option value="">공개 대결방 (누구나 초대 코드·목록으로 참가)</option>
                        {friends.map((f) => (
                          <option key={f.friendUid} value={f.friendUid}>
                            친구 1:1 지정 — {f.displayName} ({f.friendCode})
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="submit"
                      disabled={creatingBattle}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer shrink-0"
                    >
                      <Swords className="w-4 h-4" />
                      {creatingBattle ? '생성 중...' : '대결방 만들기'}
                    </button>
                  </div>
                </>
              )}
            </form>

            {/* Join by Invite Code */}
            <form
              onSubmit={handleJoinByCode}
              className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 flex flex-col justify-between space-y-4"
            >
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  초대 코드로 대결 참가
                </h2>
                <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                  친구에게 받은 6자리 대결 코드를 입력하면 바로 같은 문제로 승부를 겨룹니다.
                </p>
              </div>
              <div className="space-y-2.5">
                <input
                  type="text"
                  maxLength={12}
                  value={inviteCodeInput}
                  onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                  placeholder="예: A7K9P2"
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3.5 py-2.5 text-sm font-mono-nums font-bold tracking-wider uppercase text-stone-900 dark:text-stone-100"
                />
                <button
                  type="submit"
                  disabled={joiningBattle}
                  className="w-full py-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-stone-200 text-white dark:text-stone-900 text-sm font-semibold cursor-pointer"
                >
                  {joiningBattle ? '입장 중...' : '코드로 입장하기'}
                </button>
              </div>
            </form>
          </div>

          {/* Open Waiting Battles & My Battles */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="space-y-3">
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                참여 가능한 대결 ({openChallengeBattles.length})
              </h2>
              {openChallengeBattles.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-300 dark:border-stone-700 p-8 text-center text-xs text-stone-500 dark:text-stone-400">
                  현재 대기 중인 공개 대결이나 받은 도전장이 없습니다. 먼저 대결방을 만들어 친구에게 코드를 공유해 보세요.
                </div>
              ) : (
                <div className="space-y-3">{openChallengeBattles.map(renderBattleCard)}</div>
              )}
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                내 대결 기록 ({myBattles.length})
              </h2>
              {myBattles.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-300 dark:border-stone-700 p-8 text-center text-xs text-stone-500 dark:text-stone-400">
                  아직 참여한 대결이 없습니다.
                </div>
              ) : (
                <div className="space-y-3">{myBattles.map(renderBattleCard)}</div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: LEADERBOARD */}
      {activeTab === 'leaderboard' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setLeaderboardScope('all')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  leaderboardScope === 'all'
                    ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                }`}
              >
                전체 회원 랭킹 ({allSortedLeaderboard.length}명)
              </button>
              <button
                type="button"
                onClick={() => setLeaderboardScope('friends')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  leaderboardScope === 'friends'
                    ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                }`}
              >
                친구만 ({friends.length + 1}명)
              </button>

              <div className="h-4 w-px bg-stone-200 dark:bg-stone-700 mx-1 hidden sm:block" />

              {(
                [
                  { id: 'sp', label: 'SP 등급순' },
                  { id: 'xp', label: 'XP 레벨순' },
                  { id: 'wins', label: '대결 승수순' },
                  { id: 'blanks', label: '학습량순' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setLeaderboardSort(s.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    leaderboardSort === s.id
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 font-semibold'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-64">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={leaderboardSearch}
                onChange={(e) => setLeaderboardSearch(e.target.value)}
                placeholder="닉네임 또는 친구 코드 검색"
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 pl-9 pr-3 py-1.5 text-sm text-stone-900 dark:text-stone-100"
              />
            </div>
          </div>

          <p className="text-xs text-stone-500 dark:text-stone-400 font-mono-nums">
            {leaderboardScope === 'all'
              ? `이 사이트에 회원가입한 전체 학습자(${allSortedLeaderboard.length}명)가 실시간으로 경쟁합니다.${
                  myRankIndex >= 0 ? ` · 내 전체 순위 ${myRankIndex + 1}위` : ''
                }`
              : '나와 등록한 친구만 모아 순위를 확인합니다. 전체 회원과 경쟁하려면 "전체 회원 랭킹"을 선택하세요.'}
          </p>

          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-hidden">
            {sortedLeaderboard.length === 0 ? (
              <div className="p-10 text-center text-sm text-stone-500 dark:text-stone-400">
                조건에 맞는 학습자가 없습니다.
              </div>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-stone-800">
                {sortedLeaderboard.map((entry, idx) => {
                  const rank = idx + 1;
                  const isMe = entry.ownerId === currentUserId;
                  const isFriend = friendUidSet.has(entry.ownerId);
                  const safeXp = Number(entry.xp || 0);
                  const safeSp = Number(entry.sp || 0);
                  const safeLevel = Number(entry.level || 1);
                  const safeBlanks = Number(entry.totalStudiedBlanks || 0);
                  const safeWins = Number(entry.battleWins || 0);
                  const safeLosses = Number(entry.battleLosses || 0);
                  const entryTier = calculateTierProgress(safeSp).definition;

                  return (
                    <div
                      key={entry.ownerId}
                      className={`px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 ${
                        isMe ? 'bg-indigo-50/60 dark:bg-indigo-950/30' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold font-mono-nums shrink-0 ${
                            rank === 1
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'
                              : rank === 2
                                ? 'bg-stone-200 text-stone-800 dark:bg-stone-700 dark:text-stone-100'
                                : rank === 3
                                  ? 'bg-orange-100 text-orange-800 dark:bg-orange-900/50 dark:text-orange-200'
                                  : 'text-stone-500 dark:text-stone-400'
                          }`}
                        >
                          {rank === 1 ? <Crown className="w-4 h-4" /> : rank}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                              {entry.displayName || '학습자'}
                            </p>
                            {isMe && (
                              <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                                나
                              </span>
                            )}
                            {!isMe && isFriend && (
                              <span className="text-xs font-semibold text-teal-600 dark:text-teal-400">
                                친구
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-stone-500 dark:text-stone-400 font-mono-nums">
                            코드 {entry.friendCode || '-'} · Lv.{safeLevel} ({safeXp.toLocaleString()} XP) · 학습{' '}
                            {safeBlanks.toLocaleString()}문제
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-4 ml-auto">
                        <div className="text-right">
                          <p className={`text-xs font-bold ${entryTier.textClass}`}>
                            {entryTier.label}
                          </p>
                          <p className="text-sm font-bold font-mono-nums text-stone-900 dark:text-stone-100">
                            {safeSp.toLocaleString()} SP
                          </p>
                        </div>

                        <div className="text-right hidden sm:block">
                          <p className="text-xs text-stone-500 dark:text-stone-400">대결 전적</p>
                          <p className="text-xs font-semibold font-mono-nums text-stone-700 dark:text-stone-200">
                            {safeWins}승 {safeLosses}패
                          </p>
                        </div>

                        {!isMe && !isFriend && (
                          <button
                            type="button"
                            disabled={addingFriend}
                            onClick={() => void handleAddFriend(undefined, entry.friendCode)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            친구 추가
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: FRIENDS & TIER GUIDE */}
      {activeTab === 'friends' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            <form
              onSubmit={(e) => void handleAddFriend(e)}
              className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-3"
            >
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                친구 코드로 친구 추가
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {currentUserName}님의 친구 코드{' '}
                <span className="font-mono-nums font-bold text-stone-900 dark:text-stone-100">
                  {myFriendCode}
                </span>
                를 알려주거나, 친구의 코드를 입력해 등록하세요.
              </p>

              {friendError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{friendError}</p>
              )}
              {friendFeedback && (
                <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  {friendFeedback}
                </p>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  value={friendCodeInput}
                  onChange={(e) => setFriendCodeInput(e.target.value)}
                  placeholder="예: BN4F8K2M1A"
                  className="flex-1 rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm font-mono-nums text-stone-900 dark:text-stone-100"
                />
                <button
                  type="submit"
                  disabled={addingFriend}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer shrink-0"
                >
                  <UserPlus className="w-4 h-4" />
                  추가
                </button>
              </div>
            </form>

            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-3">
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                등록된 친구 목록 ({friends.length})
              </h3>
              {friends.length === 0 ? (
                <p className="text-xs text-stone-500 dark:text-stone-400 py-4 text-center">
                  아직 등록된 친구가 없습니다. 리더보드나 친구 코드로 추가해 보세요.
                </p>
              ) : (
                <div className="divide-y divide-stone-100 dark:divide-stone-800">
                  {friends.map((f) => {
                    const live = profileMap.get(f.friendUid);
                    const liveSp = Number(live?.sp || 0);
                    const liveLevel = Number(live?.level || 1);
                    const fTier = calculateTierProgress(liveSp).definition;
                    return (
                      <div key={f.friendUid} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                            {live?.displayName || f.displayName}
                          </p>
                          <p className="text-xs text-stone-500 dark:text-stone-400 font-mono-nums">
                            {f.friendCode} · Lv.{liveLevel} · {fTier.label} ({liveSp.toLocaleString()} SP)
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setTargetFriendUid(f.friendUid);
                              setActiveTab('battle');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-xs font-semibold cursor-pointer"
                          >
                            <Swords className="w-3.5 h-3.5" />
                            대결 신청
                          </button>
                          <button
                            type="button"
                            onClick={() => void onRemoveFriend(f.friendUid)}
                            title="친구 삭제"
                            className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Tier & XP/SP Guide */}
          <div className="space-y-4">
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  Study Point (SP) 학습 등급표
                </h2>
              </div>
              <div className="space-y-2.5">
                {(
                  [
                    'bronze',
                    'silver',
                    'gold',
                    'platinum',
                    'diamond',
                    'master',
                    'grandmaster',
                    'challenger',
                  ] as const
                ).map(
                  (groupKey) => {
                    const groupItems = STUDY_TIERS.filter((t) => t.group === groupKey);
                    if (groupItems.length === 0) return null;
                    const first = groupItems[0];
                    const isGroupActive = groupItems.some((t) => t.id === tierInfo.tier);

                    return (
                      <div
                        key={groupKey}
                        className={`rounded-xl border p-3 space-y-2 ${
                          isGroupActive
                            ? first.surfaceClass
                            : 'border-stone-200 dark:border-stone-800 bg-stone-50/40 dark:bg-stone-950/30'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            <Award className={`w-4 h-4 ${first.textClass}`} />
                            <span className={`font-bold ${first.textClass}`}>
                              {first.groupLabel}
                            </span>
                            {isGroupActive && (
                              <span className="font-semibold text-stone-700 dark:text-stone-200">
                                · 현재 소속 등급 ({tierInfo.definition.label})
                              </span>
                            )}
                          </div>
                          <span className="font-mono-nums text-[11px] text-stone-500 dark:text-stone-400">
                            {first.minSp.toLocaleString()} SP~
                          </span>
                        </div>

                        <div
                          className={`grid gap-1.5 ${
                            groupItems.length === 1 ? 'grid-cols-1' : 'grid-cols-3'
                          }`}
                        >
                          {groupItems.map((t) => {
                            const isCurrent = tierInfo.tier === t.id;
                            return (
                              <div
                                key={t.id}
                                className={`rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-1 text-[11px] ${
                                  isCurrent
                                    ? 'border-stone-900/20 dark:border-white/25 bg-white dark:bg-stone-900 shadow-xs font-bold'
                                    : 'border-stone-200/80 dark:border-stone-800 bg-white/70 dark:bg-stone-900/50'
                                }`}
                              >
                                <span className={t.textClass}>{t.label}</span>
                                <span className="font-mono-nums text-stone-600 dark:text-stone-300">
                                  {t.minSp.toLocaleString()}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-2.5 text-xs text-stone-600 dark:text-stone-300">
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                XP · SP 획득 방법
              </h3>
              <ul className="space-y-1.5">
                <li className="flex justify-between">
                  <span>실전·빈칸 테스트 1회 완료</span>
                  <span className="font-mono-nums font-semibold">+35~120 XP / +20~90 SP</span>
                </li>
                <li className="flex justify-between">
                  <span>암기 모드 · 오답 복습 완료</span>
                  <span className="font-mono-nums font-semibold">+25~90 XP / +15~60 SP</span>
                </li>
                <li className="flex justify-between">
                  <span>새 테스트 만들기</span>
                  <span className="font-mono-nums font-semibold">+30 XP / +15 SP</span>
                </li>
                <li className="flex justify-between">
                  <span>Q&A 질문 / 답변 작성</span>
                  <span className="font-mono-nums font-semibold">+15~25 XP / +10~20 SP</span>
                </li>
                <li className="flex justify-between text-indigo-700 dark:text-indigo-300 font-semibold">
                  <span>친구 대결 승리 (무승부/참여도 보상)</span>
                  <span className="font-mono-nums">+120 XP / +90 SP</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
