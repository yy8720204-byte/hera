import { Link } from '@remix-run/react';
import { HeraBrand } from './AppShell';

const COLUMNS = [
  {
    title: 'Solutions',
    links: [
      { label: 'AI App Builder', to: '/' },
      { label: 'AI Website Builder', to: '/?template=website' },
      { label: 'Full-stack projects', to: '/dashboard' },
      { label: 'Prototyping', to: '/?template=prototype' },
      { label: 'BYOK providers', to: '/providers' },
    ],
  },
  {
    title: 'Resources',
    links: [
      { label: 'Skills library', to: '/skills' },
      { label: 'Usage & activity', to: '/usage' },
      { label: 'Account settings', to: '/account' },
      { label: 'Setup guide', to: 'https://github.com/yy8720204-byte/hera#readme', external: true },
    ],
  },
  {
    title: 'More',
    links: [
      { label: 'Pricing', to: '/pricing' },
      { label: 'MIT license', to: 'https://github.com/yy8720204-byte/hera/blob/main/LICENSE', external: true },
      { label: 'Attribution (NOTICE)', to: 'https://github.com/yy8720204-byte/hera/blob/main/NOTICE', external: true },
      { label: 'Source on GitHub', to: 'https://github.com/yy8720204-byte/hera', external: true },
    ],
  },
];

/** Bolt.new-style footer with Hera branding and real links only. */
export function SiteFooter({ brandInHeader = false }: { brandInHeader?: boolean }) {
  return (
    <footer className="relative w-full bg-[#050505] border-t border-[#292929] overflow-hidden">
      {brandInHeader && (
        <div className="max-w-6xl mx-auto px-6 pt-8 pb-2">
          <HeraBrand />
        </div>
      )}
      <div className="max-w-6xl mx-auto px-6 py-12 sm:py-16 grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-10">
        {COLUMNS.map((column) => (
          <div key={column.title}>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#A1A1AA] mb-5">{column.title}</h3>
            <ul className="space-y-4">
              {column.links.map((link) => (
                <li key={link.label}>
                  {link.external ? (
                    <a
                      href={link.to}
                      target="_blank"
                      rel="noreferrer"
                      className="text-base sm:text-lg text-white/85 hover:text-[#168BFF] no-underline transition-colors"
                    >
                      {link.label}
                    </a>
                  ) : (
                    <Link
                      to={link.to}
                      className="text-base sm:text-lg text-white/85 hover:text-[#168BFF] no-underline transition-colors"
                    >
                      {link.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}

        <div>
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#A1A1AA] mb-5">Connect</h3>
          <div className="flex flex-col items-start gap-3">
            <a
              href="https://github.com/yy8720204-byte/hera"
              target="_blank"
              rel="noreferrer"
              aria-label="Hera AI on GitHub"
              className="w-10 h-10 rounded-full bg-[#151515] border border-[#292929] flex items-center justify-center text-white/80 hover:text-white hover:border-[#168BFF] transition-colors"
            >
              <span className="i-ph:github-logo text-lg" />
            </a>
            <span className="text-xs text-[#A1A1AA]">Self-hosted · Bring your own key · MIT core</span>
          </div>
        </div>
      </div>

      {/* Decorative Bolt-style striped wave graphic */}
      <div
        aria-hidden="true"
        className="h-32 sm:h-44 w-full opacity-40"
        style={{
          backgroundImage:
            'repeating-linear-gradient(90deg, rgba(255,255,255,0.16) 0px, rgba(255,255,255,0.16) 1px, transparent 1px, transparent 4px)',
          maskImage:
            'radial-gradient(38% 100% at 15% 100%, black 0%, transparent 100%), radial-gradient(38% 100% at 50% 100%, black 0%, transparent 100%), radial-gradient(38% 100% at 85% 100%, black 0%, transparent 100%)',
          WebkitMaskImage:
            'radial-gradient(38% 100% at 15% 100%, black 0%, transparent 100%), radial-gradient(38% 100% at 50% 100%, black 0%, transparent 100%), radial-gradient(38% 100% at 85% 100%, black 0%, transparent 100%)',
        }}
      />

      <div className="max-w-6xl mx-auto px-6 py-6 border-t border-[#292929] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#A1A1AA]">
        <span>© {new Date().getFullYear()} Launchpad Labs Inc. Hera AI.</span>
        <span>Built on the MIT-licensed Bolt.new core by StackBlitz.</span>
      </div>
    </footer>
  );
}
