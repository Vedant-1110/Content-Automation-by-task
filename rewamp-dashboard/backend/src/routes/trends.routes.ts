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
  try {
    const geo =
      typeof req.query.geo === 'string' && req.query.geo.trim()
        ? req.query.geo.trim().toUpperCase()
        : DEFAULT_TRENDING_REGION;
    const hours = typeof req.query.hours === 'string' ? Number(req.query.hours) || 24 : 24;
    const categoryId =
      typeof req.query.category === 'string' && req.query.category.trim()
        ? req.query.category.trim()
        : undefined;

    // Prefer fresh rows from trending_db when available
    const dbFeed = await queryTrendingItems({
      source: 'google_trends',
      region: geo,
      category: categoryId,
      sort: 'score',
      limit: 25,
    });

    if (dbFeed.available && dbFeed.items.length > 0 && !dbFeed.isStale) {
      res.json({
        ok: true,
        cached: true,
        fromTrendingDb: true,
        lastUpdatedAt: dbFeed.lastUpdatedAt,
        isStale: dbFeed.isStale,
        geo,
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

    const data = await getTrendingNow(geo, hours, categoryId);
    res.json({
      ok: true,
      fromTrendingDb: false,
      isStale: dbFeed.isStale,
      ...data,
      lastUpdatedAt: data.lastUpdatedAt || dbFeed.lastUpdatedAt,
    });
  } catch (err) {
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
