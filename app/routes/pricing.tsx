import type { MetaFunction } from '@remix-run/node';
import { Link } from '@remix-run/react';
import { HeraBrand } from '~/components/layout/AppShell';

export const meta: MetaFunction = () => [{ title: 'Pricing — Hera AI' }];

const PLANS = [
  {
    name: 'Normal',
    price: '99',
    period: '/ month',
    desc: 'For individual builders getting started with Hera.',
    features: ['Unlimited local projects', 'Bring your own AI provider keys', 'WebContainer workspace & live preview', 'Source ZIP export'],
    highlight: false,
  },
  {
    name: 'Premium',
    price: '199',
    period: '/ month',
    desc: 'For regular builders who need more room to ship.',
    features: ['Everything in Normal', 'Priority workspace features', 'Team-ready project organization', 'Advanced usage analytics'],
    highlight: true,
  },
  {
    name: 'Ascend',
    price: '299',
    period: '/ month',
    desc: 'For power users and small teams building production apps.',
    features: ['Everything in Premium', 'Admin tooling & role controls', 'Extended activity history', 'Priority support'],
    highlight: false,
  },
];

export default function PricingRoute() {
  return (
    <div className="min-h-screen w-full bg-[#050505] text-white relative overflow-x-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(70%_60%_at_50%_0%,rgba(22,139,255,0.22),transparent_70%)]" />

      <header className="relative z-10 max-w-6xl mx-auto flex items-center justify-between px-4 sm:px-6 h-16">
        <HeraBrand />
        <div className="flex items-center gap-3">
          <Link to="/login" className="text-sm text-[#A1A1AA] hover:text-white no-underline">
            Sign in
          </Link>
          <Link
            to="/signup"
            className="px-4 py-2 rounded-lg bg-[#168BFF] hover:bg-[#0B63F6] text-white text-sm font-medium no-underline transition-colors"
          >
            Get Started
          </Link>
        </div>
      </header>

      <main className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-14 pb-20 text-center">
        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight">Pricing</h1>
        <p className="mt-3 text-base text-[#A1A1AA]">Start free with your own keys. Pick a plan when payments open.</p>

        <div className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#292929] bg-[#151515] text-xs text-[#A1A1AA]">
          <span className="w-2 h-2 rounded-full bg-[#168BFF]" />
          Payment integration is coming soon — no cards are charged today.
        </div>

        <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-5 text-left">
          {PLANS.map((plan) => (
            <div
              key={plan.name}
              className={`rounded-2xl border p-6 flex flex-col transition-colors ${
                plan.highlight ? 'border-[#168BFF] bg-[#151515] shadow-[0_0_40px_rgba(22,139,255,0.12)]' : 'border-[#292929] bg-[#151515]'
              }`}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-semibold">{plan.name}</h2>
                {plan.highlight && (
                  <span className="text-[10px] uppercase tracking-wider px-2 py-1 rounded-full bg-[#168BFF]/15 text-[#168BFF]">
                    Popular
                  </span>
                )}
              </div>
              <p className="mt-2 text-sm text-[#A1A1AA] min-h-[2.5rem]">{plan.desc}</p>
              <div className="mt-5 flex items-baseline gap-1">
                <span className="text-3xl font-bold">{plan.price}</span>
                <span className="text-sm text-[#A1A1AA]">Tk {plan.period}</span>
              </div>
              <button
                type="button"
                disabled
                className="mt-6 w-full py-2.5 rounded-lg bg-[#101010] border border-[#292929] text-sm font-medium text-[#A1A1AA] cursor-not-allowed"
                title="Payment is coming soon"
              >
                Payment coming soon
              </button>
              <ul className="mt-6 space-y-2.5 text-sm text-[#A1A1AA] border-t border-[#292929] pt-5">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2">
                    <span className="i-ph:check text-[#168BFF] mt-0.5 shrink-0" />
                    {feature}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 rounded-2xl border border-[#292929] bg-[#151515] p-6 text-left">
          <h3 className="text-lg font-semibold">Bring your own AI keys</h3>
          <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed">
            Hera is self-hosted and BYOK: you connect OpenAI, Anthropic, Google Gemini, Groq, OpenRouter or Ollama with your own keys.
            Your AI provider bills you directly for usage — Hera never resells tokens.
          </p>
          <Link to="/providers" className="inline-block mt-4 text-sm text-[#168BFF] no-underline hover:underline">
            Configure AI providers →
          </Link>
        </div>
      </main>

      <footer className="border-t border-[#292929]">
        <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#A1A1AA]">
          <span>© {new Date().getFullYear()} Launchpad Labs Inc. Hera AI.</span>
          <span>Built on the MIT-licensed Bolt.new core by StackBlitz. See NOTICE.</span>
        </div>
      </footer>
    </div>
  );
}
