import type { MetaFunction } from '@remix-run/node';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { formatDateTime, type ProjectRecord } from '~/types/hera';
import { AppShell } from '~/components/layout/AppShell';
import { SiteFooter } from '~/components/layout/SiteFooter';
import { Link, useNavigate } from '@remix-run/react';
import { toast } from 'react-toastify';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { apiJson, useAuthUser, waitForAuthUser } from '~/lib/auth';
import { ContinueWithGoogleButton } from '~/components/auth/GoogleButton';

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

const PENDING_PROMPT_KEY = 'hera_pending_prompt';

const TEMPLATES = [
  {
    label: 'Website',
    icon: 'i-ph:globe',
    prompt: 'Build a responsive marketing website with a hero section, features and a contact form',
  },
  {
    label: 'App',
    icon: 'i-ph:squares-four',
    prompt: 'Build a full-stack web app with a dashboard, forms and persistent data',
  },
  {
    label: 'Prototype',
    icon: 'i-ph:flask',
    prompt: 'Build an interactive prototype of my product idea with realistic sample data',
  },
  {
    label: 'Slides',
    icon: 'i-ph:presentation-chart',
    prompt: 'Build a web-based slide presentation with keyboard navigation and clean typography',
  },
];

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

const PROVIDERS = ['OpenAI', 'Anthropic', 'Google Gemini', 'Groq', 'OpenRouter', 'Ollama'];

const MENU_GROUPS = [
  {
    title: 'Build',
    links: [
      { label: 'Dashboard', to: '/dashboard' },
      { label: 'AI providers', to: '/providers' },
      { label: 'Usage & activity', to: '/usage' },
      { label: 'Pricing', to: '/pricing' },
    ],
  },
  {
    title: 'Account',
    links: [
      { label: 'Account settings', to: '/account' },
      { label: 'Sign in', to: '/login' },
    ],
  },
];

function projectNameFromPrompt(prompt: string): string {
  const clean = prompt.replace(/\s+/g, ' ').trim();

  return clean.length > 44 ? `${clean.slice(0, 44).trimEnd()}…` : clean || 'Untitled project';
}

