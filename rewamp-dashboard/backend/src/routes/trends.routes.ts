import { Router, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { getKeywordTrends, getTrendingNow } from '../services/trends.service.js';
import {
  getTrendingSourcesHealth,
  queryTrendingItems,
  queryTrendingKeywords,
} from '../services/trendingRead.service.js';
import { DEFAULT_TRENDING_REGION, redactProviderSecrets } from '../trending/types.js';
import { runAllTrendingIngestion } from '../trending/autoRefresh.js';
import { emitNotification } from '../services/notification.service.js';
import { getTrendingApiPrisma } from '../utils/trendingPrisma.js';

const router = Router();

const trendsRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Too many trend requests. Please try again in a minute.' },
});

router.use(requireAuth, trendsRateLimiter);

/**
 * Paginated, filtered read API backed by trending_db.
 * Falls back gracefully when trending_db is unavailable.
 */
router.get('/feed', async (req: AuthRequest, res: Response) => {
  const sortParam = String(req.query.sort || 'score');
  const sort = sortParam === 'growth' || sortParam === 'recent' ? sortParam : 'score';

  const result = await queryTrendingItems({
    source: typeof req.query.source === 'string' ? req.query.source : undefined,
    platform: typeof req.query.platform === 'string' ? req.query.platform : undefined,
    region: typeof req.query.region === 'string' && req.query.region.trim()
      ? req.query.region
      : DEFAULT_TRENDING_REGION,
    category: typeof req.query.category === 'string' ? req.query.category : undefined,
    keyword: typeof req.query.keyword === 'string' ? req.query.keyword : undefined,
    startDate: typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
    endDate: typeof req.query.endDate === 'string' ? req.query.endDate : undefined,
    sort,
    page: typeof req.query.page === 'string' ? Number(req.query.page) : 1,
    limit: typeof req.query.limit === 'string' ? Number(req.query.limit) : 12,
  });

  res.json({ ok: true, ...result });
});

