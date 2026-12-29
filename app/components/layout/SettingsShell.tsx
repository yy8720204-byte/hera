import type { ReactNode } from 'react';
import type { User } from 'firebase/auth';
import { Link, NavLink } from '@remix-run/react';
import { classNames } from '~/utils/classNames';
import { AppShell } from './AppShell';

const SETTINGS_NAV = [
  { to: '/account', label: 'General', icon: 'i-ph:gear-six' },
  { to: '/providers', label: 'AI providers', icon: 'i-ph:key' },
  { to: '/usage', label: 'Usage & activity', icon: 'i-ph:chart-line-up' },
  { to: '/admin', label: 'Administration', icon: 'i-ph:shield-check', adminOnly: true },
];

/** Bolt-style settings layout: compact left settings column + content panel. */
export function SettingsShell({
  user,
  active,
  isAdmin = false,
  children,
}: {
  user: User;
  active: string;
  isAdmin?: boolean;
  children: ReactNode;
}) {
  return (
    <AppShell user={user} active={active} padded={false}>
      <div className="min-h-full flex flex-col md:flex-row">
        <aside className="w-full md:w-52 shrink-0 border-b md:border-b-0 md:border-r border-[#1e1e22] bg-[#0d0d10] p-4">
          <Link to="/dashboard" className="inline-flex items-center gap-1.5 text-xs text-white/50 hover:text-white no-underline mb-6">
            <span className="i-ph:arrow-left" /> Back to apps
          </Link>
          <div className="text-[10px] uppercase tracking-[0.14em] text-white/35 px-2 mb-2">Account</div>
          <div className="space-y-0.5">
            {SETTINGS_NAV.filter((item) => !item.adminOnly || isAdmin).map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  classNames(
                    'flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs no-underline transition-colors',
                    isActive
                      ? 'bg-[#1e1e22] text-white border border-[#0090ff]/60'
                      : 'text-white/60 hover:text-white hover:bg-white/5 border border-transparent',
                  )
                }
              >
                <span className={`${item.icon} text-sm`} />
                {item.label}
              </NavLink>
            ))}
          </div>
        </aside>
        <section className="flex-1 min-w-0 p-5 sm:p-8">{children}</section>
      </div>
    </AppShell>
  );
}
