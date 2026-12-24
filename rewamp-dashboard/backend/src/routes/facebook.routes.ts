import { Router, Response } from 'express';
import { z } from 'zod';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { prisma } from '../utils/prisma.js';
import { decryptSecret } from '../utils/crypto.js';
import {
  generateFacebookPostCopy,
  generateFacebookReplySuggestion,
  generateFacebookScript,
  generateFacebookThumbnail,
} from '../services/facebook-creative.js';
import {
  listFacebookMediaComments,
  postFacebookComment,
  publishFacebookPost,
  publishFacebookVideo,
  replyToFacebookComment,
  syncFacebookAccount,
} from '../services/facebook.service.js';
import { uploadVideoToCloudinary } from '../services/instagram.service.js';
import { fetchFacebookTrendsViaApify } from '../services/facebook-trends.service.js';

const router = Router();
router.use(requireAuth);

async function getWorkspaceFacebookAccount(accountId: string, workspaceId: string) {
  const account = await prisma.socialAccount.findFirst({
    where: { id: accountId, workspaceId, platform: 'FACEBOOK' },
  });
  if (!account) {
    throw new Error('Facebook account not found in your workspace.');
  }
  return account;
}

router.get('/workspace', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const workspaceId = req.user!.workspaceId;
    const userId = req.user!.id;
    const [accounts, brandKit, pref] = await Promise.all([
      prisma.socialAccount.findMany({
        where: { workspaceId, platform: 'FACEBOOK', status: 'ACTIVE' },
        select: {
          id: true,
          externalId: true,
          name: true,
          handle: true,
          avatarUrl: true,
          followerCount: true,
          connectionType: true,
          accountType: true,
          lastSyncedAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.brandKit.findUnique({ where: { workspaceId } }),
      prisma.onboardingPreference.findUnique({
        where: { workspaceId_userId: { workspaceId, userId } },
      }),
    ]);

    res.json({ accounts, brandKit, preferences: pref?.data || {} });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/trends', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const query = String(req.query.q || req.query.niche || 'finance');
    const mode = req.query.mode === 'recent' ? 'recent' : 'top';
    const format = req.query.format === 'all' ? 'all' : 'videos';
    const country = String(req.query.country || 'IN').toUpperCase();
    const cacheOnly = req.query.cacheOnly === '1';
    const result = await fetchFacebookTrendsViaApify({ query, mode, format, country, cacheOnly });
    res.json(result);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: (err as Error).message || 'Facebook trending videos provider failed',
    });
  }
});

router.get('/trending-videos', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const niche = String(req.query.niche || req.query.q || 'finance');
    const mode = req.query.mode === 'recent' ? 'recent' : 'top';
    const format = req.query.format === 'all' ? 'all' : 'videos';
    const country = String(req.query.country || 'IN').toUpperCase();
    const cacheOnly = req.query.cacheOnly === '1';
    const providerMode = (process.env.FB_TREND_PROVIDER_MODE || 'meta_only').toLowerCase();

    if (providerMode === 'meta_only') {
      res.status(403).json({
        ok: false,
        provider: 'META_GRAPH_API',
        error:
          'Public Facebook content discovery requires Meta Page Public Content Access approval. Your own Page videos are not shown as public trends.',
      });
      return;
    }

    const result = await fetchFacebookTrendsViaApify({ query: niche, mode, format, country, cacheOnly });
    res.json(result);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: (err as Error).message || 'Facebook trending videos provider failed',
    });
  }
});

router.post('/generate-script', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = z
      .object({
        topic: z.string().min(2),
        audience: z.string().optional(),
        tone: z.string().optional(),
        objective: z.string().optional(),
        cta: z.string().optional(),
        instructions: z.string().optional(),
        refs: z
          .array(
            z.object({
              title: z.string(),
              caption: z.string().optional(),
              ownerUsername: z.string().optional(),
              permalink: z.string().optional(),
              viewCount: z.number().optional(),
              likeCount: z.number().optional(),
              commentCount: z.number().optional(),
              shareCount: z.number().optional(),
              trendScore: z.number().optional(),
            }),
          )
          .max(3)
          .optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid script brief', details: parsed.error.flatten() });
      return;
    }

    const result = await generateFacebookScript(parsed.data);
    res.json(result);
  } catch (err) {
    res.status(502).json({ error: (err as Error).message });
  }
});

router.post('/generate-copy', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = z
      .object({
        topic: z.string().min(2),
        tone: z.string().optional(),
        objective: z.string().optional(),
        instructions: z.string().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid post copy brief', details: parsed.error.flatten() });
      return;
    }

    const result = await generateFacebookPostCopy(parsed.data);
    res.json(result);
  } catch (err) {
    res.status(502).json({ error: (err as Error).message });
  }
});

router.post('/generate-thumbnail', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = z
      .object({
        prompt: z.string().min(3),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Thumbnail prompt must be at least 3 characters.' });
      return;
    }

    const imageDataUrl = await generateFacebookThumbnail(parsed.data.prompt);
    res.json({ imageDataUrl });
  } catch (err) {
    res.status(502).json({ error: (err as Error).message });
  }
});

