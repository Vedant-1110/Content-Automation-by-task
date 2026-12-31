import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Eye, ThumbsUp, MessageSquare, ExternalLink, Flame } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { APP_NAME } from '../../lib/brand';
import { TrendingReelsPanel } from './TrendingReelsPanel';
import { TrendingFacebookVideosPanel } from './TrendingFacebookVideosPanel';
import { TrendingFeedPanel } from './TrendingFeedPanel';
import { ScoutingLoader } from '../../components/ui/ScoutingLoader';
import { VideoAnalyticsHoverCard } from '../../components/ui/VideoAnalyticsHoverCard';
import { PageHeader, Tabs } from '../../components/ui';
import { NicheSelector, type NicheProfileSummary } from '../../components/ui/NicheSelector';

interface GoogleTrendTopic {
  query: string;
  searchVolume?: number;
  increasePercentage?: number;
  categories?: string[];
  trendBreakdown?: string[];
  serpapiLink?: string;
}

interface TrendVideo {
  id: string;
  title: string;
  channelTitle: string;
  publishedAt: string;
  thumbnailUrl: string | null;
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  duration: string | null;
  engagementRate: number | null;
  viewsPerDay: number | null;
  trendScore: number;
  url: string;
}

export function TrendDiscoveryPage({ youtubeAutomation = false }: { youtubeAutomation?: boolean }) {
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState('feed');
  const [regionCode, setRegionCode] = useState('WW');
  const [period, setPeriod] = useState('7d');
  const [format, setFormat] = useState('all');
  const [sortBy, setSortBy] = useState<'both' | 'views' | 'likes'>('both');
  const [velocityNote, setVelocityNote] = useState('');
  const navigate = useNavigate();
  const [items, setItems] = useState<TrendVideo[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasLoadedYouTube, setHasLoadedYouTube] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleTrends, setGoogleTrends] = useState<GoogleTrendTopic[]>([]);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [hasLoadedGoogle, setHasLoadedGoogle] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [googleGeo, setGoogleGeo] = useState('WW');
  const [googleCategory, setGoogleCategory] = useState('all');
  const [googleDateRange, setGoogleDateRange] = useState<'24h' | '7d' | '30d' | '90d' | '12m'>('30d');
  const [googleSearchType, setGoogleSearchType] = useState<'web' | 'news' | 'youtube'>('web');
  const [googleQuery, setGoogleQuery] = useState('');
  const [googleLastUpdated, setGoogleLastUpdated] = useState<string | null>(null);
  const [googleSource, setGoogleSource] = useState<string | null>(null);
  const [keywordResults, setKeywordResults] = useState<{
    query: string;
    geo?: string;
    date?: string;
    interestNote?: string;
    source?: string;
    lastUpdatedAt?: string;
    relatedQueries: Array<{ query: string; value?: string | number; category?: 'rising' | 'top' }>;
    relatedTopics?: Array<{ query: string; type?: string; value?: string | number; category?: 'rising' | 'top' }>;
    interestOverTime: Array<{ date: string; value: number }>;
  } | null>(null);
  const googleAbortRef = useRef<AbortController | null>(null);

  const loadGoogleTrends = async (region = googleGeo, category = googleCategory) => {
    googleAbortRef.current?.abort();
    const controller = new AbortController();
    googleAbortRef.current = controller;
    setGoogleLoading(true);
    setGoogleError(null);
    try {
      const params = new URLSearchParams({ geo: region });
      if (category && category !== 'all') params.set('category', category);
      const data = await apiFetch<{
        trends: GoogleTrendTopic[];
        source?: string;
        lastUpdatedAt?: string;
      }>(`/trends/trending?${params.toString()}`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setGoogleTrends(data.trends || []);
      setGoogleSource(data.source || 'Google Trends');
      setGoogleLastUpdated(data.lastUpdatedAt || new Date().toISOString());
      setHasLoadedGoogle(true);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setGoogleError((err as Error).message);
      setHasLoadedGoogle(true);
    } finally {
      if (!controller.signal.aborted) setGoogleLoading(false);
    }
  };

  const runGoogleKeywordSearch = async (
    qText = googleQuery,
    geoVal = googleGeo,
    dateVal = googleDateRange,
    catVal = googleCategory,
    typeVal = googleSearchType
  ) => {
    const cleanQ = qText.trim();
    if (!cleanQ) {
      setKeywordResults(null);
      return;
    }
    googleAbortRef.current?.abort();
    const controller = new AbortController();
    googleAbortRef.current = controller;
    setGoogleLoading(true);
    setGoogleError(null);
    try {
      const params = new URLSearchParams({
        q: cleanQ,
        geo: geoVal,
        date: dateVal,
        category: catVal,
        gprop: typeVal,
      });
      const data = await apiFetch<NonNullable<typeof keywordResults>>(
        `/trends/search?${params.toString()}`,
        { signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      setGoogleTrends([]);
      setKeywordResults(data);
      setGoogleSource(data.source || 'SerpAPI · Google Trends');
      setGoogleLastUpdated(data.lastUpdatedAt || new Date().toISOString());
      setHasLoadedGoogle(true);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setGoogleError((err as Error).message);
    } finally {
      if (!controller.signal.aborted) setGoogleLoading(false);
    }
  };

  const handleGoogleKeywordSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await runGoogleKeywordSearch();
  };

  const loadTrends = async (q = query, region = regionCode, nextSort = sortBy) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ regionCode: region, period, format, sortBy: nextSort });
      if (q.trim()) params.set('q', q.trim());
      const data = await apiFetch<{ items: TrendVideo[]; velocityNote?: string }>(`/workspace/trends/youtube?${params.toString()}`);
      if (!Array.isArray(data.items)) throw new Error('The YouTube API returned an unexpected response. Please retry.');
      setItems(data.items);
      if (data.items.some(v => !Number.isFinite(v.engagementRate) || !Number.isFinite(v.trendScore))) {
        setError(`Ranking is unavailable. Check that the updated ${APP_NAME} backend is running on port 4000.`);
      }
      setVelocityNote(data.velocityNote || '');
      setHasLoadedYouTube(true);
    } catch (err) {
      setError((err as Error).message);
      setHasLoadedYouTube(true);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void loadTrends(query, regionCode);
  };

  const [activeNiche, setActiveNiche] = useState<NicheProfileSummary | null>(null);

  useEffect(() => {
    const loadActiveNiche = () => {
      void apiFetch<{ profiles: NicheProfileSummary[]; activeProfileId: string | null }>(
        '/niche-brief/profiles'
      )
        .then((res) => {
          const found =
            (res.profiles || []).find((p) => p.isActiveProfile) || res.profiles?.[0] || null;
          setActiveNiche(found);
        })
        .catch(() => {});
    };
    loadActiveNiche();
    window.addEventListener('rewamp:niche-changed', loadActiveNiche);
    return () => window.removeEventListener('rewamp:niche-changed', loadActiveNiche);
  }, []);

  return (
    <div className="qs-trends space-y-5">
      <PageHeader
        title={youtubeAutomation ? 'YouTube Content Automation' : 'Discover Ideas'}
        subtitle={
          youtubeAutomation
            ? 'Find top-performing reference videos, generate original content, then continue to Script Studio.'
            : 'Explore trending topics and high-performing posts across platforms, then send any idea straight into the Composer.'
        }
        action={<NicheSelector onNicheChange={(p) => setActiveNiche(p)} />}
      />

      {activeNiche && activeNiche.pillars?.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-[var(--qs-text-secondary)]">
            {activeNiche.profileName || activeNiche.category} Pillars:
          </span>
          {[...activeNiche.pillars]
            .sort((a, b) => (b.targetSharePercent || 0) - (a.targetSharePercent || 0))
            .map((pl, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  if (activeTab === 'google') {
                    setGoogleQuery(pl.name);
                    void runGoogleKeywordSearch(pl.name, googleGeo, googleDateRange, googleCategory, googleSearchType);
                  } else {
                    setQuery(pl.name);
                    setActiveTab('youtube');
                    void loadTrends(pl.name, regionCode);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-[var(--qs-radius-chip)] border border-black/15 dark:border-white/15 bg-[var(--qs-surface)] px-2.5 py-1 font-medium hover:bg-[var(--qs-raised)] transition-colors"
                title={pl.description || `Search "${pl.name}"`}
              >
                <span>{pl.name}</span>
                <span className="text-[var(--qs-accent)] font-semibold">{pl.targetSharePercent}%</span>
              </button>
            ))}
        </div>
      )}

      {!youtubeAutomation && (
        <Tabs
          activeId={activeTab}
          onChange={setActiveTab}
          items={[
            { id: 'feed', label: 'Unified Feed' },
            { id: 'youtube', label: 'YouTube' },
            { id: 'instagram', label: 'Instagram Reels' },
            { id: 'facebook', label: 'Facebook Videos' },
            { id: 'google', label: 'Google Trends' },
          ]}
        />
      )}

      {!youtubeAutomation && activeTab === 'feed' && <TrendingFeedPanel />}
      {!youtubeAutomation && activeTab === 'instagram' && <TrendingReelsPanel />}
      {!youtubeAutomation && activeTab === 'facebook' && <TrendingFacebookVideosPanel />}

      {(youtubeAutomation || activeTab === 'youtube') && (
        <>

      <form onSubmit={handleSearch} className="flex flex-wrap gap-2.5 sm:gap-3">
        <div className="relative w-full sm:flex-1 sm:min-w-[220px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search YouTube topics, niches, or keywords..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
          />
        </div>
        <select
          value={regionCode}
          onChange={(e) => {
            setRegionCode(e.target.value);
            if (hasLoadedYouTube) void loadTrends(query, e.target.value);
          }}
          className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
        >
          <option value="WW">Worldwide</option>
          <option value="US">United States (US)</option>
          <option value="IN">India (IN)</option>
          <option value="GB">United Kingdom (GB)</option>
          <option value="CA">Canada (CA)</option>
          <option value="AU">Australia (AU)</option>
        </select>
        <select value={period} onChange={(e) => setPeriod(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
          <option value="24h">Last 24 hours</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="90d">Last 90 days</option>
        </select>
        <select value={format} onChange={(e) => setFormat(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
          <option value="all">All videos</option><option value="shorts">Shorts candidates</option><option value="long">Long-form videos</option>
        </select>
        <select
          aria-label="Sort YouTube trends"
          value={sortBy}
          onChange={(e) => {
            const next = e.target.value as 'both' | 'views' | 'likes';
            setSortBy(next);
            if (hasLoadedYouTube) void loadTrends(query, regionCode, next);
          }}
          className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
        >
          <option value="both">Most Viewed &amp; Liked</option>
          <option value="views">Most Viewed</option>
          <option value="likes">Most Liked</option>
        </select>
        <button
          type="submit"
          disabled={loading}
          className="h-10 px-4 text-sm font-semibold rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)] bg-[var(--qs-accent)] hover:bg-[var(--qs-accent-hover)] text-[var(--qs-accent-fg)] disabled:opacity-50"
        >
          {loading ? 'Scouting...' : 'Search Trends'}
        </button>
      </form>
      <p className="text-[11px] text-slate-500">
        {velocityNote ? `${velocityNote} · ` : ''}
        Country filtering combines YouTube <code className="text-[10px]">regionCode</code> with channel country metadata; creators without a public channel country cannot be strictly country-verified.
      </p>
      {!loading && hasLoadedYouTube && !error && items.length === 0 && (
        <p role="status" className="text-sm text-slate-500">
          No videos found. Try a broader topic or a longer date range.
        </p>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <ScoutingLoader
            active={loading}
            accent="indigo"
            title={query.trim() ? `Scouting YouTube trends for "${query.trim()}"` : `Scouting trending YouTube videos in ${regionCode}`}
            stages={[
              'Querying YouTube Data API v3...',
              'Calculating view velocity & engagement ratios...',
              'Ranking top video opportunities...',
            ]}
          />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-64 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        </div>
      ) : !hasLoadedYouTube ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center space-y-2">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Ready to discover YouTube trends
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Enter a topic/keyword above (or leave blank for popular videos in {regionCode}) and click <strong>Search Trends</strong>.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((v, index) => (
            <VideoAnalyticsHoverCard key={v.id} data={v}>
            <div
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col h-full"
            >
              {v.thumbnailUrl && (
                <img src={v.thumbnailUrl} alt={v.title} className="w-full h-44 object-cover" />
              )}
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-start gap-2"><span className="text-xs font-bold text-indigo-600">#{index + 1}</span><h3 className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-2">
                    {v.title}
                  </h3></div>
                  <p className="text-xs text-slate-500 mt-1">{v.channelTitle}</p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1" title={typeof v.viewCount === 'number' ? 'Public views' : 'Views unavailable'}>
                      <Eye className="h-3.5 w-3.5" /> {typeof v.viewCount === 'number' ? v.viewCount.toLocaleString() : 'Unavailable'}
                    </span>
                    <span className="inline-flex items-center gap-1" title={typeof v.likeCount === 'number' ? 'Public likes' : 'Likes hidden or unavailable'}>
                      <ThumbsUp className="h-3.5 w-3.5" /> {typeof v.likeCount === 'number' ? v.likeCount.toLocaleString() : 'Unavailable'}
                    </span>
                    <span className="inline-flex items-center gap-1" title={typeof v.commentCount === 'number' ? 'Public comments' : 'Comments disabled or unavailable'}>
                      <MessageSquare className="h-3.5 w-3.5" /> {typeof v.commentCount === 'number' ? v.commentCount.toLocaleString() : 'Unavailable'}
                    </span>
                  </div>
                  <a
                    href={v.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-indigo-600 hover:underline inline-flex items-center gap-0.5"
                  >
                    Watch <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="flex flex-wrap gap-2 items-center justify-between text-xs">
                  {Number.isFinite(v.trendScore) && (
                    <span className="text-emerald-600 font-medium">
                      Trend {v.trendScore}/100 · {typeof v.engagementRate === 'number' && Number.isFinite(v.engagementRate) ? `${v.engagementRate.toFixed(2)}% engagement` : 'Engagement unavailable'}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      navigate('/dashboard/composer', {
                        state: { sourceTitle: v.title || '', section: 'script' },
                      })
                    }
                    className="text-[var(--qs-accent)] hover:underline font-semibold"
                  >
                    Use in Composer →
                  </button>
                </div>
              </div>
            </div>
            </VideoAnalyticsHoverCard>
          ))}
        </div>
      )}

      {/* Google Trends (SerpApi) Section */}
      </>
      )}

      {!youtubeAutomation && activeTab === 'google' && <>
      <div className="pt-6 border-t border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Flame className="h-5 w-5 text-orange-500" />
              Google Trends ({googleGeo})
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Filter Google Trends by country, topic category, or search any niche keyword for rising queries.
            </p>
          </div>
          <button
            type="button"
            disabled={googleLoading}
            onClick={() => void loadGoogleTrends(googleGeo, googleCategory)}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-orange-300 dark:border-orange-700 text-orange-700 dark:text-orange-300 hover:bg-orange-50 dark:hover:bg-orange-950/30 disabled:opacity-50 self-start md:self-auto"
          >
            {googleLoading ? 'Scouting...' : 'Load Google Trends'}
          </button>
        </div>

        <form onSubmit={handleGoogleKeywordSearch} className="flex flex-wrap gap-2.5 sm:gap-3">
          <div className="relative w-full sm:flex-1 sm:min-w-[220px]">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={googleQuery}
              onChange={(e) => {
                setGoogleQuery(e.target.value);
                if (!e.target.value.trim()) setKeywordResults(null);
              }}
              placeholder="Search Google Trends by topic/niche (e.g. AI, fitness, finance)..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
            />
          </div>

          <select
            aria-label="Google Trends Country"
            value={googleGeo}
            onChange={(e) => {
              const nextGeo = e.target.value;
              setGoogleGeo(nextGeo);
              if (googleQuery.trim()) {
                void runGoogleKeywordSearch(googleQuery, nextGeo, googleDateRange, googleCategory, googleSearchType);
              } else {
                setKeywordResults(null);
                void loadGoogleTrends(nextGeo, googleCategory);
              }
            }}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
          >
            <option value="US">United States (US)</option>
            <option value="IN">India (IN)</option>
            <option value="GB">United Kingdom (GB)</option>
            <option value="CA">Canada (CA)</option>
            <option value="AU">Australia (AU)</option>
            <option value="DE">Germany (DE)</option>
            <option value="AE">UAE (AE)</option>
          </select>

          <select
            aria-label="Google Trends Time Range"
            value={googleDateRange}
            onChange={(e) => {
              const nextRange = e.target.value as typeof googleDateRange;
              setGoogleDateRange(nextRange);
              if (googleQuery.trim()) {
                void runGoogleKeywordSearch(googleQuery, googleGeo, nextRange, googleCategory, googleSearchType);
              }
            }}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
          >
            <option value="24h">Past 24 hours</option>
            <option value="7d">Past 7 days</option>
            <option value="30d">Past 30 days</option>
            <option value="90d">Past 90 days</option>
            <option value="12m">Past 12 months</option>
          </select>

          <select
            aria-label="Google Trends Search Type"
            value={googleSearchType}
            onChange={(e) => {
              const nextType = e.target.value as typeof googleSearchType;
              setGoogleSearchType(nextType);
              if (googleQuery.trim()) {
                void runGoogleKeywordSearch(googleQuery, googleGeo, googleDateRange, googleCategory, nextType);
              }
            }}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
          >
            <option value="web">Web Search</option>
            <option value="news">Google News</option>
            <option value="youtube">YouTube Search</option>
          </select>

          <select
            aria-label="Google Trends Category"
            value={googleCategory}
            onChange={(e) => {
              const nextCat = e.target.value;
              setGoogleCategory(nextCat);
              if (googleQuery.trim()) {
                void runGoogleKeywordSearch(googleQuery, googleGeo, googleDateRange, nextCat, googleSearchType);
              } else {
                setKeywordResults(null);
                void loadGoogleTrends(googleGeo, nextCat);
              }
            }}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
          >
            <option value="all">All Topics</option>
            <option value="18">Technology</option>
            <option value="3">Business &amp; Finance</option>
            <option value="4">Entertainment</option>
            <option value="17">Sports</option>
            <option value="7">Health</option>
            <option value="14">Science</option>
            <option value="6">Games</option>
          </select>

          <button
            type="submit"
            disabled={googleLoading}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-orange-600 hover:bg-orange-700 text-white disabled:opacity-50"
          >
            {googleLoading ? 'Scouting...' : 'Search Topic'}
          </button>
        </form>

        {keywordResults && (
          <div className="p-4 rounded-xl border border-orange-200 dark:border-orange-900/50 bg-orange-50/50 dark:bg-orange-950/20 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Related Queries &amp; Topics for &ldquo;{keywordResults.query}&rdquo; ({keywordResults.geo || googleGeo} · {googleDateRange})
                </h3>
                {keywordResults.interestNote && (
                  <p className="text-[11px] text-slate-500 mt-0.5">{keywordResults.interestNote}</p>
                )}
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-500">
                {(googleSource || keywordResults.source) && (
                  <span>{googleSource || keywordResults.source}</span>
                )}
                {(googleLastUpdated || keywordResults.lastUpdatedAt) && (
                  <span>Updated {new Date((googleLastUpdated || keywordResults.lastUpdatedAt)!).toLocaleTimeString()}</span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setGoogleQuery('');
                    setKeywordResults(null);
                  }}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Clear
                </button>
              </div>
            </div>
            {keywordResults.relatedQueries.length === 0 && (!keywordResults.relatedTopics || keywordResults.relatedTopics.length === 0) ? (
              <p className="text-xs text-slate-500">No clean related queries or topics returned for this filter combination. Try a shorter keyword (e.g. &ldquo;ai business&rdquo;) or wider time range.</p>
            ) : (
              <div className="space-y-3">
                {keywordResults.relatedQueries.length > 0 && (() => {
                  const topQueries = keywordResults.relatedQueries.filter((q) => q.category === 'top').slice(0, 6);
                  const risingQueries = keywordResults.relatedQueries.filter((q) => q.category === 'rising').slice(0, 6);
                  const ordered = [...topQueries, ...risingQueries];
                  return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {ordered.map((rq, idx) => (
                      <div
                        key={`q-${idx}`}
                        className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-900 dark:text-white truncate">{rq.query}</p>
                          <p className={`text-[11px] ${rq.category === 'rising' ? 'text-emerald-600 dark:text-emerald-400' : 'text-indigo-600 dark:text-indigo-400'}`}>
                            {rq.category === 'rising' ? 'Rising' : 'Top'}
                            {rq.value !== undefined ? ` · ${String(rq.value)}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              navigate('/dashboard/composer', {
                                state: { sourceTitle: rq.query, section: 'script' },
                              })
                            }
                            className="text-[11px] font-medium text-[var(--qs-accent)] hover:underline"
                          >
                            Use
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setQuery(rq.query);
                              setActiveTab('youtube');
                              void loadTrends(rq.query, regionCode);
                            }}
                            className="text-[11px] font-medium text-indigo-600 hover:underline"
                          >
                            YouTube →
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  );
                })()}
                {keywordResults.relatedTopics && keywordResults.relatedTopics.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Related Topics</p>
                    <div className="flex flex-wrap gap-2">
                      {keywordResults.relatedTopics.slice(0, 10).map((rt, idx) => (
                        <button
                          key={`t-${idx}`}
                          type="button"
                          onClick={() => {
                            setGoogleQuery(rt.query);
                            void runGoogleKeywordSearch(rt.query, googleGeo, googleDateRange, googleCategory, googleSearchType);
                          }}
                          className="text-xs px-2.5 py-1 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-orange-400"
                        >
                          {rt.query} {rt.type ? `(${rt.type})` : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {googleError && (
          <div className="p-4 rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900 text-sm text-amber-700 dark:text-amber-300 flex items-center justify-between gap-3">
            <span>{googleError}</span>
            <button
              type="button"
              onClick={() =>
                googleQuery.trim()
                  ? void runGoogleKeywordSearch()
                  : void loadGoogleTrends(googleGeo, googleCategory)
              }
              className="px-3 py-1 rounded-md border border-amber-400 text-xs font-medium hover:bg-amber-100 dark:hover:bg-amber-900/40 shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {googleLoading ? (
          <div className="space-y-3">
            <ScoutingLoader
              active={googleLoading}
              accent="orange"
              title={`Scouting Google Trends (${googleGeo})`}
              stages={[
                'Connecting to Google Trends feed...',
                'Gathering rising search queries & breakout topics...',
                'Formatting trend breakdown cards...',
              ]}
            />
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-36 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
              ))}
            </div>
          </div>
        ) : !hasLoadedGoogle ? (
          <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center space-y-2">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Google Trends ready
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click <strong>Load Google Trends</strong> or enter a topic above and click <strong>Search Topic</strong>.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {googleTrends.slice(0, 12).map((t, idx) => (
              <div
                key={`${t.query}-${idx}`}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {t.query}
                    </h3>
                    {t.increasePercentage !== undefined && (
                      <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 shrink-0">
                        +{t.increasePercentage}%
                      </span>
                    )}
                  </div>
                  {t.searchVolume !== undefined && (
                    <p className="text-xs text-slate-500 mt-1">
                      Search volume: {t.searchVolume.toLocaleString()}+
                    </p>
                  )}
                  {t.trendBreakdown && t.trendBreakdown.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {t.trendBreakdown.slice(0, 3).map((rel, rIdx) => (
                        <span
                          key={rIdx}
                          className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                        >
                          {rel}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        navigate('/dashboard/composer', {
                          state: { sourceTitle: t.query, section: 'script' },
                        })
                      }
                      className="text-xs font-semibold text-[var(--qs-accent)] hover:underline"
                    >
                      Use in Composer →
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQuery(t.query);
                        setActiveTab('youtube');
                        void loadTrends(t.query, regionCode);
                      }}
                      className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
                    >
                      YouTube
                    </button>
                  </div>
                  {t.serpapiLink && (
                    <a
                      href={t.serpapiLink}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 inline-flex items-center gap-0.5"
                    >
                      Details <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      </>}
    </div>
  );
}
