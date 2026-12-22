import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  User as UserIcon,
  X,
} from 'lucide-react';
import { LOGO_URL } from '../cube/types';
import type { AuthResult } from '../lib/FirebaseContext';

type AuthMode = 'signin' | 'signup';

interface ProfileButtonProps {
  user: User | null;
  authReady: boolean;
  emailVerified: boolean;
  solveCount: number;
  learnedCount: number;
  favoriteCount: number;
  syncError: string | null;
  onClearSyncError: () => void;
  onSignInWithGoogle: () => Promise<AuthResult>;
  onSignInWithEmail: (email: string, password: string) => Promise<AuthResult>;
  onSignUpWithEmail: (name: string, email: string, password: string) => Promise<AuthResult>;
  onResetPassword: (email: string) => Promise<AuthResult>;
  onResendVerification: () => Promise<AuthResult>;
  onRefreshUser: () => Promise<AuthResult>;
  onSignOut: () => Promise<void>;
}

function GoogleMark() {
  return (
    <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

function BrandLogo() {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <svg className="w-7 h-7 shrink-0" viewBox="0 0 64 64" aria-hidden="true">
        <polygon points="32,6 56,19 32,32 8,19" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.5" />
        <polygon points="32,9 39,13 32,17 25,13" fill="#0EA5E9" />
        <polygon points="22,14.5 29,18.5 22,22.5 15,18.5" fill="#EF4444" />
        <polygon points="42,14.5 49,18.5 42,22.5 35,18.5" fill="#22C55E" />
        <polygon points="32,20 39,24 32,28 25,24" fill="#F97316" />
        <polygon points="8,21 31,34 31,58 8,45" fill="#EF4444" />
        <polygon points="14,29 29,37 29,48 14,40" fill="#FFFFFF" />
        <polygon points="33,34 56,21 56,45 33,58" fill="#2563EB" />
      </svg>
    );
  }

  return (
    <img
      src={LOGO_URL}
      alt="CubeRush"
      loading="eager"
      decoding="sync"
      onError={() => setFailed(true)}
      className="w-7 h-7 rounded-md object-contain"
    />
  );
}

function getInitials(user: User): string {
  const source = user.displayName?.trim() || user.email?.trim() || 'U';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 1).toUpperCase();
}

function getFirstName(user: User): string {
  const name = user.displayName?.trim();
  if (name) return name.split(/\s+/)[0];
  const email = user.email?.trim();
  if (email) return email.split('@')[0];
  return 'Profile';
}

