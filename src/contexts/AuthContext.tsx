import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
} from '../firebase';
import type { UserAccount, UserProfile } from '../types';
import { getLocalDateKey } from '../utils/koreanNormalize';
import { buildFriendCode } from '../utils/progression';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  emailVerified: boolean;
  profile: UserProfile | null;
  userAccount: UserAccount | null;
  accountReady: boolean;
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  authError: string | null;
  signingIn: boolean;
  clearAuthError: () => void;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (params: {
    email: string;
    password: string;
    displayName: string;
  }) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  updateDailyGoals: (minutes: number, blanks: number) => Promise<void>;
  recordStudyStreak: () => Promise<void>;
  completeTutorial: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error || '');

  if (code === 'auth/operation-not-allowed' || msg.includes('operation-not-allowed')) {
    return '현재 프로젝트의 Firebase 인증 설정에서 이메일/비밀번호 로그인이 아직 켜져 있지 않습니다. Firebase Console → Authentication → Sign-in method에서 "이메일/비밀번호" 제공업체를 먼저 활성화해 주세요.';
  }
  if (code === 'auth/email-already-in-use' || msg.includes('email-already-in-use')) {
    return '이미 가입된 이메일 주소입니다. 로그인 탭에서 비밀번호로 로그인하거나 비밀번호 재설정을 이용해 주세요.';
  }
  if (code === 'auth/invalid-email' || msg.includes('invalid-email')) {
    return '올바른 이메일 주소 형식으로 입력해 주세요.';
  }
  if (code === 'auth/weak-password' || msg.includes('weak-password')) {
    return '비밀번호는 영문·숫자·기호를 포함해 6자 이상으로 입력해 주세요.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    msg.includes('invalid-credential')
  ) {
    return '이메일 또는 비밀번호가 올바르지 않습니다.';
  }
  if (code === 'auth/too-many-requests' || msg.includes('too-many-requests')) {
    return '짧은 시간에 요청이 너무 많이 시도되었습니다. 잠시 후 다시 시도해 주세요.';
  }
  if (code === 'auth/user-disabled') {
    return '사용이 중지된 계정입니다. 관리자에게 문의해 주세요.';
  }
  if (code === 'auth/network-request-failed') {
    return '네트워크 연결 상태를 확인한 뒤 다시 시도해 주세요.';
  }
  return msg || '인증 처리 중 오류가 발생했습니다.';
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [verificationTick, setVerificationTick] = useState(0);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [accountReady, setAccountReady] = useState(false);
  const [hasAdminDoc, setHasAdminDoc] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const emailVerified = Boolean(user?.emailVerified);
  const isPrimaryAdmin = Boolean(emailVerified && user?.email === '2004ttgg@gmail.com');
  const isAdmin = isPrimaryAdmin || Boolean(emailVerified && hasAdminDoc);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfile(null);
        setUserAccount(null);
        setAccountReady(false);
        setHasAdminDoc(false);
      }
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setProfile(null);
      setUserAccount(null);
      setAccountReady(false);
      setHasAdminDoc(false);
      return;
    }

    let cancelled = false;
    setAccountReady(false);
    const profilePath = `users/${user.uid}/profile/public`;
    const privatePath = `users/${user.uid}/private/info`;
    const accountPath = `userAccounts/${user.uid}`;

    const safeName =
      (user.displayName || user.email?.split('@')[0] || '학습자').trim().slice(0, 100) || '학습자';
    const safeEmail = (user.email || `${user.uid}@local.blanknote`).trim().slice(0, 200);

    const initUserDocs = async () => {
      try {
        const profileRef = doc(db, 'users', user.uid, 'profile', 'public');
        const profileSnap = await getDoc(profileRef);
        if (!profileSnap.exists()) {
          await setDoc(profileRef, {
            ownerId: user.uid,
            displayName: safeName,
            dailyGoalMinutes: 30,
            dailyGoalBlanks: 25,
            streakDays: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const privateRef = doc(db, 'users', user.uid, 'private', 'info');
        const privateSnap = await getDoc(privateRef);
        if (!privateSnap.exists() && user.email) {
          await setDoc(privateRef, {
            ownerId: user.uid,
            email: safeEmail,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const accountRef = doc(db, 'userAccounts', user.uid);
        const accountSnap = await getDoc(accountRef);
        if (!accountSnap.exists()) {
          await setDoc(accountRef, {
            id: user.uid,
            ownerId: user.uid,
            displayName: safeName,
            email: safeEmail,
            coins: 0,
            accountStatus: 'active',
            tutorialCompleted: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const learnerRef = doc(db, 'learnerProfiles', user.uid);
        const learnerSnap = await getDoc(learnerRef);
        if (!learnerSnap.exists()) {
          const publicName =
            (safeName.includes('@') ? safeName.split('@')[0].trim() : safeName).slice(0, 100) ||
            '학습자';
          await setDoc(learnerRef, {
            id: user.uid,
            ownerId: user.uid,
            displayName: publicName,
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
        }
      } catch (error) {
        if (!cancelled && error instanceof Error && error.message.includes('permission')) {
          handleFirestoreError(error, OperationType.WRITE, `${profilePath} | ${privatePath} | ${accountPath}`);
        }
      }

      try {
        const adminSnap = await getDoc(doc(db, 'admins', user.uid));
        if (!cancelled) {
          setHasAdminDoc(adminSnap.exists());
        }
      } catch {
        if (!cancelled) {
          setHasAdminDoc(false);
        }
      }
    };

    void initUserDocs();

    const profileRef = doc(db, 'users', user.uid, 'profile', 'public');
    const unsubProfile = onSnapshot(
      profileRef,
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, profilePath);
      }
    );

    const accountRef = doc(db, 'userAccounts', user.uid);
    const unsubAccount = onSnapshot(
      accountRef,
      (snap) => {
        if (snap.exists()) {
          setUserAccount(snap.data() as UserAccount);
          setAccountReady(true);
        }
      },
      (error) => {
        setAccountReady(true);
        handleFirestoreError(error, OperationType.GET, accountPath);
      }
    );

    return () => {
      cancelled = true;
      unsubProfile();
      unsubAccount();
    };
  }, [authReady, user, verificationTick]);

  const clearAuthError = () => setAuthError(null);

  const signInWithEmail = async (email: string, password: string) => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const cleanEmail = email.trim();
      if (!cleanEmail || !password) {
        throw new Error('이메일과 비밀번호를 모두 입력해 주세요.');
      }
      await signInWithEmailAndPassword(auth, cleanEmail, password);
    } catch (error: unknown) {
      const formatted = formatFirebaseAuthError(error);
      setAuthError(formatted);
      throw new Error(formatted);
    } finally {
      setSigningIn(false);
    }
  };

  const signUpWithEmail = async (params: {
    email: string;
    password: string;
    displayName: string;
  }) => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const cleanEmail = params.email.trim();
      const cleanName = params.displayName.trim().slice(0, 100);
      if (!cleanEmail || !params.password || !cleanName) {
        throw new Error('닉네임, 이메일, 비밀번호를 모두 입력해 주세요.');
      }
      if (params.password.length < 6) {
        throw new Error('비밀번호는 6자 이상으로 설정해 주세요.');
      }

      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
      await updateProfile(cred.user, { displayName: cleanName });
      await sendEmailVerification(cred.user).catch(() => undefined);
      setUser(auth.currentUser);
      setVerificationTick((t) => t + 1);
    } catch (error: unknown) {
      const formatted = formatFirebaseAuthError(error);
      setAuthError(formatted);
      throw new Error(formatted);
    } finally {
      setSigningIn(false);
    }
  };

  const sendPasswordReset = async (email: string) => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const cleanEmail = email.trim();
      if (!cleanEmail) {
        throw new Error('비밀번호를 재설정할 이메일 주소를 입력해 주세요.');
      }
      await sendPasswordResetEmail(auth, cleanEmail);
    } catch (error: unknown) {
      const formatted = formatFirebaseAuthError(error);
      setAuthError(formatted);
      throw new Error(formatted);
    } finally {
      setSigningIn(false);
    }
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) throw new Error('로그인이 필요합니다.');
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (error: unknown) {
      throw new Error(formatFirebaseAuthError(error));
    }
  };

  const refreshVerificationStatus = async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current) return false;
    await current.reload();
    await current.getIdToken(true);
    const updated = auth.currentUser;
    setUser(updated);
    setVerificationTick((t) => t + 1);
    return Boolean(updated?.emailVerified);
  };

  const signOutUser = async () => {
    setAuthError(null);
    await signOut(auth);
  };

  const updateDailyGoals = async (minutes: number, blanks: number) => {
    if (!user || !user.emailVerified) return;
    const safeMinutes = Math.min(600, Math.max(5, Math.round(minutes)));
    const safeBlanks = Math.min(500, Math.max(1, Math.round(blanks)));
    const path = `users/${user.uid}/profile/public`;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'profile', 'public'), {
        dailyGoalMinutes: safeMinutes,
        dailyGoalBlanks: safeBlanks,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const recordStudyStreak = async () => {
    if (!user || !user.emailVerified || !profile) return;
    const today = getLocalDateKey();
    if (profile.lastStudyDate === today) return;

    const yesterdayDate = new Date();
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterday = getLocalDateKey(yesterdayDate);

    const nextStreak =
      profile.lastStudyDate === yesterday ? profile.streakDays + 1 : 1;

    const path = `users/${user.uid}/profile/public`;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'profile', 'public'), {
        streakDays: nextStreak,
        lastStudyDate: today,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const completeTutorial = async () => {
    if (!user || !user.emailVerified) return;
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(`blanknote_tutorial_done_${user.uid}`, '1');
      }
    } catch {
      // ignore storage quota
    }
    const path = `userAccounts/${user.uid}`;
    try {
      await updateDoc(doc(db, 'userAccounts', user.uid), {
        tutorialCompleted: true,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        emailVerified,
        profile,
        userAccount,
        accountReady,
        isAdmin,
        isPrimaryAdmin,
        authError,
        signingIn,
        clearAuthError,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
        refreshVerificationStatus,
        signOutUser,
        updateDailyGoals,
        recordStudyStreak,
        completeTutorial,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
