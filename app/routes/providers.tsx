import type { MetaFunction } from '@remix-run/node';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { toast } from 'react-toastify';
import { RequireAuth } from '~/components/layout/AppShell';
import { SettingsShell } from '~/components/layout/SettingsShell';
import { apiJson } from '~/lib/auth';
import { PROVIDER_OPTIONS, providerLabel, type ProviderKind, type PublicProvider } from '~/types/hera';

export const meta: MetaFunction = () => [{ title: 'AI providers — Hera AI' }];

interface Defaults {
  providerId: string | null;
  model: string | null;
}

function ProvidersContent({ user }: { user: User }) {
  const [providers, setProviders] = useState<PublicProvider[]>([]);
  const [defaults, setDefaults] = useState<Defaults>({ providerId: null, model: null });
  const [encryptionConfigured, setEncryptionConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [providerKind, setProviderKind] = useState<ProviderKind>('openai');
  const [label, setLabel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedModels, setSelectedModels] = useState<Record<string, string>>({});
  const [connectionStatus, setConnectionStatus] = useState<
    Record<string, 'checking' | 'connected' | 'invalid' | 'failed'>
  >({});

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editKey, setEditKey] = useState('');
  const [editLabel, setEditLabel] = useState('');
  const [editBaseUrl, setEditBaseUrl] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const response = await apiJson<{
        providers: PublicProvider[];
        defaults: Defaults;
        encryptionConfigured: boolean;
      }>('/api/providers');
      setProviders(response.providers);
      setDefaults(response.defaults);
      setEncryptionConfigured(response.encryptionConfigured);
      setSelectedModels((current) => {
        const next = { ...current };

        for (const provider of response.providers) {
          if (!next[provider.id]) {
            next[provider.id] =
              response.defaults.providerId === provider.id &&
              response.defaults.model &&
              provider.models.includes(response.defaults.model)
                ? response.defaults.model
                : provider.models[0] || '';
          }
        }

        return next;
      });
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load providers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const option = PROVIDER_OPTIONS.find((item) => item.value === providerKind)!;

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();

    if (!encryptionConfigured) {
      toast.error('HERA_ENCRYPTION_KEY is not set on the server. Provider keys cannot be stored safely.');
      return;
    }

    setSaving(true);

    try {
      const response = await apiJson<{ provider: PublicProvider; models: string[] }>('/api/providers', {
        method: 'POST',
        body: JSON.stringify({
          intent: 'save',
          provider: providerKind,
          label: label.trim() || undefined,
          apiKey: apiKey.trim() || undefined,
          baseUrl: providerKind === 'ollama' ? baseUrl.trim() || undefined : undefined,
        }),
      });
      toast.success(`${response.provider.label} saved and validated (${response.models.length} models available).`);
      setLabel('');
      setApiKey('');
      setBaseUrl('');
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the provider.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (provider: PublicProvider) => {
    if (!window.confirm(`Remove ${provider.label}? Hera will no longer be able to use its key.`)) {
      return;
    }

    setBusyId(provider.id);

    try {
      await apiJson('/api/providers', {
        method: 'POST',
        body: JSON.stringify({ intent: 'delete', providerId: provider.id }),
      });
      toast.success('Provider removed.');
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not remove the provider.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRefreshModels = async (provider: PublicProvider) => {
    setBusyId(provider.id);

    try {
      const response = await apiJson<{ models: string[] }>('/api/providers', {
        method: 'POST',
        body: JSON.stringify({ intent: 'fetchModels', providerId: provider.id }),
      });
      toast.success(`Found ${response.models.length} models for ${provider.label}.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not refresh models.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSetDefault = async (provider: PublicProvider) => {
    const model = selectedModels[provider.id];

    if (!model) {
      toast.error('Select a model first.');
      return;
    }

    setBusyId(provider.id);

    try {
      await apiJson('/api/providers', {
        method: 'POST',
        body: JSON.stringify({ intent: 'setDefault', providerId: provider.id, model }),
      });
      setDefaults({ providerId: provider.id, model });
      toast.success(`Default model set to ${model}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not set the default model.');
    } finally {
      setBusyId(null);
    }
  };

  const startEdit = (provider: PublicProvider) => {
    setEditingId(provider.id);
    setEditKey('');
    setEditLabel(provider.label);
    setEditBaseUrl(provider.baseUrl || '');
  };

  const handleEditSave = async (provider: PublicProvider) => {
    if (!encryptionConfigured) {
      toast.error('HERA_ENCRYPTION_KEY is not set on the server.');
      return;
    }

    setBusyId(provider.id);

    try {
      await apiJson('/api/providers', {
        method: 'POST',
        body: JSON.stringify({
          intent: 'save',
          providerId: provider.id,
          provider: provider.provider,
          label: editLabel.trim() || undefined,
          apiKey: editKey.trim() || undefined,
          baseUrl: provider.provider === 'ollama' ? editBaseUrl.trim() || undefined : undefined,
        }),
      });
      toast.success('Provider updated.');
      setEditingId(null);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update the provider.');
    } finally {
      setBusyId(null);
    }
  };

  const testConnection = async (provider: PublicProvider) => {
    setConnectionStatus((current) => ({ ...current, [provider.id]: 'checking' }));

    try {
      await apiJson<{ models: string[] }>('/api/providers', {
        method: 'POST',
        body: JSON.stringify({ intent: 'fetchModels', providerId: provider.id }),
      });
      setConnectionStatus((current) => ({ ...current, [provider.id]: 'connected' }));
      toast.success(`${provider.label} connection verified.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      const status = /rejected the API key|API key/i.test(message) ? 'invalid' : 'failed';
      setConnectionStatus((current) => ({ ...current, [provider.id]: status }));
      toast.error(message || 'Connection test failed.');
    }
  };

  return (
    <SettingsShell user={user} active="/providers">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-2xl font-semibold">AI providers</h1>
        <p className="mt-1 text-sm text-hera-elements-textSecondary">
          Hera is bring-your-own-key. Connect one or more providers; keys are validated live, encrypted with AES-256-GCM
          on the server and never returned to the browser. Usage is billed by your provider directly.
        </p>

        {!encryptionConfigured && (
          <div className="mt-5 rounded-xl border border-yellow-500/40 bg-yellow-500/10 p-4 text-sm text-yellow-200">
            <strong>Server configuration needed:</strong> set <code className="kdb">HERA_ENCRYPTION_KEY</code> (64 hex
            characters, or a long random passphrase) in the server environment before adding provider keys.
          </div>
        )}

        {/* Integrations — Bolt-style applications list */}
        <div className="mt-8">
          <h2 className="text-base font-semibold">Integrations</h2>
          <p className="mt-1 text-xs text-white/45">
            Connect the AI providers you already use. Each key is encrypted on your server.
          </p>
          <div className="mt-4 overflow-hidden rounded-xl border border-[#292929] bg-[#151515] divide-y divide-[#26262a]">
            {[
              {
                kind: 'openai' as const,
                icon: 'i-ph:sparkle',
                name: 'OpenAI',
                desc: 'Connect your OpenAI API key to use GPT models.',
              },
              {
                kind: 'anthropic' as const,
                icon: 'i-ph:brain',
                name: 'Anthropic',
                desc: 'Connect Claude models with your Anthropic API key.',
              },
              {
                kind: 'google' as const,
                icon: 'i-ph:google-logo',
                name: 'Google Gemini',
                desc: 'Connect Gemini models with your Google AI key.',
              },
              {
                kind: 'ollama' as const,
                icon: 'i-ph:cpu',
                name: 'Ollama',
                desc: 'Run open models from your own Ollama server.',
              },
            ].map((item) => (
              <div key={item.kind} className="flex flex-col sm:flex-row sm:items-center gap-3 p-4">
                <div className="flex items-start gap-3 flex-1">
                  <span className="w-9 h-9 rounded-lg bg-[#101010] flex items-center justify-center text-[#168BFF] text-lg shrink-0">
                    <span className={item.icon} />
                  </span>
                  <div>
                    <div className="text-sm font-medium text-white">{item.name}</div>
                    <p className="mt-0.5 text-xs text-white/50">{item.desc}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setProviderKind(item.kind);
                    document
                      .getElementById('connect-provider-form')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="self-start sm:self-center px-4 py-1.5 rounded-lg border border-[#292929] bg-[#151515] hover:border-white/40 text-xs text-white cursor-pointer"
                >
                  Connect
                </button>
              </div>
            ))}
          </div>
        </div>

        <form
          id="connect-provider-form"
          onSubmit={handleSave}
          className="mt-6 rounded-2xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 p-5"
        >
          <h2 className="text-sm font-semibold">Connect a provider</h2>
          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-hera-elements-textSecondary">Provider</span>
              <select
                value={providerKind}
                onChange={(event) => setProviderKind(event.target.value as ProviderKind)}
                className="mt-1.5 w-full px-3 py-2.5 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-sm outline-none focus:border-hera-elements-borderColorActive"
              >
                {PROVIDER_OPTIONS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-hera-elements-textSecondary">Display label (optional)</span>
              <input
                type="text"
                value={label}
                onChange={(event) => setLabel(event.target.value)}
                maxLength={60}
                placeholder={`My ${option.label}`}
                className="mt-1.5 w-full px-3 py-2.5 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-sm outline-none focus:border-hera-elements-borderColorActive"
              />
            </label>
            <label className="block md:col-span-2">
              <span className="text-xs font-medium text-hera-elements-textSecondary">{option.keyLabel}</span>
              <input
                type="password"
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                placeholder={option.keyPlaceholder}
                autoComplete="off"
                className="mt-1.5 w-full px-3 py-2.5 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-sm outline-none focus:border-hera-elements-borderColorActive font-mono"
              />
            </label>
            {option.needsBaseUrl && (
              <label className="block md:col-span-2">
                <span className="text-xs font-medium text-hera-elements-textSecondary">Ollama base URL</span>
                <input
                  type="url"
                  value={baseUrl}
                  onChange={(event) => setBaseUrl(event.target.value)}
                  placeholder="http://localhost:11434"
                  className="mt-1.5 w-full px-3 py-2.5 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-sm outline-none focus:border-hera-elements-borderColorActive font-mono"
                />
                <span className="mt-1.5 block text-[11px] text-hera-elements-textTertiary">
                  The server connects to this address, so localhost means the server machine. For non-local hosts, an
                  allowlist must be configured with <code className="kdb">HERA_OLLAMA_ALLOWED_HOSTS</code>.
                </span>
              </label>
            )}
          </div>
          <div className="mt-4 flex items-center gap-3">
            <button
              type="submit"
              disabled={saving || !encryptionConfigured}
              className="px-4 py-2.5 rounded-lg text-sm font-semibold bg-hera-elements-button-primary-background text-hera-elements-button-primary-text hover:bg-hera-elements-button-primary-backgroundHover disabled:opacity-60 cursor-pointer border-0"
            >
              {saving ? 'Validating key with provider…' : 'Validate & save'}
            </button>
            <span className="text-xs text-hera-elements-textTertiary">
              Hera lists models from the provider to confirm the key works.
            </span>
          </div>
        </form>

        <div className="mt-8">
          <h2 className="text-sm font-semibold mb-3">Connected providers</h2>
          {loading ? (
            <div className="py-12 flex justify-center text-hera-elements-textSecondary">
              <div className="i-svg-spinners:90-ring-with-bg text-2xl" />
            </div>
          ) : loadError ? (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-5 text-sm text-red-300">
              {loadError}{' '}
              <button
                type="button"
                onClick={load}
                className="underline bg-transparent border-0 text-red-200 cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : providers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-hera-elements-borderColor p-10 text-center text-sm text-hera-elements-textSecondary">
              No providers connected yet. Add a key above to start building.
            </div>
          ) : (
            <div className="space-y-3">
              {providers.map((provider) => {
                const isDefault = defaults.providerId === provider.id;
                const isBusy = busyId === provider.id;
                const isEditing = editingId === provider.id;

                return (
                  <div
                    key={provider.id}
                    className="rounded-2xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">{provider.label}</span>
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-hera-elements-item-backgroundActive text-hera-elements-textSecondary">
                            {providerLabel(provider.provider)}
                          </span>
                          {isDefault && (
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-hera-elements-item-backgroundAccent text-hera-elements-item-contentAccent font-medium">
                              Default
                            </span>
                          )}
                          {(() => {
                            const status = connectionStatus[provider.id] || 'connected';
                            const labels: Record<string, string> = {
                              connected: 'Connected',
                              invalid: 'Invalid API key',
                              failed: 'Connection failed',
                              checking: 'Checking connection',
                            };
                            const colors: Record<string, string> = {
                              connected: 'bg-green-500/15 text-green-300',
                              invalid: 'bg-red-500/15 text-red-300',
                              failed: 'bg-amber-500/15 text-amber-300',
                              checking: 'bg-blue-500/15 text-blue-300',
                            };

                            return (
                              <span className={`text-[11px] px-2 py-0.5 rounded-full ${colors[status]}`}>
                                {labels[status]}
                              </span>
                            );
                          })()}
                        </div>
                        <div className="mt-1.5 text-xs text-hera-elements-textTertiary font-mono">
                          {provider.provider === 'ollama'
                            ? provider.baseUrl || 'http://localhost:11434'
                            : provider.last4
                              ? `API key ••••${provider.last4}`
                              : 'No API key stored'}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => (isEditing ? setEditingId(null) : startEdit(provider))}
                          disabled={isBusy}
                          className="px-3 py-1.5 rounded-lg text-xs border border-hera-elements-borderColor bg-transparent text-hera-elements-textSecondary hover:text-hera-elements-textPrimary cursor-pointer disabled:opacity-50"
                        >
                          {isEditing ? 'Cancel edit' : 'Edit'}
                        </button>
                        <button
                          type="button"
                          onClick={() => testConnection(provider)}
                          disabled={isBusy || connectionStatus[provider.id] === 'checking'}
                          className="px-3 py-1.5 rounded-lg text-xs border border-[#168BFF]/60 bg-[#168BFF]/10 text-[#168BFF] hover:bg-[#168BFF]/20 cursor-pointer disabled:opacity-50"
                        >
                          {connectionStatus[provider.id] === 'checking' ? 'Testing…' : 'Test connection'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRefreshModels(provider)}
                          disabled={isBusy}
                          className="px-3 py-1.5 rounded-lg text-xs border border-hera-elements-borderColor bg-transparent text-hera-elements-textSecondary hover:text-hera-elements-textPrimary cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? 'Working…' : 'Refresh models'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(provider)}
                          disabled={isBusy}
                          className="px-3 py-1.5 rounded-lg text-xs border-0 bg-transparent text-hera-elements-item-contentDanger hover:bg-red-500/10 cursor-pointer disabled:opacity-50"
                        >
                          Remove
                        </button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="mt-4 pt-4 border-t border-hera-elements-borderColor grid grid-cols-1 md:grid-cols-3 gap-3">
                        <input
                          type="text"
                          value={editLabel}
                          onChange={(event) => setEditLabel(event.target.value)}
                          placeholder="Display label"
                          className="px-3 py-2 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-sm outline-none focus:border-hera-elements-borderColorActive"
                        />
                        {provider.provider === 'ollama' ? (
                          <input
                            type="url"
                            value={editBaseUrl}
                            onChange={(event) => setEditBaseUrl(event.target.value)}
                            placeholder="Ollama base URL"
                            className="px-3 py-2 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-sm outline-none focus:border-hera-elements-borderColorActive font-mono"
                          />
                        ) : (
                          <span className="hidden md:block" />
                        )}
                        <input
                          type="password"
                          value={editKey}
                          onChange={(event) => setEditKey(event.target.value)}
                          placeholder="New API key (leave blank to keep current)"
                          autoComplete="off"
                          className="px-3 py-2 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-sm outline-none focus:border-hera-elements-borderColorActive font-mono"
                        />
                        <div className="md:col-span-3">
                          <button
                            type="button"
                            onClick={() => handleEditSave(provider)}
                            disabled={isBusy}
                            className="px-4 py-2 rounded-lg text-xs font-semibold bg-hera-elements-button-primary-background text-hera-elements-button-primary-text cursor-pointer border-0 disabled:opacity-50"
                          >
                            {isBusy ? 'Validating…' : 'Validate & save changes'}
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="mt-4 pt-4 border-t border-hera-elements-borderColor flex flex-wrap items-center gap-2">
                      <span className="text-xs text-hera-elements-textSecondary">
                        {provider.models.length} model{provider.models.length === 1 ? '' : 's'}:
                      </span>
                      {provider.models.length > 0 ? (
                        <>
                          <select
                            value={selectedModels[provider.id] || ''}
                            onChange={(event) =>
                              setSelectedModels((current) => ({ ...current, [provider.id]: event.target.value }))
                            }
                            className="flex-1 min-w-[200px] max-w-md px-3 py-1.5 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-xs outline-none focus:border-hera-elements-borderColorActive font-mono"
                          >
                            {provider.models.map((model) => (
                              <option key={model} value={model}>
                                {model}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => handleSetDefault(provider)}
                            disabled={isBusy}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium border border-hera-elements-borderColor bg-hera-elements-background-depth-3 text-hera-elements-textPrimary hover:border-hera-elements-borderColorActive cursor-pointer disabled:opacity-50"
                          >
                            {isDefault && defaults.model === selectedModels[provider.id]
                              ? 'Default model ✓'
                              : 'Set as default'}
                          </button>
                        </>
                      ) : (
                        <span className="text-xs text-hera-elements-textTertiary">
                          No models returned. Try refreshing.
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </SettingsShell>
  );
}

export default function ProvidersRoute() {
  return <RequireAuth>{(user) => <ProvidersContent user={user} />}</RequireAuth>;
}
