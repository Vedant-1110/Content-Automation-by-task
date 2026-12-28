import { Router, type Response } from 'express';
import { z } from 'zod';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { prisma } from '../utils/prisma.js';
import {
  getUserNotificationPreferences,
  subscribeUserNotifications,
  updateUserNotificationPreferences,
} from '../services/notification.service.js';

const router = Router();

// Allow SSE EventSource requests authenticated with ?token=<jwt>
router.use((req, _res, next) => {
  if (!req.headers.authorization && typeof req.query.token === 'string' && req.query.token.trim()) {
    req.headers.authorization = `Bearer ${req.query.token.trim()}`;
  }
  next();
});
router.use(requireAuth);

router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
    const category =
      typeof req.query.category === 'string' && req.query.category.trim()
        ? req.query.category.trim().toLowerCase()
        : undefined;
    const unreadOnly = req.query.unreadOnly === 'true';

    const where = {
      userId: req.user!.id,
      ...(category && category !== 'all' ? { category } : {}),
      ...(unreadOnly ? { isRead: false } : {}),
    };

    const [items, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
      }),
      prisma.notification.count({
        where: { userId: req.user!.id, isRead: false },
      }),
    ]);

    res.json({
      notifications: items.map((n) => ({ ...n, read: n.isRead })),
      unreadCount,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to load notifications' });
  }
});

router.get('/stream', (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, userId })}\n\n`);

  const unsubscribe = subscribeUserNotifications(userId, res);
  const keepalive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepalive);
      unsubscribe();
    }
  }, 25_000);

  req.on('close', () => {
    clearInterval(keepalive);
    unsubscribe();
  });
});

router.patch('/:id/read', async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const updated = await prisma.notification.updateMany({
      where: { id, userId: req.user!.id },
      data: { isRead: true },
    });
    if (updated.count === 0) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }
    const unreadCount = await prisma.notification.count({
      where: { userId: req.user!.id, isRead: false },
    });
    res.json({ ok: true, unreadCount });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to mark notification as read' });
  }
});

router.post('/read-all', async (req: AuthRequest, res: Response) => {
  try {
    await prisma.notification.updateMany({
      where: { userId: req.user!.id, isRead: false },
      data: { isRead: true },
    });
    res.json({ ok: true, unreadCount: 0 });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to mark all as read' });
  }
});

router.delete('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const deleted = await prisma.notification.deleteMany({
      where: { id, userId: req.user!.id },
    });
    if (deleted.count === 0) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }
    const unreadCount = await prisma.notification.count({
      where: { userId: req.user!.id, isRead: false },
    });
    res.json({ ok: true, unreadCount });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to delete notification' });
  }
});

router.get('/preferences', async (req: AuthRequest, res: Response) => {
  try {
    const preferences = await getUserNotificationPreferences(req.user!.id, req.user!.workspaceId);
    res.json({ preferences });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to load preferences' });
  }
});

const preferencesPatchSchema = z.object({
  inAppAlerts: z.boolean().optional(),
  emailAlerts: z.boolean().optional(),
  weeklyDigest: z.boolean().optional(),
  frequency: z.enum(['instant', 'daily', 'weekly']).optional(),
  categories: z
    .object({
      content: z.boolean().optional(),
      publishing: z.boolean().optional(),
      inbox: z.boolean().optional(),
      accounts: z.boolean().optional(),
      trends: z.boolean().optional(),
    })
    .optional(),
});

router.put('/preferences', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = preferencesPatchSchema.parse(req.body || {});
    const current = await getUserNotificationPreferences(req.user!.id, req.user!.workspaceId);
    const preferences = await updateUserNotificationPreferences(
      req.user!.id,
      {
        ...parsed,
        categories: parsed.categories ? { ...current.categories, ...parsed.categories } : undefined,
      },
      req.user!.workspaceId
    );
    res.json({ ok: true, preferences });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Invalid notification preferences' });
  }
});

export default router;
