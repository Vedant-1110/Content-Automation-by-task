import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { uploadYouTubeVideo } from '../services/google-oauth.service.js';
import { publishInstagramReel, scheduleInstagramReel, uploadVideoToCloudinary } from '../services/instagram.service.js';
import { publishFacebookVideo } from '../services/facebook.service.js';

const router = Router();
router.use(requireAuth);

const targetSchema = z.object({
  youtube: z.object({ accountId: z.string().min(1), privacyStatus: z.enum(['private', 'unlisted', 'public']).default('private'), isShort: z.boolean().default(false), madeForKids: z.boolean().default(false), synthetic: z.boolean().default(false), notifySubscribers: z.boolean().default(true), scheduleAt: z.string().datetime().optional(), categoryId: z.string().optional(), tags: z.array(z.string()).default([]) }).optional(),
  instagram: z.object({ accountId: z.string().min(1), shareToFeed: z.boolean().default(true), scheduleAt: z.string().datetime().optional() }).optional(),
  facebook: z.object({ pageId: z.string().min(1), title: z.string().min(1), description: z.string().default(''), scheduleAt: z.string().datetime().optional() }).optional(),
}).refine((value) => Boolean(value.youtube || value.instagram || value.facebook), { message: 'Select at least one target platform.' });

const publishSchema = z.object({
  id: z.string().optional(), title: z.string().trim().min(1).max(200), description: z.string().default(''), caption: z.string().default(''), tags: z.array(z.string()).default([]), hashtags: z.array(z.string()).default([]), video: z.string().optional(), videoUrl: z.string().url().optional(), thumbnail: z.string().optional(), targets: targetSchema,
});

const draftSchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(1).max(200).default('Untitled video'),
  topic: z.string().default(''),
  script: z.string().default(''),
  audience: z.string().default(''),
  tone: z.string().default(''),
  language: z.string().default('English'),
  duration: z.string().default('60 seconds'),
  customCoverPrompt: z.string().default(''),
  canvasFormat: z.enum(['9:16', '16:9']).default('16:9'),
  description: z.string().default(''),
  caption: z.string().default(''),
  tags: z.array(z.string()).default([]),
  hashtags: z.array(z.string()).default([]),
  video: z.string().optional(),
  videoUrl: z.string().url().optional(),
  thumbnail: z.string().optional(),
  targets: z.record(z.string(), z.unknown()).default({}),
});

function dataUriToBuffer(dataUri: string) {
  const match = dataUri.match(/^data:(video\/[\w.+-]+);base64,(.+)$/);
  if (!match) throw new Error('Video must be a valid base64 video data URI.');
  return { mimeType: match[1], data: Buffer.from(match[2], 'base64') };
}

async function account(req: AuthRequest, id: string, platform: 'YOUTUBE' | 'INSTAGRAM' | 'FACEBOOK') {
  const value = await prisma.socialAccount.findFirst({ where: { id, workspaceId: req.user!.workspaceId, platform, status: 'ACTIVE' }, select: { id: true, name: true, platform: true, connectionType: true, externalId: true } });
  if (!value) throw new Error(`${platform} account is not connected or active.`);
  return value;
}

function resultStatus(results: Record<string, unknown>) {
  const values = Object.values(results) as Array<{ status?: string }>;
  const success = values.filter((value) => value.status === 'success' || value.status === 'scheduled').length;
  return success === values.length ? 'completed' : success ? 'partial' : 'failed';
}

router.get('/workspace', async (req: AuthRequest, res: Response) => {
  const workspaceId = req.user!.workspaceId;
  const accounts = await prisma.socialAccount.findMany({ where: { workspaceId, platform: { in: ['YOUTUBE', 'INSTAGRAM', 'FACEBOOK'] }, status: 'ACTIVE' }, select: { id: true, name: true, handle: true, platform: true, connectionType: true, avatarUrl: true, followerCount: true } });
  res.json({ accounts });
});

