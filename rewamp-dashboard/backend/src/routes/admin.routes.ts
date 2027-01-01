import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { getTrendingApiPrisma as getTrendingPrisma } from '../utils/trendingPrisma.js';
import {
  getNextMondayMidnightIST,
  isRefreshCurrentlyRunning,
  runWeeklyTrendingRefresh,
} from '../trending/weeklyMaintenance.js';
import { getTrendingSourcesHealth } from '../services/trendingRead.service.js';
import { getApifyUsageStats } from '../services/apify-budget-cache.service.js';

const router = Router();

// All admin routes require authenticated ADMIN role
router.use(requireAuth, requireRole('ADMIN'));

router.get('/apify-usage', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const stats = await getApifyUsageStats();
    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to load Apify usage' });
  }
});

router.get('/stats', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const [
      totalUsers,
      activeUsers,
      totalAccounts,
      totalVideos,
      totalConversations,
      unreadConversations,
      recentSyncJobs,
      failedSyncJobs,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { isActive: true } }),
      prisma.socialAccount.count(),
      prisma.socialVideo.count(),
      prisma.inboxConversation.count(),
      prisma.inboxConversation.count({ where: { status: 'UNREAD' } }),
      prisma.syncJob.count(),
      prisma.syncJob.count({ where: { status: 'FAILED' } }),
    ]);

    res.json({
      totalUsers,
      activeUsers,
      totalAccounts,
      totalVideos,
      totalConversations,
      unreadConversations,
      recentSyncJobs,
      failedSyncJobs,
      youtubeApiConfigured: Boolean(process.env.YOUTUBE_API_KEY),
      bufferApiConfigured: Boolean(process.env.BUFFER_API_KEY),
      googleOAuthConfigured: Boolean(
        process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ),
      linkedinOAuthConfigured: Boolean(
        process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET
      ),
      linkedinTokenConfigured: Boolean(process.env.LINKEDIN_ACCESS_TOKEN),
      facebookOAuthConfigured: Boolean(
        process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET
      ),
      facebookTokenConfigured: Boolean(process.env.FACEBOOK_ACCESS_TOKEN),
      instagramTokenConfigured: Boolean(process.env.INSTAGRAM_ACCESS_TOKEN),
    });
  } catch (err) {
    console.error('Admin stats error:', err);
    res.status(500).json({ error: 'Failed to load admin statistics' });
  }
});

router.get('/users', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        createdAt: true,
        _count: {
          select: { socialAccounts: true, contentDrafts: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ users });
  } catch (err) {
    console.error('Admin users list error:', err);
    res.status(500).json({ error: 'Failed to load users' });
  }
});

const createUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(80),
  password: z.string().min(6),
  role: z.enum(['ADMIN', 'USER']).default('USER'),
});

router.post('/users', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid user data', details: parsed.error.flatten() });
      return;
    }

    const { email, name, password, role } = parsed.data;
    const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (existing) {
      res.status(409).json({ error: 'User with this email already exists' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        email: email.toLowerCase(),
        name,
        passwordHash,
        role,
        workspaces: { create: { name: `${name}'s Workspace` } },
      },
      select: { id: true, email: true, name: true, role: true, isActive: true, createdAt: true },
    });

    await prisma.activityLog.create({
      data: {
        userId: req.user?.id,
        action: 'ADMIN_CREATED_USER',
        entityType: 'User',
        entityId: user.id,
        details: { email: user.email, role: user.role },
      },
    });

    res.status(201).json({ user });
  } catch (err) {
    console.error('Admin create user error:', err);
    res.status(500).json({ error: 'Failed to create user' });
  }
});

router.patch('/users/:id/status', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const { isActive } = req.body as { isActive?: boolean };
    if (typeof isActive !== 'boolean') {
      res.status(400).json({ error: 'isActive boolean is required' });
      return;
    }

    if (id === req.user?.id && !isActive) {
      res.status(400).json({ error: 'Cannot deactivate your own admin account' });
      return;
    }

    if (!isActive) {
      const targetUser = await prisma.user.findUnique({ where: { id }, select: { role: true, isActive: true } });
      if (targetUser?.role === 'ADMIN' && targetUser.isActive) {
        const activeAdmins = await prisma.user.count({ where: { role: 'ADMIN', isActive: true } });
        if (activeAdmins <= 1) {
          res.status(400).json({ error: 'Cannot deactivate the last active administrator' });
          return;
        }
      }
    }

    const user = await prisma.user.update({
      where: { id },
      data: { isActive },
      select: { id: true, email: true, name: true, role: true, isActive: true },
    });

    await prisma.activityLog.create({
      data: {
        userId: req.user?.id,
        action: isActive ? 'ADMIN_ACTIVATED_USER' : 'ADMIN_DEACTIVATED_USER',
        entityType: 'User',
        entityId: user.id,
      },
    });

    res.json({ user });
  } catch (err) {
    console.error('Admin toggle user status error:', err);
    res.status(500).json({ error: 'Failed to update user status' });
  }
});

