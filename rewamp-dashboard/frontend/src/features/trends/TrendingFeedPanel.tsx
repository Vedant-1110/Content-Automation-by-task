import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ChevronLeft, ChevronRight, Clock, Database, ExternalLink, RefreshCw, Search } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { VideoAnalyticsHoverCard } from '../../components/ui/VideoAnalyticsHoverCard';

interface StoredTrendItem {
  id: string;
  sourceKey: string;
  sourceName: string;
  externalId: string;
  platform: string;
  kind: string;
  title: string;
  description: string | null;
  url: string;
  thumbnailUrl: string | null;
  authorName: string | null;
  region: string;
  category: string | null;
  hashtags: string[];
  views: number | string;
  likes: number | string;
  comments: number | string;
  shares: number | string;
  trendScore: number;
  confidenceScore: number;
  growthPercent: number;
  classification: 'new' | 'rising' | 'peak' | 'declining';
  lastSeenAt: string;
}

interface FeedResponse {
  ok: boolean;
  available: boolean;
  message?: string;
  isStale: boolean;
  lastUpdatedAt: string | null;
  region: string;
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  items: StoredTrendItem[];
}

const CLASSIFICATION_BADGE: Record<string, string> = {
  new: 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300',
  rising: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  peak: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  declining: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
};

export function TrendingFeedPanel() {
  const navigate = useNavigate();
  const [source, setSource] = useState('all');
  const [region, setRegion] = useState('IN');
  const [category, setCategory] = useState('');
  const [keyword, setKeyword] = useState('');
  const [sort, setSort] = useState<'score' | 'growth' | 'recent'>('score');
  const [page, setPage] = useState(1);
  const limit = 9;

  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feed, setFeed] = useState<FeedResponse | null>(null);

  const loadFeed = useCallback(async (targetPage = page, skipCache = false) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        region,
        sort,
        page: String(targetPage),
        limit: String(limit),
      });
      if (source !== 'all') params.set('source', source);
      if (category.trim()) params.set('category', category.trim());
      if (keyword.trim()) params.set('keyword', keyword.trim());

      const res = await apiFetch<FeedResponse>(
        `/trends/feed?${params.toString()}`,
        skipCache ? { skipCache: true } : {}
      );
      setFeed(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [category, keyword, limit, page, region, source, sort]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      await apiFetch('/trends/refresh', { method: 'POST', timeoutMs: 120000 });
      setPage(1);
      await loadFeed(1, true);
    } catch (err) {
      setError((err as Error).message || 'Could not refresh trending feed.');
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadFeed(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, source, region, sort]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    void loadFeed(1, true);
  };

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm mb-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Database className="h-5 w-5 text-indigo-600" />
            Unified Trending Feed
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cross-platform trends ingested into <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800">trending_db</code> (YouTube, Google Trends, Instagram, Facebook)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Clock className="h-3.5 w-3.5" />
            Last updated:{' '}
            {feed?.lastUpdatedAt
              ? new Date(feed.lastUpdatedAt).toLocaleString()
              : 'Not ingested yet'}
          </span>
          <button
            type="button"
            onClick={() => void handleManualRefresh()}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading || refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {feed && !feed.available && (
        <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{feed.message || 'Trending database is not configured yet. Live panels below remain available.'}</span>
        </div>
      )}

      {feed?.available && feed.isStale && (
        <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            {feed.total === 0
              ? 'No ingested trends found for this filter yet. Run the ingestion worker (`npm run trending:ingest`) to populate trending_db.'
              : 'Stored trend data is stale. Check the ingestion worker or source health.'}
          </span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Filters */}
      <form onSubmit={handleSearchSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
        <select
          value={source}
          onChange={(e) => {
            setSource(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
        >
          <option value="all">All Sources</option>
          <option value="youtube">YouTube</option>
          <option value="google_trends">Google Trends</option>
          <option value="instagram">Instagram</option>
          <option value="facebook">Facebook</option>
        </select>

        <select
          value={region}
          onChange={(e) => {
            setRegion(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
        >
          <option value="IN">India (IN)</option>
          <option value="US">United States (US)</option>
          <option value="GB">United Kingdom (GB)</option>
        </select>

        <input
          type="text"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="Category / niche..."
          className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
        />

        <input
          type="text"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="Search keyword or #tag..."
          className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
        />

        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as 'score' | 'growth' | 'recent');
            setPage(1);
          }}
          className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
        >
          <option value="score">Sort: Trend Score</option>
          <option value="growth">Sort: Growth %</option>
          <option value="recent">Sort: Most Recent</option>
        </select>

        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
        >
          <Search className="h-3.5 w-3.5" />
          Filter Feed
        </button>
      </form>

      {/* Empty state */}
      {!loading && feed && feed.items.length === 0 && (
        <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
          No trending items matched this filter. Try another category/keyword or click Refresh.
        </div>
      )}

      {/* Grid */}
      {feed && feed.items.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {feed.items.map((item) => (
            <VideoAnalyticsHoverCard
              key={item.id}
              data={{
                id: item.id,
                externalId: item.externalId,
                title: item.title,
                platform: item.platform,
                viewCount: Number(item.views || 0),
                likeCount: Number(item.likes || 0),
                commentCount: Number(item.comments || 0),
                trendScore: item.trendScore,
                growthPercent: item.growthPercent,
                classification: item.classification,
                lastSeenAt: item.lastSeenAt,
              }}
            >
            <div
              className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex flex-col justify-between gap-2.5 h-full"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                    {item.platform} · {item.kind}
                  </span>
                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded-full capitalize ${
                      CLASSIFICATION_BADGE[item.classification] || CLASSIFICATION_BADGE.new
                    }`}
                  >
                    {item.classification}
                  </span>
                </div>
                <div className="text-sm font-medium text-slate-900 dark:text-white line-clamp-2">
                  {item.title}
                </div>
                {item.authorName && (
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {item.authorName}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  Score: <strong className="text-slate-800 dark:text-slate-200">{item.trendScore}</strong>
                  {item.growthPercent !== 0 && ` (${item.growthPercent > 0 ? '+' : ''}${item.growthPercent}%)`}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      navigate('/dashboard/composer', {
                        state: {
                          sourceTitle: item.title || '',
                          sourceUrl: item.url || '',
                          sourcePlatform: item.platform,
                          section: 'script',
                        },
                      })
                    }
                    className="font-semibold text-[var(--qs-accent)] hover:underline"
                  >
                    Use idea →
                  </button>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-indigo-600 hover:underline"
                  >
                    Open <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            </div>
            </VideoAnalyticsHoverCard>
          ))}
        </div>
      )}

      {/* Pagination */}
      {feed && feed.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
          <span>
            Showing page {feed.page} of {feed.totalPages} ({feed.total} items)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={page >= feed.totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
