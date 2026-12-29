import type { MetaFunction } from '@remix-run/node';
import { Link } from '@remix-run/react';
import { useAuthUser } from '~/lib/auth';

export const meta: MetaFunction = () => {
  return [
    { title: 'Hera AI — Build full-stack apps with your own AI keys' },
    {
      name: 'description',
      content:
        'Hera AI is a self-hosted, bring-your-own-key AI app builder. Describe an app, watch Hera write the code, run it in a secure browser sandbox and preview it live.',
    },
  ];
};

const FEATURES = [
  {
    icon: 'i-ph:key',
    title: 'Bring your own model',
    body: 'Connect OpenAI, Anthropic, Google Gemini, Groq, OpenRouter or a local Ollama server. Keys are encrypted on your server and never sent to the browser.',
  },
  {
    icon: 'i-ph:terminal-window',
    title: 'Real projects, not mockups',
    body: 'Hera writes files, runs install and build commands, reads errors back and fixes them — all inside a WebContainer sandbox in your browser.',
  },
  {
    icon: 'i-ph:eye',
    title: 'Live preview as it builds',
    body: 'Every change is applied to a real dev server and shown instantly. Switch to the code view or terminal at any time.',
  },
  {
    icon: 'i-ph:floppy-disk',
    title: 'Projects that persist',
    body: 'Your files, chat history and usage are saved to your own Firebase project so you can pick up where you left off on any device.',
  },
  {
    icon: 'i-ph:shield-check',
    title: 'Self-hosted and private',
    body: 'Run Hera on your own infrastructure. Generated code only runs in your browser sandbox, never on the Hera server.',
  },
  {
    icon: 'i-ph:download-simple',
    title: 'Export anytime',
    body: 'Download any project as a ZIP archive. No lock-in, no proprietary runtime.',
  },
];

const STEPS = [
  { step: '01', title: 'Add a provider key', body: 'Paste an API key from your preferred AI provider. Hera validates it against the provider before saving.' },
  { step: '02', title: 'Describe your app', body: 'Type what you want to build. Hera plans the files, then creates and runs them step by step.' },
  { step: '03', title: 'Review, run, iterate', body: 'Watch the live preview, inspect the code and terminal, and ask Hera for changes.' },
];

const PROVIDERS = ['OpenAI', 'Anthropic', 'Google Gemini', 'Groq', 'OpenRouter', 'Ollama'];

