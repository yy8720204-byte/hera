import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from '@remix-run/react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import { getFirebaseAuth } from '~/lib/firebase';
import { apiJson, useAuthUser } from '~/lib/auth';
import { ContinueWithGoogleButton } from './GoogleButton';
import { SiteFooter } from '~/components/layout/SiteFooter';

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

  const nextParam = new URLSearchParams(location.search).get('next');
  const redirectTo = nextParam || (location.state as { from?: string } | null)?.from || '/dashboard';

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

      /*
       * Do not navigate here: the auth state has not emitted the new user yet,
       * so navigating immediately leaves the app without a valid ID token
       * (causing "session expired" style 401s right after signup/login).
       */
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
            Set the <code className="kdb">VITE_FIREBASE_*</code> variables (see{' '}
            <code className="kdb">.env.example</code>) and restart the server to enable accounts.
          </p>
        </div>
      </div>
    );
  }

  const isSignup = mode === 'signup';

  return (
    <div className="min-h-screen w-full flex flex-col bg-[#050505] text-white">
      <header className="relative z-10 max-w-[1400px] w-full mx-auto flex items-center justify-between px-4 sm:px-6 h-16">
        <Link to="/" className="flex items-center gap-2 no-underline text-white">
          <img src="/hera-mark.svg" alt="" className="w-7 h-8" />
          <span className="text-xl font-semibold tracking-tight text-white">Hera</span>
        </Link>
        <Link to={isSignup ? '/login' : '/signup'} className="text-sm text-white/70 hover:text-white no-underline">
          {isSignup ? 'Sign in' : 'Get Started'}
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md rounded-2xl border border-[#292929] bg-[#151515] p-7 sm:p-9 shadow-2xl">
          <img src="/hera-logo.svg" alt="Hera" className="mx-auto w-24 h-auto" />
          <p className="mt-7 text-center text-base text-white/80 leading-relaxed">
            {isSignup ? 'Create a new account with email and password' : 'Sign in to your Hera account'}
          </p>

          <div className="mt-7">
            <ContinueWithGoogleButton />
          </div>
          <div className="my-5 flex items-center gap-3 text-xs text-white/35">
            <span className="h-px flex-1 bg-[#292929]" />
            or
            <span className="h-px flex-1 bg-[#292929]" />
          </div>
          <form onSubmit={handleSubmit} className="space-y-3">
            {isSignup && (
              <input
                type="text"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                autoComplete="name"
                maxLength={80}
                className="w-full px-4 py-3 rounded-xl border border-[#292929] bg-[#151515] text-sm text-white placeholder:text-white/40 outline-none focus:border-[#168BFF]"
                placeholder="Display name (optional)"
              />
            )}
            <input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              className="w-full px-4 py-3 rounded-xl border border-[#292929] bg-[#151515] text-sm text-white placeholder:text-white/40 outline-none focus:border-[#168BFF]"
              placeholder="Email address"
            />
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={isSignup ? 'new-password' : 'current-password'}
              className="w-full px-4 py-3 rounded-xl border border-[#292929] bg-[#151515] text-sm text-white placeholder:text-white/40 outline-none focus:border-[#168BFF]"
              placeholder={isSignup ? 'Password (at least 6 characters)' : 'Password'}
            />

            {error && (
              <div
                className="text-xs rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 px-3 py-2.5"
                role="alert"
              >
                {error}
              </div>
            )}
            {notice && (
              <div className="text-xs rounded-lg border border-green-500/40 bg-green-500/10 text-green-300 px-3 py-2.5">
                {notice}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl text-sm font-medium bg-[#168BFF] hover:bg-[#0B63F6] text-white border-0 cursor-pointer disabled:opacity-60"
            >
              {submitting
                ? 'Please wait…'
                : isSignup
                  ? 'Sign up with email and password'
                  : 'Sign in with email and password'}
            </button>
          </form>

          {!isSignup && (
            <button
              type="button"
              onClick={handleReset}
              className="mt-3 w-full text-xs text-white/60 hover:text-white bg-transparent border-0 cursor-pointer"
            >
              Forgot password?
            </button>
          )}

          <div className="mt-7 text-center text-sm text-white/60">
            {isSignup ? (
              <>
                Already have an account?{' '}
                <Link to="/login" className="text-[#168BFF] no-underline hover:underline">
                  Sign in
                </Link>
              </>
            ) : (
              <>
                New to Hera?{' '}
                <Link to="/signup" className="text-[#168BFF] no-underline hover:underline">
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
