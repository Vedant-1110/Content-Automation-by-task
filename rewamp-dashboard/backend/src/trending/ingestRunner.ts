import type { PrismaClient as TrendingPrismaClient } from '../generated/trending-client/index.js';
import { prisma as neonPrisma } from '../utils/prisma.js';
import { getTrendingLockPrisma } from '../utils/trendingPrisma.js';
import { computeTrendScore } from './scoring.js';
import {
  DEFAULT_TRENDING_REGION,
  computeContentHash,
  redactProviderSecrets,
  type ConnectorFetchResult,
  type ConnectorTarget,
  type TrendConnector,
} from './types.js';

function hashSourceKeyToLockId(sourceKey: string): number {
  let hash = 2166136261;
  for (let i = 0; i < sourceKey.length; i += 1) {
    hash ^= sourceKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash | 0; // signed 32-bit int for pg_try_advisory_lock(bigint)
}

export async function acquireSourceLock(
  db: TrendingPrismaClient,
  sourceKey: string
): Promise<boolean> {
  const lockId = hashSourceKeyToLockId(sourceKey);
  const rows = await db.$queryRawUnsafe<Array<{ locked: boolean }>>(
    'SELECT pg_try_advisory_lock($1::bigint) AS locked',
    lockId
  );
  return Boolean(rows[0]?.locked);
}

export async function releaseSourceLock(
  db: TrendingPrismaClient,
  sourceKey: string
): Promise<void> {
  const lockId = hashSourceKeyToLockId(sourceKey);
  await db
    .$queryRawUnsafe('SELECT pg_advisory_unlock($1::bigint)', lockId)
    .catch(() => undefined);
}

function getTodayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function isRetryableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /\b(429|500|502|503|504|ETIMEDOUT|ECONNRESET|timeout|rate limit)\b/i.test(msg);
}

