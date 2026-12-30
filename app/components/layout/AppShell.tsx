import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, useLocation, useNavigate } from '@remix-run/react';
import type { User } from 'firebase/auth';
import { apiJson, signOutUser, useAuthUser } from '~/lib/auth';
import { classNames } from '~/utils/classNames';

export function HeraBrand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2 no-underline text-white">
      <img src="/hera-mark.svg" alt="" className="w-6 h-7 shrink-0" />
      {!compact && <span className="text-xl font-semibold tracking-tight leading-none">Hera</span>}
    </Link>
  );
}

export function FullPageLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center gap-3 bg-[#050505] text-white/60">
      <img src="/hera-mark.svg" alt="" className="w-10 h-12 mb-1" />
      <div className="i-svg-spinners:90-ring-with-bg text-2xl text-[#168BFF]" />
      <div className="text-sm">{label}</div>
    </div>
  );
}

function FirebaseNotConfigured() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#050505] p-6">
      <div className="max-w-lg w-full rounded-2xl border border-[#292929] bg-[#151515] p-8">
        <HeraBrand />
        <h1 className="mt-6 text-xl font-semibold text-white">Firebase is not configured</h1>
        <p className="mt-2 text-sm text-white/60 leading-relaxed">
          Hera AI uses Firebase Authentication and Firestore. Copy <code className="kdb">.env.example</code> to{' '}
          <code className="kdb">.env</code>, then set your Firebase web config and server service account variables and
          restart the server.
        </p>
        <pre className="mt-4 text-xs bg-[#151515] text-white/80 rounded-lg p-4 overflow-x-auto">{`VITE_FIREBASE_API_KEY=...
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

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ to?: string; label: string; icon: string; soon?: boolean }>;
}> = [
  {
    title: 'Navigation',
    items: [
      { to: '/', label: 'Home', icon: 'i-ph:house' },
      { to: '/dashboard', label: 'Projects', icon: 'i-ph:squares-four' },
      { label: 'Starred', icon: 'i-ph:star', soon: true },
      { label: 'Recently viewed', icon: 'i-ph:clock-counter-clockwise', soon: true },
      { label: 'Shared with you', icon: 'i-ph:folder-shared', soon: true },
    ],
  },
  {
    title: 'Workspace',
    items: [
      { to: '/skills', label: 'Skills library', icon: 'i-ph:books' },
      { to: '/connectors', label: 'Connectors', icon: 'i-ph:plugs-connected' },
      { to: '/providers', label: 'AI providers', icon: 'i-ph:key' },
      { to: '/usage', label: 'Usage & activity', icon: 'i-ph:chart-line-up' },
      { to: '/account', label: 'Settings', icon: 'i-ph:gear-six' },
      { to: '/pricing', label: 'Pricing', icon: 'i-ph:credit-card' },
    ],
  },
  {
    title: 'Resources',
    items: [
      { label: 'Help Center', icon: 'i-ph:question', soon: true },
      { label: 'Release notes', icon: 'i-ph:newspaper', soon: true },
      { label: 'Status', icon: 'i-ph:activity', soon: true },
    ],
  },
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
  const [sidebarOpen, setSidebarOpen] = useState(false);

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

  const renderLink = (item: { to?: string; label: string; icon: string; soon?: boolean }) => {
    if (item.soon || !item.to) {
      return (
        <div
          key={item.label}
          title="Coming soon"
          className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-white/35 cursor-not-allowed"
        >
          <span className={`${item.icon} text-base`} />
          <span className="flex-1">{item.label}</span>
          <span className="text-[9px] uppercase tracking-wide text-white/30">Soon</span>
        </div>
      );
    }

    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.to === '/'}
        onClick={() => setSidebarOpen(false)}
        className={({ isActive }) =>
          classNames(
            'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm no-underline transition-colors',
            isActive || active === item.to
              ? 'bg-[#101010] text-white font-medium'
              : 'text-white/70 hover:text-white hover:bg-white/5',
          )
        }
      >
        <span className={`${item.icon} text-base text-white/70`} />
        {item.label}
      </NavLink>
    );
  };

  return (
    <div
      className={classNames(
        'w-full flex bg-[#050505] text-white',
        fullHeight ? 'h-screen overflow-hidden' : 'min-h-screen',
      )}
    >
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 bg-black/70 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Bolt-style left sidebar */}
      <aside
        className={classNames(
          'fixed lg:static inset-y-0 left-0 z-50 w-[224px] shrink-0 bg-[#101010] border-r border-[#101010] flex flex-col justify-between transition-transform duration-200',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
        )}
      >
        <div className="p-4 overflow-y-auto flex-1">
          <div className="flex items-center justify-between px-1 h-10 mb-6">
            <HeraBrand />
            <button
              type="button"
              aria-label="Close sidebar"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden w-8 h-8 rounded-md bg-transparent border-0 text-white/70 cursor-pointer"
            >
              ×
            </button>
          </div>

          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="mb-6">
              <div className="text-[10px] uppercase tracking-[0.14em] text-white/35 px-3 mb-2">{group.title}</div>
              <div className="space-y-0.5">{group.items.map(renderLink)}</div>
            </div>
          ))}

          {isAdmin && (
            <div className="mb-6">
              <div className="text-[10px] uppercase tracking-[0.14em] text-white/35 px-3 mb-2">Administration</div>
              {renderLink({ to: '/admin', label: 'Admin panel', icon: 'i-ph:shield-check' })}
            </div>
          )}

          <div className="pt-3 border-t border-[#101010]">
            <div className="text-[11px] text-white/40 px-3 truncate" title={user.email || ''}>
              {user.email}
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="mt-2 w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-white/60 hover:text-white hover:bg-white/5 bg-transparent border-0 cursor-pointer"
            >
              <span className="i-ph:sign-out text-base" />
              Sign out
            </button>
          </div>
        </div>

        {/* Bottom promo card */}
        <div className="p-3">
          <div className="rounded-xl border border-[#26262b] bg-[#141418] p-3">
            <div className="flex items-center justify-between">
              <img src="/hera-mark.svg" alt="" className="w-6 h-7" />
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => undefined}
                className="bg-transparent border-0 text-white/40 text-sm cursor-pointer"
              >
                ×
              </button>
            </div>
            <div className="mt-2 text-xs font-semibold text-white">Hera AI</div>
            <p className="mt-1 text-[11px] text-white/50 leading-snug">
              Self-hosted. Bring your own key. Build and export real projects.
            </p>
            <Link
              to="/providers"
              className="mt-3 block w-full text-center py-1.5 rounded-lg bg-white text-[#050505] text-[11px] font-semibold no-underline hover:bg-white/90"
            >
              Add provider
            </Link>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="lg:hidden h-12 shrink-0 border-b border-[#101010] flex items-center px-4 gap-3">
          <button
            type="button"
            aria-label="Open sidebar"
            onClick={() => setSidebarOpen(true)}
            className="w-9 h-9 rounded-lg bg-transparent border-0 text-white/80 flex flex-col items-center justify-center gap-1 cursor-pointer"
          >
            <span className="w-5 h-0.5 bg-current rounded" />
            <span className="w-5 h-0.5 bg-current rounded" />
            <span className="w-5 h-0.5 bg-current rounded" />
          </button>
          <HeraBrand />
        </div>
        <main className={classNames('flex-1 min-h-0', padded ? 'p-5 sm:p-8' : '')}>{children}</main>
      </div>
    </div>
  );
}
