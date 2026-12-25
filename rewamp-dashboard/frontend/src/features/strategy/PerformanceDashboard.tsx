import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ExternalLink, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { Button, ErrorState, Skeleton, StatusChip } from '../../components/ui';
import { PlatformLogo } from '../content/PlatformBadges';

interface ProfileAnalyticsResponse {
  range: { start: string; end: string; days: number };
  accounts: Array<{
    id: string;
    name: string;
    platform: string;
    followerCount: number;
    lastSyncedAt?: string | null;
  }>;
  summary: {
    followers: number;
    views: number;
    likes: number;
    comments: number;
    shares: number | null;
    sharesPartial?: boolean;
    engagementRate: number | null;
    publishedContent: number;
    growthPercentage: number | null;
    netGrowth: number | null;
    startingFollowers: number | null;
  };
  reconnectHints?: Array<{
    accountId: string;
    accountName: string;
    platform: string;
    reason: string;
  }>;
  series: Array<{
    date: string;
    views: number;
    likes: number;
    comments: number;
    followers: number | null;
  }>;
  platformPerformance: Array<{
    platform: string;
    views: number;
    likes: number;
    comments: number;
    content: number;
  }>;
  topContent: Array<{
    id: string;
    title: string;
    platform: string;
    accountName: string;
    thumbnailUrl?: string | null;
    publishedAt?: string | null;
    views: number;
    likes: number;
    comments: number;
    engagementRate: number | null;
    url?: string | null;
  }>;
}

