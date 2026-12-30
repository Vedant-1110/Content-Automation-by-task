import { Router, Response } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { buildWorkspaceTitleLookup, isPlaceholderTitle, normalizeMediaUrl } from '../utils/video-title.js';
import {
  createContentProject,
  deleteContentProject,
  ensureProjectLinkedDraft,
  getContentProject,
  isValidHttpUrl,
  listContentProjects,
  listCalendarProjects,
  syncProjectPublishState,
  updateContentProject,
  updateContentProjectStage,
  type StageScheduleInput,
  type StageStatus,
  type StageType,
} from '../services/production-planner.service.js';

const router = Router();
router.get('/events', (_req, res, next) => {
  const trace = `[Calendar ${crypto.randomUUID().slice(0, 8)}]`;
  res.locals.trace = trace;
  const started = Date.now();
  console.info(`${trace} request received`);
  res.once('close', () => console.info(
    `${trace} ${res.writableFinished ? res.statusCode : 'disconnected'} after ${Date.now() - started}ms`
  ));
  next();
});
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

type PlatformDraftSummary = {
  id: string; title: string; status: string; createdAt: Date; updatedAt: Date;
  state: Record<string, unknown>; result: Record<string, unknown>;
};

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
  const t0 = Date.now();
  const trace = res.locals.trace;
  const timeQuery = async <T>(label: string, p: Promise<T>): Promise<T> => {
    const start = Date.now();
    console.info(`${trace} starting ${label}`);
    try {
      const res = await p;
      console.info(`${trace} ${label} ok in ${Date.now() - start}ms`);
      return res;
    } catch (e) {
      console.error(`${trace} ${label} FAILED in ${Date.now() - start}ms:`, (e as Error).message);
      throw e;
    }
  };
  const [tasks, accounts, drafts, youtubeDrafts, instagramDrafts, videos, projects, titleLookup] = await Promise.all([
    timeQuery('readTasks', readTasks(req)),
    timeQuery('socialAccount', prisma.socialAccount.findMany({ where: { workspaceId }, select: { id: true, name: true, platform: true } })),
    timeQuery('contentDraft', prisma.$queryRaw<{
      id: string; title: string; bodyTitle: string | null; platform: string; status: string; scheduledFor: Date | null;
      createdAt: Date; updatedAt: Date; targets: Record<string, unknown>; results: Record<string, unknown>;
    }[]>`
      WITH drafts AS MATERIALIZED (
        SELECT id, title, platform, status, "scheduledFor", "createdAt", "updatedAt",
               CASE WHEN pg_input_is_valid(body, 'jsonb') THEN body::jsonb END AS payload
        FROM "ContentDraft" WHERE "workspaceId" = ${workspaceId}
          AND status IN ('SCHEDULED', 'PUBLISHED')
          AND NOT starts_with(title, '__PROD_PROJECT__:') AND NOT starts_with(title, '__COMMENT_')
      )
      SELECT id, title, payload->>'title' AS "bodyTitle", platform::text, status::text, "scheduledFor", "createdAt", "updatedAt",
             coalesce(meta.targets, '{}'::jsonb) AS targets, coalesce(meta.results, '{}'::jsonb) AS results
      FROM drafts
      CROSS JOIN LATERAL (
        SELECT jsonb_object_agg(k, jsonb_build_object(
                 'scheduleAt', t->'scheduleAt', 'pageId', t->'pageId', 'accountId', t->'accountId'
               )) AS targets,
               jsonb_object_agg(k, jsonb_build_object(
                 'status', r->'status', 'publishedAt', r->'publishedAt', 'accountName', r->'accountName',
                 'accountId', r->'accountId', 'externalId', r->'externalId', 'url', r->'url', 'error', r->'error',
                 'result', jsonb_build_object(
                   'url', r#>'{result,url}', 'permalink', r#>'{result,permalink}',
                   'videoId', r#>'{result,videoId}', 'mediaId', r#>'{result,mediaId}', 'id', r#>'{result,id}'
                 )
               )) AS results
        FROM jsonb_object_keys(
          (CASE WHEN jsonb_typeof(payload->'targets') = 'object' THEN payload->'targets' ELSE '{}'::jsonb END) ||
          (CASE WHEN jsonb_typeof(payload->'results') = 'object' THEN payload->'results' ELSE '{}'::jsonb END)
        ) AS k
        CROSS JOIN LATERAL (
          SELECT payload->'targets'->k AS t, payload->'results'->k AS r
        ) item
      ) meta
    `),
    timeQuery('youtubeDraft', prisma.$queryRaw<PlatformDraftSummary[]>`
      SELECT id, title, status, "createdAt", "updatedAt", jsonb_build_object('schedule', state->'schedule') AS state,
             jsonb_build_object('publishAt', result->'publishAt', 'url', result->'url') AS result
      FROM "YoutubeDraft" WHERE "workspaceId" = ${workspaceId}
    `),
    timeQuery('instagramDraft', prisma.$queryRaw<PlatformDraftSummary[]>`
      SELECT id, title, status, "updatedAt", "updatedAt" AS "createdAt", jsonb_build_object('scheduleAt', state->'scheduleAt') AS state,
             jsonb_build_object('scheduledAt', result->'scheduledAt', 'url', result->'url') AS result
      FROM "InstagramDraft" WHERE "workspaceId" = ${workspaceId}
    `),
    timeQuery('socialVideo', prisma.socialVideo.findMany({
      where: { socialAccount: { workspaceId }, publishedAt: { gte: from, lte: to } },
      select: {
        id: true,
        externalId: true,
        title: true,
        description: true,
        publishedAt: true,
        url: true,
        thumbnailUrl: true,
        createdAt: true,
        updatedAt: true,
        socialAccount: { select: { name: true, platform: true } },
      },
      orderBy: { publishedAt: 'desc' },
      take: 200,
    })),
    timeQuery('listCalendarProjects', listCalendarProjects(workspaceId)),
    timeQuery('titleLookup', buildWorkspaceTitleLookup(workspaceId)),
  ]);
  console.info(`${trace} all queries done in ${Date.now() - t0}ms`);
  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const events: Record<string, unknown>[] = [];
  const projectLinkedPublishDraftIds = new Set<string>();
  for (const proj of projects) {
    const publishStage = proj.stages.find((s) => s.type === 'publish');
    if (proj.linkedDraftId && publishStage?.scheduledAt) {
      projectLinkedPublishDraftIds.add(proj.linkedDraftId);
    }
    for (const stage of proj.stages) {
      if (inRange(stage.scheduledAt, from, to)) {
        const publishStatus =
          stage.type === 'publish' && proj.linkedDraft
            ? proj.linkedDraft.status
            : undefined;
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
          scheduledDate: stage.scheduledDate,
          scheduledTime: stage.scheduledTime,
          status: stage.status,
          publishStatus,
          progressPercent: proj.progressPercent,
          linkedDraftId: proj.linkedDraftId,
          notes: stage.notes,
        });
      }
    }
  }
  for (const task of tasks) {
    const startAt = typeof task.startAt === 'string' ? task.startAt : typeof task.dueAt === 'string' ? task.dueAt : '';
    if (inRange(startAt, from, to)) events.push({ id: `task-${String(task.id)}`, kind: 'task', ...task, startAt });
  }
  const emittedPublishedKeys = new Set<string>();
  for (const record of drafts) {
    if (projectLinkedPublishDraftIds.has(record.id)) continue;
    const { targets, results } = record;
    const draftTitle =
      (!isPlaceholderTitle(record.title) ? record.title : '') ||
      (record.bodyTitle && !isPlaceholderTitle(record.bodyTitle) ? record.bodyTitle : '') ||
      record.title;
    const platformKeys = Array.from(new Set([...Object.keys(targets), ...Object.keys(results)]));
    for (const platform of platformKeys) {
      const target = targets[platform];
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
      const externalId = (typeof resObj.externalId === 'string' ? resObj.externalId : undefined) ||
        (typeof innerRes.videoId === 'string' ? innerRes.videoId : undefined) ||
        (typeof innerRes.mediaId === 'string' ? innerRes.mediaId : undefined) ||
        (typeof innerRes.id === 'string' ? innerRes.id : undefined);
      const platformStatus = typeof resObj.status === 'string' ? resObj.status : undefined;
      const effectiveStatus = platformStatus === 'success' ? 'published' : platformStatus === 'failed' ? 'failed' : platformStatus === 'scheduled' ? 'scheduled' : record.status.toLowerCase();
      const at =
        typeof value.scheduleAt === 'string'
          ? value.scheduleAt
          : (typeof resObj.publishedAt === 'string' ? resObj.publishedAt : undefined) ||
            record.scheduledFor?.toISOString() ||
            (record.status === 'PUBLISHED' ? record.updatedAt.toISOString() : undefined);
      if (inRange(at, from, to)) {
        const upperPlat = platform.toUpperCase();
        if (externalId) emittedPublishedKeys.add(`${upperPlat}:${externalId}`);
        const normUrl = normalizeMediaUrl(url);
        if (normUrl) emittedPublishedKeys.add(`${upperPlat}:${normUrl}`);
        events.push({
          id: `draft-${record.id}-${platform}`,
          kind: 'content',
          title: draftTitle,
          platform: upperPlat,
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
    if (platformKeys.length === 0 && inRange(fallbackAt, from, to)) events.push({ id: `draft-${record.id}`, kind: 'content', title: draftTitle, platform: record.platform, startAt: fallbackAt, status: record.status.toLowerCase(), contentId: record.id, createdAt: record.createdAt, updatedAt: record.updatedAt });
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
    if (!inRange(video.publishedAt, from, to)) continue;
    const plat = video.socialAccount.platform.toUpperCase();
    const extTail = video.externalId.includes('_') ? video.externalId.split('_').pop() || '' : '';
    const normUrl = normalizeMediaUrl(video.url);
    if (
      emittedPublishedKeys.has(`${plat}:${video.externalId}`) ||
      (extTail && emittedPublishedKeys.has(`${plat}:${extTail}`)) ||
      (normUrl && emittedPublishedKeys.has(`${plat}:${normUrl}`))
    ) {
      continue;
    }
    const resolvedTitle =
      titleLookup.resolve({
        externalId: video.externalId,
        url: video.url,
        caption: video.description,
        currentTitle: video.title,
      }) || video.title;
    events.push({
      id: `video-${video.id}`,
      kind: 'published',
      title: resolvedTitle,
      platform: video.socialAccount.platform,
      accountName: video.socialAccount.name,
      startAt: video.publishedAt,
      status: 'published',
      contentId: video.id,
      url: video.url,
      thumbnailUrl: video.thumbnailUrl,
      publishedAt: video.publishedAt,
      createdAt: video.createdAt,
      updatedAt: video.updatedAt,
    });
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
  try {
    const projects = await listContentProjects(req.user!.workspaceId);
    res.json({ projects });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to load content projects' });
  }
});

router.get('/projects/:id', async (req: AuthRequest, res: Response) => {
  try {
    const project = await getContentProject(req.user!.workspaceId, String(req.params.id));
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    res.json({ project });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to load project' });
  }
});

const stageScheduleSchema = z.object({
  date: z.string().nullable().optional(),
  time: z.string().nullable().optional(),
});

router.post('/projects', async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      topic: z.string().trim().min(1, 'Topic is required').max(200),
      platforms: z.array(z.string()).optional(),
      format: z.string().optional(),
      notes: z.string().optional(),
      linkedDraftId: z.string().nullable().optional(),
      timezone: z.string().optional(),
      defaultReminderTime: z.string().optional(),
      remindersEnabled: z.boolean().optional(),
      stageSchedules: z.record(z.string(), stageScheduleSchema.nullable().optional()).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project payload' });
    return;
  }
  try {
    const project = await createContentProject({
      workspaceId: req.user!.workspaceId,
      userId: req.user!.id,
      topic: parsed.data.topic,
      platforms: parsed.data.platforms,
      format: parsed.data.format,
      notes: parsed.data.notes,
      linkedDraftId: parsed.data.linkedDraftId,
      timezone: parsed.data.timezone,
      defaultReminderTime: parsed.data.defaultReminderTime,
      remindersEnabled: parsed.data.remindersEnabled,
      stageSchedules: parsed.data.stageSchedules as
        | Partial<Record<StageType, StageScheduleInput | null>>
        | undefined,
    });
    res.status(201).json({ project });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to create project' });
  }
});

router.patch('/projects/:id', async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      topic: z.string().trim().min(1).max(200).optional(),
      platforms: z.array(z.string()).min(1).optional(),
      format: z.string().optional(),
      notes: z.string().optional(),
      linkedDraftId: z.string().nullable().optional(),
      timezone: z.string().optional(),
      defaultReminderTime: z.string().optional(),
      remindersEnabled: z.boolean().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project update' });
    return;
  }
  try {
    const project = await updateContentProject(
      req.user!.workspaceId,
      String(req.params.id),
      parsed.data
    );
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    res.json({ project });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to update project' });
  }
});

