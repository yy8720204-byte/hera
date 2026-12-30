import type { MetaFunction } from '@remix-run/node';
import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { toast } from 'react-toastify';
import { RequireAuth } from '~/components/layout/AppShell';
import { SettingsShell } from '~/components/layout/SettingsShell';
import { apiJson } from '~/lib/auth';
import { PROVIDER_OPTIONS, formatDateTime } from '~/types/hera';

export const meta: MetaFunction = () => [{ title: 'Admin — Hera AI' }];

interface AdminUserRow {
  uid: string;
  email: string | null;
  displayName: string | null;
  role: string;
  status?: 'active' | 'suspended';
  createdAt: string;
  projectCount: number;
}

interface AdminProjectRow {
  id: string;
  name: string;
  ownerUid: string;
  ownerEmail: string | null;
  fileCount: number;
  createdAt: string;
  updatedAt: string;
}

interface AdminSettings {
  appName: string;
  enabledProviders: string[];
  maintenanceMode: boolean;
  registrationOpen: boolean;
}

interface Overview {
  stats: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    admins: number;
    totalProjects: number;
    projectsToday: number;
    totalGenerations: number;
    failedGenerations: number;
    successRate: number;
  };
  providerUsage: Array<{ provider: string; count: number; errors: number }>;
  modelUsage: Array<{ model: string; count: number }>;
  dailyUsage: Array<{ date: string; count: number; errors: number }>;
  recentUsers: Array<{
    uid: string;
    email: string | null;
    displayName: string | null;
    role: string;
    status: string;
    createdAt: string;
  }>;
  recentProjects: AdminProjectRow[];
  recentActivity: Array<{
    id: string;
    adminUid: string;
    action: string;
    target: string;
    result: string;
    createdAt: string;
  }>;
  recentFailures: Array<{
    id: string;
    provider: string;
    model: string;
    kind: string;
    error: string | null;
    createdAt: string;
  }>;
  systemHealth: { database: 'ok' | 'error'; encryptionConfigured: boolean; firestoreProject: string | null };
}

interface AdminData {
  users: AdminUserRow[];
  projects: AdminProjectRow[];
  overview: Overview;
  settings: AdminSettings;
}

const TABS = ['Overview', 'Users', 'Providers', 'Projects', 'Analytics', 'Activity', 'Settings'] as const;
type Tab = (typeof TABS)[number];

function Stat({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="rounded-xl border border-[#292929] bg-[#151515] p-4 hera-card-hover">
      <div className="text-xs text-[#A1A1AA]">{label}</div>
      <div className="mt-2 text-2xl font-semibold text-white">{value}</div>
      {hint && <div className="mt-1 text-[11px] text-[#A1A1AA]">{hint}</div>}
    </div>
  );
}

