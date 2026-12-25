import { ReactNode, useEffect, useRef, useState } from 'react';
import { BarChart3 } from 'lucide-react';

export interface VideoAnalyticsData {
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

export function VideoAnalyticsHoverCard({
  data,
  children,
}: {
  data: VideoAnalyticsData;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [placeAbove, setPlaceAbove] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);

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

  const maxBar = Math.max(1, views ?? 0, (likes ?? 0) * 10, (comments ?? 0) * 50);
  const bars = [
    { label: 'Views', value: views, pct: views !== null && views > 0 ? Math.min(100, Math.round((views / maxBar) * 100)) : 0 },
    { label: 'Likes', value: likes, pct: likes !== null && likes > 0 ? Math.min(100, Math.round((likes / maxBar) * 100)) : 0 },
    { label: 'Comments', value: comments, pct: comments !== null && comments > 0 ? Math.min(100, Math.round((comments / maxBar) * 100)) : 0 },
  ];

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
          className={`absolute left-1/2 -translate-x-1/2 z-40 w-[300px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-3.5 space-y-3 transition-opacity duration-150 ${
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

          {/* Engagement Breakdown Bar Chart */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-medium text-slate-500">Engagement Breakdown</div>
            {bars.map((b) => (
              <div key={b.label} className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-slate-600 dark:text-slate-300">
                  <span>{b.label}</span>
                  <span>{formatCompact(b.value)}</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-purple-500"
                    style={{ width: `${b.pct}%` }}
                  />
                </div>
              </div>
            ))}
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
