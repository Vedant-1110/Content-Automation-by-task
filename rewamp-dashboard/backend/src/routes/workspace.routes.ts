import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { getYouTubeCategories, searchYouTubeTrends, syncYouTubeAccount } from '../services/youtube.service.js';
import { clearInsightsCache, getInsightsMetrics } from '../services/insights-metrics.service.js';
import {
  captureWorkspaceSnapshots,
  getTimeVsViewsSeries,
  type AnalyticsTimeRange,
} from '../services/analytics-snapshots.service.js';

const router = Router();
router.use(requireAuth);

// Trend Discovery (YouTube Data API v3)
router.get('/trends/youtube', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { q, regionCode, categoryId, period, format, sortBy } = req.query as Record<string, string | undefined>;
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
    const sortedItems =
      sortBy === 'views'
        ? [...items].sort((a, b) => (Number(b.viewCount) || 0) - (Number(a.viewCount) || 0))
        : sortBy === 'likes'
          ? [...items].sort((a, b) => (Number(b.likeCount) || 0) - (Number(a.likeCount) || 0))
          : sortBy === 'both'
            ? [...items].sort(
                (a, b) =>
                  (Number(b.viewCount) || 0) + (Number(b.likeCount) || 0) * 10 -
                  ((Number(a.viewCount) || 0) + (Number(a.likeCount) || 0) * 10)
              )
            : items;
    res.json({ items: req.query.pool === 'creators' ? sortedItems : sortedItems.slice(0, 18), velocityNote: 'Views per day is an estimate based on total views and video age, not historical growth.' });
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

router.get('/analytics/timeseries', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const workspaceId = req.user!.workspaceId;
    const rangeRaw = String(req.query.range || '30d').toLowerCase();
    const range: AnalyticsTimeRange =
      rangeRaw === '24h' ||
      rangeRaw === '7d' ||
      rangeRaw === '30d' ||
      rangeRaw === '90d' ||
      rangeRaw === '12m' ||
      rangeRaw === 'custom'
        ? rangeRaw
        : '30d';

    const platform =
      typeof req.query.platform === 'string' && req.query.platform.trim()
        ? req.query.platform.trim()
        : 'all';
    const accountId =
      typeof req.query.accountId === 'string' && req.query.accountId.trim()
        ? req.query.accountId.trim()
        : 'all';
    const contentId =
      typeof req.query.contentId === 'string' && req.query.contentId.trim()
        ? req.query.contentId.trim()
        : 'all';
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;

    const payload = await getTimeVsViewsSeries({
      workspaceId,
      platform,
      accountId,
      contentId,
      range,
      startDate,
      endDate,
    });
    res.json(payload);
  } catch (err) {
    console.error('Time vs views timeseries error:', err);
    res.status(500).json({ error: 'Failed to load Time vs Views analytics' });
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
    await captureWorkspaceSnapshots(workspaceId).catch(() => {});
    res.json({ ok: true });
  } catch (err) {
    console.error('Refresh analytics error:', err);
    res.status(500).json({ error: 'Failed to refresh analytics' });
  }
});

