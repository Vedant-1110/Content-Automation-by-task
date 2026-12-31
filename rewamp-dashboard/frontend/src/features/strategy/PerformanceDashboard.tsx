import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, ExternalLink, Info, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { Button, ErrorState, Skeleton, StatusChip } from '../../components/ui';
import { PlatformLogo } from '../content/PlatformBadges';

type ChartTimeRange = '24h' | '7d' | '30d' | '90d' | '12m' | 'custom';

interface TimeSeriesResponse {
  range: ChartTimeRange;
  hourly: boolean;
  hasEnoughHistory: boolean;
  historyNotice: string | null;
  summary: {
    totalViews: number;
    intervalViewsGained: number;
    averageDailyViews: number;
    highestViewedContent: {
      id: string;
      title: string;
      platform: string;
      views: number;
      url?: string | null;
    } | null;
    bestDay: {
      bucket: string;
      intervalViews: number;
      cumulativeViews: number;
    } | null;
    previousPeriodViews: number | null;
    growthPercentage: number | null;
  };
  series: Array<{
    bucket: string;
    label: string;
    cumulativeViews: number;
    intervalViews: number;
    youtubeViews: number;
    instagramViews: number;
    facebookViews: number;
    youtubeInterval: number;
    instagramInterval: number;
    facebookInterval: number;
  }>;
  contentOptions: Array<{
    id: string;
    title: string;
    platform: string;
    accountName: string;
    views: number;
    publishedAt: string | null;
  }>;
  milestones: Array<{
    windowLabel: string;
    views: number;
    likes: number;
    comments: number;
    capturedAt: string | null;
  }>;
}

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
  const [chartRange, setChartRange] = useState<ChartTimeRange>('30d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [selectedContentId, setSelectedContentId] = useState('all');
  const [viewMode, setViewMode] = useState<'interval' | 'cumulative'>('cumulative');
  const [visibleLines, setVisibleLines] = useState({
    total: true,
    youtube: true,
    instagram: true,
    facebook: true,
  });
  const [timeSeries, setTimeSeries] = useState<TimeSeriesResponse | null>(null);
  const [tsLoading, setTsLoading] = useState(false);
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

  const loadTimeSeries = useCallback(
    async (forceRefresh = false) => {
      if (chartRange === 'custom' && (!customStart || !customEnd)) return;
      setTsLoading(true);
      try {
        const params = new URLSearchParams({
          range: chartRange,
          platform,
          accountId,
          contentId: selectedContentId,
          ...(chartRange === 'custom' ? { startDate: customStart, endDate: customEnd } : {}),
        });
        const res = await apiFetch<TimeSeriesResponse>(
          `/workspace/analytics/timeseries?${params.toString()}`,
          forceRefresh ? { skipCache: true } : {}
        );
        setTimeSeries(res);
      } catch {
        // Keep existing UI usable
      } finally {
        setTsLoading(false);
      }
    },
    [chartRange, customStart, customEnd, platform, accountId, selectedContentId]
  );

  useEffect(() => {
    void loadTimeSeries();
  }, [loadTimeSeries]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      await apiFetch('/workspace/analytics/refresh', { method: 'POST' });
      await Promise.all([loadAnalytics({ forceRefresh: true }), loadTimeSeries(true)]);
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
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <select
            aria-label="Filter by platform"
            value={platform}
            onChange={(e) => {
              setPlatform(e.target.value);
              setAccountId('all');
            }}
            className="h-9 flex-1 sm:flex-initial min-w-[130px] rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm"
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
            className="h-9 flex-1 sm:flex-initial min-w-[150px] max-w-full rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm"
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

      {/* Time vs Views Graph (Real AnalyticsSnapshot History) */}
      <section className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--qs-text)]">Time vs Views</h2>
            <p className="text-xs text-[var(--qs-text-secondary)]">
              Track {viewMode === 'interval' ? 'interval views gained' : 'cumulative views'} over time from stored Analytics Snapshots
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <select
              aria-label="Filter chart by content"
              value={selectedContentId}
              onChange={(e) => setSelectedContentId(e.target.value)}
              className="h-8 w-full sm:w-auto sm:max-w-[220px] rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2.5 text-xs"
            >
              <option value="all">All content ({timeSeries?.contentOptions?.length ?? 0})</option>
              {(timeSeries?.contentOptions || []).map((c) => (
                <option key={c.id} value={c.id}>
                  [{c.platform.slice(0, 2)}] {c.title} ({c.views.toLocaleString()})
                </option>
              ))}
            </select>

            <div className="inline-flex flex-wrap rounded-[var(--qs-radius-control)] border border-[var(--qs-divider)] bg-[var(--qs-raised)]/40 p-0.5 text-xs max-w-full">
              {(
                [
                  ['cumulative', 'Cumulative'],
                  ['interval', 'Interval Gained'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewMode(mode)}
                  className={`rounded-[var(--qs-radius-chip)] px-2.5 py-1 font-medium transition-colors ${
                    viewMode === mode
                      ? 'bg-[var(--qs-surface)] text-[var(--qs-accent)] shadow-xs'
                      : 'text-[var(--qs-text-secondary)] hover:text-[var(--qs-text)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="inline-flex flex-wrap rounded-[var(--qs-radius-control)] border border-[var(--qs-divider)] bg-[var(--qs-raised)]/40 p-0.5 text-xs max-w-full">
              {(['24h', '7d', '30d', '90d', '12m', 'custom'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setChartRange(r)}
                  className={`rounded-[var(--qs-radius-chip)] px-2 py-1 font-medium transition-colors ${
                    chartRange === r
                      ? 'bg-[var(--qs-surface)] text-[var(--qs-accent)] shadow-xs'
                      : 'text-[var(--qs-text-secondary)] hover:text-[var(--qs-text)]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        </div>

        {chartRange === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5 text-[var(--qs-text-secondary)]">
              From:
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-8 rounded border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2 text-xs text-[var(--qs-text)]"
              />
            </label>
            <label className="flex items-center gap-1.5 text-[var(--qs-text-secondary)]">
              To:
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-8 rounded border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2 text-xs text-[var(--qs-text)]"
              />
            </label>
          </div>
        )}

        {/* Snapshot Summary Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 text-xs">
          <div className="rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-raised)]/30 p-2.5">
            <p className="text-[11px] text-[var(--qs-text-secondary)]">Total Views (Scope)</p>
            <p className="mt-0.5 text-base font-bold text-[var(--qs-text)]">
              {(timeSeries?.summary.totalViews ?? summary?.views ?? 0).toLocaleString()}
            </p>
          </div>
          <div className="rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-raised)]/30 p-2.5">
            <p className="text-[11px] text-[var(--qs-text-secondary)]">Average Daily Views</p>
            <p className="mt-0.5 text-base font-bold text-[var(--qs-text)]">
              {(timeSeries?.summary.averageDailyViews ?? 0).toLocaleString()}
            </p>
          </div>
          <div className="rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-raised)]/30 p-2.5 min-w-0">
            <p className="text-[11px] text-[var(--qs-text-secondary)]">Highest Viewed Content</p>
            <p className="mt-0.5 text-xs font-semibold text-[var(--qs-text)] truncate">
              {timeSeries?.summary.highestViewedContent
                ? `${timeSeries.summary.highestViewedContent.title} (${timeSeries.summary.highestViewedContent.views.toLocaleString()})`
                : 'No published content yet'}
            </p>
          </div>
          <div className="rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-raised)]/30 p-2.5">
            <p className="text-[11px] text-[var(--qs-text-secondary)]">Best Recorded Day / Period Growth</p>
            <p className="mt-0.5 text-xs font-semibold text-[var(--qs-text)]">
              {timeSeries?.summary.bestDay
                ? `${timeSeries.summary.bestDay.bucket}: +${timeSeries.summary.bestDay.intervalViews.toLocaleString()}`
                : 'Tracking baseline'}
              {timeSeries?.summary.growthPercentage !== null &&
              timeSeries?.summary.growthPercentage !== undefined
                ? ` (${timeSeries.summary.growthPercentage >= 0 ? '+' : ''}${timeSeries.summary.growthPercentage.toFixed(1)}%)`
                : ''}
            </p>
          </div>
        </div>

        {/* Interactive Legend Toggles */}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {(
            [
              ['total', 'Total Views', '#5b3ff9'],
              ['youtube', 'YouTube', '#ef4444'],
              ['instagram', 'Instagram', '#ec4899'],
              ['facebook', 'Facebook', '#3b82f6'],
            ] as const
          ).map(([key, label, color]) => (
            <button
              key={key}
              type="button"
              onClick={() => setVisibleLines((v) => ({ ...v, [key]: !v[key] }))}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 transition-opacity ${
                visibleLines[key]
                  ? 'border-[var(--qs-divider)] opacity-100'
                  : 'border-dashed border-[var(--qs-divider)] opacity-45'
              }`}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {timeSeries?.historyNotice && (
          <div className="flex items-start gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-[var(--qs-text-secondary)]">
            <Info className="h-4 w-4 text-sky-500 shrink-0 mt-0.5" />
            <span>{timeSeries.historyNotice}</span>
          </div>
        )}

        {tsLoading && !timeSeries ? (
          <Skeleton className="h-64 w-full" />
        ) : !timeSeries?.series?.length ? (
          <div className="py-10 text-center space-y-2">
            <p className="text-xs text-[var(--qs-text-secondary)]">
              No analytics snapshots recorded in this range yet. Click Refresh above to capture your first snapshot.
            </p>
          </div>
        ) : (
          <div className="h-56 sm:h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timeSeries.series} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="totalViewsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#5b3ff9" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#5b3ff9" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.2)" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v: number) =>
                    v >= 1_000_000
                      ? `${(v / 1_000_000).toFixed(1)}M`
                      : v >= 1_000
                        ? `${(v / 1_000).toFixed(1)}k`
                        : String(v)
                  }
                />
                <Tooltip
                  formatter={(value) => Number(value || 0).toLocaleString()}
                  labelFormatter={(label) => `Bucket: ${String(label)}`}
                />
                {visibleLines.total && (
                  <Area
                    type="monotone"
                    dataKey={viewMode === 'interval' ? 'intervalViews' : 'cumulativeViews'}
                    name="Total Views"
                    stroke="#5b3ff9"
                    strokeWidth={2.5}
                    fill="url(#totalViewsGrad)"
                    activeDot={{ r: 5 }}
                  />
                )}
                {visibleLines.youtube && (
                  <Area
                    type="monotone"
                    dataKey={viewMode === 'interval' ? 'youtubeInterval' : 'youtubeViews'}
                    name="YouTube"
                    stroke="#ef4444"
                    strokeWidth={1.8}
                    fill="none"
                  />
                )}
                {visibleLines.instagram && (
                  <Area
                    type="monotone"
                    dataKey={viewMode === 'interval' ? 'instagramInterval' : 'instagramViews'}
                    name="Instagram"
                    stroke="#ec4899"
                    strokeWidth={1.8}
                    fill="none"
                  />
                )}
                {visibleLines.facebook && (
                  <Area
                    type="monotone"
                    dataKey={viewMode === 'interval' ? 'facebookInterval' : 'facebookViews'}
                    name="Facebook"
                    stroke="#3b82f6"
                    strokeWidth={1.8}
                    fill="none"
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}

        {selectedContentId !== 'all' && timeSeries?.milestones && timeSeries.milestones.length > 0 && (
          <div className="border-t border-[var(--qs-divider)] pt-3 space-y-2">
            <p className="text-xs font-semibold text-[var(--qs-text)]">Post Timeframe Milestones</p>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {timeSeries.milestones.map((m) => (
                <div
                  key={m.windowLabel}
                  className="rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-raised)]/30 p-2 text-center"
                >
                  <p className="text-[11px] font-semibold text-[var(--qs-accent)]">{m.windowLabel}</p>
                  <p className="text-sm font-bold text-[var(--qs-text)]">{m.views.toLocaleString()}</p>
                  <p className="text-[10px] text-[var(--qs-text-secondary)]">views</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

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
