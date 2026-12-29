import { Router, Response } from 'express';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/preferences', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const record = await prisma.onboardingPreference.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: req.user!.workspaceId,
          userId: req.user!.id,
        },
      },
    });
    res.json({ data: record?.data ?? null, updatedAt: record?.updatedAt ?? null });
  } catch (err) {
    console.error('Get onboarding preferences error:', err);
    res.status(500).json({ error: 'Failed to load preferences' });
  }
});

router.put('/preferences', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const record = await prisma.onboardingPreference.upsert({
      where: {
        workspaceId_userId: {
          workspaceId: req.user!.workspaceId,
          userId: req.user!.id,
        },
      },
      create: {
        workspaceId: req.user!.workspaceId,
        userId: req.user!.id,
        data: req.body,
      },
      update: {
        data: req.body,
      },
    });
    const rawBody = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const aboutYou = rawBody.aboutYou && typeof rawBody.aboutYou === 'object' ? (rawBody.aboutYou as Record<string, unknown>) : {};
    const fullName =
      typeof rawBody.fullName === 'string' && rawBody.fullName.trim().length >= 2
        ? rawBody.fullName.trim()
        : typeof aboutYou.fullName === 'string' && aboutYou.fullName.trim().length >= 2
          ? aboutYou.fullName.trim()
          : null;
    if (fullName) {
      await prisma.user.update({
        where: { id: req.user!.id },
        data: { name: fullName },
      }).catch(() => {});
    }
    res.json({ data: record.data, updatedAt: record.updatedAt });
  } catch (err) {
    console.error('Save onboarding preferences error:', err);
    res.status(500).json({ error: 'Failed to save preferences' });
  }
});

router.get('/topics', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const record = await prisma.onboardingTopic.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: req.user!.workspaceId,
          userId: req.user!.id,
        },
      },
    });
    res.json({ data: record?.data ?? null, updatedAt: record?.updatedAt ?? null });
  } catch (err) {
    console.error('Get onboarding topics error:', err);
    res.status(500).json({ error: 'Failed to load topics' });
  }
});

router.put('/topics', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const record = await prisma.onboardingTopic.upsert({
      where: {
        workspaceId_userId: {
          workspaceId: req.user!.workspaceId,
          userId: req.user!.id,
        },
      },
      create: {
        workspaceId: req.user!.workspaceId,
        userId: req.user!.id,
        data: req.body,
      },
      update: {
        data: req.body,
      },
    });
    const rawBody = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const aboutYou = rawBody.aboutYou && typeof rawBody.aboutYou === 'object' ? (rawBody.aboutYou as Record<string, unknown>) : {};
    const fullName =
      typeof rawBody.fullName === 'string' && rawBody.fullName.trim().length >= 2
        ? rawBody.fullName.trim()
        : typeof aboutYou.fullName === 'string' && aboutYou.fullName.trim().length >= 2
          ? aboutYou.fullName.trim()
          : null;
    if (fullName) {
      await prisma.user.update({
        where: { id: req.user!.id },
        data: { name: fullName },
      }).catch(() => {});
    }
    res.json({ data: record.data, updatedAt: record.updatedAt });
  } catch (err) {
    console.error('Save onboarding topics error:', err);
    res.status(500).json({ error: 'Failed to save topics' });
  }
});

export default router;