router.patch('/users/:id/role', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const parsed = z.object({ role: z.enum(['ADMIN', 'USER']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid role. Must be ADMIN or USER.' });
      return;
    }

    const { role } = parsed.data;
    if (role !== 'ADMIN') {
      const targetUser = await prisma.user.findUnique({ where: { id }, select: { role: true, isActive: true } });
      if (targetUser?.role === 'ADMIN' && targetUser.isActive) {
        const activeAdmins = await prisma.user.count({ where: { role: 'ADMIN', isActive: true } });
        if (activeAdmins <= 1) {
          res.status(400).json({ error: 'Cannot remove the last active administrator' });
          return;
        }
      }
    }

    const user = await prisma.user.update({
      where: { id },
      data: { role },
      select: { id: true, email: true, name: true, role: true, isActive: true },
    });

    await prisma.activityLog.create({
      data: {
        userId: req.user?.id,
        action: 'ADMIN_UPDATED_USER_ROLE',
        entityType: 'User',
        entityId: user.id,
        metadata: { role },
      },
    });

    res.json({ user });
  } catch (err) {
    console.error('Admin update user role error:', err);
    res.status(500).json({ error: 'Failed to update user role' });
  }
});

router.get('/accounts', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const accounts = await prisma.socialAccount.findMany({
      include: {
        user: { select: { id: true, name: true, email: true } },
        _count: { select: { videos: true, conversations: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ accounts });
  } catch (err) {
    console.error('Admin accounts error:', err);
    res.status(500).json({ error: 'Failed to load connected accounts' });
  }
});

router.get('/sync-jobs', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const jobs = await prisma.syncJob.findMany({
      take: 50,
      include: {
        socialAccount: { select: { id: true, name: true, platform: true, handle: true } },
      },
      orderBy: { startedAt: 'desc' },
    });
    res.json({ jobs });
  } catch (err) {
    console.error('Admin sync jobs error:', err);
    res.status(500).json({ error: 'Failed to load sync jobs' });
  }
});

router.get('/logs', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const logs = await prisma.activityLog.findMany({
      take: 100,
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ logs });
  } catch (err) {
    console.error('Admin logs error:', err);
    res.status(500).json({ error: 'Failed to load activity logs' });
  }
});

router.get('/trending-health', async (_req: AuthRequest, res: Response): Promise<void> => {
  const health = await getTrendingSourcesHealth();
  res.json(health);
});

router.get('/trending-maintenance', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const db = getTrendingPrisma();
    if (!db) {
      res.status(503).json({ error: 'TRENDING_DATABASE_URL is not configured' });
      return;
    }

    const [totalTrendItems, totalKeywords, lastSuccess, logs] = await Promise.all([
      db.trendItem.count(),
      db.trendKeyword.count(),
      db.weeklyRefreshLog.findFirst({
        where: { status: 'SUCCEEDED' },
        orderBy: { completedAt: 'desc' },
      }),
      db.weeklyRefreshLog.findMany({
        orderBy: { startedAt: 'desc' },
        take: 15,
      }),
    ]);

    res.json({
      totalTrendItems,
      totalKeywords,
      lastSuccess,
      nextScheduledAt: getNextMondayMidnightIST(),
      isRunning: isRefreshCurrentlyRunning(),
      logs,
    });
  } catch (err) {
    console.error('Trending maintenance status error:', err);
    res.status(500).json({ error: 'Failed to load trending maintenance status' });
  }
});

router.post('/trending-maintenance/refresh', async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    if (isRefreshCurrentlyRunning()) {
      res.status(409).json({ error: 'A weekly trending refresh is already running.' });
      return;
    }
    const log = await runWeeklyTrendingRefresh();
    res.json({ ok: true, log });
  } catch (err) {
    console.error('Manual trending refresh error:', err);
    res.status(500).json({ error: (err as Error).message || 'Manual refresh failed' });
  }
});

export default router;