// Home Workspace Aggregation (real DB records only; no dummy data)
router.get('/home', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const workspaceId = req.user!.workspaceId;
    const daysParam = Number(req.query.days);
    const days = daysParam === 7 || daysParam === 90 ? daysParam : 30;
    const since = new Date(Date.now() - days * 86_400_000);

    const [
      prefRecord,
      topicsRecord,
      nicheBrief,
      accounts,
      researchKeywordCount,
      draftRows,
      scheduledRows,
      publishedCount,
      recentPublishedOrScheduled,
      recentCommentExecs,
      recentActivities,
      recentInbox,
      videos,
      unreadInboxCount,
    ] = await Promise.all([
      prisma.onboardingPreference.findUnique({
        where: { workspaceId_userId: { workspaceId, userId } },
      }),
      prisma.onboardingTopic.findUnique({
        where: { workspaceId_userId: { workspaceId, userId } },
      }),
      prisma.nicheBrief.findFirst({
        where: { workspaceId, isCurrent: true, isArchived: false },
        select: {
          id: true,
          profileId: true,
          profileName: true,
          category: true,
          pillars: {
            select: { name: true, targetSharePercent: true },
            orderBy: { targetSharePercent: 'desc' },
          },
        },
        orderBy: [{ isActiveProfile: 'desc' }, { version: 'desc' }],
      }),
      prisma.socialAccount.findMany({
        where: { workspaceId },
        select: {
          id: true,
          platform: true,
          name: true,
          status: true,
          followerCount: true,
          lastSyncedAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.researchKeyword.count({ where: { workspaceId, isActive: true } }),
      prisma.$queryRaw<
        Array<{
          id: string;
          title: string;
          platform: string;
          updatedAt: Date;
          lastOpenSection: string | null;
          topic: string | null;
          hasScript: boolean;
          hasVideo: boolean;
          hasThumbnail: boolean;
          hasPersonalize: boolean;
          hasDetails: boolean;
          thumbnailUrl: string | null;
        }>
      >`
        SELECT
          c.id,
          c.title,
          c.platform::text AS platform,
          c."updatedAt",
          j.parsed->>'lastOpenSection' AS "lastOpenSection",
          NULLIF(trim(COALESCE(j.parsed->>'topic', '')), '') AS topic,
          (length(trim(COALESCE(j.parsed->>'script', j.parsed->>'finalScript', ''))) > 0) AS "hasScript",
          (length(trim(COALESCE(j.parsed->>'videoUrl', ''))) > 0) AS "hasVideo",
          (length(trim(COALESCE(j.parsed->>'thumbnailUrl', j.parsed->>'thumbnail', ''))) > 0) AS "hasThumbnail",
          (j.parsed->'personalize' IS NOT NULL AND j.parsed->'personalize'::text <> '{}') AS "hasPersonalize",
          (length(trim(COALESCE(j.parsed->>'caption', ''))) > 0) AS "hasDetails",
          CASE
            WHEN (j.parsed->>'thumbnailUrl') LIKE 'http%' OR (j.parsed->>'thumbnailUrl') LIKE '/api/media/%' THEN j.parsed->>'thumbnailUrl'
            WHEN (j.parsed->>'thumbnail') LIKE 'http%' OR (j.parsed->>'thumbnail') LIKE '/api/media/%' THEN j.parsed->>'thumbnail'
            ELSE NULL
          END AS "thumbnailUrl"
        FROM "ContentDraft" c
        LEFT JOIN LATERAL (
          SELECT CASE WHEN pg_input_is_valid(c.body, 'jsonb') THEN c.body::jsonb ELSE NULL END AS parsed
        ) j ON true
        WHERE c."workspaceId" = ${workspaceId}
          AND c.status = 'DRAFT'
          AND c.title NOT LIKE '__COMMENT_%'
        ORDER BY c."updatedAt" DESC
        LIMIT 8
      `,
      prisma.$queryRaw<
        Array<{
          id: string;
          title: string;
          platform: string;
          status: string;
          scheduledFor: Date | null;
          updatedAt: Date;
          thumbnailUrl: string | null;
        }>
      >`
        SELECT
          c.id,
          c.title,
          c.platform::text AS platform,
          c.status::text AS status,
          c."scheduledFor",
          c."updatedAt",
          CASE
            WHEN (j.parsed->>'thumbnailUrl') LIKE 'http%' OR (j.parsed->>'thumbnailUrl') LIKE '/api/media/%' THEN j.parsed->>'thumbnailUrl'
            WHEN (j.parsed->>'thumbnail') LIKE 'http%' OR (j.parsed->>'thumbnail') LIKE '/api/media/%' THEN j.parsed->>'thumbnail'
            ELSE NULL
          END AS "thumbnailUrl"
        FROM "ContentDraft" c
        LEFT JOIN LATERAL (
          SELECT CASE WHEN pg_input_is_valid(c.body, 'jsonb') THEN c.body::jsonb ELSE NULL END AS parsed
        ) j ON true
        WHERE c."workspaceId" = ${workspaceId}
          AND c.status = 'SCHEDULED'
          AND c."scheduledFor" IS NOT NULL
          AND c."scheduledFor" > NOW()
          AND c.title NOT LIKE '__COMMENT_%'
          AND NOT (
            j.parsed IS NOT NULL
            AND jsonb_typeof(j.parsed->'results') = 'object'
            AND EXISTS (
              SELECT 1 FROM jsonb_each(j.parsed->'results') r
              WHERE r.value->>'status' = 'success'
            )
            AND NOT EXISTS (
              SELECT 1 FROM jsonb_each(j.parsed->'results') r
              WHERE r.value->>'status' = 'scheduled'
            )
          )
        ORDER BY c."scheduledFor" ASC
        LIMIT 5
      `,
      prisma.contentDraft.count({
        where: {
          workspaceId,
          status: { in: ['PUBLISHED', 'SCHEDULED'] },
          NOT: { title: { startsWith: '__COMMENT_' } },
        },
      }),
      prisma.contentDraft.findMany({
        where: {
          workspaceId,
          status: { in: ['PUBLISHED', 'SCHEDULED', 'FAILED'] },
          NOT: { title: { startsWith: '__COMMENT_' } },
        },
        select: { id: true, title: true, status: true, platform: true, updatedAt: true, scheduledFor: true },
        orderBy: { updatedAt: 'desc' },
        take: 6,
      }),
      prisma.contentDraft.findMany({
        where: { workspaceId, title: { startsWith: '__COMMENT_EXEC__:' } },
        select: { id: true, title: true, status: true, platform: true, updatedAt: true, body: true },
        orderBy: { updatedAt: 'desc' },
        take: 5,
      }),
      prisma.activityLog.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 6,
      }),
      prisma.inboxConversation.findMany({
        where: { socialAccount: { workspaceId } },
        select: {
          id: true,
          platform: true,
          authorName: true,
          status: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: 'desc' },
        take: 4,
      }),
      prisma.socialVideo.findMany({
        where: {
          socialAccount: { workspaceId },
          publishedAt: { gte: since },
        },
        select: { viewCount: true, likeCount: true, commentCount: true },
      }),
      prisma.inboxConversation.count({
        where: { socialAccount: { workspaceId }, status: 'UNREAD' },
      }),
    ]);

    const prefObj =
      prefRecord?.data && typeof prefRecord.data === 'object'
        ? (prefRecord.data as Record<string, unknown>)
        : {};
    const topicsObj =
      topicsRecord?.data && typeof topicsRecord.data === 'object'
        ? (topicsRecord.data as Record<string, unknown>)
        : {};

    const skippedSteps = Array.isArray(prefObj.homeSkippedSteps)
      ? prefObj.homeSkippedSteps.filter((x): x is string => typeof x === 'string')
      : [];
    const checklistDismissed = Boolean(prefObj.homeChecklistDismissed);

    const draftCount = await prisma.contentDraft.count({
      where: { workspaceId, status: 'DRAFT', NOT: { title: { startsWith: '__COMMENT_' } } },
    });

    const drafts = draftRows.map((d) => {
      const completedSteps = [
        Boolean(d.topic),
        Boolean(d.hasPersonalize),
        Boolean(d.hasScript),
        Boolean(d.hasVideo),
        Boolean(d.hasThumbnail),
        Boolean(d.hasDetails),
      ].filter(Boolean).length;
      const contentType = d.hasVideo
        ? 'Video'
        : d.hasScript
          ? 'Script'
          : d.topic
            ? 'Idea'
            : 'Draft';
      return {
        id: d.id,
        title: d.title || 'Untitled post',
        platform: d.platform,
        updatedAt: d.updatedAt.toISOString(),
        lastOpenSection: d.lastOpenSection || 'script',
        completedSteps,
        totalSteps: 6,
        contentType,
        thumbnailUrl: d.thumbnailUrl,
      };
    });

    const preferencesCompleted = Boolean(
      (typeof prefObj.mainNiche === 'string' && prefObj.mainNiche.trim()) ||
        (typeof prefObj.fullName === 'string' && prefObj.fullName.trim())
    );
    const topicsCompleted = Boolean(
      nicheBrief ||
        (Array.isArray(topicsObj.interests) && topicsObj.interests.length > 0)
    );
    const accountConnected = accounts.some((a) => a.status === 'ACTIVE');
    const ideaDiscovered = Boolean(
      researchKeywordCount > 0 || drafts.some((d) => d.contentType !== 'Draft')
    );
    const firstPostCreated = draftCount > 0 || publishedCount > 0;

    const checklistSteps = [
      {
        id: 'preferences',
        label: 'Complete your creator preferences',
        completed: preferencesCompleted,
        skipped: skippedSteps.includes('preferences'),
        optional: false,
        href: '/onboarding',
      },
      {
        id: 'niche_topics',
        label: 'Create or select your niche',
        completed: topicsCompleted,
        skipped: skippedSteps.includes('niche_topics'),
        optional: false,
        href: '/dashboard/niches',
      },
      {
        id: 'connect_account',
        label: 'Connect a social media account',
        completed: accountConnected,
        skipped: skippedSteps.includes('connect_account'),
        optional: true,
        href: '/dashboard/settings?tab=accounts',
      },
      {
        id: 'discover_idea',
        label: 'Discover your first content idea',
        completed: ideaDiscovered,
        skipped: skippedSteps.includes('discover_idea'),
        optional: true,
        href: '/dashboard/trends',
      },
      {
        id: 'create_post',
        label: 'Create your first post',
        completed: firstPostCreated,
        skipped: skippedSteps.includes('create_post'),
        optional: false,
        href: '/dashboard/create',
      },
    ];

    const completedOrSkippedCount = checklistSteps.filter((s) => s.completed || s.skipped).length;

    // Build chronological real activity feed
    const activityItems: Array<{
      id: string;
      kind: 'published' | 'scheduled' | 'failed' | 'account' | 'automation' | 'inbox';
      title: string;
      detail: string;
      timestamp: string;
      href: string;
    }> = [];

    for (const item of recentPublishedOrScheduled) {
      const st = item.status;
      activityItems.push({
        id: `post-${item.id}`,
        kind: st === 'PUBLISHED' ? 'published' : st === 'FAILED' ? 'failed' : 'scheduled',
        title:
          st === 'PUBLISHED'
            ? `Published "${item.title}"`
            : st === 'FAILED'
              ? `Publish failed: "${item.title}"`
              : `Scheduled "${item.title}"`,
        detail: item.platform,
        timestamp: item.updatedAt.toISOString(),
        href: st === 'SCHEDULED' ? '/dashboard/content?tab=calendar' : '/dashboard/content',
      });
    }

    for (const exec of recentCommentExecs) {
      let ruleName = 'Comment automation';
      let keyword = '';
      try {
        const parsed = JSON.parse(exec.body) as { ruleName?: string; matchedKeyword?: string };
        if (parsed.ruleName) ruleName = parsed.ruleName;
        if (parsed.matchedKeyword) keyword = parsed.matchedKeyword;
      } catch {
        // ignore
      }
      activityItems.push({
        id: `auto-${exec.id}`,
        kind: 'automation',
        title: `${ruleName} ${exec.status === 'PUBLISHED' ? 'executed' : 'failed'}`,
        detail: `${exec.platform}${keyword ? ` · "${keyword}"` : ''}`,
        timestamp: exec.updatedAt.toISOString(),
        href: '/dashboard/inbox?tab=automations',
      });
    }

    for (const act of recentActivities) {
      if (!act.action.includes('ACCOUNT') && !act.action.includes('CONNECTED')) continue;
      const details = (act.details && typeof act.details === 'object' ? act.details : {}) as Record<
        string,
        unknown
      >;
      const accName = typeof details.name === 'string' ? details.name : act.entityType || 'Account';
      activityItems.push({
        id: `act-${act.id}`,
        kind: 'account',
        title: act.action.includes('DISCONNECTED')
          ? `Disconnected ${accName}`
          : `Connected ${accName}`,
        detail: typeof details.platform === 'string' ? details.platform : 'Account',
        timestamp: act.createdAt.toISOString(),
        href: '/dashboard/settings?tab=accounts',
      });
    }

    for (const conv of recentInbox) {
      activityItems.push({
        id: `inbox-${conv.id}`,
        kind: 'inbox',
        title: `New message from ${conv.authorName || 'Viewer'}`,
        detail: `${conv.platform} · ${conv.status}`,
        timestamp: conv.updatedAt.toISOString(),
        href: '/dashboard/inbox',
      });
    }

    activityItems.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    const totalViews = videos.reduce((s, v) => s + Number(v.viewCount), 0);
    const totalEngagement = videos.reduce((s, v) => s + v.likeCount + v.commentCount, 0);
    const totalFollowers = accounts.reduce((s, a) => s + a.followerCount, 0);
    const engagementRate = totalViews > 0 ? Number(((totalEngagement / totalViews) * 100).toFixed(2)) : null;

    let recommendation: {
      title: string;
      message: string;
      ctaLabel: string;
      href: string;
    } | null = null;

    const topPillar = nicheBrief?.pillars?.[0];
    if (!accountConnected) {
      recommendation = {
        title: 'Connect a publishing channel when you are ready',
        message:
          'You can brainstorm, write scripts, and save drafts right now. Connect YouTube, Instagram, or Facebook to unlock publishing and live performance tracking.',
        ctaLabel: 'Connect Account',
        href: '/dashboard/settings?tab=accounts',
      };
    } else if (drafts.length > 0 && drafts[0].completedSteps < 6) {
      recommendation = {
        title: `Finish "${drafts[0].title}"`,
        message: `You are ${drafts[0].completedSteps} of 6 steps into this draft (currently at ${drafts[0].lastOpenSection}). Pick right back up in the Composer.`,
        ctaLabel: 'Continue Draft',
        href: `/dashboard/composer/${drafts[0].id}`,
      };
    } else if (scheduledRows.length === 0 && topPillar) {
      recommendation = {
        title: `Create your next post around "${topPillar.name}" (${topPillar.targetSharePercent}% pillar)`,
        message: `Your active niche (${nicheBrief?.profileName || nicheBrief?.category}) prioritizes "${topPillar.name}". Create a post or schedule upcoming content.`,
        ctaLabel: 'Create a Post',
        href: '/dashboard/create',
      };
    } else if (scheduledRows.length === 0) {
      recommendation = {
        title: 'Keep your publishing cadence steady',
        message: 'You have no upcoming posts queued in the Content Calendar yet. Schedule a draft or generate a new post.',
        ctaLabel: 'Open Calendar',
        href: '/dashboard/content?tab=calendar',
      };
    } else if (engagementRate !== null && engagementRate < 3 && videos.length > 0) {
      recommendation = {
        title: 'Sharpen your opening hooks to lift engagement',
        message: `Your recent videos average ${engagementRate}% engagement across ${totalViews.toLocaleString()} views. Review top themes and tighten your first 3 seconds.`,
        ctaLabel: 'View Insights & Strategy',
        href: '/dashboard/insights?tab=strategy',
      };
    } else if (unreadInboxCount > 0) {
      recommendation = {
        title: `${unreadInboxCount} inbox conversation${unreadInboxCount === 1 ? '' : 's'} waiting for a reply`,
        message: 'Reply to viewer comments or turn on Comment-to-DM rules to boost audience engagement.',
        ctaLabel: 'Open Inbox',
        href: '/dashboard/inbox',
      };
    }

    res.json({
      isFirstTimeUser:
        completedOrSkippedCount < checklistSteps.length && draftCount === 0 && publishedCount === 0,
      checklist: {
        dismissed: checklistDismissed,
        completedCount: checklistSteps.filter((s) => s.completed).length,
        totalCount: checklistSteps.length,
        steps: checklistSteps,
      },
      counts: {
        drafts: draftCount,
        scheduled: scheduledRows.length,
        published: publishedCount,
        connectedAccounts: accounts.filter((a) => a.status === 'ACTIVE').length,
        unreadInbox: unreadInboxCount,
      },
      drafts,
      upcomingSchedule: scheduledRows.map((s) => ({
        id: s.id,
        title: s.title || 'Untitled post',
        platform: s.platform,
        status: s.status,
        scheduledAt: (s.scheduledFor || s.updatedAt).toISOString(),
        thumbnailUrl: s.thumbnailUrl,
      })),
      recentActivity: activityItems.slice(0, 8),
      performance: {
        days,
        hasConnectedAccounts: accounts.length > 0,
        hasVideoData: videos.length > 0,
        views: totalViews,
        engagement: totalEngagement,
        engagementRate,
        followers: totalFollowers,
        publishedVideos: videos.length,
        clicksSupported: false,
      },
      recommendation,
    });
  } catch (err) {
    console.error('Home dashboard error:', err);
    res.status(500).json({ error: 'Failed to load workspace home data' });
  }
});

