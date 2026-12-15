import React, { useEffect, useState } from 'react';

interface TrendingReel {
  id: string;
  permalink: string;
  caption?: string;
  like_count?: number;
  comments_count?: number;
  view_count?: number;
  owner_username?: string;
  score: number;
}

const NICHES = ['finance', 'tech', 'fitness', 'marketing', 'travel'];

function fmt(n = 0) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export const TrendingReelsPanel: React.FC = () => {
  const [niche, setNiche] = useState('finance');
  const [customHashtag, setCustomHashtag] = useState('');
  const [mode, setMode] = useState<'top' | 'recent'>('top');
  const [isLive, setIsLive] = useState(false);
  const [reels, setReels] = useState<TrendingReel[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function loadReels(targetNiche: string, targetMode: 'top' | 'recent') {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(
        `/api/instagram/trending-reels?niche=${encodeURIComponent(targetNiche)}&mode=${targetMode}`,
        { credentials: 'include' }
      );
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to load trending reels');
      setIsLive(Boolean(data.isLive));
      setReels(data.reels || []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReels(niche, mode);
  }, [niche, mode]);

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customHashtag.trim().replace(/^#/, '');
    if (cleaned) {
      setNiche(cleaned);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Top 10 Trending Instagram Reels</h2>
          <p className="text-xs text-slate-500">Ranked by views, likes &amp; comments (Apify Instagram Scraper)</p>
        </div>
        <span
          className={`text-xs font-medium px-2.5 py-1 rounded-full ${
            isLive ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600'
          }`}
        >
          {isLive ? 'LIVE: Apify' : 'DEMO MODE'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        {NICHES.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setNiche(item)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium capitalize border transition ${
              niche === item
                ? 'bg-pink-600 text-white border-pink-600'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            }`}
          >
            {item}
          </button>
        ))}

        <form onSubmit={handleCustomSubmit} className="flex items-center gap-2 ml-auto">
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as 'top' | 'recent')}
            className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-700"
          >
            <option value="top">Top Media</option>
            <option value="recent">Recent Media</option>
          </select>
          <input
            type="text"
            value={customHashtag}
            onChange={(e) => setCustomHashtag(e.target.value)}
            placeholder="Custom #hashtag"
            className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 w-36"
          />
          <button
            type="submit"
            className="text-xs font-medium bg-slate-900 text-white px-3 py-1.5 rounded-lg hover:bg-slate-800"
          >
            Go
          </button>
        </form>
      </div>

      {loading && <p className="text-sm text-slate-500">Loading top 10 reels for #{niche}...</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {!loading && !error && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {reels.map((reel, idx) => (
            <div key={reel.id} className="border border-slate-200 rounded-lg p-3.5 flex flex-col gap-2 bg-slate-50/50">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-pink-600">
                  #{idx + 1}{' '}
                  {reel.owner_username ? (
                    <span className="text-xs font-normal text-slate-500">@{reel.owner_username}</span>
                  ) : null}
                </span>
                <span className="text-xs text-slate-500 bg-white px-2 py-0.5 rounded border border-slate-200">
                  Score: {fmt(reel.score)}
                </span>
              </div>
              <p className="text-xs text-slate-700 line-clamp-3">{reel.caption || 'No caption'}</p>
              <div className="flex items-center gap-3 text-xs text-slate-500 mt-auto pt-1">
                <span>👁️ {fmt(reel.view_count)}</span>
                <span>❤️ {fmt(reel.like_count)}</span>
                <span>💬 {fmt(reel.comments_count)}</span>
                <a
                  href={reel.permalink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-auto text-pink-600 hover:underline font-medium"
                >
                  Watch ↗
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};