import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { getYouTubeCategories, searchYouTubeTrends, syncYouTubeAccount } from '../services/youtube.service.js';
import { clearInsightsCache, getInsightsMetrics } from '../services/insights-metrics.service.js';

const router = Router();
router.use(requireAuth);

// Trend Discovery (YouTube Data API v3)
router.get('/trends/youtube', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { q, regionCode, categoryId, period, format } = req.query as Record<string, string | undefined>;
    const days = period === '24h' ? 1 : period === '30d' ? 30 : period === '90d' ? 90 : period === '7d' ? 7 : undefined;
    const items = await searchYouTubeTrends({
      query: q,
      regionCode: regionCode === 'WW' ? undefined : regionCode || 'IN',
      videoCategoryId: categoryId,
      publishedBefore: req.query.end ? new Date(String(req.query.end)+'T23:59:59Z').toISOString():undefined,
      publishedAfter: req.query.start ? new Date(String(req.query.start)).toISOString():days ? new Date(Date.now() - days * 86_400_000).toISOString() : undefined,
      format: format === 'shorts' || format === 'long' ? format : 'all',
      maxResults: 50,
    });
    res.json({ items: req.query.pool === 'creators' ? items : items.slice(0, 18), velocityNote: 'Views per day is an estimate based on total views and video age, not historical growth.' });
  } catch (err) {
    console.error('Trends error:', err);
    res.status(500).json({ error: (err as Error).message || 'Failed to fetch YouTube trends' });
  }
});

router.get('/trends/categories', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { regionCode } = req.query as { regionCode?: string };
    const categories = await getYouTubeCategories(regionCode || 'IN');
    res.json({ categories });
  } catch (err) {
    console.error('Categories error:', err);
    res.status(500).json({ error: (err as Error).message || 'Failed to load categories' });
  }
});

// Analytics Overview (Real collected data from PostgreSQL)
router.get('/analytics/overview', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { accountId } = req.query as { accountId?: string };
    const accountFilter =
      accountId && accountId !== 'all'
        ? { id: accountId, workspaceId: req.user!.workspaceId }
        : { workspaceId: req.user!.workspaceId };

    const accounts = await prisma.socialAccount.findMany({
      where: accountFilter,
      include: { youtubeChannel: true },
    });

    const accountIds = accounts.map((a) => a.id);

    const [videos, unreadInboxCount, totalInboxCount] = await Promise.all([
      prisma.socialVideo.findMany({
        where: { socialAccountId: { in: accountIds } },
        orderBy: { publishedAt: 'desc' },
        take: 20,
      }),
      prisma.inboxConversation.count({
        where: { socialAccountId: { in: accountIds }, status: 'UNREAD' },
      }),
      prisma.inboxConversation.count({
        where: { socialAccountId: { in: accountIds } },
      }),
    ]);

    const totalSubscribers = accounts.reduce((sum, a) => sum + a.followerCount, 0);
    const totalViews = videos.reduce((sum, v) => sum + Number(v.viewCount), 0);
    const totalLikes = videos.reduce((sum, v) => sum + v.likeCount, 0);

    res.json({
      summary: {
        connectedAccounts: accounts.length,
        totalSubscribers,
        totalViews,
        totalLikes,
        totalVideos: videos.length,
        unreadInboxCount,
        totalInboxCount,
      },
      accounts,
      recentVideos: videos,
    });
  } catch (err) {
    console.error('Analytics overview error:', err);
    res.status(500).json({ error: 'Failed to load analytics' });
  }
});