router.patch('/home/checklist', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const body = z
      .object({
        skipStepId: z.string().optional(),
        dismissed: z.boolean().optional(),
      })
      .parse(req.body || {});

    const existing = await prisma.onboardingPreference.findUnique({
      where: {
        workspaceId_userId: { workspaceId: req.user!.workspaceId, userId: req.user!.id },
      },
    });
    const currentData =
      existing?.data && typeof existing.data === 'object'
        ? (existing.data as Record<string, unknown>)
        : {};
    const skipped = new Set<string>(
      Array.isArray(currentData.homeSkippedSteps)
        ? currentData.homeSkippedSteps.filter((x): x is string => typeof x === 'string')
        : []
    );
    if (body.skipStepId) skipped.add(body.skipStepId);

    const nextData = {
      ...currentData,
      homeSkippedSteps: Array.from(skipped),
      ...(typeof body.dismissed === 'boolean' ? { homeChecklistDismissed: body.dismissed } : {}),
    };

    await prisma.onboardingPreference.upsert({
      where: {
        workspaceId_userId: { workspaceId: req.user!.workspaceId, userId: req.user!.id },
      },
      create: {
        workspaceId: req.user!.workspaceId,
        userId: req.user!.id,
        data: nextData as never,
      },
      update: { data: nextData as never },
    });

    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Could not update checklist' });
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

router.patch('/studio/drafts/:id/decision', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    if (req.user!.role !== 'APPROVER' && req.user!.role !== 'ADMIN') {
      res.status(403).json({ error: 'Only an Approver or Admin can review drafts.' });
      return;
    }
    const id = String(req.params.id);
    const parsed = z
      .object({
        decision: z.enum(['approve', 'reject']),
        note: z.string().max(400).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid approval decision payload.' });
      return;
    }

    const existing = await prisma.contentDraft.findFirst({
      where: { id, workspaceId: req.user!.workspaceId },
    });
    if (!existing) {
      res.status(404).json({ error: 'Draft not found.' });
      return;
    }

    let nextBody = existing.body;
    try {
      const jsonBody = JSON.parse(existing.body) as Record<string, unknown>;
      if (jsonBody && typeof jsonBody === 'object' && !Array.isArray(jsonBody)) {
        nextBody = JSON.stringify({
          ...jsonBody,
          approvalStatus: parsed.data.decision === 'approve' ? 'APPROVED' : 'REJECTED',
          approvalNote: parsed.data.note?.trim() || undefined,
          reviewedBy: req.user!.id,
          reviewedAt: new Date().toISOString(),
        });
      }
    } catch {
      // Plain text draft body stays intact
    }

    const nextStatus =
      parsed.data.decision === 'approve'
        ? existing.scheduledFor
          ? 'SCHEDULED'
          : existing.status
        : 'DRAFT';

    const updated = await prisma.contentDraft.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        body: nextBody,
      },
    });
    res.json({ draft: updated, decision: parsed.data.decision });
  } catch (err) {
    console.error('Draft approval decision error:', err);
    res.status(500).json({ error: 'Failed to update approval decision' });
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
