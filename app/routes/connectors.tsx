import type { MetaFunction } from '@remix-run/node';
import { useState } from 'react';
import type { User } from 'firebase/auth';
import { Link } from '@remix-run/react';
import { RequireAuth } from '~/components/layout/AppShell';
import { SettingsShell } from '~/components/layout/SettingsShell';
import { apiJson } from '~/lib/auth';
import { useEffect } from 'react';

export const meta: MetaFunction = () => [{ title: 'Connectors — Hera AI' }];

interface PublicProvider {
  id: string;
  label: string;
  provider: string;
  last4?: string | null;
  models: string[];
}

const DIRECTORY = [
  {
    name: 'OpenAI',
    icon: 'i-ph:sparkle',
    desc: 'Connect OpenAI to use GPT and reasoning models.',
    kind: 'openai',
    available: true,
  },
  {
    name: 'Anthropic',
    icon: 'i-ph:brain',
    desc: 'Connect Claude models with your Anthropic API key.',
    kind: 'anthropic',
    available: true,
  },
  {
    name: 'Google Gemini',
    icon: 'i-ph:google-logo',
    desc: 'Connect Gemini models with your Google AI key.',
    kind: 'google',
    available: true,
  },
  {
    name: 'Groq',
    icon: 'i-ph:lightning',
    desc: 'Fast inference with your Groq API key.',
    kind: 'groq',
    available: true,
  },
  {
    name: 'OpenRouter',
    icon: 'i-ph:plugs-connected',
    desc: 'Access many models through one OpenRouter key.',
    kind: 'openrouter',
    available: true,
  },
  {
    name: 'Ollama',
    icon: 'i-ph:cpu',
    desc: 'Run open models from your own Ollama server.',
    kind: 'ollama',
    available: true,
  },
  {
    name: 'Notion',
    icon: 'i-ph:detective',
    desc: 'Connect Notion workspaces for notes, databases, and docs.',
    kind: 'notion',
    available: false,
  },
  {
    name: 'Linear',
    icon: 'i-ph:stack',
    desc: 'Connect Linear for issue tracking and project management.',
    kind: 'linear',
    available: false,
  },
  {
    name: 'Miro',
    icon: 'i-ph:whiteboard',
    desc: 'Connect Miro for collaborative whiteboards and diagramming.',
    kind: 'miro',
    available: false,
  },
  {
    name: 'Context7',
    icon: 'i-ph:books',
    desc: 'Connect Context7 for up-to-date library documentation.',
    kind: 'context7',
    available: false,
  },
  {
    name: 'Figma',
    icon: 'i-ph:figma-logo',
    desc: 'Import designs directly from Figma into your project.',
    kind: 'figma',
    available: false,
  },
  {
    name: 'Supabase',
    icon: 'i-ph:database',
    desc: 'Provision a Supabase database for generated apps.',
    kind: 'supabase',
    available: false,
  },
];

function ConnectorsContent({ user }: { user: User }) {
  const [tab, setTab] = useState<'directory' | 'mine'>('directory');
  const [search, setSearch] = useState('');
  const [connected, setConnected] = useState<PublicProvider[]>([]);

  useEffect(() => {
    apiJson<{ providers: PublicProvider[] }>('/api/providers')
      .then((data) => setConnected(data.providers))
      .catch(() => undefined);
  }, []);

  const connectedKinds = new Set(connected.map((p) => p.provider));
  const items = DIRECTORY.filter((item) => {
    const matchesSearch = `${item.name} ${item.desc}`.toLowerCase().includes(search.toLowerCase());

    return matchesSearch && (tab === 'directory' || connectedKinds.has(item.kind));
  });

  return (
    <SettingsShell user={user} active="/providers">
      <div className="max-w-4xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h1 className="text-3xl font-semibold text-white">Connectors</h1>
          <Link
            to="/providers"
            className="self-start px-4 py-2.5 rounded-lg bg-[#168BFF] hover:bg-[#0B63F6] text-white text-sm font-medium no-underline hera-btn-glow"
          >
            + Custom
          </Link>
        </div>

        <div className="mt-6 inline-flex rounded-xl border border-[#292929] bg-[#101010] p-1">
          <button
            type="button"
            onClick={() => setTab('directory')}
            className={`px-5 py-2 rounded-lg text-sm border-0 cursor-pointer ${
              tab === 'directory' ? 'bg-[#292929] text-white font-medium' : 'bg-transparent text-[#A1A1AA]'
            }`}
          >
            Connectors
          </button>
          <button
            type="button"
            onClick={() => setTab('mine')}
            className={`px-5 py-2 rounded-lg text-sm border-0 cursor-pointer ${
              tab === 'mine' ? 'bg-[#292929] text-white font-medium' : 'bg-transparent text-[#A1A1AA]'
            }`}
          >
            Your connections
          </button>
        </div>

        <div className="mt-4 flex gap-3">
          <div className="relative flex-1">
            <span className="i-ph:magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A1A1AA]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search connectors"
              className="w-full h-11 pl-10 pr-3 rounded-xl bg-[#151515] border border-[#292929] text-sm text-white placeholder:text-[#A1A1AA] outline-none focus:border-[#168BFF]"
            />
          </div>
          <button
            type="button"
            title="Filter: all connectors"
            className="w-11 h-11 rounded-xl border border-[#292929] bg-[#151515] text-[#A1A1AA] flex items-center justify-center cursor-default"
          >
            <span className="i-ph:funnel-simple text-lg" />
          </button>
        </div>

        <div className="mt-6 space-y-4">
          {items.map((item) => {
            const isConnected = connectedKinds.has(item.kind);

            return (
              <div
                key={item.kind}
                className="flex items-start gap-4 rounded-2xl border border-[#292929] bg-[#151515] p-4 sm:p-5 hera-card-hover"
              >
                <div className="w-14 h-14 rounded-xl bg-white flex items-center justify-center text-black text-2xl shrink-0">
                  <span className={item.icon} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold text-white">{item.name}</span>
                    {!item.available && (
                      <span className="text-[10px] uppercase tracking-wide px-2 py-0.5 rounded-full border border-[#292929] text-[#A1A1AA]">
                        Coming soon
                      </span>
                    )}
                    {isConnected && (
                      <span className="text-[10px] uppercase tracking-wide px-2 py-0.5 rounded-full bg-green-500/15 text-green-300">
                        Connected
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-[#A1A1AA] leading-snug">{item.desc}</p>
                  <div className="mt-2 text-xs text-[#A1A1AA]">Chat</div>
                </div>
                {item.available ? (
                  <Link
                    to="/providers"
                    className="self-center px-4 py-1.5 rounded-lg border border-[#292929] bg-[#101010] text-xs font-medium text-white hover:border-[#168BFF] no-underline whitespace-nowrap"
                  >
                    {isConnected ? 'Manage' : 'Connect'}
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="self-center px-4 py-1.5 rounded-lg border border-[#292929] bg-[#101010] text-xs text-[#A1A1AA] cursor-not-allowed whitespace-nowrap"
                  >
                    Coming soon
                  </button>
                )}
              </div>
            );
          })}
          {items.length === 0 && (
            <div className="rounded-2xl border border-dashed border-[#292929] p-10 text-center text-sm text-[#A1A1AA]">
              No connectors match your search.
            </div>
          )}
        </div>
      </div>
    </SettingsShell>
  );
}

export default function ConnectorsRoute() {
  return <RequireAuth>{(user) => <ConnectorsContent user={user} />}</RequireAuth>;
}
