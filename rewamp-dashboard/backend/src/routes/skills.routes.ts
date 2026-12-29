import { Router, Response } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

export interface CreatorSkill {
  id: string;
  name: string;
  nicheId?: string;
  nicheName?: string;
  language: string;
  durationSec: number;
  tone: string;
  scriptFormat: string;
  targetAudience?: string;
  cta?: string;
  isDefault?: boolean;
  updatedAt: string;
}

const skillSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(120),
  nicheId: z.string().optional(),
  nicheName: z.string().optional(),
  language: z.string().default('English'),
  durationSec: z.number().int().min(15).max(900).default(60),
  tone: z.string().default('Conversational'),
  scriptFormat: z.string().default('AI Recommended'),
  targetAudience: z.string().optional(),
  cta: z.string().optional(),
  isDefault: z.boolean().optional(),
});

async function readSkillsData(req: AuthRequest): Promise<{
  data: Record<string, unknown>;
  skills: CreatorSkill[];
}> {
  const record = await prisma.onboardingPreference.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId: req.user!.workspaceId,
        userId: req.user!.id,
      },
    },
  });
  const data =
    record?.data && typeof record.data === 'object' && !Array.isArray(record.data)
      ? (record.data as Record<string, unknown>)
      : {};
  const skills = Array.isArray(data.creatorSkills)
    ? (data.creatorSkills as CreatorSkill[])
    : [];
  return { data, skills };
}

async function writeSkillsData(
  req: AuthRequest,
  data: Record<string, unknown>,
  skills: CreatorSkill[]
) {
  const where = {
    workspaceId_userId: {
      workspaceId: req.user!.workspaceId,
      userId: req.user!.id,
    },
  };
  const nextData = { ...data, creatorSkills: skills } as unknown as Prisma.InputJsonObject;
  return prisma.onboardingPreference.upsert({
    where,
    create: {
      workspaceId: req.user!.workspaceId,
      userId: req.user!.id,
      data: nextData,
    },
    update: { data: nextData },
  });
}

router.get('/', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { skills } = await readSkillsData(req);
    const defaultSkill = skills.find((s) => s.isDefault) || skills[0] || null;
    res.json({ skills, defaultSkillId: defaultSkill?.id || null });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to load creator skills' });
  }
});

router.post('/', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = skillSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid skill payload' });
      return;
    }
    const { data, skills } = await readSkillsData(req);
    const id = parsed.data.id || crypto.randomUUID();
    const skill: CreatorSkill = {
      ...parsed.data,
      id,
      updatedAt: new Date().toISOString(),
    };

    const nextSkills = parsed.data.isDefault
      ? skills.map((s) => ({ ...s, isDefault: false }))
      : [...skills];

    const idx = nextSkills.findIndex((s) => s.id === id);
    if (idx >= 0) nextSkills[idx] = skill;
    else nextSkills.unshift(skill);

    await writeSkillsData(req, data, nextSkills);
    res.status(201).json({ skill, skills: nextSkills });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to save creator skill' });
  }
});

router.post('/:id/default', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const { data, skills } = await readSkillsData(req);
    const nextSkills = skills.map((s) => ({ ...s, isDefault: s.id === id }));
    await writeSkillsData(req, data, nextSkills);
    res.json({ ok: true, skills: nextSkills });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to set default skill' });
  }
});

router.delete('/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const { data, skills } = await readSkillsData(req);
    const nextSkills = skills.filter((s) => s.id !== id);
    await writeSkillsData(req, data, nextSkills);
    res.json({ ok: true, skills: nextSkills });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to delete skill' });
  }
});

export default router;