export default function Index() {
  const { user } = useAuthUser();

  return (
    <div className="min-h-screen w-full bg-hera-elements-background-depth-1 text-hera-elements-textPrimary relative overflow-x-hidden">
      {/* background glow */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(60%_60%_at_50%_0%,rgba(139,92,246,0.28),transparent_70%)]" />

      <header className="relative z-10 max-w-6xl mx-auto flex items-center justify-between px-6 h-16">
        <Link to="/" className="flex items-center gap-2 no-underline text-hera-elements-textPrimary">
          <img src="/hera-logo.svg" alt="Hera AI" className="w-8 h-8" />
          <span className="text-lg font-semibold tracking-[0.18em] leading-none">
            HERA<span className="ml-1.5 text-[10px] font-medium tracking-[0.2em] text-hera-elements-textTertiary">AI</span>
          </span>
        </Link>
        <nav className="flex items-center gap-2 sm:gap-3">
          {user ? (
            <Link
              to="/dashboard"
              className="px-4 py-2 rounded-lg text-sm font-medium no-underline bg-hera-elements-button-primary-background text-hera-elements-button-primary-text hover:bg-hera-elements-button-primary-backgroundHover"
            >
              Open dashboard
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="px-4 py-2 rounded-lg text-sm no-underline text-hera-elements-textSecondary hover:text-hera-elements-textPrimary"
              >
                Sign in
              </Link>
              <Link
                to="/signup"
                className="px-4 py-2 rounded-lg text-sm font-medium no-underline bg-hera-elements-button-primary-background text-hera-elements-button-primary-text hover:bg-hera-elements-button-primary-backgroundHover"
              >
                Get started
              </Link>
            </>
          )}
        </nav>
      </header>

      <main className="relative z-10">
        <section className="max-w-5xl mx-auto px-6 pt-16 pb-20 text-center">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-hera-elements-borderColor bg-hera-elements-background-depth-2 text-xs text-hera-elements-textSecondary">
            <span className="w-1.5 h-1.5 rounded-full bg-green-400" />
            Self-hosted · Bring your own key · MIT licensed core
          </span>
          <h1 className="mt-6 text-4xl sm:text-6xl font-bold tracking-tight leading-[1.08]">
            Describe an app.
            <br />
            <span className="bg-gradient-to-r from-violet-400 via-indigo-400 to-cyan-300 bg-clip-text text-transparent">
              Hera builds it for real.
            </span>
          </h1>
          <p className="mt-6 max-w-2xl mx-auto text-base sm:text-lg text-hera-elements-textSecondary leading-relaxed">
            Hera AI is an open, self-hosted AI app builder. Use your own AI provider keys, watch Hera write and run a real project in your
            browser, preview it live, and export the code whenever you want.
          </p>
          <div className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              to={user ? '/dashboard' : '/signup'}
              className="w-full sm:w-auto px-6 py-3 rounded-xl text-sm font-semibold no-underline bg-hera-elements-button-primary-background text-hera-elements-button-primary-text hover:bg-hera-elements-button-primary-backgroundHover transition-colors"
            >
              {user ? 'Go to your projects' : 'Start building free'}
            </Link>
            <a
              href="#how-it-works"
              className="w-full sm:w-auto px-6 py-3 rounded-xl text-sm font-medium no-underline border border-hera-elements-borderColor bg-hera-elements-background-depth-2 text-hera-elements-textPrimary hover:border-hera-elements-borderColorActive transition-colors"
            >
              See how it works
            </a>
          </div>
          <p className="mt-4 text-xs text-hera-elements-textTertiary">
            You pay AI providers directly for usage. Hera never resells tokens or hides provider costs.
          </p>

          <div className="mt-14 rounded-2xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 p-2 shadow-2xl">
            <div className="rounded-xl bg-hera-elements-background-depth-3 overflow-hidden">
              <div className="flex items-center gap-1.5 px-4 h-10 border-b border-hera-elements-borderColor">
                <span className="w-2.5 h-2.5 rounded-full bg-red-400/80" />
                <span className="w-2.5 h-2.5 rounded-full bg-yellow-400/80" />
                <span className="w-2.5 h-2.5 rounded-full bg-green-400/80" />
                <span className="ml-3 text-xs text-hera-elements-textTertiary">hera — workspace</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 text-left">
                <div className="p-5 border-b md:border-b-0 md:border-r border-hera-elements-borderColor">
                  <div className="text-xs text-hera-elements-textTertiary mb-2">You</div>
                  <div className="text-sm bg-hera-elements-messages-background rounded-lg p-3">
                    Build a recipe manager with search, tags, favorites and a grocery list.
                  </div>
                  <div className="mt-4 text-xs text-hera-elements-textTertiary mb-2">Hera</div>
                  <div className="text-sm space-y-2 text-hera-elements-textSecondary">
                    <p>Planning the data model and components…</p>
                    <ul className="space-y-1.5 font-mono text-xs">
                      <li>
                        <span className="text-hera-elements-icon-success">✓</span> created index.html
                      </li>
                      <li>
                        <span className="text-hera-elements-icon-success">✓</span> created src/App.tsx
                      </li>
                      <li>
                        <span className="text-hera-elements-icon-success">✓</span> ran npm install
                      </li>
                      <li>
                        <span className="text-hera-elements-icon-success">✓</span> ran npm run dev
                      </li>
                    </ul>
                  </div>
                </div>
                <div className="p-5 flex flex-col">
                  <div className="text-xs text-hera-elements-textTertiary mb-2">Live preview</div>
                  <div className="flex-1 rounded-lg border border-hera-elements-borderColor bg-hera-elements-background-depth-1 p-4 min-h-[190px]">
                    <div className="h-2.5 w-24 rounded bg-hera-elements-borderColor mb-4" />
                    <div className="grid grid-cols-3 gap-2">
                      {[1, 2, 3, 4, 5, 6].map((n) => (
                        <div key={n} className="rounded-md border border-hera-elements-borderColor p-2 space-y-2">
                          <div className="h-10 rounded bg-gradient-to-br from-violet-500/30 to-cyan-400/20" />
                          <div className="h-1.5 w-3/4 rounded bg-hera-elements-borderColor" />
                          <div className="h-1.5 w-1/2 rounded bg-hera-elements-borderColor" />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="max-w-6xl mx-auto px-6 py-16 border-t border-hera-elements-borderColor">
          <div className="text-center mb-12">
            <h2 className="text-2xl sm:text-3xl font-bold">Everything you need to ship an app</h2>
            <p className="mt-2 text-sm text-hera-elements-textSecondary">No toy demos. Hera runs your project like a developer would.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {FEATURES.map((feature) => (
              <div
                key={feature.title}
                className="rounded-2xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 p-6 hover:border-hera-elements-borderColorActive transition-colors"
              >
                <div className={`${feature.icon} text-2xl text-hera-elements-item-contentAccent mb-3`} />
                <h3 className="font-semibold text-base">{feature.title}</h3>
                <p className="mt-2 text-sm text-hera-elements-textSecondary leading-relaxed">{feature.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="how-it-works" className="max-w-6xl mx-auto px-6 py-16 border-t border-hera-elements-borderColor">
          <div className="text-center mb-12">
            <h2 className="text-2xl sm:text-3xl font-bold">How it works</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {STEPS.map((step) => (
              <div key={step.step} className="rounded-2xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 p-6">
                <div className="text-xs font-mono text-hera-elements-item-contentAccent">{step.step}</div>
                <h3 className="mt-2 font-semibold text-lg">{step.title}</h3>
                <p className="mt-2 text-sm text-hera-elements-textSecondary leading-relaxed">{step.body}</p>
              </div>
            ))}
          </div>
          <div className="mt-8 flex flex-wrap justify-center gap-2">
            {PROVIDERS.map((provider) => (
              <span
                key={provider}
                className="px-3 py-1.5 rounded-full border border-hera-elements-borderColor bg-hera-elements-background-depth-2 text-xs text-hera-elements-textSecondary"
              >
                {provider}
              </span>
            ))}
          </div>
        </section>

        <section className="max-w-4xl mx-auto px-6 py-20 text-center">
          <h2 className="text-2xl sm:text-4xl font-bold">Your keys. Your data. Your builder.</h2>
          <p className="mt-4 text-sm sm:text-base text-hera-elements-textSecondary max-w-xl mx-auto">
            Create an account and build your first Hera project in under a minute.
          </p>
          <Link
            to={user ? '/dashboard' : '/signup'}
            className="inline-block mt-8 px-7 py-3 rounded-xl text-sm font-semibold no-underline bg-hera-elements-button-primary-background text-hera-elements-button-primary-text hover:bg-hera-elements-button-primary-backgroundHover"
          >
            {user ? 'Open dashboard' : 'Create your account'}
          </Link>
        </section>
      </main>

      <footer className="relative z-10 border-t border-hera-elements-borderColor">
        <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-hera-elements-textTertiary">
          <span>© {new Date().getFullYear()} Launchpad Labs Inc. Hera AI.</span>
          <span>
            Built on the MIT-licensed Bolt.new core by StackBlitz. See NOTICE for attribution.
          </span>
        </div>
      </footer>
    </div>
  );
}
