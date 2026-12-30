import type { ReactNode } from 'react';
import type { User } from 'firebase/auth';
import { Link, NavLink } from '@remix-run/react';
import { classNames } from '~/utils/classNames';
import { AppShell } from './AppShell';

const GROUPS: Array<{ title: string; items: Array<{ to: string; label: string; icon: string; adminOnly?: boolean }> }> =
  [
    {
      title: 'Account',
      items: [
        { to: '/account', label: 'General', icon: 'i-ph:gear-six' },
        { to: '/providers', label: 'Applications', icon: 'i-ph:key' },
        { to: '/connectors', label: 'Connectors', icon: 'i-ph:plugs-connected' },
        { to: '/usage', label: 'Usage & activity', icon: 'i-ph:chart-line-up' },
        { to: '/skills', label: 'Skills library', icon: 'i-ph:books' },
      ],
    },
    {
      title: 'Workspace',
      items: [{ to: '/admin', label: 'Administration', icon: 'i-ph:shield-check', adminOnly: true }],
    },
  ];

/** Bolt-style settings layout: compact settings column + content panel. */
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
        <aside className="w-full md:w-52 shrink-0 border-b md:border-b-0 md:border-r border-[#101010] bg-[#101010] p-4">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs text-white/50 hover:text-white no-underline mb-5"
          >
            <span className="i-ph:arrow-left" /> Back to apps
          </Link>
          <div className="flex md:flex-col gap-5 md:gap-6 overflow-x-auto pb-1 md:pb-0">
            {GROUPS.map((group) => (
              <div key={group.title} className="shrink-0">
                <div className="text-[10px] uppercase tracking-[0.14em] text-white/35 px-2 mb-2">{group.title}</div>
                <div className="flex md:flex-col gap-1">
                  {group.items
                    .filter((item) => !item.adminOnly || isAdmin)
                    .map((item) => (
                      <NavLink
                        key={item.label}
                        to={item.to}
                        className={({ isActive }) =>
                          classNames(
                            'flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs whitespace-nowrap no-underline transition-colors',
                            isActive || active === item.to
                              ? 'bg-[#101010] text-white border border-[#168BFF]/60'
                              : 'text-white/60 hover:text-white hover:bg-white/5 border border-transparent',
                          )
                        }
                      >
                        <span className={`${item.icon} text-sm`} />
                        {item.label}
                      </NavLink>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </aside>
        <section className="flex-1 min-w-0 p-5 sm:p-8">{children}</section>
      </div>
    </AppShell>
  );
}
