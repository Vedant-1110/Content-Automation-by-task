import { Router } from 'express';
import { z } from 'zod';
import { AuthRequest, requireRole } from '../middleware/auth.js';
import { prisma } from '../utils/prisma.js';
import { creative } from '../services/youtube-creative.js';
import { uploadYouTubeVideo } from '../services/google-oauth.service.js';
const router = Router();
const owner = (req: AuthRequest) => ({
  userId: req.user!.id,
  workspaceId: req.user!.workspaceId,
});
async function preferences(req: AuthRequest) {
  const scope = owner(req);
  const [brand, pref] = await Promise.all([
    prisma.brandKit.findUnique({ where: { workspaceId: scope.workspaceId } }),
    prisma.onboardingPreference.findUnique({
      where: { workspaceId_userId: scope },
    }),
  ]);
  const fields = [
    'contentLanguages',
    'brandVoice',
    'audienceDescription',
    'mainNiche',
    'audienceAgeRanges',
    'audienceLocation',
    'goals',
    'preferredVideoLength',
    'brandName',
    'industry',
  ];
  return {
    brand,
    preferences: Object.fromEntries(
      Object.entries(pref?.data || {}).filter(([k]) => fields.includes(k)),
    ),
  };
}
const db = prisma.youtubeDraft;
router.get('/workspace', async (req: AuthRequest, res) => {
  const { workspaceId } = owner(req);
  const [settings, channels] = await Promise.all([
    preferences(req),
    prisma.socialAccount.findMany({
      where: {
        workspaceId,
        platform: 'YOUTUBE',
        connectionType: 'OAUTH_AUTHORIZED',
        status: 'ACTIVE',
      },
      select: { name: true, id: true, externalId: true, avatarUrl: true },
    }),
  ]);
  res.json({ ...settings, channels });
});
router.get('/drafts', async (req: AuthRequest, res) => {
  const drafts = await db.findMany({
      where: owner(req),
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        title: true,
        status: true,
        result: true,
        updatedAt: true,
      },
    });
  // Older upload receipts contain a video ID but no publishing channel ID.
  const videoIds = drafts.flatMap(({ result }) => {
    if (!result || typeof result !== 'object' || Array.isArray(result)) return [];
    return !result.channelId && typeof result.videoId === 'string' ? [result.videoId] : [];
  });
  const videos = videoIds.length ? await prisma.socialVideo.findMany({
    where: { externalId: { in: videoIds }, socialAccount: { workspaceId: owner(req).workspaceId, platform: 'YOUTUBE' } },
    select: { externalId: true, socialAccount: { select: { externalId: true } } },
  }) : [];
  const channels = new Map(videos.map(video => [video.externalId, video.socialAccount.externalId]));
  res.json(drafts.map(draft => {
    const result = draft.result;
    if (!result || typeof result !== 'object' || Array.isArray(result) || result.channelId || typeof result.videoId !== 'string') return draft;
    return { ...draft, result: { ...result, channelId: channels.get(result.videoId) } };
  }));
});
router.get('/drafts/:id', async (req: AuthRequest, res) => {
  const d = await db.findFirst({
    where: { ...owner(req), id: String(req.params.id) },
  });
  if (!d) {
    res.status(404).json({ error: 'Draft unavailable' });
    return;
  }
  res.json(d);
});
router.put('/drafts/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id),
    scope = owner(req),
    state = req.body;
  if (!state || typeof state.topic !== 'string' || state.id !== id) {
    res.status(400).json({ error: 'Invalid draft' });
    return;
  }
  const data = {
    title: String(state.title || state.topic || 'Untitled video'),
    state,
  };
  await db.upsert({
    where: { id, ...scope },
    create: { id, ...scope, ...data },
    update: data,
    select: { id: true },
  });
  res.json({ id });
});
router.post('/creative', async (req: AuthRequest, res) => {
  try {
    const { action, brief, index } = z
      .object({
        action: z.enum([
          'Generate',
          'Regenerate',
          'Shorten',
          'Expand',
          'Change tone',
          'SEO',
          'art',
        ]),
        brief: z.record(z.string(), z.unknown()),
        index: z.number().int().min(0).max(2).optional(),
      })
      .parse(req.body);
    res.json(
      await creative(action, { ...brief, ...(await preferences(req)) }, index),
    );
  } catch (e) {
    res
      .status(502)
      .json({
        error:
          e instanceof z.ZodError
            ? 'Unexpected creative response. Please regenerate.'
            : (e as Error).message,
      });
  }
});
router.post(
  '/upload',
  requireRole('ADMIN', 'STRATEGIST', 'USER'),
  async (req: AuthRequest, res) => {
    const data = z
      .object({
        approved: z.literal(true),
        id: z.string(),
        channel: z.string(),
        title: z.string().trim().min(1).max(100),
        description: z.string().max(5000),
        tags: z.string(),
        category: z.string(),
        privacy: z.enum(['private', 'unlisted', 'public']),
        publishAt: z.string().datetime().optional(),
        kids: z.boolean(),
        synthetic: z.boolean(),
        notify: z.boolean(),
        short: z.boolean(),
        thumbnail: z.string().max(2796204).optional(),
        video: z.string(),
      })
      .safeParse(req.body);
    if (!data.success) {
      res
        .status(400)
        .json({ error: 'Confirm approval and check video details.' });
      return;
    }
    const d = data.data,
      where = { ...owner(req), id: d.id };
    const account = await prisma.socialAccount.findFirst({
      where: {
        workspaceId: where.workspaceId,
        id: d.channel,
        platform: 'YOUTUBE',
        connectionType: 'OAUTH_AUTHORIZED',
        status: 'ACTIVE',
      },
    });
    const comma = d.video.indexOf(','),
      mimeType = d.video.slice(5, comma - 7);
    const bytes = Buffer.from(d.video.slice(comma + 1), 'base64');
    if (
      !account ||
      !/^data:video\/[\w.+-]+;base64,$/.test(d.video.slice(0, comma + 1)) ||
      !bytes.length ||
      bytes.length > 70 * 1024 * 1024 ||
      (d.publishAt &&
        (d.privacy !== 'private' || Date.parse(d.publishAt) <= Date.now()))
    ) {
      res
        .status(400)
        .json({ error: 'Check channel, video (70 MB maximum) and schedule.' });
      return;
    }
    const lock = await db.updateMany({
      where: { ...where, status: { in: ['Draft', 'Failed'] } },
      data: { status: 'Uploading' },
    });
    if (!lock.count) {
      res
        .status(409)
        .json({
          error:
            'Check history. This draft is missing, uploading or already uploaded.',
        });
      return;
    }
    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });
    let accepted = false;
    try {
      const result = await uploadYouTubeVideo({
        socialAccountId: d.channel,
        title: d.title,
        description: d.description,
        tags: d.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        categoryId: d.category,
        privacyStatus: d.privacy,
        publishAt: d.publishAt,
        madeForKids: d.kids,
        notifySubscribers: d.notify,
        mimeType,
        data: bytes,
        synthetic: d.synthetic,
        thumbnail:
          !d.short && d.thumbnail
            ? Buffer.from(d.thumbnail, 'base64')
            : undefined,
        signal: controller.signal,
      });
      accepted = true;
      const status = d.publishAt ? 'Scheduled' : d.privacy;
      await db.update({
        where,
        data: { result: { ...result, channelId: account.externalId, publishAt: d.publishAt || null }, status },
        select: { id: true },
      });
      res.json({ result, status });
    } catch {
      if (!accepted) await db.updateMany({ where, data: { status: 'Failed' } });
      res
        .status(502)
        .json({
          error:
            'Upload could not be confirmed. Check YouTube Studio before retrying.',
        });
    }
  },
);
router.use(
  (
    _err: unknown,
    _req: AuthRequest,
    res: import('express').Response,
    _next: import('express').NextFunction,
  ) => {
    res
      .status(500)
      .json({
        error: 'Workspace request failed. Check database connectivity.',
      });
  },
);
export default router;
