import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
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
  googleProvider,
  handleFirestoreError,
} from '../firebase';
import type { UserProfile } from '../types';
import { getLocalDateKey } from '../utils/koreanNormalize';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  profile: UserProfile | null;
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  authError: string | null;
  signingIn: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  updateDailyGoals: (minutes: number, blanks: number) => Promise<void>;
  recordStudyStreak: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [hasAdminDoc, setHasAdminDoc] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const isPrimaryAdmin = Boolean(
    user?.emailVerified && user?.email === '2004ttgg@gmail.com'
  );
  const isAdmin = isPrimaryAdmin || Boolean(user?.emailVerified && hasAdminDoc);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfile(null);
        setHasAdminDoc(false);
        return;
      }

      const profilePath = `users/${nextUser.uid}/profile/public`;
      const privatePath = `users/${nextUser.uid}/private/info`;

      try {
        const profileRef = doc(db, 'users', nextUser.uid, 'profile', 'public');
        const profileSnap = await getDoc(profileRef);
        if (!profileSnap.exists()) {
          const safeName = (nextUser.displayName || nextUser.email?.split('@')[0] || '학습자').slice(0, 100);
          await setDoc(profileRef, {
            ownerId: nextUser.uid,
            displayName: safeName,
            dailyGoalMinutes: 30,
            dailyGoalBlanks: 25,
            streakDays: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const privateRef = doc(db, 'users', nextUser.uid, 'private', 'info');
        const privateSnap = await getDoc(privateRef);
        if (!privateSnap.exists() && nextUser.email) {
          await setDoc(privateRef, {
            ownerId: nextUser.uid,
            email: nextUser.email.slice(0, 200),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        if (error instanceof Error && error.message.includes('permission')) {
          handleFirestoreError(error, OperationType.WRITE, `${profilePath} | ${privatePath}`);
        }
      }

      try {
        const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
        setHasAdminDoc(adminSnap.exists());
      } catch {
        setHasAdminDoc(false);
      }
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    const profilePath = `users/${user.uid}/profile/public`;
    const profileRef = doc(db, 'users', user.uid, 'profile', 'public');

    const unsub = onSnapshot(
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

    return () => unsub();
  }, [authReady, user]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : '로그인 중 오류가 발생했습니다.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const signOutUser = async () => {
    await signOut(auth);
  };

  const updateDailyGoals = async (minutes: number, blanks: number) => {
    if (!user) return;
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
    if (!user || !profile) return;
    const today = getLocalDateKey();
    if (profile.lastStudyDate === today) return;

    const yesterdayDate = new Date();
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterday = getLocalDateKey(yesterdayDate);

    const nextStreak =
      profile.lastStudyDate === yesterday ? profile.streakDays + 1 : Math.max(1, profile.streakDays === 0 ? 1 : 1);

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

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        profile,
        isAdmin,
        isPrimaryAdmin,
        authError,
        signingIn,
        signInWithGoogle,
        signOutUser,
        updateDailyGoals,
        recordStudyStreak,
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
