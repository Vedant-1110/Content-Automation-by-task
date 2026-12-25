import { getTrendingApiPrisma } from '../utils/trendingPrisma.js';
import { DEFAULT_TRENDING_REGION } from '../trending/types.js';
import { triggerBackgroundRefreshIfStale } from '../trending/autoRefresh.js';
import { searchYouTubeTrends } from './youtube.service.js';

export function serializeBigInt(val: bigint | number | null | undefined): number | string {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') return val;
  if (val <= BigInt(Number.MAX_SAFE_INTEGER) && val >= BigInt(Number.MIN_SAFE_INTEGER)) {
    return Number(val);
  }
  return val.toString();
}

export interface TrendingFeedQuery {
  source?: string;
  platform?: string;
  region?: string;
  category?: string;
  keyword?: string;
  startDate?: string;
  endDate?: string;
  sort?: 'score' | 'growth' | 'recent';
  page?: number;
  limit?: number;
}

export interface SerializedTrendItem {
  id: string;
  sourceKey: string;
  sourceName: string;
  externalId: string;
  platform: string;
  kind: string;
  title: string;
  description: string | null;
  url: string;
  thumbnailUrl: string | null;
  authorName: string | null;
  region: string;
  category: string | null;
  hashtags: string[];
  keywords: string[];
  views: number | string;
  likes: number | string;
  comments: number | string;
  shares: number | string;
  metrics: Record<string, unknown>;
  trendScore: number;
  confidenceScore: number;
  growthPercent: number;
  classification: string;
  publishedAt: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
}

function computeIsStale(lastUpdatedAt: Date | null): boolean {
  if (!lastUpdatedAt) return true;
  const staleHours = Math.max(1, Number(process.env.TRENDING_STALE_HOURS || 6));
  return Date.now() - lastUpdatedAt.getTime() > staleHours * 3_600_000;
}