export function ProfileButton({
  user,
  authReady,
  emailVerified,
  solveCount,
  learnedCount,
  favoriteCount,
  syncError,
  onClearSyncError,
  onSignInWithGoogle,
  onSignInWithEmail,
  onSignUpWithEmail,
  onResetPassword,
  onResendVerification,
  onRefreshUser,
  onSignOut,
}: ProfileButtonProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<AuthMode>('signin');

  // Form fields (kept mounted across tab switches for instant, zero-lag transitions)
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Action feedback
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState<'resend' | 'refresh' | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);

  const isSignUp = mode === 'signup';
  const busy = submitting || googleBusy || resetBusy;

  const resetMessages = () => {
    setFormError(null);
    setFormNotice(null);
    onClearSyncError();
  };

  const switchMode = (next: AuthMode) => {
    if (next === mode) return;
    setMode(next);
    setShowConfirmPassword(false);
    resetMessages();
  };

  const closeModal = () => {
    if (busy) return;
    setOpen(false);
  };

  useEffect(() => {
    const pre = new Image();
    pre.src = LOGO_URL;
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, busy]);

  const handleOpen = () => {
    resetMessages();
    setOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setFormError('Please enter your email address.');
      return;
    }
    if (!password) {
      setFormError('Please enter your password.');
      return;
    }

    if (isSignUp) {
      if (fullName.trim().length < 2) {
        setFormError('Please enter your name.');
        return;
      }
      if (password.length < 6) {
        setFormError('Password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setFormError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const result = isSignUp
        ? await onSignUpWithEmail(fullName, cleanEmail, password)
        : await onSignInWithEmail(cleanEmail, password);

      if (!result.ok) {
        setFormError(result.error ?? 'Something went wrong. Please try again.');
        return;
      }

      setPassword('');
      setConfirmPassword('');
      if (result.notice) {
        setFormNotice(result.notice);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleClick = async () => {
    resetMessages();
    setGoogleBusy(true);
    try {
      const result = await onSignInWithGoogle();
      if (!result.ok) {
        setFormError(result.error ?? 'Google sign-in failed.');
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    resetMessages();
    setResetBusy(true);
    try {
      const result = await onResetPassword(email);
      if (result.ok) {
        setFormNotice(result.notice ?? 'Password reset email sent.');
      } else {
        setFormError(result.error ?? 'Could not send reset email.');
      }
    } finally {
      setResetBusy(false);
    }
  };

  const handleResendVerification = async () => {
    resetMessages();
    setVerifyBusy('resend');
    try {
      const result = await onResendVerification();
      if (result.ok) {
        setFormNotice(result.notice ?? 'Verification email sent.');
      } else {
        setFormError(result.error ?? 'Could not send verification email.');
      }
    } finally {
      setVerifyBusy(null);
    }
  };

  const handleRefreshVerification = async () => {
    resetMessages();
    setVerifyBusy('refresh');
    try {
      const result = await onRefreshUser();
      if (result.ok) {
        setFormNotice(result.notice ?? 'Email verified.');
      } else {
        setFormError(result.error ?? 'Email is not verified yet.');
      }
    } finally {
      setVerifyBusy(null);
    }
  };

  const handleSignOut = async () => {
    resetMessages();
    setFullName('');
    setPassword('');
    setConfirmPassword('');
    setMode('signin');
    await onSignOut();
  };

  const isGoogleAccount = user?.providerData?.some((p) => p.providerId === 'google.com');
  const displayError = formError || syncError;

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="clay-btn ml-auto flex items-center gap-2 px-3 py-1.5 rounded-2xl text-[12.5px] font-bold text-[#1F2937] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
        aria-label={user ? 'Open profile' : 'Sign in or open profile'}
      >
        {user?.photoURL ? (
          <img
            src={user.photoURL}
            alt=""
            referrerPolicy="no-referrer"
            className="w-6 h-6 rounded-full object-cover shrink-0 border border-white/90 shadow-sm"
          />
        ) : user ? (
          <span className="w-6 h-6 rounded-full bg-gradient-to-br from-[#FFC152] to-[#F59418] text-[#3A1F00] text-[11px] font-bold flex items-center justify-center shrink-0 shadow-sm">
            {getInitials(user)}
          </span>
        ) : (
          <span className="w-6 h-6 rounded-full bg-[#DCE4F1] text-[#37465E] flex items-center justify-center shrink-0">
            <UserIcon className="w-3.5 h-3.5" strokeWidth={2.4} />
          </span>
        )}
        <span className="hidden sm:inline truncate max-w-[110px]">
          {!authReady ? 'Profile' : user ? getFirstName(user) : 'Profile'}
        </span>
      </button>

      {open &&
        createPortal(
          <div
            className="modal-backdrop-in fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#182234]/55"
            onClick={closeModal}
            role="dialog"
            aria-modal="true"
            aria-label={user ? 'User profile' : isSignUp ? 'Create account' : 'Sign in'}
          >
            <div
              className="modal-pop-in relative w-full max-w-[400px] overflow-hidden rounded-[26px] bg-gradient-to-b from-[#F7FAFF] to-[#EBF0F8] border border-white/90 shadow-[0_24px_56px_-12px_rgba(15,23,42,0.42)] p-5"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Close button */}
              <button
                type="button"
                onClick={closeModal}
                disabled={busy}
                className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full flex items-center justify-center bg-[#E4EBF5] text-[#526179] hover:text-[#1F2937] hover:bg-[#DAE3F0] transition-colors cursor-pointer disabled:opacity-50"
                aria-label="Close profile dialog"
              >
                <X className="w-4 h-4" strokeWidth={2.4} />
              </button>

              {user ? (
                /* ---- SIGNED-IN PROFILE VIEW ---- */
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col items-center text-center pt-1 gap-2">
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'Profile'}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-full object-cover border-[3px] border-white shadow-[0_6px_16px_rgba(148,166,198,0.42)]"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-full bg-gradient-to-br from-[#FFC152] to-[#F59418] text-[#3A1F00] font-display text-[24px] font-bold flex items-center justify-center border-[3px] border-white shadow-[0_6px_16px_rgba(235,140,18,0.34)]">
                        {getInitials(user)}
                      </div>
                    )}
                    <div className="min-w-0 max-w-full">
                      <h2 className="font-display text-[19px] font-bold text-[#1F2937] leading-tight truncate">
                        {user.displayName || 'CubeRush Player'}
                      </h2>
                      <p className="text-[12.5px] font-medium text-[#526179] truncate mt-0.5">
                        {user.email}
                      </p>
                      <span className="inline-block mt-1.5 text-[11px] font-bold text-[#64748B] bg-[#E1E8F3] px-2.5 py-0.5 rounded-full">
                        {isGoogleAccount ? 'Google account' : 'Email account'}
                      </span>
                    </div>
                  </div>

                  {!emailVerified && (
                    <div className="rounded-2xl bg-[#FFF5E3] border border-[#F59E0B]/35 p-3 flex flex-col gap-2">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 text-[#B45A00] shrink-0 mt-0.5" />
                        <p className="text-[11.5px] font-medium text-[#7C3F00] leading-snug">
                          Verify your email address to turn on automatic syncing for your solves and
                          saved algorithms.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={verifyBusy !== null}
                          onClick={() => void handleRefreshVerification()}
                          className="clay-btn-primary flex-1 flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-xl text-[12px] font-bold cursor-pointer"
                        >
                          {verifyBusy === 'refresh' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          I&apos;ve verified
                        </button>
                        <button
                          type="button"
                          disabled={verifyBusy !== null}
                          onClick={() => void handleResendVerification()}
                          className="clay-btn flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-xl text-[12px] font-bold text-[#37465E] cursor-pointer"
                        >
                          {verifyBusy === 'resend' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : null}
                          Resend
                        </button>
                      </div>
                    </div>
                  )}

                  {displayError && (
                    <div className="flex items-start gap-2 text-[11.5px] font-semibold text-[#B91C1C] bg-[#FEE2E2] border border-[#FCA5A5]/60 px-3 py-2 rounded-xl leading-snug">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{displayError}</span>
                    </div>
                  )}

                  {formNotice && (
                    <div className="flex items-start gap-2 text-[11.5px] font-semibold text-[#047857] bg-[#D1FAE5] border border-[#6EE7B7]/60 px-3 py-2 rounded-xl leading-snug">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{formNotice}</span>
                    </div>
                  )}

                  <div className="bg-[#E1E8F3] grid grid-cols-3 gap-2 p-2.5 rounded-2xl text-center">
                    <div>
                      <div className="font-mono text-[17px] font-bold text-[#B45A00] tabular-nums leading-tight">
                        {solveCount}
                      </div>
                      <div className="text-[11px] font-semibold text-[#526179] mt-0.5">Solves</div>
                    </div>
                    <div className="border-x border-[#94A3C2]/30">
                      <div className="font-mono text-[17px] font-bold text-[#1F2937] tabular-nums leading-tight">
                        {learnedCount}
                      </div>
                      <div className="text-[11px] font-semibold text-[#526179] mt-0.5">Learned</div>
                    </div>
                    <div>
                      <div className="font-mono text-[17px] font-bold text-[#1F2937] tabular-nums leading-tight">
                        {favoriteCount}
                      </div>
                      <div className="text-[11px] font-semibold text-[#526179] mt-0.5">Saved</div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="clay-btn w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl text-[13px] font-bold text-[#B91C1C] hover:text-[#991B1B] cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>
                </div>
              ) : (
                /* ---- COMPACT, ZERO-SCROLL SWITCHABLE SIGN IN / SIGN UP FORM ---- */
                <div className="flex flex-col gap-3">
                  {/* Compact horizontal brand header */}
                  <div className="flex items-center gap-3 pr-9">
                    <div className="w-10 h-10 rounded-xl bg-white shadow-[0_3px_10px_rgba(148,166,198,0.28)] flex items-center justify-center shrink-0">
                      <BrandLogo />
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-display text-[19px] font-bold text-[#1F2937] leading-tight">
                        {isSignUp ? 'Create account' : 'Welcome back'}
                      </h2>
                      <p className="text-[12px] font-medium text-[#526179] leading-snug truncate">
                        {isSignUp
                          ? 'Save your solves & progress everywhere.'
                          : 'Sign in to sync your solves & progress.'}
                      </p>
                    </div>
                  </div>

                  {/* Smooth GPU-accelerated segmented switcher */}
                  <div
                    className="relative grid grid-cols-2 p-1 rounded-2xl bg-[#E1E8F3]"
                    role="tablist"
                    aria-label="Authentication mode"
                  >
                    <span
                      aria-hidden="true"
                      className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-xl bg-white shadow-[0_2px_8px_rgba(148,166,198,0.38)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
                        isSignUp ? 'translate-x-full' : 'translate-x-0'
                      }`}
                    />
                    <button
                      type="button"
                      role="tab"
                      aria-selected={!isSignUp}
                      onClick={() => switchMode('signin')}
                      className={`relative z-10 py-1.5 rounded-xl text-[12.5px] font-bold transition-colors cursor-pointer ${
                        !isSignUp ? 'text-[#B45A00]' : 'text-[#526179] hover:text-[#1F2937]'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isSignUp}
                      onClick={() => switchMode('signup')}
                      className={`relative z-10 py-1.5 rounded-xl text-[12.5px] font-bold transition-colors cursor-pointer ${
                        isSignUp ? 'text-[#B45A00]' : 'text-[#526179] hover:text-[#1F2937]'
                      }`}
                    >
                      Sign Up
                    </button>
                  </div>

                  {/* Single persistent form (no remounting / zero height snap) */}
                  <form
                    onSubmit={(e) => void handleSubmit(e)}
                    className="flex flex-col"
                    noValidate
                  >
                    {/* Collapsible Full Name row (Sign Up only) */}
                    <div
                      className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isSignUp
                          ? 'grid-rows-[1fr] opacity-100'
                          : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                      }`}
                      aria-hidden={!isSignUp}
                    >
                      <div className="overflow-hidden">
                        <label className="flex flex-col gap-1 pb-2.5">
                          <span className="text-[11.5px] font-bold text-[#37465E] pl-1">
                            Full Name
                          </span>
                          <div className="relative">
                            <UserIcon className="w-4 h-4 text-[#76859F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              type="text"
                              autoComplete="name"
                              value={fullName}
                              onChange={(e) => setFullName(e.target.value)}
                              placeholder="Your name"
                              disabled={busy || !isSignUp}
                              tabIndex={isSignUp ? 0 : -1}
                              className="w-full rounded-xl bg-[#E8EEF7] border border-[#D4DEEE] py-2 pl-9 pr-3 text-[13px] font-medium text-[#1F2937] placeholder:text-[#7C8AA3] focus:outline-none focus:bg-white focus:border-[#F59E0B] focus:ring-2 focus:ring-[#F59E0B]/20 transition-colors"
                            />
                          </div>
                        </label>
                      </div>
                    </div>

                    {/* Email field (always mounted) */}
                    <label className="flex flex-col gap-1 pb-2.5">
                      <span className="text-[11.5px] font-bold text-[#37465E] pl-1">Email</span>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[#76859F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="email"
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@example.com"
                          disabled={busy}
                          className="w-full rounded-xl bg-[#E8EEF7] border border-[#D4DEEE] py-2 pl-9 pr-3 text-[13px] font-medium text-[#1F2937] placeholder:text-[#7C8AA3] focus:outline-none focus:bg-white focus:border-[#F59E0B] focus:ring-2 focus:ring-[#F59E0B]/20 transition-colors"
                        />
                      </div>
                    </label>

                    {/* Password row — smoothly expands Confirm Password side-by-side on Sign Up */}
                    <div
                      className={`grid transition-[grid-template-columns] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] pb-3 ${
                        isSignUp ? 'grid-cols-[1fr_1fr]' : 'grid-cols-[1fr_0fr]'
                      }`}
                    >
                      <label className="flex flex-col gap-1 min-w-0">
                        <div className="flex items-center justify-between px-1 gap-1">
                          <span className="text-[11.5px] font-bold text-[#37465E]">Password</span>
                          {!isSignUp && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleForgotPassword()}
                              className="text-[11px] font-bold text-[#B45A00] hover:underline cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            >
                              {resetBusy ? 'Sending...' : 'Forgot?'}
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          {!isSignUp && (
                            <Lock className="w-4 h-4 text-[#76859F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          )}
                          <input
                            type={showPassword ? 'text' : 'password'}
                            autoComplete={isSignUp ? 'new-password' : 'current-password'}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder={isSignUp ? '6+ chars' : 'Enter password'}
                            disabled={busy}
                            className={`w-full rounded-xl bg-[#E8EEF7] border border-[#D4DEEE] py-2 pr-8 text-[13px] font-medium text-[#1F2937] placeholder:text-[#7C8AA3] focus:outline-none focus:bg-white focus:border-[#F59E0B] focus:ring-2 focus:ring-[#F59E0B]/20 transition-colors ${
                              isSignUp ? 'pl-3' : 'pl-9'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[#76859F] hover:text-[#1F2937] cursor-pointer"
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            tabIndex={-1}
                          >
                            {showPassword ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </label>

                      <div
                        className={`overflow-hidden min-w-0 transition-opacity duration-150 ${
                          isSignUp ? 'opacity-100' : 'opacity-0 pointer-events-none'
                        }`}
                        aria-hidden={!isSignUp}
                      >
                        <label className="flex flex-col gap-1 pl-2.5 min-w-0">
                          <span className="text-[11.5px] font-bold text-[#37465E] pl-1 whitespace-nowrap">
                            Confirm
                          </span>
                          <div className="relative">
                            <input
                              type={showConfirmPassword ? 'text' : 'password'}
                              autoComplete="new-password"
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              placeholder="Repeat"
                              disabled={busy || !isSignUp}
                              tabIndex={isSignUp ? 0 : -1}
                              className="w-full rounded-xl bg-[#E8EEF7] border border-[#D4DEEE] py-2 pl-3 pr-8 text-[13px] font-medium text-[#1F2937] placeholder:text-[#7C8AA3] focus:outline-none focus:bg-white focus:border-[#F59E0B] focus:ring-2 focus:ring-[#F59E0B]/20 transition-colors"
                            />
                            <button
                              type="button"
                              onClick={() => setShowConfirmPassword((v) => !v)}
                              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[#76859F] hover:text-[#1F2937] cursor-pointer"
                              aria-label={
                                showConfirmPassword
                                  ? 'Hide confirm password'
                                  : 'Show confirm password'
                              }
                              tabIndex={-1}
                            >
                              {showConfirmPassword ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </label>
                      </div>
                    </div>

                    {displayError && (
                      <div className="flex items-start gap-2 text-[11.5px] font-semibold text-[#B91C1C] bg-[#FEE2E2] border border-[#FCA5A5]/60 px-3 py-2 rounded-xl mb-2.5 leading-snug">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <div className="flex-1 min-w-0">
                          <span>{displayError}</span>
                          {!isSignUp && displayError.includes('Sign Up') && (
                            <button
                              type="button"
                              onClick={() => switchMode('signup')}
                              className="ml-1.5 underline font-bold text-[#991B1B] hover:text-[#7F1D1D] cursor-pointer whitespace-nowrap"
                            >
                              Go to Sign Up →
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {formNotice && (
                      <div className="flex items-start gap-2 text-[11.5px] font-semibold text-[#047857] bg-[#D1FAE5] border border-[#6EE7B7]/60 px-3 py-2 rounded-xl mb-2.5 leading-snug">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{formNotice}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={busy}
                      className="clay-btn-primary w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl text-[13.5px] font-bold cursor-pointer"
                    >
                      {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                      {isSignUp ? 'Create Account' : 'Sign In'}
                    </button>
                  </form>

                  {/* Divider */}
                  <div className="flex items-center gap-3">
                    <div className="h-px flex-1 bg-[#CBD5E6]" />
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#76859F]">
                      or
                    </span>
                    <div className="h-px flex-1 bg-[#CBD5E6]" />
                  </div>

                  {/* Google Sign In */}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGoogleClick()}
                    className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-2xl bg-white border border-[#D4DEEE] text-[13px] font-bold text-[#1F2937] shadow-[0_2px_8px_rgba(148,166,198,0.2)] hover:bg-[#F8FAFD] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                  >
                    {googleBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#526179]" />
                    ) : (
                      <GoogleMark />
                    )}
                    Continue with Google
                  </button>

                  {/* Footer switch prompt */}
                  <p className="text-center text-[12px] font-medium text-[#526179]">
                    {isSignUp ? (
                      <>
                        Already have an account?{' '}
                        <button
                          type="button"
                          onClick={() => switchMode('signin')}
                          className="font-bold text-[#B45A00] hover:underline cursor-pointer"
                        >
                          Sign in
                        </button>
                      </>
                    ) : (
                      <>
                        Don&apos;t have an account?{' '}
                        <button
                          type="button"
                          onClick={() => switchMode('signup')}
                          className="font-bold text-[#B45A00] hover:underline cursor-pointer"
                        >
                          Sign up
                        </button>
                      </>
                    )}
                  </p>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
