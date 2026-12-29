import type { MetaFunction } from '@remix-run/node';
import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { toast } from 'react-toastify';
import { RequireAuth } from '~/components/layout/AppShell';
import { SettingsShell } from '~/components/layout/SettingsShell';
import { apiJson } from '~/lib/auth';
import { formatDateTime, type AdminUserRow } from '~/types/hera';

export const meta: MetaFunction = () => [{ title: 'Admin — Hera AI' }];

function AdminContent({ user }: { user: User }) {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setForbidden(false);

    try {
      const response = await apiJson<{ users: AdminUserRow[] }>('/api/admin');
      setUsers(response.users);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not load users.';
      setError(message);

      if (/admin/i.test(message)) {
        setForbidden(true);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const changeRole = async (row: AdminUserRow, role: 'user' | 'admin') => {
    if (role === 'user' && !window.confirm(`Remove admin access from ${row.email || row.uid}?`)) {
      return;
    }

    setBusyUid(row.uid);

    try {
      await apiJson('/api/admin', { method: 'POST', body: JSON.stringify({ uid: row.uid, role }) });
      setUsers((current) => current.map((item) => (item.uid === row.uid ? { ...item, role } : item)));
      toast.success(`${row.email || row.uid} is now ${role === 'admin' ? 'an admin' : 'a regular user'}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update the role.');
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <SettingsShell user={user} active="/admin">
      <div className="max-w-5xl mx-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Admin</h1>
            <p className="mt-1 text-sm text-hera-elements-textSecondary">
              View registered Hera users and manage the <code className="kdb">admin</code> role in Firestore. Only admins can open this page.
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

        {loading ? (
          <div className="py-12 flex justify-center text-hera-elements-textSecondary">
            <div className="i-svg-spinners:90-ring-with-bg text-2xl" />
          </div>
        ) : forbidden ? (
          <div className="mt-6 rounded-xl border border-yellow-500/40 bg-yellow-500/10 p-5 text-sm text-yellow-200">
            You don&apos;t have admin access. Ask an existing admin to promote your account, or add your email to{' '}
            <code className="kdb">HERA_ADMIN_EMAILS</code> on the server and sign in again.
          </div>
        ) : error ? (
          <div className="mt-6 rounded-xl border border-red-500/40 bg-red-500/10 p-5 text-sm text-red-300">{error}</div>
        ) : (
          <div className="mt-6 rounded-2xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse min-w-[720px]">
              <thead>
                <tr className="text-xs text-hera-elements-textTertiary border-b border-hera-elements-borderColor">
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">UID</th>
                  <th className="px-4 py-3 font-medium text-right">Projects</th>
                  <th className="px-4 py-3 font-medium">Joined</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((row) => (
                  <tr key={row.uid} className="border-b border-hera-elements-borderColor/60 last:border-b-0">
                    <td className="px-4 py-3">
                      <div className="text-sm">{row.displayName || '—'}</div>
                      <div className="text-xs text-hera-elements-textTertiary">{row.email || 'No email'}</div>
                    </td>
                    <td className="px-4 py-3 text-[11px] font-mono text-hera-elements-textTertiary">{row.uid}</td>
                    <td className="px-4 py-3 text-xs text-right tabular-nums">{row.projectCount}</td>
                    <td className="px-4 py-3 text-xs text-hera-elements-textSecondary whitespace-nowrap">{formatDateTime(row.createdAt)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                          row.role === 'admin' ? 'bg-violet-500/20 text-violet-200' : 'bg-hera-elements-item-backgroundActive text-hera-elements-textSecondary'
                        }`}
                      >
                        {row.role || 'user'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {row.role === 'admin' ? (
                        <button
                          type="button"
                          onClick={() => changeRole(row, 'user')}
                          disabled={busyUid === row.uid || row.uid === user.uid}
                          className="px-3 py-1.5 rounded-lg text-xs border border-hera-elements-borderColor bg-transparent text-hera-elements-textSecondary hover:text-hera-elements-textPrimary cursor-pointer disabled:opacity-40"
                        >
                          {row.uid === user.uid ? 'Current admin' : 'Make user'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => changeRole(row, 'admin')}
                          disabled={busyUid === row.uid}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-hera-elements-button-secondary-background text-hera-elements-button-secondary-text cursor-pointer border-0 disabled:opacity-40"
                        >
                          Make admin
                        </button>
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

export default function AdminRoute() {
  return <RequireAuth>{(user) => <AdminContent user={user} />}</RequireAuth>;
}
