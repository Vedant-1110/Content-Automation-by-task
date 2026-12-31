import { ReactNode, useEffect, useRef, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../../lib/api';

export interface VideoAnalyticsData {
  id?: string;
  externalId?: string;
  title: string;
  platform?: string;
  viewCount?: number | null;
  likeCount?: number | null;
  commentCount?: number | null;
  engagementRate?: number | null;
  trendScore?: number;
  growthPercent?: number;
  classification?: string;
  lastSeenAt?: string | null;
  viewsPerDay?: number | null;
  publishedAt?: string | null;
}

function formatCompact(n?: number | null): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return 'Unavailable';
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

type HistoryRange = '24h' | '7d' | '30d' | 'all';

interface SnapshotPoint {
  capturedAt: string;
  views: number;
  likes: number;
  comments: number;
  viewsGained: number;
}

const historyCache = new Map<string, SnapshotPoint[]>();

const RANGE_OPTIONS: { value: HistoryRange; label: string }[] = [
  { value: '24h', label: '24h' },
  { value: '7d', label: '7d' },
  { value: '30d', label: '30d' },
  { value: 'all', label: 'All' },
];

function formatAxisTime(iso: string, range: HistoryRange): string {
  const d = new Date(iso);
  if (range === '24h') {
    return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function VideoAnalyticsHoverCard({
  data,
  children,
}: {
  data: VideoAnalyticsData;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [placeAbove, setPlaceAbove] = useState(false);
  const [range, setRange] = useState<HistoryRange>('7d');
  const [snapshots, setSnapshots] = useState<SnapshotPoint[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const itemKey = data.externalId || data.id;
    if (!itemKey) {
      setSnapshots([]);
      return;
    }
    const cacheKey = `${itemKey}:${data.platform || ''}:${range}`;
    const cached = historyCache.get(cacheKey);
    if (cached) {
      setSnapshots(cached);
      return;
    }

    let cancelled = false;
    setLoadingHistory(true);
    const params = new URLSearchParams();
    if (data.externalId) params.set('externalId', data.externalId);
    if (data.id) params.set('id', data.id);
    if (data.platform) params.set('platform', data.platform);
    params.set('range', range);

    apiFetch<{ ok: boolean; snapshots: SnapshotPoint[] }>(`/trends/item-history?${params.toString()}`)
      .then((res) => {
        if (cancelled) return;
        const pts = Array.isArray(res?.snapshots) ? res.snapshots : [];
        historyCache.set(cacheKey, pts);
        setSnapshots(pts);
      })
      .catch(() => {
        if (!cancelled) setSnapshots([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingHistory(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, range, data.externalId, data.id, data.platform]);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const handleEnter = () => {
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        setPlaceAbove(window.innerHeight - rect.bottom < 260);
      }
      setOpen(true);
    }, 240);
  };

  const handleLeave = () => {
    clearTimer();
    timerRef.current = window.setTimeout(() => setOpen(false), 120);
  };

  useEffect(() => () => clearTimer(), []);

  const views = typeof data.viewCount === 'number' ? data.viewCount : null;
  const likes = typeof data.likeCount === 'number' ? data.likeCount : null;
  const comments = typeof data.commentCount === 'number' ? data.commentCount : null;
  const engRate =
    typeof data.engagementRate === 'number'
      ? data.engagementRate
      : views !== null && views > 0 && (likes !== null || comments !== null)
        ? (((likes ?? 0) + (comments ?? 0)) / views) * 100
        : null;

  return (
    <div
      ref={containerRef}
      className="relative"
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      onFocus={handleEnter}
      onBlur={handleLeave}
    >
      {children}

      {open && (
        <div
          role="tooltip"
          onMouseEnter={clearTimer}
          onMouseLeave={handleLeave}
          className={`hidden sm:block absolute left-1/2 -translate-x-1/2 z-40 w-[300px] max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-3.5 space-y-3 transition-opacity duration-150 ${
            placeAbove ? 'bottom-full mb-2' : 'top-full mt-2'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
              <BarChart3 className="h-3.5 w-3.5" />
              Video Analytics
            </span>
            {typeof data.trendScore === 'number' && (
              <span
                title="Internal discovery score"
                className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300"
              >
                Score {Math.round(data.trendScore)}/100
                {typeof data.growthPercent === 'number' && data.growthPercent !== 0
                  ? ` (${data.growthPercent > 0 ? '+' : ''}${data.growthPercent.toFixed(2)}%)`
                  : ''}
              </span>
            )}
          </div>
          {(data.classification || data.publishedAt || data.lastSeenAt) && (
            <div className="flex items-center justify-between text-[10px] text-slate-500">
              {data.classification ? (
                <span className="capitalize font-medium">Status: {data.classification}</span>
              ) : data.publishedAt ? (
                <span>Published {new Date(data.publishedAt).toLocaleDateString()}</span>
              ) : <span />}
              {data.lastSeenAt && <span>Updated {new Date(data.lastSeenAt).toLocaleDateString()}</span>}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
              <div className="text-[10px] text-slate-500">Views</div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">{formatCompact(views)}</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
              <div className="text-[10px] text-slate-500">Likes</div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">{formatCompact(likes)}</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
              <div className="text-[10px] text-slate-500">Comments</div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">{formatCompact(comments)}</div>
            </div>
          </div>

          {/* Time vs Views Graph */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-medium text-slate-500">Time vs Views</span>
              <div className="flex items-center gap-1">
                {RANGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRange(opt.value);
                    }}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors ${
                      range === opt.value
                        ? 'bg-[#6845D9] text-white'
                        : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {loadingHistory && snapshots.length === 0 ? (
              <div className="h-28 flex items-center justify-center rounded-lg bg-slate-50 dark:bg-slate-800/40 text-[11px] text-slate-400">
                Loading history...
              </div>
            ) : snapshots.length < 2 ? (
              <div className="h-24 flex flex-col items-center justify-center gap-1 rounded-lg bg-slate-50 dark:bg-slate-800/40 px-3 text-center">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {formatCompact(views)} views
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Collecting historical view data.
                </span>
              </div>
            ) : (
              <div className="h-28 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={snapshots} margin={{ top: 6, right: 8, left: 4, bottom: 0 }}>
                    <defs>
                      <linearGradient id="viewsGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#6845D9" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#6845D9" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <XAxis
                      dataKey="capturedAt"
                      tickFormatter={(val) => formatAxisTime(String(val), range)}
                      tick={{ fontSize: 9, fill: '#667085' }}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={24}
                    />
                    <YAxis
                      tickFormatter={(val) => formatCompact(Number(val))}
                      tick={{ fontSize: 9, fill: '#667085' }}
                      axisLine={false}
                      tickLine={false}
                      width={48}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const pt = payload[0].payload as SnapshotPoint;
                        const dt = new Date(pt.capturedAt);
                        return (
                          <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 shadow-md text-[10px]">
                            <div className="font-medium text-slate-700 dark:text-slate-200">
                              {dt.toLocaleDateString()} · {dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </div>
                            <div className="text-slate-900 dark:text-white font-semibold mt-0.5">
                              {pt.views.toLocaleString()} views
                            </div>
                            {pt.viewsGained > 0 && (
                              <div className="text-emerald-600 font-medium">
                                +{pt.viewsGained.toLocaleString()} since prev
                              </div>
                            )}
                          </div>
                        );
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="views"
                      stroke="#6845D9"
                      strokeWidth={2}
                      fill="url(#viewsGradient)"
                      dot={{ r: 2, fill: '#6845D9', strokeWidth: 0 }}
                      activeDot={{ r: 3.5, fill: '#6845D9', stroke: '#fff', strokeWidth: 1.5 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500">
            <span>
              Engagement:{' '}
              <strong className="text-emerald-600">
                {engRate !== null ? `${engRate.toFixed(2)}%` : 'Unavailable'}
              </strong>
            </span>
            {typeof data.viewsPerDay === 'number' && data.viewsPerDay > 0 && (
              <span>Est. avg {formatCompact(data.viewsPerDay)}/day</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