export function PerformanceDashboard() {
  const [platform, setPlatform] = useState('all');
  const [accountId, setAccountId] = useState('all');
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [data, setData] = useState<ProfileAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(
    async (opts?: { forceRefresh?: boolean }) => {
      const isForce = Boolean(opts?.forceRefresh);
      if (isForce) setRefreshing(true);
      else if (!data) setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          days: String(days),
          platform,
          accountId,
          ...(isForce ? { refresh: '1' } : {}),
        });
        const res = await apiFetch<ProfileAnalyticsResponse>(
          `/workspace/analytics/profile?${params.toString()}`,
          isForce ? { skipCache: true } : {}
        );
        setData(res);
      } catch (err) {
        setError((err as Error).message || 'Could not load analytics.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [days, platform, accountId] // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      await apiFetch('/workspace/analytics/refresh', { method: 'POST' });
      await loadAnalytics({ forceRefresh: true });
    } catch (err) {
      setError((err as Error).message || 'Could not refresh analytics.');
      setRefreshing(false);
    }
  };

  const filteredAccounts = useMemo(() => {
    if (!data?.accounts) return [];
    if (platform === 'all') return data.accounts;
    return data.accounts.filter((a) => a.platform.toUpperCase() === platform);
  }, [data?.accounts, platform]);

  const maxViews = useMemo(() => {
    if (!data?.series?.length) return 1;
    return Math.max(1, ...data.series.map((s) => s.views));
  }, [data?.series]);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {Array.from({ length: 5 }).map((_, idx) => (
            <Skeleton key={idx} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const summary = data?.summary;
  const growthPct = summary?.growthPercentage ?? null;
  const netGrowth = summary?.netGrowth ?? null;
  const growthColor =
    growthPct === null
      ? 'text-[var(--qs-text-secondary)]'
      : growthPct > 0
        ? 'text-emerald-600 dark:text-emerald-400'
        : growthPct < 0
          ? 'text-rose-600 dark:text-rose-400'
          : 'text-[var(--qs-text-secondary)]';

  return (
    <div className="space-y-5">
      {/* Filter & Refresh Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by platform"
            value={platform}
            onChange={(e) => {
              setPlatform(e.target.value);
              setAccountId('all');
            }}
            className="h-9 rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm"
          >
            <option value="all">All platforms</option>
            <option value="YOUTUBE">YouTube</option>
            <option value="INSTAGRAM">Instagram</option>
            <option value="FACEBOOK">Facebook</option>
          </select>

          <select
            aria-label="Filter by account"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="h-9 rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm"
          >
            <option value="all">All accounts</option>
            {filteredAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ({acc.platform})
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-[var(--qs-radius-control)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-0.5">
            {([7, 30, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`rounded-[var(--qs-radius-chip)] px-2.5 py-1 text-xs font-medium transition-colors ${
                  days === d
                    ? 'bg-[var(--qs-accent-soft)] text-[var(--qs-accent)] font-semibold'
                    : 'text-[var(--qs-text-secondary)] hover:text-[var(--qs-text)]'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>

        <Button
          variant="secondary"
          size="sm"
          loading={refreshing}
          icon={<RefreshCw className="h-3.5 w-3.5" />}
          onClick={handleRefresh}
        >
          Refresh
        </Button>
      </div>

      {error && <ErrorState message={error} onRetry={() => loadAnalytics({ forceRefresh: true })} />}

      {data?.reconnectHints && data.reconnectHints.length > 0 && (
        <div className="rounded-[var(--qs-radius-panel)] border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2 font-semibold text-amber-700 dark:text-amber-300">
            <span className="flex items-center gap-1.5">
              <AlertCircle className="h-4 w-4 shrink-0" />
              Some platform metrics require updated permissions
            </span>
            <Link
              to="/dashboard/settings?tab=accounts"
              className="underline hover:opacity-80 shrink-0"
            >
              Reconnect accounts
            </Link>
          </div>
          {data.reconnectHints.map((hint) => (
            <p key={hint.accountId} className="text-[var(--qs-text-secondary)]">
              <strong className="text-[var(--qs-text)]">{hint.accountName}</strong> ({hint.platform}):{' '}
              {hint.reason}
            </p>
          ))}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4">
          <p className="text-xs text-[var(--qs-text-secondary)]">Views</p>
          <p className="mt-1 text-2xl font-bold text-[var(--qs-text)]">
            {(summary?.views ?? 0).toLocaleString()}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--qs-text-secondary)]">
            {summary?.publishedContent ?? 0} posts in {days}d
          </p>
        </div>

        <div className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4">
          <p className="text-xs text-[var(--qs-text-secondary)]">Likes</p>
          <p className="mt-1 text-2xl font-bold text-[var(--qs-text)]">
            {(summary?.likes ?? 0).toLocaleString()}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--qs-text-secondary)]">
            {summary?.engagementRate !== null && summary?.engagementRate !== undefined
              ? `${summary.engagementRate.toFixed(2)}% engagement`
              : 'No views yet'}
          </p>
        </div>

        <div className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4">
          <p className="text-xs text-[var(--qs-text-secondary)]">Comments</p>
          <p className="mt-1 text-2xl font-bold text-[var(--qs-text)]">
            {(summary?.comments ?? 0).toLocaleString()}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--qs-text-secondary)]">Last {days} days</p>
        </div>

        <div className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4">
          <div className="flex items-center justify-between gap-1">
            <p className="text-xs text-[var(--qs-text-secondary)]">Shares</p>
            {summary?.sharesPartial && <StatusChip label="Partial" tone="warning" />}
          </div>
          {summary?.shares !== null && summary?.shares !== undefined ? (
            <>
              <p className="mt-1 text-2xl font-bold text-[var(--qs-text)]">
                {summary.shares.toLocaleString()}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--qs-text-secondary)]">
                {summary.sharesPartial ? 'Some platforms unavailable' : `Last ${days} days`}
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 text-sm font-medium text-[var(--qs-text-secondary)]">
                Data unavailable
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--qs-text-secondary)]">
                Connect or grant analytics scope
              </p>
            </>
          )}
        </div>

        <div className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4">
          <p className="text-xs text-[var(--qs-text-secondary)]">Follower Growth</p>
          <div className={`mt-1 flex items-center gap-1.5 text-2xl font-bold ${growthColor}`}>
            {growthPct !== null ? (
              <>
                {growthPct > 0 ? (
                  <TrendingUp className="h-5 w-5" />
                ) : growthPct < 0 ? (
                  <TrendingDown className="h-5 w-5" />
                ) : null}
                <span>
                  {growthPct > 0 ? '+' : ''}
                  {growthPct.toFixed(1)}%
                </span>
              </>
            ) : (
              <span className="text-base font-medium">
                {netGrowth !== null
                  ? `${netGrowth > 0 ? '+' : ''}${netGrowth.toLocaleString()}`
                  : 'Tracking started'}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-[var(--qs-text-secondary)]">
            {netGrowth !== null
              ? `${netGrowth >= 0 ? '+' : ''}${netGrowth.toLocaleString()} net · ${(summary?.followers ?? 0).toLocaleString()} total`
              : `${(summary?.followers ?? 0).toLocaleString()} total followers`}
          </p>
        </div>
      </div>

      {/* Views and Engagement Over Time */}
      <section className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[var(--qs-text)]">
              Views &amp; Engagement Over Time
            </h2>
            <p className="text-xs text-[var(--qs-text-secondary)]">
              Daily performance across the last {days} days
            </p>
          </div>
        </div>

        {!data?.series || data.series.length === 0 ? (
          <p className="py-8 text-center text-xs text-[var(--qs-text-secondary)]">
            No time-series data recorded in this date range yet. Click Refresh to sync connected accounts.
          </p>
        ) : (
          <div className="flex items-end gap-1.5 h-44 pt-4 overflow-x-auto">
            {data.series.map((pt) => {
              const heightPct = Math.max(4, Math.round((pt.views / maxViews) * 100));
              const eng = pt.likes + pt.comments;
              return (
                <div
                  key={pt.date}
                  className="group relative flex-1 min-w-[14px] h-full flex flex-col justify-end items-center"
                >
                  <div
                    style={{ height: `${heightPct}%` }}
                    className="w-full max-w-[28px] rounded-t bg-[var(--qs-accent)]/80 hover:bg-[var(--qs-accent)] transition-colors"
                  />
                  <span className="mt-1 text-[10px] text-[var(--qs-text-secondary)] truncate max-w-full">
                    {pt.date.slice(5)}
                  </span>
                  <div className="pointer-events-none hidden group-hover:block absolute bottom-full mb-1 z-20 w-40 rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-2 text-[11px] shadow-md">
                    <p className="font-semibold text-[var(--qs-text)]">{pt.date}</p>
                    <p className="text-[var(--qs-text-secondary)]">
                      Views: {pt.views.toLocaleString()}
                    </p>
                    <p className="text-[var(--qs-text-secondary)]">
                      Engagement: {eng.toLocaleString()}
                    </p>
                    {pt.followers !== null && (
                      <p className="text-[var(--qs-text-secondary)]">
                        Followers: {pt.followers.toLocaleString()}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Connected Accounts & Top Content */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--qs-text)]">Connected Accounts</h2>
          {!data?.accounts?.length ? (
            <p className="text-xs text-[var(--qs-text-secondary)]">No connected accounts found.</p>
          ) : (
            <div className="divide-y divide-[var(--qs-divider)]">
              {data.accounts.map((acc) => (
                <div key={acc.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PlatformLogo platform={acc.platform} />
                    <span className="font-medium truncate">{acc.name}</span>
                  </div>
                  <span className="text-xs text-[var(--qs-text-secondary)] shrink-0">
                    {acc.followerCount.toLocaleString()} followers
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--qs-text)]">Top Content</h2>
          {!data?.topContent?.length ? (
            <p className="text-xs text-[var(--qs-text-secondary)]">
              No published content in this date range.
            </p>
          ) : (
            <div className="divide-y divide-[var(--qs-divider)]">
              {data.topContent.slice(0, 6).map((item) => (
                <div key={item.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PlatformLogo platform={item.platform} />
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--qs-text)] truncate">{item.title}</p>
                      <p className="text-[var(--qs-text-secondary)]">
                        {item.views.toLocaleString()} views · {item.likes.toLocaleString()} likes
                      </p>
                    </div>
                  </div>
                  {item.url && (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[var(--qs-accent)] hover:opacity-80 shrink-0"
                      aria-label={`Open ${item.title}`}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