async function withExponentialBackoff<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
  baseDelayMs = 1500
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt === maxAttempts || !isRetryableError(err)) {
        throw err;
      }
      const is429 = /\b429\b|rate limit/i.test(
        err instanceof Error ? err.message : String(err)
      );
      const delayMs = baseDelayMs * Math.pow(2, attempt - 1) * (is429 ? 2 : 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export async function persistConnectorResult(
  db: TrendingPrismaClient,
  sourceId: string,
  region: string,
  result: ConnectorFetchResult
): Promise<{ fetched: number; inserted: number; updated: number }> {
  let inserted = 0;
  let updated = 0;
  const now = new Date();

  for (const item of result.items) {
    const contentHash = computeContentHash(item);
    const existing = await db.trendItem.findUnique({
      where: {
        sourceId_externalId_region: {
          sourceId,
          externalId: item.externalId,
          region: item.region || region,
        },
      },
      include: {
        snapshots: {
          orderBy: { capturedAt: 'desc' },
          take: 1,
        },
        _count: {
          select: { snapshots: true },
        },
      },
    });

    const prevSnapshot = existing?.snapshots[0] ?? null;
    const snapshotCount = existing?._count.snapshots ?? 0;
    const scoreResult = computeTrendScore(item, prevSnapshot, snapshotCount);

    if (!existing) {
      const created = await db.trendItem.create({
        data: {
          sourceId,
          externalId: item.externalId,
          platform: item.platform,
          kind: item.kind,
          title: item.title,
          description: item.description ?? null,
          url: item.url,
          thumbnailUrl: item.thumbnailUrl ?? null,
          authorName: item.authorName ?? null,
          authorId: item.authorId ?? null,
          region: item.region || region,
          language: item.language ?? null,
          category: item.category ?? null,
          hashtags: item.hashtags,
          keywords: item.keywords,
          metrics: item.metrics as object,
          views: BigInt(item.views),
          likes: BigInt(item.likes),
          comments: BigInt(item.comments),
          shares: BigInt(item.shares),
          trendScore: scoreResult.trendScore,
          confidenceScore: scoreResult.confidenceScore,
          growthPercent: scoreResult.growthPercent,
          classification: scoreResult.classification,
          publishedAt: item.publishedAt ?? null,
          firstSeenAt: now,
          lastSeenAt: now,
          rawPayload: item.rawPayload as object,
          contentHash,
        },
      });

      await db.trendSnapshot.create({
        data: {
          trendItemId: created.id,
          capturedAt: now,
          rank: item.rank ?? null,
          views: BigInt(item.views),
          likes: BigInt(item.likes),
          comments: BigInt(item.comments),
          shares: BigInt(item.shares),
          score: scoreResult.trendScore,
          growthPercent: scoreResult.growthPercent,
        },
      });

      inserted += 1;
    } else {
      const metadataChanged = existing.contentHash !== contentHash;
      await db.trendItem.update({
        where: { id: existing.id },
        data: {
          ...(metadataChanged
            ? {
                title: item.title,
                description: item.description ?? null,
                url: item.url,
                thumbnailUrl: item.thumbnailUrl ?? null,
                authorName: item.authorName ?? null,
                authorId: item.authorId ?? null,
                category: item.category ?? existing.category,
                hashtags: item.hashtags,
                keywords: item.keywords,
                contentHash,
              }
            : {}),
          metrics: item.metrics as object,
          views: BigInt(item.views),
          likes: BigInt(item.likes),
          comments: BigInt(item.comments),
          shares: BigInt(item.shares),
          trendScore: scoreResult.trendScore,
          confidenceScore: scoreResult.confidenceScore,
          growthPercent: scoreResult.growthPercent,
          classification: scoreResult.classification,
          lastSeenAt: now,
          rawPayload: item.rawPayload as object,
        },
      });

      const metricsChanged =
        !prevSnapshot ||
        Number(prevSnapshot.views) !== item.views ||
        Number(prevSnapshot.likes) !== item.likes ||
        Number(prevSnapshot.comments) !== item.comments ||
        Math.abs(prevSnapshot.score - scoreResult.trendScore) >= 0.01;

      if (metricsChanged) {
        await db.trendSnapshot.create({
          data: {
            trendItemId: existing.id,
            capturedAt: now,
            rank: item.rank ?? null,
            views: BigInt(item.views),
            likes: BigInt(item.likes),
            comments: BigInt(item.comments),
            shares: BigInt(item.shares),
            score: scoreResult.trendScore,
            growthPercent: scoreResult.growthPercent,
          },
        });
      }

      updated += 1;
    }
  }

  // Deduplicate keywords within the same batch, preserving historical rows across runs
  const seenKeywords = new Set<string>();
  for (const kw of result.keywords) {
    const cleanKw = kw.keyword.trim();
    const dedupeKey = `${cleanKw.toLowerCase()}:${(kw.region || region).toUpperCase()}`;
    if (!cleanKw || seenKeywords.has(dedupeKey)) continue;
    seenKeywords.add(dedupeKey);

    await db.trendKeyword.upsert({
      where: {
        sourceId_keyword_region_capturedAt: {
          sourceId,
          keyword: cleanKw,
          region: kw.region || region,
          capturedAt: now,
        },
      },
      update: {
        interestScore: kw.interestScore,
        interestOverTime: kw.interestOverTime as object,
        relatedQueries: kw.relatedQueries as object,
        isRising: kw.isRising,
        rawPayload: kw.rawPayload as object,
      },
      create: {
        sourceId,
        keyword: cleanKw,
        region: kw.region || region,
        capturedAt: now,
        interestScore: kw.interestScore,
        interestOverTime: kw.interestOverTime as object,
        relatedQueries: kw.relatedQueries as object,
        isRising: kw.isRising,
        rawPayload: kw.rawPayload as object,
      },
    });
  }

  return {
    fetched: result.items.length + result.keywords.length,
    inserted,
    updated,
  };
}

export async function runSourceIngestion(
  db: TrendingPrismaClient,
  connector: TrendConnector
): Promise<void> {
  const source = await db.trendSource.findUnique({
    where: { key: connector.sourceKey },
  });
  if (!source || !source.isActive) return;

  const lockDb = getTrendingLockPrisma() || db;
  const ownsLockDb = lockDb !== db;
  const locked = await acquireSourceLock(lockDb, connector.sourceKey);
  if (!locked) {
    console.log(`[trending-ingest] Skipping ${connector.sourceKey}: advisory lock already held.`);
    if (ownsLockDb) await lockDb.$disconnect().catch(() => undefined);
    return;
  }

  const today = getTodayUtcDate();
  const run = await db.ingestionRun.create({
    data: {
      sourceId: source.id,
      status: 'RUNNING',
      params: { region: DEFAULT_TRENDING_REGION },
    },
  });

  let totalFetched = 0;
  let totalInserted = 0;
  let totalUpdated = 0;
  const errors: string[] = [];

  try {
    const targets = await db.ingestionTarget.findMany({
      where: { sourceId: source.id, isActive: true },
      orderBy: { lastFetchedAt: 'asc' },
    });

    const effectiveTargets: ConnectorTarget[] =
      targets.length > 0
        ? targets.map((t) => ({
            id: t.id,
            region: t.region || DEFAULT_TRENDING_REGION,
            category: t.category,
            query: t.query,
            targetType: t.targetType,
          }))
        : [
            {
              id: 'default',
              region: DEFAULT_TRENDING_REGION,
              category: null,
              query: '',
              targetType: 'region',
            },
          ];

    for (const target of effectiveTargets) {
      const usage = await db.apiUsage.findUnique({
        where: { sourceId_date: { sourceId: source.id, date: today } },
      });

      if (
        source.dailyQuotaLimit !== null &&
        (usage?.unitsUsed ?? 0) >= source.dailyQuotaLimit
      ) {
        errors.push(`Daily quota limit (${source.dailyQuotaLimit}) reached for ${source.key}.`);
        break;
      }

      try {
        const result = await withExponentialBackoff(() => connector.fetch(target));
        const counts = await persistConnectorResult(db, source.id, target.region, result);
        totalFetched += counts.fetched;
        totalInserted += counts.inserted;
        totalUpdated += counts.updated;

        await db.apiUsage.upsert({
          where: { sourceId_date: { sourceId: source.id, date: today } },
          update: {
            unitsUsed: { increment: result.unitsUsed },
            costEstimate: { increment: result.costEstimate },
          },
          create: {
            sourceId: source.id,
            date: today,
            unitsUsed: result.unitsUsed,
            costEstimate: result.costEstimate,
          },
        });

        if (target.id !== 'default') {
          await db.ingestionTarget.update({
            where: { id: target.id },
            data: { lastFetchedAt: new Date() },
          });
        }
      } catch (err) {
        errors.push(redactProviderSecrets(err instanceof Error ? err.message : String(err)));
      }
    }

    const status =
      errors.length === 0
        ? 'SUCCEEDED'
        : totalFetched > 0
          ? 'PARTIAL'
          : 'FAILED';

    await db.ingestionRun.update({
      where: { id: run.id },
      data: {
        finishedAt: new Date(),
        status,
        itemsFetched: totalFetched,
        itemsInserted: totalInserted,
        itemsUpdated: totalUpdated,
        errorMessage: errors.length > 0 ? errors.join(' | ').slice(0, 1000) : null,
      },
    });

    await db.trendSource.update({
      where: { id: source.id },
      data: { lastRunAt: new Date() },
    });
  } finally {
    await releaseSourceLock(lockDb, connector.sourceKey);
    if (ownsLockDb) {
      await lockDb.$disconnect().catch(() => undefined);
    }
  }
}

/**
 * Seeds IngestionTarget rows from active ResearchKeywords in neondb
 * using plain strings only (no cross-database foreign keys).
 */
export async function syncTargetsFromNeonDb(db: TrendingPrismaClient): Promise<number> {
  try {
    const keywords = await neonPrisma.researchKeyword.findMany({
      where: { isActive: true },
      select: { keyword: true },
      distinct: ['keyword'],
      take: 20,
    });
    if (keywords.length === 0) return 0;

    const sources = await db.trendSource.findMany({
      where: { isActive: true, key: { in: ['youtube', 'google_trends', 'instagram', 'facebook'] } },
    });

    let added = 0;
    for (const src of sources) {
      const targetType = src.key === 'instagram' || src.key === 'facebook' ? 'hashtag' : 'keyword';
      for (const kw of keywords) {
        const clean = kw.keyword.trim().toLowerCase();
        if (!clean) continue;
        await db.ingestionTarget.upsert({
          where: {
            sourceId_region_targetType_query: {
              sourceId: src.id,
              region: DEFAULT_TRENDING_REGION,
              targetType,
              query: clean,
            },
          },
          update: {},
          create: {
            sourceId: src.id,
            region: DEFAULT_TRENDING_REGION,
            targetType,
            query: clean,
            intervalMin: src.pollIntervalMin,
            isActive: true,
          },
        });
        added += 1;
      }
    }
    return added;
  } catch {
    return 0;
  }
}

export async function runTrendingRetentionCleanup(db: TrendingPrismaClient): Promise<{
  deletedSnapshots: number;
  deletedItems: number;
}> {
  const snapshotDays = Math.max(1, Number(process.env.TRENDING_SNAPSHOT_RETENTION_DAYS || 90));
  const itemDays = Math.max(1, Number(process.env.TRENDING_ITEM_RETENTION_DAYS || 30));

  const snapshotCutoff = new Date(Date.now() - snapshotDays * 86_400_000);
  const itemCutoff = new Date(Date.now() - itemDays * 86_400_000);

  const [snapshotsRes, itemsRes] = await Promise.all([
    db.trendSnapshot.deleteMany({
      where: { capturedAt: { lt: snapshotCutoff } },
    }),
    db.trendItem.deleteMany({
      where: { lastSeenAt: { lt: itemCutoff } },
    }),
  ]);

  return {
    deletedSnapshots: snapshotsRes.count,
    deletedItems: itemsRes.count,
  };
}
