import { useEffect, useRef, useState } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { Button, EmptyState, ErrorState, Skeleton } from '../../../components/ui';
import { VideoAnalyticsHoverCard } from '../../../components/ui/VideoAnalyticsHoverCard';
import { PlatformLogo } from '../../content/PlatformBadges';

function formatCompactViews(n?: number | null): string | null {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}

interface IdeaItem {
  id: string;
  title: string;
  platform: string;
  reason?: string;
  url?: string;
  thumbnailUrl?: string;
  relevanceScore?: number;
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
  duration?: string | null;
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
  const [videoFormat, setVideoFormat] = useState<'all' | 'shorts' | 'long'>('all');
  const [sortBy, setSortBy] = useState<
    'best_performing' | 'most_viewed' | 'most_recent' | 'highest_engagement' | 'views_per_day'
  >('best_performing');
  const [showFilters] = useState(false);
  const [ideas, setIdeas] = useState<IdeaItem[]>([]);
  const [reframingId, setReframingId] = useState<string | null>(null);
  const [reframeError, setReframeError] = useState<{ id: string; message: string } | null>(null);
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
          setQuery('');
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

  const fetchIdeas = async (formatOverride?: 'all' | 'shorts' | 'long') => {
    const seq = ++searchSeqRef.current;
    const isRefresh = ideas.length > 0 && !formatOverride;
    const activeFormat = formatOverride ?? videoFormat;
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
          ...(platform === 'all' || platform === 'youtube' ? { format: activeFormat } : {}),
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
          ...(platform === 'all' || platform === 'youtube' ? { format: activeFormat } : {}),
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
      </div>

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
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--qs-text)]">Weighted Content Pillars</span>
            <span className="text-[var(--qs-text-secondary)]">
              Total: <strong className="font-medium text-[var(--qs-accent)]">{pillars.reduce((s, p) => s + (p.targetSharePercent || 0), 0)}%</strong>
            </span>
          </div>
          <div className="flex flex-wrap gap-x-[6px] gap-y-[4px]">
            {[...pillars]
              .sort((a, b) => (b.targetSharePercent || 0) - (a.targetSharePercent || 0))
              .map((pl, idx) => {
                const isSelected = query.trim().toLowerCase() === pl.name.trim().toLowerCase();
                const pct = Math.max(0, Math.min(100, pl.targetSharePercent || 0));
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setQuery(isSelected ? '' : pl.name)}
                    className={`inline-flex items-center gap-1 px-[6px] py-[3px] rounded text-[12px] leading-[16px] whitespace-nowrap transition-colors ${
                      isSelected
                        ? 'bg-[var(--qs-accent-soft)] text-[var(--qs-accent)] font-medium'
                        : 'bg-transparent text-[var(--qs-text)] hover:bg-[var(--qs-raised)]'
                    }`}
                  >
                    <span>{pl.name}</span>
                    <span className="font-medium text-[var(--qs-accent)]">{pct}%</span>
                  </button>
                );
              })}
          </div>
        </div>
      ) : pillarsLoaded ? (
        <p className="text-xs text-[var(--qs-text-secondary)]">
          No content pillars configured for this niche.
        </p>
      ) : null}

      <div
        className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end ${
          platform === 'all' || platform === 'youtube'
            ? 'lg:grid-cols-[40fr_15fr_25fr_20fr]'
            : 'lg:grid-cols-[55fr_25fr_20fr]'
        }`}
      >
        <div className="sm:col-span-2 lg:col-span-1 min-w-0">
          <label className="block text-xs font-medium text-[var(--qs-text)] mb-1.5 leading-4 whitespace-nowrap">
            Topic or keyword
          </label>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Enter keyword (optional)"
            className="h-[44px] box-border w-full rounded-[8px] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-[14px] text-[var(--qs-text)] placeholder:text-[var(--qs-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--qs-accent)]/30 focus:border-[var(--qs-accent)]"
          />
        </div>
        {(platform === 'all' || platform === 'youtube') && (
          <div className="col-span-1 min-w-0">
            <label className="block text-xs font-medium text-[var(--qs-text)] mb-1.5 leading-4 whitespace-nowrap">
              Video type
            </label>
            <select
              value={videoFormat}
              onChange={(e) => {
                const nextFormat = e.target.value as 'all' | 'shorts' | 'long';
                setVideoFormat(nextFormat);
                if (lastFetched) {
                  setIdeas([]);
                  void fetchIdeas(nextFormat);
                }
              }}
              className="h-[44px] box-border w-full rounded-[8px] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-[14px] text-[var(--qs-text)] focus:outline-none focus:ring-2 focus:ring-[var(--qs-accent)]/30 focus:border-[var(--qs-accent)]"
            >
              <option value="all">All</option>
              <option value="shorts">Reels / Shorts</option>
              <option value="long">Long Videos</option>
            </select>
          </div>
        )}
        <div className="col-span-1 min-w-0">
          <label className="block text-xs font-medium text-[var(--qs-text)] mb-1.5 leading-4 whitespace-nowrap">
            Sort by
          </label>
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
            className="h-[44px] box-border w-full rounded-[8px] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-[14px] text-[var(--qs-text)] focus:outline-none focus:ring-2 focus:ring-[var(--qs-accent)]/30 focus:border-[var(--qs-accent)]"
          >
            <option value="best_performing">Best Performing</option>
            <option value="most_viewed">Most Viewed</option>
            <option value="most_recent">Most Recent</option>
            <option value="highest_engagement">Highest Engagement</option>
            <option value="views_per_day">Est. Views / Day</option>
          </select>
        </div>
        <div className="sm:col-span-2 lg:col-span-1 min-w-0">
          <span className="hidden lg:block text-xs leading-4 mb-1.5 select-none" aria-hidden="true">
            &nbsp;
          </span>
          <Button
            variant="primary"
            onClick={() => void fetchIdeas()}
            loading={loading}
            className="h-[44px] box-border w-full rounded-[8px] text-[14px] px-3 whitespace-nowrap"
            icon={ideas.length ? <RefreshCw className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
          >
            {ideas.length ? 'Refresh ideas' : 'Find ideas'}
          </Button>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={() => void fetchIdeas()} />}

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
        />
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--qs-text)]">Recommended Ideas</span>
            <span className="text-[var(--qs-text-secondary)]">
              {Math.min(10, ideas.length)} {Math.min(10, ideas.length) === 1 ? 'result' : 'results'}
            </span>
          </div>
          <ul className="max-h-[480px] overflow-y-auto pr-1 space-y-1.5">
            {ideas.slice(0, 10).map((item) => {
              const rawViews = item.viewCount ?? item.views;
              const formattedViews = formatCompactViews(rawViews);
              const thumbSrc =
                item.thumbnailUrl ||
                (item.platform?.toLowerCase() === 'youtube' && item.id
                  ? `https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`
                  : undefined);
              const videoUrl =
                item.url ||
                (item.platform?.toLowerCase() === 'youtube' && item.id
                  ? `https://www.youtube.com/watch?v=${item.id}`
                  : undefined);
              return (
                <li key={item.id}>
                  <VideoAnalyticsHoverCard
                    data={{
                      id: item.id,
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
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-2.5 sm:p-2 hover:bg-[var(--qs-raised)]/40 transition-colors">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {thumbSrc ? (
                        <img
                          src={thumbSrc}
                          alt={item.title}
                          className="w-[88px] h-[50px] rounded object-cover shrink-0 bg-black/5"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-[88px] h-[50px] rounded bg-[var(--qs-raised)] shrink-0 flex items-center justify-center text-[10px] text-[var(--qs-text-secondary)]">
                          {item.platform || 'Video'}
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        {videoUrl ? (
                          <a
                            href={videoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={item.title}
                            className="block text-xs font-medium text-[var(--qs-text)] hover:text-[var(--qs-accent)] hover:underline line-clamp-2 leading-snug"
                          >
                            {item.title}
                          </a>
                        ) : (
                          <p
                            title={item.title}
                            className="text-xs font-medium text-[var(--qs-text)] line-clamp-2 leading-snug"
                          >
                            {item.title}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--qs-text-secondary)]">
                          <span className="inline-flex items-center gap-1">
                            <PlatformLogo platform={item.platform || 'YOUTUBE'} className="scale-75" />
                          </span>
                          {formattedViews && (
                            <span title={rawViews?.toLocaleString()}>{formattedViews} views</span>
                          )}
                        </div>
                      </div>
                      </div>
                      <div className="flex flex-col sm:items-end gap-1 shrink-0">
                        <Button
                          variant="primary"
                          size="sm"
                          loading={reframingId === item.id}
                          onClick={async () => {
                            setReframingId(item.id);
                            setReframeError(null);
                            try {
                              const res = await apiFetch<{ topic?: string }>(
                                '/automation/reframe-topic',
                                {
                                  method: 'POST',
                                  body: JSON.stringify({
                                    sourceTitle: item.title,
                                    sourceDescription: item.reason,
                                    platform: item.platform,
                                    nicheId,
                                    nicheName,
                                  }),
                                }
                              );
                              if (!res.topic?.trim()) throw new Error('Empty topic returned.');
                              onUseIdea(res.topic.trim());
                            } catch (err) {
                              setReframeError({
                                id: item.id,
                                message:
                                  (err as Error).message || 'Topic generation failed. Please retry.',
                              });
                            } finally {
                              setReframingId(null);
                            }
                          }}
                        >
                          {reframingId === item.id ? 'Generating...' : 'Use Idea'}
                        </Button>
                        {reframeError?.id === item.id && (
                          <span className="text-[11px] text-rose-600">{reframeError.message}</span>
                        )}
                      </div>
                    </div>
                  </VideoAnalyticsHoverCard>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
