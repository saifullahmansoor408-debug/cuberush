import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import type { AlgCase } from '../cube/types';
import { BEGINNER_GUIDE_STEPS, type GuideStep } from '../data/beginnerGuide';
import { FINGER_TRICK_LESSONS, type FingerTrickLesson } from '../data/fingerTricks';
import { OLL_CASES } from '../data/ollCases';
import { CUBE_PATTERNS, type CubePattern } from '../data/patterns';
import { PLL_CASES } from '../data/pllCases';
import { auth, googleProvider, isAdminEmail } from './firebase';
import { subscribeCatalog, type PatternCategoryDoc } from './firebaseSync';

const AUTH_LAST_VISIT_KEY = 'cuberush_auth_last_visit';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days rolling window

function touchSession(): void {
  try {
    window.localStorage.setItem(AUTH_LAST_VISIT_KEY, String(Date.now()));
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

function clearSession(): void {
  try {
    window.localStorage.removeItem(AUTH_LAST_VISIT_KEY);
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

function isSessionExpired(): boolean {
  try {
    const raw = window.localStorage.getItem(AUTH_LAST_VISIT_KEY);
    if (!raw) return false;
    const lastVisit = Number(raw);
    if (!Number.isFinite(lastVisit) || lastVisit <= 0) return false;
    return Date.now() - lastVisit > SESSION_TTL_MS;
  } catch {
    return false;
  }
}

export function formatAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-not-found':
      return 'No account found with this email. Switch to Sign Up to create it first.';
    case 'auth/wrong-password':
      return 'Incorrect password. Please try again or use Forgot?';
    case 'auth/invalid-credential':
      return 'Incorrect email or password. If this account is not created yet, switch to Sign Up first.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/missing-password':
      return 'Please enter your password.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was cancelled.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Please allow popups and try again.';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      return `Add "${host}" to Firebase Console → Authentication → Settings → Authorized domains to enable Google Sign-In here.`;
    }
    case 'auth/account-exists-with-different-credential':
      return 'This email is already linked with another sign-in method.';
    case 'auth/network-request-failed':
      return 'Network error. Please check your internet connection.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled in Firebase Authentication yet.';
    default:
      return error instanceof Error ? error.message : 'Authentication failed. Please try again.';
  }
}

export interface AuthResult {
  ok: boolean;
  error?: string;
  notice?: string;
}

interface FirebaseContextValue {
  authReady: boolean;
  user: User | null;
  emailVerified: boolean;
  isAdmin: boolean;
  connected: boolean;
  patterns: CubePattern[];
  customCategories: PatternCategoryDoc[];
  ollCases: AlgCase[];
  pllCases: AlgCase[];
  fingerTricks: FingerTrickLesson[];
  guideSteps: GuideStep[];
  syncError: string | null;
  setSyncError: (msg: string | null) => void;
  signInWithGoogle: () => Promise<AuthResult>;
  signInWithEmail: (email: string, password: string) => Promise<AuthResult>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<AuthResult>;
  resetPassword: (email: string) => Promise<AuthResult>;
  resendVerificationEmail: () => Promise<AuthResult>;
  refreshAuthUser: () => Promise<AuthResult>;
  signOutUser: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [connected, setConnected] = useState(false);

  // Instant bundled defaults, seamlessly overridden by live Firestore snapshots
  const [patterns, setPatterns] = useState<CubePattern[]>(CUBE_PATTERNS);
  const [customCategories, setCustomCategories] = useState<PatternCategoryDoc[]>([]);
  const [algorithms, setAlgorithms] = useState<AlgCase[]>(() => [
    ...OLL_CASES,
    ...PLL_CASES,
  ]);
  const [fingerTricks, setFingerTricks] = useState<FingerTrickLesson[]>(
    FINGER_TRICK_LESSONS
  );
  const [guideSteps, setGuideSteps] = useState<GuideStep[]>(BEGINNER_GUIDE_STEPS);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      if (nextUser) {
        if (isSessionExpired()) {
          clearSession();
          setUser(null);
          setEmailVerified(false);
          setAuthReady(true);
          void signOut(auth).catch(() => {});
          return;
        }
        // User visited while signed in -> reset the 30-day rolling cache timer
        touchSession();
        setUser(nextUser);
        setEmailVerified(Boolean(nextUser.emailVerified));
      } else {
        clearSession();
        setUser(null);
        setEmailVerified(false);
      }
      setAuthReady(true);
    });

    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const current = auth.currentUser;
      if (!current) return;
      if (isSessionExpired()) {
        clearSession();
        void signOut(auth).catch(() => {});
      } else {
        touchSession();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      unsub();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    const unsub = subscribeCatalog(
      (patch) => {
        if (patch.patterns && patch.patterns.length > 0) setPatterns(patch.patterns);
        if (patch.categories) setCustomCategories(patch.categories);
        if (patch.algorithms && patch.algorithms.length > 0) setAlgorithms(patch.algorithms);
        if (patch.fingerTricks && patch.fingerTricks.length > 0)
          setFingerTricks(patch.fingerTricks);
        if (patch.guideSteps && patch.guideSteps.length > 0) setGuideSteps(patch.guideSteps);
      },
      (isConnected, err) => {
        setConnected(isConnected);
        if (err && !isConnected) {
          setSyncError(err);
        }
      }
    );
    return unsub;
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<AuthResult> => {
    setSyncError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      touchSession();
      setUser(cred.user);
      setEmailVerified(Boolean(cred.user.emailVerified));
      return { ok: true };
    } catch (error) {
      return { ok: false, error: formatAuthError(error) };
    }
  }, []);

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      setSyncError(null);
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        touchSession();
        setUser(cred.user);
        setEmailVerified(Boolean(cred.user.emailVerified));
        return { ok: true };
      } catch (error) {
        return { ok: false, error: formatAuthError(error) };
      }
    },
    []
  );

  const signUpWithEmail = useCallback(
    async (name: string, email: string, password: string): Promise<AuthResult> => {
      setSyncError(null);
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        touchSession();
        const trimmedName = name.trim();
        if (trimmedName) {
          await updateProfile(cred.user, { displayName: trimmedName });
        }
        let verificationNotice = 'Account created! Please check your email to verify and enable cloud sync.';
        try {
          await sendEmailVerification(cred.user);
        } catch {
          verificationNotice = 'Account created! You can resend the verification email from your profile.';
        }
        setUser(auth.currentUser ?? cred.user);
        setEmailVerified(Boolean(cred.user.emailVerified));
        return { ok: true, notice: verificationNotice };
      } catch (error) {
        return { ok: false, error: formatAuthError(error) };
      }
    },
    []
  );

  const resetPassword = useCallback(async (email: string): Promise<AuthResult> => {
    const trimmed = email.trim();
    if (!trimmed) {
      return { ok: false, error: 'Enter your email address first to reset your password.' };
    }
    try {
      await sendPasswordResetEmail(auth, trimmed);
      return { ok: true, notice: 'Password reset link sent. Check your inbox.' };
    } catch (error) {
      return { ok: false, error: formatAuthError(error) };
    }
  }, []);

  const resendVerificationEmail = useCallback(async (): Promise<AuthResult> => {
    const current = auth.currentUser;
    if (!current) return { ok: false, error: 'Not signed in.' };
    try {
      await sendEmailVerification(current);
      return { ok: true, notice: 'Verification email sent! Check your inbox or spam folder.' };
    } catch (error) {
      return { ok: false, error: formatAuthError(error) };
    }
  }, []);

  const refreshAuthUser = useCallback(async (): Promise<AuthResult> => {
    const current = auth.currentUser;
    if (!current) return { ok: false, error: 'Not signed in.' };
    try {
      await current.reload();
      await current.getIdToken(true);
      const updated = auth.currentUser ?? current;
      setUser(updated);
      setEmailVerified(Boolean(updated.emailVerified));
      if (updated.emailVerified) {
        return { ok: true, notice: 'Email verified! Your solves and progress are now syncing.' };
      }
      return {
        ok: false,
        error: 'Email is not verified yet. Click the link in your inbox, then try again.',
      };
    } catch (error) {
      return { ok: false, error: formatAuthError(error) };
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setSyncError(null);
    clearSession();
    try {
      await signOut(auth);
      setEmailVerified(false);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Sign-out failed.';
      setSyncError(msg);
    }
  }, []);

  const ollCases = useMemo(
    () => algorithms.filter((c) => c.group === 'OLL'),
    [algorithms]
  );
  const pllCases = useMemo(
    () => algorithms.filter((c) => c.group === 'PLL'),
    [algorithms]
  );

  const isAdmin = Boolean(user && emailVerified && isAdminEmail(user.email));

  const value = useMemo<FirebaseContextValue>(
    () => ({
      authReady,
      user,
      emailVerified,
      isAdmin,
      connected,
      patterns,
      customCategories,
      ollCases: ollCases.length > 0 ? ollCases : OLL_CASES,
      pllCases: pllCases.length > 0 ? pllCases : PLL_CASES,
      fingerTricks,
      guideSteps,
      syncError,
      setSyncError,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      resetPassword,
      resendVerificationEmail,
      refreshAuthUser,
      signOutUser,
    }),
    [
      authReady,
      user,
      emailVerified,
      isAdmin,
      connected,
      patterns,
      customCategories,
      ollCases,
      pllCases,
      fingerTricks,
      guideSteps,
      syncError,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      resetPassword,
      resendVerificationEmail,
      refreshAuthUser,
      signOutUser,
    ]
  );

  return <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>;
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside FirebaseProvider');
  }
  return ctx;
}
