import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  createContext,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCredential,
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
import {
  auth,
  CATALOG_VERSION,
  GOOGLE_WEB_CLIENT_ID,
  googleProvider,
  isAdminEmail,
} from './firebase';
import {
  clearNativeAndroidGoogleCredential,
  signInWithNativeAndroidGoogle,
  supportsNativeAndroidGoogleSignIn,
} from './nativeShare';
import {
  loadLocalCatalogCache,
  purgeAndSyncPatternsInFirestore,
  subscribeCatalog,
  type CatalogMeta,
  type PatternCategoryDoc,
} from './firebaseSync';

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
    case 'auth/missing-initial-state':
      return 'Sign-in session was interrupted. Please tap Continue with Google again inside the app.';
    case 'auth/web-storage-unsupported':
      return 'Storage or cookies are disabled in this browser. Please enable them and try again.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Google Sign-In is not supported in this window. Please update the app or try email sign-in.';
    case 'auth/internal-error':
      return 'Could not complete Google sign-in right now. Please try again.';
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

  // Instant offline-first boot from persisted local catalog cache (0ms, zero blank flicker)
  const initialCache = useMemo(() => loadLocalCatalogCache(), []);
  const [dbPatterns, setDbPatterns] = useState<CubePattern[] | null>(() => initialCache.patterns);
  const [catalogMeta, setCatalogMeta] = useState<CatalogMeta | null | undefined>(() =>
    initialCache.meta ?? undefined
  );
  const [hasLegacyDbPatterns, setHasLegacyDbPatterns] = useState(false);
  const [customCategories, setCustomCategories] = useState<PatternCategoryDoc[]>(
    () => initialCache.categories
  );
  const [algorithms, setAlgorithms] = useState<AlgCase[]>(() => initialCache.algorithms);
  const [fingerTricks, setFingerTricks] = useState<FingerTrickLesson[]>(
    () => initialCache.fingerTricks
  );
  const [guideSteps, setGuideSteps] = useState<GuideStep[]>(() => initialCache.guideSteps);
  const [syncError, setSyncError] = useState<string | null>(null);
  const purgeTriggeredRef = useRef(false);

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
        if (patch.patterns !== undefined) setDbPatterns(patch.patterns);
        if (patch.hasLegacyDbPatterns !== undefined) {
          setHasLegacyDbPatterns(patch.hasLegacyDbPatterns);
        }
        if (patch.meta !== undefined) setCatalogMeta(patch.meta);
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
      // On Android APK, show the native embedded Google account picker listing all device accounts
      if (supportsNativeAndroidGoogleSignIn() && GOOGLE_WEB_CLIENT_ID) {
        const nativeRes = await signInWithNativeAndroidGoogle(GOOGLE_WEB_CLIENT_ID);
        if (nativeRes.ok && nativeRes.idToken) {
          const googleCred = GoogleAuthProvider.credential(nativeRes.idToken);
          const cred = await signInWithCredential(auth, googleCred);
          touchSession();
          setUser(cred.user);
          setEmailVerified(Boolean(cred.user.emailVerified));
          return { ok: true };
        }
        if (nativeRes.cancelled) {
          return { ok: false, error: nativeRes.message || 'Google sign-in was cancelled.' };
        }
        if (!nativeRes.fallbackToWeb) {
          return {
            ok: false,
            error:
              nativeRes.message ||
              'Device Google account picker is not configured for this APK yet.',
          };
        }
      }

      // Web browsers & fallback when no device Google accounts / Credential Manager unavailable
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
    clearNativeAndroidGoogleCredential();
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

  // Automatically purge all legacy no-alg ("Animate Drop") docs from Firestore DB
  // and push the White-Top / Red-Front catalog as soon as an Admin session is active.
  useEffect(() => {
    if (!authReady || !isAdmin || !user) {
      purgeTriggeredRef.current = false;
      return;
    }
    const needsSync =
      hasLegacyDbPatterns ||
      catalogMeta === null ||
      (catalogMeta !== undefined && catalogMeta.version < CATALOG_VERSION);

    if (!needsSync || purgeTriggeredRef.current) return;
    purgeTriggeredRef.current = true;
    void purgeAndSyncPatternsInFirestore(user.uid).catch((err) => {
      purgeTriggeredRef.current = false;
      console.error('Failed to purge & sync patterns:', err);
    });
  }, [authReady, isAdmin, user, hasLegacyDbPatterns, catalogMeta]);

  const patterns = useMemo(() => {
    const validDb = (dbPatterns ?? []).filter(
      (p) => Boolean(p.alg && p.alg.trim().length > 0) && p.id !== 'snake-python'
    );
    const dbNeedsSync =
      catalogMeta === undefined ||
      catalogMeta === null ||
      catalogMeta.version < CATALOG_VERSION ||
      hasLegacyDbPatterns;

    if (validDb.length === 0 || dbNeedsSync) {
      const customFromDb = validDb.filter((p) => p.isCustom);
      return [...CUBE_PATTERNS, ...customFromDb];
    }

    return validDb;
  }, [catalogMeta, dbPatterns, hasLegacyDbPatterns]);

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
