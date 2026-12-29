import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from '@remix-run/react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import { firebaseConfigured, getFirebaseAuth } from '~/lib/firebase';
import { apiJson, useAuthUser } from '~/lib/auth';

type Mode = 'login' | 'signup';

function authErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  const message = (error as { message?: string })?.message || 'Something went wrong. Please try again.';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a little and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled in your Firebase project. Enable it under Authentication → Sign-in method.';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.';
    default:
      return message.replace(/^Firebase:\s*/i, '').replace(/\s*\(auth\/[^)]+\)\.?$/, '');
  }
}

export function AuthForm({ mode }: { mode: Mode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, loading, configured } = useAuthUser();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const redirectTo = (location.state as { from?: string } | null)?.from || '/dashboard';

  useEffect(() => {
    if (!loading && user) {
      navigate(redirectTo, { replace: true });
    }
  }, [user, loading, navigate, redirectTo]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      const auth = getFirebaseAuth();

      if (mode === 'signup') {
        const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);

        if (displayName.trim()) {
          await updateProfile(credential.user, { displayName: displayName.trim() }).catch(() => undefined);
        }
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }

      // Provision the Firestore profile through the authenticated API. Non-fatal if it fails here.
      await apiJson('/api/me').catch(() => undefined);

      // Do not navigate here: the auth state has not emitted the new user yet,
      // so navigating immediately leaves the app without a valid ID token
      // (causing "session expired" style 401s right after signup/login).
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async () => {
    setError(null);
    setNotice(null);

    if (!email.trim()) {
      setError('Enter your email address first, then click "Forgot password".');

      return;
    }

    try {
      await sendPasswordResetEmail(getFirebaseAuth(), email.trim());
      setNotice('Password reset email sent. Check your inbox.');
    } catch (err) {
      setError(authErrorMessage(err));
    }
  };

  if (!configured) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-hera-elements-background-depth-1 p-6">
        <div className="max-w-md w-full rounded-2xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 p-8">
          <h1 className="text-xl font-semibold">Firebase is not configured</h1>
          <p className="mt-2 text-sm text-hera-elements-textSecondary">
            Set the <code className="kdb">VITE_FIREBASE_*</code> variables (see <code className="kdb">.env.example</code>) and restart the
            server to enable accounts.
          </p>
        </div>
      </div>
    );
  }

  const isSignup = mode === 'signup';

  return (
    <div className="min-h-screen w-full flex flex-col bg-hera-elements-background-depth-1 text-hera-elements-textPrimary relative overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(55%_60%_at_50%_0%,rgba(139,92,246,0.24),transparent_70%)]" />
      <header className="relative z-10 max-w-6xl w-full mx-auto flex items-center justify-between px-6 h-16">
        <Link to="/" className="flex items-center gap-2 no-underline text-hera-elements-textPrimary">
          <img src="/hera-logo.svg" alt="Hera AI" className="w-8 h-8" />
          <span className="text-lg font-semibold tracking-[0.18em] leading-none">
            HERA<span className="ml-1.5 text-[10px] font-medium tracking-[0.2em] text-hera-elements-textTertiary">AI</span>
          </span>
        </Link>
        <Link to="/" className="text-sm text-hera-elements-textSecondary hover:text-hera-elements-textPrimary no-underline">
          ← Back to home
        </Link>
      </header>
      <main className="relative z-10 flex-1 flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-md rounded-2xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 p-8 shadow-xl">
          <h1 className="text-2xl font-semibold">{isSignup ? 'Create your Hera account' : 'Welcome back'}</h1>
          <p className="mt-1.5 text-sm text-hera-elements-textSecondary">
            {isSignup ? 'Start building with your own AI provider keys.' : 'Sign in to open your projects.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {isSignup && (
              <label className="block">
                <span className="text-xs font-medium text-hera-elements-textSecondary">Display name (optional)</span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  autoComplete="name"
                  maxLength={80}
                  className="mt-1.5 w-full px-3 py-2.5 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-sm outline-none focus:border-hera-elements-borderColorActive"
                  placeholder="Ada Lovelace"
                />
              </label>
            )}
            <label className="block">
              <span className="text-xs font-medium text-hera-elements-textSecondary">Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                className="mt-1.5 w-full px-3 py-2.5 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-sm outline-none focus:border-hera-elements-borderColorActive"
                placeholder="you@example.com"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-hera-elements-textSecondary">Password</span>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                className="mt-1.5 w-full px-3 py-2.5 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-sm outline-none focus:border-hera-elements-borderColorActive"
                placeholder={isSignup ? 'At least 6 characters' : 'Your password'}
              />
            </label>

            {error && (
              <div className="text-xs rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 px-3 py-2.5" role="alert">
                {error}
              </div>
            )}
            {notice && (
              <div className="text-xs rounded-lg border border-green-500/40 bg-green-500/10 text-green-300 px-3 py-2.5">{notice}</div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-lg text-sm font-semibold bg-hera-elements-button-primary-background text-hera-elements-button-primary-text hover:bg-hera-elements-button-primary-backgroundHover disabled:opacity-60 cursor-pointer border-0"
            >
              {submitting ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'}
            </button>
          </form>

          {!isSignup && (
            <button
              type="button"
              onClick={handleReset}
              className="mt-3 text-xs text-hera-elements-textSecondary hover:text-hera-elements-textPrimary bg-transparent border-0 cursor-pointer"
            >
              Forgot password?
            </button>
          )}

          <div className="mt-6 pt-5 border-t border-hera-elements-borderColor text-sm text-hera-elements-textSecondary">
            {isSignup ? (
              <>
                Already have an account?{' '}
                <Link to="/login" className="text-hera-elements-item-contentAccent no-underline hover:underline">
                  Sign in
                </Link>
              </>
            ) : (
              <>
                New to Hera?{' '}
                <Link to="/signup" className="text-hera-elements-item-contentAccent no-underline hover:underline">
                  Create an account
                </Link>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
