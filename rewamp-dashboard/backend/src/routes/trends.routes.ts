import { Router, Response } from 'express';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { runTrendDiscoveryForWorkspace } from '../services/trend-engine.service.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const workspaceId = req.user!.workspaceId;
    const { classification, search, savedOnly } = req.query as Record<string, string | undefined>;

    const where: Record<string, unknown> = { workspaceId, isDismissed: false };
    if (classification && classification !== 'ALL') {
      where.classification = classification;
    }
    if (savedOnly === 'true') {
      where.isSaved = true;
    }
    if (search?.trim()) {
      where.OR = [
        { title: { contains: search.trim(), mode: 'insensitive' } },
        { summary: { contains: search.trim(), mode: 'insensitive' } },
      ];
    }

    const [trends, totalCollected, emergingCount, rapidCount, lastJob, keywords] = await Promise.all([
      prisma.discoveredTrend.findMany({
        where,
        orderBy: [{ trendScore: 'desc' }, { createdAt: 'desc' }],
        take: 30,
      }),
      prisma.collectedContent.count({ where: { workspaceId } }),
      prisma.discoveredTrend.count({ where: { workspaceId, isDismissed: false, classification: 'Emerging' } }),
      prisma.discoveredTrend.count({ where: { workspaceId, isDismissed: false, classification: 'Rapidly Growing' } }),
      prisma.researchJob.findFirst({
        where: { workspaceId, status: 'SUCCESS' },
        orderBy: { completedAt: 'desc' },
      }),
      prisma.researchKeyword.findMany({
        where: { workspaceId, isActive: true },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    res.json({
      overview: {
        totalCollected,
        totalTrends: trends.length,
        emergingCount,
        rapidCount,
        lastResearchAt: lastJob?.completedAt || null,
      },
      keywords,
      trends,
    });
  } catch (err) {
    console.error('Get trends error:', err);
    res.status(500).json({ error: 'Failed to load discovered trends' });
  }
});

router.post('/run', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const result = await runTrendDiscoveryForWorkspace(req.user!.workspaceId, req.user!.id);
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error('Run trend discovery error:', err);
    res.status(500).json({ error: (err as Error).message || 'Trend discovery run failed' });
  }
});

router.patch('/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const { isSaved, isDismissed } = req.body as { isSaved?: boolean; isDismissed?: boolean };

    const existing = await prisma.discoveredTrend.findFirst({
      where: { id, workspaceId: req.user!.workspaceId },
    });
    if (!existing) {
      res.status(404).json({ error: 'Trend not found' });
      return;
    }

    const updated = await prisma.discoveredTrend.update({
      where: { id },
      data: {
        ...(typeof isSaved === 'boolean' ? { isSaved } : {}),
        ...(typeof isDismissed === 'boolean' ? { isDismissed } : {}),
      },
    });
    res.json({ trend: updated });
  } catch (err) {
    console.error('Update trend error:', err);
    res.status(500).json({ error: 'Failed to update trend' });
  }
});

router.get('/jobs', async (req: AuthRequest, res: Response): Promise<void> => {
  const jobs = await prisma.researchJob.findMany({
    where: { workspaceId: req.user!.workspaceId },
    orderBy: { startedAt: 'desc' },
    take: 20,
  });
  res.json({ jobs });
});

export default router;
