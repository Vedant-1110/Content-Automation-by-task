import React, { useEffect, useState } from 'react';
import {
  Users,
  Link2,
  Video,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  CheckCircle2,
  XCircle,
  Activity,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';

interface AdminStats {
  totalUsers: number;
  activeUsers: number;
  totalAccounts: number;
  totalVideos: number;
  totalConversations: number;
  unreadConversations: number;
  recentSyncJobs: number;
  failedSyncJobs: number;
  youtubeApiConfigured: boolean;
  googleOAuthConfigured: boolean;
}

interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'USER';
  isActive: boolean;
  createdAt: string;
  _count?: { socialAccounts: number; contentDrafts: number };
}

interface AdminAccount {
  id: string;
  platform: string;
  connectionType: string;
  name: string;
  handle: string | null;
  status: string;
  followerCount: number;
  lastSyncedAt: string | null;
  user: { name: string; email: string };
  _count: { videos: number; conversations: number };
}

interface SyncJob {
  id: string;
  status: string;
  itemsSynced: number;
  errorMessage: string | null;
  startedAt: string;
  socialAccount: { name: string; platform: string; handle: string | null };
}

export function AdminDashboard({ activeTab = 'overview' }: { activeTab?: 'overview' | 'users' | 'accounts' | 'sync' }) {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [accounts, setAccounts] = useState<AdminAccount[]>([]);
  const [syncJobs, setSyncJobs] = useState<SyncJob[]>([]);
  const [trendingStatus, setTrendingStatus] = useState<{
    totalTrendItems: number;
    totalKeywords: number;
    nextScheduledAt: string;
    isRunning: boolean;
    lastSuccess: { completedAt: string; expiredRemoved: number } | null;
    logs: Array<{
      id: string;
      startedAt: string;
      status: string;
      totalFetched: number;
      expiredRemoved: number;
      errorMessage: string | null;
    }>;
  } | null>(null);
  const [refreshingTrending, setRefreshingTrending] = useState(false);
  const [apifyUsage, setApifyUsage] = useState<{
    monthlyAllowanceUsd: number;
    operationalCapUsd: number;
    totalSpentUsd: number;
    remainingUsd: number;
    pendingReservedUsd?: number;
    instagramSpentUsd: number;
    facebookSpentUsd: number;
    cacheHits: number;
    cacheMisses: number;
    duplicatesPrevented: number;
    nextRenewalDate?: string;
    warning80Percent: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [newUser, setNewUser] = useState({ name: '', email: '', password: '', role: 'USER' as 'USER' | 'ADMIN' });
  const [error, setError] = useState<string | null>(null);

  const loadData = async (isManualRefresh = false) => {
    if (isManualRefresh && refreshing) return;
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [s, u, a, j, tm, apify] = await Promise.all([
        apiFetch<AdminStats>('/admin/stats', { cache: 'no-store' }),
        apiFetch<{ users: AdminUser[] }>('/admin/users', { cache: 'no-store' }),
        apiFetch<{ accounts: AdminAccount[] }>('/admin/accounts', { cache: 'no-store' }),
        apiFetch<{ jobs: SyncJob[] }>('/admin/sync-jobs', { cache: 'no-store' }),
        apiFetch<typeof trendingStatus>('/admin/trending-maintenance', { cache: 'no-store' }).catch(() => null),
        apiFetch<typeof apifyUsage>('/admin/apify-usage', { cache: 'no-store' }).catch(() => null),
      ]);
      setStats(s);
      setUsers(u.users);
      setAccounts(a.accounts);
      setSyncJobs(j.jobs);
      if (tm) setTrendingStatus(tm);
      if (apify) setApifyUsage(apify);
      if (isManualRefresh) {
        toast.success('Admin dashboard refreshed');
      }
    } catch (err) {
      const message = (err as Error).message || 'Failed to load admin data';
      setError(message);
      if (isManualRefresh) {
        toast.error(message);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleToggleUser = async (userId: string, currentActive: boolean) => {
    try {
      await apiFetch(`/admin/users/${userId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !currentActive }),
      });
      await loadData();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleRoleChange = async (userId: string, role: 'ADMIN' | 'USER') => {
    try {
      await apiFetch(`/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      toast.success(`User role updated to ${role}`);
      await loadData();
    } catch (err) {
      const message = (err as Error).message || 'Failed to update user role';
      setError(message);
      toast.error(message);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/admin/users', {
        method: 'POST',
        body: JSON.stringify(newUser),
      });
      setShowCreateUser(false);
      setNewUser({ name: '', email: '', password: '', role: 'USER' });
      await loadData();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  if (loading && !stats) {
    return (
      <div className="p-6 space-y-4">
        <div className="h-8 w-64 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-slate-200 dark:bg-slate-800 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-indigo-600" />
            Platform Administration
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            System-wide monitoring, user management, and API synchronization health.
          </p>
        </div>
        <button
          type="button"
          disabled={refreshing || loading}
          onClick={() => void loadData(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {stats && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon={Users} label="Total Users" value={stats.totalUsers} sub={`${stats.activeUsers} active`} />
          <StatCard icon={Link2} label="Connected Accounts" value={stats.totalAccounts} sub="Across all workspaces" />
          <StatCard icon={Video} label="Synced Videos" value={stats.totalVideos} sub="Stored in PostgreSQL" />
          <StatCard
            icon={MessageSquare}
            label="Inbox Threads"
            value={stats.totalConversations}
            sub={`${stats.unreadConversations} unread`}
          />
        </div>
      )}

      {stats && activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {apifyUsage && (
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 md:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Apify $5/Month Usage &amp; Budget Guardrails
                </h3>
                {apifyUsage.warning80Percent && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800">
                    80%+ Budget Used
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                  <div className="text-slate-500">Spent / Operational Cap</div>
                  <div className="text-base font-semibold mt-0.5">
                    ${apifyUsage.totalSpentUsd.toFixed(2)} / ${apifyUsage.operationalCapUsd.toFixed(2)}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                  <div className="text-slate-500">Remaining (IG / FB)</div>
                  <div className="text-base font-semibold mt-0.5">
                    ${apifyUsage.remainingUsd.toFixed(2)} (${apifyUsage.instagramSpentUsd.toFixed(2)} / ${apifyUsage.facebookSpentUsd.toFixed(2)})
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                  <div className="text-slate-500">Cache Hits / Misses</div>
                  <div className="text-base font-semibold mt-0.5">
                    {apifyUsage.cacheHits} / {apifyUsage.cacheMisses} ({apifyUsage.duplicatesPrevented} deduped)
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                  <div className="text-slate-500">Next Billing Renewal</div>
                  <div className="text-base font-semibold mt-0.5">{apifyUsage.nextRenewalDate || '1st of month'}</div>
                </div>
              </div>
            </div>
          )}
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">API & Integration Status</h3>
            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">YouTube Data API v3 Key</span>
                <StatusBadge ok={stats.youtubeApiConfigured} okText="Configured" failText="Missing" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">Google OAuth 2.0</span>
                <StatusBadge ok={stats.googleOAuthConfigured} okText="Configured" failText="Pending Stage 2" />
              </div>
            </div>
          </div>

          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">Sync Health</h3>
            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">Total Sync Jobs</span>
                <span className="font-medium text-slate-900 dark:text-white">{stats.recentSyncJobs}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">Failed Sync Jobs</span>
                <span className="font-medium text-rose-600">{stats.failedSyncJobs}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {trendingStatus && activeTab === 'overview' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Trend Data Management (trending_db)
              </h2>
              <p className="text-xs text-slate-500">
                Auto-refreshes every Monday at 12:00 AM (Asia/Kolkata). Next:{' '}
                {new Date(trendingStatus.nextScheduledAt).toLocaleString()}
              </p>
            </div>
            <button
              onClick={async () => {
                setRefreshingTrending(true);
                setError(null);
                try {
                  await apiFetch('/admin/trending-maintenance/refresh', { method: 'POST' });
                  await loadData();
                } catch (err) {
                  setError((err as Error).message);
                } finally {
                  setRefreshingTrending(false);
                }
              }}
              disabled={refreshingTrending || trendingStatus.isRunning}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingTrending ? 'animate-spin' : ''}`} />
              {refreshingTrending ? 'Refreshing...' : 'Refresh Now'}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60">
              <div className="text-xs text-slate-500">Total Trending Records</div>
              <div className="text-lg font-semibold text-slate-900 dark:text-white">
                {trendingStatus.totalTrendItems.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60">
              <div className="text-xs text-slate-500">Total Keywords</div>
              <div className="text-lg font-semibold text-slate-900 dark:text-white">
                {trendingStatus.totalKeywords.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60">
              <div className="text-xs text-slate-500">Last Successful Refresh</div>
              <div className="text-xs font-medium text-slate-900 dark:text-white mt-1">
                {trendingStatus.lastSuccess?.completedAt
                  ? new Date(trendingStatus.lastSuccess.completedAt).toLocaleString()
                  : 'Never'}
              </div>
            </div>
          </div>
        </div>
      )}

      {(activeTab === 'overview' || activeTab === 'users') && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">User Management</h2>
            <button
              onClick={() => setShowCreateUser(!showCreateUser)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Create User
            </button>
          </div>

          {showCreateUser && (
            <form onSubmit={handleCreateUser} className="p-4 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-5 gap-3">
              <input
                type="text"
                required
                placeholder="Full Name"
                value={newUser.name}
                onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <input
                type="email"
                required
                placeholder="Email"
                value={newUser.email}
                onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <input
                type="password"
                required
                placeholder="Password (min 6)"
                value={newUser.password}
                onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <select
                value={newUser.role}
                onChange={(e) => setNewUser({ ...newUser, role: e.target.value as 'USER' | 'ADMIN' })}
                className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="USER">USER</option>
                <option value="ADMIN">ADMIN</option>
              </select>
              <button type="submit" className="px-3 py-1.5 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">
                Save User
              </button>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3">User</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Accounts</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900 dark:text-white">{u.name}</div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-5 py-3">
                      <select
                        value={u.role === 'ADMIN' ? 'ADMIN' : 'USER'}
                        onChange={(e) => void handleRoleChange(u.id, e.target.value as 'ADMIN' | 'USER')}
                        className={`px-2 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 ${u.role === 'ADMIN' ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300' : 'bg-slate-50 text-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}
                      >
                        <option value="USER">User</option>
                        <option value="ADMIN">Admin</option>
                      </select>
                    </td>
                    <td className="px-5 py-3 text-slate-600 dark:text-slate-400">{u._count?.socialAccounts ?? 0}</td>
                    <td className="px-5 py-3">
                      <StatusBadge ok={u.isActive} okText="Active" failText="Inactive" />
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        onClick={() => void handleToggleUser(u.id, u.isActive)}
                        className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        {u.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(activeTab === 'accounts' || activeTab === 'overview') && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Connected Social Accounts</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3">Account</th>
                  <th className="px-5 py-3">Owner</th>
                  <th className="px-5 py-3">Mode</th>
                  <th className="px-5 py-3">Videos / Inbox</th>
                  <th className="px-5 py-3">Last Synced</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {accounts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                      No social accounts connected yet.
                    </td>
                  </tr>
                ) : (
                  accounts.map((a) => (
                    <tr key={a.id}>
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">{a.name}</div>
                        <div className="text-xs text-slate-500">{a.platform} {a.handle || ''}</div>
                      </td>
                      <td className="px-5 py-3 text-slate-600 dark:text-slate-400">{a.user.email}</td>
                      <td className="px-5 py-3 text-xs">{a.connectionType}</td>
                      <td className="px-5 py-3 text-slate-600 dark:text-slate-400">
                        {a._count.videos} videos · {a._count.conversations} threads
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-500">
                        {a.lastSyncedAt ? new Date(a.lastSyncedAt).toLocaleString() : 'Never'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'sync' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <Activity className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Recent Synchronization Jobs</h2>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {syncJobs.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">No sync jobs recorded yet.</div>
            ) : (
              syncJobs.map((j) => (
                <div key={j.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div>
                    <span className="font-medium text-slate-900 dark:text-white">{j.socialAccount.name}</span>
                    <span className="ml-2 text-xs text-slate-500">({j.socialAccount.platform})</span>
                    {j.errorMessage && <p className="text-xs text-rose-600 mt-0.5">{j.errorMessage}</p>}
                  </div>
                  <div className="text-right">
                    <span className={`px-2 py-0.5 text-xs rounded-full font-medium ${j.status === 'SUCCESS' ? 'bg-emerald-100 text-emerald-700' : j.status === 'FAILED' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'}`}>
                      {j.status}
                    </span>
                    <div className="text-xs text-slate-500 mt-0.5">{j.itemsSynced} items</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ icon: Icon, label, value, sub }: { icon: React.ElementType; label: string; value: number; sub: string }) {
  return (
    <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
        <Icon className="h-4 w-4 text-indigo-600" />
      </div>
      <div className="text-2xl font-semibold text-slate-900 dark:text-white">{value.toLocaleString()}</div>
      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{sub}</div>
    </div>
  );
}

function StatusBadge({ ok, okText, failText }: { ok: boolean; okText: string; failText: string }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-full ${ok ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'}`}>
      {ok ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
      {ok ? okText : failText}
    </span>
  );
}
