import type { MetaFunction } from '@remix-run/node';
import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Link, useParams } from '@remix-run/react';
import { toast } from 'react-toastify';
import { AppShell, RequireAuth } from '~/components/layout/AppShell';
import { apiFetch, apiJson } from '~/lib/auth';
import { formatDateTime, type ProjectRecord } from '~/types/hera';

export const meta: MetaFunction = () => [{ title: 'Export & deploy — Hera AI' }];

function DeployContent({ user }: { user: User }) {
  const { id } = useParams();
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    if (!id) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const response = await apiJson<{ project: ProjectRecord }>(`/api/projects/${id}`);
      setProject(response.project);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the project.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleExport = async () => {
    if (!project) {
      return;
    }

    setExporting(true);

    try {
      const response = await apiFetch(`/api/projects/${project.id}/export`);

      if (!response.ok) {
        let message = `Export failed (${response.status})`;

        try {
          const data = await response.json();

          if (data?.error) {
            message = data.error;
          }
        } catch {
          // ignore
        }

        throw new Error(message);
      }

      const blob = await response.blob();
      const disposition = response.headers.get('content-disposition') || '';
      const match = disposition.match(/filename="([^"]+)"/);
      const filename = match?.[1] || `${project.name.replace(/[^a-zA-Z0-9._-]+/g, '-') || 'hera-project'}.zip`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast.success('Project archive downloaded.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not export the project.');
    } finally {
      setExporting(false);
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
        <h1 className="mt-2 text-2xl font-semibold">Export &amp; deployments</h1>
        <p className="mt-1 text-sm text-hera-elements-textSecondary">
          Download your project source or review deployment options for it.
        </p>

        {loading ? (
          <div className="py-12 flex justify-center text-hera-elements-textSecondary">
            <div className="i-svg-spinners:90-ring-with-bg text-2xl" />
          </div>
        ) : error || !project ? (
          <div className="mt-6 rounded-xl border border-red-500/40 bg-red-500/10 p-5 text-sm text-red-300">
            {error || 'Project not found.'}
          </div>
        ) : (
          <div className="mt-6 space-y-5">
            <section className="rounded-2xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold">{project.name}</h2>
                  <p className="mt-1 text-xs text-hera-elements-textTertiary">
                    {project.fileCount} saved file{project.fileCount === 1 ? '' : 's'} · last updated{' '}
                    {formatDateTime(project.updatedAt)}
                  </p>
                </div>
                <span className="text-[11px] px-2.5 py-1 rounded-full bg-hera-elements-item-backgroundActive text-hera-elements-textSecondary">
                  No hosting provider connected
                </span>
              </div>

              <div className="mt-5 pt-5 border-t border-hera-elements-borderColor">
                <h3 className="text-sm font-medium">Download source ZIP</h3>
                <p className="mt-1.5 text-xs text-hera-elements-textSecondary leading-relaxed">
                  Exports the files that are saved to your project (newest synced version). Dependency folders, build
                  output, lockfiles and <code className="kdb">.env*</code> files are excluded on purpose. Run{' '}
                  <code className="kdb">npm install</code> and <code className="kdb">npm run dev</code> after extracting
                  to run it locally.
                </p>
                <button
                  type="button"
                  onClick={handleExport}
                  disabled={exporting}
                  className="mt-3 inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-hera-elements-button-primary-background text-hera-elements-button-primary-text hover:bg-hera-elements-button-primary-backgroundHover disabled:opacity-60 cursor-pointer border-0"
                >
                  <span className="i-ph:download-simple" />
                  {exporting ? 'Preparing archive…' : 'Download ZIP'}
                </button>
                <p className="mt-2 text-[11px] text-hera-elements-textTertiary">
                  Tip: make sure the workspace has finished syncing your latest edits before exporting.
                </p>
              </div>
            </section>

            <section className="rounded-2xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold">Deployment integrations</h2>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-yellow-500/15 text-yellow-200">
                  Not connected
                </span>
              </div>
              <p className="mt-2 text-sm text-hera-elements-textSecondary leading-relaxed">
                This build of Hera does not include one-click deployment to hosting providers yet, so no deploy buttons
                are shown that would fail or pretend to succeed. Hera&apos;s server exposes a deployment adapter
                interface for adding providers later; until then, use the ZIP export above with your hosting provider of
                choice.
              </p>
              <ul className="mt-3 space-y-1.5 text-xs text-hera-elements-textTertiary list-disc pl-5">
                <li>
                  Static sites: export the ZIP, run <code className="kdb">npm run build</code>, upload the output
                  folder.
                </li>
                <li>Full-stack apps: export the ZIP and deploy with your existing CI/CD pipeline.</li>
                <li>Desktop packaging is planned after the web MVP and is not part of this build.</li>
              </ul>
            </section>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function DeployRoute() {
  return <RequireAuth>{(user) => <DeployContent user={user} />}</RequireAuth>;
}