router.get('/history', async (req: AuthRequest, res: Response) => {
  const workspaceId = req.user!.workspaceId;
  const [contentRecords, youtubeRecords, instagramRecords] = await Promise.all([
    prisma.contentDraft.findMany({ where: { workspaceId }, orderBy: { updatedAt: 'desc' }, take: 100 }),
    prisma.youtubeDraft.findMany({ where: { workspaceId }, orderBy: { updatedAt: 'desc' }, take: 100 }),
    prisma.instagramDraft.findMany({ where: { workspaceId }, orderBy: { updatedAt: 'desc' }, take: 100 }),
  ]);
  const contentHistory = contentRecords.flatMap((record) => {
    try {
      const parsed = JSON.parse(record.body) as { automationCenter?: boolean; targets?: unknown; results?: unknown; result?: unknown; videoUrl?: string; thumbnail?: string; topic?: string; script?: string; caption?: string; description?: string; tags?: string[]; hashtags?: string[] };
      return [{ id: record.id, title: record.title, status: record.status, platform: record.platform, source: parsed.automationCenter ? 'automation' : 'legacy', createdAt: record.createdAt, updatedAt: record.updatedAt, targets: parsed.targets, results: parsed.results || parsed.result || {}, videoUrl: parsed.videoUrl, thumbnail: parsed.thumbnail, topic: parsed.topic, script: parsed.script, caption: parsed.caption, description: parsed.description, tags: parsed.tags, hashtags: parsed.hashtags }];
    } catch { return []; }
  });
  const legacyYoutube = youtubeRecords.map((record) => {
    const state = record.state && typeof record.state === 'object' && !Array.isArray(record.state) ? record.state as Record<string, unknown> : {};
    const arts = Array.isArray(state.arts) ? state.arts as Array<Record<string, unknown>> : [];
    const finalIndex = typeof state.final === 'number' ? state.final : -1;
    const art = finalIndex >= 0 ? arts[finalIndex] : arts[0];
    return { id: `youtube-${record.id}`, title: record.title || String(state.title || state.topic || 'Untitled video'), status: String(record.status).toUpperCase() === 'DRAFT' ? 'DRAFT' : String(record.status).toUpperCase(), platform: 'YOUTUBE', source: 'legacy', createdAt: record.createdAt, updatedAt: record.updatedAt, targets: { youtube: true }, results: record.result || {}, thumbnail: typeof art?.image === 'string' ? art.image : '' };
  });
  const legacyInstagram = instagramRecords.map((record) => {
    const state = record.state && typeof record.state === 'object' && !Array.isArray(record.state) ? record.state as Record<string, unknown> : {};
    const arts = Array.isArray(state.arts) ? state.arts as Array<Record<string, unknown>> : [];
    const finalIndex = typeof state.final === 'number' ? state.final : -1;
    const art = finalIndex >= 0 ? arts[finalIndex] : arts[0];
    return { id: `instagram-${record.id}`, title: record.title || String(state.title || state.topic || 'Untitled Reel'), status: String(record.status).toUpperCase() === 'DRAFT' ? 'DRAFT' : String(record.status).toUpperCase(), platform: 'INSTAGRAM', source: 'legacy', createdAt: record.updatedAt, updatedAt: record.updatedAt, targets: { instagram: true }, results: record.result || {}, thumbnail: typeof art?.image === 'string' ? art.image : '' };
  });
  const history = [...contentHistory, ...legacyYoutube, ...legacyInstagram].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 200);
  res.json({ items: history });
});

router.get('/drafts', async (req: AuthRequest, res: Response) => {
  const workspaceId = req.user!.workspaceId;
  const [contentRecords, youtubeRecords, instagramRecords] = await Promise.all([
    prisma.contentDraft.findMany({ where: { workspaceId, status: 'DRAFT' }, orderBy: { updatedAt: 'desc' }, take: 100 }),
    prisma.youtubeDraft.findMany({ where: { workspaceId, status: { in: ['Draft', 'draft', 'DRAFT'] } }, orderBy: { updatedAt: 'desc' }, take: 100 }),
    prisma.instagramDraft.findMany({ where: { workspaceId, status: { in: ['Draft', 'draft', 'DRAFT'] } }, orderBy: { updatedAt: 'desc' }, take: 100 }),
  ]);
  const items = [
    ...contentRecords.map((record) => ({ id: record.id, title: record.title, status: 'DRAFT', platform: record.platform, source: 'automation', createdAt: record.createdAt, updatedAt: record.updatedAt, results: {} })),
    ...youtubeRecords.map((record) => ({ id: `youtube-${record.id}`, title: record.title, status: 'DRAFT', platform: 'YOUTUBE', source: 'legacy', createdAt: record.createdAt, updatedAt: record.updatedAt, results: record.result || {} })),
    ...instagramRecords.map((record) => ({ id: `instagram-${record.id}`, title: record.title, status: 'DRAFT', platform: 'INSTAGRAM', source: 'legacy', createdAt: record.updatedAt, updatedAt: record.updatedAt, results: record.result || {} })),
  ].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  res.json({ items });
});

