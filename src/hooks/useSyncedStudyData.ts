import { useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import type {
  AccountStatus,
  AdminRole,
  AiInsight,
  AppEvent,
  BlankItem,
  BlankTest,
  CoinTransaction,
  CommunityPost,
  EventCategory,
  FriendBattle,
  FriendConnection,
  LearnerProfile,
  MissionKey,
  QnaAnswer,
  QnaCategory,
  QnaQuestion,
  SharedTest,
  StudyLog,
  StudyTierId,
  SyncMetadataState,
  SystemMaintenanceConfig,
  UserAccount,
  WrongNote,
} from '../types';
import { getLocalDateKey, sanitizeId } from '../utils/koreanNormalize';
import {
  buildFriendCode,
  calculateLevelProgress,
  calculateTierProgress,
  computeBattleReward,
  computeStudyReward,
  generateBattleInviteCode,
  getTierDefinition,
  normalizeTierId,
} from '../utils/progression';

function buildDailyMissionTxId(uid: string, missionKey: MissionKey, dateKey: string): string {
  return `tx_${uid}_${missionKey}_${dateKey.trim()}`.slice(0, 128);
}

function getTimeMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function getTxDateKey(tx: Pick<CoinTransaction, 'dateKey' | 'createdAt'>): string {
  if (tx.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(tx.dateKey)) {
    return tx.dateKey;
  }
  const ms = getTimeMillis(tx.createdAt);
  return ms > 0 ? getLocalDateKey(new Date(ms)) : '';
}

function toPublicDisplayName(rawName?: string | null, fallback?: string | null): string {
  const candidate = (rawName || fallback || '학습자').trim();
  const withoutDomain = candidate.includes('@') ? candidate.split('@')[0].trim() : candidate;
  return withoutDomain.slice(0, 100) || '학습자';
}

const VALID_DOC_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function clampItems(items: BlankItem[]): BlankItem[] {
  const result: BlankItem[] = [];
  let blankBudget = 0;
  let approxBytes = 0;

  for (const item of items) {
    if (result.length >= 80) break;

    const cleanBlanks = (item.blanks || []).slice(0, 20).map((b, bIdx) => ({
      index: typeof b.index === 'number' ? b.index : bIdx,
      answer: String(b.answer || '').trim().slice(0, 180) || '정답',
      hint: String(b.hint || '').trim().slice(0, 120),
      options: (b.options || []).slice(0, 5).map((o) => String(o).trim().slice(0, 180)),
      explanation: String(b.explanation || '').trim().slice(0, 550),
    }));

    if (cleanBlanks.length === 0) continue;

    let keptBlanks = cleanBlanks;
    if (blankBudget + keptBlanks.length > 1000) {
      const remaining = 1000 - blankBudget;
      if (remaining <= 0) break;
      keptBlanks = keptBlanks.slice(0, remaining);
    }

    const qType =
      item.questionType === 'multiple_choice' ||
      item.questionType === 'short_answer' ||
      item.questionType === 'ox'
        ? item.questionType
        : 'blank';
    const passage = item.passage ? String(item.passage).trim().slice(0, 1200) : '';
    const candidate: BlankItem = {
      id: sanitizeId(item.id || `item_${result.length + 1}`),
      ...(qType !== 'blank' ? { questionType: qType } : {}),
      ...(passage ? { passage } : {}),
      textWithBlanks: String(item.textWithBlanks || '').trim().slice(0, 1200) || '문항',
      blanks: keptBlanks,
    };

    const itemBytes = JSON.stringify(candidate).length * 2;
    if (result.length > 0 && approxBytes + itemBytes > 780_000) {
      break;
    }

    result.push(candidate);
    blankBudget += keptBlanks.length;
    approxBytes += itemBytes;
  }

  return result;
}

const DEFAULT_MAINTENANCE_CONFIG: SystemMaintenanceConfig = {
  id: 'maintenance',
  globalMaintenance: false,
  maintenanceMessage: '서비스 점검 중입니다. 잠시 후 다시 이용해 주세요.',
  disableAiQuiz: false,
  disableLocalCreate: false,
  disableCommunity: false,
  disableStudy: false,
};

export function useSyncedStudyData() {
  const {
    user,
    authReady,
    emailVerified,
    profile,
    userAccount,
    isAdmin,
    isPrimaryAdmin,
    recordStudyStreak,
  } = useAuth();
  const [tests, setTests] = useState<BlankTest[]>([]);
  const [wrongNotes, setWrongNotes] = useState<WrongNote[]>([]);
  const [studyLogs, setStudyLogs] = useState<StudyLog[]>([]);
  const [latestInsight, setLatestInsight] = useState<AiInsight | null>(null);
  const [allCommunityPosts, setAllCommunityPosts] = useState<CommunityPost[]>([]);
  const [allQnaQuestions, setAllQnaQuestions] = useState<QnaQuestion[]>([]);
  const [allQnaAnswers, setAllQnaAnswers] = useState<QnaAnswer[]>([]);
  const [coinTransactions, setCoinTransactions] = useState<CoinTransaction[]>([]);
  const [allUserAccounts, setAllUserAccounts] = useState<UserAccount[]>([]);
  const [allLearnerProfiles, setAllLearnerProfiles] = useState<LearnerProfile[]>([]);
  const [friends, setFriends] = useState<FriendConnection[]>([]);
  const [allEvents, setAllEvents] = useState<AppEvent[]>([]);
  const [allBattles, setAllBattles] = useState<FriendBattle[]>([]);
  const [txLoaded, setTxLoaded] = useState(false);
  const [qnaLoaded, setQnaLoaded] = useState(false);
  const [userAccountsLoaded, setUserAccountsLoaded] = useState(false);
  const [learnerProfilesLoaded, setLearnerProfilesLoaded] = useState(false);
  const [lastRewardNotice, setLastRewardNotice] = useState<{
    id: string;
    message: string;
    amount: number;
  } | null>(null);
  const [lastProgressionNotice, setLastProgressionNotice] = useState<{
    id: string;
    reason: string;
    xpDelta: number;
    spDelta: number;
    leveledUp: boolean;
    newLevel: number;
    tieredUp: boolean;
    newTierLabel: string;
  } | null>(null);
  const processedQnaRewardsRef = useRef<Set<string>>(new Set());
  const backfillingUidsRef = useRef<Set<string>>(new Set());
  const [maintenanceConfig, setMaintenanceConfig] = useState<SystemMaintenanceConfig>(
    DEFAULT_MAINTENANCE_CONFIG
  );
  const [maintenanceDocExists, setMaintenanceDocExists] = useState(false);
  const [adminRoles, setAdminRoles] = useState<AdminRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncState, setSyncState] = useState<SyncMetadataState>({
    isSynced: false,
    hasPendingWrites: false,
    fromCache: false,
    lastSyncedAt: null,
  });

  const communityPosts = allCommunityPosts.filter((p) => p.visibility === 'public');
  const qnaQuestions = allQnaQuestions.filter((q) => q.visibility === 'public');
  const qnaAnswers = allQnaAnswers.filter((a) => a.visibility === 'public');
  const leaderboardProfiles = allLearnerProfiles.filter((p) => p.visibility === 'public');
  const myLearnerProfile = user
    ? allLearnerProfiles.find((p) => p.ownerId === user.uid) || null
    : null;
  const events = allEvents.filter((ev) => ev.visibility === 'public');
  const battles = allBattles.filter(
    (b) =>
      b.visibility === 'public' ||
      (user ? b.creatorId === user.uid || b.opponentId === user.uid : false)
  );

  useEffect(() => {
    if (!authReady) return;
    if (!user || !emailVerified) {
      setTests([]);
      setWrongNotes([]);
      setStudyLogs([]);
      setLatestInsight(null);
      setAllCommunityPosts([]);
      setAllQnaQuestions([]);
      setAllQnaAnswers([]);
      setCoinTransactions([]);
      setAllUserAccounts([]);
      setAllLearnerProfiles([]);
      setFriends([]);
      setAllEvents([]);
      setAllBattles([]);
      setTxLoaded(false);
      setQnaLoaded(false);
      setUserAccountsLoaded(false);
      setLearnerProfilesLoaded(false);
      processedQnaRewardsRef.current.clear();
      backfillingUidsRef.current.clear();
      setMaintenanceConfig(DEFAULT_MAINTENANCE_CONFIG);
      setMaintenanceDocExists(false);
      setAdminRoles([]);
      setLoading(false);
      return;
    }

    const safeLearnerName = toPublicDisplayName(
      profile?.displayName || user.displayName,
      user.email?.split('@')[0]
    );

    const ensureLearnerProfile = async () => {
      const ref = doc(db, 'learnerProfiles', user.uid);
      try {
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          await setDoc(ref, {
            id: user.uid,
            ownerId: user.uid,
            displayName: safeLearnerName,
            friendCode: buildFriendCode(user.uid),
            xp: 0,
            level: 1,
            sp: 0,
            tier: 'bronze_3',
            battleWins: 0,
            battleLosses: 0,
            battlePlayed: 0,
            totalStudiedBlanks: 0,
            testsCreated: 0,
            visibility: 'public',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const existingData = snap.data() as LearnerProfile;
          if (
            safeLearnerName !== '학습자' &&
            existingData.displayName !== safeLearnerName &&
            (!existingData.displayName || existingData.displayName === '학습자')
          ) {
            await updateDoc(ref, {
              displayName: safeLearnerName,
              updatedAt: serverTimestamp(),
            }).catch(() => undefined);
          }
        }
      } catch (error) {
        console.warn('Learner profile initialization skipped:', error);
      }
    };
    void ensureLearnerProfile();

    setLoading(true);
    let testsLoaded = false;
    let notesLoaded = false;
    let logsLoaded = false;

    const markReady = () => {
      if (testsLoaded && notesLoaded && logsLoaded) {
        setLoading(false);
      }
    };

    const testsQuery = query(collection(db, 'tests'), where('ownerId', '==', user.uid));
    const unsubTests = onSnapshot(
      testsQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as BlankTest);
        list.sort((a, b) => getTimeMillis(b.updatedAt) - getTimeMillis(a.updatedAt));
        setTests(list);
        testsLoaded = true;
        markReady();
        setSyncState({
          isSynced: !snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites,
          hasPendingWrites: snapshot.metadata.hasPendingWrites,
          fromCache: snapshot.metadata.fromCache,
          lastSyncedAt: Date.now(),
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'tests');
      }
    );

    const notesQuery = query(collection(db, 'wrongNotes'), where('ownerId', '==', user.uid));
    const unsubNotes = onSnapshot(
      notesQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as WrongNote);
        list.sort((a, b) => getTimeMillis(b.updatedAt) - getTimeMillis(a.updatedAt));
        setWrongNotes(list);
        notesLoaded = true;
        markReady();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'wrongNotes');
      }
    );

    const logsQuery = query(collection(db, 'studyLogs'), where('ownerId', '==', user.uid));
    const unsubLogs = onSnapshot(
      logsQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as StudyLog);
        list.sort((a, b) => getTimeMillis(b.createdAt) - getTimeMillis(a.createdAt));
        setStudyLogs(list);
        logsLoaded = true;
        markReady();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'studyLogs');
      }
    );

    const insightQuery = query(collection(db, 'aiInsights'), where('ownerId', '==', user.uid));
    const unsubInsights = onSnapshot(
      insightQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as AiInsight);
        list.sort((a, b) => getTimeMillis(b.updatedAt) - getTimeMillis(a.updatedAt));
        setLatestInsight(list[0] || null);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'aiInsights');
      }
    );

    const communityQuery = isPrimaryAdmin
      ? query(collection(db, 'communityPosts'))
      : query(collection(db, 'communityPosts'), where('visibility', '==', 'public'));
    const unsubCommunity = onSnapshot(
      communityQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as CommunityPost);
        list.sort((a, b) => getTimeMillis(b.updatedAt) - getTimeMillis(a.updatedAt));
        setAllCommunityPosts(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'communityPosts');
      }
    );

    const maintenanceRef = doc(db, 'systemSettings', 'maintenance');
    const unsubMaintenance = onSnapshot(
      maintenanceRef,
      (snap) => {
        if (snap.exists()) {
          setMaintenanceDocExists(true);
          setMaintenanceConfig({
            ...DEFAULT_MAINTENANCE_CONFIG,
            ...(snap.data() as Partial<SystemMaintenanceConfig>),
          });
        } else {
          setMaintenanceDocExists(false);
          setMaintenanceConfig(DEFAULT_MAINTENANCE_CONFIG);
        }
      },
      () => {
        // Keep defaults if unavailable
      }
    );

    let questionsDone = false;
    let answersDone = false;
    const markQnaReady = () => {
      if (questionsDone && answersDone) {
        setQnaLoaded(true);
      }
    };

    const qnaQuestionsQuery = isPrimaryAdmin
      ? query(collection(db, 'qnaQuestions'))
      : query(collection(db, 'qnaQuestions'), where('visibility', '==', 'public'));
    const unsubQnaQuestions = onSnapshot(
      qnaQuestionsQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as QnaQuestion);
        list.sort((a, b) => getTimeMillis(b.createdAt) - getTimeMillis(a.createdAt));
        setAllQnaQuestions(list);
        questionsDone = true;
        markQnaReady();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'qnaQuestions');
      }
    );

    const qnaAnswersQuery = isPrimaryAdmin
      ? query(collection(db, 'qnaAnswers'))
      : query(collection(db, 'qnaAnswers'), where('visibility', '==', 'public'));
    const unsubQnaAnswers = onSnapshot(
      qnaAnswersQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as QnaAnswer);
        list.sort((a, b) => {
          const ta = getTimeMillis(a.createdAt) || Number.MAX_SAFE_INTEGER;
          const tb = getTimeMillis(b.createdAt) || Number.MAX_SAFE_INTEGER;
          return ta - tb;
        });
        setAllQnaAnswers(list);
        answersDone = true;
        markQnaReady();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'qnaAnswers');
      }
    );

    const txQuery = query(collection(db, 'coinTransactions'), where('ownerId', '==', user.uid));
    const unsubTx = onSnapshot(
      txQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as CoinTransaction);
        list.sort((a, b) => getTimeMillis(b.createdAt) - getTimeMillis(a.createdAt));
        setCoinTransactions(list);
        setTxLoaded(true);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'coinTransactions');
      }
    );

    const learnerProfilesQuery = isPrimaryAdmin
      ? query(collection(db, 'learnerProfiles'))
      : query(collection(db, 'learnerProfiles'), where('visibility', '==', 'public'));
    const unsubLearnerProfiles = onSnapshot(
      learnerProfilesQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as LearnerProfile);
        setAllLearnerProfiles(list);
        setLearnerProfilesLoaded(true);
      },
      (error) => {
        setLearnerProfilesLoaded(true);
        handleFirestoreError(error, OperationType.LIST, 'learnerProfiles');
      }
    );

    const friendsQuery = collection(db, 'users', user.uid, 'friends');
    const unsubFriends = onSnapshot(
      friendsQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as FriendConnection);
        list.sort((a, b) => getTimeMillis(b.createdAt) - getTimeMillis(a.createdAt));
        setFriends(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${user.uid}/friends`);
      }
    );

    const eventsQuery = isPrimaryAdmin
      ? query(collection(db, 'events'))
      : query(collection(db, 'events'), where('visibility', '==', 'public'));
    const unsubEvents = onSnapshot(
      eventsQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as AppEvent);
        list.sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return getTimeMillis(b.createdAt) - getTimeMillis(a.createdAt);
        });
        setAllEvents(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'events');
      }
    );

    const battlesQuery = isPrimaryAdmin
      ? query(collection(db, 'battles'))
      : query(collection(db, 'battles'), where('visibility', '==', 'public'));
    const unsubBattles = onSnapshot(
      battlesQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as FriendBattle);
        list.sort((a, b) => getTimeMillis(b.updatedAt) - getTimeMillis(a.updatedAt));
        setAllBattles(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'battles');
      }
    );

    let unsubAdmins: (() => void) | null = null;
    let unsubAllAccounts: (() => void) | null = null;
    if (isPrimaryAdmin) {
      unsubAdmins = onSnapshot(
        collection(db, 'admins'),
        (snapshot) => {
          setAdminRoles(snapshot.docs.map((d) => d.data() as AdminRole));
        },
        () => {
          setAdminRoles([]);
        }
      );
      unsubAllAccounts = onSnapshot(
        collection(db, 'userAccounts'),
        (snapshot) => {
          const list = snapshot.docs.map((d) => d.data() as UserAccount);
          list.sort((a, b) => getTimeMillis(b.updatedAt) - getTimeMillis(a.updatedAt));
          setAllUserAccounts(list);
          setUserAccountsLoaded(true);
        },
        () => {
          setAllUserAccounts([]);
          setUserAccountsLoaded(true);
        }
      );
    } else {
      setAdminRoles([]);
      setAllUserAccounts([]);
      setUserAccountsLoaded(false);
    }

    return () => {
      unsubTests();
      unsubNotes();
      unsubLogs();
      unsubInsights();
      unsubCommunity();
      unsubQnaQuestions();
      unsubQnaAnswers();
      unsubTx();
      unsubMaintenance();
      unsubLearnerProfiles();
      unsubFriends();
      unsubEvents();
      unsubBattles();
      if (unsubAdmins) unsubAdmins();
      if (unsubAllAccounts) unsubAllAccounts();
    };
  }, [authReady, user, emailVerified, isPrimaryAdmin, profile?.displayName]);

  const awardMissionCoins = async (
    missionKey: MissionKey,
    refId: string,
    description: string
  ): Promise<boolean> => {
    if (!user || !emailVerified) return false;
    const cleanRef = sanitizeId(refId);
    if (!cleanRef) return false;
    const todayKey = getLocalDateKey();
    const txId = buildDailyMissionTxId(user.uid, missionKey, todayKey);
    if (
      coinTransactions.some(
        (t) => t.id === txId || (t.missionKey === missionKey && getTxDateKey(t) === todayKey)
      )
    ) {
      return false;
    }

    try {
      const accountRef = doc(db, 'userAccounts', user.uid);
      const accountSnap = await getDoc(accountRef);
      if (!accountSnap.exists()) return false;
      const accountData = accountSnap.data() as UserAccount;
      if (accountData.accountStatus !== 'active') return false;

      const txRef = doc(db, 'coinTransactions', txId);
      const txSnap = await getDoc(txRef);
      if (txSnap.exists()) return false;

      const batch = writeBatch(db);
      batch.set(txRef, {
        id: txId,
        ownerId: user.uid,
        actorId: user.uid,
        type: 'mission',
        missionKey,
        refId: cleanRef,
        dateKey: todayKey,
        amount: 5,
        description: description.trim().slice(0, 200) || '미션 달성 보상',
        createdAt: serverTimestamp(),
      });
      batch.update(accountRef, {
        coins: Math.min(1_000_000, Number(accountData.coins || 0) + 5),
        lastTxId: txId,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      setLastRewardNotice({
        id: txId,
        message: description.trim() || '미션 달성 보상',
        amount: 5,
      });
      return true;
    } catch (error) {
      console.warn('Mission coin reward skipped:', error);
      return false;
    }
  };

  // Automatically grant +5 coins for "질문하고 답변받기" once per day when any of user's questions receives a reply
  useEffect(() => {
    if (!authReady || !user || !emailVerified || !txLoaded || !qnaLoaded) return;
    if (userAccount?.accountStatus !== 'active') return;

    const todayKey = getLocalDateKey();
    const alreadyDoneToday = coinTransactions.some(
      (t) => t.missionKey === 'receive_qna_answer' && getTxDateKey(t) === todayKey
    );
    if (alreadyDoneToday) return;

    const myQuestions = allQnaQuestions.filter((q) => q.ownerId === user.uid);
    for (const q of myQuestions) {
      if (processedQnaRewardsRef.current.has(q.id)) continue;
      const hasExternalReply = allQnaAnswers.some(
        (a) => a.questionId === q.id && (a.ownerId !== user.uid || a.isAdminReply)
      );
      if (!hasExternalReply) continue;
      const alreadyClaimed = coinTransactions.some(
        (t) => t.missionKey === 'receive_qna_answer' && t.refId === q.id
      );
      if (alreadyClaimed) {
        processedQnaRewardsRef.current.add(q.id);
        continue;
      }
      processedQnaRewardsRef.current.add(q.id);
      void awardMissionCoins('receive_qna_answer', q.id, '질문하고 답변받기 미션 완료');
      break;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user, emailVerified, txLoaded, qnaLoaded, userAccount?.accountStatus, allQnaQuestions, allQnaAnswers, coinTransactions]);

  const syncAllRegisteredMembersToLeaderboard = async (
    accountsSource?: UserAccount[]
  ): Promise<{ created: number; totalAccounts: number }> => {
    if (!user || !emailVerified || !isAdmin) {
      throw new Error('관리자 권한이 필요합니다.');
    }
    const source = accountsSource ?? allUserAccounts;
    const existingIds = new Set(allLearnerProfiles.map((p) => p.ownerId));
    const missingAccounts = source.filter(
      (acc) =>
        VALID_DOC_ID_REGEX.test(acc.id) &&
        !existingIds.has(acc.id) &&
        !backfillingUidsRef.current.has(acc.id)
    );

    if (missingAccounts.length === 0) {
      return { created: 0, totalAccounts: source.length };
    }

    missingAccounts.forEach((acc) => backfillingUidsRef.current.add(acc.id));
    let createdCount = 0;

    try {
      const chunkSize = 350;
      for (let i = 0; i < missingAccounts.length; i += chunkSize) {
        const chunk = missingAccounts.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        let chunkOps = 0;

        for (const acc of chunk) {
          const ref = doc(db, 'learnerProfiles', acc.id);
          const existingSnap = await getDoc(ref);
          if (existingSnap.exists()) continue;

          const publicName = toPublicDisplayName(
            acc.displayName,
            acc.email ? acc.email.split('@')[0] : undefined
          );
          batch.set(ref, {
            id: acc.id,
            ownerId: acc.id,
            displayName: publicName,
            friendCode: buildFriendCode(acc.id),
            xp: 0,
            level: 1,
            sp: 0,
            tier: 'bronze_3',
            battleWins: 0,
            battleLosses: 0,
            battlePlayed: 0,
            totalStudiedBlanks: 0,
            testsCreated: 0,
            visibility: acc.accountStatus === 'suspended' ? 'hidden' : 'public',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          chunkOps += 1;
        }

        if (chunkOps > 0) {
          await batch.commit();
          createdCount += chunkOps;
        }
      }
      return { created: createdCount, totalAccounts: source.length };
    } catch (error) {
      missingAccounts.forEach((acc) => backfillingUidsRef.current.delete(acc.id));
      console.warn('Registered member leaderboard sync failed:', error);
      throw error;
    }
  };

  // Automatically backfill any pre-existing registered userAccounts into learnerProfiles
  // when the primary admin loads the app so the leaderboard includes every site member.
  useEffect(() => {
    if (!authReady || !user || !emailVerified || !isPrimaryAdmin) return;
    if (!userAccountsLoaded || !learnerProfilesLoaded) return;
    if (allUserAccounts.length === 0) return;

    const existingIds = new Set(allLearnerProfiles.map((p) => p.ownerId));
    const hasMissing = allUserAccounts.some(
      (acc) =>
        VALID_DOC_ID_REGEX.test(acc.id) &&
        !existingIds.has(acc.id) &&
        !backfillingUidsRef.current.has(acc.id)
    );
    if (!hasMissing) return;

    void syncAllRegisteredMembersToLeaderboard(allUserAccounts).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    authReady,
    user,
    emailVerified,
    isPrimaryAdmin,
    userAccountsLoaded,
    learnerProfilesLoaded,
    allUserAccounts,
    allLearnerProfiles,
  ]);

  const spendAiCoins = async (description: string): Promise<boolean> => {
    if (!user || !emailVerified) {
      throw new Error('로그인이 필요합니다.');
    }
    if (isAdmin) {
      return true;
    }
    const accountRef = doc(db, 'userAccounts', user.uid);
    const accountSnap = await getDoc(accountRef);
    if (!accountSnap.exists()) {
      throw new Error('계정 코인 정보를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.');
    }
    const accountData = accountSnap.data() as UserAccount;
    if (accountData.accountStatus === 'suspended') {
      throw new Error('이용이 정지된 계정입니다.');
    }
    if (accountData.accountStatus === 'restricted') {
      throw new Error('현재 관리자에 의해 AI 문제 출제 및 커뮤니티 이용이 제한된 계정입니다.');
    }
    const currentCoins = Number(accountData.coins || 0);
    if (currentCoins < 10) {
      throw new Error('코인이 부족합니다. AI로 빈칸 테스트를 출제하려면 10코인이 필요합니다.');
    }

    const txId = `tx_ai_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'coinTransactions', txId), {
        id: txId,
        ownerId: user.uid,
        actorId: user.uid,
        type: 'ai_spend',
        missionKey: 'ai_quiz',
        refId: txId,
        dateKey: getLocalDateKey(),
        amount: -10,
        description: description.trim().slice(0, 200) || 'AI 빈칸 테스트 출제 (10코인)',
        createdAt: serverTimestamp(),
      });
      batch.update(accountRef, {
        coins: currentCoins - 10,
        lastTxId: txId,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `userAccounts/${user.uid}`);
    }
  };

  const adminUpdateUserAccount = async (
    targetUid: string,
    updates: {
      coins?: number;
      coinsDelta?: number;
      accountStatus?: AccountStatus;
      reason?: string;
    }
  ): Promise<{ prevCoins: number; nextCoins: number }> => {
    if (!user || !isAdmin) throw new Error('관리자 권한이 필요합니다.');
    const safeUid = sanitizeId(targetUid.trim());
    if (!safeUid) throw new Error('유효한 사용자 UID가 아닙니다.');

    const targetRef = doc(db, 'userAccounts', safeUid);
    const targetSnap = await getDoc(targetRef);
    if (!targetSnap.exists()) {
      throw new Error('해당 사용자 계정 문서를 찾을 수 없습니다.');
    }
    const prev = targetSnap.data() as UserAccount;
    const prevCoins = Number(prev.coins || 0);
    const nextCoins =
      typeof updates.coins === 'number'
        ? Math.min(1_000_000, Math.max(0, Math.round(updates.coins)))
        : typeof updates.coinsDelta === 'number'
          ? Math.min(1_000_000, Math.max(0, Math.round(prevCoins + updates.coinsDelta)))
          : prevCoins;
    const nextStatus = updates.accountStatus ?? prev.accountStatus;

    try {
      const batch = writeBatch(db);
      if (nextCoins !== prevCoins) {
        const txId = `tx_adm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        batch.set(doc(db, 'coinTransactions', txId), {
          id: txId,
          ownerId: safeUid,
          actorId: user.uid,
          type: 'admin_adjust',
          missionKey: 'admin_adjust',
          refId: txId,
          dateKey: getLocalDateKey(),
          amount: nextCoins - prevCoins,
          description:
            (updates.reason || `관리자 코인 조정 (${prevCoins} → ${nextCoins})`)
              .trim()
              .slice(0, 200) || '관리자 코인 조정',
          createdAt: serverTimestamp(),
        });
        batch.update(targetRef, {
          coins: nextCoins,
          accountStatus: nextStatus,
          lastTxId: txId,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(targetRef, {
          accountStatus: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();

      if (updates.accountStatus) {
        const lpRef = doc(db, 'learnerProfiles', safeUid);
        const lpSnap = await getDoc(lpRef);
        const targetVisibility = updates.accountStatus === 'suspended' ? 'hidden' : 'public';
        if (lpSnap.exists()) {
          const lpData = lpSnap.data() as LearnerProfile;
          if (lpData.visibility !== targetVisibility) {
            await updateDoc(lpRef, {
              visibility: targetVisibility,
              updatedAt: serverTimestamp(),
            }).catch(() => undefined);
          }
        } else {
          await setDoc(lpRef, {
            id: safeUid,
            ownerId: safeUid,
            displayName: toPublicDisplayName(
              prev.displayName,
              prev.email ? prev.email.split('@')[0] : undefined
            ),
            friendCode: buildFriendCode(safeUid),
            xp: 0,
            level: 1,
            sp: 0,
            tier: 'bronze_3',
            battleWins: 0,
            battleLosses: 0,
            battlePlayed: 0,
            totalStudiedBlanks: 0,
            testsCreated: 0,
            visibility: targetVisibility,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch(() => undefined);
        }
      }
      return { prevCoins, nextCoins };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `userAccounts/${safeUid}`);
    }
  };

  const adminLookupUserAccount = async (targetUid: string): Promise<UserAccount | null> => {
    if (!user || !isAdmin) throw new Error('관리자 권한이 필요합니다.');
    const safeUid = sanitizeId(targetUid.trim());
    if (!safeUid) return null;
    try {
      const snap = await getDoc(doc(db, 'userAccounts', safeUid));
      return snap.exists() ? (snap.data() as UserAccount) : null;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `userAccounts/${safeUid}`);
    }
  };

  const awardProgression = async (params: {
    xpDelta: number;
    spDelta: number;
    blanksDelta?: number;
    testsCreatedDelta?: number;
    battleWinDelta?: number;
    battleLossDelta?: number;
    battlePlayedDelta?: number;
    reason: string;
    silent?: boolean;
  }) => {
    if (!user || !emailVerified) return;
    if (userAccount?.accountStatus === 'suspended') return;

    const xpGain = Math.min(250, Math.max(0, Math.round(params.xpDelta)));
    const spGain = Math.min(200, Math.max(0, Math.round(params.spDelta)));
    const blanksGain = Math.min(1000, Math.max(0, Math.round(params.blanksDelta || 0)));
    const testsGain = Math.min(1, Math.max(0, Math.round(params.testsCreatedDelta || 0)));
    const winGain = Math.min(1, Math.max(0, Math.round(params.battleWinDelta || 0)));
    const lossGain = Math.min(1, Math.max(0, Math.round(params.battleLossDelta || 0)));
    const playedGain = Math.min(1, Math.max(0, Math.round(params.battlePlayedDelta || 0)));

    if (
      xpGain === 0 &&
      spGain === 0 &&
      blanksGain === 0 &&
      testsGain === 0 &&
      winGain === 0 &&
      lossGain === 0 &&
      playedGain === 0
    ) {
      return;
    }

    const ref = doc(db, 'learnerProfiles', user.uid);
    const displayName =
      (profile?.displayName || user.displayName || user.email?.split('@')[0] || '학습자')
        .trim()
        .slice(0, 100) || '학습자';

    try {
      const snap = await getDoc(ref);
      let prevXp = 0;
      let prevLevel = 1;
      let prevSp = 0;
      let prevTier: StudyTierId = 'bronze_3';
      let prevWins = 0;
      let prevLosses = 0;
      let prevPlayed = 0;
      let prevBlanks = 0;
      let prevTests = 0;

      if (!snap.exists()) {
        await setDoc(ref, {
          id: user.uid,
          ownerId: user.uid,
          displayName,
          friendCode: buildFriendCode(user.uid),
          xp: 0,
          level: 1,
          sp: 0,
          tier: 'bronze_3',
          battleWins: 0,
          battleLosses: 0,
          battlePlayed: 0,
          totalStudiedBlanks: 0,
          testsCreated: 0,
          visibility: 'public',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const existing = snap.data() as LearnerProfile;
        prevXp = Number(existing.xp || 0);
        prevLevel = Number(existing.level || 1);
        prevSp = Number(existing.sp || 0);
        prevTier = normalizeTierId(existing.tier);
        prevWins = Number(existing.battleWins || 0);
        prevLosses = Number(existing.battleLosses || 0);
        prevPlayed = Number(existing.battlePlayed || 0);
        prevBlanks = Number(existing.totalStudiedBlanks || 0);
        prevTests = Number(existing.testsCreated || 0);
      }

      const nextXp = Math.min(10_000_000, prevXp + xpGain);
      const nextSp = Math.min(10_000_000, prevSp + spGain);
      const levelInfo = calculateLevelProgress(nextXp);
      const tierInfo = calculateTierProgress(nextSp);
      const nextLevel = Math.max(prevLevel, Math.min(prevLevel + 10, levelInfo.level));
      const nextTier = tierInfo.tier;

      await updateDoc(ref, {
        displayName,
        xp: nextXp,
        level: nextLevel,
        sp: nextSp,
        tier: nextTier,
        battleWins: Math.min(100_000, prevWins + winGain),
        battleLosses: Math.min(100_000, prevLosses + lossGain),
        battlePlayed: Math.min(100_000, prevPlayed + playedGain),
        totalStudiedBlanks: Math.min(1_000_000, prevBlanks + blanksGain),
        testsCreated: Math.min(100_000, prevTests + testsGain),
        updatedAt: serverTimestamp(),
      });

      if (!params.silent) {
        setLastProgressionNotice({
          id: `prog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          reason: params.reason,
          xpDelta: xpGain,
          spDelta: spGain,
          leveledUp: nextLevel > prevLevel,
          newLevel: nextLevel,
          tieredUp: nextTier !== prevTier,
          newTierLabel: tierInfo.definition.label,
        });
      }
    } catch (error) {
      console.warn('Progression award skipped:', error);
    }
  };

  const saveNewTest = async (params: {
    title: string;
    subject: string;
    sourcePageCount: number;
    items: BlankItem[];
  }): Promise<BlankTest> => {
    if (!user) throw new Error('로그인이 필요합니다.');
    const id = `test_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const boundedItems = clampItems(params.items);
    if (boundedItems.length === 0) {
      throw new Error('저장할 유효한 문항이 없습니다. 문항에 빈칸이나 정답이 1개 이상 있어야 합니다.');
    }
    const totalBlanks = Math.max(
      1,
      Math.min(1000, boundedItems.reduce((acc, it) => acc + it.blanks.length, 0))
    );

    const payload = {
      id,
      ownerId: user.uid,
      title: params.title.trim().slice(0, 120) || '새 빈칸 테스트',
      subject: params.subject.trim().slice(0, 60) || '일반 학습',
      sourcePageCount: Math.min(50, Math.max(0, Math.round(params.sourcePageCount))),
      totalBlanks,
      bestScore: 0,
      attemptCount: 0,
      items: boundedItems,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'tests', id), payload);
      await awardProgression({
        xpDelta: 30,
        spDelta: 15,
        testsCreatedDelta: 1,
        reason: '테스트 제작 완료',
      });
      return payload as unknown as BlankTest;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `tests/${id}`);
    }
  };

  const updateTestContent = async (
    testId: string,
    updates: { title: string; subject: string; items: BlankItem[] }
  ) => {
    if (!user) return;
    const boundedItems = clampItems(updates.items);
    if (boundedItems.length === 0) {
      throw new Error('최소 1개 이상의 유효한 문항이 필요합니다.');
    }
    const totalBlanks = Math.max(
      1,
      Math.min(1000, boundedItems.reduce((acc, it) => acc + it.blanks.length, 0))
    );
    try {
      await updateDoc(doc(db, 'tests', testId), {
        title: updates.title.trim().slice(0, 120) || '빈칸 테스트',
        subject: updates.subject.trim().slice(0, 60) || '일반 학습',
        totalBlanks,
        items: boundedItems,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `tests/${testId}`);
    }
  };

  const deleteTest = async (testId: string) => {
    if (!user) return;
    try {
      const target = tests.find((t) => t.id === testId);
      if (target?.communityPostId) {
        await deleteDoc(doc(db, 'communityPosts', target.communityPostId)).catch(() => undefined);
      }
      await deleteDoc(doc(db, 'tests', testId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `tests/${testId}`);
    }
  };

  const recordTestAttemptStats = async (test: BlankTest, score: number) => {
    if (!user) return;
    const safeScore = Math.min(100, Math.max(0, Math.round(score)));
    const nextBest = Math.max(test.bestScore || 0, safeScore);
    const nextAttempts = Math.min(10000, (test.attemptCount || 0) + 1);
    try {
      await updateDoc(doc(db, 'tests', test.id), {
        bestScore: nextBest,
        attemptCount: nextAttempts,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `tests/${test.id}`);
    }
  };

  const recordStudySession = async (params: {
    testId: string;
    testTitle: string;
    subject: string;
    mode: 'memorize' | 'test' | 'wrong_review';
    durationSeconds: number;
    totalBlanks: number;
    correctCount: number;
    accuracy: number;
  }): Promise<string | null> => {
    if (!user) return null;
    const id = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const dateKey = getLocalDateKey();
    try {
      await setDoc(doc(db, 'studyLogs', id), {
        id,
        ownerId: user.uid,
        dateKey,
        testId: sanitizeId(params.testId),
        testTitle: params.testTitle.trim().slice(0, 120) || '학습 세션',
        subject: params.subject.trim().slice(0, 60) || '일반 학습',
        mode: params.mode,
        durationSeconds: Math.min(86400, Math.max(1, Math.round(params.durationSeconds))),
        totalBlanks: Math.min(1000, Math.max(0, Math.round(params.totalBlanks))),
        correctCount: Math.min(1000, Math.max(0, Math.round(params.correctCount))),
        accuracy: Math.min(100, Math.max(0, Math.round(params.accuracy))),
        createdAt: serverTimestamp(),
      });
      await recordStudyStreak();
      const reward = computeStudyReward({
        mode: params.mode,
        totalBlanks: params.totalBlanks,
        correctCount: params.correctCount,
        accuracy: params.accuracy,
      });
      await awardProgression({
        xpDelta: reward.xp,
        spDelta: reward.sp,
        blanksDelta: params.totalBlanks,
        reason:
          params.mode === 'test'
            ? '실전 테스트 완료'
            : params.mode === 'wrong_review'
              ? '오답 복습 완료'
              : '암기 학습 완료',
      });
      return id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `studyLogs/${id}`);
    }
  };

  const upsertWrongNotes = async (
    entries: Array<{
      testId: string;
      testTitle: string;
      subject: string;
      contextText: string;
      correctAnswer: string;
      userAnswer: string;
      explanation: string;
    }>
  ) => {
    if (!user || entries.length === 0) return;

    const seenKeys = new Set<string>();
    const uniqueEntries = entries.filter((entry) => {
      const key = `${entry.testId}__${entry.correctAnswer.trim().toLowerCase()}__${entry.contextText.trim()}`;
      if (seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    }).slice(0, 40);

    for (const entry of uniqueEntries) {
      const existing = wrongNotes.find(
        (n) =>
          n.testId === entry.testId &&
          n.correctAnswer.trim().toLowerCase() === entry.correctAnswer.trim().toLowerCase() &&
          n.contextText === entry.contextText
      );

      if (existing) {
        try {
          await updateDoc(doc(db, 'wrongNotes', existing.id), {
            lastUserAnswer: entry.userAnswer.trim().slice(0, 200),
            wrongCount: Math.min(1000, existing.wrongCount + 1),
            correctStreak: 0,
            status: 'active',
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `wrongNotes/${existing.id}`);
        }
      } else {
        const id = `wn_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        try {
          await setDoc(doc(db, 'wrongNotes', id), {
            id,
            ownerId: user.uid,
            testId: sanitizeId(entry.testId),
            testTitle: entry.testTitle.trim().slice(0, 120) || '테스트',
            subject: entry.subject.trim().slice(0, 60) || '일반 학습',
            contextText: entry.contextText.trim().slice(0, 1500) || '문항',
            correctAnswer: entry.correctAnswer.trim().slice(0, 200) || '정답',
            lastUserAnswer: entry.userAnswer.trim().slice(0, 200),
            explanation: entry.explanation.trim().slice(0, 600),
            wrongCount: 1,
            correctStreak: 0,
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, `wrongNotes/${id}`);
        }
      }
    }
  };

  const reviewWrongNoteAttempt = async (
    note: WrongNote,
    isCorrect: boolean,
    userAnswer: string
  ) => {
    if (!user) return;
    const nextStreak = isCorrect ? Math.min(100, note.correctStreak + 1) : 0;
    const nextWrongCount = isCorrect ? note.wrongCount : Math.min(1000, note.wrongCount + 1);
    const nextStatus: 'active' | 'mastered' = nextStreak >= 2 ? 'mastered' : 'active';
    try {
      await updateDoc(doc(db, 'wrongNotes', note.id), {
        lastUserAnswer: userAnswer.slice(0, 200),
        wrongCount: nextWrongCount,
        correctStreak: nextStreak,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `wrongNotes/${note.id}`);
    }
  };

  const toggleWrongNoteStatus = async (note: WrongNote) => {
    if (!user) return;
    const nextStatus: 'active' | 'mastered' = note.status === 'active' ? 'mastered' : 'active';
    try {
      await updateDoc(doc(db, 'wrongNotes', note.id), {
        lastUserAnswer: note.lastUserAnswer,
        wrongCount: note.wrongCount,
        correctStreak: nextStatus === 'mastered' ? Math.max(2, note.correctStreak) : 0,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `wrongNotes/${note.id}`);
    }
  };

  const deleteWrongNote = async (noteId: string) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'wrongNotes', noteId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `wrongNotes/${noteId}`);
    }
  };

  const createOrUpdateShareLink = async (test: BlankTest): Promise<string> => {
    if (!user) throw new Error('로그인이 필요합니다.');
    const shareId = test.shareId || `sh_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const authorName = (profile?.displayName || user.displayName || '친구').slice(0, 100);

    try {
      const shareRef = doc(db, 'sharedTests', shareId);
      const existingSnap = await getDoc(shareRef);
      const boundedItems = clampItems(test.items);

      if (existingSnap.exists()) {
        await updateDoc(shareRef, {
          title: test.title.slice(0, 120),
          subject: test.subject.slice(0, 60),
          totalBlanks: test.totalBlanks,
          items: boundedItems,
          authorName,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(shareRef, {
          id: shareId,
          ownerId: user.uid,
          sourceTestId: test.id,
          authorName,
          title: test.title.slice(0, 120),
          subject: test.subject.slice(0, 60),
          totalBlanks: test.totalBlanks,
          items: boundedItems,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (test.shareId !== shareId) {
        await updateDoc(doc(db, 'tests', test.id), {
          shareId,
          updatedAt: serverTimestamp(),
        });
      }

      return shareId;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `sharedTests/${shareId}`);
    }
  };

  const forkSharedTest = async (shared: SharedTest): Promise<BlankTest> => {
    return saveNewTest({
      title: `${shared.title} (공유 복사본)`.slice(0, 120),
      subject: shared.subject,
      sourcePageCount: 0,
      items: shared.items,
    });
  };

  const publishToCommunity = async (
    test: BlankTest,
    description = ''
  ): Promise<string> => {
    if (!user) throw new Error('로그인이 필요합니다.');
    const existingPost = test.communityPostId
      ? communityPosts.find((p) => p.id === test.communityPostId && p.ownerId === user.uid)
      : communityPosts.find((p) => p.sourceTestId === test.id && p.ownerId === user.uid);
    const postId =
      existingPost?.id ||
      `cp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const authorName = (profile?.displayName || user.displayName || '학습자')
      .trim()
      .slice(0, 100) || '학습자';
    const boundedItems = clampItems(test.items);
    const totalBlanks = Math.max(
      1,
      Math.min(1000, boundedItems.reduce((acc, it) => acc + it.blanks.length, 0))
    );
    const itemCount = Math.max(1, Math.min(80, boundedItems.length));
    const quizStyle: 'blank' | 'exam' = boundedItems.every(
      (it) => it.questionType && it.questionType !== 'blank'
    )
      ? 'exam'
      : 'blank';
    const cleanDescription = description.trim().slice(0, 300);

    try {
      const postRef = doc(db, 'communityPosts', postId);

      if (existingPost) {
        await updateDoc(postRef, {
          authorName,
          title: test.title.trim().slice(0, 120) || '커뮤니티 테스트',
          subject: test.subject.trim().slice(0, 60) || '일반 학습',
          description: cleanDescription,
          quizStyle,
          totalBlanks,
          itemCount,
          items: boundedItems,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(postRef, {
          id: postId,
          ownerId: user.uid,
          sourceTestId: sanitizeId(test.id),
          authorName,
          title: test.title.trim().slice(0, 120) || '커뮤니티 테스트',
          subject: test.subject.trim().slice(0, 60) || '일반 학습',
          description: cleanDescription,
          quizStyle,
          totalBlanks,
          itemCount,
          visibility: 'public',
          items: boundedItems,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (test.communityPostId !== postId) {
        await updateDoc(doc(db, 'tests', test.id), {
          communityPostId: postId,
          updatedAt: serverTimestamp(),
        });
      }

      return postId;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `communityPosts/${postId}`);
    }
  };

  const unpublishFromCommunity = async (
    postId: string,
    sourceTestId?: string
  ): Promise<void> => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'communityPosts', postId));
      const matchedTest =
        tests.find((t) => t.id === sourceTestId) ||
        tests.find((t) => t.communityPostId === postId);
      if (matchedTest) {
        await updateDoc(doc(db, 'tests', matchedTest.id), {
          communityPostId: deleteField(),
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `communityPosts/${postId}`);
    }
  };

  const forkCommunityPost = async (post: CommunityPost): Promise<BlankTest> => {
    return saveNewTest({
      title: `${post.title} (커뮤니티)`.slice(0, 120),
      subject: post.subject,
      sourcePageCount: 0,
      items: post.items,
    });
  };

  const saveAiInsight = async (insight: {
    summaryFeedback: string;
    strengths: string[];
    focusAreas: string[];
    recommendedMinutes: number;
    recommendedBlanks: number;
    routineTip: string;
  }) => {
    if (!user) return;
    const id = `insight_${user.uid}`;
    const dateKey = getLocalDateKey();
    const ref = doc(db, 'aiInsights', id);
    try {
      const cleanStrengths = (insight.strengths.length > 0 ? insight.strengths : ['꾸준한 학습'])
        .slice(0, 5)
        .map((s) => String(s).slice(0, 200));
      const cleanFocus = (insight.focusAreas.length > 0 ? insight.focusAreas : ['오답 복습'])
        .slice(0, 5)
        .map((s) => String(s).slice(0, 200));

      if (latestInsight && latestInsight.id === id) {
        await updateDoc(ref, {
          dateKey,
          summaryFeedback: insight.summaryFeedback.slice(0, 2000),
          strengths: cleanStrengths,
          focusAreas: cleanFocus,
          recommendedMinutes: Math.min(300, Math.max(10, Math.round(insight.recommendedMinutes))),
          recommendedBlanks: Math.min(500, Math.max(5, Math.round(insight.recommendedBlanks))),
          routineTip: insight.routineTip.slice(0, 600),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          id,
          ownerId: user.uid,
          dateKey,
          summaryFeedback: insight.summaryFeedback.slice(0, 2000),
          strengths: cleanStrengths,
          focusAreas: cleanFocus,
          recommendedMinutes: Math.min(300, Math.max(10, Math.round(insight.recommendedMinutes))),
          recommendedBlanks: Math.min(500, Math.max(5, Math.round(insight.recommendedBlanks))),
          routineTip: insight.routineTip.slice(0, 600),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `aiInsights/${id}`);
    }
  };

  const saveMaintenanceConfig = async (
    next: Omit<SystemMaintenanceConfig, 'id' | 'updatedBy' | 'updatedAt'>
  ) => {
    if (!user || !isAdmin) throw new Error('관리자 권한이 필요합니다.');
    const ref = doc(db, 'systemSettings', 'maintenance');
    const cleanPayload = {
      globalMaintenance: Boolean(next.globalMaintenance),
      maintenanceMessage:
        next.maintenanceMessage.trim().slice(0, 300) ||
        '서비스 점검 중입니다. 잠시 후 다시 이용해 주세요.',
      disableAiQuiz: Boolean(next.disableAiQuiz),
      disableLocalCreate: Boolean(next.disableLocalCreate),
      disableCommunity: Boolean(next.disableCommunity),
      disableStudy: Boolean(next.disableStudy),
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    };

    try {
      if (maintenanceDocExists) {
        await updateDoc(ref, cleanPayload);
      } else {
        await setDoc(ref, {
          id: 'maintenance',
          ...cleanPayload,
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'systemSettings/maintenance');
    }
  };

  const adminUpdateCommunityPost = async (
    post: CommunityPost,
    updates: {
      title?: string;
      subject?: string;
      description?: string;
      visibility?: 'public' | 'hidden';
    }
  ) => {
    if (!user || !isAdmin) throw new Error('관리자 권한이 필요합니다.');
    try {
      await updateDoc(doc(db, 'communityPosts', post.id), {
        title: (updates.title ?? post.title).trim().slice(0, 120) || '커뮤니티 테스트',
        subject: (updates.subject ?? post.subject).trim().slice(0, 60) || '일반 학습',
        description: (updates.description ?? post.description).trim().slice(0, 300),
        visibility: updates.visibility ?? post.visibility,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `communityPosts/${post.id}`);
    }
  };

  const adminDeleteCommunityPost = async (postId: string) => {
    if (!user || !isAdmin) throw new Error('관리자 권한이 필요합니다.');
    try {
      await deleteDoc(doc(db, 'communityPosts', postId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `communityPosts/${postId}`);
    }
  };

  const grantAdminRole = async (targetUid: string, targetEmail: string) => {
    if (!user || !isPrimaryAdmin) throw new Error('최고 관리자 권한이 필요합니다.');
    const safeUid = sanitizeId(targetUid.trim());
    if (!safeUid) throw new Error('유효한 사용자 UID를 입력해 주세요.');
    try {
      await setDoc(doc(db, 'admins', safeUid), {
        id: safeUid,
        email: targetEmail.trim().slice(0, 200),
        grantedBy: user.uid,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `admins/${safeUid}`);
    }
  };

  const revokeAdminRole = async (targetUid: string) => {
    if (!user || !isPrimaryAdmin) throw new Error('최고 관리자 권한이 필요합니다.');
    try {
      await deleteDoc(doc(db, 'admins', targetUid));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `admins/${targetUid}`);
    }
  };

  const createQnaQuestion = async (params: {
    category: QnaCategory;
    subject: string;
    title: string;
    body: string;
  }): Promise<string> => {
    if (!user) throw new Error('로그인이 필요합니다.');
    const cleanTitle = params.title.trim().slice(0, 120);
    const cleanBody = params.body.trim().slice(0, 3000);
    if (!cleanTitle || !cleanBody) {
      throw new Error('질문 제목과 내용을 모두 입력해 주세요.');
    }
    const cleanSubject = params.subject.trim().slice(0, 60) || '일반';
    const validCategories: QnaCategory[] = ['study', 'question', 'suggestion', 'bug'];
    const safeCategory: QnaCategory = validCategories.includes(params.category)
      ? params.category
      : 'question';
    const authorName =
      (profile?.displayName || user.displayName || '학습자').trim().slice(0, 100) || '학습자';
    const id = `q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    try {
      await setDoc(doc(db, 'qnaQuestions', id), {
        id,
        ownerId: user.uid,
        authorName,
        category: safeCategory,
        subject: cleanSubject,
        title: cleanTitle,
        body: cleanBody,
        status: 'open',
        visibility: 'public',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await awardProgression({
        xpDelta: 15,
        spDelta: 10,
        reason: '질문 등록 완료',
      });
      return id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `qnaQuestions/${id}`);
    }
  };

  const resolveQnaQuestion = async (question: QnaQuestion) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'qnaQuestions', question.id), {
        status: 'resolved',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `qnaQuestions/${question.id}`);
    }
  };

  const adminToggleQnaStatus = async (question: QnaQuestion) => {
    if (!user || !isAdmin) throw new Error('관리자 권한이 필요합니다.');
    const nextStatus = question.status === 'open' ? 'resolved' : 'open';
    try {
      await updateDoc(doc(db, 'qnaQuestions', question.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `qnaQuestions/${question.id}`);
    }
  };

  const adminToggleQnaVisibility = async (question: QnaQuestion) => {
    if (!user || !isAdmin) throw new Error('관리자 권한이 필요합니다.');
    const nextVisibility = question.visibility === 'public' ? 'hidden' : 'public';
    try {
      await updateDoc(doc(db, 'qnaQuestions', question.id), {
        visibility: nextVisibility,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `qnaQuestions/${question.id}`);
    }
  };

  const deleteQnaQuestion = async (questionId: string) => {
    if (!user) return;
    try {
      const relatedAnswers = allQnaAnswers.filter((a) => a.questionId === questionId);
      for (const ans of relatedAnswers) {
        if (isAdmin || ans.ownerId === user.uid) {
          await deleteDoc(doc(db, 'qnaAnswers', ans.id)).catch(() => undefined);
        }
      }
      await deleteDoc(doc(db, 'qnaQuestions', questionId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `qnaQuestions/${questionId}`);
    }
  };

  const createQnaAnswer = async (params: {
    questionId: string;
    body: string;
    asAdmin?: boolean;
  }): Promise<string> => {
    if (!user) throw new Error('로그인이 필요합니다.');
    const cleanBody = params.body.trim().slice(0, 3000);
    if (!cleanBody) {
      throw new Error('답변 내용을 입력해 주세요.');
    }
    const cleanQuestionId = sanitizeId(params.questionId);
    const authorName =
      (profile?.displayName || user.displayName || '학습자').trim().slice(0, 100) || '학습자';
    const isAdminReply = Boolean(params.asAdmin && isAdmin);
    const id = `ans_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    try {
      await setDoc(doc(db, 'qnaAnswers', id), {
        id,
        questionId: cleanQuestionId,
        ownerId: user.uid,
        authorName,
        isAdminReply,
        body: cleanBody,
        visibility: 'public',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const targetQ = allQnaQuestions.find((q) => q.id === cleanQuestionId);
      if (targetQ && targetQ.ownerId !== user.uid) {
        await awardMissionCoins('answer_qna', cleanQuestionId, '질문에 답변하기 미션 완료');
        await awardProgression({
          xpDelta: 25,
          spDelta: 20,
          reason: 'Q&A 답변 작성 완료',
        });
      }

      return id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `qnaAnswers/${id}`);
    }
  };

  const deleteQnaAnswer = async (answerId: string) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'qnaAnswers', answerId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `qnaAnswers/${answerId}`);
    }
  };

  // --- Friends ---
  const addFriendByCode = async (rawCodeOrUid: string): Promise<LearnerProfile> => {
    if (!user || !emailVerified) throw new Error('로그인이 필요합니다.');
    const normalized = rawCodeOrUid.trim().toUpperCase();
    if (!normalized) throw new Error('친구의 코드 또는 UID를 입력해 주세요.');

    let target =
      allLearnerProfiles.find(
        (p) => p.friendCode.toUpperCase() === normalized || p.ownerId.toUpperCase() === normalized
      ) || null;

    if (!target) {
      const candidateUid = sanitizeId(rawCodeOrUid.trim());
      if (candidateUid) {
        try {
          const snap = await getDoc(doc(db, 'learnerProfiles', candidateUid));
          if (snap.exists()) {
            target = snap.data() as LearnerProfile;
          }
        } catch {
          // Ignore invalid lookup
        }
      }
    }

    if (!target) {
      throw new Error('해당 친구 코드를 가진 사용자를 찾을 수 없습니다. 상대방이 최소 1회 로그인했는지 확인해 주세요.');
    }
    if (target.ownerId === user.uid) {
      throw new Error('본인 계정은 친구로 추가할 수 없습니다.');
    }
    if (friends.some((f) => f.friendUid === target!.ownerId)) {
      throw new Error(`${target.displayName}님은 이미 친구 목록에 있습니다.`);
    }

    try {
      await setDoc(doc(db, 'users', user.uid, 'friends', target.ownerId), {
        id: target.ownerId,
        ownerId: user.uid,
        friendUid: target.ownerId,
        friendCode: target.friendCode,
        displayName: (target.displayName || '학습자').slice(0, 100),
        createdAt: serverTimestamp(),
      });
      return target;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}/friends/${target.ownerId}`);
    }
  };

  const removeFriend = async (friendUid: string) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'friends', friendUid));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${user.uid}/friends/${friendUid}`);
    }
  };

  // --- Admin Events ---
  const createEvent = async (params: {
    title: string;
    category: EventCategory;
    summary: string;
    content: string;
    rewardText: string;
    startDate: string;
    endDate: string;
    pinned: boolean;
    visibility: 'public' | 'hidden';
  }): Promise<string> => {
    if (!user || !isAdmin) throw new Error('관리자 권한이 필요합니다.');
    const cleanTitle = params.title.trim().slice(0, 120);
    const cleanSummary = params.summary.trim().slice(0, 240);
    const cleanContent = params.content.trim().slice(0, 4000);
    if (!cleanTitle || !cleanSummary || !cleanContent) {
      throw new Error('제목, 요약, 본문을 모두 입력해 주세요.');
    }
    const id = `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const authorName =
      (profile?.displayName || user.displayName || '관리자').trim().slice(0, 100) || '관리자';

    try {
      await setDoc(doc(db, 'events', id), {
        id,
        authorId: user.uid,
        authorName,
        title: cleanTitle,
        category: params.category,
        summary: cleanSummary,
        content: cleanContent,
        rewardText: params.rewardText.trim().slice(0, 160),
        startDate: params.startDate,
        endDate: params.endDate,
        pinned: Boolean(params.pinned),
        visibility: params.visibility === 'hidden' ? 'hidden' : 'public',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `events/${id}`);
    }
  };

  const updateEvent = async (
    eventId: string,
    updates: Partial<{
      title: string;
      category: EventCategory;
      summary: string;
      content: string;
      rewardText: string;
      startDate: string;
      endDate: string;
      pinned: boolean;
      visibility: 'public' | 'hidden';
    }>
  ) => {
    if (!user || !isAdmin) throw new Error('관리자 권한이 필요합니다.');
    const existing = allEvents.find((e) => e.id === eventId);
    if (!existing) throw new Error('이벤트를 찾을 수 없습니다.');

    try {
      await updateDoc(doc(db, 'events', eventId), {
        authorName: (profile?.displayName || existing.authorName || '관리자').slice(0, 100),
        title: (updates.title ?? existing.title).trim().slice(0, 120) || existing.title,
        category: updates.category ?? existing.category,
        summary: (updates.summary ?? existing.summary).trim().slice(0, 240) || existing.summary,
        content: (updates.content ?? existing.content).trim().slice(0, 4000) || existing.content,
        rewardText: (updates.rewardText ?? existing.rewardText).trim().slice(0, 160),
        startDate: updates.startDate ?? existing.startDate,
        endDate: updates.endDate ?? existing.endDate,
        pinned: updates.pinned ?? existing.pinned,
        visibility: updates.visibility ?? existing.visibility,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `events/${eventId}`);
    }
  };

  const deleteEvent = async (eventId: string) => {
    if (!user || !isAdmin) throw new Error('관리자 권한이 필요합니다.');
    try {
      await deleteDoc(doc(db, 'events', eventId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `events/${eventId}`);
    }
  };

  // --- Friend Battles ---
  const createBattle = async (params: {
    test: BlankTest;
    questionCount: number;
    isPublic: boolean;
    targetFriendId?: string;
  }): Promise<FriendBattle> => {
    if (!user || !emailVerified) throw new Error('로그인이 필요합니다.');
    const bounded = clampItems(params.test.items).slice(0, Math.min(15, Math.max(1, params.questionCount)));
    if (bounded.length === 0) {
      throw new Error('대결에 사용할 수 있는 문항이 없습니다.');
    }

    const battleId = `bat_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const inviteCode = generateBattleInviteCode();
    const creatorName =
      (myLearnerProfile?.displayName || profile?.displayName || user.displayName || '학습자')
        .trim()
        .slice(0, 100) || '학습자';
    const creatorLevel = myLearnerProfile?.level || 1;
    const creatorTier: StudyTierId = calculateTierProgress(myLearnerProfile?.sp || 0).tier;
    const cleanTargetFriendId = params.targetFriendId ? sanitizeId(params.targetFriendId) : '';

    const payload = {
      id: battleId,
      inviteCode,
      isPublic: Boolean(params.isPublic),
      visibility: 'public' as const,
      creatorId: user.uid,
      creatorName,
      creatorLevel,
      creatorTier,
      opponentId: '',
      opponentName: '',
      opponentLevel: 0,
      opponentTier: '' as const,
      targetFriendId: cleanTargetFriendId,
      testTitle: params.test.title.trim().slice(0, 120) || '대결 퀴즈',
      subject: params.test.subject.trim().slice(0, 60) || '일반 학습',
      questionCount: bounded.length,
      items: bounded,
      status: 'waiting' as const,
      creatorSubmitted: false,
      creatorScore: 0,
      creatorCorrect: 0,
      creatorDurationSec: 0,
      opponentSubmitted: false,
      opponentScore: 0,
      opponentCorrect: 0,
      opponentDurationSec: 0,
      winnerId: '',
      creatorRewardClaimed: false,
      opponentRewardClaimed: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'battles', battleId), payload);
      return payload as unknown as FriendBattle;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `battles/${battleId}`);
    }
  };

  const joinBattle = async (battleId: string): Promise<FriendBattle> => {
    if (!user || !emailVerified) throw new Error('로그인이 필요합니다.');
    const opponentName =
      (myLearnerProfile?.displayName || profile?.displayName || user.displayName || '도전자')
        .trim()
        .slice(0, 100) || '도전자';
    const opponentLevel = myLearnerProfile?.level || 1;
    const opponentTier: StudyTierId = calculateTierProgress(myLearnerProfile?.sp || 0).tier;
    const battleRef = doc(db, 'battles', battleId);

    try {
      const updated = await runTransaction(db, async (tx) => {
        const snap = await tx.get(battleRef);
        if (!snap.exists()) {
          throw new Error('대결 방을 찾을 수 없습니다.');
        }
        const current = snap.data() as FriendBattle;
        if (current.creatorId === user.uid || current.opponentId === user.uid) {
          return current;
        }
        if (current.status !== 'waiting' || current.opponentId !== '') {
          throw new Error('이미 다른 도전자와 진행 중이거나 종료된 대결입니다.');
        }
        if (current.targetFriendId && current.targetFriendId !== user.uid) {
          throw new Error('지정된 친구만 입장할 수 있는 대결방입니다.');
        }
        tx.update(battleRef, {
          opponentId: user.uid,
          opponentName,
          opponentLevel,
          opponentTier,
          status: 'in_progress',
          updatedAt: serverTimestamp(),
        });
        return {
          ...current,
          opponentId: user.uid,
          opponentName,
          opponentLevel,
          opponentTier,
          status: 'in_progress' as const,
        };
      });
      return updated;
    } catch (error) {
      if (error instanceof Error && !error.message.includes('Firebase')) {
        throw error;
      }
      handleFirestoreError(error, OperationType.UPDATE, `battles/${battleId}`);
    }
  };

  const joinBattleByInviteCode = async (rawCode: string): Promise<FriendBattle> => {
    const code = rawCode.trim().toUpperCase();
    if (!code) throw new Error('대결 초대 코드를 입력해 주세요.');
    const found = allBattles.find((b) => b.inviteCode.toUpperCase() === code && b.visibility === 'public');
    if (!found) {
      throw new Error('해당 초대 코드와 일치하는 대결 방을 찾을 수 없습니다.');
    }
    return joinBattle(found.id);
  };

  const submitBattleResult = async (params: {
    battleId: string;
    score: number;
    correctCount: number;
    durationSeconds: number;
  }): Promise<FriendBattle> => {
    if (!user || !emailVerified) throw new Error('로그인이 필요합니다.');
    const safeScore = Math.min(100, Math.max(0, Math.round(params.score)));
    const safeCorrect = Math.min(100, Math.max(0, Math.round(params.correctCount)));
    const safeDuration = Math.min(3600, Math.max(1, Math.round(params.durationSeconds)));
    const battleRef = doc(db, 'battles', params.battleId);

    try {
      const updated = await runTransaction(db, async (tx) => {
        const snap = await tx.get(battleRef);
        if (!snap.exists()) throw new Error('대결 방을 찾을 수 없습니다.');
        const current = snap.data() as FriendBattle;
        const isCreator = current.creatorId === user.uid;
        const isOpponent = current.opponentId === user.uid;
        if (!isCreator && !isOpponent) {
          throw new Error('이 대결의 참가자가 아닙니다.');
        }

        const resolveWinner = (
          cScore: number,
          cSec: number,
          oScore: number,
          oSec: number
        ): string => {
          if (cScore > oScore) return current.creatorId;
          if (oScore > cScore) return current.opponentId;
          if (cSec < oSec) return current.creatorId;
          if (oSec < cSec) return current.opponentId;
          return 'draw';
        };

        if (isCreator) {
          if (current.creatorSubmitted) return current;
          const bothDone = current.opponentSubmitted && current.opponentId !== '';
          const winnerId = bothDone
            ? resolveWinner(safeScore, safeDuration, current.opponentScore, current.opponentDurationSec)
            : '';
          const nextStatus = bothDone ? 'completed' : current.status;
          tx.update(battleRef, {
            creatorSubmitted: true,
            creatorScore: safeScore,
            creatorCorrect: safeCorrect,
            creatorDurationSec: safeDuration,
            status: nextStatus,
            winnerId,
            updatedAt: serverTimestamp(),
          });
          return {
            ...current,
            creatorSubmitted: true,
            creatorScore: safeScore,
            creatorCorrect: safeCorrect,
            creatorDurationSec: safeDuration,
            status: nextStatus,
            winnerId,
          };
        }

        if (current.opponentSubmitted) return current;
        const bothDone = current.creatorSubmitted;
        const winnerId = bothDone
          ? resolveWinner(current.creatorScore, current.creatorDurationSec, safeScore, safeDuration)
          : '';
        const nextStatus = bothDone ? 'completed' : current.status;
        tx.update(battleRef, {
          opponentSubmitted: true,
          opponentScore: safeScore,
          opponentCorrect: safeCorrect,
          opponentDurationSec: safeDuration,
          status: nextStatus,
          winnerId,
          updatedAt: serverTimestamp(),
        });
        return {
          ...current,
          opponentSubmitted: true,
          opponentScore: safeScore,
          opponentCorrect: safeCorrect,
          opponentDurationSec: safeDuration,
          status: nextStatus,
          winnerId,
        };
      });
      return updated;
    } catch (error) {
      if (error instanceof Error && !error.message.includes('Firebase')) {
        throw error;
      }
      handleFirestoreError(error, OperationType.UPDATE, `battles/${params.battleId}`);
    }
  };

  const claimBattleReward = async (battle: FriendBattle) => {
    if (!user || !emailVerified) throw new Error('로그인이 필요합니다.');
    if (battle.status !== 'completed') {
      throw new Error('상대방이 아직 대결을 완료하지 않았습니다.');
    }
    const isCreator = battle.creatorId === user.uid;
    const isOpponent = battle.opponentId === user.uid;
    if (!isCreator && !isOpponent) throw new Error('참가자만 보상을 수령할 수 있습니다.');
    if ((isCreator && battle.creatorRewardClaimed) || (isOpponent && battle.opponentRewardClaimed)) {
      return;
    }

    const battleRef = doc(db, 'battles', battle.id);
    try {
      await updateDoc(
        battleRef,
        isCreator
          ? { creatorRewardClaimed: true, updatedAt: serverTimestamp() }
          : { opponentRewardClaimed: true, updatedAt: serverTimestamp() }
      );

      const outcome: 'win' | 'draw' | 'loss' =
        battle.winnerId === 'draw'
          ? 'draw'
          : battle.winnerId === user.uid
            ? 'win'
            : 'loss';
      const reward = computeBattleReward(outcome);
      await awardProgression({
        xpDelta: reward.xp,
        spDelta: reward.sp,
        battlePlayedDelta: 1,
        battleWinDelta: outcome === 'win' ? 1 : 0,
        battleLossDelta: outcome === 'loss' ? 1 : 0,
        reason:
          outcome === 'win'
            ? '친구 대결 승리 보상'
            : outcome === 'draw'
              ? '친구 대결 무승부 보상'
              : '친구 대결 참여 보상',
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `battles/${battle.id}`);
    }
  };

  const cancelBattle = async (battleId: string) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'battles', battleId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `battles/${battleId}`);
    }
  };

  const adminToggleBattleVisibility = async (battle: FriendBattle) => {
    if (!user || !isAdmin) throw new Error('관리자 권한이 필요합니다.');
    try {
      await updateDoc(doc(db, 'battles', battle.id), {
        visibility: battle.visibility === 'public' ? 'hidden' : 'public',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `battles/${battle.id}`);
    }
  };

  const adminUpdateLearnerProfile = async (
    targetUid: string,
    updates: {
      xp?: number;
      sp?: number;
      xpDelta?: number;
      spDelta?: number;
      visibility?: 'public' | 'hidden';
    }
  ): Promise<{
    prevXp: number;
    nextXp: number;
    prevSp: number;
    nextSp: number;
    level: number;
    tier: string;
  }> => {
    if (!user || !isAdmin) throw new Error('관리자 권한이 필요합니다.');
    const safeUid = sanitizeId(targetUid.trim());
    if (!safeUid) throw new Error('유효한 UID가 아닙니다.');
    const ref = doc(db, 'learnerProfiles', safeUid);
    try {
      const snap = await getDoc(ref);
      let prevXp = 0;
      let prevSp = 0;
      let prevVisibility: 'public' | 'hidden' = 'public';
      let createdNow = false;

      if (!snap.exists()) {
        const accSnap = await getDoc(doc(db, 'userAccounts', safeUid));
        const accData = accSnap.exists() ? (accSnap.data() as UserAccount) : null;
        prevVisibility = accData?.accountStatus === 'suspended' ? 'hidden' : 'public';
        const publicName = toPublicDisplayName(
          accData?.displayName,
          accData?.email ? accData.email.split('@')[0] : undefined
        );
        await setDoc(ref, {
          id: safeUid,
          ownerId: safeUid,
          displayName: publicName,
          friendCode: buildFriendCode(safeUid),
          xp: 0,
          level: 1,
          sp: 0,
          tier: 'bronze_3',
          battleWins: 0,
          battleLosses: 0,
          battlePlayed: 0,
          totalStudiedBlanks: 0,
          testsCreated: 0,
          visibility: prevVisibility,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        createdNow = true;
      } else {
        const prev = snap.data() as LearnerProfile;
        prevXp = Number(prev.xp || 0);
        prevSp = Number(prev.sp || 0);
        prevVisibility = prev.visibility;
      }

      const nextXp =
        typeof updates.xp === 'number'
          ? Math.min(10_000_000, Math.max(0, Math.round(updates.xp)))
          : typeof updates.xpDelta === 'number'
            ? Math.min(10_000_000, Math.max(0, Math.round(prevXp + updates.xpDelta)))
            : prevXp;
      const nextSp =
        typeof updates.sp === 'number'
          ? Math.min(10_000_000, Math.max(0, Math.round(updates.sp)))
          : typeof updates.spDelta === 'number'
            ? Math.min(10_000_000, Math.max(0, Math.round(prevSp + updates.spDelta)))
            : prevSp;
      const levelInfo = calculateLevelProgress(nextXp);
      const tierInfo = calculateTierProgress(nextSp);
      const nextVisibility = updates.visibility ?? prevVisibility;

      if (!createdNow || nextXp !== 0 || nextSp !== 0 || nextVisibility !== prevVisibility) {
        await updateDoc(ref, {
          xp: nextXp,
          level: levelInfo.level,
          sp: nextSp,
          tier: tierInfo.tier,
          visibility: nextVisibility,
          updatedAt: serverTimestamp(),
        });
      }

      return {
        prevXp,
        nextXp,
        prevSp,
        nextSp,
        level: levelInfo.level,
        tier: tierInfo.tier,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `learnerProfiles/${safeUid}`);
    }
  };

  return {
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
    coinTransactions,
    allUserAccounts,
    allLearnerProfiles,
    leaderboardProfiles,
    myLearnerProfile,
    friends,
    events,
    allEvents,
    battles,
    allBattles,
    lastRewardNotice,
    dismissRewardNotice: () => setLastRewardNotice(null),
    lastProgressionNotice,
    dismissProgressionNotice: () => setLastProgressionNotice(null),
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
    createOrUpdateShareLink,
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
    awardMissionCoins,
    spendAiCoins,
    adminUpdateUserAccount,
    adminLookupUserAccount,
    awardProgression,
    addFriendByCode,
    removeFriend,
    createEvent,
    updateEvent,
    deleteEvent,
    createBattle,
    joinBattle,
    joinBattleByInviteCode,
    submitBattleResult,
    claimBattleReward,
    cancelBattle,
    adminToggleBattleVisibility,
    adminUpdateLearnerProfile,
    syncAllRegisteredMembersToLeaderboard,
    getTierLabel: (tierId: string) => getTierDefinition(tierId).label,
  };
}
