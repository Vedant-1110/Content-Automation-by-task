import { Router, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { audit } from '../utils/audit.js';

const router = Router();
router.use(requireAuth);

const pillarSchema = z.object({
  name: z.string().min(1, 'Pillar name is required').max(80),
  description: z.string().max(200).optional().default(''),
  targetSharePercent: z.number().int().min(0).max(100),
});

const nicheMetadataSchema = z
  .object({
    description: z.string().max(600).optional(),
    language: z.string().max(60).optional(),
    tone: z.string().max(60).optional(),
    keywords: z.array(z.string().max(80)).max(40).optional(),
    topics: z.array(z.string().max(120)).max(40).optional(),
    audienceInterests: z.string().max(500).optional(),
    knowledgeLevel: z.string().max(80).optional(),
    expectations: z.string().max(500).optional(),
    pillarTopics: z.record(z.string(), z.array(z.string().max(120))).optional(),
  })
  .optional();

const nicheBriefSchema = z
  .object({
    profileName: z.string().min(2, 'Profile name is required').max(100).optional(),
    category: z.string().min(2, 'Category is required').max(100),
    painPoint: z.string().min(2, 'Audience pain point is required').max(500),
    persona: z.string().min(2, 'Audience persona is required').max(500),
    positioningStatement: z.string().min(2, 'Positioning statement is required').max(500),
    pillars: z.array(pillarSchema).min(3, 'Add at least 3 content pillars').max(5, 'Maximum 5 content pillars'),
    metadata: nicheMetadataSchema,
    activate: z.boolean().optional(),
  })
  .refine(
    (data) => data.pillars.reduce((sum, p) => sum + p.targetSharePercent, 0) === 100,
    { message: 'Total pillar target share must equal 100%', path: ['pillars'] }
  );

router.get('/', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const workspaceId = req.user!.workspaceId;
    const current =
      (await prisma.nicheBrief.findFirst({
        where: { workspaceId, isActiveProfile: true, isCurrent: true, isArchived: false },
        include: { pillars: true },
        orderBy: { version: 'desc' },
      })) ||
      (await prisma.nicheBrief.findFirst({
        where: { workspaceId, isCurrent: true, isArchived: false },
        include: { pillars: true },
        orderBy: { version: 'desc' },
      }));

    const history = current
      ? await prisma.nicheBrief.findMany({
          where: {
            workspaceId,
            ...(current.profileId ? { profileId: current.profileId } : { id: current.id }),
          },
          select: { id: true, version: true, isCurrent: true, category: true, profileName: true, createdAt: true },
          orderBy: { version: 'desc' },
          take: 15,
        })
      : [];

    res.json({ current, history });
  } catch (err) {
    console.error('Get niche brief error:', err);
    res.status(500).json({ error: 'Failed to load niche brief' });
  }
});

router.get('/profiles', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const workspaceId = req.user!.workspaceId;
    const profiles = await prisma.nicheBrief.findMany({
      where: { workspaceId, isCurrent: true, isArchived: false },
      include: { pillars: true },
      orderBy: [{ isActiveProfile: 'desc' }, { updatedAt: 'desc' }],
    });
    const active = profiles.find((p) => p.isActiveProfile) || profiles[0] || null;
    res.json({
      profiles: profiles.map((p) => ({
        ...p,
        profileId: p.profileId || p.id,
        profileName: p.profileName || p.category,
      })),
      activeProfileId: active ? active.profileId || active.id : null,
    });
  } catch (err) {
    console.error('List niche profiles error:', err);
    res.status(500).json({ error: 'Failed to load niche library' });
  }
});

