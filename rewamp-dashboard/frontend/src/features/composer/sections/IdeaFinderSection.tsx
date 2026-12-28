import { useEffect, useRef, useState } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { Button, EmptyState, ErrorState, Input, Skeleton, StatusChip } from '../../../components/ui';
import { VideoAnalyticsHoverCard } from '../../../components/ui/VideoAnalyticsHoverCard';

interface IdeaItem {
  id: string;
  title: string;
  platform: string;
  reason?: string;
  url?: string;
  views?: number;
  viewCount?: number;
  likes?: number;
  likeCount?: number;
  comments?: number;
  commentCount?: number;
  engagementRate?: number;
  trendScore?: number;
  viewsPerDay?: number;
  publishedAt?: string | null;
}

export function IdeaFinderSection({
  nicheId,
  nicheName,
  onUseIdea,
}: {
  nicheId?: string;
  nicheName: string;
  onUseIdea: (topic: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState('IN');
  const [platform, setPlatform] = useState('all');
  const [sortBy, setSortBy] = useState<
    'best_performing' | 'most_viewed' | 'most_recent' | 'highest_engagement' | 'views_per_day'
  >('best_performing');
  const [showFilters, setShowFilters] = useState(false);
  const [ideas, setIdeas] = useState<IdeaItem[]>([]);
  const [pillars, setPillars] = useState<Array<{ name: string; targetSharePercent: number }>>([]);
  const [pillarsLoaded, setPillarsLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [lastFetched, setLastFetched] = useState<string | null>(null);
  const searchSeqRef = useRef(0);
  const pillarSeqRef = useRef(0);

  useEffect(() => {
    searchSeqRef.current += 1;
    setIdeas([]);
    setLastFetched(null);
    setInfoMessage(null);
    setError(null);
  }, [country, platform, nicheId, nicheName]);

  useEffect(() => {
    const fetchActivePillars = () => {
      const seq = ++pillarSeqRef.current;
      setPillars([]);
      setPillarsLoaded(false);
      void apiFetch<{
        profiles?: Array<{
          id: string;
          profileId?: string;
          profileName?: string;
          category?: string;
          isActiveProfile?: boolean;
          pillars?: Array<{ name: string; targetSharePercent: number }>;
        }>;
      }>('/niche-brief/profiles', { skipCache: true })
        .then((res) => {
          if (seq !== pillarSeqRef.current) return;
          const list = res.profiles || [];
          const normName = (nicheName || '').trim().toLowerCase();
          const hasExplicitNiche = Boolean(nicheId || normName);
          const match =
            (nicheId && list.find((p) => p.profileId === nicheId || p.id === nicheId)) ||
            (normName &&
              list.find(
                (p) =>
                  (p.profileName || '').trim().toLowerCase() === normName ||
                  (p.category || '').trim().toLowerCase() === normName
              )) ||
            (hasExplicitNiche ? undefined : list.find((p) => p.isActiveProfile) || list[0]);
          const sorted = [...(match?.pillars || [])].sort(
            (a, b) => (b.targetSharePercent || 0) - (a.targetSharePercent || 0)
          );
          setPillars(sorted);
          setQuery(sorted[0]?.name || '');
          setPillarsLoaded(true);
        })
        .catch(() => {
          if (seq !== pillarSeqRef.current) return;
          setPillars([]);
          setPillarsLoaded(true);
        });
    };
    fetchActivePillars();
    window.addEventListener('rewamp:niche-changed', fetchActivePillars);
    return () => window.removeEventListener('rewamp:niche-changed', fetchActivePillars);
  }, [nicheId, nicheName]);

  const fetchIdeas = async () => {
    const seq = ++searchSeqRef.current;
    const isRefresh = ideas.length > 0;
    setLoading(true);
    setError(null);
    setInfoMessage(null);
    try {
      const trimmed = query.trim();
      let list: IdeaItem[] = [];
      let fetchedAt = new Date().toLocaleTimeString();
      let msg: string | null = null;

      if (trimmed) {
        const params = new URLSearchParams({
          q: trimmed,
          country,
          platform,
          sortBy,
          ...(nicheId ? { nicheId } : {}),
          ...(nicheName ? { niche: nicheName } : {}),
          ...(isRefresh ? { refresh: '1' } : {}),
        });
        const res = await apiFetch<{ items?: IdeaItem[]; fetchedAt?: string; message?: string }>(
          `/automation/discover/search?${params.toString()}`
        );
        list = res.items || [];
        msg = res.message || null;
        if (res.fetchedAt) fetchedAt = new Date(res.fetchedAt).toLocaleTimeString();
      } else {
        const params = new URLSearchParams({
          country,
          platform,
          sortBy,
          ...(nicheId ? { nicheId } : {}),
          ...(nicheName ? { niche: nicheName } : {}),
          ...(isRefresh ? { refresh: '1' } : {}),
        });
        const res = await apiFetch<{
          items?: IdeaItem[];
          recommendations?: IdeaItem[];
          fetchedAt?: string;
          message?: string;
        }>(`/automation/discover/personalized?${params.toString()}`);
        list = res.items || res.recommendations || [];
        msg = res.message || null;
        if (res.fetchedAt) fetchedAt = new Date(res.fetchedAt).toLocaleTimeString();
      }

      if (seq !== searchSeqRef.current) return;
      setIdeas(list);
      setInfoMessage(msg);
      setLastFetched(fetchedAt);
    } catch (err) {
      if (seq === searchSeqRef.current) {
        setError((err as Error).message || 'Could not load ideas right now.');
      }
    } finally {
      if (seq === searchSeqRef.current) setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-[var(--qs-text)]">Idea finder</h2>
          <p className="text-xs text-[var(--qs-text-secondary)]">
            {lastFetched ? `Last fetched ${lastFetched}` : `Uses your ${nicheName} niche and cached trends.`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          className="rounded-[var(--qs-radius-chip)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] px-2.5 py-1 text-xs text-[var(--qs-text-secondary)] hover:text-[var(--qs-text)]"
        >
          {country} · {platform === 'all' ? 'All platforms' : platform} · Change
        </button>
      </div>

      {country !== 'WW' && (
        <p className="text-[11px] text-[var(--qs-text-secondary)]">
          Country filtering uses YouTube region signals plus public channel country metadata; channels without a public country cannot be strictly verified.
        </p>
      )}

      {showFilters && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-3">
          <div>
            <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">Country</label>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="h-9 w-full rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2 text-sm"
            >
              <option value="IN">India (IN)</option>
              <option value="US">United States (US)</option>
              <option value="GB">United Kingdom (GB)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">Platform</label>
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value)}
              className="h-9 w-full rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2 text-sm"
            >
              <option value="all">All platforms</option>
              <option value="youtube">YouTube</option>
              <option value="instagram">Instagram</option>
              <option value="facebook">Facebook</option>
            </select>
          </div>
        </div>
      )}

      {pillars.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[var(--qs-text-secondary)] font-medium">Weighted pillars:</span>
          {pillars.map((pl, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setQuery(pl.name);
              }}
              className="rounded-[var(--qs-radius-chip)] border border-[var(--qs-divider)]/40 bg-[var(--qs-surface)] px-2.5 py-1 hover:bg-[var(--qs-raised)] transition-colors"
            >
              {pl.name} <strong className="text-[var(--qs-accent)]">{pl.targetSharePercent}%</strong>
            </button>
          ))}
        </div>
      ) : pillarsLoaded ? (
        <p className="text-xs text-[var(--qs-text-secondary)]">
          No content pillars configured for this niche.
        </p>
      ) : null}

      <div className="flex flex-col sm:flex-row gap-2 items-end">
        <div className="flex-1 w-full">
          <Input
            label="Topic or keyword (optional)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. mutual funds, AI tools, fitness"
          />
        </div>
        <div className="w-full sm:w-44">
          <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">Sort by</label>
          <select
            value={sortBy}
            onChange={(e) => {
              const nextSort = e.target.value as typeof sortBy;
              setSortBy(nextSort);
              if (ideas.length > 0) {
                setIdeas((prev) =>
                  prev.slice().sort((a, b) => {
                    if (nextSort === 'most_viewed') return (b.viewCount ?? b.views ?? 0) - (a.viewCount ?? a.views ?? 0);
                    if (nextSort === 'most_recent') {
                      const aMs = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
                      const bMs = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
                      return bMs - aMs;
                    }
                    if (nextSort === 'highest_engagement') return (b.engagementRate ?? 0) - (a.engagementRate ?? 0);
                    if (nextSort === 'views_per_day') return (b.viewsPerDay ?? 0) - (a.viewsPerDay ?? 0);
                    return (b.trendScore ?? 0) - (a.trendScore ?? 0);
                  })
                );
              }
            }}
            className="h-10 w-full rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2 text-xs text-[var(--qs-text)]"
          >
            <option value="best_performing">Best Performing</option>
            <option value="most_viewed">Most Viewed</option>
            <option value="most_recent">Most Recent</option>
            <option value="highest_engagement">Highest Engagement</option>
            <option value="views_per_day">Est. Views / Day</option>
          </select>
        </div>
        <Button
          variant="primary"
          onClick={fetchIdeas}
          loading={loading}
          icon={ideas.length ? <RefreshCw className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
        >
          {ideas.length ? 'Refresh ideas' : 'Find ideas'}
        </Button>
      </div>

      {error && <ErrorState message={error} onRetry={fetchIdeas} />}

      {loading ? (
        <div className="space-y-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : ideas.length === 0 ? (
        <EmptyState
          message={
            infoMessage ||
            (query.trim()
              ? `No relevant trends found for "${query.trim()}" in ${country}. Try a broader keyword or change country.`
              : `No ${country}-specific trends found for ${nicheName || 'your niche'}. Click Find ideas or try a keyword.`)
          }
          action={
            <Button variant="secondary" size="sm" onClick={fetchIdeas}>
              Find ideas
            </Button>
          }
        />
      ) : (
        <ul className="space-y-2">
          {ideas.map((item) => (
            <li key={item.id}>
              <VideoAnalyticsHoverCard
                data={{
                  title: item.title,
                  platform: item.platform,
                  viewCount: item.viewCount ?? item.views,
                  likeCount: item.likeCount ?? item.likes,
                  commentCount: item.commentCount ?? item.comments,
                  engagementRate: item.engagementRate,
                  trendScore: item.trendScore,
                  viewsPerDay: item.viewsPerDay,
                  publishedAt: item.publishedAt,
                }}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] p-3.5">
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex items-center gap-2">
                      <StatusChip label={item.platform || 'Trend'} tone="accent" />
                      {(() => {
                        const videoUrl =
                          item.url ||
                          (item.platform?.toLowerCase() === 'youtube' && item.id
                            ? `https://www.youtube.com/watch?v=${item.id}`
                            : undefined);
                        return videoUrl ? (
                          <a
                            href={videoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sm font-medium text-[var(--qs-text)] hover:text-[var(--qs-accent)] hover:underline truncate"
                          >
                            {item.title}
                          </a>
                        ) : (
                          <p className="text-sm font-medium text-[var(--qs-text)] truncate">{item.title}</p>
                        );
                      })()}
                    </div>
                    {item.reason && (
                      <p className="text-xs text-[var(--qs-text-secondary)]">{item.reason}</p>
                    )}
                  </div>
                  <Button variant="primary" size="sm" onClick={() => onUseIdea(item.title)}>
                    Use this idea
                  </Button>
                </div>
              </VideoAnalyticsHoverCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
