import { Router, Response } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import {
  createContentProject,
  deleteContentProject,
  listContentProjects,
  updateContentProject,
  type StageType,
} from '../services/production-planner.service.js';

const router = Router();
router.use(requireAuth);

const taskSchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(1).max(200),
  description: z.string().default(''),
  taskType: z.string().default('general'),
  platform: z.string().default('GENERAL'),
  accountId: z.string().optional().nullable(),
  startAt: z.string().datetime(),
  dueAt: z.string().datetime().optional().nullable(),
  priority: z.enum(['low', 'normal', 'high']).default('normal'),
  assignee: z.string().default(''),
  status: z.enum(['todo', 'in_progress', 'done', 'cancelled']).default('todo'),
  notes: z.string().default(''),
  relatedContentId: z.string().optional().nullable(),
});

async function readTasks(req: AuthRequest): Promise<Record<string, unknown>[]> {
  const record = await prisma.onboardingPreference.findUnique({ where: { workspaceId_userId: { workspaceId: req.user!.workspaceId, userId: req.user!.id } } });
  const data = record?.data && typeof record.data === 'object' && !Array.isArray(record.data) ? record.data as Record<string, unknown> : {};
  const strategy = data.strategy && typeof data.strategy === 'object' && !Array.isArray(data.strategy) ? data.strategy as Record<string, unknown> : {};
  return Array.isArray(strategy.productionTasks) ? strategy.productionTasks.filter((task): task is Record<string, unknown> => Boolean(task && typeof task === 'object')) : [];
}

async function writeTasks(req: AuthRequest, tasks: Record<string, unknown>[]) {
  const where = { workspaceId_userId: { workspaceId: req.user!.workspaceId, userId: req.user!.id } };
  const existing = await prisma.onboardingPreference.findUnique({ where });
  const data = existing?.data && typeof existing.data === 'object' && !Array.isArray(existing.data) ? existing.data as Record<string, unknown> : {};
  const currentStrategy = data.strategy && typeof data.strategy === 'object' && !Array.isArray(data.strategy) ? data.strategy as Record<string, unknown> : {};
  return prisma.onboardingPreference.upsert({
    where,
    create: { workspaceId: req.user!.workspaceId, userId: req.user!.id, data: { ...data, strategy: { ...currentStrategy, productionTasks: tasks } } as Prisma.InputJsonObject },
    update: { data: { ...data, strategy: { ...currentStrategy, productionTasks: tasks } } as Prisma.InputJsonObject },
  });
}

function inRange(date: string | Date | null | undefined, from: Date, to: Date) {
  if (!date) return false;
  const time = new Date(date).getTime();
  return time >= from.getTime() && time <= to.getTime();
}

