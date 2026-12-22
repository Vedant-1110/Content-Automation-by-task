import crypto from 'node:crypto';
import { getTrendingApiPrisma } from '../utils/trendingPrisma.js';

const getDb = () => {
  const db = getTrendingApiPrisma();
  if (!db) throw new Error('Trending_db is not configured.');
  return db;
};

export type ApifyPlatform = 'INSTAGRAM' | 'FACEBOOK';

const MONTHLY_ALLOWANCE_USD = Number(process.env.APIFY_MONTHLY_LIMIT_USD || 5.0);
const OPERATIONAL_CAP_USD = Number(process.env.APIFY_OPERATIONAL_CAP_USD || 4.5);
const IG_BUDGET_USD = Number(process.env.APIFY_IG_BUDGET_USD || 3.0);
const FB_BUDGET_USD = Number(process.env.APIFY_FB_BUDGET_USD || 1.5);
const CACHE_TTL_HOURS = Number(process.env.APIFY_CACHE_TTL_HOURS || 24);
const BILLING_CYCLE_DAY = Math.min(28, Math.max(1, Number(process.env.APIFY_BILLING_CYCLE_DAY || 1)));
const COST_PER_RESULT_USD = 0.005; // ~$5.00 per 1,000 results

const inFlightRequests = new Map<string, Promise<unknown>>();
let cacheHits = 0;
let cacheMisses = 0;
let duplicatesPrevented = 0;
let pendingReservedUsd = 0;

function getBillingCycleInfo(): { cycleKey: string; nextRenewalDate: string; daysRemaining: number } {
  const now = new Date();
  let year = now.getUTCFullYear();
  let month = now.getUTCMonth();
  if (now.getUTCDate() < BILLING_CYCLE_DAY) {
    month -= 1;
    if (month < 0) {
      month = 11;
      year -= 1;
    }
  }
  const cycleStart = new Date(Date.UTC(year, month, BILLING_CYCLE_DAY));
  const nextRenewal = new Date(Date.UTC(year, month + 1, BILLING_CYCLE_DAY));
  const daysRemaining = Math.max(1, Math.ceil((nextRenewal.getTime() - now.getTime()) / 86_400_000));
  return {
    cycleKey: cycleStart.toISOString().slice(0, 10),
    nextRenewalDate: nextRenewal.toISOString().slice(0, 10),
    daysRemaining,
  };
}

function currentMonthKey(): string {
  return getBillingCycleInfo().cycleKey;
}