router.post('/profiles', requireRole('ADMIN', 'STRATEGIST', 'USER'), async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = nicheBriefSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid niche profile data' });
      return;
    }
    const workspaceId = req.user!.workspaceId;
    const profileId = randomUUID();
    const shouldActivate = parsed.data.activate ?? false;

    const existingCount = await prisma.nicheBrief.count({
      where: { workspaceId, isCurrent: true, isArchived: false },
    });
    const isActiveProfile = shouldActivate || existingCount === 0;

    if (isActiveProfile) {
      await prisma.nicheBrief.updateMany({
        where: { workspaceId, isActiveProfile: true },
        data: { isActiveProfile: false },
      });
    }

    const created = await prisma.nicheBrief.create({
      data: {
        workspaceId,
        createdById: req.user!.id,
        profileId,
        profileName: parsed.data.profileName || parsed.data.category,
        isActiveProfile,
        version: 1,
        isCurrent: true,
        category: parsed.data.category,
        painPoint: parsed.data.painPoint,
        persona: parsed.data.persona,
        positioningStatement: parsed.data.positioningStatement,
        ...(parsed.data.metadata ? { metadata: parsed.data.metadata as never } : {}),
        pillars: {
          create: parsed.data.pillars.map((p) => ({
            name: p.name,
            description: p.description || null,
            targetSharePercent: p.targetSharePercent,
          })),
        },
      },
      include: { pillars: true },
    });

    await audit.log({ userId: req.user!.id, action: 'niche.profile.create', entityType: 'NicheBrief', entityId: created.id });
    res.status(201).json({ profile: created });
  } catch (err) {
    console.error('Create niche profile error:', err);
    res.status(500).json({ error: 'Failed to create niche profile' });
  }
});

router.put('/profiles/:profileId', requireRole('ADMIN', 'STRATEGIST', 'USER'), async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = nicheBriefSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid niche profile data' });
      return;
    }
    const workspaceId = req.user!.workspaceId;
    const targetId = String(req.params.profileId);

    const existing = await prisma.nicheBrief.findFirst({
      where: {
        workspaceId,
        isCurrent: true,
        isArchived: false,
        OR: [{ profileId: targetId }, { id: targetId }],
      },
    });
    if (!existing) {
      res.status(404).json({ error: 'Niche profile not found' });
      return;
    }

    const effectiveProfileId = existing.profileId || existing.id;
    await prisma.nicheBrief.updateMany({
      where: {
        workspaceId,
        isCurrent: true,
        OR: [{ profileId: effectiveProfileId }, { id: existing.id }],
      },
      data: { isCurrent: false, isActiveProfile: false },
    });

    const created = await prisma.nicheBrief.create({
      data: {
        workspaceId,
        createdById: req.user!.id,
        profileId: effectiveProfileId,
        profileName: parsed.data.profileName || existing.profileName || parsed.data.category,
        isActiveProfile: existing.isActiveProfile,
        version: existing.version + 1,
        isCurrent: true,
        category: parsed.data.category,
        painPoint: parsed.data.painPoint,
        persona: parsed.data.persona,
        positioningStatement: parsed.data.positioningStatement,
        metadata: (parsed.data.metadata ?? existing.metadata ?? undefined) as never,
        pillars: {
          create: parsed.data.pillars.map((p) => ({
            name: p.name,
            description: p.description || null,
            targetSharePercent: p.targetSharePercent,
          })),
        },
      },
      include: { pillars: true },
    });

    res.json({ profile: created });
  } catch (err) {
    console.error('Update niche profile error:', err);
    res.status(500).json({ error: 'Failed to update niche profile' });
  }
});

router.patch('/profiles/:profileId/rename', requireRole('ADMIN', 'STRATEGIST', 'USER'), async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { profileName } = z.object({ profileName: z.string().min(2).max(100) }).parse(req.body);
    const workspaceId = req.user!.workspaceId;
    const targetId = String(req.params.profileId);

    const existing = await prisma.nicheBrief.findFirst({
      where: { workspaceId, isCurrent: true, isArchived: false, OR: [{ profileId: targetId }, { id: targetId }] },
    });
    if (!existing) {
      res.status(404).json({ error: 'Niche profile not found' });
      return;
    }

    await prisma.nicheBrief.updateMany({
      where: { workspaceId, OR: [{ profileId: existing.profileId || existing.id }, { id: existing.id }] },
      data: { profileName },
    });
    res.json({ ok: true, profileName });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Failed to rename niche' });
  }
});

