import type { ReactNode } from 'react';

export interface PlatformPublishResult {
  platform: string;
  accountId?: string | null;
  accountName?: string | null;
  externalId?: string | null;
  url?: string | null;
  status: 'success' | 'scheduled' | 'failed';
  publishedAt?: string | null;
  error?: string | null;
}

const PLATFORM_META: Record<string, { label: string; icon: ReactNode }> = {
  YOUTUBE: {
    label: 'YouTube',
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <path
          fill="#FF0000"
          d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z"
        />
        <path fill="#FFFFFF" d="M9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
      </svg>
    ),
  },
  INSTAGRAM: {
    label: 'Instagram',
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <defs>
          <linearGradient id="ig-grad" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FD5949" />
            <stop offset="50%" stopColor="#D6249F" />
            <stop offset="100%" stopColor="#285AEB" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="20" height="20" rx="5.5" fill="url(#ig-grad)" />
        <circle cx="12" cy="12" r="4.2" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
        <circle cx="17.2" cy="6.8" r="1.2" fill="#FFFFFF" />
      </svg>
    ),
  },
  FACEBOOK: {
    label: 'Facebook',
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill="#1877F2" />
        <path
          fill="#FFFFFF"
          d="M15.12 13.5l.47-3.07h-2.94V8.44c0-.84.41-1.66 1.73-1.66h1.34V4.17s-1.22-.21-2.38-.21c-2.43 0-4.02 1.47-4.02 4.14v2.33H6.62v3.07h2.7v7.42a10.9 10.9 0 0 0 3.33 0V13.5h2.47z"
        />
      </svg>
    ),
  },
};

export function PlatformLogo({ platform, className = '' }: { platform: string; className?: string }) {
  const meta = PLATFORM_META[platform.toUpperCase()];
  if (!meta) return null;
  return <span className={`inline-flex shrink-0 ${className}`}>{meta.icon}</span>;
}

export function PlatformBadges({
  results,
  postStatus,
}: {
  results?: PlatformPublishResult[];
  postStatus: string;
}) {
  const st = postStatus.toUpperCase();
  if (st === 'DRAFT' || !results || results.length === 0) return null;

  const visible = results.filter((r) => {
    if (st === 'SCHEDULED') return r.status === 'scheduled' || r.status === 'success';
    return r.status === 'success' || r.status === 'failed' || r.status === 'scheduled';
  });

  if (visible.length === 0) return null;

  return (
    <div className="flex items-center gap-1.5">
      {visible.map((item) => {
        const key = item.platform.toUpperCase();
        const meta = PLATFORM_META[key];
        if (!meta) return null;

        const isSuccess = item.status === 'success';
        const isScheduled = item.status === 'scheduled';
        const isFailed = item.status === 'failed';
        const statusLabel = isSuccess ? 'Published' : isScheduled ? 'Scheduled' : 'Failed';
        const dateStr = item.publishedAt ? new Date(item.publishedAt).toLocaleString() : null;

        const badge = (
          <span
            className={`relative inline-flex items-center justify-center rounded-md p-0.5 transition-transform ${
              isSuccess
                ? 'hover:scale-110 cursor-pointer'
                : isScheduled
                  ? 'opacity-45 grayscale-[35%]'
                  : 'opacity-45 grayscale ring-1 ring-rose-500/70'
            }`}
          >
            {meta.icon}
            {isFailed && (
              <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-rose-500 ring-1 ring-[var(--qs-surface)]" />
            )}
          </span>
        );

        return (
          <div key={key} className="group relative inline-flex items-center">
            {isSuccess && item.url ? (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                aria-label={`Open ${meta.label} post`}
              >
                {badge}
              </a>
            ) : (
              badge
            )}

            <div className="pointer-events-none absolute bottom-full right-0 mb-2 hidden w-56 rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-2.5 text-xs shadow-lg group-hover:block z-30">
              <div className="flex items-center justify-between gap-2 font-semibold text-[var(--qs-text)]">
                <span>{meta.label}</span>
                <span
                  className={
                    isSuccess
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : isScheduled
                        ? 'text-[var(--qs-accent)]'
                        : 'text-rose-600 dark:text-rose-400'
                  }
                >
                  {statusLabel}
                </span>
              </div>
              {item.accountName && (
                <p className="mt-1 text-[var(--qs-text-secondary)] truncate">{item.accountName}</p>
              )}
              {dateStr && (
                <p className="mt-0.5 text-[11px] text-[var(--qs-text-secondary)]">{dateStr}</p>
              )}
              {isFailed && item.error && (
                <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400 line-clamp-2">
                  {item.error}
                </p>
              )}
              {isSuccess && item.url && (
                <p className="mt-1 text-[11px] font-medium text-[var(--qs-accent)]">
                  Click logo to open post
                </p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
