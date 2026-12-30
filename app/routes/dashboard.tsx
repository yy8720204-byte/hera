import type { MetaFunction } from '@remix-run/node';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from '@remix-run/react';
import type { User } from 'firebase/auth';
import { toast } from 'react-toastify';
import { AppShell, RequireAuth } from '~/components/layout/AppShell';
import { apiJson } from '~/lib/auth';
import type { ProjectRecord, PublicProvider } from '~/types/hera';
import { formatDateTime, providerLabel } from '~/types/hera';

export const meta: MetaFunction = () => [{ title: 'Projects — Hera AI' }];

function DashboardContent({ user }: { user: User }) {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [providers, setProviders] = useState<PublicProvider[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'updated' | 'created' | 'name'>('updated');
  const [showCreate, setShowCreate] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const [projectsResponse, providersResponse] = await Promise.all([
        apiJson<{ projects: ProjectRecord[] }>('/api/projects'),
        apiJson<{ providers: PublicProvider[] }>('/api/providers'),
      ]);
      setProjects(projectsResponse.projects);
      setProviders(providersResponse.providers);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load your projects.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /*
   * If the visitor submitted a prompt from the landing page before signing in,
   * create their first project with it as soon as they reach the dashboard.
   */
  useEffect(() => {
    let pending: string | null = null;

    try {
      pending = sessionStorage.getItem('hera_pending_prompt');

      if (pending) {
        sessionStorage.removeItem('hera_pending_prompt');
      }
    } catch {
      return;
    }

    if (!pending?.trim()) {
      return;
    }

    const clean = pending.trim();
    const name = clean.length > 44 ? `${clean.slice(0, 44).trimEnd()}…` : clean;

    apiJson<{ project: { id: string } }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ name }),
    })
      .then(({ project }) => navigate(`/projects/${project.id}?prompt=${encodeURIComponent(clean)}`))
      .catch((error) => toast.error(error instanceof Error ? error.message : 'Could not create your project.'));
  }, [navigate]);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    setCreating(true);

    try {
      const response = await apiJson<{ project: ProjectRecord }>('/api/projects', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim() || 'Untitled project', description: description.trim() }),
      });
      setName('');
      setDescription('');
      navigate(`/projects/${response.project.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create the project.');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (project: ProjectRecord) => {
    const confirmed = window.confirm(
      `Delete "${project.name}"? This permanently removes its files, chat history and settings from Hera.`,
    );

    if (!confirmed) {
      return;
    }

    setDeletingId(project.id);

    try {
      await apiJson(`/api/projects/${project.id}`, { method: 'DELETE' });
      setProjects((current) => current.filter((item) => item.id !== project.id));
      toast.success('Project deleted.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete the project.');
    } finally {
      setDeletingId(null);
    }
  };

  const visibleProjects = projects
    .filter((project) => project.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => {
      if (sort === 'name') {
        return a.name.localeCompare(b.name);
      }

      if (sort === 'created') {
        return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
      }

      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });

  return (
    <AppShell user={user} active="/dashboard">
      <div className="max-w-6xl mx-auto">
        <h1 className="text-2xl font-semibold text-white">All projects</h1>

        <div className="mt-5 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <span className="i-ph:magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-white/40 text-sm" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search for a project"
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#151515] border border-[#292929] text-sm text-white placeholder:text-white/40 outline-none focus:border-[#168BFF]"
            />
          </div>
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as 'updated' | 'created' | 'name')}
            className="h-9 px-3 rounded-lg bg-[#151515] border border-[#292929] text-sm text-white/80 outline-none focus:border-[#168BFF]"
          >
            <option value="updated">Last edited</option>
            <option value="created">Date created</option>
            <option value="name">Name</option>
          </select>
          <button
            type="button"
            onClick={() => setShowCreate((current) => !current)}
            className="h-9 px-4 rounded-lg bg-[#168BFF] hover:bg-[#0B63F6] text-white text-xs font-semibold tracking-wide border-0 cursor-pointer whitespace-nowrap"
          >
            CREATE PROJECT
          </button>
        </div>

        {showCreate && (
          <form onSubmit={handleCreate} className="mt-5 rounded-xl border border-[#292929] bg-[#151515] p-5">
            <h2 className="text-sm font-semibold text-white mb-3">New project</h2>
            <div className="grid grid-cols-1 md:grid-cols-[1fr_1.4fr_auto] gap-3">
              <input
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={120}
                placeholder="Project name (optional)"
                className="px-3 py-2.5 rounded-lg bg-[#0f0f11] border border-[#292929] text-sm text-white placeholder:text-white/40 outline-none focus:border-[#168BFF]"
              />
              <input
                type="text"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={500}
                placeholder="Short description (optional)"
                className="px-3 py-2.5 rounded-lg bg-[#0f0f11] border border-[#292929] text-sm text-white placeholder:text-white/40 outline-none focus:border-[#168BFF]"
              />
              <button
                type="submit"
                disabled={creating}
                className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#168BFF] hover:bg-[#0B63F6] text-white disabled:opacity-60 cursor-pointer border-0 whitespace-nowrap"
              >
                {creating ? 'Creating…' : 'Create project'}
              </button>
            </div>
            {providers.length === 0 && (
              <p className="mt-3 text-xs text-white/40">
                Tip: you can create a project now, but you&apos;ll need to connect an AI provider before Hera can build.{' '}
                <Link to="/providers" className="text-[#168BFF] no-underline hover:underline">
                  Add a provider key
                </Link>
                .
              </p>
            )}
          </form>
        )}

        {loading ? (
          <div className="py-16 flex justify-center text-white/50">
            <div className="i-svg-spinners:90-ring-with-bg text-2xl" />
          </div>
        ) : loadError ? (
          <div className="mt-6 rounded-xl border border-red-500/40 bg-red-500/10 p-5 text-sm">
            <p className="text-red-300">{loadError}</p>
            <button
              type="button"
              onClick={load}
              className="mt-3 px-3 py-1.5 rounded-lg text-xs bg-[#151515] text-white cursor-pointer border-0"
            >
              Try again
            </button>
          </div>
        ) : visibleProjects.length === 0 ? (
          <div className="mt-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[1, 2].map((placeholder) => (
                <div
                  key={placeholder}
                  className="h-52 rounded-xl border border-[#292929] bg-gradient-to-br from-[#17171b] to-[#101013]"
                />
              ))}
            </div>
            <div className="mt-10 text-center">
              <p className="text-sm text-white/50">
                {projects.length === 0 ? 'No projects yet' : 'No projects match your search.'}
              </p>
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="mt-4 px-5 py-2.5 rounded-lg bg-[#168BFF] hover:bg-[#0B63F6] text-white text-sm font-medium border-0 cursor-pointer"
              >
                Create your first project
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {visibleProjects.map((project) => {
              const projectProvider = providers.find((provider) => provider.id === project.providerId);

              return (
                <div
                  key={project.id}
                  className="rounded-xl border border-[#292929] bg-[#151515] p-5 flex flex-col hover:border-[#168BFF]/60 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={`/projects/${project.id}`}
                      className="font-semibold text-base text-white no-underline hover:text-[#168BFF] break-words"
                    >
                      {project.name}
                    </Link>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#292929] text-white/60 whitespace-nowrap">
                      {project.fileCount} file{project.fileCount === 1 ? '' : 's'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-white/55 line-clamp-2 min-h-[2.5rem]">
                    {project.description || 'No description yet.'}
                  </p>
                  <div className="mt-3 text-xs text-white/40 space-y-1">
                    <div>Updated {formatDateTime(project.updatedAt)}</div>
                    <div>
                      Model:{' '}
                      {project.providerId && project.model
                        ? `${projectProvider?.label || providerLabel(projectProvider?.provider || '')} · ${project.model}`
                        : 'Using account default'}
                    </div>
                  </div>
                  <div className="mt-4 pt-4 border-t border-[#26262a] flex flex-wrap items-center gap-2">
                    <Link
                      to={`/projects/${project.id}`}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium no-underline bg-[#168BFF] hover:bg-[#0B63F6] text-white"
                    >
                      Open workspace
                    </Link>
                    <Link
                      to={`/projects/${project.id}/settings`}
                      className="px-3 py-1.5 rounded-lg text-xs no-underline border border-[#292929] text-white/70 hover:text-white"
                    >
                      Settings
                    </Link>
                    <Link
                      to={`/projects/${project.id}/deploy`}
                      className="px-3 py-1.5 rounded-lg text-xs no-underline border border-[#292929] text-white/70 hover:text-white"
                    >
                      Export &amp; deploy
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleDelete(project)}
                      disabled={deletingId === project.id}
                      className="ml-auto px-3 py-1.5 rounded-lg text-xs bg-transparent border-0 text-red-400 hover:bg-red-500/10 cursor-pointer disabled:opacity-50"
                    >
                      {deletingId === project.id ? 'Deleting…' : 'Delete'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function DashboardRoute() {
  return <RequireAuth>{(user) => <DashboardContent user={user} />}</RequireAuth>;
}
