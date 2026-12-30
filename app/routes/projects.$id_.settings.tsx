import type { MetaFunction } from '@remix-run/node';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { Link, useNavigate, useParams } from '@remix-run/react';
import { toast } from 'react-toastify';
import { AppShell, RequireAuth } from '~/components/layout/AppShell';
import { apiJson } from '~/lib/auth';
import type { ProjectRecord, PublicProvider } from '~/types/hera';

export const meta: MetaFunction = () => [{ title: 'Project settings — Hera AI' }];

function ProjectSettingsContent({ user }: { user: User }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [providers, setProviders] = useState<PublicProvider[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [providerId, setProviderId] = useState('');
  const [model, setModel] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    if (!id) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const [projectResponse, providerResponse] = await Promise.all([
        apiJson<{ project: ProjectRecord }>(`/api/projects/${id}`),
        apiJson<{ providers: PublicProvider[] }>('/api/providers'),
      ]);
      const loaded = projectResponse.project;
      setProject(loaded);
      setProviders(providerResponse.providers);
      setName(loaded.name);
      setDescription(loaded.description || '');
      setProviderId(loaded.providerId || '');
      setModel(loaded.model || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the project.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const selectedProvider = providers.find((provider) => provider.id === providerId);

  const handleProviderChange = (nextId: string) => {
    setProviderId(nextId);

    const nextProvider = providers.find((provider) => provider.id === nextId);
    setModel(nextProvider?.models[0] || '');
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);

    try {
      const response = await apiJson<{ project: ProjectRecord }>(`/api/projects/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim() || 'Untitled project',
          description: description.trim(),
          providerId: providerId || null,
          model: model || null,
        }),
      });
      setProject(response.project);
      toast.success('Project settings saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save project settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!project) {
      return;
    }

    if (!window.confirm(`Delete "${project.name}" permanently? Files, chat history and settings will be removed.`)) {
      return;
    }

    setDeleting(true);

    try {
      await apiJson(`/api/projects/${project.id}`, { method: 'DELETE' });
      toast.success('Project deleted.');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete the project.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell user={user} active="/dashboard">
      <div className="max-w-3xl mx-auto">
        <Link
          to="/dashboard"
          className="text-xs text-hera-elements-textSecondary hover:text-hera-elements-textPrimary no-underline"
        >
          ← Back to projects
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">Project settings</h1>

        {loading ? (
          <div className="py-12 flex justify-center text-hera-elements-textSecondary">
            <div className="i-svg-spinners:90-ring-with-bg text-2xl" />
          </div>
        ) : error || !project ? (
          <div className="mt-6 rounded-xl border border-red-500/40 bg-red-500/10 p-5 text-sm text-red-300">
            {error || 'Project not found.'}
          </div>
        ) : (
          <>
            <form onSubmit={handleSave} className="mt-6 space-y-5">
              <section className="rounded-2xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 p-5 space-y-4">
                <h2 className="text-sm font-semibold">Details</h2>
                <label className="block">
                  <span className="text-xs font-medium text-hera-elements-textSecondary">Project name</span>
                  <input
                    type="text"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={120}
                    required
                    className="mt-1.5 w-full px-3 py-2.5 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-sm outline-none focus:border-hera-elements-borderColorActive"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-hera-elements-textSecondary">Description</span>
                  <textarea
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    maxLength={500}
                    rows={3}
                    className="mt-1.5 w-full px-3 py-2.5 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-sm outline-none focus:border-hera-elements-borderColorActive resize-y"
                  />
                </label>
              </section>

              <section className="rounded-2xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 p-5 space-y-4">
                <h2 className="text-sm font-semibold">AI model for this project</h2>
                <p className="text-xs text-hera-elements-textTertiary">
                  Leave as account default to follow your default model. You can also switch models from the workspace
                  header.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="text-xs font-medium text-hera-elements-textSecondary">Provider</span>
                    <select
                      value={providerId}
                      onChange={(event) => handleProviderChange(event.target.value)}
                      className="mt-1.5 w-full px-3 py-2.5 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-sm outline-none focus:border-hera-elements-borderColorActive"
                    >
                      <option value="">Use account default</option>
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
                      disabled={!providerId}
                      className="mt-1.5 w-full px-3 py-2.5 rounded-lg bg-hera-elements-background-depth-1 border border-hera-elements-borderColor text-sm outline-none focus:border-hera-elements-borderColorActive disabled:opacity-60"
                    >
                      {!providerId && <option value="">Account default</option>}
                      {providerId && !model && <option value="">Choose a model…</option>}
                      {selectedProvider?.models.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {!providerId && (
                  <p className="text-xs text-hera-elements-textTertiary">
                    Using account default. Manage it in{' '}
                    <Link to="/account" className="text-hera-elements-item-contentAccent no-underline hover:underline">
                      Account settings
                    </Link>
                    .
                  </p>
                )}
              </section>

              <div className="flex items-center justify-between gap-3">
                <Link
                  to={`/projects/${project.id}`}
                  className="px-4 py-2.5 rounded-lg text-sm no-underline border border-hera-elements-borderColor text-hera-elements-textSecondary hover:text-hera-elements-textPrimary"
                >
                  Open workspace
                </Link>
                <button
                  type="submit"
                  disabled={saving || (Boolean(providerId) && !model)}
                  className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-hera-elements-button-primary-background text-hera-elements-button-primary-text hover:bg-hera-elements-button-primary-backgroundHover disabled:opacity-60 cursor-pointer border-0"
                >
                  {saving ? 'Saving…' : 'Save changes'}
                </button>
              </div>
            </form>

            <section className="mt-8 rounded-2xl border border-red-500/30 bg-red-500/5 p-5">
              <h2 className="text-sm font-semibold text-red-300">Danger zone</h2>
              <p className="mt-1.5 text-xs text-hera-elements-textSecondary">
                Deleting a project removes its files, messages and settings from Firestore. This cannot be undone.
              </p>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="mt-3 px-4 py-2 rounded-lg text-xs font-medium border border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500/20 cursor-pointer disabled:opacity-50"
              >
                {deleting ? 'Deleting…' : 'Delete project'}
              </button>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}

export default function ProjectSettingsRoute() {
  return <RequireAuth>{(user) => <ProjectSettingsContent user={user} />}</RequireAuth>;
}
