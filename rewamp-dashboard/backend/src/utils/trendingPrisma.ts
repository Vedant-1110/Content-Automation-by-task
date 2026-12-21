import { PrismaClient } from '../generated/trending-client/index.js';

const globalForTrending = globalThis as unknown as {
  trendingApiPrisma?: PrismaClient;
  trendingIngestPrisma?: PrismaClient;
};

/**
 * Read-only API client for trending_db.
 * Uses TRENDING_API_DATABASE_URL (pooled, read-only role) when set,
 * falling back to TRENDING_DATABASE_URL.
 */
export function getTrendingApiPrisma(): PrismaClient | null {
  const url =
    process.env.TRENDING_API_DATABASE_URL?.trim() ||
    process.env.TRENDING_DATABASE_URL?.trim();
  if (!url) return null;

  if (!globalForTrending.trendingApiPrisma) {
    globalForTrending.trendingApiPrisma = new PrismaClient({
      datasourceUrl: url,
    });
  }
  return globalForTrending.trendingApiPrisma;
}

/**
 * Read-write Ingestion Worker client for trending_db.
 * Uses TRENDING_INGEST_DATABASE_URL (pooled, ingest write role) when set,
 * falling back to TRENDING_DATABASE_URL.
 */
export function getTrendingIngestPrisma(): PrismaClient | null {
  const url =
    process.env.TRENDING_INGEST_DATABASE_URL?.trim() ||
    process.env.TRENDING_DATABASE_URL?.trim();
  if (!url) return null;

  if (!globalForTrending.trendingIngestPrisma) {
    globalForTrending.trendingIngestPrisma = new PrismaClient({
      datasourceUrl: url,
    });
  }
  return globalForTrending.trendingIngestPrisma;
}

/**
 * Direct (non-pooled) client for session-level pg_try_advisory_lock on Neon.
 * PgBouncer transaction pooling (-pooler) cannot guarantee session affinity
 * between pg_try_advisory_lock and pg_advisory_unlock.
 */
export function getTrendingLockPrisma(): PrismaClient | null {
  const url =
    process.env.TRENDING_DIRECT_URL?.trim() ||
    process.env.TRENDING_INGEST_DATABASE_URL?.trim() ||
    process.env.TRENDING_DATABASE_URL?.trim();
  if (!url) return null;

  return new PrismaClient({
    datasourceUrl: url,
  });
}
