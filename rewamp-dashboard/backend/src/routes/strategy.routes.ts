import { Router, Response } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

const strategyShape = z.object({
  goals: z.array(z.object({ id: z.string(), name: z.string(), target: z.number(), unit: z.string(), deadline: z.string(), current: z.number().default(0) })).optional(),
  collaborators: z.array(z.object({ id: z.string(), name: z.string(), handle: z.string(), platform: z.string(), status: z.string(), notes: z.string() })).optional(),
  productionTasks: z.array(z.object({ id: z.string(), title: z.string(), stage: z.enum(['shoot', 'edit', 'review', 'post', 'backup']), dueAt: z.string(), assignee: z.string(), status: z.enum(['todo', 'in_progress', 'done']), backupPlan: z.string() })).optional(),
});

async function readStrategy(req: AuthRequest) {
  const record = await prisma.onboardingPreference.findUnique({ where: { workspaceId_userId: { workspaceId: req.user!.workspaceId, userId: req.user!.id } } });
  const data = record?.data && typeof record.data === 'object' && !Array.isArray(record.data) ? record.data as Record<string, unknown> : {};
  return (data.strategy && typeof data.strategy === 'object' && !Array.isArray(data.strategy) ? data.strategy : {}) as Record<string, unknown>;
}

async function saveStrategy(req: AuthRequest, strategy: Record<string, unknown>) {
  const where = { workspaceId_userId: { workspaceId: req.user!.workspaceId, userId: req.user!.id } };
  const existing = await prisma.onboardingPreference.findUnique({ where });
  const current = existing?.data && typeof existing.data === 'object' && !Array.isArray(existing.data) ? existing.data as Record<string, unknown> : {};
  return prisma.onboardingPreference.upsert({
    where,
    create: { workspaceId: req.user!.workspaceId, userId: req.user!.id, data: { ...current, strategy } as Prisma.InputJsonObject },
    update: { data: { ...current, strategy } as Prisma.InputJsonObject },
  });
}

router.get('/', async (req: AuthRequest, res: Response) => {
  res.json({ strategy: await readStrategy(req) });
});

router.put('/', requireRole('ADMIN', 'STRATEGIST', 'USER'), async (req: AuthRequest, res: Response) => {
  const parsed = strategyShape.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid strategy data' }); return; }
  const saved = await saveStrategy(req, { ...(await readStrategy(req)), ...parsed.data });
  res.json({ strategy: (saved.data as Record<string, unknown>).strategy });
});

router.post('/enhance', async (req: AuthRequest, res: Response) => {
  const parsed = z.object({ content: z.string().min(10), platform: z.string().default('YouTube'), goal: z.string().default('engagement') }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Add at least 10 characters of content to enhance.' }); return; }
  const words = parsed.data.content.trim().split(/\s+/);
  const firstSentence = parsed.data.content.split(/[.!?]/)[0].trim();
  const hook = `${firstSentence.slice(0, 72)}${firstSentence.length > 72 ? '…' : ''}`;
  const hashtags = [...new Set(words.filter((word) => word.length > 4).slice(0, 5).map((word) => '#' + word.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()))];
  res.json({ enhancement: { hook: `Stop scrolling: ${hook}`, caption: `${parsed.data.content.trim()}\n\nSave this for later and share it with someone who needs it.`, cta: parsed.data.goal === 'leads' ? 'Comment “GUIDE” to get the next step.' : 'Follow for more practical ideas and share your takeaway.', hashtags, checklist: ['Lead with a clear benefit in the first 3 seconds.', 'Add one proof point or concrete example.', `Use a direct ${parsed.data.goal} call to action.`, `Format the final version for ${parsed.data.platform}.`] } });
});

export default router;
