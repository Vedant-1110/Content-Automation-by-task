import { useCallback, useState } from 'react';
import {
  ArrowRight,
  Check,
  ExternalLink,
  Eye,
  Heart,
  LayoutGrid,
  List,
  MessageSquare,
  Plus,
  Search,
  Share2,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { ScoutingLoader } from '../../components/ui/ScoutingLoader';

export type FacebookVideoRef = {
  id: string;
  title: string;
  caption: string;
  ownerUsername?: string;
  thumbnailUrl: string;
  permalink: string;
  mediaType: string;
  publishedAt: string;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  engagementRate: number;
  trendScore: number;
};

const NICHES = [
  'finance',
  'tech',
  'fitness',
  'marketing',
  'travel',
  'fashion',
  'food',
  'education',
];

const sorts = {
  trendScore: 'Trend score',
  viewCount: 'Views',
  likeCount: 'Likes',
  commentCount: 'Comments',
  shareCount: 'Shares',
  engagementRate: 'Engagement',
};

const n = (v: number) =>
  Intl.NumberFormat('en', { notation: 'compact' }).format(v);

export function Discover({
  selected,
  onSelectChange,
  onProceed,
}: {
  selected: FacebookVideoRef[];
  onSelectChange: (next: FacebookVideoRef[]) => void;
  onProceed: () => void;
}) {
  const [query, setQuery] = useState('finance');
  const [mode, setMode] = useState<'top' | 'recent'>('top');
  const [format, setFormat] = useState<'videos' | 'all'>('videos');
  const [items, setItems] = useState<FacebookVideoRef[]>([]);
  const [providerInfo, setProviderInfo] = useState<{
    isLive: boolean;
    provider: string;
  } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [list, setList] = useState(false);
  const [sort, setSort] = useState<keyof typeof sorts>('trendScore');
  const [searched, setSearched] = useState(false);
  const [topCreatorsOnly, setTopCreatorsOnly] = useState(false);
  const [creatorFilter, setCreatorFilter] = useState('');

  // Custom Facebook video/reel reference fallback
  const [customTitle, setCustomTitle] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customNotes, setCustomNotes] = useState('');

  const runSearch = useCallback(async (
    searchTerm = query,
    searchMode = mode,
    searchFormat = format,
  ) => {
    const trimmed = searchTerm.trim();
    const isUrl = /^https?:\/\//i.test(trimmed);
    const clean = isUrl ? trimmed : trimmed.replace(/^#/, '') || 'finance';
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        q: clean,
        mode: searchMode,
        format: searchFormat,
      });
      const res = await apiFetch<{
        ok: boolean;
        isLive: boolean;
        provider: string;
        videos: FacebookVideoRef[];
      }>('/facebook/trends?' + params.toString());
      setItems(res.videos || []);
      setProviderInfo({ isLive: res.isLive, provider: res.provider });
      setCreatorFilter('');
      setSearched(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [format, mode, query]);

  function togglePick(video: FacebookVideoRef) {
    const exists = selected.some((s) => s.id === video.id);
    if (exists) {
      onSelectChange(selected.filter((s) => s.id !== video.id));
      return;
    }
    if (selected.length >= 3) {
      setError(
        'You can select up to 3 videos. Remove one to pick another.',
      );
      return;
    }
    setError('');
    onSelectChange([...selected, video]);
  }

  function addCustomRef(e: React.FormEvent) {
    e.preventDefault();
    if (!customTitle.trim() && !customUrl.trim()) return;
    if (selected.length >= 3) {
      setError('Maximum 3 reference videos selected. Remove one first.');
      return;
    }
    const rand =
      typeof globalThis.crypto?.randomUUID === 'function'
        ? globalThis.crypto.randomUUID().slice(0, 8)
        : Math.random().toString(36).slice(2, 10);
    const item: FacebookVideoRef = {
      id: 'fb_custom_' + rand,
      title: customTitle.trim() || 'Custom Facebook Video Reference',
      caption: customNotes.trim() || customTitle.trim() || customUrl.trim(),
      ownerUsername: 'custom_reference',
      thumbnailUrl: '',
      permalink: customUrl.trim() || '#',
      mediaType: 'VIDEO',
      publishedAt: new Date().toISOString(),
      viewCount: 0,
      likeCount: 0,
      commentCount: 0,
      shareCount: 0,
      engagementRate: 0,
      trendScore: 100,
    };
    onSelectChange([...selected, item]);
    setCustomTitle('');
    setCustomUrl('');
    setCustomNotes('');
    setError('');
  }

  const sorted = [...items].sort(
    (a, b) => b[sort] - a[sort] || b.trendScore - a.trendScore,
  );
  const seenCreators = new Set<string>();
  const topCreators = sorted
    .filter((v) => {
      const key = v.ownerUsername || v.id;
      if (!key || seenCreators.has(key)) return false;
      seenCreators.add(key);
      return true;
    })
    .slice(0, 10);

  const visible = (
    !topCreatorsOnly
      ? sorted
      : creatorFilter
        ? sorted.filter((v) => (v.ownerUsername || v.id) === creatorFilter)
        : topCreators
  ).slice(0, 10);

  return (
    <div className="space-y-5">
      {/* Search & Filter Panel */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch();
        }}
        className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="h-4 w-4 text-blue-600 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              aria-label="Search Facebook Videos"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search #hashtag, niche, or paste a Facebook Page URL for Top 10 Videos…"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
          >
            {loading ? 'Searching Apify…' : 'Find Top 10 Videos'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {NICHES.map((niche) => (
            <button
              key={niche}
              type="button"
              onClick={() => {
                setQuery(niche);
                void runSearch(niche, mode, format);
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                query.toLowerCase() === niche
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              #{niche}
            </button>
          ))}

          <div className="flex items-center gap-2 ml-auto">
            <select
              aria-label="Ranking mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as 'top' | 'recent')}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <option value="top">Top Videos</option>
              <option value="recent">Recent Videos</option>
            </select>
            <select
              aria-label="Format"
              value={format}
              onChange={(e) => setFormat(e.target.value as 'videos' | 'all')}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <option value="videos">Videos &amp; Reels</option>
              <option value="all">All Posts &amp; Videos</option>
            </select>
          </div>
        </div>
      </form>

      {/* 1-3 Selected Reference Bar */}
      <section className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Selected References ({selected.length}/3)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pick 1 to 3 top-performing Facebook videos or reels to synthesize
              into your script, or add a custom reference below.
            </p>
          </div>
          <button
            type="button"
            disabled={selected.length < 1}
            onClick={onProceed}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40"
          >
            Generate script from {selected.length || '1–3'} selected
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        {selected.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {selected.map((s, idx) => (
              <span
                key={s.id}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
              >
                <b>#{idx + 1}</b>
                <span>
                  {(s.ownerUsername ? s.ownerUsername + ' · ' : '') +
                    s.title.slice(0, 36)}
                </span>
                <button
                  type="button"
                  aria-label="Remove selection"
                  onClick={() =>
                    onSelectChange(selected.filter((x) => x.id !== s.id))
                  }
                  className="p-0.5 rounded-full hover:bg-blue-200/60 dark:hover:bg-blue-900"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Results Header & Controls */}
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white mr-auto">
          Top 10 Facebook Videos &amp; Reels
        </h2>
        {providerInfo && (
          <span
            className={`text-xs font-medium px-2.5 py-1 rounded-full ${
              providerInfo.isLive
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {providerInfo.isLive
              ? `Live · ${providerInfo.provider}`
              : 'Provider unconfigured (use custom reference below)'}
          </span>
        )}
        <button
          type="button"
          aria-pressed={topCreatorsOnly}
          onClick={() => {
            setTopCreatorsOnly(!topCreatorsOnly);
            setCreatorFilter('');
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border ${
            topCreatorsOnly
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          Top 10 creators
        </button>
        <select
          aria-label="Sort"
          value={sort}
          onChange={(e) => {
            setCreatorFilter('');
            setSort(e.target.value as keyof typeof sorts);
          }}
          className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
        >
          {Object.entries(sorts).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-label="Grid"
          onClick={() => setList(false)}
          className={`p-1.5 rounded-lg border ${
            !list
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
          }`}
        >
          <LayoutGrid className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label="List"
          onClick={() => setList(true)}
          className={`p-1.5 rounded-lg border ${
            list
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
          }`}
        >
          <List className="h-4 w-4" />
        </button>
      </div>

      {loading ? (
        <div className="space-y-4">
          <ScoutingLoader
            active={loading}
            accent="blue"
            title="Scouting Top 10 Facebook Videos"
            stages={[
              'Connecting to Facebook trend scraper...',
              'Fetching video plays, reactions & share velocity...',
              'Ranking top 10 Facebook videos...',
            ]}
          />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse"
              />
            ))}
          </div>
        </div>
      ) : error ? (
        <div
          role="alert"
          className="p-4 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-sm text-rose-700 dark:text-rose-300"
        >
          {error}
        </div>
      ) : !items.length ? (
        <section className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center space-y-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {searched
              ? providerInfo && !providerInfo.isLive
                ? 'Live Facebook Discovery requires APIFY_API_TOKEN'
                : 'No Facebook videos found for this search'
              : 'Discover Top 10 Facebook Videos & Reels'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl mx-auto">
            {searched
              ? 'Configure APIFY_API_TOKEN in backend/.env for live Facebook Apify scraping, switch format to All Posts & Videos, or add 1–3 custom Facebook video references below.'
              : 'Pick a niche, search any #hashtag, or paste a public Facebook Page URL above to discover the top 10 Facebook videos ranked by views, likes, comments, and shares.'}
          </p>
        </section>
      ) : (
        <>
          {topCreatorsOnly && (
            <section className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {topCreators.length} leading creators
              </span>
              <select
                aria-label="Filter by creator"
                value={creatorFilter}
                onChange={(e) => setCreatorFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                <option value="">All ranked creators</option>
                {topCreators.map((v, i) => (
                  <option
                    key={v.ownerUsername || v.id}
                    value={v.ownerUsername || v.id}
                  >
                    #{i + 1} · {v.ownerUsername || 'Facebook Creator'}
                  </option>
                ))}
              </select>
            </section>
          )}

          <div
            className={
              list
                ? 'space-y-3'
                : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'
            }
          >
            {visible.map((v, i) => {
              const isSelected = selected.some((s) => s.id === v.id);
              const selectionIndex = selected.findIndex((s) => s.id === v.id);
              return (
                <section
                  key={v.id}
                  className={`rounded-2xl border bg-white dark:bg-slate-900 overflow-hidden transition-colors ${
                    list ? 'grid grid-cols-1 sm:grid-cols-[240px_1fr]' : 'flex flex-col'
                  } ${
                    isSelected
                      ? 'border-blue-600 ring-2 ring-blue-500/20'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="relative">
                    {v.thumbnailUrl ? (
                      <img
                        className="w-full h-full aspect-video object-cover"
                        alt={v.title}
                        src={v.thumbnailUrl}
                      />
                    ) : (
                      <div
                        className="w-full h-full aspect-video flex items-center justify-center text-white font-semibold text-sm"
                        style={{
                          background:
                            'linear-gradient(135deg,#1877f2,#0a58ca 55%,#1d4ed8)',
                        }}
                      >
                        {v.mediaType || 'VIDEO'} #{i + 1}
                      </div>
                    )}
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-950/75 text-white">
                      #{i + 1}
                    </span>
                    <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-950/75 text-white">
                      {v.mediaType || 'VIDEO'}
                    </span>
                  </div>

                  <div className="p-4 flex-1 flex flex-col gap-2.5">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-2">
                        {v.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {v.ownerUsername ? `${v.ownerUsername} · ` : ''}
                        {new Date(v.publishedAt).toLocaleDateString()}
                      </p>
                    </div>

                    {v.caption && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-3">
                        {v.caption}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Eye className="h-3.5 w-3.5" />
                        {n(v.viewCount)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Heart className="h-3.5 w-3.5" />
                        {n(v.likeCount)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare className="h-3.5 w-3.5" />
                        {n(v.commentCount)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Share2 className="h-3.5 w-3.5" />
                        {n(v.shareCount)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1">
                      <strong
                        className={
                          v.trendScore >= 65
                            ? 'text-emerald-600'
                            : v.trendScore >= 30
                              ? 'text-blue-600'
                              : 'text-amber-600'
                        }
                      >
                        {v.trendScore}/100
                      </strong>
                      <span className="text-slate-500 dark:text-slate-400">
                        {v.engagementRate > 0
                          ? `${v.engagementRate.toFixed(1)}% engagement`
                          : v.viewCount > 0
                            ? 'Ranked by plays'
                            : 'Reference'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 mt-auto border-t border-slate-100 dark:border-slate-800">
                      <a
                        href={v.permalink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                      >
                        Watch Video <ExternalLink className="h-3 w-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => togglePick(v)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg ${
                          isSelected
                            ? 'bg-emerald-600 text-white'
                            : 'bg-blue-600 hover:bg-blue-700 text-white'
                        }`}
                      >
                        {isSelected ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> Selected #
                            {selectionIndex + 1}
                          </>
                        ) : (
                          <>
                            <Plus className="h-3.5 w-3.5" /> Select (1–3)
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}

      {/* Custom Reference Video Input */}
      <form
        onSubmit={addCustomRef}
        className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
      >
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Add Custom Facebook Video / Reel Reference (1–3)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Paste a Facebook Video or Reel URL or describe a competitor post to
            include in your 1–3 references.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Reference hook or topic
            </label>
            <input
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="e.g. 5 AI habits saving creators 10 hours/week"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Facebook Video / Reel URL (optional)
            </label>
            <input
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder="https://www.facebook.com/reel/..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Notes / Why this video works
          </label>
          <input
            value={customNotes}
            onChange={(e) => setCustomNotes(e.target.value)}
            placeholder="Strong 3-second hook, relatable story, high share CTA"
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          />
        </div>

        <div>
          <button
            type="submit"
            disabled={
              selected.length >= 3 || (!customTitle.trim() && !customUrl.trim())
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" /> Add to Selected References (
            {selected.length}/3)
          </button>
        </div>
      </form>
    </div>
  );
}
