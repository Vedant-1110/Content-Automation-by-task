import React, { useEffect, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Trash2,
  PlaySquare,
  Camera,
  Globe,
  Briefcase,
  AtSign,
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
  status: 'ACTIVE' | 'DISCONNECTED' | 'ERROR';
  followerCount: number;
  lastSyncedAt: string | null;
  _count?: { videos: number; conversations: number };
}

const PLATFORMS = [
  { id: 'YOUTUBE', name: 'YouTube', icon: PlaySquare, available: true, color: 'text-rose-600 bg-rose-50 dark:bg-rose-950/40' },
  { id: 'INSTAGRAM', name: 'Instagram', icon: Camera, available: false, color: 'text-pink-600 bg-pink-50 dark:bg-pink-950/40' },
  { id: 'FACEBOOK', name: 'Facebook', icon: Globe, available: false, color: 'text-blue-600 bg-blue-50 dark:bg-blue-950/40' },
  { id: 'LINKEDIN', name: 'LinkedIn', icon: Briefcase, available: false, color: 'text-sky-700 bg-sky-50 dark:bg-sky-950/40' },
  { id: 'X', name: 'X (Twitter)', icon: AtSign, available: false, color: 'text-slate-800 bg-slate-100 dark:bg-slate-800 dark:text-slate-200' },
] as const;

export function ConnectedAccountsPage() {
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedPlatform, setSelectedPlatform] = useState<string | null>(null);
  const [channelInput, setChannelInput] = useState('');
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
    void loadAccounts();
  }, []);

  const handleAddYouTube = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdding(true);
    setError(null);
    try {
      const res = await apiFetch<{ account: SocialAccount; syncResult: { videosSynced: number; commentsSynced: number } }>(
        '/accounts/youtube/public',
        {
          method: 'POST',
          body: JSON.stringify({ channelInput }),
        }
      );
      setToast(
        `Connected ${res.account.name}! Synced ${res.syncResult.videosSynced} videos and ${res.syncResult.commentsSynced} comments.`
      );
      setModalOpen(false);
      setSelectedPlatform(null);
      setChannelInput('');
      await loadAccounts();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAdding(false);
    }
  };

  const handleSync = async (id: string) => {
    setSyncingId(id);
    setError(null);
    try {
      const res = await apiFetch<{ syncResult: { videosSynced: number; commentsSynced: number } }>(
        `/accounts/${id}/sync`,
        { method: 'POST' }
      );
      setToast(`Synced ${res.syncResult.videosSynced} videos and ${res.syncResult.commentsSynced} comments.`);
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
    <div className="p-6 max-w-7xl mx-auto space-y-6">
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
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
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
            Connect a YouTube channel to start collecting real videos, engagement metrics, and public comments into your Smart Inbox.
          </p>
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            <Plus className="h-4 w-4" />
            Connect YouTube Channel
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
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-full ${acc.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-rose-100 text-rose-700'}`}>
                  {acc.status === 'ACTIVE' ? <CheckCircle2 className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
                  {acc.status}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-slate-100 dark:border-slate-800 text-center">
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {acc.followerCount.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500">Subscribers</div>
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {acc._count?.videos ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-500">Videos</div>
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {acc._count?.conversations ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-500">Comments</div>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {acc.connectionType === 'PUBLIC_TRACKED' ? 'Public Channel' : 'OAuth Authorized'}
                </span>
                <span>
                  {acc.lastSyncedAt ? `Synced ${new Date(acc.lastSyncedAt).toLocaleDateString()}` : 'Not synced'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => void handleSync(acc.id)}
                  disabled={syncingId === acc.id}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingId === acc.id ? 'animate-spin' : ''}`} />
                  {syncingId === acc.id ? 'Syncing...' : 'Sync Now'}
                </button>
                {(acc.status !== 'ACTIVE' || acc.connectionType === 'PUBLIC_TRACKED') && acc.platform === 'YOUTUBE' && (
                  <button
                    onClick={async () => {
                      setError(null);
                      try {
                        const res = await apiFetch<{ url: string }>('/accounts/oauth/google/url');
                        window.location.href = res.url;
                      } catch (err) {
                        setError((err as Error).message);
                      }
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800"
                    title="Reconnect / Authorize with Google OAuth"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                {selectedPlatform ? 'Connect YouTube Channel' : 'Select Social Platform'}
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PLATFORMS.map((p) => {
                  const Icon = p.icon;
                  return (
                    <button
                      key={p.id}
                      disabled={!p.available}
                      onClick={() => setSelectedPlatform(p.id)}
                      className={`p-4 rounded-xl border text-left flex items-center justify-between transition-all ${
                        p.available
                          ? 'border-slate-200 dark:border-slate-700 hover:border-indigo-500 cursor-pointer'
                          : 'border-slate-100 dark:border-slate-800 opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`p-2 rounded-lg ${p.color}`}>
                          <Icon className="h-5 w-5" />
                        </div>
                        <div>
                          <div className="text-sm font-medium text-slate-900 dark:text-white">{p.name}</div>
                          <div className="text-xs text-slate-500">
                            {p.available ? 'Ready (Stage 1)' : 'Coming Soon'}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <form onSubmit={handleAddYouTube} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    YouTube Channel URL, @handle, or Channel ID
                  </label>
                  <input
                    type="text"
                    required
                    value={channelInput}
                    onChange={(e) => setChannelInput(e.target.value)}
                    placeholder="e.g. @GoogleDevelopers or https://youtube.com/@mkbhd"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <p className="text-xs text-slate-500 mt-1.5">
                    Connects in <strong>Public Channel Tracking</strong> mode using YouTube Data API v3.
                    OAuth 2.0 for publishing &amp; external replies is available in Stage 2.
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2">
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
                    className="px-3.5 py-2 text-xs font-medium rounded-lg border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                  >
                    Connect with Google OAuth
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedPlatform(null)}
                      className="px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={adding}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
                    >
                      {adding ? 'Connecting & Syncing...' : 'Connect Channel'}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
