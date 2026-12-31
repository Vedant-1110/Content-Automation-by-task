import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { ScoutingLoader } from '../../components/ui/ScoutingLoader';
import { VideoAnalyticsHoverCard } from '../../components/ui/VideoAnalyticsHoverCard';

type Reel = {
  id: string;
  permalink: string;
  caption?: string;
  like_count?: number;
  comments_count?: number;
  view_count?: number;
  owner_username?: string;
  score: number;
};

const NICHES = ['finance', 'tech', 'fitness', 'marketing', 'travel'];
const fmt = (n = 0) =>
  n >= 1_000_000
    ? `${(n / 1_000_000).toFixed(1)}M`
    : n >= 1_000
      ? `${(n / 1_000).toFixed(1)}K`
      : String(n);

export function TrendingReelsPanel() {
  const navigate = useNavigate();
  const [niche, setNiche] = useState('finance');
  const [custom, setCustom] = useState('');
  const [mode, setMode] = useState<'top' | 'recent'>('top');
  const [reels, setReels] = useState<Reel[]>([]);
  const [provider, setProvider] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState('');

  const fetchReels = async (targetNiche = niche, targetMode = mode) => {
    const clean = targetNiche.trim().replace(/^#/, '') || 'finance';
    setLoading(true);
    setError('');
    try {
      const response = await fetch(
        `/api/instagram/trending-reels?niche=${encodeURIComponent(clean)}&mode=${targetMode}`,
        { credentials: 'include' }
      );
      const data = await response.json();
      if (!response.ok || !data.ok) {
        throw new Error(data.error || 'Failed to load trending reels');
      }
      setProvider(data.provider || (data.isLive ? 'META_GRAPH_API' : 'unconfigured'));
      setReels(data.reels || []);
      setHasLoaded(true);
    } catch (err) {
      setError((err as Error).message);
      setHasLoaded(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm mb-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            Top 10 Trending Instagram Reels
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ranked by views, likes, and comments
          </p>
        </div>
        <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
          {loading
            ? 'SCOUTING REELS...'
            : !hasLoaded
              ? 'READY TO SEARCH'
              : provider === 'META_GRAPH_API'
                ? 'LIVE: Meta Graph API'
                : provider === 'APIFY'
                  ? 'LIVE: Apify'
                  : 'META GRAPH API'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {NICHES.map((item) => (
          <button
            key={item}
            type="button"
            disabled={loading}
            onClick={() => {
              setNiche(item);
              void fetchReels(item, mode);
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-medium capitalize border transition-colors ${
              niche === item && hasLoaded
                ? 'bg-pink-600 text-white border-pink-600'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            {item}
          </button>
        ))}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const nextNiche = custom.trim() ? custom.trim().replace(/^#/, '') : niche;
            setNiche(nextNiche);
            void fetchReels(nextNiche, mode);
          }}
          className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:ml-auto"
        >
          <select
            value={mode}
            onChange={(e) => {
              const nextMode = e.target.value as 'top' | 'recent';
              setMode(nextMode);
              if (hasLoaded) void fetchReels(niche, nextMode);
            }}
            className="text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg px-2.5 py-1.5"
          >
            <option value="top">Top Media</option>
            <option value="recent">Recent Media</option>
          </select>
          <input
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder="Custom #hashtag"
            className="text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg px-2.5 py-1.5 flex-1 min-w-[120px] sm:flex-initial sm:w-36"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 text-xs font-medium bg-pink-600 hover:bg-pink-700 text-white px-3 py-1.5 rounded-lg disabled:opacity-50"
          >
            <Search className="h-3.5 w-3.5" />
            {loading ? 'Scouting...' : 'Load Top 10'}
          </button>
        </form>
      </div>

      {loading && (
        <div className="space-y-3">
          <ScoutingLoader
            active={loading}
            accent="pink"
            title={`Scouting Top 10 Instagram Reels for #${niche}`}
            stages={[
              'Connecting to Instagram trend scraper...',
              'Fetching recent high-velocity Reels...',
              'Scoring views, likes & comments for Top 10...',
            ]}
          />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-32 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        </div>
      )}

      {error && <p className="text-sm text-rose-600">{error}</p>}

      {!loading && !hasLoaded && !error && (
        <div className="p-6 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 text-center space-y-2">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            No Instagram Reels loaded yet. Pick a niche pill or enter a custom #hashtag and click <strong>Load Top 10</strong>.
          </p>
        </div>
      )}

      {!loading && hasLoaded && !error && !reels.length && (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {provider !== 'unconfigured'
            ? 'No Instagram Reels returned for this hashtag.'
            : 'Configure APIFY_API_TOKEN to load live Instagram trend data.'}
        </p>
      )}

      {!loading && !error && reels.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {reels.map((reel, index) => (
            <VideoAnalyticsHoverCard
              key={reel.id}
              data={{
                title: reel.caption || `Instagram Reel #${index + 1}`,
                platform: 'INSTAGRAM',
                viewCount: reel.view_count || 0,
                likeCount: reel.like_count || 0,
                commentCount: reel.comments_count || 0,
                trendScore: reel.score,
              }}
            >
            <div
              className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 flex flex-col gap-2 bg-slate-50/50 dark:bg-slate-800/40 h-full"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-pink-600">
                  #{index + 1}{' '}
                  {reel.owner_username && (
                    <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                      @{reel.owner_username}
                    </span>
                  )}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Score: {fmt(reel.score)}
                </span>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-3">
                {reel.caption || 'No caption'}
              </p>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-auto pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
                <span>👁️ {fmt(reel.view_count)}</span>
                <span>❤️ {fmt(reel.like_count)}</span>
                <span>💬 {fmt(reel.comments_count)}</span>
                <div className="ml-auto flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      navigate('/dashboard/composer', {
                        state: {
                          sourceTitle: (reel.caption || `Instagram Reel inspiration #${index + 1}`).slice(0, 300),
                          sourceUrl: reel.permalink || '',
                          sourcePlatform: 'instagram',
                          section: 'script',
                        },
                      })
                    }
                    className="font-semibold text-[var(--qs-accent)] hover:underline"
                  >
                    Use idea →
                  </button>
                  <a
                    href={reel.permalink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-pink-600 hover:underline"
                  >
                    Watch ↗
                  </a>
                </div>
              </div>
            </div>
            </VideoAnalyticsHoverCard>
          ))}
        </div>
      )}
    </section>
  );
}
