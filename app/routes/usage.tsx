import type { MetaFunction } from '@remix-run/node';
import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Link } from '@remix-run/react';
import { RequireAuth } from '~/components/layout/AppShell';
import { SettingsShell } from '~/components/layout/SettingsShell';
import { apiJson } from '~/lib/auth';
import { formatDateTime, formatTokens, providerLabel, type UsageRecord } from '~/types/hera';

export const meta: MetaFunction = () => [{ title: 'Usage & activity — Hera AI' }];

interface Totals {
  requests: number;
  promptTokens: number;
  completionTokens: number;
  errors: number;
}

function UsageContent({ user }: { user: User }) {
  const [logs, setLogs] = useState<UsageRecord[]>([]);
  const [totals, setTotals] = useState<Totals>({ requests: 0, promptTokens: 0, completionTokens: 0, errors: 0 });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'ok' | 'error' | 'aborted'>('all');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const response = await apiJson<{ logs: UsageRecord[]; totals: Totals }>('/api/usage?limit=200');
      setLogs(response.logs);
      setTotals(response.totals);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load usage.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = statusFilter === 'all' ? logs : logs.filter((log) => log.status === statusFilter);

  const cards = [
    { label: 'Requests (loaded window)', value: totals.requests.toLocaleString() },
    { label: 'Prompt tokens', value: totals.promptTokens.toLocaleString() },
    { label: 'Completion tokens', value: totals.completionTokens.toLocaleString() },
    { label: 'Failed requests', value: totals.errors.toLocaleString() },
  ];

  return (
    <SettingsShell user={user} active="/usage">
      <div className="max-w-6xl mx-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Usage &amp; activity</h1>
            <p className="mt-1 text-sm text-hera-elements-textSecondary">
              Every chat and prompt-enhancement request Hera sends to your providers, with token counts reported by the
              provider. Billing happens directly with your provider.
            </p>
          </div>
          <button
            type="button"
            onClick={load}
            className="shrink-0 px-3.5 py-2 rounded-lg text-xs border border-hera-elements-borderColor bg-hera-elements-background-depth-2 text-hera-elements-textSecondary hover:text-hera-elements-textPrimary cursor-pointer"
          >
            Refresh
          </button>
        </div>

        <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
          {cards.map((card) => (
            <div
              key={card.label}
              className="rounded-2xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 p-4"
            >
              <div className="text-xs text-hera-elements-textTertiary">{card.label}</div>
              <div className="mt-1 text-xl font-semibold">{card.value}</div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-hera-elements-textTertiary">
          Totals cover the most recent {logs.length} log entries returned by the server (newest first). Token counts may
          be unavailable for some providers or for failed requests.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-2">
          {(['all', 'ok', 'error', 'aborted'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 rounded-lg text-xs cursor-pointer border transition-colors ${
                statusFilter === status
                  ? 'bg-hera-elements-item-backgroundAccent text-hera-elements-item-contentAccent border-transparent font-medium'
                  : 'bg-hera-elements-background-depth-2 text-hera-elements-textSecondary border-hera-elements-borderColor hover:text-hera-elements-textPrimary'
              }`}
            >
              {status === 'all' ? 'All' : status === 'ok' ? 'Succeeded' : status === 'error' ? 'Failed' : 'Aborted'}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-12 flex justify-center text-hera-elements-textSecondary">
            <div className="i-svg-spinners:90-ring-with-bg text-2xl" />
          </div>
        ) : loadError ? (
          <div className="mt-6 rounded-xl border border-red-500/40 bg-red-500/10 p-5 text-sm text-red-300">
            {loadError}
          </div>
        ) : filtered.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-hera-elements-borderColor p-10 text-center text-sm text-hera-elements-textSecondary">
            No activity recorded yet. Send a prompt in a project to see requests here.
          </div>
        ) : (
          <div className="mt-4 rounded-2xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse min-w-[820px]">
              <thead>
                <tr className="text-xs text-hera-elements-textTertiary border-b border-hera-elements-borderColor">
                  <th className="px-4 py-3 font-medium">Time</th>
                  <th className="px-4 py-3 font-medium">Kind</th>
                  <th className="px-4 py-3 font-medium">Provider / model</th>
                  <th className="px-4 py-3 font-medium">Project</th>
                  <th className="px-4 py-3 font-medium text-right">Prompt</th>
                  <th className="px-4 py-3 font-medium text-right">Completion</th>
                  <th className="px-4 py-3 font-medium text-right">Total</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((log) => (
                  <tr key={log.id} className="border-b border-hera-elements-borderColor/60 last:border-b-0 align-top">
                    <td className="px-4 py-3 text-xs text-hera-elements-textSecondary whitespace-nowrap">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-xs">{log.kind === 'chat' ? 'Chat' : 'Enhancer'}</td>
                    <td className="px-4 py-3">
                      <div className="text-xs">{providerLabel(log.provider)}</div>
                      <div className="text-[11px] text-hera-elements-textTertiary font-mono break-all">{log.model}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {log.projectId ? (
                        <Link
                          to={`/projects/${log.projectId}`}
                          className="text-hera-elements-item-contentAccent no-underline hover:underline font-mono"
                        >
                          {log.projectId}
                        </Link>
                      ) : (
                        <span className="text-hera-elements-textTertiary">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-right tabular-nums">{formatTokens(log.promptTokens)}</td>
                    <td className="px-4 py-3 text-xs text-right tabular-nums">{formatTokens(log.completionTokens)}</td>
                    <td className="px-4 py-3 text-xs text-right tabular-nums">{formatTokens(log.totalTokens)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                          log.status === 'ok'
                            ? 'bg-green-500/15 text-green-300'
                            : log.status === 'aborted'
                              ? 'bg-yellow-500/15 text-yellow-200'
                              : 'bg-red-500/15 text-red-300'
                        }`}
                      >
                        {log.status}
                      </span>
                      {log.error && (
                        <div className="mt-1 text-[11px] text-red-300 max-w-[220px] break-words">{log.error}</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </SettingsShell>
  );
}

export default function UsageRoute() {
  return <RequireAuth>{(user) => <UsageContent user={user} />}</RequireAuth>;
}