export function normalizeQuery(q: string): string {
  return q
    .toLowerCase()
    .replace(/^#/, '')
    .replace(/[^a-z0-9_\s]/g, '')
    .trim() || 'trending';
}

async function getOrCreateApifySource(platform: ApifyPlatform) {
  const key = platform === 'INSTAGRAM' ? 'apify_instagram' : 'apify_facebook';
  const name = platform === 'INSTAGRAM' ? 'Apify Instagram Scraper' : 'Apify Facebook Scraper';
  return getDb().trendSource.upsert({
    where: { key },
    create: { key, name, isActive: true },
    update: {},
  });
}

export async function getMonthlySpendUsd(platform?: ApifyPlatform): Promise<number> {
  const month = currentMonthKey();
  const sources = await getDb().trendSource.findMany({
    where: {
      key: platform
        ? platform === 'INSTAGRAM'
          ? 'apify_instagram'
          : 'apify_facebook'
        : { in: ['apify_instagram', 'apify_facebook'] },
    },
    select: { id: true },
  });
  if (sources.length === 0) return 0;

  const usage = await getDb().apiUsage.findMany({
    where: {
      sourceId: { in: sources.map((s: { id: string }) => s.id) },
      date: month,
    },
  });
  return usage.reduce((sum: number, u: { costEstimate: number | null }) => sum + (u.costEstimate || 0), 0);
}

export async function canSpendApifyBudget(
  platform: ApifyPlatform,
  estimatedResults: number
): Promise<{ allowed: boolean; reason?: string; remainingTotal: number }> {
  const [totalSpent, platformSpent] = await Promise.all([
    getMonthlySpendUsd(),
    getMonthlySpendUsd(platform),
  ]);
  const estCost = estimatedResults * COST_PER_RESULT_USD;
  const remainingTotal = Math.max(0, OPERATIONAL_CAP_USD - totalSpent);

  if (totalSpent + estCost > OPERATIONAL_CAP_USD) {
    return {
      allowed: false,
      reason: `Monthly Apify operational cap ($${OPERATIONAL_CAP_USD.toFixed(2)}) reached.`,
      remainingTotal,
    };
  }
  const platformCap = platform === 'INSTAGRAM' ? IG_BUDGET_USD : FB_BUDGET_USD;
  if (platformSpent + estCost > platformCap) {
    return {
      allowed: false,
      reason: `${platform} monthly Apify budget ($${platformCap.toFixed(2)}) reached.`,
      remainingTotal,
    };
  }
  return { allowed: true, remainingTotal };
}

export async function recordApifyUsage(platform: ApifyPlatform, resultCount: number): Promise<void> {
  const source = await getOrCreateApifySource(platform);
  const month = currentMonthKey();
  const cost = Math.max(0.01, resultCount * COST_PER_RESULT_USD);

  await getDb().apiUsage.upsert({
    where: { sourceId_date: { sourceId: source.id, date: month } },
    create: {
      sourceId: source.id,
      date: month,
      unitsUsed: resultCount,
      costEstimate: cost,
    },
    update: {
      unitsUsed: { increment: resultCount },
      costEstimate: { increment: cost },
    },
  });
}

export async function getCachedTrends(
  platform: ApifyPlatform,
  query: string,
  region = 'IN'
) {
  const norm = normalizeQuery(query);
  const cutoff = new Date(Date.now() - CACHE_TTL_HOURS * 3600_000);
  const items = await getDb().trendItem.findMany({
    where: {
      platform,
      region,
      lastSeenAt: { gte: cutoff },
      keywords: { has: norm },
    },
    orderBy: { trendScore: 'desc' },
    take: 20,
  });
  if (items.length > 0) {
    cacheHits += 1;
  } else {
    cacheMisses += 1;
  }
  return items;
}

export async function storeCachedTrends(
  platform: ApifyPlatform,
  query: string,
  region: string,
  items: Array<{
    externalId: string;
    title: string;
    description?: string;
    url: string;
    thumbnailUrl?: string;
    authorName?: string;
    views?: number;
    likes?: number;
    comments?: number;
    trendScore?: number;
  }>
): Promise<void> {
  if (items.length === 0) return;
  const source = await getOrCreateApifySource(platform);
  const norm = normalizeQuery(query);
  const now = new Date();

  await Promise.all(
    items.map((item) => {
      const hash = crypto
        .createHash('sha256')
        .update(`${platform}:${item.externalId}:${region}`)
        .digest('hex');
      return getDb().trendItem.upsert({
        where: {
          sourceId_externalId_region: {
            sourceId: source.id,
            externalId: item.externalId,
            region,
          },
        },
        create: {
          sourceId: source.id,
          externalId: item.externalId,
          platform,
          kind: platform === 'INSTAGRAM' ? 'reel' : 'video',
          title: item.title.slice(0, 300),
          description: item.description?.slice(0, 1000) || null,
          url: item.url,
          thumbnailUrl: item.thumbnailUrl || null,
          authorName: item.authorName || null,
          region,
          keywords: [norm],
          views: BigInt(Math.max(0, Math.round(item.views || 0))),
          likes: BigInt(Math.max(0, Math.round(item.likes || 0))),
          comments: BigInt(Math.max(0, Math.round(item.comments || 0))),
          trendScore: item.trendScore || 0,
          contentHash: hash,
          lastSeenAt: now,
        },
        update: {
          views: BigInt(Math.max(0, Math.round(item.views || 0))),
          likes: BigInt(Math.max(0, Math.round(item.likes || 0))),
          comments: BigInt(Math.max(0, Math.round(item.comments || 0))),
          trendScore: item.trendScore || 0,
          lastSeenAt: now,
        },
      });
    })
  );
}

export async function runDeduplicatedApify<T>(
  key: string,
  fn: () => Promise<T>
): Promise<T> {
  const existing = inFlightRequests.get(key);
  if (existing) {
    duplicatesPrevented += 1;
    return existing as Promise<T>;
  }
  const promise = fn().finally(() => {
    inFlightRequests.delete(key);
  });
  inFlightRequests.set(key, promise);
  return promise;
}

export async function getDynamicResultLimit(platform: ApifyPlatform): Promise<number> {
  const [totalSpent, platformSpent] = await Promise.all([
    getMonthlySpendUsd(),
    getMonthlySpendUsd(platform),
  ]);
  const platformCap = platform === 'INSTAGRAM' ? IG_BUDGET_USD : FB_BUDGET_USD;
  const remainingTotal = Math.max(0, OPERATIONAL_CAP_USD - totalSpent);
  const remainingPlatform = Math.max(0, platformCap - platformSpent);
  const usable = Math.min(remainingTotal, remainingPlatform);
  if (usable < 0.025) return 0;
  const { daysRemaining } = getBillingCycleInfo();
  const dailyBudget = usable / Math.max(1, daysRemaining);
  const affordableToday = Math.floor(Math.max(dailyBudget, 0.05) / COST_PER_RESULT_USD);
  return Math.min(20, Math.max(5, affordableToday));
}

export async function reserveApifyBudget(
  platform: ApifyPlatform,
  estimatedResults: number
): Promise<{ reserved: boolean; reservationAmount: number; reason?: string }> {
  const estCost = estimatedResults * COST_PER_RESULT_USD;
  const source = await getOrCreateApifySource(platform);
  const cycleKey = currentMonthKey();

  return getDb().$transaction(async (tx) => {
    const allSources = await tx.trendSource.findMany({
      where: { key: { in: ['apify_instagram', 'apify_facebook'] } },
      select: { id: true },
    });
    const usageRows = await tx.apiUsage.findMany({
      where: { sourceId: { in: allSources.map((s: { id: string }) => s.id) }, date: cycleKey },
    });
    const totalSpent = usageRows.reduce((s: number, u: { costEstimate: number | null }) => s + (u.costEstimate || 0), 0);
    const platformSpent = usageRows
      .filter((u: { sourceId: string }) => u.sourceId === source.id)
      .reduce((s: number, u: { costEstimate: number | null }) => s + (u.costEstimate || 0), 0);

    const platformCap = platform === 'INSTAGRAM' ? IG_BUDGET_USD : FB_BUDGET_USD;
    if (totalSpent + estCost > OPERATIONAL_CAP_USD) {
      return { reserved: false, reservationAmount: 0, reason: `Operational cap ($${OPERATIONAL_CAP_USD.toFixed(2)}) reached.` };
    }
    if (platformSpent + estCost > platformCap) {
      return { reserved: false, reservationAmount: 0, reason: `${platform} cap ($${platformCap.toFixed(2)}) reached.` };
    }

    await tx.apiUsage.upsert({
      where: { sourceId_date: { sourceId: source.id, date: cycleKey } },
      create: { sourceId: source.id, date: cycleKey, unitsUsed: 0, costEstimate: estCost },
      update: { costEstimate: { increment: estCost } },
    });
    pendingReservedUsd += estCost;
    return { reserved: true, reservationAmount: estCost };
  });
}

export async function reconcileApifyReservation(
  platform: ApifyPlatform,
  reservedAmount: number,
  actualResults: number
): Promise<void> {
  const source = await getOrCreateApifySource(platform);
  const cycleKey = currentMonthKey();
  const actualCost = actualResults > 0 ? Math.max(0.005, actualResults * COST_PER_RESULT_USD) : 0;
  const delta = actualCost - reservedAmount;
  pendingReservedUsd = Math.max(0, pendingReservedUsd - reservedAmount);

  await getDb().apiUsage.update({
    where: { sourceId_date: { sourceId: source.id, date: cycleKey } },
    data: {
      unitsUsed: { increment: actualResults },
      costEstimate: { increment: delta },
    },
  }).catch(() => {});
}

export async function getApifyUsageStats() {
  const [totalSpent, igSpent, fbSpent] = await Promise.all([
    getMonthlySpendUsd(),
    getMonthlySpendUsd('INSTAGRAM'),
    getMonthlySpendUsd('FACEBOOK'),
  ]);
  const { cycleKey, nextRenewalDate, daysRemaining } = getBillingCycleInfo();
  return {
    monthlyAllowanceUsd: MONTHLY_ALLOWANCE_USD,
    operationalCapUsd: OPERATIONAL_CAP_USD,
    totalSpentUsd: Number(totalSpent.toFixed(4)),
    remainingUsd: Number(Math.max(0, OPERATIONAL_CAP_USD - totalSpent).toFixed(4)),
    pendingReservedUsd: Number(pendingReservedUsd.toFixed(4)),
    instagramSpentUsd: Number(igSpent.toFixed(4)),
    facebookSpentUsd: Number(fbSpent.toFixed(4)),
    cacheHits,
    cacheMisses,
    duplicatesPrevented,
    cacheTtlHours: CACHE_TTL_HOURS,
    cycleKey,
    nextRenewalDate,
    daysRemaining,
    warning80Percent: totalSpent >= OPERATIONAL_CAP_USD * 0.8,
  };
}