export default function Index() {
  const navigate = useNavigate();
  const { user, loading } = useAuthUser();
  const [prompt, setPrompt] = useState('');

  useEffect(() => {
    const template = new URLSearchParams(window.location.search).get('template');
    const presets: Record<string, string> = {
      website: 'Build a responsive marketing website with a hero section, features and a contact form',
      prototype: 'Build an interactive prototype of my product idea with realistic sample data',
    };

    if (template && presets[template]) {
      setPrompt(presets[template]);
      textareaRef.current?.focus();
    }
  }, []);

  const [submitting, setSubmitting] = useState(false);
  const [showGetStarted, setShowGetStarted] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const reduceMotion = useReducedMotion();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [recentProjects, setRecentProjects] = useState<ProjectRecord[]>([]);

  useEffect(() => {
    if (!user) {
      return;
    }

    apiJson<{ projects: ProjectRecord[] }>('/api/projects')
      .then((data) => setRecentProjects(data.projects.slice(0, 4)))
      .catch(() => undefined);
  }, [user]);

  useEffect(() => {
    try {
      const pending = sessionStorage.getItem(PENDING_PROMPT_KEY);

      if (pending) {
        sessionStorage.removeItem(PENDING_PROMPT_KEY);
        setPrompt(pending);
        textareaRef.current?.focus();
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowGetStarted(false);
        setShowMenu(false);
      }
    };

    window.addEventListener('keydown', onKey);

    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const startWithPrompt = async (value: string) => {
    const trimmed = value.trim();

    if (!trimmed || submitting) {
      return;
    }

    const resolvedUser = user || (loading ? await waitForAuthUser() : null);

    if (!resolvedUser) {
      try {
        sessionStorage.setItem(PENDING_PROMPT_KEY, trimmed);
      } catch {
        // storage unavailable
      }
      navigate('/signup', { state: { from: '/dashboard' } });

      return;
    }

    setSubmitting(true);

    try {
      const { project } = await apiJson<{ project: { id: string } }>('/api/projects', {
        method: 'POST',
        body: JSON.stringify({ name: projectNameFromPrompt(trimmed) }),
      });
      navigate(`/projects/${project.id}?prompt=${encodeURIComponent(trimmed)}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create the project.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void startWithPrompt(prompt);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void startWithPrompt(prompt);
    }
  };

  const handleTemplate = (template: string) => {
    setPrompt(template);
    textareaRef.current?.focus();
  };

  const page = (
    <div className="min-h-screen w-full bg-[#050505] text-white relative overflow-x-hidden">
      {/* Header — Bolt-style wordmark, blue Get Started, hamburger */}
      {!user && (
        <header className="relative z-20 flex items-center justify-between px-4 sm:px-6 h-16 max-w-[1400px] mx-auto">
          <Link to="/" className="flex items-center gap-2 no-underline text-white">
            <img src="/hera-mark.svg" alt="" className="w-8 h-9" />
            <span className="text-xl font-semibold tracking-tight text-white">Hera</span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            {user ? (
              <Link
                to="/dashboard"
                className="px-4 sm:px-5 py-2.5 rounded-lg bg-[#168BFF] hover:bg-[#0B63F6] text-white text-sm font-medium no-underline transition-colors"
              >
                Dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/pricing"
                  className="hidden sm:inline-block px-3 py-2 rounded-lg text-sm no-underline text-white/70 hover:text-white"
                >
                  Pricing
                </Link>
                <Link
                  to="/login"
                  className="hidden sm:inline-block px-3 py-2 rounded-lg text-sm no-underline text-white/70 hover:text-white"
                >
                  Sign in
                </Link>
                <button
                  type="button"
                  onClick={() => setShowGetStarted(true)}
                  className="px-4 sm:px-5 py-2.5 rounded-lg bg-[#168BFF] hover:bg-[#0B63F6] text-white text-sm font-medium border-0 cursor-pointer transition-colors"
                >
                  Get Started
                </button>
              </>
            )}
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setShowMenu(true)}
              className="w-10 h-10 flex flex-col items-center justify-center gap-1.5 bg-transparent border-0 cursor-pointer rounded-lg hover:bg-white/5"
            >
              <span className="w-6 h-0.5 bg-white rounded" />
              <span className="w-6 h-0.5 bg-white rounded" />
              <span className="w-6 h-0.5 bg-white rounded" />
            </button>
          </div>
        </header>
      )}

      {/* Hero card — deep blue gradient + prompt box, matching bolt.new */}
      <main className="relative z-10 px-3 sm:px-5 pb-16">
        {user && (
          <div className="max-w-[1400px] mx-auto flex flex-wrap items-center justify-end gap-4 sm:gap-6 px-2 pt-4 text-xs text-white/60">
            <span title="Coming soon" className="cursor-not-allowed opacity-50">
              Community (Coming soon)
            </span>
            <span title="Coming soon" className="cursor-not-allowed opacity-50">
              Enterprise (Coming soon)
            </span>
            <Link to="/?template=website" className="hover:text-white no-underline">
              Templates
            </Link>
            <Link to="/skills" className="hover:text-white no-underline">
              Resources
            </Link>
            <span title="Coming soon" className="cursor-not-allowed opacity-50">
              Careers (Coming soon)
            </span>
            <Link to="/pricing" className="hover:text-white no-underline">
              Pricing
            </Link>
          </div>
        )}
        <section
          className="max-w-[1400px] mx-auto rounded-2xl border border-[#1f1f1f] px-4 sm:px-8 pt-12 sm:pt-20 pb-14 overflow-hidden relative"
          style={{
            background: 'radial-gradient(80% 75% at 50% 8%, #0b7bff 0%, #0052d4 34%, #00277a 62%, #060a18 100%)',
          }}
        >
          <div className="max-w-3xl mx-auto text-center">
            <h1 className="text-4xl sm:text-6xl font-bold tracking-tight leading-[1.08] text-white">
              What will you build today?
            </h1>
            <p className="mt-4 sm:mt-5 text-lg sm:text-2xl text-white/80 leading-snug">
              Create stunning apps &amp; websites by chatting with AI.
            </p>

            {/* Prompt composer */}
            <form
              onSubmit={handleSubmit}
              className="mt-10 sm:mt-12 text-left rounded-[24px] border border-[#2c2c2e] bg-[#151515] p-4 sm:p-5 shadow-[0_20px_60px_rgba(0,0,0,0.45)]"
            >
              <textarea
                ref={textareaRef}
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={handleKeyDown}
                rows={3}
                placeholder="Let's build a"
                className="w-full bg-transparent border-0 outline-none resize-none text-lg sm:text-xl text-white placeholder:text-[#8e8e93] px-1"
              />
              <div className="flex items-center gap-3 mt-2">
                <button
                  type="button"
                  aria-label="Add attachment"
                  title="Describe what you want to build in the box above"
                  onClick={() => textareaRef.current?.focus()}
                  className="w-10 h-10 rounded-full border border-[#3a3a3c] bg-transparent text-white/80 hover:text-white hover:border-white/40 flex items-center justify-center text-xl cursor-pointer"
                >
                  +
                </button>
                <button
                  type="button"
                  aria-label="Enhance prompt"
                  title="Describe your idea to get started"
                  onClick={() => handleTemplate(TEMPLATES[0].prompt)}
                  className="w-10 h-10 rounded-full bg-transparent border-0 text-white/70 hover:text-white flex items-center justify-center text-xl cursor-pointer"
                >
                  <span className="i-ph:lightbulb text-xl" />
                </button>
                <div className="flex-1" />
                <button
                  type="button"
                  aria-label="Voice input is not available in this build"
                  title="Voice input is not available in this build"
                  onClick={() => toast.info('Voice input — Coming soon. Type your idea instead.')}
                  className="w-10 h-10 rounded-full bg-transparent border-0 text-white/60 cursor-pointer flex items-center justify-center text-lg"
                >
                  <span className="i-ph:microphone text-lg" />
                </button>
                <button
                  type="submit"
                  disabled={submitting || !prompt.trim()}
                  aria-label="Send prompt"
                  className="h-10 px-5 rounded-xl bg-[#168BFF] hover:bg-[#0B63F6] disabled:opacity-50 text-white border-0 cursor-pointer flex items-center justify-center transition-colors"
                >
                  <span className="i-ph:arrow-right text-lg" />
                </button>
              </div>
            </form>

            {/* Quick-start templates */}
            <div className="mt-8 grid grid-cols-4 gap-2 sm:gap-3 max-w-xl mx-auto">
              {TEMPLATES.map((template) => (
                <button
                  key={template.label}
                  type="button"
                  onClick={() => handleTemplate(template.prompt)}
                  className="flex flex-col items-center gap-2 bg-transparent border-0 cursor-pointer group"
                >
                  <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl border border-[#33333a] bg-[#111114]/80 group-hover:border-[#168BFF] group-hover:bg-[#151a28] flex items-center justify-center transition-colors">
                    <span className={`${template.icon} text-xl sm:text-2xl text-white/85`} />
                  </span>
                  <span className="text-xs sm:text-sm text-white/75 group-hover:text-white">{template.label}</span>
                </button>
              ))}
            </div>

            <p className="mt-10 text-base text-white/50">or start from</p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() =>
                  handleTemplate('Build a clean landing page inspired by a Figma design, with responsive sections')
                }
                className="px-4 py-2 rounded-full border border-[#33333a] bg-transparent text-white/80 hover:text-white hover:border-white/40 text-sm cursor-pointer flex items-center gap-2"
              >
                <span className="i-ph:figma-logo" /> Figma
              </button>
              <button
                type="button"
                onClick={() =>
                  handleTemplate('Build a team dashboard template with projects, tasks, members and activity')
                }
                className="px-4 py-2 rounded-full border border-[#33333a] bg-transparent text-white/80 hover:text-white hover:border-white/40 text-sm cursor-pointer flex items-center gap-2"
              >
                <span className="i-ph:layout" /> Team template
              </button>
            </div>
          </div>
        </section>

        {user && recentProjects.length > 0 && (
          <section className="max-w-[1400px] mx-auto px-4 sm:px-8 pt-8">
            <div className="text-sm font-medium text-white/70">Recently edited</div>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {recentProjects.map((project) => (
                <Link
                  key={project.id}
                  to={`/projects/${project.id}`}
                  className="rounded-xl border border-[#292929] bg-[#151515] p-4 no-underline hover:border-[#168BFF]/60 transition-colors"
                >
                  <div className="text-sm font-medium text-white truncate">{project.name}</div>
                  <div className="mt-1 text-xs text-white/40">
                    {project.fileCount} files · {formatDateTime(project.updatedAt)}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Running ecosystem logos */}
        <div className="max-w-[1400px] mx-auto px-4 sm:px-8 pt-16">
          <p className="text-center text-xs uppercase tracking-[0.18em] text-white/35">
            Works alongside the tools you use
          </p>
          <div className="hera-marquee mt-6 py-3">
            <div className="hera-marquee-track items-center">
              {[0, 1].map((repeat) => (
                <div key={repeat} className="flex items-center gap-12 sm:gap-16 pr-12 sm:pr-16 shrink-0">
                  <span className="flex items-center gap-2 text-lg sm:text-xl font-semibold text-white/35 tracking-tight">
                    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                    Google
                  </span>
                  <span className="text-lg sm:text-xl font-bold text-white/35 tracking-tight">aws</span>
                  <span className="flex items-center gap-2 text-lg sm:text-xl font-semibold text-white/35 tracking-tight">
                    <span className="i-ph:globe-hemisphere-west text-xl" /> Opera
                  </span>
                  <span className="flex items-center gap-2 text-lg sm:text-xl font-semibold text-white/35 tracking-tight">
                    <span className="i-ph:sparkle text-xl" /> ChatGPT
                  </span>
                  <span className="flex items-center gap-2 text-lg sm:text-xl font-semibold text-white/35 tracking-tight">
                    <span className="i-ph:flame text-xl" /> Firebase
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Empowering builders — vertical glowing line, matching bolt.new */}
        <section className="max-w-[1400px] mx-auto px-4 sm:px-8 pt-16 text-center">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#292929] bg-[#121212] text-xs sm:text-sm text-white/70">
            <span className="w-2 h-2 rounded-full bg-green-400" />
            Self-hosted · Bring your own key · MIT licensed core
          </div>
          <div className="mt-14 flex flex-col items-center">
            <div className="w-px h-28 bg-gradient-to-b from-transparent via-[#168BFF] to-[#168BFF]" />
            <div className="w-4 h-4 rounded-full bg-white shadow-[0_0_24px_8px_rgba(0,144,255,0.8)]" />
          </div>
          <h2 className="mt-10 text-3xl sm:text-5xl font-bold tracking-tight text-white max-w-3xl mx-auto leading-tight">
            Empowering product builders with the most powerful AI models
          </h2>
          <p className="mt-4 max-w-2xl mx-auto text-sm sm:text-lg text-white/60 leading-relaxed">
            Connect your own provider keys — OpenAI, Anthropic, Gemini, Groq, OpenRouter or local Ollama. You pay
            providers directly; Hera never resells tokens or hides costs.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
            {PROVIDERS.map((provider) => (
              <span
                key={provider}
                className="px-3 py-1.5 rounded-full border border-[#292929] bg-[#121212] text-xs text-white/70"
              >
                {provider}
              </span>
            ))}
          </div>
        </section>

        {/* Your model, every time */}
        <section className="max-w-3xl mx-auto px-4 sm:px-8 pt-16">
          <div className="rounded-2xl border border-[#292929] bg-[#121212] p-6 sm:p-8">
            <h2 className="text-2xl font-bold text-white">Your model, every time</h2>
            <p className="mt-2 text-sm text-white/60 leading-relaxed">
              Choose the provider and model for each project, or set an account default. Hera encrypts your keys on the
              server and never exposes them to the browser.
            </p>
            <div className="mt-6 rounded-xl border border-[#292929] bg-[#151515] p-5">
              <div className="font-semibold text-white">Hera Agent</div>
              <div className="mt-3 flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-white/90">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#168BFF]" /> BYOK providers
                </span>
                <span className="px-2.5 py-1 rounded-lg border border-[#3a3a40] text-xs text-white/70">All users</span>
              </div>
              <div className="mt-4 pt-4 border-t border-[#292929] grid grid-cols-2 gap-3 text-xs text-white/60">
                <div>Keys: encrypted at rest (AES-256-GCM)</div>
                <div>Execution: browser WebContainer</div>
                <div>Data: your own Firebase project</div>
                <div>Export: source ZIP anytime</div>
              </div>
            </div>
          </div>
        </section>

        {/* Features */}
        <section className="max-w-6xl mx-auto px-6 py-16">
          <div className="text-center mb-10">
            <h2 className="text-2xl sm:text-3xl font-bold text-white">Everything you need to ship an app</h2>
            <p className="mt-2 text-sm text-white/60">No toy demos. Hera runs your project like a developer would.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {FEATURES.map((feature) => (
              <div key={feature.title} className="rounded-2xl border border-[#292929] bg-[#121212] p-6">
                <div className={`${feature.icon} text-2xl text-[#168BFF] mb-3`} />
                <h3 className="font-semibold text-base text-white">{feature.title}</h3>
                <p className="mt-2 text-sm text-white/60 leading-relaxed">{feature.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Footer CTA */}
        <section className="max-w-4xl mx-auto px-6 py-14 text-center">
          <h2 className="text-2xl sm:text-4xl font-bold text-white">Your keys. Your data. Your builder.</h2>
          <p className="mt-4 text-sm sm:text-base text-white/60">
            Create an account and build your first Hera project in under a minute.
          </p>
          <button
            type="button"
            onClick={() => (user ? navigate('/dashboard') : setShowGetStarted(true))}
            className="mt-8 px-7 py-3 rounded-xl bg-[#168BFF] hover:bg-[#0B63F6] text-white text-sm font-semibold border-0 cursor-pointer"
          >
            {user ? 'Open dashboard' : 'Get Started'}
          </button>
        </section>
      </main>

      <SiteFooter brandInHeader />

      {/* Get Started modal (Bolt-style) */}
      <AnimatePresence>
        {showGetStarted && (
          <motion.div
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
            onClick={() => setShowGetStarted(false)}
          >
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.18 }}
              className="relative w-full max-w-md rounded-2xl border border-[#292929] bg-[#151515] p-8 shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                aria-label="Close"
                onClick={() => setShowGetStarted(false)}
                className="absolute top-4 right-4 w-8 h-8 rounded-lg bg-transparent border-0 text-white/70 hover:text-white text-2xl cursor-pointer"
              >
                ×
              </button>
              <img src="/hera-logo.svg" alt="Hera" className="mx-auto w-24 h-auto" />
              <p className="mt-8 text-center text-base text-white/80 leading-relaxed">
                Create a new account using email and password to start building with your own AI keys.
              </p>
              <div className="mt-7 space-y-3">
                <ContinueWithGoogleButton label="Continue with Google" />
                <Link
                  to="/signup"
                  className="w-full py-3 rounded-xl border border-[#383838] bg-[#151515] hover:border-white/40 text-white text-sm font-medium no-underline flex items-center justify-center gap-2"
                >
                  <span className="i-ph:envelope text-lg" /> Sign up with email and password
                </Link>
                <Link
                  to="/login"
                  className="w-full py-3 rounded-xl bg-[#168BFF] hover:bg-[#0B63F6] text-white text-sm font-medium no-underline flex items-center justify-center"
                >
                  Sign in
                </Link>
              </div>
              <p className="mt-6 text-center text-xs text-white/40">
                You pay AI providers directly. Hera never resells tokens.
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hamburger menu drawer */}
      <AnimatePresence>
        {showMenu && (
          <motion.div
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 bg-black/80"
            onClick={() => setShowMenu(false)}
          >
            <motion.div
              initial={reduceMotion ? false : { x: 40, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 40, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-y-0 right-0 w-full max-w-sm bg-[#101010] border-l border-[#292929] p-6 flex flex-col justify-between"
              onClick={(event) => event.stopPropagation()}
            >
              <div>
                <div className="flex items-center justify-between mb-10">
                  <span className="flex items-center gap-2 text-lg font-semibold tracking-tight text-white">
                    <img src="/hera-mark.svg" alt="" className="w-6 h-7" />
                    Hera
                  </span>
                  <button
                    type="button"
                    aria-label="Close menu"
                    onClick={() => setShowMenu(false)}
                    className="w-9 h-9 rounded-lg bg-transparent border-0 text-white text-2xl cursor-pointer"
                  >
                    ×
                  </button>
                </div>
                {MENU_GROUPS.map((group) => (
                  <div key={group.title} className="mb-8">
                    <div className="text-xs uppercase tracking-widest text-white/40 mb-3">{group.title}</div>
                    <div className="space-y-1">
                      {group.links.map((link) => (
                        <Link
                          key={link.to}
                          to={link.to}
                          onClick={() => setShowMenu(false)}
                          className="block py-2.5 text-lg text-white/90 hover:text-white no-underline"
                        >
                          {link.label}
                        </Link>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="pt-5 border-t border-[#222] flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(false);
                    setShowGetStarted(true);
                  }}
                  className="px-5 py-2.5 rounded-lg bg-[#168BFF] hover:bg-[#0B63F6] text-white text-sm font-medium border-0 cursor-pointer"
                >
                  Get Started
                </button>
                <Link to="/login" onClick={() => setShowMenu(false)} className="text-sm text-white/70 no-underline">
                  Sign in
                </Link>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  if (user) {
    return (
      <AppShell user={user} active="/" padded={false}>
        {page}
      </AppShell>
    );
  }

  return page;
}