router.get('/:id', async (req: AuthRequest, res: Response) => {
  const contentId = String(req.params.id);
  const record = await prisma.contentDraft.findFirst({ where: { id: contentId, workspaceId: req.user!.workspaceId } });
  if (!record) { res.status(404).json({ error: 'Automation item not found.' }); return; }
  try {
    const data = JSON.parse(record.body);
    res.json({ id: record.id, title: record.title, status: record.status, createdAt: record.createdAt, updatedAt: record.updatedAt, ...data });
  } catch { res.status(500).json({ error: 'Automation item data is invalid.' }); }
});

router.post('/drafts', async (req: AuthRequest, res: Response) => {
  const parsed = draftSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid draft.' }); return; }
  const input = parsed.data;
  const id = input.id || crypto.randomUUID();
  const body = JSON.stringify({ automationCenter: true, ...input });
  const record = await prisma.contentDraft.upsert({ where: { id }, create: { id, workspaceId: req.user!.workspaceId, userId: req.user!.id, title: input.title, body, platform: 'YOUTUBE', status: 'DRAFT' }, update: { title: input.title, body, status: 'DRAFT' } });
  res.status(201).json({ id: record.id, status: record.status, updatedAt: record.updatedAt });
});

async function publish(req: AuthRequest, res: Response) {
  const parsed = publishSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid automation request.' }); return; }
  const input = parsed.data;
  const videoBuffer = input.video ? dataUriToBuffer(input.video) : undefined;
  if (!videoBuffer && !input.videoUrl) { res.status(400).json({ error: 'Upload a video or provide a public video URL.' }); return; }
  const results: Record<string, unknown> = {};
  let publicVideoUrl = input.videoUrl;
  try {
    if ((input.targets.instagram || input.targets.facebook) && !publicVideoUrl) publicVideoUrl = await uploadVideoToCloudinary(input.video!);
  } catch (error) {
    if (input.targets.instagram) results.instagram = { status: 'failed', error: `Cloudinary upload failed: ${(error as Error).message}` };
    if (input.targets.facebook) results.facebook = { status: 'failed', error: `Cloudinary upload failed: ${(error as Error).message}` };
  }

  const jobs: Array<Promise<void>> = [];
  if (input.targets.youtube) jobs.push((async () => { try { const target = input.targets.youtube!; const a = await account(req, target.accountId, 'YOUTUBE'); if (!videoBuffer) throw new Error('YouTube requires an uploaded video file, not only a public URL.'); const result = await uploadYouTubeVideo({ socialAccountId: a.id, title: input.title, description: input.description, tags: target.tags.length ? target.tags : input.tags, categoryId: target.categoryId, privacyStatus: target.privacyStatus, publishAt: target.scheduleAt, madeForKids: target.madeForKids, notifySubscribers: target.notifySubscribers, synthetic: target.synthetic, mimeType: videoBuffer.mimeType, data: videoBuffer.data, thumbnail: input.thumbnail ? Buffer.from(input.thumbnail.replace(/^data:image\/\w+;base64,/, ''), 'base64') : undefined }); results.youtube = { status: target.scheduleAt ? 'scheduled' : 'success', url: result.url, externalId: result.videoId, result }; } catch (error) { results.youtube = { status: 'failed', error: (error as Error).message }; } })());
  if (input.targets.instagram && !results.instagram) jobs.push((async () => { try { const target = input.targets.instagram!; const a = await account(req, target.accountId, 'INSTAGRAM'); if (!publicVideoUrl) throw new Error('Instagram requires a public video URL or Cloudinary configuration.'); if (target.scheduleAt) { const result = await scheduleInstagramReel({ videoUrl: publicVideoUrl, caption: [input.caption, ...input.hashtags].filter(Boolean).join('\n\n'), scheduledAt: target.scheduleAt, socialAccountId: a.id, shareToFeed: target.shareToFeed, draftId: input.id }); results.instagram = { status: 'scheduled', externalId: result.id }; } else { const result = await publishInstagramReel({ videoUrl: publicVideoUrl, caption: [input.caption, ...input.hashtags].filter(Boolean).join('\n\n'), socialAccountId: a.id, shareToFeed: target.shareToFeed }); results.instagram = { status: 'success', url: result.permalink, externalId: result.mediaId }; } } catch (error) { results.instagram = { status: 'failed', error: (error as Error).message }; } })());
  if (input.targets.facebook && !results.facebook) jobs.push((async () => { try { const target = input.targets.facebook!; const a = await account(req, target.pageId, 'FACEBOOK'); if (!publicVideoUrl) throw new Error('Facebook requires a public video URL or Cloudinary configuration.'); const result = await publishFacebookVideo({ socialAccountId: a.id, videoUrl: publicVideoUrl, title: target.title, description: target.description || input.description || input.caption, scheduledPublishTime: target.scheduleAt ? Math.floor(new Date(target.scheduleAt).getTime() / 1000) : undefined }); results.facebook = { status: result.scheduled ? 'scheduled' : 'success', url: result.url, externalId: result.id }; } catch (error) { results.facebook = { status: 'failed', error: (error as Error).message }; } })());
  await Promise.allSettled(jobs);
  const status = resultStatus(results);
  const id = input.id || crypto.randomUUID();
  const body = JSON.stringify({ automationCenter: true, targets: input.targets, results, videoUrl: publicVideoUrl, thumbnail: input.thumbnail, description: input.description, caption: input.caption });
  await prisma.contentDraft.upsert({ where: { id }, create: { id, workspaceId: req.user!.workspaceId, userId: req.user!.id, title: input.title, body, platform: 'YOUTUBE', status: status === 'completed' ? 'PUBLISHED' : status === 'partial' ? 'SCHEDULED' : 'FAILED' }, update: { title: input.title, body, status: status === 'completed' ? 'PUBLISHED' : status === 'partial' ? 'SCHEDULED' : 'FAILED' } });
  res.status(status === 'failed' ? 502 : 200).json({ automationId: id, status, results });
}