router.get('/events', async (req: AuthRequest, res: Response) => {
  const from = new Date(String(req.query.from || new Date(Date.now() - 31 * 86_400_000).toISOString()));
  const to = new Date(String(req.query.to || new Date(Date.now() + 62 * 86_400_000).toISOString()));
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) { res.status(400).json({ error: 'Invalid calendar range.' }); return; }
  const workspaceId = req.user!.workspaceId;
  const [tasks, accounts, drafts, youtubeDrafts, instagramDrafts, videos, projects] = await Promise.all([
    readTasks(req),
    prisma.socialAccount.findMany({ where: { workspaceId }, select: { id: true, name: true, platform: true } }),
    prisma.contentDraft.findMany({ where: { workspaceId, NOT: { title: { startsWith: '__PROD_PROJECT__:' } } }, orderBy: { updatedAt: 'desc' } }),
    prisma.youtubeDraft.findMany({ where: { workspaceId }, orderBy: { updatedAt: 'desc' } }),
    prisma.instagramDraft.findMany({ where: { workspaceId }, orderBy: { updatedAt: 'desc' } }),
    prisma.socialVideo.findMany({ where: { socialAccount: { workspaceId }, publishedAt: { not: null } }, include: { socialAccount: { select: { name: true, platform: true } } }, orderBy: { publishedAt: 'desc' } }),
    listContentProjects(workspaceId),
  ]);
  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const events: Record<string, unknown>[] = [];
  for (const proj of projects) {
    for (const stage of proj.stages) {
      if (inRange(stage.scheduledAt, from, to)) {
        events.push({
          id: `proj-${proj.id}-${stage.type}`,
          kind: 'project_stage',
          projectId: proj.id,
          stageType: stage.type,
          stageLabel: stage.label,
          topic: proj.topic,
          title: `${stage.label} – ${proj.topic}`,
          platform: proj.platforms[0] || 'GENERAL',
          platforms: proj.platforms,
          startAt: stage.scheduledAt,
          status: stage.status,
          notes: stage.notes,
        });
      }
    }
  }
  for (const task of tasks) {
    const startAt = typeof task.startAt === 'string' ? task.startAt : typeof task.dueAt === 'string' ? task.dueAt : '';
    if (inRange(startAt, from, to)) events.push({ id: `task-${String(task.id)}`, kind: 'task', ...task, startAt });
  }
  for (const record of drafts) {
    let body: Record<string, unknown> = {};
    try { body = JSON.parse(record.body) as Record<string, unknown>; } catch { /* ignore malformed legacy payload */ }
    const targets = body.targets && typeof body.targets === 'object' ? body.targets as Record<string, unknown> : {};
    const results = body.results && typeof body.results === 'object' ? body.results as Record<string, unknown> : {};
    for (const [platform, target] of Object.entries(targets)) {
      const value = target && typeof target === 'object' ? target as Record<string, unknown> : {};
      const resObj = results[platform] && typeof results[platform] === 'object' ? results[platform] as Record<string, unknown> : {};
      const innerRes = resObj.result && typeof resObj.result === 'object' ? resObj.result as Record<string, unknown> : {};
      const accId = (typeof resObj.accountId === 'string' ? resObj.accountId : null) ||
        (typeof value.accountId === 'string' ? value.accountId : typeof value.pageId === 'string' ? value.pageId : null);
      const accountName = (typeof resObj.accountName === 'string' ? resObj.accountName : null) ||
        (accId ? accountMap.get(accId)?.name || null : null);
      const url = (typeof resObj.url === 'string' ? resObj.url : undefined) ||
        (typeof innerRes.url === 'string' ? innerRes.url : undefined) ||
        (typeof innerRes.permalink === 'string' ? innerRes.permalink : undefined);
      const platformStatus = typeof resObj.status === 'string' ? resObj.status : undefined;
      const effectiveStatus = platformStatus === 'success' ? 'published' : platformStatus === 'failed' ? 'failed' : platformStatus === 'scheduled' ? 'scheduled' : record.status.toLowerCase();
      const at =
        typeof value.scheduleAt === 'string'
          ? value.scheduleAt
          : record.scheduledFor?.toISOString() ||
            (typeof resObj.publishedAt === 'string' ? resObj.publishedAt : undefined) ||
            (record.status === 'PUBLISHED' ? record.updatedAt.toISOString() : undefined);
      if (inRange(at, from, to)) {
        events.push({
          id: `draft-${record.id}-${platform}`,
          kind: 'content',
          title: record.title,
          platform: platform.toUpperCase(),
          accountId: accId,
          accountName,
          url,
          platformStatus,
          error: typeof resObj.error === 'string' ? resObj.error : undefined,
          startAt: at,
          status: effectiveStatus,
          contentId: record.id,
          createdAt: record.createdAt,
          updatedAt: record.updatedAt,
        });
      }
    }
    const fallbackAt = record.scheduledFor?.toISOString() || (record.status === 'PUBLISHED' ? record.updatedAt.toISOString() : undefined);
    if (Object.keys(targets).length === 0 && inRange(fallbackAt, from, to)) events.push({ id: `draft-${record.id}`, kind: 'content', title: record.title, platform: record.platform, startAt: fallbackAt, status: record.status.toLowerCase(), contentId: record.id, createdAt: record.createdAt, updatedAt: record.updatedAt });
  }
  for (const record of youtubeDrafts) {
    const state = record.state && typeof record.state === 'object' && !Array.isArray(record.state) ? record.state as Record<string, unknown> : {};
    const result = record.result && typeof record.result === 'object' && !Array.isArray(record.result) ? record.result as Record<string, unknown> : {};
    const at = typeof result.publishAt === 'string' ? result.publishAt : typeof state.schedule === 'string' ? state.schedule : record.status === 'PUBLISHED' ? record.updatedAt.toISOString() : null;
    if (inRange(at, from, to)) events.push({ id: `youtube-${record.id}`, kind: 'content', title: record.title, platform: 'YOUTUBE', startAt: at, status: record.status.toLowerCase(), contentId: record.id, url: typeof result.url === 'string' ? result.url : undefined, createdAt: record.createdAt, updatedAt: record.updatedAt });
  }
  for (const record of instagramDrafts) {
    const state = record.state && typeof record.state === 'object' && !Array.isArray(record.state) ? record.state as Record<string, unknown> : {};
    const result = record.result && typeof record.result === 'object' && !Array.isArray(record.result) ? record.result as Record<string, unknown> : {};
    const at = typeof state.scheduleAt === 'string' ? state.scheduleAt : typeof result.scheduledAt === 'string' ? result.scheduledAt : record.status === 'PUBLISHED' ? record.updatedAt.toISOString() : null;
    if (inRange(at, from, to)) events.push({ id: `instagram-${record.id}`, kind: 'content', title: record.title, platform: 'INSTAGRAM', startAt: at, status: record.status.toLowerCase(), contentId: record.id, url: typeof result.url === 'string' ? result.url : undefined, createdAt: record.updatedAt, updatedAt: record.updatedAt });
  }
  for (const video of videos) {
    if (inRange(video.publishedAt, from, to)) events.push({ id: `video-${video.id}`, kind: 'published', title: video.title, platform: video.socialAccount.platform, accountName: video.socialAccount.name, startAt: video.publishedAt, status: 'published', contentId: video.id, url: video.url, thumbnailUrl: video.thumbnailUrl, publishedAt: video.publishedAt, createdAt: video.createdAt, updatedAt: video.updatedAt });
  }
  const unique = Array.from(new Map(events.map((event) => [String(event.id), event])).values()).sort((a, b) => new Date(String(a.startAt)).getTime() - new Date(String(b.startAt)).getTime());
  res.json({ events: unique, accounts });
});

