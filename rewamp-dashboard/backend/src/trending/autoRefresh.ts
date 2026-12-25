import { getTrendingApiPrisma } from '../utils/trendingPrisma.js';
import {
  runSourceIngestion,
  runTrendingRetentionCleanup,
  syncTargetsFromNeonDb,
} from './ingestRunner.js';
import { youtubeConnector } from './connectors/youtube.connector.js';
import { googleTrendsConnector } from './connectors/googleTrends.connector.js';
import { instagramConnector } from './connectors/instagram.connector.js';
import { facebookConnector } from './connectors/facebook.connector.js';
import type { TrendConnector } from './types.js';

const ALL_CONNECTORS: TrendConnector[] = [
  youtubeConnector,
  googleTrendsConnector,
  instagramConnector,
  facebookConnector,
];

let activeRefreshPromise: Promise<TrendingRefreshSummary> | null = null;
let lastRefreshAt: Date | null = null;

export interface TrendingRefreshSummary {
  startedAt: string;
  completedAt: string;
  trigger: 'manual' | 'stale_auto' | 'scheduler';
  alreadyRunning: boolean;
  nextScheduledAt: string;
  sources: Array<{
    key: string;
    status: string;
    fetched: number;
    inserted: number;
    updated: number;
    error?: string | null;
  }>;
}

function getStaleHours(): number {
  return Math.max(1, Number(process.env.TRENDING_STALE_HOURS || 6));
}

export function getNextRefreshAt(from = new Date()): Date {
  return new Date(from.getTime() + getStaleHours() * 3_600_000);
}

export async function runAllTrendingIngestion(
  trigger: 'manual' | 'stale_auto' | 'scheduler' = 'manual'
): Promise<TrendingRefreshSummary> {
  if (activeRefreshPromise) {
    console.log(`[trending-refresh] Skipping duplicate ${trigger} run: ingestion already in progress.`);
    const res = await activeRefreshPromise;
    return { ...res, alreadyRunning: true };
  }

  const db = getTrendingApiPrisma();
  if (!db) {
    throw new Error('trending_db is not configured (TRENDING_DATABASE_URL missing).');
  }

  const started = new Date();
  console.log(
    `[trending-refresh] Starting ingestion (${trigger}) at ${started.toISOString()}`
  );

  const task = (async (): Promise<TrendingRefreshSummary> => {
    try {
      await syncTargetsFromNeonDb(db).catch((err) => {
        console.warn('[trending-refresh] syncTargetsFromNeonDb warning:', (err as Error).message);
      });

      const hasValidApifyToken = Boolean(
        process.env.APIFY_API_TOKEN?.trim() &&
          process.env.APIFY_API_TOKEN.trim().length >= 16 &&
          !process.env.APIFY_API_TOKEN.includes('placeholder')
      );
      const activeConnectors = hasValidApifyToken
        ? ALL_CONNECTORS
        : ALL_CONNECTORS.filter((c) => c.sourceKey === 'youtube' || c.sourceKey === 'google_trends');

      if (!hasValidApifyToken) {
        console.log(
          '[trending-refresh] Skipping Instagram/Facebook Apify connectors (APIFY_API_TOKEN missing or invalid). Refreshing YouTube and Google Trends.'
        );
      }

      const results = await Promise.allSettled(
        activeConnectors.map((connector) => runSourceIngestion(db, connector))
      );

      results.forEach((r, idx) => {
        if (r.status === 'rejected') {
          console.error(
            `[trending-refresh] Connector ${activeConnectors[idx].sourceKey} rejected:`,
            (r.reason as Error)?.message || r.reason
          );
        }
      });

      await runTrendingRetentionCleanup(db).catch((err) => {
        console.warn('[trending-refresh] Retention cleanup warning:', (err as Error).message);
      });

      // Read latest IngestionRun per source for accurate reporting
      const recentRuns = await db.ingestionRun.findMany({
        where: { startedAt: { gte: started } },
        include: { source: { select: { key: true } } },
        orderBy: { startedAt: 'desc' },
      });

      const bySource = new Map<string, (typeof recentRuns)[number]>();
      for (const run of recentRuns) {
        if (!bySource.has(run.source.key)) {
          bySource.set(run.source.key, run);
        }
      }

      const sourceSummaries = ALL_CONNECTORS.map((c) => {
        const run = bySource.get(c.sourceKey);
        return {
          key: c.sourceKey,
          status: run?.status || 'SKIPPED',
          fetched: run?.itemsFetched ?? 0,
          inserted: run?.itemsInserted ?? 0,
          updated: run?.itemsUpdated ?? 0,
          error: run?.errorMessage || null,
        };
      });

      const completed = new Date();
      lastRefreshAt = completed;
      const nextAt = getNextRefreshAt(completed);

      console.log(
        `[trending-refresh] Completed (${trigger}) at ${completed.toISOString()} | next=${nextAt.toISOString()} | sources=${JSON.stringify(sourceSummaries)}`
      );

      return {
        startedAt: started.toISOString(),
        completedAt: completed.toISOString(),
        trigger,
        alreadyRunning: false,
        nextScheduledAt: nextAt.toISOString(),
        sources: sourceSummaries,
      };
    } finally {
      activeRefreshPromise = null;
    }
  })();

  activeRefreshPromise = task;
  return task;
}

export async function triggerBackgroundRefreshIfStale(): Promise<boolean> {
  if (activeRefreshPromise) return false;
  const db = getTrendingApiPrisma();
  if (!db) return false;

  const latest = await db.trendItem.findFirst({
    orderBy: { lastSeenAt: 'desc' },
    select: { lastSeenAt: true },
  });
  const staleMs = getStaleHours() * 3_600_000;
  const isStale = !latest?.lastSeenAt || Date.now() - latest.lastSeenAt.getTime() > staleMs;

  if (!isStale) {
    return false;
  }

  void runAllTrendingIngestion('stale_auto').catch((err) => {
    console.error('[trending-refresh] Background stale refresh failed:', (err as Error).message);
  });
  return true;
}

export function startTrendingAutoRefreshScheduler(): void {
  const staleHours = getStaleHours();
  console.log(
    `[trending-refresh] Auto-refresh scheduler initialized (stale threshold=${staleHours}h, check interval=30m)`
  );

  // Check shortly after server boot (without blocking startup)
  setTimeout(() => {
    void triggerBackgroundRefreshIfStale();
  }, 5_000);

  // Re-check every 30 minutes
  setInterval(() => {
    void triggerBackgroundRefreshIfStale();
  }, 30 * 60 * 1000);
}

export function getLastAutoRefreshAt(): Date | null {
  return lastRefreshAt;
}