router.post('/profiles/:profileId/activate', requireRole('ADMIN', 'STRATEGIST', 'USER'), async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const workspaceId = req.user!.workspaceId;
    const targetId = String(req.params.profileId);

    const existing = await prisma.nicheBrief.findFirst({
      where: { workspaceId, isCurrent: true, isArchived: false, OR: [{ profileId: targetId }, { id: targetId }] },
      include: { pillars: true },
    });
    if (!existing) {
      res.status(404).json({ error: 'Niche profile not found' });
      return;
    }

    await prisma.nicheBrief.updateMany({
      where: { workspaceId, isActiveProfile: true },
      data: { isActiveProfile: false },
    });

    const activated = await prisma.nicheBrief.update({
      where: { id: existing.id },
      data: { isActiveProfile: true, profileId: existing.profileId || existing.id },
      include: { pillars: true },
    });

    res.json({ activeProfile: activated });
  } catch (err) {
    console.error('Activate niche profile error:', err);
    res.status(500).json({ error: 'Failed to activate niche profile' });
  }
});

router.post('/profiles/:profileId/duplicate', requireRole('ADMIN', 'STRATEGIST', 'USER'), async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const workspaceId = req.user!.workspaceId;
    const targetId = String(req.params.profileId);

    const existing = await prisma.nicheBrief.findFirst({
      where: { workspaceId, isCurrent: true, isArchived: false, OR: [{ profileId: targetId }, { id: targetId }] },
      include: { pillars: true },
    });
    if (!existing) {
      res.status(404).json({ error: 'Niche profile not found' });
      return;
    }

    const newProfileId = randomUUID();
    const copyName = `${existing.profileName || existing.category} (Copy)`;
    const duplicated = await prisma.nicheBrief.create({
      data: {
        workspaceId,
        createdById: req.user!.id,
        profileId: newProfileId,
        profileName: copyName,
        isActiveProfile: false,
        version: 1,
        isCurrent: true,
        category: existing.category,
        painPoint: existing.painPoint,
        persona: existing.persona,
        positioningStatement: existing.positioningStatement,
        ...(existing.metadata ? { metadata: existing.metadata as never } : {}),
        pillars: {
          create: existing.pillars.map((p) => ({
            name: p.name,
            description: p.description,
            targetSharePercent: p.targetSharePercent,
          })),
        },
      },
      include: { pillars: true },
    });

    res.status(201).json({ profile: duplicated });
  } catch (err) {
    console.error('Duplicate niche profile error:', err);
    res.status(500).json({ error: 'Failed to duplicate niche profile' });
  }
});

router.delete('/profiles/:profileId', requireRole('ADMIN', 'STRATEGIST', 'USER'), async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const workspaceId = req.user!.workspaceId;
    const targetId = String(req.params.profileId);

    const existing = await prisma.nicheBrief.findFirst({
      where: { workspaceId, isCurrent: true, isArchived: false, OR: [{ profileId: targetId }, { id: targetId }] },
    });
    if (!existing) {
      res.status(404).json({ error: 'Niche profile not found' });
      return;
    }

    await prisma.nicheBrief.updateMany({
      where: { workspaceId, OR: [{ profileId: existing.profileId || existing.id }, { id: existing.id }] },
      data: { isArchived: true, isActiveProfile: false },
    });

    if (existing.isActiveProfile) {
      const next = await prisma.nicheBrief.findFirst({
        where: { workspaceId, isCurrent: true, isArchived: false },
        orderBy: { updatedAt: 'desc' },
      });
      if (next) {
        await prisma.nicheBrief.update({
          where: { id: next.id },
          data: { isActiveProfile: true },
        });
      }
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('Delete niche profile error:', err);
    res.status(500).json({ error: 'Failed to archive niche profile' });
  }
});

