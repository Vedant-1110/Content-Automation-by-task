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
  const [showFilters, setShowFilters] = useState(false);
  const [ideas, setIdeas] = useState<IdeaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [lastFetched, setLastFetched] = useState<string | null>(null);
  const searchSeqRef = useRef(0);

  useEffect(() => {
    searchSeqRef.current += 1;
    setIdeas([]);
    setLastFetched(null);
    setInfoMessage(null);
    setError(null);
  }, [country, platform, nicheId, nicheName]);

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
        list = (res.items || res.recommendations || []).slice().sort(
          (a, b) => (b.trendScore ?? b.viewCount ?? b.views ?? 0) - (a.trendScore ?? a.viewCount ?? a.views ?? 0)
        );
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

      <div className="flex flex-col sm:flex-row gap-2 items-end">
        <div className="flex-1 w-full">
          <Input
            label="Topic or keyword (optional)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. mutual funds, AI tools, fitness"
          />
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