export async function queryTrendingItems(query: TrendingFeedQuery): Promise<{
  available: boolean;
  message?: string;
  isStale: boolean;
  lastUpdatedAt: string | null;
  region: string;
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  items: SerializedTrendItem[];
}> {
  const region = (query.region || DEFAULT_TRENDING_REGION).trim().toUpperCase() || 'IN';
  const page = Math.max(1, Math.floor(Number(query.page || 1)));
  const limit = Math.min(50, Math.max(1, Math.floor(Number(query.limit || 12))));

  const db = getTrendingApiPrisma();
  if (!db) {
    return {
      available: false,
      message: 'trending_db is not configured (TRENDING_DATABASE_URL / TRENDING_API_DATABASE_URL missing).',
      isStale: true,
      lastUpdatedAt: null,
      region,
      page,
      limit,
      total: 0,
      totalPages: 0,
      items: [],
    };
  }

  try {
    const where: Record<string, unknown> = { region };
    if (query.source && query.source !== 'all') {
      where.source = { key: query.source.trim().toLowerCase() };
    }
    if (query.platform && query.platform !== 'all') {
      where.platform = query.platform.trim().toUpperCase();
    }
    const andClauses: Array<Record<string, unknown>> = [];
    if (query.category && query.category !== 'all' && query.category.trim()) {
      const cat = query.category.trim();
      andClauses.push({
        OR: [
          { category: { contains: cat, mode: 'insensitive' } },
          { title: { contains: cat, mode: 'insensitive' } },
          { description: { contains: cat, mode: 'insensitive' } },
          { hashtags: { has: cat.toLowerCase().replace(/^#/, '') } },
          { keywords: { has: cat.toLowerCase() } },
        ],
      });
    }
    if (query.keyword?.trim()) {
      const kw = query.keyword.trim();
      andClauses.push({
        OR: [
          { title: { contains: kw, mode: 'insensitive' } },
          { description: { contains: kw, mode: 'insensitive' } },
          { hashtags: { has: kw.toLowerCase().replace(/^#/, '') } },
          { keywords: { has: kw.toLowerCase() } },
        ],
      });
    }
    if (andClauses.length > 0) {
      where.AND = andClauses;
    }
    const latestAgg = await db.trendItem.aggregate({
      where: { region },
      _max: { lastSeenAt: true },
    });
    const lastUpdatedDate = latestAgg._max.lastSeenAt ?? null;

    if (query.startDate || query.endDate) {
      const dateFilter: Record<string, Date> = {};
      if (query.startDate) dateFilter.gte = new Date(query.startDate);
      if (query.endDate) dateFilter.lte = new Date(`${query.endDate}T23:59:59.999Z`);
      where.lastSeenAt = dateFilter;
    } else if (lastUpdatedDate) {
      // Show only trends active in the latest 24h ingestion window so old stale items don't linger
      where.lastSeenAt = { gte: new Date(lastUpdatedDate.getTime() - 24 * 3_600_000) };
    }

    const orderBy =
      query.sort === 'growth'
        ? [{ growthPercent: 'desc' as const }, { trendScore: 'desc' as const }]
        : query.sort === 'recent'
          ? [{ publishedAt: 'desc' as const }, { lastSeenAt: 'desc' as const }]
          : [{ trendScore: 'desc' as const }, { lastSeenAt: 'desc' as const }];

    const [total, rows] = await Promise.all([
      db.trendItem.count({ where }),
      db.trendItem.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          source: { select: { key: true, name: true } },
        },
      }),
    ]);
    const items: SerializedTrendItem[] = rows.map((r) => ({
      id: r.id,
      sourceKey: r.source.key,
      sourceName: r.source.name,
      externalId: r.externalId,
      platform: r.platform,
      kind: r.kind,
      title: r.title,
      description: r.description,
      url: r.url,
      thumbnailUrl: r.thumbnailUrl,
      authorName: r.authorName,
      region: r.region,
      category: r.category,
      hashtags: r.hashtags,
      keywords: r.keywords,
      views: serializeBigInt(r.views),
      likes: serializeBigInt(r.likes),
      comments: serializeBigInt(r.comments),
      shares: serializeBigInt(r.shares),
      metrics: (r.metrics as Record<string, unknown>) || {},
      trendScore: r.trendScore,
      confidenceScore: r.confidenceScore,
      growthPercent: r.growthPercent,
      classification: r.classification,
      publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
      firstSeenAt: r.firstSeenAt.toISOString(),
      lastSeenAt: r.lastSeenAt.toISOString(),
    }));

    const isStale = computeIsStale(lastUpdatedDate);
    if (isStale) {
      void triggerBackgroundRefreshIfStale();
    }

    const searchTerm = [query.category !== 'all' ? query.category : '', query.keyword]
      .map((s) => (s || '').trim())
      .filter(Boolean)
      .join(' ');
    const allowsYouTube =
      (!query.source || query.source === 'all' || query.source === 'youtube') &&
      (!query.platform || query.platform === 'all' || query.platform.toUpperCase() === 'YOUTUBE');

    if (items.length === 0 && searchTerm && allowsYouTube && page === 1) {
      try {
        const liveYt = await searchYouTubeTrends({
          query: searchTerm,
          regionCode: region,
          maxResults: limit,
        });
        const nowIso = new Date().toISOString();
        const liveItems: SerializedTrendItem[] = liveYt.map((v, idx) => ({
          id: `yt-live-${v.id || idx}`,
          sourceKey: 'youtube',
          sourceName: 'YouTube Data API v3',
          externalId: String(v.id || idx),
          platform: 'YOUTUBE',
          kind: 'video',
          title: v.title || 'Untitled YouTube Video',
          description: null,
          url: v.url || `https://www.youtube.com/watch?v=${v.id}`,
          thumbnailUrl: v.thumbnailUrl || null,
          authorName: v.channelTitle || null,
          region,
          category: query.category?.trim() || null,
          hashtags: [],
          keywords: [searchTerm.toLowerCase()],
          views: Number(v.viewCount || 0),
          likes: Number(v.likeCount || 0),
          comments: Number(v.commentCount || 0),
          shares: 0,
          metrics: {
            engagementRate: v.engagementRate ?? 0,
            viewsPerDay: v.viewsPerDay ?? 0,
          },
          trendScore: Math.round((v.trendScore ?? 0) * 100) / 100,
          confidenceScore: 80,
          growthPercent: 0,
          classification: 'new',
          publishedAt: v.publishedAt || null,
          firstSeenAt: nowIso,
          lastSeenAt: nowIso,
        }));
        if (liveItems.length > 0) {
          return {
            available: true,
            isStale: false,
            lastUpdatedAt: nowIso,
            region,
            page: 1,
            limit,
            total: liveItems.length,
            totalPages: 1,
            items: liveItems,
          };
        }
      } catch {
        // fall through to empty DB response
      }
    }

    return {
      available: true,
      isStale,
      lastUpdatedAt: lastUpdatedDate ? lastUpdatedDate.toISOString() : null,
      region,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      items,
    };
  } catch {
    return {
      available: false,
      message: 'Trending database is temporarily unavailable.',
      isStale: true,
      lastUpdatedAt: null,
      region,
      page,
      limit,
      total: 0,
      totalPages: 0,
      items: [],
    };
  }
}

export async function queryTrendingKeywords(params: {
  keyword?: string;
  region?: string;
  limit?: number;
}) {
  const region = (params.region || DEFAULT_TRENDING_REGION).trim().toUpperCase() || 'IN';
  const limit = Math.min(50, Math.max(1, Number(params.limit || 20)));
  const db = getTrendingApiPrisma();
  if (!db) {
    return { available: false, message: 'trending_db is not configured.', region, keywords: [] };
  }

  try {
    const rows = await db.trendKeyword.findMany({
      where: {
        region,
        ...(params.keyword?.trim()
          ? { keyword: { contains: params.keyword.trim(), mode: 'insensitive' } }
          : {}),
      },
      orderBy: { capturedAt: 'desc' },
      take: limit,
    });

    return {
      available: true,
      region,
      keywords: rows.map((k) => ({
        id: k.id,
        keyword: k.keyword,
        region: k.region,
        capturedAt: k.capturedAt.toISOString(),
        interestScore: k.interestScore,
        interestOverTime: k.interestOverTime,
        relatedQueries: k.relatedQueries,
        isRising: k.isRising,
      })),
    };
  } catch {
    return {
      available: false,
      message: 'Trending database is temporarily unavailable.',
      region,
      keywords: [],
    };
  }
}

export async function getTrendingSourcesHealth() {
  const db = getTrendingApiPrisma();
  if (!db) {
    return {
      available: false,
      message: 'trending_db is not configured.',
      sources: [],
    };
  }

  try {
    const today = new Date().toISOString().slice(0, 10);
    const sources = await db.trendSource.findMany({
      orderBy: { key: 'asc' },
      include: {
        runs: {
          orderBy: { startedAt: 'desc' },
          take: 5,
        },
        usage: {
          where: { date: today },
          take: 1,
        },
        _count: {
          select: { items: true, targets: true },
        },
      },
    });

    return {
      available: true,
      sources: sources.map((s) => {
        const lastSuccess = s.runs.find((r) => r.status === 'SUCCEEDED' || r.status === 'PARTIAL') || null;
        const recentFailures = s.runs.filter((r) => r.status === 'FAILED').length;
        const latestRun = s.runs[0] || null;
        return {
          id: s.id,
          key: s.key,
          name: s.name,
          isActive: s.isActive,
          pollIntervalMin: s.pollIntervalMin,
          dailyQuotaLimit: s.dailyQuotaLimit,
          lastRunAt: s.lastRunAt ? s.lastRunAt.toISOString() : null,
          lastSuccessfulRunAt: lastSuccess?.finishedAt ? lastSuccess.finishedAt.toISOString() : null,
          latestStatus: latestRun?.status || null,
          latestError: latestRun?.errorMessage || null,
          recentFailures,
          todayUnitsUsed: s.usage[0]?.unitsUsed ?? 0,
          todayCostEstimate: s.usage[0]?.costEstimate ?? 0,
          storedItemsCount: s._count.items,
          activeTargetsCount: s._count.targets,
        };
      }),
    };
  } catch {
    return {
      available: false,
      message: 'Trending database is temporarily unavailable.',
      sources: [],
    };
  }
}