router.post('/tasks', async (req: AuthRequest, res: Response) => {
  const parsed = taskSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid task.' }); return; }
  const tasks = await readTasks(req);
  const task = { ...parsed.data, id: parsed.data.id || crypto.randomUUID() };
  await writeTasks(req, [...tasks.filter((item) => item.id !== task.id), task]);
  res.status(201).json({ task });
});

router.put('/tasks/:id', async (req: AuthRequest, res: Response) => {
  const parsed = taskSchema.omit({ id: true }).partial().safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid task.' }); return; }
  const tasks = await readTasks(req);
  const id = String(req.params.id);
  const current = tasks.find((item) => item.id === id);
  if (!current) { res.status(404).json({ error: 'Task not found.' }); return; }
  const task = { ...current, ...parsed.data, id };
  await writeTasks(req, tasks.map((item) => item.id === id ? task : item));
  res.json({ task });
});

router.delete('/tasks/:id', async (req: AuthRequest, res: Response) => {
  const id = String(req.params.id);
  const tasks = await readTasks(req);
  await writeTasks(req, tasks.filter((item) => item.id !== id));
  res.status(204).send();
});

router.get('/projects', async (req: AuthRequest, res: Response) => {
  const projects = await listContentProjects(req.user!.workspaceId);
  res.json({ projects });
});

router.post('/projects', async (req: AuthRequest, res: Response) => {
  const parsed = z.object({
    topic: z.string().trim().min(1).max(200),
    platforms: z.array(z.string()).optional(),
    format: z.string().optional(),
    notes: z.string().optional(),
    linkedDraftId: z.string().nullable().optional(),
    stageDates: z.record(z.string(), z.string().nullable().optional()).optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project payload' });
    return;
  }
  const project = await createContentProject({
    workspaceId: req.user!.workspaceId,
    userId: req.user!.id,
    topic: parsed.data.topic,
    platforms: parsed.data.platforms,
    format: parsed.data.format,
    notes: parsed.data.notes,
    linkedDraftId: parsed.data.linkedDraftId,
    stageDates: parsed.data.stageDates as Partial<Record<StageType, string | null>> | undefined,
  });
  res.status(201).json({ project });
});

router.patch('/projects/:id', async (req: AuthRequest, res: Response) => {
  const project = await updateContentProject(
    req.user!.workspaceId,
    String(req.params.id),
    req.body
  );
  if (!project) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }
  res.json({ project });
});

router.delete('/projects/:id', async (req: AuthRequest, res: Response) => {
  const ok = await deleteContentProject(req.user!.workspaceId, String(req.params.id));
  if (!ok) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }
  res.status(204).send();
});

export default router;
