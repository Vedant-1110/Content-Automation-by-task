import { useEffect, useState } from 'react';
import { Loader2, Radar } from 'lucide-react';

export interface ScoutingLoaderProps {
  active: boolean;
  title: string;
  stages?: string[];
  accent?: 'indigo' | 'blue' | 'pink' | 'orange' | 'emerald';
  compact?: boolean;
  sticky?: boolean;
}

const ACCENT_MAP = {
  indigo: {
    box: 'border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/90 dark:bg-indigo-950/35 text-indigo-900 dark:text-indigo-100',
    sub: 'text-indigo-600 dark:text-indigo-300',
    track: 'bg-indigo-200/70 dark:bg-indigo-900/60',
    fill: 'bg-gradient-to-r from-indigo-500 via-violet-500 to-indigo-600',
    badge: 'bg-indigo-600 text-white',
    dotActive: 'bg-indigo-600',
    dotIdle: 'bg-indigo-300 dark:bg-indigo-700',
  },
  blue: {
    box: 'border-blue-200 dark:border-blue-800/80 bg-blue-50/90 dark:bg-blue-950/35 text-blue-900 dark:text-blue-100',
    sub: 'text-blue-600 dark:text-blue-300',
    track: 'bg-blue-200/70 dark:bg-blue-900/60',
    fill: 'bg-gradient-to-r from-blue-500 via-sky-500 to-blue-600',
    badge: 'bg-blue-600 text-white',
    dotActive: 'bg-blue-600',
    dotIdle: 'bg-blue-300 dark:bg-blue-700',
  },
  pink: {
    box: 'border-pink-200 dark:border-pink-800/80 bg-pink-50/90 dark:bg-pink-950/35 text-pink-900 dark:text-pink-100',
    sub: 'text-pink-600 dark:text-pink-300',
    track: 'bg-pink-200/70 dark:bg-pink-900/60',
    fill: 'bg-gradient-to-r from-pink-500 via-rose-500 to-pink-600',
    badge: 'bg-pink-600 text-white',
    dotActive: 'bg-pink-600',
    dotIdle: 'bg-pink-300 dark:bg-pink-700',
  },
  orange: {
    box: 'border-orange-200 dark:border-orange-800/80 bg-orange-50/90 dark:bg-orange-950/35 text-orange-900 dark:text-orange-100',
    sub: 'text-orange-600 dark:text-orange-300',
    track: 'bg-orange-200/70 dark:bg-orange-900/60',
    fill: 'bg-gradient-to-r from-orange-500 via-amber-500 to-orange-600',
    badge: 'bg-orange-600 text-white',
    dotActive: 'bg-orange-600',
    dotIdle: 'bg-orange-300 dark:bg-orange-700',
  },
  emerald: {
    box: 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/90 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-100',
    sub: 'text-emerald-600 dark:text-emerald-300',
    track: 'bg-emerald-200/70 dark:bg-emerald-900/60',
    fill: 'bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600',
    badge: 'bg-emerald-600 text-white',
    dotActive: 'bg-emerald-600',
    dotIdle: 'bg-emerald-300 dark:bg-emerald-700',
  },
};

export function ScoutingLoader({
  active,
  title,
  stages = ['Connecting...', 'Scouting live data...', 'Preparing results...'],
  accent = 'indigo',
  compact = false,
  sticky = false,
}: ScoutingLoaderProps) {
  const [elapsed, setElapsed] = useState(0);
  const [stageIndex, setStageIndex] = useState(0);

  useEffect(() => {
    if (!active) {
      setElapsed(0);
      setStageIndex(0);
      return;
    }

    const secTimer = window.setInterval(() => {
      setElapsed((prev) => prev + 1);
    }, 1000);

    const stageTimer = window.setInterval(() => {
      setStageIndex((prev) => (prev + 1 < stages.length ? prev + 1 : prev));
    }, 2200);

    return () => {
      window.clearInterval(secTimer);
      window.clearInterval(stageTimer);
    };
  }, [active, stages.length, title]);

  if (!active) return null;

  const palette = ACCENT_MAP[accent];
  const progress = Math.min(92, Math.round(18 + (1 - Math.exp(-elapsed / 6)) * 74));
  const activeStage = stages[Math.min(stageIndex, stages.length - 1)] || title;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-xl border ${palette.box} ${compact ? 'p-3' : 'p-4'} shadow-sm space-y-2.5 ${
        sticky ? 'sticky top-3 z-30 backdrop-blur-md shadow-md' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${palette.badge}`}>
            <Radar className="h-4 w-4 animate-pulse" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate flex items-center gap-2">
              {title}
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
            </div>
            <div className={`text-xs ${palette.sub} truncate`}>{activeStage}</div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={`text-xs font-mono font-semibold px-2 py-0.5 rounded-full bg-white/80 dark:bg-slate-900/70 ${palette.sub}`}>
            {progress}% · {elapsed}s
          </span>
        </div>
      </div>

      <div className={`relative h-2 w-full overflow-hidden rounded-full ${palette.track}`}>
        <div
          className={`h-full rounded-full transition-all duration-700 ease-out ${palette.fill}`}
          style={{ width: `${progress}%` }}
        />
        <div
          className="absolute inset-y-0 w-1/3 rounded-full bg-white/40 dark:bg-white/25 animate-scouting-slide"
        />
      </div>

      {!compact && stages.length > 1 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5">
          {stages.map((label, idx) => (
            <span
              key={label}
              className={`inline-flex items-center gap-1.5 text-[11px] ${
                idx <= stageIndex ? 'font-medium opacity-100' : 'opacity-55'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  idx < stageIndex
                    ? palette.dotActive
                    : idx === stageIndex
                      ? `${palette.dotActive} animate-ping`
                      : palette.dotIdle
                }`}
              />
              {label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
