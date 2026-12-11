import { Router, Response } from 'express';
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

const nicheBriefSchema = z
  .object({
    category: z.string().min(2, 'Category is required').max(100),
    painPoint: z.string().min(5, 'Audience pain point is required').max(500),
    persona: z.string().min(5, 'Audience persona is required').max(500),
    positioningStatement: z.string().min(5, 'Positioning statement is required').max(500),
    pillars: z.array(pillarSchema).min(3, 'Add at least 3 content pillars').max(5, 'Maximum 5 content pillars'),
  })
  .refine(
    (data) => data.pillars.reduce((sum, p) => sum + p.targetSharePercent, 0) <= 100,
    { message: 'Total pillar target share cannot exceed 100%', path: ['pillars'] }
  );

router.get('/', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const [current, history] = await Promise.all([
      prisma.nicheBrief.findFirst({
        where: { workspaceId: req.user!.workspaceId, isCurrent: true },
        include: { pillars: true },
        orderBy: { version: 'desc' },
      }),
      prisma.nicheBrief.findMany({
        where: { workspaceId: req.user!.workspaceId },
        select: { id: true, version: true, isCurrent: true, category: true, createdAt: true },
        orderBy: { version: 'desc' },
        take: 10,
      }),
    ]);

    res.json({ current, history });
  } catch (err) {
    console.error('Get niche brief error:', err);
    res.status(500).json({ error: 'Failed to load niche brief' });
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
