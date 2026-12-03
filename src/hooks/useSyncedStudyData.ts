import { useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  query,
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
  BlankItem,
  BlankTest,
  CoinTransaction,
  CommunityPost,
  MissionKey,
  QnaAnswer,
  QnaCategory,
  QnaQuestion,
  SharedTest,
  StudyLog,
  SyncMetadataState,
  SystemMaintenanceConfig,
  UserAccount,
  WrongNote,
} from '../types';
import { getLocalDateKey, sanitizeId } from '../utils/koreanNormalize';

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
  const [txLoaded, setTxLoaded] = useState(false);
  const [qnaLoaded, setQnaLoaded] = useState(false);
  const [lastRewardNotice, setLastRewardNotice] = useState<{
    id: string;
    message: string;
    amount: number;
  } | null>(null);
  const processedQnaRewardsRef = useRef<Set<string>>(new Set());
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
      setTxLoaded(false);
      setQnaLoaded(false);
      processedQnaRewardsRef.current.clear();
      setMaintenanceConfig(DEFAULT_MAINTENANCE_CONFIG);
      setMaintenanceDocExists(false);
      setAdminRoles([]);
      setLoading(false);
      return;
    }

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
        },
        () => {
          setAllUserAccounts([]);
        }
      );
    } else {
      setAdminRoles([]);
      setAllUserAccounts([]);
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
      if (unsubAdmins) unsubAdmins();
      if (unsubAllAccounts) unsubAllAccounts();
    };
  }, [authReady, user, emailVerified, isPrimaryAdmin]);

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
    updates: { coins?: number; accountStatus?: AccountStatus; reason?: string }
  ) => {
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
    lastRewardNotice,
    dismissRewardNotice: () => setLastRewardNotice(null),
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
  };
}