router.get('/item-history', async (req: AuthRequest, res: Response) => {
  try {
    const externalId = String(req.query.externalId || req.query.id || '').trim();
    const platformRaw = String(req.query.platform || '').trim().toUpperCase();
    const range = String(req.query.range || '7d').toLowerCase();
    if (!externalId) {
      res.status(400).json({ error: 'externalId is required' });
      return;
    }

    const db = getTrendingApiPrisma();
    if (!db) {
      res.json({ ok: true, snapshots: [], hasEnoughHistory: false });
      return;
    }

    const now = Date.now();
    const cutoff =
      range === '24h'
        ? new Date(now - 24 * 3600_000)
        : range === '7d'
          ? new Date(now - 7 * 86_400_000)
          : range === '30d'
            ? new Date(now - 30 * 86_400_000)
            : undefined;

    const platformFilter =
      platformRaw === 'YOUTUBE' || platformRaw === 'INSTAGRAM' || platformRaw === 'FACEBOOK'
        ? platformRaw
        : undefined;

    const items = await db.trendItem.findMany({
      where: {
        externalId,
        ...(platformFilter ? { platform: platformFilter } : {}),
      },
      select: {
        id: true,
        snapshots: {
          where: cutoff ? { capturedAt: { gte: cutoff } } : undefined,
          orderBy: { capturedAt: 'asc' },
          take: 120,
          select: {
            views: true,
            likes: true,
            comments: true,
            capturedAt: true,
          },
        },
      },
    });

    const merged = items.flatMap((it) => it.snapshots);
    merged.sort((a, b) => a.capturedAt.getTime() - b.capturedAt.getTime());

    const snapshots: Array<{
      capturedAt: string;
      views: number;
      likes: number;
      comments: number;
      viewsGained: number;
    }> = [];

    for (const snap of merged) {
      const views = Number(snap.views || 0);
      const prev = snapshots[snapshots.length - 1];
      const ts = snap.capturedAt.toISOString();
      if (prev && prev.capturedAt === ts) continue;
      snapshots.push({
        capturedAt: ts,
        views,
        likes: Number(snap.likes || 0),
        comments: Number(snap.comments || 0),
        viewsGained: prev ? views - prev.views : 0,
      });
    }

    res.json({
      ok: true,
      snapshots,
      hasEnoughHistory: snapshots.length >= 2,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to load item view history' });
  }
});

router.get('/keywords', async (req: AuthRequest, res: Response) => {
  const result = await queryTrendingKeywords({
    keyword: typeof req.query.keyword === 'string' ? req.query.keyword : undefined,
    region: typeof req.query.region === 'string' && req.query.region.trim()
      ? req.query.region
      : DEFAULT_TRENDING_REGION,
    limit: typeof req.query.limit === 'string' ? Number(req.query.limit) : 20,
  });

  res.json({ ok: true, ...result });
});

router.get('/item-history', async (req: AuthRequest, res: Response) => {
  try {
    const externalId = String(req.query.externalId || req.query.id || '').trim();
    const platformRaw = String(req.query.platform || '').trim().toUpperCase();
    const range = String(req.query.range || '7d').toLowerCase();
    if (!externalId) {
      res.status(400).json({ error: 'externalId is required' });
      return;
    }

    const db = getTrendingApiPrisma();
    if (!db) {
      res.json({ ok: true, snapshots: [], hasEnoughHistory: false });
      return;
    }

    const now = Date.now();
    const cutoff =
      range === '24h'
        ? new Date(now - 24 * 3600_000)
        : range === '7d'
          ? new Date(now - 7 * 86_400_000)
          : range === '30d'
            ? new Date(now - 30 * 86_400_000)
            : undefined;

    const platformFilter =
      platformRaw === 'YOUTUBE' || platformRaw === 'INSTAGRAM' || platformRaw === 'FACEBOOK'
        ? platformRaw
        : undefined;

    const items = await db.trendItem.findMany({
      where: {
        externalId,
        ...(platformFilter ? { platform: platformFilter } : {}),
      },
      select: {
        id: true,
        snapshots: {
          where: cutoff ? { capturedAt: { gte: cutoff } } : undefined,
          orderBy: { capturedAt: 'asc' },
          take: 120,
          select: {
            views: true,
            likes: true,
            comments: true,
            capturedAt: true,
          },
        },
      },
    });

    const merged = items.flatMap((it) => it.snapshots);
    merged.sort((a, b) => a.capturedAt.getTime() - b.capturedAt.getTime());

    const snapshots: Array<{
      capturedAt: string;
      views: number;
      likes: number;
      comments: number;
      viewsGained: number;
    }> = [];

    for (const snap of merged) {
      const views = Number(snap.views || 0);
      const prev = snapshots[snapshots.length - 1];
      const ts = snap.capturedAt.toISOString();
      if (prev && prev.capturedAt === ts) continue;
      snapshots.push({
        capturedAt: ts,
        views,
        likes: Number(snap.likes || 0),
        comments: Number(snap.comments || 0),
        viewsGained: prev ? views - prev.views : 0,
      });
    }

    res.json({
      ok: true,
      snapshots,
      hasEnoughHistory: snapshots.length >= 2,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to load item view history' });
  }
});

router.post('/refresh', async (req: AuthRequest, res: Response) => {
  try {
    const summary = await runAllTrendingIngestion('manual');
    void emitNotification({
      userId: req.user!.id,
      workspaceId: req.user!.workspaceId,
      type: 'info',
      category: 'trends',
      title: 'Trending topics updated',
      message: 'Fresh trending videos and keywords have been synced into your Discover feed.',
      link: '/dashboard/trends',
      dedupeKey: `trends-refresh:${req.user!.workspaceId}`,
    }).catch(() => {});
    res.json({ ok: true, ...summary });
  } catch (err) {
    const safeMsg = redactProviderSecrets((err as Error).message || 'Failed to refresh trends');
    res.status(502).json({ ok: false, error: safeMsg });
  }
});

router.get('/health', async (_req: AuthRequest, res: Response) => {
  const health = await getTrendingSourcesHealth();
  res.json({ ok: true, ...health });
});

router.get('/trending', async (req: AuthRequest, res: Response) => {
  const geo =
    typeof req.query.geo === 'string' && req.query.geo.trim()
      ? req.query.geo.trim().toUpperCase()
      : DEFAULT_TRENDING_REGION;
  const hours = typeof req.query.hours === 'string' ? Number(req.query.hours) || 24 : 24;
  const categoryId =
    typeof req.query.category === 'string' && req.query.category.trim()
      ? req.query.category.trim()
      : undefined;

  try {
    // Always call SerpAPI live for the Google Trends tab; only fall back to trending_db if SerpAPI fails
    const data = await getTrendingNow(geo, hours, categoryId);
    res.json({
      ok: true,
      fromTrendingDb: false,
      isStale: false,
      ...data,
    });
  } catch (err) {
    const dbFeed = await queryTrendingItems({
      source: 'google_trends',
      region: geo,
      category: categoryId,
      sort: 'score',
      limit: 25,
    }).catch(() => null);

    if (dbFeed?.available && dbFeed.items.length > 0) {
      res.json({
        ok: true,
        cached: true,
        fromTrendingDb: true,
        fallbackFromError: true,
        lastUpdatedAt: dbFeed.lastUpdatedAt,
        isStale: dbFeed.isStale,
        geo,
        source: 'trending_db (SerpAPI fallback)',
        trends: dbFeed.items.map((item) => ({
          query: item.title,
          searchVolume: Number(item.metrics?.searchVolume || 0) || undefined,
          increasePercentage: Number(item.metrics?.increasePercentage || 0) || undefined,
          categories: Array.isArray(item.metrics?.categories)
            ? (item.metrics.categories as string[])
            : item.category
              ? [item.category]
              : [],
          trendBreakdown: Array.isArray(item.metrics?.trendBreakdown)
            ? (item.metrics.trendBreakdown as string[])
            : [],
          serpapiLink: item.url,
        })),
      });
      return;
    }

    const safeMsg = redactProviderSecrets((err as Error).message || 'Failed to fetch trends');
    res.status(502).json({ ok: false, error: safeMsg });
  }
});

router.get('/search', async (req: AuthRequest, res: Response) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) {
      res.status(400).json({ ok: false, error: 'Query parameter "q" is required' });
      return;
    }
    const geo =
      typeof req.query.geo === 'string' && req.query.geo.trim()
        ? req.query.geo.trim().toUpperCase()
        : DEFAULT_TRENDING_REGION;
    const date = typeof req.query.date === 'string' ? req.query.date.trim() : '30d';
    const hl = typeof req.query.hl === 'string' ? req.query.hl.trim() : undefined;
    const cat = typeof req.query.category === 'string' ? req.query.category.trim() : undefined;
    const gprop = typeof req.query.gprop === 'string' ? req.query.gprop.trim() : undefined;
    const data = await getKeywordTrends({ q, geo, date, hl, cat, gprop });
    res.json({ ok: true, ...data });
  } catch (err) {
    const safeMsg = redactProviderSecrets((err as Error).message || 'Failed to search keyword trends');
    res.status(502).json({ ok: false, error: safeMsg });
  }
});

export default router;