function AdminContent({ user }: { user: User }) {
  const [tab, setTab] = useState<Tab>('Overview');
  const [data, setData] = useState<AdminData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'user'>('all');
  const [projectSearch, setProjectSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await apiJson<AdminData>('/api/admin');
      setData(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load admin data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const mutate = async (key: string, body: Record<string, unknown>, success: string) => {
    setBusyKey(key);

    try {
      await apiJson('/api/admin', { method: 'POST', body: JSON.stringify(body) });
      toast.success(success);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyKey(null);
    }
  };

  if (loading && !data) {
    return (
      <SettingsShell user={user} active="/admin">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 rounded-xl hera-skeleton" />
          ))}
        </div>
      </SettingsShell>
    );
  }

  if (error || !data) {
    return (
      <SettingsShell user={user} active="/admin">
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-5 text-sm text-red-300">
          {error || 'Admin access required.'}
        </div>
      </SettingsShell>
    );
  }

  const { overview, users, projects, settings } = data;
  const filteredUsers = users.filter(
    (u) =>
      (roleFilter === 'all' || u.role === roleFilter) &&
      `${u.email || ''} ${u.displayName || ''} ${u.uid}`.toLowerCase().includes(userSearch.toLowerCase()),
  );
  const filteredProjects = projects.filter((p) =>
    `${p.name} ${p.ownerEmail || ''} ${p.ownerUid}`.toLowerCase().includes(projectSearch.toLowerCase()),
  );
  const maxDaily = Math.max(1, ...overview.dailyUsage.map((d) => d.count));

  return (
    <SettingsShell user={user} active="/admin">
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-white">Admin dashboard</h1>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              Real-time data from your Firebase project. Server-side admin access only.
            </p>
          </div>
          <button
            type="button"
            onClick={load}
            className="self-start px-3.5 py-2 rounded-lg text-xs border border-[#292929] bg-[#151515] text-[#A1A1AA] hover:text-white cursor-pointer"
          >
            Refresh
          </button>
        </div>

        <div className="mt-6 flex gap-1 overflow-x-auto border-b border-[#292929] pb-px">
          {TABS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTab(item)}
              className={`px-3.5 py-2 text-sm whitespace-nowrap border-0 border-b-2 bg-transparent cursor-pointer transition-colors ${
                tab === item
                  ? 'border-[#168BFF] text-white font-medium'
                  : 'border-transparent text-[#A1A1AA] hover:text-white'
              }`}
            >
              {item}
            </button>
          ))}
        </div>

        {tab === 'Overview' && (
          <div className="mt-6 space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Stat label="Total users" value={overview.stats.totalUsers} hint={`${overview.stats.admins} admins`} />
              <Stat
                label="Active users"
                value={overview.stats.activeUsers}
                hint={`${overview.stats.suspendedUsers} suspended`}
              />
              <Stat
                label="Total projects"
                value={overview.stats.totalProjects}
                hint={`${overview.stats.projectsToday} created today`}
              />
              <Stat
                label="AI generations"
                value={overview.stats.totalGenerations}
                hint={`${overview.stats.successRate}% success`}
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[#292929] bg-[#151515] p-5">
                <h2 className="text-sm font-semibold text-white">System health</h2>
                <div className="mt-4 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-[#A1A1AA]">Firestore database</span>
                    <span className="text-green-400">
                      {overview.systemHealth.database === 'ok' ? 'Connected' : 'Error'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#A1A1AA]">Provider key encryption</span>
                    <span className={overview.systemHealth.encryptionConfigured ? 'text-green-400' : 'text-red-400'}>
                      {overview.systemHealth.encryptionConfigured ? 'Configured' : 'Missing HERA_ENCRYPTION_KEY'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#A1A1AA]">Firebase project</span>
                    <span className="font-mono text-xs text-white">
                      {overview.systemHealth.firestoreProject || 'unknown'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#A1A1AA]">Generation failures</span>
                    <span className={overview.stats.failedGenerations > 0 ? 'text-amber-300' : 'text-green-400'}>
                      {overview.stats.failedGenerations}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[#292929] bg-[#151515] p-5">
                <h2 className="text-sm font-semibold text-white">Provider usage</h2>
                {overview.providerUsage.length === 0 ? (
                  <p className="mt-4 text-sm text-[#A1A1AA]">No generations recorded yet.</p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {overview.providerUsage.map((item) => (
                      <div key={item.provider} className="flex items-center gap-3 text-sm">
                        <span className="w-24 truncate text-white/85">{item.provider}</span>
                        <div className="flex-1 h-2 rounded-full bg-[#101010] overflow-hidden">
                          <div
                            className="h-full bg-[#168BFF] rounded-full"
                            style={{
                              width: `${Math.min(100, (item.count / Math.max(1, overview.stats.totalGenerations)) * 100)}%`,
                            }}
                          />
                        </div>
                        <span className="text-xs text-[#A1A1AA] w-24 text-right">
                          {item.count} req · {item.errors} err
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[#292929] bg-[#151515] p-5">
                <h2 className="text-sm font-semibold text-white">Recent registrations</h2>
                <div className="mt-3 space-y-2.5">
                  {overview.recentUsers.length === 0 ? (
                    <p className="text-sm text-[#A1A1AA]">No users yet.</p>
                  ) : (
                    overview.recentUsers.map((u) => (
                      <div key={u.uid} className="flex items-center justify-between gap-2 text-sm">
                        <span className="truncate text-white/90">{u.email || u.uid}</span>
                        <span className="text-xs text-[#A1A1AA] whitespace-nowrap">{formatDateTime(u.createdAt)}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
              <div className="rounded-xl border border-[#292929] bg-[#151515] p-5">
                <h2 className="text-sm font-semibold text-white">Recent generation failures</h2>
                <div className="mt-3 space-y-2.5">
                  {overview.recentFailures.length === 0 ? (
                    <p className="text-sm text-[#A1A1AA]">No failures recorded.</p>
                  ) : (
                    overview.recentFailures.map((f) => (
                      <div key={f.id} className="text-xs border-b border-[#292929] pb-2 last:border-0">
                        <span className="text-amber-300">
                          {f.provider} · {f.model}
                        </span>
                        <p className="mt-0.5 text-[#A1A1AA] truncate" title={f.error || ''}>
                          {f.error || 'Unknown error'}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'Users' && (
          <div className="mt-6">
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search users by email, name, or UID"
                className="flex-1 px-3 py-2 rounded-lg bg-[#151515] border border-[#292929] text-sm text-white placeholder:text-[#A1A1AA] outline-none focus:border-[#168BFF]"
              />
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as 'all' | 'admin' | 'user')}
                className="px-3 py-2 rounded-lg bg-[#151515] border border-[#292929] text-sm text-white outline-none focus:border-[#168BFF]"
              >
                <option value="all">All roles</option>
                <option value="admin">Admins</option>
                <option value="user">Users</option>
              </select>
            </div>
            <div className="mt-4 overflow-x-auto rounded-xl border border-[#292929] bg-[#151515]">
              <table className="w-full text-left text-sm border-collapse min-w-[760px]">
                <thead>
                  <tr className="text-xs text-[#A1A1AA] border-b border-[#292929]">
                    <th className="px-4 py-3 font-medium">User</th>
                    <th className="px-4 py-3 font-medium">Role</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Projects</th>
                    <th className="px-4 py-3 font-medium">Created</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((row) => (
                    <tr key={row.uid} className="border-b border-[#292929] last:border-0">
                      <td className="px-4 py-3">
                        <div className="text-white">{row.email || row.uid}</div>
                        {row.displayName && <div className="text-xs text-[#A1A1AA]">{row.displayName}</div>}
                      </td>
                      <td className="px-4 py-3 text-[#A1A1AA]">{row.role}</td>
                      <td className="px-4 py-3">
                        <span className={row.status === 'suspended' ? 'text-red-300' : 'text-green-400'}>
                          {row.status === 'suspended' ? 'Suspended' : 'Active'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[#A1A1AA]">{row.projectCount}</td>
                      <td className="px-4 py-3 text-xs text-[#A1A1AA]">{formatDateTime(row.createdAt)}</td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={busyKey === `role:${row.uid}` || row.uid === user.uid}
                          onClick={() =>
                            mutate(
                              `role:${row.uid}`,
                              { intent: 'setRole', uid: row.uid, role: row.role === 'admin' ? 'user' : 'admin' },
                              `Updated role for ${row.email || row.uid}.`,
                            )
                          }
                          className="px-2.5 py-1 rounded-lg text-xs border border-[#292929] bg-transparent text-white/80 hover:text-white cursor-pointer disabled:opacity-40"
                        >
                          {row.role === 'admin' ? 'Remove admin' : 'Make admin'}
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `status:${row.uid}` || row.uid === user.uid}
                          onClick={() =>
                            mutate(
                              `status:${row.uid}`,
                              {
                                intent: 'setStatus',
                                uid: row.uid,
                                status: row.status === 'suspended' ? 'active' : 'suspended',
                              },
                              `Updated account status for ${row.email || row.uid}.`,
                            )
                          }
                          className="px-2.5 py-1 rounded-lg text-xs border border-[#292929] bg-transparent text-white/80 hover:text-white cursor-pointer disabled:opacity-40"
                        >
                          {row.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'Providers' && (
          <div className="mt-6 rounded-xl border border-[#292929] bg-[#151515] p-5">
            <h2 className="text-sm font-semibold text-white">Global provider availability</h2>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Disabled providers cannot be saved or used for generation. Users&apos; private BYOK keys are never visible
              here.
            </p>
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {PROVIDER_OPTIONS.map((option) => {
                const enabled = settings.enabledProviders.includes(option.value);
                const usage = overview.providerUsage.find((p) => p.provider === option.value);

                return (
                  <div
                    key={option.value}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#292929] bg-[#101010] p-3.5"
                  >
                    <div>
                      <div className="text-sm font-medium text-white">{option.label}</div>
                      <div className="text-xs text-[#A1A1AA]">
                        {usage ? `${usage.count} generations · ${usage.errors} errors` : 'No generations yet'}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyKey === `provider:${option.value}`}
                      onClick={() => {
                        const next = enabled
                          ? settings.enabledProviders.filter((p) => p !== option.value)
                          : [...settings.enabledProviders, option.value];
                        void mutate(
                          `provider:${option.value}`,
                          { intent: 'updateSettings', enabledProviders: next },
                          'Provider availability updated.',
                        );
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border-0 cursor-pointer disabled:opacity-50 ${
                        enabled ? 'bg-[#168BFF] text-white' : 'bg-[#292929] text-[#A1A1AA]'
                      }`}
                    >
                      {enabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'Projects' && (
          <div className="mt-6">
            <input
              type="search"
              value={projectSearch}
              onChange={(e) => setProjectSearch(e.target.value)}
              placeholder="Search projects by name or owner"
              className="w-full px-3 py-2 rounded-lg bg-[#151515] border border-[#292929] text-sm text-white placeholder:text-[#A1A1AA] outline-none focus:border-[#168BFF]"
            />
            <div className="mt-4 overflow-x-auto rounded-xl border border-[#292929] bg-[#151515]">
              <table className="w-full text-left text-sm border-collapse min-w-[700px]">
                <thead>
                  <tr className="text-xs text-[#A1A1AA] border-b border-[#292929]">
                    <th className="px-4 py-3 font-medium">Project</th>
                    <th className="px-4 py-3 font-medium">Owner</th>
                    <th className="px-4 py-3 font-medium">Files</th>
                    <th className="px-4 py-3 font-medium">Created</th>
                    <th className="px-4 py-3 font-medium">Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProjects.map((p) => (
                    <tr key={p.id} className="border-b border-[#292929] last:border-0">
                      <td className="px-4 py-3 text-white">{p.name}</td>
                      <td className="px-4 py-3 text-[#A1A1AA]">{p.ownerEmail || p.ownerUid}</td>
                      <td className="px-4 py-3 text-[#A1A1AA]">{p.fileCount}</td>
                      <td className="px-4 py-3 text-xs text-[#A1A1AA]">{formatDateTime(p.createdAt)}</td>
                      <td className="px-4 py-3 text-xs text-[#A1A1AA]">{formatDateTime(p.updatedAt)}</td>
                    </tr>
                  ))}
                  {filteredProjects.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-sm text-[#A1A1AA]">
                        No projects found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'Analytics' && (
          <div className="mt-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <Stat label="Generations" value={overview.stats.totalGenerations} />
              <Stat label="Failures" value={overview.stats.failedGenerations} />
              <Stat label="Success rate" value={`${overview.stats.successRate}%`} />
            </div>
            <div className="rounded-xl border border-[#292929] bg-[#151515] p-5">
              <h2 className="text-sm font-semibold text-white">Daily generations</h2>
              {overview.dailyUsage.length === 0 ? (
                <p className="mt-4 text-sm text-[#A1A1AA]">No usage data yet.</p>
              ) : (
                <div className="mt-5 flex items-end gap-2 h-40">
                  {overview.dailyUsage.map((day) => (
                    <div
                      key={day.date}
                      className="flex-1 flex flex-col items-center gap-1.5"
                      title={`${day.date}: ${day.count} requests, ${day.errors} errors`}
                    >
                      <div className="w-full flex flex-col justify-end h-32 rounded-t bg-[#101010] overflow-hidden">
                        <div
                          className="bg-[#168BFF] rounded-t"
                          style={{ height: `${Math.max(4, (day.count / maxDaily) * 100)}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-[#A1A1AA]">{day.date.slice(5)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="rounded-xl border border-[#292929] bg-[#151515] p-5">
              <h2 className="text-sm font-semibold text-white">Top models</h2>
              <div className="mt-3 space-y-2">
                {overview.modelUsage.length === 0 ? (
                  <p className="text-sm text-[#A1A1AA]">No model usage recorded.</p>
                ) : (
                  overview.modelUsage.map((m) => (
                    <div
                      key={m.model}
                      className="flex items-center justify-between text-sm border-b border-[#292929] pb-2 last:border-0"
                    >
                      <span className="font-mono text-white/90 truncate">{m.model}</span>
                      <span className="text-[#A1A1AA]">{m.count}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'Activity' && (
          <div className="mt-6 rounded-xl border border-[#292929] bg-[#151515] p-5">
            <h2 className="text-sm font-semibold text-white">Admin activity log</h2>
            <div className="mt-3 space-y-2">
              {overview.recentActivity.length === 0 ? (
                <p className="text-sm text-[#A1A1AA]">No administrative actions recorded yet.</p>
              ) : (
                overview.recentActivity.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs border-b border-[#292929] pb-2 last:border-0"
                  >
                    <div>
                      <span className="text-white font-medium">{log.action}</span>
                      <span className="mx-2 text-[#A1A1AA]">·</span>
                      <span className="text-[#A1A1AA]">{log.target}</span>
                      <span className="ml-2 text-[#168BFF]">{log.result}</span>
                    </div>
                    <span className="text-[#A1A1AA]">{formatDateTime(log.createdAt)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === 'Settings' && (
          <div className="mt-6 rounded-xl border border-[#292929] bg-[#151515] p-5 space-y-5 max-w-xl">
            <h2 className="text-sm font-semibold text-white">System settings</h2>
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm text-white">Maintenance mode</div>
                <div className="text-xs text-[#A1A1AA]">Temporarily blocks AI generation and provider changes.</div>
              </div>
              <button
                type="button"
                disabled={busyKey === 'maintenance'}
                onClick={() =>
                  mutate(
                    'maintenance',
                    { intent: 'updateSettings', maintenanceMode: !settings.maintenanceMode },
                    'Maintenance mode updated.',
                  )
                }
                className={`w-11 h-6 rounded-full border-0 cursor-pointer transition-colors ${settings.maintenanceMode ? 'bg-[#168BFF]' : 'bg-[#292929]'}`}
                aria-pressed={settings.maintenanceMode}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                    settings.maintenanceMode ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
            <div className="pt-4 border-t border-[#292929] text-xs text-[#A1A1AA]">
              App name: <span className="text-white">{settings.appName}</span> · Registration:{' '}
              <span className="text-white">{settings.registrationOpen ? 'Open' : 'Closed'}</span>
            </div>
          </div>
        )}
      </div>
    </SettingsShell>
  );
}

export default function AdminRoute() {
  return <RequireAuth>{(user) => <AdminContent user={user} />}</RequireAuth>;
}