router.patch('/projects/:id/stages/:stageType', async (req: AuthRequest, res: Response) => {
  const stageTypeRaw = String(req.params.stageType).toLowerCase();
  if (!['script', 'shoot', 'editing', 'metadata', 'publish'].includes(stageTypeRaw)) {
    res.status(400).json({ error: 'Invalid stage type' });
    return;
  }
  const parsed = z
    .object({
      scheduledDate: z.string().nullable().optional(),
      scheduledTime: z.string().nullable().optional(),
      status: z.enum(['not_started', 'in_progress', 'completed', 'skipped']).optional(),
      notes: z.string().optional(),
      content: z.record(z.string(), z.unknown()).optional(),
      reminderEnabled: z.boolean().optional(),
      reminderTime: z.string().nullable().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid stage update' });
    return;
  }
  const contentObj = parsed.data.content || {};
  for (const field of ['rawVideoLink', 'editedVideoLink'] as const) {
    const val = contentObj[field];
    if (typeof val === 'string' && val.trim() && !isValidHttpUrl(val)) {
      res.status(400).json({
        error: `${field === 'rawVideoLink' ? 'Raw shoot video link' : 'Edited video link'} must be a valid HTTP or HTTPS URL.`,
      });
      return;
    }
  }
  try {
    const project = await updateContentProjectStage(
      req.user!.workspaceId,
      String(req.params.id),
      stageTypeRaw as StageType,
      {
        scheduledDate: parsed.data.scheduledDate,
        scheduledTime: parsed.data.scheduledTime,
        status: parsed.data.status as StageStatus | undefined,
        notes: parsed.data.notes,
        content: parsed.data.content,
        reminderEnabled: parsed.data.reminderEnabled,
        reminderTime: parsed.data.reminderTime,
      }
    );
    if (!project) {
      res.status(404).json({ error: 'Project or stage not found' });
      return;
    }
    res.json({ project });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to update stage' });
  }
});

router.post('/projects/:id/ensure-draft', async (req: AuthRequest, res: Response) => {
  try {
    const project = await ensureProjectLinkedDraft(
      req.user!.workspaceId,
      String(req.params.id)
    );
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    res.json({ project, linkedDraftId: project.linkedDraftId });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to ensure linked draft' });
  }
});

router.post('/projects/:id/sync-publish', async (req: AuthRequest, res: Response) => {
  try {
    const project = await syncProjectPublishState(
      req.user!.workspaceId,
      String(req.params.id)
    );
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    res.json({ project });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to sync publish status' });
  }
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