// Profile analysis data assembled from connected-account and stored analytics records.
router.get('/analytics/profile', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const accountId = typeof req.query.accountId === 'string' && req.query.accountId !== 'all' ? req.query.accountId : undefined;
    const platformFilter = typeof req.query.platform === 'string' && req.query.platform !== 'all' ? req.query.platform.toUpperCase() : undefined;
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const days = Number(req.query.days) === 7 || Number(req.query.days) === 90 ? Number(req.query.days) : 30;
    const end = new Date();
    const start = new Date(end.getTime() - days * 86_400_000);
    const accounts = await prisma.socialAccount.findMany({
      where: {
        workspaceId: req.user!.workspaceId,
        ...(accountId ? { id: accountId } : {}),
        ...(platformFilter ? { platform: platformFilter as 'YOUTUBE' | 'INSTAGRAM' | 'FACEBOOK' | 'LINKEDIN' | 'X' } : {}),
      },
      select: {
        id: true,
        name: true,
        platform: true,
        externalId: true,
        followerCount: true,
        lastSyncedAt: true,
        accessTokenEncrypted: true,
        refreshTokenEncrypted: true,
        connectionType: true,
      },
    });
    const accountIds = accounts.map((account) => account.id);
    const [videos, metricPoints, liveMetrics] = await Promise.all([
      prisma.socialVideo.findMany({
        where: { socialAccountId: { in: accountIds }, publishedAt: { gte: start, lte: end } },
        include: { socialAccount: { select: { platform: true, name: true } } },
        orderBy: { publishedAt: 'desc' },
      }),
      prisma.metricPoint.findMany({
        where: { workspaceId: req.user!.workspaceId, socialAccountId: { in: accountIds }, periodStart: { gte: start, lte: end } },
        orderBy: { periodStart: 'asc' },
      }),
      getInsightsMetrics({
        workspaceId: req.user!.workspaceId,
        accounts,
        days,
        forceRefresh,
      }),
    ]);

    const totals = videos.reduce(
      (sum, video) => ({
        views: sum.views + Number(video.viewCount),
        likes: sum.likes + video.likeCount,
        comments: sum.comments + video.commentCount,
      }),
      { views: 0, likes: 0, comments: 0 }
    );
    const seriesMap = new Map<string, { views: number; likes: number; comments: number; followers: number | null }>();
    for (const video of videos) {
      const key = (video.publishedAt || video.createdAt).toISOString().slice(0, 10);
      const item = seriesMap.get(key) || { views: 0, likes: 0, comments: 0, followers: null };
      item.views += Number(video.viewCount);
      item.likes += video.likeCount;
      item.comments += video.commentCount;
      seriesMap.set(key, item);
    }
    for (const point of metricPoints.filter((item) => item.metricKey === 'subscribers' || item.metricKey === 'followers')) {
      const key = point.periodStart.toISOString().slice(0, 10);
      const item = seriesMap.get(key) || { views: 0, likes: 0, comments: 0, followers: null };
      item.followers = (item.followers || 0) + point.value;
      seriesMap.set(key, item);
    }
    const publishedCount = videos.length;
    const engagementRate = totals.views ? ((totals.likes + totals.comments) / totals.views) * 100 : null;
    const topContent = videos.slice(0, 10).map((video) => ({
      id: video.id,
      title: video.title,
      platform: video.socialAccount.platform,
      accountName: video.socialAccount.name,
      thumbnailUrl: video.thumbnailUrl,
      publishedAt: video.publishedAt,
      views: Number(video.viewCount),
      likes: video.likeCount,
      comments: video.commentCount,
      engagementRate: Number(video.viewCount) ? ((video.likeCount + video.commentCount) / Number(video.viewCount)) * 100 : null,
      url: video.url,
    }));

    const publicAccounts = accounts.map(({ id, name, platform, followerCount, lastSyncedAt }) => ({
      id,
      name,
      platform,
      followerCount,
      lastSyncedAt,
    }));

    res.json({
      range: { start, end, days },
      accounts: publicAccounts,
      summary: {
        followers: liveMetrics.currentFollowers,
        views: totals.views,
        likes: totals.likes,
        comments: totals.comments,
        shares: liveMetrics.shares,
        sharesPartial: liveMetrics.sharesPartial,
        engagementRate,
        publishedContent: publishedCount,
        growthPercentage: liveMetrics.growthPercentage,
        netGrowth: liveMetrics.netGrowth,
        startingFollowers: liveMetrics.startingFollowers,
      },
      platformStatuses: liveMetrics.platformStatuses,
      reconnectHints: liveMetrics.reconnectHints,
      series: Array.from(seriesMap.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, ...value })),
      platformPerformance: Object.values(
        videos.reduce((map, video) => {
          const key = video.socialAccount.platform;
          const item = map[key] || { platform: key, views: 0, likes: 0, comments: 0, content: 0 };
          item.views += Number(video.viewCount);
          item.likes += video.likeCount;
          item.comments += video.commentCount;
          item.content += 1;
          map[key] = item;
          return map;
        }, {} as Record<string, { platform: string; views: number; likes: number; comments: number; content: number }>)
      ),
      topContent,
      unavailable: [
        ...(liveMetrics.shares === null ? ['shares'] : []),
        ...(liveMetrics.growthPercentage === null ? ['growthPercentage'] : []),
        'audienceDemographics',
        'audienceLocation',
        'activeAudienceTimes',
      ],
    });
  } catch (err) {
    console.error('Profile analytics error:', err);
    res.status(500).json({ error: 'Failed to load profile analytics' });
  }
});

router.post('/analytics/refresh', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const workspaceId = req.user!.workspaceId;
    clearInsightsCache(workspaceId);
    const ytAccounts = await prisma.socialAccount.findMany({
      where: { workspaceId, status: 'ACTIVE', platform: 'YOUTUBE' },
      select: { id: true },
    });
    await Promise.all(ytAccounts.map((a) => syncYouTubeAccount(a.id).catch(() => {})));
    res.json({ ok: true });
  } catch (err) {
    console.error('Refresh analytics error:', err);
    res.status(500).json({ error: 'Failed to refresh analytics' });
  }
});

// Content Studio Drafts
router.get('/studio/drafts', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const drafts = await prisma.contentDraft.findMany({
      where: { workspaceId: req.user!.workspaceId },
      include: {
        socialAccount: { select: { id: true, name: true, platform: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
    res.json({ drafts });
  } catch (err) {
    console.error('List drafts error:', err);
    res.status(500).json({ error: 'Failed to load drafts' });
  }
});

const draftSchema = z.object({
  title: z.string().min(1).max(200),
  body: z.string().min(1),
  platform: z.enum(['YOUTUBE', 'INSTAGRAM', 'FACEBOOK', 'LINKEDIN', 'X']).default('YOUTUBE'),
  socialAccountId: z.string().optional(),
  scheduledFor: z.string().optional(),
});

router.post('/studio/drafts', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = draftSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid draft data' });
      return;
    }

    const draft = await prisma.contentDraft.create({
      data: {
        workspaceId: req.user!.workspaceId,
        userId: req.user!.id,
        title: parsed.data.title,
        body: parsed.data.body,
        platform: parsed.data.platform,
        socialAccountId: parsed.data.socialAccountId || null,
        scheduledFor: parsed.data.scheduledFor ? new Date(parsed.data.scheduledFor) : null,
        status: parsed.data.scheduledFor ? 'SCHEDULED' : 'DRAFT',
      },
    });
    res.status(201).json({ draft });
  } catch (err) {
    console.error('Create draft error:', err);
    res.status(500).json({ error: 'Failed to save draft' });
  }
});

// Notifications
router.get('/notifications', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const notifications = await prisma.notification.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    res.json({ notifications });
  } catch (err) {
    console.error('Notifications error:', err);
    res.status(500).json({ error: 'Failed to load notifications' });
  }
});

export default router;