router.post('/publish-post', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = z
      .object({
        accountId: z.string().min(1),
        message: z.string().min(1).max(63206),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Account and post message are required.' });
      return;
    }

    const account = await getWorkspaceFacebookAccount(parsed.data.accountId, req.user!.workspaceId);
    const result = await publishFacebookPost(account.id, parsed.data.message);
    res.json({ published: true, postId: result.id });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.post('/publish-video', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = z
      .object({
        accountId: z.string().min(1),
        videoDataUrl: z.string().min(1).optional(),
        videoUrl: z.string().url().optional(),
        title: z.string().optional(),
        description: z.string().optional(),
        scheduledPublishTime: z.number().int().positive().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success || (!parsed.data.videoDataUrl && !parsed.data.videoUrl)) {
      res.status(400).json({ error: 'Account and a video file (or video URL) are required.' });
      return;
    }

    const account = await getWorkspaceFacebookAccount(parsed.data.accountId, req.user!.workspaceId);
    let publicVideoUrl = parsed.data.videoUrl;
    if (!publicVideoUrl && parsed.data.videoDataUrl) {
      const comma = parsed.data.videoDataUrl.indexOf(',');
      if (!parsed.data.videoDataUrl.startsWith('data:video/') || comma === -1) {
        res.status(400).json({ error: 'Please upload a valid video file (MP4, MOV, WebM).' });
        return;
      }
      const bytes = Buffer.from(parsed.data.videoDataUrl.slice(comma + 1), 'base64');
      if (!bytes.length || bytes.length > 70 * 1024 * 1024) {
        res.status(400).json({ error: 'Video must be a valid video file up to 70 MB.' });
        return;
      }
      publicVideoUrl = await uploadVideoToCloudinary(parsed.data.videoDataUrl);
    }

    const result = await publishFacebookVideo({
      socialAccountId: account.id,
      videoUrl: publicVideoUrl!,
      title: parsed.data.title,
      description: parsed.data.description,
      scheduledPublishTime: parsed.data.scheduledPublishTime,
    });
    res.json({ published: true, ...result });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.get('/posts', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const accountId = String(req.query.accountId || '');
    if (!accountId) {
      res.status(400).json({ error: 'accountId is required.' });
      return;
    }
    const account = await getWorkspaceFacebookAccount(accountId, req.user!.workspaceId);
    const posts = await prisma.socialVideo.findMany({
      where: { socialAccountId: account.id },
      orderBy: { publishedAt: 'desc' },
      take: 25,
      select: {
        id: true,
        externalId: true,
        title: true,
        description: true,
        thumbnailUrl: true,
        publishedAt: true,
        likeCount: true,
        commentCount: true,
      },
    });
    res.json({ posts });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.post('/sync', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const accountId = String(req.body?.accountId || '');
    if (!accountId) {
      res.status(400).json({ error: 'accountId is required.' });
      return;
    }
    const account = await getWorkspaceFacebookAccount(accountId, req.user!.workspaceId);
    const syncResult = await syncFacebookAccount(account.id);
    res.json({ syncResult });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.get('/comments', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const accountId = String(req.query.accountId || '');
    const objectId = String(req.query.objectId || '');
    if (!accountId || !objectId) {
      res.status(400).json({ error: 'accountId and objectId are required.' });
      return;
    }
    const account = await getWorkspaceFacebookAccount(accountId, req.user!.workspaceId);
    const comments = await listFacebookMediaComments(account.id, objectId);
    res.json({ comments });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.post('/suggest-reply', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = z
      .object({
        commentText: z.string().min(1),
        author: z.string().optional(),
        postTitle: z.string().optional(),
        tone: z.string().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'commentText is required.' });
      return;
    }
    const result = await generateFacebookReplySuggestion(parsed.data);
    res.json(result);
  } catch (err) {
    res.status(502).json({ error: (err as Error).message });
  }
});

router.post('/reply-comment', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = z
      .object({
        accountId: z.string().min(1),
        commentId: z.string().min(1),
        message: z.string().min(1).max(8000),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'accountId, commentId, and message are required.' });
      return;
    }
    const account = await getWorkspaceFacebookAccount(parsed.data.accountId, req.user!.workspaceId);
    const result = await replyToFacebookComment(account.id, parsed.data.commentId, parsed.data.message);
    res.json({ replied: true, id: result.id });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.post('/post-comment', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = z
      .object({
        accountId: z.string().min(1),
        objectId: z.string().min(1),
        message: z.string().min(1).max(8000),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'accountId, objectId, and message are required.' });
      return;
    }
    const account = await getWorkspaceFacebookAccount(parsed.data.accountId, req.user!.workspaceId);
    const result = await postFacebookComment(account.id, parsed.data.objectId, parsed.data.message);
    res.json({ posted: true, id: result.id });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

export default router;
