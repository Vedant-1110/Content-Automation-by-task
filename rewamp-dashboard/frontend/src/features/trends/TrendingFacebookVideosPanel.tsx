import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { VideoAnalyticsHoverCard } from '../../components/ui/VideoAnalyticsHoverCard';
import { ScoutingLoader } from '../../components/ui/ScoutingLoader';

type FacebookVideo = {
  id: string;
  permalink: string;
  title: string;
  caption?: string;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  viewCount: number;
  ownerUsername?: string;
  trendScore: number;
};

const NICHES = ['finance', 'tech', 'fitness', 'marketing', 'travel'];
const fmt = (n = 0) =>
  n >= 1_000_000
    ? `${(n / 1_000_000).toFixed(1)}M`
    : n >= 1_000
      ? `${(n / 1_000).toFixed(1)}K`
      : String(n);

export function TrendingFacebookVideosPanel() {
  const navigate = useNavigate();
  const [niche, setNiche] = useState('finance');
  const [custom, setCustom] = useState('');
  const [mode, setMode] = useState<'top' | 'recent'>('top');
  const [videos, setVideos] = useState<FacebookVideo[]>([]);
  const [isLive, setIsLive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState('');

  const fetchVideos = async (targetNiche = niche, targetMode = mode) => {
    const trimmed = targetNiche.trim();
    const isUrl = /^https?:\/\//i.test(trimmed);
    const clean = isUrl ? trimmed : trimmed.replace(/^#/, '') || 'finance';
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{ ok: boolean; isLive: boolean; videos: FacebookVideo[] }>(
        `/facebook/trending-videos?niche=${encodeURIComponent(clean)}&mode=${targetMode}`,
      );
      setIsLive(Boolean(data.isLive));
      setVideos(data.videos || []);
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
            Top 10 Trending Facebook Videos
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ranked by views, likes, comments, and shares
          </p>
        </div>
        <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
          {loading
            ? 'SCOUTING APIFY...'
            : !hasLoaded
              ? 'READY TO SEARCH'
              : isLive
                ? 'LIVE: Apify'
                : 'APIFY NOT CONFIGURED'}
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
              void fetchVideos(item, mode);
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-medium capitalize border transition-colors ${
              niche === item && hasLoaded
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            {item}
          </button>
        ))}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const nextNiche = custom.trim()
              ? /^https?:\/\//i.test(custom.trim())
                ? custom.trim()
                : custom.trim().replace(/^#/, '')
              : niche;
            setNiche(nextNiche);
            void fetchVideos(nextNiche, mode);
          }}
          className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:ml-auto"
        >
          <select
            value={mode}
            onChange={(e) => {
              const nextMode = e.target.value as 'top' | 'recent';
              setMode(nextMode);
              if (hasLoaded) void fetchVideos(niche, nextMode);
            }}
            className="text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg px-2.5 py-1.5"
          >
            <option value="top">Top Videos</option>
            <option value="recent">Recent Videos</option>
          </select>
          <input
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder="Custom #hashtag or FB URL"
            className="text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg px-2.5 py-1.5 flex-1 min-w-[140px] sm:flex-initial sm:w-44"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg disabled:opacity-50"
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
            accent="blue"
            title={`Scouting Top 10 Facebook Videos for ${niche.startsWith('http') ? niche : `#${niche}`}`}
            stages={[
              'Connecting to Facebook trend provider...',
              'Collecting high-share Reels & Videos...',
              'Ranking Top 10 by views, likes, comments & shares...',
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
            No Facebook videos loaded yet. Pick a niche pill or enter a #hashtag / Facebook URL and click <strong>Load Top 10</strong>.
          </p>
        </div>
      )}

      {!loading && hasLoaded && !error && !videos.length && (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {isLive
            ? 'No Facebook videos returned for this hashtag or URL.'
            : 'Configure APIFY_API_TOKEN to load live Facebook trend data.'}
        </p>
      )}

      {!loading && !error && videos.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {videos.map((video, index) => (
            <VideoAnalyticsHoverCard
              key={video.id}
              data={{
                title: video.title || video.caption || `Facebook Video #${index + 1}`,
                platform: 'FACEBOOK',
                viewCount: video.viewCount || 0,
                likeCount: video.likeCount || 0,
                commentCount: video.commentCount || 0,
                trendScore: video.trendScore,
              }}
            >
            <div
              className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 flex flex-col gap-2 bg-slate-50/50 dark:bg-slate-800/40 h-full"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-blue-600 truncate">
                  #{index + 1}{' '}
                  {video.ownerUsername && (
                    <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                      {video.ownerUsername}
                    </span>
                  )}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                  Score: {video.trendScore}/100
                </span>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-3">
                {video.caption || video.title || 'No caption'}
              </p>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-auto pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
                <span>👁️ {fmt(video.viewCount)}</span>
                {video.likeCount > 0 && <span>❤️ {fmt(video.likeCount)}</span>}
                {video.commentCount > 0 && <span>💬 {fmt(video.commentCount)}</span>}
                {video.shareCount > 0 && <span>🔁 {fmt(video.shareCount)}</span>}
                <div className="ml-auto flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      navigate('/dashboard/composer', {
                        state: {
                          sourceTitle: (video.title || video.caption || `Facebook video idea #${index + 1}`).slice(0, 300),
                          sourceUrl: video.permalink || '',
                          sourcePlatform: 'facebook',
                          section: 'script',
                        },
                      })
                    }
                    className="font-semibold text-[var(--qs-accent)] hover:underline"
                  >
                    Use idea →
                  </button>
                  <a
                    href={video.permalink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 hover:underline"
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
