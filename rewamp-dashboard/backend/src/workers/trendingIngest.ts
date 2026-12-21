import 'dotenv/config';
import cron from 'node-cron';
import { getTrendingIngestPrisma } from '../utils/trendingPrisma.js';
import { youtubeConnector } from '../trending/connectors/youtube.connector.js';
import { googleTrendsConnector } from '../trending/connectors/googleTrends.connector.js';
import { instagramConnector } from '../trending/connectors/instagram.connector.js';
import { facebookConnector } from '../trending/connectors/facebook.connector.js';
import {
  runSourceIngestion,
  runTrendingRetentionCleanup,
  syncTargetsFromNeonDb,
} from '../trending/ingestRunner.js';
import type { TrendConnector } from '../trending/types.js';

const CONNECTORS: TrendConnector[] = [
  youtubeConnector,
  googleTrendsConnector,
  instagramConnector,
  facebookConnector,
];

function minutesToCron(minutes: number): string {
  const safe = Math.max(5, Math.round(minutes));
  if (safe < 60) return `*/${safe} * * * *`;
  const hours = Math.max(1, Math.round(safe / 60));
  if (hours >= 24) return '0 0 * * *';
  return `0 */${hours} * * *`;
}

async function runAllOnce() {
  const db = getTrendingIngestPrisma();
  if (!db) {
    console.error('[trending-ingest] TRENDING_DATABASE_URL / TRENDING_INGEST_DATABASE_URL is not configured.');
    process.exit(1);
  }

  await syncTargetsFromNeonDb(db);

  // Run each connector independently; one source failing must not stop the others.
  await Promise.allSettled(
    CONNECTORS.map(async (connector) => {
      try {
        await runSourceIngestion(db, connector);
        console.log(`[trending-ingest] Completed source: ${connector.sourceKey}`);
      } catch (err) {
        console.error(
          `[trending-ingest] Source ${connector.sourceKey} failed:`,
          err instanceof Error ? err.message : String(err)
        );
      }
    })
  );

  const retention = await runTrendingRetentionCleanup(db);
  console.log('[trending-ingest] Retention cleanup:', retention);
}

async function startWorker() {
  const db = getTrendingIngestPrisma();
  if (!db) {
    console.error('[trending-ingest] TRENDING_DATABASE_URL / TRENDING_INGEST_DATABASE_URL is not configured.');
    process.exit(1);
  }

  const runOnceOnly = process.argv.includes('--once');
  if (runOnceOnly) {
    await runAllOnce();
    await db.$disconnect();
    return;
  }

  console.log('[trending-ingest] Starting standalone ingestion worker (node-cron)...');
  await runAllOnce();

  const intervals: Record<string, number> = {
    youtube: Number(process.env.TRENDING_YOUTUBE_INTERVAL_MIN || 60),
    google_trends: Number(process.env.TRENDING_GOOGLE_INTERVAL_MIN || 180),
    instagram: Number(process.env.TRENDING_INSTAGRAM_INTERVAL_MIN || 360),
    facebook: Number(process.env.TRENDING_FACEBOOK_INTERVAL_MIN || 360),
  };

  for (const connector of CONNECTORS) {
    const expr = minutesToCron(intervals[connector.sourceKey] || 60);
    cron.schedule(expr, () => {
      void runSourceIngestion(db, connector).catch((err) => {
        console.error(`[trending-ingest] Scheduled ${connector.sourceKey} error:`, err);
      });
    });
    console.log(`[trending-ingest] Scheduled ${connector.sourceKey} with cron "${expr}"`);
  }

  // Daily retention & neondb Niche Brief target sync at 03:00 UTC
  cron.schedule('0 3 * * *', () => {
    void (async () => {
      await syncTargetsFromNeonDb(db);
      await runTrendingRetentionCleanup(db);
    })().catch((err) => {
      console.error('[trending-ingest] Retention cron error:', err);
    });
  });
}

startWorker().catch((err) => {
  console.error('[trending-ingest] Fatal error:', err);
  process.exit(1);
});
