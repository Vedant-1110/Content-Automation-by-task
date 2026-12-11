import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { syncYouTubeAccount } from '../services/youtube.service.js';

const router = Router();
router.use(requireAuth);

// A-01 & A-02: Daily Analytics Sync + Time-Series MetricPoint storage
router.post('/sync-daily', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const workspaceId = req.user!.workspaceId;
    const accounts = await prisma.socialAccount.findMany({
      where: { workspaceId, status: 'ACTIVE', platform: 'YOUTUBE' },
    });

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const settleCutoff = new Date(Date.now() - 48 * 60 * 60 * 1000);

    let syncedAccounts = 0;
    for (const acc of accounts) {
      await syncYouTubeAccount(acc.id).catch(() => {});
      const updated = await prisma.socialAccount.findUnique({ where: { id: acc.id } });
      if (updated) {
        await prisma.metricPoint.create({
          data: {
            workspaceId,
            socialAccountId: acc.id,
            metricKey: 'subscribers',
            value: updated.followerCount,
            periodStart: today,
            isSettled: today <= settleCutoff,
          },
        });
        syncedAccounts++;
      }
    }

    res.json({ ok: true, syncedAccounts });
  } catch (err) {
    console.error('Daily sync error:', err);
    res.status(500).json({ error: 'Daily analytics sync failed' });
  }
});

// A-03: Baseline Report
router.get('/baseline', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const workspaceId = req.user!.workspaceId;
    const videos = await prisma.socialVideo.findMany({
      where: { socialAccount: { workspaceId } },
      orderBy: { publishedAt: 'desc' },
    });

    const totalVideos = videos.length;
    const viewsList = videos.map((v) => Number(v.viewCount)).sort((a, b) => a - b);
    const medianViews =
      totalVideos === 0
        ? 0
        : totalVideos % 2 === 1
          ? viewsList[Math.floor(totalVideos / 2)]
          : Math.round((viewsList[totalVideos / 2 - 1] + viewsList[totalVideos / 2]) / 2);

    const totalLikes = videos.reduce((s, v) => s + v.likeCount, 0);
    const totalComments = videos.reduce((s, v) => s + v.commentCount, 0);

    res.json({
      totalVideos,
      medianViews,
      totalLikes,
      totalComments,
      dataQuality: totalVideos >= 5 ? 'Sufficient sample' : 'Low sample (< 5 videos)',
    });
  } catch (err) {
    console.error('Baseline error:', err);
    res.status(500).json({ error: 'Failed to compute baseline report' });
  }
});

// A-04: Best-Time-to-Post 7x24 Heatmap
router.get('/heatmap', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const workspaceId = req.user!.workspaceId;
    const videos = await prisma.socialVideo.findMany({
      where: { socialAccount: { workspaceId }, publishedAt: { not: null } },
      select: { publishedAt: true, viewCount: true },
    });

    const grid: Record<string, { day: number; hour: number; totalViews: number; count: number }> = {};
    for (const v of videos) {
      if (!v.publishedAt) continue;
      const d = new Date(v.publishedAt);
      const day = d.getDay();
      const hour = d.getHours();
      const key = `${day}-${hour}`;
      if (!grid[key]) grid[key] = { day, hour, totalViews: 0, count: 0 };
      grid[key].totalViews += Number(v.viewCount);
      grid[key].count += 1;
    }

    const cells = Object.values(grid).map((c) => ({
      day: c.day,
      hour: c.hour,
      avgViews: Math.round(c.totalViews / c.count),
      n: c.count,
    }));

    res.json({ cells, totalPosts: videos.length });
  } catch (err) {
    console.error('Heatmap error:', err);
    res.status(500).json({ error: 'Failed to build heatmap' });
  }
});

// A-05: Editable Insight Rules
router.get('/rules', async (req: AuthRequest, res: Response): Promise<void> => {
  const rules = await prisma.insightRule.findMany({
    where: { workspaceId: req.user!.workspaceId },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ rules });
});

const ruleSchema = z.object({
  name: z.string().min(2),
  metricKey: z.string().min(1),
  comparison: z.enum(['gt', 'lt']),
  threshold: z.number(),
  windowDays: z.number().int().min(1).max(365).default(30),
  decisionTemplate: z.string().min(3),
  severity: z.enum(['info', 'suggest', 'warning']).default('suggest'),
});

router.post('/rules', async (req: AuthRequest, res: Response): Promise<void> => {
  const parsed = ruleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid insight rule' });
    return;
  }
  const rule = await prisma.insightRule.create({
    data: { workspaceId: req.user!.workspaceId, ...parsed.data },
  });
  res.status(201).json({ rule });
});

// A-06: After-Post Tracker Snapshots
router.get('/snapshots', async (req: AuthRequest, res: Response): Promise<void> => {
  const videos = await prisma.socialVideo.findMany({
    where: { socialAccount: { workspaceId: req.user!.workspaceId } },
    orderBy: { publishedAt: 'desc' },
    take: 15,
  });

  const snapshots = videos.map((v) => ({
    videoId: v.id,
    title: v.title,
    publishedAt: v.publishedAt,
    views: Number(v.viewCount),
    likes: v.likeCount,
    comments: v.commentCount,
    status: v.publishedAt && Date.now() - new Date(v.publishedAt).getTime() > 48 * 3600 * 1000 ? 'settled' : 'unsettled',
  }));

  res.json({ snapshots });
});

export default router;