router.post('/upload', publish);
router.post('/schedule', publish);

router.put('/:id', async (req: AuthRequest, res: Response) => {
  const contentId = String(req.params.id);
  const existing = await prisma.contentDraft.findFirst({ where: { id: contentId, workspaceId: req.user!.workspaceId } });
  if (!existing) { res.status(404).json({ error: 'Automation item not found.' }); return; }
  const incoming = req.body as Record<string, unknown>;
  let current: Record<string, unknown> = {};
  try { current = JSON.parse(existing.body) as Record<string, unknown>; } catch { /* replace invalid legacy data */ }
  const next: Record<string, unknown> = { ...current, automationCenter: true, ...incoming };
  const title = typeof next.title === 'string' && next.title.trim() ? next.title.trim() : existing.title;
  const status = ['DRAFT', 'SCHEDULED', 'PUBLISHED', 'FAILED'].includes(String(incoming.status)) ? String(incoming.status) as 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'FAILED' : existing.status;
  const record = await prisma.contentDraft.update({ where: { id: existing.id }, data: { title, body: JSON.stringify(next), status } });
  res.json({ id: record.id, title: record.title, status: record.status, updatedAt: record.updatedAt });
});

router.delete('/:id', async (req: AuthRequest, res: Response) => {
  const contentId = String(req.params.id);
  const existing = await prisma.contentDraft.findFirst({ where: { id: contentId, workspaceId: req.user!.workspaceId } });
  if (!existing) { res.status(404).json({ error: 'Automation item not found.' }); return; }
  await prisma.contentDraft.delete({ where: { id: existing.id } });
  res.status(204).send();
});

export default router;
