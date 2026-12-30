import type { MetaFunction } from '@remix-run/node';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { updateProfile } from 'firebase/auth';
import { Link } from '@remix-run/react';
import { toast } from 'react-toastify';
import { RequireAuth } from '~/components/layout/AppShell';
import { SettingsShell } from '~/components/layout/SettingsShell';
import { apiJson } from '~/lib/auth';
import { formatDateTime, type PublicProvider, type UserProfile } from '~/types/hera';

export const meta: MetaFunction = () => [{ title: 'Account settings — Hera AI' }];

interface MeResponse {
  profile: UserProfile;
}

function AccountContent({ user }: { user: User }) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [providers, setProviders] = useState<PublicProvider[]>([]);
  const [displayName, setDisplayName] = useState('');
  const [providerId, setProviderId] = useState('');
  const [model, setModel] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const [me, providerResponse] = await Promise.all([
        apiJson<MeResponse>('/api/me'),
        apiJson<{ providers: PublicProvider[] }>('/api/providers'),
      ]);
      setProfile(me.profile);
      setProviders(providerResponse.providers);
      setDisplayName(me.profile.displayName || user.displayName || '');

      const profileProvider = providerResponse.providers.find(
        (provider) => provider.id === me.profile.defaultProviderId,
      );
      setProviderId(profileProvider?.id || '');
      setModel(me.profile.defaultModel || '');
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load your account.');
    } finally {
      setLoading(false);
    }
  }, [user.displayName]);

  useEffect(() => {
    load();
  }, [load]);

  const selectedProvider = providers.find((provider) => provider.id === providerId);

  const handleProviderChange = (nextProviderId: string) => {
    setProviderId(nextProviderId);

    const nextProvider = providers.find((provider) => provider.id === nextProviderId);
    setModel(nextProvider?.models[0] || '');
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);

    try {
      const me = await apiJson<MeResponse>('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: displayName.trim() || null,
          defaultProviderId: providerId || null,
          defaultModel: providerId && model ? model : null,
        }),
      });
      setProfile(me.profile);
      await updateProfile(user, { displayName: displayName.trim() || null }).catch(() => undefined);
      toast.success('Account settings saved.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save your settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsShell user={user} active="/account">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl font-semibold">Account settings</h1>
        <p className="mt-1 text-sm text-hera-elements-textSecondary">
          Manage your profile and the default AI model used for new projects.
        </p>

        {loading ? (
          <div className="py-12 flex justify-center text-hera-elements-textSecondary">
            <div className="i-svg-spinners:90-ring-with-bg text-2xl" />
          </div>
        ) : loadError ? (
          <div className="mt-6 rounded-xl border border-red-500/40 bg-red-500/10 p-5 text-sm text-red-300">
            {loadError}{' '}
            <button
              type="button"
              onClick={load}
              className="underline bg-transparent border-0 text-red-200 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : (
          <form onSubmit={handleSave} className="mt-6 space-y-5">
            <section className="rounded-2xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 p-5 space-y-4">
              <h2 className="text-sm font-semibold">Profile</h2>
              <label className="block">
                <span className="text-xs font-medium text-hera-elements-textSecondary">Email</span>
                <input
                  type="email"
                  value={user.email || profile?.email || ''}
                  disabled
                  className="mt-1.5 w-full px-3 py-2.5 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-sm opacity-70"
                />
                <span className="mt-1.5 block text-[11px] text-hera-elements-textTertiary">
                  Email changes are not supported in-app yet. Manage your email from Firebase Authentication.
                </span>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-hera-elements-textSecondary">Display name</span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  maxLength={80}
                  placeholder="Your name"
                  className="mt-1.5 w-full px-3 py-2.5 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-sm outline-none focus:border-hera-elements-borderColorActive"
                />
              </label>
              {profile && (
                <div className="text-xs text-hera-elements-textTertiary space-y-1">
                  <div>Account created: {formatDateTime(profile.createdAt)}</div>
                  <div>
                    User ID: <span className="font-mono">{user.uid}</span>
                  </div>
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold">Default AI model</h2>
                <Link
                  to="/providers"
                  className="text-xs text-hera-elements-item-contentAccent no-underline hover:underline"
                >
                  Manage providers
                </Link>
              </div>
              {providers.length === 0 ? (
                <p className="text-sm text-hera-elements-textSecondary">
                  You have not connected a provider yet. Once you add one, you can choose the default model here.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="text-xs font-medium text-hera-elements-textSecondary">Provider</span>
                    <select
                      value={providerId}
                      onChange={(event) => handleProviderChange(event.target.value)}
                      className="mt-1.5 w-full px-3 py-2.5 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-sm outline-none focus:border-hera-elements-borderColorActive"
                    >
                      <option value="">No default</option>
                      {providers.map((provider) => (
                        <option key={provider.id} value={provider.id}>
                          {provider.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-hera-elements-textSecondary">Model</span>
                    <select
                      value={model}
                      onChange={(event) => setModel(event.target.value)}
                      disabled={!selectedProvider}
                      className="mt-1.5 w-full px-3 py-2.5 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-sm outline-none focus:border-hera-elements-borderColorActive disabled:opacity-60"
                    >
                      {!selectedProvider && <option value="">Select a provider first</option>}
                      {selectedProvider?.models.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
            </section>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-hera-elements-button-primary-background text-hera-elements-button-primary-text hover:bg-hera-elements-button-primary-backgroundHover disabled:opacity-60 cursor-pointer border-0"
              >
                {saving ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </form>
        )}
      </div>
    </SettingsShell>
  );
}

export default function AccountRoute() {
  return <RequireAuth>{(user) => <AccountContent user={user} />}</RequireAuth>;
}