router.get('/profiles/:profileId/versions', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const workspaceId = req.user!.workspaceId;
    const targetId = String(req.params.profileId);

    const versions = await prisma.nicheBrief.findMany({
      where: { workspaceId, isArchived: false, OR: [{ profileId: targetId }, { id: targetId }] },
      include: { pillars: true },
      orderBy: { version: 'desc' },
    });

    res.json({ versions });
  } catch (err) {
    console.error('Get niche versions error:', err);
    res.status(500).json({ error: 'Failed to load version history' });
  }
});

router.post('/profiles/:profileId/restore/:versionId', requireRole('ADMIN', 'STRATEGIST', 'USER'), async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const workspaceId = req.user!.workspaceId;
    const targetId = String(req.params.profileId);
    const versionId = String(req.params.versionId);

    const oldVersion = await prisma.nicheBrief.findFirst({
      where: { id: versionId, workspaceId },
      include: { pillars: true },
    });
    if (!oldVersion) {
      res.status(404).json({ error: 'Version not found' });
      return;
    }

    const current = await prisma.nicheBrief.findFirst({
      where: { workspaceId, isCurrent: true, OR: [{ profileId: targetId }, { id: targetId }] },
    });
    const effectiveProfileId = current?.profileId || oldVersion.profileId || oldVersion.id;

    await prisma.nicheBrief.updateMany({
      where: { workspaceId, isCurrent: true, OR: [{ profileId: effectiveProfileId }, { id: oldVersion.id }] },
      data: { isCurrent: false, isActiveProfile: false },
    });

    const restored = await prisma.nicheBrief.create({
      data: {
        workspaceId,
        createdById: req.user!.id,
        profileId: effectiveProfileId,
        profileName: current?.profileName || oldVersion.profileName || oldVersion.category,
        isActiveProfile: current?.isActiveProfile ?? false,
        version: (current?.version || oldVersion.version) + 1,
        isCurrent: true,
        category: oldVersion.category,
        painPoint: oldVersion.painPoint,
        persona: oldVersion.persona,
        positioningStatement: oldVersion.positioningStatement,
        ...(oldVersion.metadata ? { metadata: oldVersion.metadata as never } : {}),
        pillars: {
          create: oldVersion.pillars.map((p) => ({
            name: p.name,
            description: p.description,
            targetSharePercent: p.targetSharePercent,
          })),
        },
      },
      include: { pillars: true },
    });

    res.json({ profile: restored });
  } catch (err) {
    console.error('Restore niche version error:', err);
    res.status(500).json({ error: 'Failed to restore version' });
  }
});

router.post(
  '/',
  requireRole('ADMIN', 'STRATEGIST', 'USER'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const parsed = nicheBriefSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid niche brief data',
          details: parsed.error.flatten(),
        });
        return;
      }

      const workspaceId = req.user!.workspaceId;
      const latest = await prisma.nicheBrief.findFirst({
        where: { workspaceId },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      const nextVersion = (latest?.version ?? 0) + 1;

      await prisma.nicheBrief.updateMany({
        where: { workspaceId, isCurrent: true },
        data: { isCurrent: false },
      });

      const created = await prisma.nicheBrief.create({
        data: {
          workspaceId,
          createdById: req.user!.id,
          version: nextVersion,
          isCurrent: true,
          category: parsed.data.category,
          painPoint: parsed.data.painPoint,
          persona: parsed.data.persona,
          positioningStatement: parsed.data.positioningStatement,
          pillars: {
            create: parsed.data.pillars.map((p) => ({
              name: p.name,
              description: p.description || '',
              targetSharePercent: p.targetSharePercent,
            })),
          },
        },
        include: { pillars: true },
      });

      await audit.log({
        userId: req.user!.id,
        action: 'niche_brief.saved',
        entityType: 'NicheBrief',
        entityId: created.id,
        details: { version: nextVersion, category: created.category },
      });

      res.status(201).json({ brief: created });
    } catch (err) {
      console.error('Save niche brief error:', err);
      res.status(500).json({ error: 'Failed to save niche brief' });
    }
  }
);

export default router;
