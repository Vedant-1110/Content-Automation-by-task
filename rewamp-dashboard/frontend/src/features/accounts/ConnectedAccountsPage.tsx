import React, { useEffect, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Trash2,
  PlaySquare,
  Camera,
  ChevronRight,
  Globe,
  Briefcase,
  CheckCircle2,
  AlertCircle,
  X,
  ExternalLink,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';

export interface SocialAccount {
  id: string;
  platform: 'YOUTUBE' | 'INSTAGRAM' | 'FACEBOOK' | 'LINKEDIN' | 'X';
  connectionType: 'PUBLIC_TRACKED' | 'OAUTH_AUTHORIZED';
  externalId: string;
  name: string;
  handle: string | null;
  avatarUrl: string | null;
  status: 'ACTIVE' | 'DISCONNECTED' | 'ERROR' | 'REAUTH_REQUIRED';
  connectionStatus?: string;
  connectionStatusLabel?: string;
  lastSyncError?: string | null;
  needsReconnect?: boolean;
  followerCount: number;
  lastSyncedAt: string | null;
  _count?: { videos: number; conversations: number };
}

const PLATFORMS = [
  {
    id: 'YOUTUBE',
    name: 'YouTube',
    icon: PlaySquare,
    available: true,
    statusLabel: 'Publish videos, Shorts & track channel analytics',
    color: 'text-rose-600 bg-rose-50 dark:bg-rose-950/40',
  },
  {
    id: 'INSTAGRAM',
    name: 'Instagram',
    icon: Camera,
    available: true,
    statusLabel: 'Publish Reels, posts & automate DM replies',
    color: 'text-pink-600 bg-pink-50 dark:bg-pink-950/40',
  },
  {
    id: 'FACEBOOK',
    name: 'Facebook',
    icon: Globe,
    available: true,
    statusLabel: 'Publish videos, posts & manage Page comments',
    color: 'text-blue-600 bg-blue-50 dark:bg-blue-950/40',
  },
] as const;

export function ConnectedAccountsPage() {
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedPlatform, setSelectedPlatform] = useState<string | null>(null);
  const [linkedinToken, setLinkedinToken] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadAccounts = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ accounts: SocialAccount[] }>('/accounts');
      setAccounts(data.accounts);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauth = params.get('oauth');
    const platform = params.get('platform');
    const oauthMessage = params.get('message');
    const label =
      platform === 'linkedin'
        ? 'LinkedIn'
        : platform === 'facebook'
          ? 'Facebook'
          : platform === 'instagram'
            ? 'Instagram'
            : 'YouTube';
    if (oauth === 'success') {
      setToast(`${label} account connected successfully via OAuth!`);
      window.history.replaceState({}, '', window.location.pathname);
    } else if (oauth === 'cancelled') {
      setError(`${label} OAuth login was cancelled.`);
      window.history.replaceState({}, '', window.location.pathname);
    } else if (oauth === 'error') {
      setError(
        oauthMessage || `${label} OAuth connection failed. Check your Meta configuration and try again.`
      );
      window.history.replaceState({}, '', window.location.pathname);
    }
    void loadAccounts();
  }, []);

  const handleConnectLinkedInBuffer = async () => {
    setAdding(true);
    setError(null);
    try {
      const res = await apiFetch<{ accounts: SocialAccount[]; account?: SocialAccount }>(
        '/accounts/linkedin/buffer',
        { method: 'POST', body: JSON.stringify({}) }
      );
      const count = res.accounts?.length ?? (res.account ? 1 : 0);
      const names = res.accounts?.map((a) => a.name).join(', ') || res.account?.name || 'LinkedIn';
      setToast(`Connected ${count} LinkedIn account${count === 1 ? '' : 's'} via Buffer: ${names}!`);
      setModalOpen(false);
      setSelectedPlatform(null);
      await loadAccounts();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAdding(false);
    }
  };

  const handleConnectLinkedInToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdding(true);
    setError(null);
    try {
      const res = await apiFetch<{ account: SocialAccount }>('/accounts/linkedin/token', {
        method: 'POST',
        body: JSON.stringify({
          ...(linkedinToken.trim() ? { accessToken: linkedinToken.trim() } : {}),
        }),
      });
      setToast(`Connected LinkedIn account: ${res.account.name}!`);
      setModalOpen(false);
      setSelectedPlatform(null);
      setLinkedinToken('');
      await loadAccounts();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAdding(false);
    }
  };

  const handleSync = async (id: string, platform: SocialAccount['platform']) => {
    setSyncingId(id);
    setError(null);
    try {
      const res = await apiFetch<{
        syncResult: { videosSynced?: number; postsSynced?: number; commentsSynced: number; note?: string };
      }>(`/accounts/${id}/sync`, { method: 'POST' });
      const itemCount =
        platform === 'LINKEDIN' || platform === 'FACEBOOK' || platform === 'INSTAGRAM'
          ? `${res.syncResult.postsSynced ?? 0} posts`
          : `${res.syncResult.videosSynced ?? 0} videos`;
      const noteSuffix = res.syncResult.note ? ` (${res.syncResult.note})` : '';
      setToast(`Synced ${itemCount} and ${res.syncResult.commentsSynced} comments.${noteSuffix}`);
      await loadAccounts();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSyncingId(null);
    }
  };

  const handleDisconnect = async (id: string, name: string) => {
    if (!confirm(`Disconnect "${name}" from your workspace?`)) return;
    try {
      await apiFetch(`/accounts/${id}`, { method: 'DELETE' });
      setToast(`Disconnected ${name}.`);
      await loadAccounts();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Connected Accounts</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Connect and synchronize multiple social media accounts across your workspace.
          </p>
        </div>
        <button
          onClick={() => {
            setModalOpen(true);
            setSelectedPlatform(null);
            setError(null);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
        >
          <Plus className="h-4 w-4" />
          Add Account
        </button>
      </div>

      {toast && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-700 dark:text-emerald-300 flex flex-wrap items-center justify-between gap-2">
          <span>{toast}</span>
          <button onClick={() => setToast(null)} className="text-xs underline">Dismiss</button>
        </div>
      )}

      {error && !modalOpen && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      ) : accounts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center bg-white dark:bg-slate-900">
          <PlaySquare className="h-10 w-10 text-rose-500 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">No accounts connected yet</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1 mb-4">
            Connect a YouTube channel or LinkedIn account to start collecting content, engagement metrics, and comments into your Smart Inbox.
          </p>
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            <Plus className="h-4 w-4" />
            Connect Social Account
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {accounts.map((acc) => (
            <div
              key={acc.id}
              className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {acc.avatarUrl ? (
                    <img
                      src={acc.avatarUrl}
                      alt={acc.name}
                      referrerPolicy="no-referrer"
                      className="h-11 w-11 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                    />
                  ) : acc.platform === 'LINKEDIN' ? (
                    <div className="h-11 w-11 rounded-full bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-400 flex items-center justify-center">
                      <Briefcase className="h-5 w-5" />
                    </div>
                  ) : acc.platform === 'FACEBOOK' ? (
                    <div className="h-11 w-11 rounded-full bg-blue-100 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400 flex items-center justify-center">
                      <Globe className="h-5 w-5" />
                    </div>
                  ) : acc.platform === 'INSTAGRAM' ? (
                    <div className="h-11 w-11 rounded-full bg-pink-100 text-pink-600 dark:bg-pink-950/50 dark:text-pink-400 flex items-center justify-center">
                      <Camera className="h-5 w-5" />
                    </div>
                  ) : (
                    <div className="h-11 w-11 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center">
                      <PlaySquare className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">{acc.name}</h3>
                    <p className="text-xs text-slate-500 truncate">{acc.handle || acc.externalId}</p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-full ${
                    acc.connectionStatus === 'CONNECTED' || (!acc.connectionStatus && acc.status === 'ACTIVE')
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                      : acc.connectionStatus === 'STALE' || acc.connectionStatus === 'SYNCING'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                        : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                  }`}
                  title={acc.lastSyncError || undefined}
                >
                  {acc.connectionStatus === 'CONNECTED' || (!acc.connectionStatus && acc.status === 'ACTIVE') ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <AlertCircle className="h-3 w-3" />
                  )}
                  {acc.connectionStatusLabel || acc.status}
                </span>
              </div>
              {acc.lastSyncError && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400 line-clamp-2">
                  {acc.lastSyncError}
                </p>
              )}

              <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-slate-100 dark:border-slate-800 text-center">
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {acc.followerCount.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {acc.platform === 'FACEBOOK'
                      ? 'Friends'
                      : acc.platform === 'LINKEDIN' || acc.platform === 'INSTAGRAM'
                        ? 'Followers'
                        : 'Subscribers'}
                  </div>
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {acc._count?.videos ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {acc.platform === 'LINKEDIN' || acc.platform === 'FACEBOOK' || acc.platform === 'INSTAGRAM' ? 'Posts' : 'Videos'}
                  </div>
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {acc._count?.conversations ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-500">Comments</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {acc.connectionType === 'PUBLIC_TRACKED' ? 'Public Channel' : 'OAuth Authorized'}
                </span>
                <span>
                  {acc.lastSyncedAt
                    ? `Synced ${new Date(acc.lastSyncedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`
                    : 'Not synced yet'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => void handleSync(acc.id, acc.platform)}
                  disabled={syncingId === acc.id}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingId === acc.id ? 'animate-spin' : ''}`} />
                  {syncingId === acc.id ? 'Syncing...' : 'Sync Now'}
                </button>
                {(acc.needsReconnect || acc.status !== 'ACTIVE' || (acc.connectionType === 'PUBLIC_TRACKED' && acc.platform === 'YOUTUBE')) && (
                  <button
                    onClick={async () => {
                      setError(null);
                      try {
                        const info = await apiFetch<{ authorizationEndpoint?: string }>(`/accounts/${acc.id}/reconnect`, {
                          method: 'POST',
                        });
                        if (acc.platform === 'FACEBOOK' || acc.platform === 'INSTAGRAM') {
                          window.location.href = `/api/auth/${acc.platform.toLowerCase()}`;
                          return;
                        }
                        if (info.authorizationEndpoint) {
                          const res = await apiFetch<{ url: string }>(info.authorizationEndpoint);
                          window.location.href = res.url;
                        }
                      } catch (err) {
                        setError((err as Error).message);
                      }
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800"
                    title={`Reconnect ${acc.platform}`}
                  >
                    Reconnect
                  </button>
                )}
                <button
                  onClick={() => void handleDisconnect(acc.id, acc.name)}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-200"
                  title="Disconnect account"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-4 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                {selectedPlatform === 'YOUTUBE'
                  ? 'Connect YouTube Channel'
                  : selectedPlatform === 'LINKEDIN'
                    ? 'Connect LinkedIn Account'
                    : selectedPlatform === 'FACEBOOK'
                      ? 'Connect Facebook'
                      : selectedPlatform === 'INSTAGRAM'
                        ? 'Connect Instagram'
                        : selectedPlatform === 'YOUTUBE'
                          ? 'Connect YouTube'
                          : 'Connect a Social Account'}
              </h2>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            {!selectedPlatform ? (
              <div className="flex flex-col gap-3">
                {PLATFORMS.map((p) => {
                  const Icon = p.icon;
                  return (
                    <button
                      key={p.id}
                      onClick={() => setSelectedPlatform(p.id)}
                      className="group w-full p-4 rounded-xl border border-slate-200 dark:border-slate-700/80 hover:border-indigo-500 hover:bg-slate-50/70 dark:hover:bg-slate-800/50 text-left flex items-center justify-between gap-3 transition-all cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className={`p-2.5 rounded-xl shrink-0 ${p.color}`}>
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white">
                            {p.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {p.statusLabel}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition-all shrink-0" />
                    </button>
                  );
                })}
              </div>
            ) : selectedPlatform === 'LINKEDIN' ? (
              <div className="space-y-5">
                <div className="p-4 rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/50 dark:bg-sky-950/20 space-y-3">
                  <div className="text-sm font-medium text-slate-900 dark:text-white">
                    Connect LinkedIn via Buffer API (Recommended)
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Uses <code className="px-1 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800">BUFFER_API_KEY</code> from backend{' '}
                    <code className="px-1 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800">.env</code> to import and sync your LinkedIn channels connected in Buffer.
                  </p>
                  <button
                    type="button"
                    disabled={adding}
                    onClick={() => void handleConnectLinkedInBuffer()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-sky-700 hover:bg-sky-800 text-white transition-colors disabled:opacity-50"
                  >
                    <Briefcase className="h-4 w-4" />
                    {adding ? 'Connecting via Buffer...' : 'Connect LinkedIn via Buffer'}
                  </button>
                </div>

                <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Or connect directly (OAuth / Token)
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        setError(null);
                        try {
                          const res = await apiFetch<{ url: string }>('/accounts/oauth/linkedin/url');
                          window.location.href = res.url;
                        } catch (err) {
                          setError((err as Error).message);
                        }
                      }}
                      className="flex-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      LinkedIn OAuth 2.0
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedPlatform(null)}
                      className="px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                    >
                      Back
                    </button>
                  </div>
                  <form onSubmit={handleConnectLinkedInToken} className="hidden">
                    <input
                      type="password"
                      value={linkedinToken}
                      onChange={(e) => setLinkedinToken(e.target.value)}
                      placeholder="Optional direct LinkedIn access token"
                      className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      type="submit"
                      disabled={adding}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
                    >
                      Connect Token
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </form>
                </div>
              </div>
            ) : selectedPlatform === 'FACEBOOK' ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/20 space-y-3">
                  <div className="text-sm font-medium text-slate-900 dark:text-white">
                    Facebook OAuth 2.0
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Securely authorize your Facebook account and select the managed Facebook Pages you want to connect.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      window.location.href = '/api/auth/facebook';
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                  >
                    <Globe className="h-4 w-4" />
                    Continue with Facebook
                  </button>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSelectedPlatform(null)}
                    className="px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                  >
                      Back
                    </button>
                  </div>
              </div>
            ) : selectedPlatform === 'INSTAGRAM' ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl border border-pink-200 dark:border-pink-900 bg-pink-50/50 dark:bg-pink-950/20 space-y-3">
                  <div className="text-sm font-medium text-slate-900 dark:text-white">Instagram Login</div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Sign in via Meta Unified Login to connect an eligible Business or Creator account (business portfolio required; no Facebook Page needed).
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      window.location.href = '/api/auth/instagram';
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-pink-600 hover:bg-pink-700 text-white transition-colors"
                  >
                    <Camera className="h-4 w-4" />
                    Continue with Instagram
                  </button>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSelectedPlatform(null)}
                    className="px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                  >
                    Back
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/20 space-y-3">
                  <div className="text-sm font-medium text-slate-900 dark:text-white">
                    Google OAuth 2.0
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Securely authorize your Google account to connect your YouTube channel for publishing and analytics.
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      setError(null);
                      try {
                        const res = await apiFetch<{ url: string }>('/accounts/oauth/google/url');
                        window.location.href = res.url;
                      } catch (err) {
                        setError((err as Error).message);
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-rose-600 hover:bg-rose-700 text-white transition-colors"
                  >
                    <PlaySquare className="h-4 w-4" />
                    Continue with Google
                  </button>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSelectedPlatform(null)}
                    className="px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                  >
                    Back
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
