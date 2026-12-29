import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, useLocation, useNavigate } from '@remix-run/react';
import type { User } from 'firebase/auth';
import { apiJson, signOutUser, useAuthUser } from '~/lib/auth';
import { classNames } from '~/utils/classNames';

export function HeraBrand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2 text-hera-elements-textPrimary no-underline">
      <img src="/hera-logo.svg" alt="Hera AI" className="w-7 h-7" />
      {!compact && (
        <span className="text-[17px] font-semibold tracking-[0.18em] leading-none">
          HERA<span className="ml-1.5 text-[10px] font-medium tracking-[0.2em] text-hera-elements-textTertiary align-middle">AI</span>
        </span>
      )}
    </Link>
  );
}

export function FullPageLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center gap-3 bg-hera-elements-background-depth-1 text-hera-elements-textSecondary">
      <div className="i-svg-spinners:90-ring-with-bg text-3xl text-hera-elements-loader-progress" />
      <div className="text-sm">{label}</div>
    </div>
  );
}

function FirebaseNotConfigured() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-hera-elements-background-depth-1 p-6">
      <div className="max-w-lg w-full rounded-2xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 p-8">
        <HeraBrand />
        <h1 className="mt-6 text-xl font-semibold text-hera-elements-textPrimary">Firebase is not configured</h1>
        <p className="mt-2 text-sm text-hera-elements-textSecondary leading-relaxed">
          Hera AI uses Firebase Authentication and Firestore. Copy <code className="kdb">.env.example</code> to{' '}
          <code className="kdb">.env</code>, then set your Firebase web config and server service account variables and restart the
          server.
        </p>
        <pre className="mt-4 text-xs bg-hera-elements-code-background text-hera-elements-code-text rounded-lg p-4 overflow-x-auto">{`VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project
VITE_FIREBASE_APP_ID=...
FIREBASE_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
HERA_ENCRYPTION_KEY=<64 hex chars>`}</pre>
      </div>
    </div>
  );
}

/** Client-side route guard backed by Firebase Auth. Renders children only when signed in. */
export function RequireAuth({ children }: { children: (user: User) => ReactNode }) {
  const { user, loading, configured } = useAuthUser();
  const location = useLocation();

  if (!configured) {
    return <FirebaseNotConfigured />;
  }

  if (loading) {
    return <FullPageLoader label="Checking your session…" />;
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  return <>{children(user)}</>;
}

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Projects', icon: 'i-ph:folders' },
  { to: '/providers', label: 'Providers', icon: 'i-ph:plugs-connected' },
  { to: '/usage', label: 'Usage', icon: 'i-ph:chart-line-up' },
  { to: '/account', label: 'Account', icon: 'i-ph:user-circle' },
];

export function AppShell({
  user,
  active,
  children,
  padded = true,
  fullHeight = false,
}: {
  user: User;
  active?: string;
  children: ReactNode;
  padded?: boolean;
  fullHeight?: boolean;
}) {
  const navigate = useNavigate();
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let cancelled = false;

    apiJson<{ profile: { isAdmin?: boolean } }>('/api/me')
      .then((data) => {
        if (!cancelled) {
          setIsAdmin(Boolean(data.profile?.isAdmin));
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSignOut = async () => {
    await signOutUser();
    navigate('/login', { replace: true });
  };

  return (
    <div
      className={classNames(
        'w-full flex flex-col bg-hera-elements-background-depth-1 text-hera-elements-textPrimary',
        fullHeight ? 'h-screen overflow-hidden' : 'min-h-screen',
      )}
    >
      <header className="sticky top-0 z-40 h-14 shrink-0 border-b border-hera-elements-borderColor bg-hera-elements-background-depth-1/95 backdrop-blur flex items-center px-4 md:px-6 gap-6">
        <HeraBrand />
        <nav className="flex items-center gap-1 flex-1 overflow-x-auto">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                classNames(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm no-underline transition-colors whitespace-nowrap',
                  isActive || active === item.to
                    ? 'bg-hera-elements-item-backgroundAccent text-hera-elements-item-contentAccent font-medium'
                    : 'text-hera-elements-textSecondary hover:text-hera-elements-textPrimary hover:bg-hera-elements-item-backgroundActive',
                )
              }
            >
              <span className={item.icon} />
              {item.label}
            </NavLink>
          ))}
          {isAdmin && (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                classNames(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm no-underline transition-colors whitespace-nowrap',
                  isActive
                    ? 'bg-hera-elements-item-backgroundAccent text-hera-elements-item-contentAccent font-medium'
                    : 'text-hera-elements-textSecondary hover:text-hera-elements-textPrimary hover:bg-hera-elements-item-backgroundActive',
                )
              }
            >
              <span className="i-ph:shield-check" />
              Admin
            </NavLink>
          )}
        </nav>
        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden sm:block text-xs text-hera-elements-textTertiary max-w-[180px] truncate" title={user.email || ''}>
            {user.email}
          </span>
          <button
            type="button"
            onClick={handleSignOut}
            className="text-xs px-3 py-1.5 rounded-lg border border-hera-elements-borderColor text-hera-elements-textSecondary hover:text-hera-elements-textPrimary hover:bg-hera-elements-item-backgroundActive cursor-pointer bg-transparent"
          >
            Sign out
          </button>
        </div>
      </header>
      <main className={classNames('flex-1 min-h-0', padded ? 'px-4 md:px-8 py-8' : '')}>{children}</main>
    </div>
  );
}
