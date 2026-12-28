import { useState } from 'react';
import {
  Users,
  Eye,
  ThumbsUp,
  MessageSquare,
  Search,
  LayoutGrid,
  List,
  ExternalLink,
  ArrowUpRight,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
export type Video = {
  id: string;
  title: string;
  description?: string;
  tags?: string[];
  channelTitle: string;
  channelId?: string;
  avatar?: string;
  publishedAt: string;
  thumbnailUrl: string;
  duration: string;
  url: string;
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  viewsPerDay: number | null;
  engagementRate: number | null;
  trendScore: number;
  missing?: boolean[];
};
const sorts = {
  trendScore: 'Trend score',
  viewCount: 'Views',
  likeCount: 'Likes',
  engagementRate: 'Engagement',
  viewsPerDay: 'Growth estimate',
};
function duration(s: string) {
  const [h, m, t] =
    /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(s || '')?.slice(1) || [];
  return !s
    ? '—'
    : (h ? h + ':' : '') +
        (m || '0').padStart(h ? 2 : 1, '0') +
        ':' +
        (t || '0').padStart(2, '0');
}
const n = (v: number) =>
  Intl.NumberFormat('en', { notation: 'compact' }).format(v);
export function Discover({ choose }: { choose: (v: Video) => void }) {
  const [items, set] = useState<Video[]>([]),
    [error, fail] = useState(''),
    [loading, wait] = useState(false),
    [list, toggle] = useState(false),
    [period, range] = useState('7d'),
    [sort, order] = useState<keyof typeof sorts>('trendScore'),
    [searched, mark] = useState(false),
    [top, filter] = useState(false),
    [channel, focusChannel] = useState('');
  const sorted = [...items].sort(
    (a, b) =>
      Number(b[sort] ?? -1) - Number(a[sort] ?? -1) || b.trendScore - a.trendScore,
  );
  const seen = new Set<string>();
  const leaders = sorted
    .filter((v) => {
      if (!v.channelId || seen.has(v.channelId)) return false;
      seen.add(v.channelId);
      return true;
    })
    .slice(0, 10);
  const visible = !top
    ? sorted.slice(0, 18)
    : channel
      ? sorted.filter((v) => v.channelId === channel)
      : leaders;

  return (
    <>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const params = new URLSearchParams(
            new FormData(e.currentTarget) as unknown as Record<string, string>,
          );
          if (period === 'custom' && params.get('start')! > params.get('end')!)
            return fail('Choose an end date after the start date.');
          wait(true);
          fail('');
          try {
            set(
              (
                await apiFetch<{ items: Video[] }>(
                  '/workspace/trends/youtube?pool=creators&' + params,
                )
              ).items,
            );
            focusChannel('');
            mark(true);
          } catch (e) {
            fail((e as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        <section>
          <div className="row">
            <Search className="text-indigo-500" />
            <input
              className="search"
              aria-label="Search YouTube"
              name="q"
              placeholder="Search a topic, niche or keyword…"
            />
            <button disabled={loading} className="primary">
              Search trends
            </button>
          </div>
          <div className="row">
            <select aria-label="Country" name="regionCode">
              {[
                'US',
                'IN',
                'GB',
                'CA',
                'AU',
                'DE',
                'FR',
                'BR',
                'JP',
                'AE',
                'SG',
              ].map((k) => (
                <option key={k} value={k}>
                  {new Intl.DisplayNames('en', { type: 'region' }).of(k)}
                </option>
              ))}
            </select>
            <select
              aria-label="Date range"
              name="period"
              value={period}
              onChange={(e) => range(e.target.value)}
            >
              {['24h', '7d', '30d', '90d', 'custom'].map((s) => (
                <option key={s} value={s}>
                  {s === 'custom' ? 'Custom dates' : 'Last ' + s}
                </option>
              ))}
            </select>
            {period === 'custom' && (
              <>
                <input aria-label="Start" required type="date" name="start" />
                <input aria-label="End" required type="date" name="end" />
              </>
            )}
            <select aria-label="Format" name="format">
              <option value="all">All formats</option>
              <option value="shorts">Shorts candidates ≤ 3 min</option>
              <option value="long">Long form &gt; 3 min</option>
            </select>
          </div>
        </section>
      </form>
      <div className="row">
        <h2>Discover trends</h2>
        <button
          aria-pressed={top}
          className={top ? 'active' : ''}
          onClick={() => {
            filter(!top);
            focusChannel('');
          }}
        >
          <Users />
          Top 10 creators
        </button>
        <select
          aria-label="Sort"
          value={sort}
          onChange={(e) => {
            focusChannel('');
            order(e.target.value as keyof typeof sorts);
          }}
        >
          {Object.entries(sorts).map(([k, s]) => (
            <option key={k} value={k}>
              {s}
            </option>
          ))}
        </select>
        <button
          aria-label="Grid"
          className={!list ? 'active' : ''}
          onClick={() => toggle(false)}
        >
          <LayoutGrid />
        </button>
        <button
          aria-label="List"
          className={list ? 'active' : ''}
          onClick={() => toggle(true)}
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
        <section className="text-center py-10!">
          <h3>
            {searched
              ? 'No matches in this window'
              : 'Find a reference for your next video'}
          </h3>
          <p>
            {searched
              ? 'Try a broader topic or date range.'
              : 'Search YouTube or leave the topic blank to explore your region.'}
          </p>
        </section>
      ) : (
        <>
          {top && (
            <section>
              <div className="row">
                <h3>
                  {leaders.length} leading{' '}
                  {leaders.length === 1 ? 'creator' : 'creators'}
                </h3>
                <select
                  aria-label="Filter by creator"
                  value={channel}
                  onChange={(e) => focusChannel(e.target.value)}
                >
                  <option value="">All ranked creators</option>
                  {leaders.map((v, i) => (
                    <option key={v.channelId} value={v.channelId}>
                      #{i + 1} · {v.channelTitle}
                    </option>
                  ))}
                </select>
              </div>
              <p>
                Each channel ranks by its strongest video for{' '}
                {sorts[sort].toLowerCase()} in this search (up to 50 videos).
                Select a creator to see their other matches.
              </p>
            </section>
          )}
          <p>
            Scores compare this result set. Growth uses average views per day.
            Hidden metrics count as zero in ranking.
          </p>
          <div className={list ? 'stack' : 'variants'}>
            {visible.map((v, i) => (
              <section key={v.id} className={'video ' + (list ? 'split' : '')}>
                <div className="relative">
                  <img
                    className="w-full aspect-video object-cover rounded-lg"
                    alt=""
                    src={v.thumbnailUrl}
                  />
                  <b className="badge top-2 left-2">#{i + 1}</b>
                  <b className="badge bottom-2 right-2">
                    {duration(v.duration)}
                  </b>
                </div>
                <div className="stack">
                  {top && v.channelId && (
                    <a
                      className="inline-flex gap-1 items-center"
                      href={'https://www.youtube.com/channel/' + v.channelId}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {v.channelTitle}
                      <ExternalLink />
                    </a>
                  )}
                  <h3>{v.title}</h3>
                  <div className="row">
                    {v.avatar && (
                      <img className="size-7 rounded-full" src={v.avatar} />
                    )}
                    <small>
                      {!top && v.channelTitle + ' · '}
                      {new Date(v.publishedAt).toLocaleDateString()}
                    </small>
                  </div>
                  <div className="row">
                    {[Eye, ThumbsUp, MessageSquare].map((Icon, j) => {
                      const statVal = [v.viewCount, v.likeCount, v.commentCount][j];
                      return (
                        <span key={j} className="inline-flex items-center gap-1">
                          <Icon />
                          {v.missing?.[j] || typeof statVal !== 'number'
                            ? 'Unavailable'
                            : n(statVal)}
                        </span>
                      );
                    })}
                  </div>
                  <div className="row">
                    <strong
                      className={
                        v.trendScore >= 65
                          ? 'text-emerald-600'
                          : v.trendScore >= 30
                            ? 'text-indigo-500'
                            : 'text-amber-600'
                      }
                    >
                      {v.trendScore}/100
                    </strong>
                    <small>
                      {typeof v.engagementRate === 'number'
                        ? v.engagementRate.toFixed(1) + '%'
                        : 'Unavailable'}{' '}
                      engagement · {typeof v.viewsPerDay === 'number' ? n(v.viewsPerDay) : 'Unavailable'}
                      /day
                    </small>
                  </div>
                  <div className="row">
                    <a href={v.url} target="_blank" rel="noreferrer">
                      Watch video <ExternalLink />
                    </a>
                    <button className="primary" onClick={() => choose(v)}>
                      Create similar content <ArrowUpRight />
                    </button>
                  </div>
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
