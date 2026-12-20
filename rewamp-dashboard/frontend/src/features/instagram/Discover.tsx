import { useState } from 'react';
import {
  Users,
  Eye,
  Heart,
  MessageSquare,
  Search,
  LayoutGrid,
  List,
  ExternalLink,
  ArrowRight,
  Check,
  Plus,
  X,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';

export type ReelRef = {
  id: string;
  title: string;
  caption: string;
  ownerUsername?: string;
  thumbnailUrl: string;
  videoUrl?: string;
  topComments?: string[];
  permalink: string;
  mediaType: string;
  publishedAt: string;
  viewCount: number;
  likeCount: number;
  commentCount: number;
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
  engagementRate: 'Engagement',
};

const n = (v: number) =>
  Intl.NumberFormat('en', { notation: 'compact' }).format(v);

export function Discover({
  selected,
  onSelectChange,
  onProceed,
  trainedKeywords = [],
}: {
  selected: ReelRef[];
  onSelectChange: (next: ReelRef[]) => void;
  onProceed: () => void;
  trainedKeywords?: string[];
}) {
  const [query, setQuery] = useState('finance');
  const [mode, setMode] = useState<'top' | 'recent'>('top');
  const [format, setFormat] = useState<'all' | 'reels'>('reels');
  const [items, setItems] = useState<ReelRef[]>([]);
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

  // Custom reel / video reference fallback
  const [customTitle, setCustomTitle] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customNotes, setCustomNotes] = useState('');

  async function runSearch(searchTerm = query, searchMode = mode, searchFormat = format) {
    const clean = searchTerm.trim().replace(/^#/, '') || 'finance';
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
        reels: ReelRef[];
      }>('/instagram/trends?' + params.toString());
      setItems(res.reels || []);
      setProviderInfo({ isLive: res.isLive, provider: res.provider });
      setCreatorFilter('');
      setSearched(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function togglePick(reel: ReelRef) {
    const exists = selected.some((s) => s.id === reel.id);
    if (exists) {
      onSelectChange(selected.filter((s) => s.id !== reel.id));
      return;
    }
    if (selected.length >= 3) {
      setError('You can select up to 3 reels/videos. Remove one to pick another.');
      return;
    }
    setError('');
    onSelectChange([...selected, reel]);
  }

  function addCustomRef(e: React.FormEvent) {
    e.preventDefault();
    if (!customTitle.trim() && !customUrl.trim()) return;
    if (selected.length >= 3) {
      setError('Maximum 3 reference reels/videos selected. Remove one first.');
      return;
    }
    const rand =
      typeof globalThis.crypto?.randomUUID === 'function'
        ? globalThis.crypto.randomUUID().slice(0, 8)
        : Math.random().toString(36).slice(2, 10);
    const item: ReelRef = {
      id: 'custom_' + rand,
      title: customTitle.trim() || 'Custom Reel Reference',
      caption: customNotes.trim() || customTitle.trim() || customUrl.trim(),
      ownerUsername: 'custom_reference',
      thumbnailUrl: '',
      permalink: customUrl.trim() || '#',
      mediaType: 'REELS',
      publishedAt: new Date().toISOString(),
      viewCount: 0,
      likeCount: 0,
      commentCount: 0,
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
    .filter((r) => {
      const key = r.ownerUsername || r.id;
      if (!key || seenCreators.has(key)) return false;
      seenCreators.add(key);
      return true;
    })
    .slice(0, 10);

  const visible = (
    !topCreatorsOnly
      ? sorted
      : creatorFilter
        ? sorted.filter((r) => (r.ownerUsername || r.id) === creatorFilter)
        : topCreators
  ).slice(0, 10);

  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch();
        }}
      >
        <section>
          <div className="row">
            <Search className="text-pink-600" />
            <input
              className="search"
              aria-label="Search Instagram Reels"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search #hashtag, niche, or keyword for Top 10 Reels…"
            />
            <button disabled={loading} className="primary">
              Find Top 10 Reels
            </button>
          </div>
          <div className="row">
            {NICHES.map((niche) => (
              <button
                key={niche}
                type="button"
                className={query.toLowerCase() === niche ? 'active' : ''}
                onClick={() => {
                  setQuery(niche);
                  void runSearch(niche, mode, format);
                }}
              >
                #{niche}
              </button>
            ))}
            <select
              aria-label="Ranking mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as 'top' | 'recent')}
            >
              <option value="top">Top Media</option>
              <option value="recent">Recent Media</option>
            </select>
            <select
              aria-label="Format"
              value={format}
              onChange={(e) => setFormat(e.target.value as 'all' | 'reels')}
            >
              <option value="reels">Reels &amp; Videos</option>
              <option value="all">All Posts &amp; Reels</option>
            </select>
          </div>
          {trainedKeywords.length > 0 && (
            <div className="row">
              <small className="inline-flex items-center gap-1">
                <Sparkles className="text-pink-600" />
                Trained search keywords:
              </small>
              {trainedKeywords.slice(0, 8).map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => {
                    const clean = kw.replace(/^#/, '');
                    setQuery(clean);
                    void runSearch(clean, mode, format);
                  }}
                >
                  #{kw.replace(/^#/, '')}
                </button>
              ))}
            </div>
          )}
        </section>
      </form>

      {/* 1-3 Reel Selection Bar */}
      <section>
        <div className="row">
          <div>
            <h3>Selected References ({selected.length}/3)</h3>
            <p>
              Pick 1 to 3 top-performing reels or videos to synthesize into your
              script, or add a custom reference below.
            </p>
          </div>
          <button
            type="button"
            className="primary ml-auto"
            disabled={selected.length < 1}
            onClick={onProceed}
          >
            Generate script from {selected.length || '1–3'} selected
            <ArrowRight />
          </button>
        </div>
        {selected.length > 0 && (
          <div className="row">
            {selected.map((s, idx) => (
              <span key={s.id} className="pill">
                <b>#{idx + 1}</b>
                <span>
                  {(s.ownerUsername ? '@' + s.ownerUsername + ' · ' : '') +
                    s.title.slice(0, 36)}
                </span>
                <button
                  type="button"
                  aria-label="Remove selection"
                  style={{
                    minHeight: 22,
                    padding: '2px 5px',
                    borderRadius: 999,
                  }}
                  onClick={() =>
                    onSelectChange(selected.filter((x) => x.id !== s.id))
                  }
                >
                  <X />
                </button>
              </span>
            ))}
          </div>
        )}
      </section>

      <div className="row">
        <h2>Top 10 Instagram Reels &amp; Videos</h2>
        {providerInfo && (
          <span className="pill">
            {providerInfo.isLive
              ? `Live · ${providerInfo.provider}`
              : 'Provider unconfigured (use custom reference below)'}
          </span>
        )}
        <button
          type="button"
          aria-pressed={topCreatorsOnly}
          className={topCreatorsOnly ? 'active' : ''}
          onClick={() => {
            setTopCreatorsOnly(!topCreatorsOnly);
            setCreatorFilter('');
          }}
        >
          <Users />
          Top 10 creators
        </button>
        <select
          aria-label="Sort"
          value={sort}
          onChange={(e) => {
            setCreatorFilter('');
            setSort(e.target.value as keyof typeof sorts);
          }}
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
          className={!list ? 'active' : ''}
          onClick={() => setList(false)}
        >
          <LayoutGrid />
        </button>
        <button
          type="button"
          aria-label="List"
          className={list ? 'active' : ''}
          onClick={() => setList(true)}
        >
          <List />
        </button>
      </div>

      {loading ? (
        <div className="variants">
          {[1, 2, 3].map((i) => (
            <div key={i} className="skeleton" />
          ))}
        </div>
      ) : error ? (
        <section role="alert">{error}</section>
      ) : !items.length ? (
        <section className="text-center py-8!">
          <h3>
            {searched
              ? providerInfo && !providerInfo.isLive
                ? 'Live Reel Discovery requires APIFY_API_TOKEN or Instagram Hashtag API'
                : 'No Reels found for this hashtag'
              : 'Discover Top 10 Instagram Reels & Videos'}
          </h3>
          <p>
            {searched
              ? 'You can configure APIFY_API_TOKEN in backend/.env for live scraping, or add 1–3 custom Reel references right below to continue immediately.'
              : 'Pick a niche or search any #hashtag above to discover the top 10 Reels ranked by views, likes, and comments.'}
          </p>
        </section>
      ) : (
        <>
          {topCreatorsOnly && (
            <section>
              <div className="row">
                <h3>{topCreators.length} leading creators</h3>
                <select
                  aria-label="Filter by creator"
                  value={creatorFilter}
                  onChange={(e) => setCreatorFilter(e.target.value)}
                >
                  <option value="">All ranked creators</option>
                  {topCreators.map((r, i) => (
                    <option key={r.ownerUsername || r.id} value={r.ownerUsername || r.id}>
                      #{i + 1} · @{r.ownerUsername || 'creator'}
                    </option>
                  ))}
                </select>
              </div>
            </section>
          )}

          <div className={list ? 'stack' : 'variants'}>
            {visible.map((r, i) => {
              const isSelected = selected.some((s) => s.id === r.id);
              const selectionIndex = selected.findIndex((s) => s.id === r.id);
              return (
                <section
                  key={r.id}
                  className={
                    'video ' +
                    (list ? 'split ' : '') +
                    (isSelected ? 'picked' : '')
                  }
                >
                  <div className="relative">
                    {r.thumbnailUrl ? (
                      <img
                        className="w-full aspect-video object-cover rounded-lg"
                        alt=""
                        src={r.thumbnailUrl}
                      />
                    ) : (
                      <div
                        className="w-full aspect-video rounded-lg flex items-center justify-center text-white font-semibold"
                        style={{
                          background:
                            'linear-gradient(135deg,#833ab4,#fd1d1d 55%,#fcb045)',
                        }}
                      >
                        {r.mediaType || 'REEL'} #{i + 1}
                      </div>
                    )}
                    <b className="badge top-2 left-2">#{i + 1}</b>
                    <b className="badge bottom-2 right-2">
                      {r.mediaType || 'REEL'}
                    </b>
                  </div>
                  <div className="stack">
                    <h3>{r.title}</h3>
                    <small>
                      {r.ownerUsername ? '@' + r.ownerUsername + ' · ' : ''}
                      {new Date(r.publishedAt).toLocaleDateString()}
                    </small>
                    {r.caption && (
                      <p className="line-clamp-3">{r.caption}</p>
                    )}
                    <div className="row">
                      <span className="inline-flex items-center gap-1">
                        <Eye />
                        {n(r.viewCount)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Heart />
                        {n(r.likeCount)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare />
                        {n(r.commentCount)}
                      </span>
                    </div>
                    <div className="row">
                      <strong
                        className={
                          r.trendScore >= 65
                            ? 'text-emerald-600'
                            : r.trendScore >= 30
                              ? 'text-pink-600'
                              : 'text-amber-600'
                        }
                      >
                        {r.trendScore}/100
                      </strong>
                      <small>{r.engagementRate.toFixed(1)}% engagement</small>
                    </div>
                    <div className="row">
                      <a href={r.permalink} target="_blank" rel="noreferrer">
                        Watch Reel <ExternalLink />
                      </a>
                      <button
                        type="button"
                        className={isSelected ? 'active' : 'primary'}
                        onClick={() => togglePick(r)}
                      >
                        {isSelected ? (
                          <>
                            <Check /> Selected #{selectionIndex + 1}
                          </>
                        ) : (
                          <>
                            <Plus /> Select (1–3)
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

      {/* Custom Reference Reel/Video Input */}
      <form onSubmit={addCustomRef}>
        <section>
          <h3>Add Custom Reel / Video Reference (1–3)</h3>
          <p>
            Paste an Instagram Reel URL or describe a competitor reel/topic to
            include in your 1–3 references.
          </p>
          <div className="split">
            <label>
              Reference hook or topic
              <input
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="e.g. 3 AI tools saving creators 10 hours/week"
              />
            </label>
            <label>
              Instagram Reel URL (optional)
              <input
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="https://www.instagram.com/reel/..."
              />
            </label>
          </div>
          <label>
            Notes / Why this reel works
            <input
              value={customNotes}
              onChange={(e) => setCustomNotes(e.target.value)}
              placeholder="Fast 2-second hook, bold yellow captions, clear CTA at end"
            />
          </label>
          <div className="row">
            <button
              type="submit"
              disabled={
                selected.length >= 3 ||
                (!customTitle.trim() && !customUrl.trim())
              }
            >
              <Plus /> Add to Selected References ({selected.length}/3)
            </button>
          </div>
        </section>
      </form>
    </>
  );
}
