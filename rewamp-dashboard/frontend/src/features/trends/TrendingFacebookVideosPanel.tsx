import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';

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
  const [niche, setNiche] = useState('finance');
  const [custom, setCustom] = useState('');
  const [mode, setMode] = useState<'top' | 'recent'>('top');
  const [videos, setVideos] = useState<FacebookVideo[]>([]);
  const [isLive, setIsLive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    apiFetch<{ ok: boolean; isLive: boolean; videos: FacebookVideo[] }>(
      `/facebook/trending-videos?niche=${encodeURIComponent(niche)}&mode=${mode}`,
    )
      .then((data) => {
        if (active) {
          setIsLive(Boolean(data.isLive));
          setVideos(data.videos || []);
        }
      })
      .catch((err) => {
        if (active) setError((err as Error).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [niche, mode]);

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            Top 10 Trending Facebook Videos
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ranked by views, likes, comments, and shares
          </p>
        </div>
        <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
          {loading ? 'LOADING APIFY...' : isLive ? 'LIVE: Apify' : 'APIFY NOT CONFIGURED'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        {NICHES.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setNiche(item)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium capitalize border ${
              niche === item
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
            }`}
          >
            {item}
          </button>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (custom.trim()) setNiche(custom.trim().replace(/^#/, ''));
          }}
          className="flex items-center gap-2 ml-auto"
        >
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as 'top' | 'recent')}
            className="text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg px-2.5 py-1.5"
          >
            <option value="top">Top Videos</option>
            <option value="recent">Recent Videos</option>
          </select>
          <input
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder="Custom #hashtag or FB URL"
            className="text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg px-2.5 py-1.5 w-44"
          />
          <button className="text-xs font-medium bg-slate-900 dark:bg-blue-600 text-white px-3 py-1.5 rounded-lg">
            Go
          </button>
        </form>
      </div>

      {loading && (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Loading Facebook videos for {niche.startsWith('http') ? niche : `#${niche}`}...
        </p>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!loading && !error && !videos.length && (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {isLive
            ? 'No Facebook videos returned for this hashtag or URL.'
            : 'Configure APIFY_API_TOKEN to load live Facebook trend data.'}
        </p>
      )}
      {!loading && !error && videos.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {videos.map((video, index) => (
            <div
              key={video.id}
              className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 flex flex-col gap-2 bg-slate-50/50 dark:bg-slate-800/40"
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
              <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-auto">
                <span>👁️ {fmt(video.viewCount)}</span>
                {video.likeCount > 0 && <span>❤️ {fmt(video.likeCount)}</span>}
                {video.commentCount > 0 && <span>💬 {fmt(video.commentCount)}</span>}
                {video.shareCount > 0 && <span>🔁 {fmt(video.shareCount)}</span>}
                <a
                  href={video.permalink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-auto text-blue-600 hover:underline"
                >
                  Watch ↗
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
