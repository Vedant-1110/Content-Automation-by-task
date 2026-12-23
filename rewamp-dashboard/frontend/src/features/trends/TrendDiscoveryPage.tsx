import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, TrendingUp, Eye, ThumbsUp, MessageSquare, ExternalLink, Flame } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { TrendingReelsPanel } from './TrendingReelsPanel';
import { TrendingFacebookVideosPanel } from './TrendingFacebookVideosPanel';
import { TrendingFeedPanel } from './TrendingFeedPanel';
import { ScoutingLoader } from '../../components/ui/ScoutingLoader';
import { VideoAnalyticsHoverCard } from '../../components/ui/VideoAnalyticsHoverCard';
import { Button, PageHeader, Tabs } from '../../components/ui';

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
  viewCount: number;
  likeCount: number;
  commentCount: number;
  duration: string | null;
  engagementRate: number;
  viewsPerDay: number;
  trendScore: number;
  url: string;
}

export function TrendDiscoveryPage({ youtubeAutomation = false }: { youtubeAutomation?: boolean }) {
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState('feed');
  const [regionCode, setRegionCode] = useState('IN');
  const [period, setPeriod] = useState('7d');
  const [format, setFormat] = useState('all');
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
  const [googleGeo, setGoogleGeo] = useState('IN');
  const [googleCategory, setGoogleCategory] = useState('all');
  const [googleQuery, setGoogleQuery] = useState('');
  const [keywordResults, setKeywordResults] = useState<{
    query: string;
    relatedQueries: Array<{ query: string; value?: string | number }>;
    interestOverTime: Array<{ date: string; value: number }>;
  } | null>(null);

  const loadGoogleTrends = async (region = googleGeo, category = googleCategory) => {
    setGoogleLoading(true);
    setGoogleError(null);
    try {
      const params = new URLSearchParams({ geo: region });
      if (category && category !== 'all') params.set('category', category);
      const data = await apiFetch<{ trends: GoogleTrendTopic[] }>(`/trends/trending?${params.toString()}`);
      setGoogleTrends(data.trends || []);
      setHasLoadedGoogle(true);
    } catch (err) {
      setGoogleError((err as Error).message);
      setHasLoadedGoogle(true);
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleGoogleKeywordSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleQuery.trim()) {
      setKeywordResults(null);
      return;
    }
    setGoogleLoading(true);
    setGoogleError(null);
    try {
      const params = new URLSearchParams({ q: googleQuery.trim(), geo: googleGeo });
      const data = await apiFetch<{
        query: string;
        relatedQueries: Array<{ query: string; value?: string | number }>;
        interestOverTime: Array<{ date: string; value: number }>;
      }>(`/trends/search?${params.toString()}`);
      setKeywordResults(data);
      setHasLoadedGoogle(true);
    } catch (err) {
      setGoogleError((err as Error).message);
    } finally {
      setGoogleLoading(false);
    }
  };

  const loadTrends = async (q = query, region = regionCode) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ regionCode: region, period, format });
      if (q.trim()) params.set('q', q.trim());
      const data = await apiFetch<{ items: TrendVideo[]; velocityNote?: string }>(`/workspace/trends/youtube?${params.toString()}`);
      if (!Array.isArray(data.items)) throw new Error('The YouTube API returned an unexpected response. Please retry.');
      setItems(data.items);
      if (data.items.some(v => !Number.isFinite(v.engagementRate) || !Number.isFinite(v.trendScore))) {
        setError('Ranking is unavailable. Check that the updated Rewamp backend is running on port 4000.');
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

  return (
    <div className="qs-trends space-y-4">
      <PageHeader
        title={youtubeAutomation ? 'YouTube Content Automation' : 'Discover'}
        subtitle={
          youtubeAutomation
            ? 'Find top-performing reference videos, generate original content, then continue to Script Studio.'
            : 'Find trending videos, reels, and topics across YouTube, Instagram, Facebook, and Google.'
        }
      />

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

      <form onSubmit={handleSearch} className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[240px]">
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
        <button
          type="submit"
          disabled={loading}
          className="h-10 px-4 text-sm font-semibold rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)] bg-[var(--qs-accent)] hover:bg-[var(--qs-accent-hover)] text-[var(--qs-accent-fg)] disabled:opacity-50"
        >
          {loading ? 'Scouting...' : 'Search Trends'}
        </button>
      </form>
      {velocityNote && <p className="text-xs text-slate-500">{velocityNote}</p>}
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
                <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <Eye className="h-3.5 w-3.5" /> {v.viewCount.toLocaleString()}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <ThumbsUp className="h-3.5 w-3.5" /> {v.likeCount.toLocaleString()}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="h-3.5 w-3.5" /> {v.commentCount.toLocaleString()}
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
                  {Number.isFinite(v.trendScore) && Number.isFinite(v.engagementRate) && (
                    <span className="text-emerald-600 font-medium">Trend {v.trendScore}/100 · {v.engagementRate.toFixed(2)}% engagement</span>
                  )}
                  <button onClick={() => navigate(`/dashboard/studio?topic=${encodeURIComponent(v.title || '')}&reference=${encodeURIComponent(v.url)}`)} className="text-indigo-600 hover:underline font-medium">Create similar content</button>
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

        <form onSubmit={handleGoogleKeywordSearch} className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[220px]">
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
            value={googleGeo}
            onChange={(e) => {
              const nextGeo = e.target.value;
              setGoogleGeo(nextGeo);
              setKeywordResults(null);
              if (hasLoadedGoogle) void loadGoogleTrends(nextGeo, googleCategory);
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
            value={googleCategory}
            onChange={(e) => {
              const nextCat = e.target.value;
              setGoogleCategory(nextCat);
              setKeywordResults(null);
              if (hasLoadedGoogle) void loadGoogleTrends(googleGeo, nextCat);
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
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Rising Related Queries for &ldquo;{keywordResults.query}&rdquo; ({googleGeo})
              </h3>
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
            {keywordResults.relatedQueries.length === 0 ? (
              <p className="text-xs text-slate-500">No rising related queries found for this keyword.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {keywordResults.relatedQueries.slice(0, 9).map((rq, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-900 dark:text-white truncate">{rq.query}</p>
                      {rq.value !== undefined && (
                        <p className="text-[11px] text-emerald-600 dark:text-emerald-400">{String(rq.value)}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setQuery(rq.query);
                        void loadTrends(rq.query, googleGeo);
                      }}
                      className="text-[11px] font-medium text-indigo-600 hover:underline shrink-0"
                    >
                      YouTube →
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {googleError && (
          <div className="p-4 rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900 text-sm text-amber-700 dark:text-amber-300">
            {googleError}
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

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setQuery(t.query);
                      void loadTrends(t.query, regionCode);
                    }}
                    className="text-xs font-medium text-indigo-600 hover:underline"
                  >
                    Search on YouTube →
                  </button>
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
