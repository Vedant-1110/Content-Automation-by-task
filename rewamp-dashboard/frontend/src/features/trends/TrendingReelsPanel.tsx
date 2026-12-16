import { useEffect, useState } from 'react';

type Reel = { id: string; permalink: string; caption?: string; like_count?: number; comments_count?: number; view_count?: number; owner_username?: string; score: number };
const NICHES = ['finance', 'tech', 'fitness', 'marketing', 'travel'];
const fmt = (n = 0) => n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : String(n);

export function TrendingReelsPanel() {
  const [niche, setNiche] = useState('finance');
  const [custom, setCustom] = useState('');
  const [mode, setMode] = useState<'top' | 'recent'>('top');
  const [reels, setReels] = useState<Reel[]>([]);
  const [isLive, setIsLive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    fetch(`/api/instagram/trending-reels?niche=${encodeURIComponent(niche)}&mode=${mode}`, { credentials: 'include' })
      .then(async (response) => { const data = await response.json(); if (!response.ok || !data.ok) throw new Error(data.error || 'Failed to load trending reels'); return data; })
      .then((data) => { if (active) { setIsLive(Boolean(data.isLive)); setReels(data.reels || []); } })
      .catch((err) => { if (active) setError((err as Error).message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [niche, mode]);

  return <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm mb-6">
    <div className="flex flex-wrap items-center justify-between gap-3 mb-4"><div><h2 className="text-lg font-semibold text-slate-900">Top 10 Trending Instagram Reels</h2><p className="text-xs text-slate-500">Ranked by views, likes, and comments</p></div><span className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100 text-slate-600">{isLive ? 'LIVE: Apify' : 'APIFY NOT CONFIGURED'}</span></div>
    <div className="flex flex-wrap items-center gap-2 mb-4">{NICHES.map((item) => <button key={item} type="button" onClick={() => setNiche(item)} className={`px-3 py-1.5 rounded-full text-xs font-medium capitalize border ${niche === item ? 'bg-pink-600 text-white border-pink-600' : 'bg-white text-slate-600 border-slate-200'}`}>{item}</button>)}<form onSubmit={(e) => { e.preventDefault(); if (custom.trim()) setNiche(custom.trim().replace(/^#/, '')); }} className="flex items-center gap-2 ml-auto"><select value={mode} onChange={(e) => setMode(e.target.value as 'top' | 'recent')} className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5"><option value="top">Top Media</option><option value="recent">Recent Media</option></select><input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Custom #hashtag" className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 w-36" /><button className="text-xs font-medium bg-slate-900 text-white px-3 py-1.5 rounded-lg">Go</button></form></div>
    {loading && <p className="text-sm text-slate-500">Loading reels for #{niche}...</p>}{error && <p className="text-sm text-red-600">{error}</p>}{!loading && !error && !reels.length && <p className="text-sm text-slate-500">Configure APIFY_API_TOKEN to load live Instagram trend data.</p>}
    {!loading && !error && reels.length > 0 && <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">{reels.map((reel, index) => <div key={reel.id} className="border border-slate-200 rounded-lg p-3.5 flex flex-col gap-2 bg-slate-50/50"><div className="flex items-center justify-between"><span className="text-sm font-bold text-pink-600">#{index + 1} {reel.owner_username && <span className="text-xs font-normal text-slate-500">@{reel.owner_username}</span>}</span><span className="text-xs text-slate-500">Score: {fmt(reel.score)}</span></div><p className="text-xs text-slate-700 line-clamp-3">{reel.caption || 'No caption'}</p><div className="flex items-center gap-3 text-xs text-slate-500 mt-auto"><span>👁️ {fmt(reel.view_count)}</span><span>❤️ {fmt(reel.like_count)}</span><span>💬 {fmt(reel.comments_count)}</span><a href={reel.permalink} target="_blank" rel="noopener noreferrer" className="ml-auto text-pink-600 hover:underline">Watch ↗</a></div></div>)}</div>}
  </section>;
}
