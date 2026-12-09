import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { resolveYouTubeChannel, syncYouTubeAccount } from '../services/youtube.service.js';
import { getGoogleAuthUrl, handleGoogleOAuthCallback } from '../services/google-oauth.service.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const accounts = await prisma.socialAccount.findMany({
      where: { workspaceId: req.user!.workspaceId },
      include: {
        youtubeChannel: true,
        _count: { select: { videos: true, conversations: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ accounts });
  } catch (err) {
    console.error('List accounts error:', err);
    res.status(500).json({ error: 'Failed to load connected accounts' });
  }
});

const addYouTubePublicSchema = z.object({
  channelInput: z.string().min(2, 'Enter a YouTube channel URL, @handle, or UC... ID'),
});

router.post('/youtube/public', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = addYouTubePublicSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid channel input' });
      return;
    }

    const resolved = await resolveYouTubeChannel(parsed.data.channelInput);

    const existing = await prisma.socialAccount.findUnique({
      where: {
        workspaceId_platform_externalId: {
          workspaceId: req.user!.workspaceId,
          platform: 'YOUTUBE',
          externalId: resolved.channelId,
        },
      },
    });

    if (existing) {
      res.status(409).json({ error: 'This YouTube channel is already connected to your workspace.' });
      return;
    }

    const account = await prisma.socialAccount.create({
      data: {
        workspaceId: req.user!.workspaceId,
        userId: req.user!.id,
        platform: 'YOUTUBE',
        connectionType: 'PUBLIC_TRACKED',
        externalId: resolved.channelId,
        name: resolved.title,
        handle: resolved.customUrl,
        avatarUrl: resolved.thumbnailUrl,
        status: 'ACTIVE',
        followerCount: resolved.subscriberCount,
      },
    });

    // Trigger initial synchronization
    let syncResult = { videosSynced: 0, commentsSynced: 0 };
    try {
      syncResult = await syncYouTubeAccount(account.id);
    } catch (syncErr) {
      console.warn('Initial sync warning:', (syncErr as Error).message);
    }

    await prisma.activityLog.create({
      data: {
        userId: req.user!.id,
        action: 'YOUTUBE_PUBLIC_CHANNEL_ADDED',
        entityType: 'SocialAccount',
        entityId: account.id,
        details: { channelId: resolved.channelId, title: resolved.title },
      },
    });

    const updatedAccount = await prisma.socialAccount.findUnique({
      where: { id: account.id },
      include: {
        youtubeChannel: true,
        _count: { select: { videos: true, conversations: true } },
      },
    });

    res.status(201).json({ account: updatedAccount, syncResult });
  } catch (err) {
    console.error('Add YouTube public channel error:', err);
    res.status(400).json({ error: (err as Error).message || 'Failed to add YouTube channel' });
  }
});

router.post('/:id/sync', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const account = await prisma.socialAccount.findFirst({
      where: { id, workspaceId: req.user!.workspaceId },
    });

    if (!account) {
      res.status(404).json({ error: 'Account not found in your workspace' });
      return;
    }

    if (account.platform !== 'YOUTUBE') {
      res.status(400).json({ error: `Sync for ${account.platform} is not yet configured.` });
      return;
    }

    const syncResult = await syncYouTubeAccount(account.id);
    res.json({ ok: true, syncResult });
  } catch (err) {
    console.error('Manual sync error:', err);
    res.status(500).json({ error: (err as Error).message || 'Synchronization failed' });
  }
});

router.delete('/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const account = await prisma.socialAccount.findFirst({
      where: { id, workspaceId: req.user!.workspaceId },
    });

    if (!account) {
      res.status(404).json({ error: 'Account not found in your workspace' });
      return;
    }

    await prisma.socialAccount.delete({ where: { id: account.id } });
    await prisma.activityLog.create({
      data: {
        userId: req.user!.id,
        action: 'SOCIAL_ACCOUNT_DISCONNECTED',
        entityType: 'SocialAccount',
        entityId: account.id,
        details: { platform: account.platform, name: account.name },
      },
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('Delete account error:', err);
    res.status(500).json({ error: 'Failed to disconnect account' });
  }
});

router.get('/oauth/google/status', (_req: AuthRequest, res: Response): void => {
  const configured = Boolean(
    process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.GOOGLE_REDIRECT_URI
  );
  res.json({
    configured,
    message: configured
      ? 'Google OAuth 2.0 is configured.'
      : 'Google OAuth 2.0 credentials (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI) are not yet configured.',
  });
});

router.get('/oauth/google/url', (req: AuthRequest, res: Response): void => {
  try {
    const state = Buffer.from(
      JSON.stringify({ userId: req.user!.id, workspaceId: req.user!.workspaceId })
    ).toString('base64url');
    const url = getGoogleAuthUrl(state);
    res.json({ url });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.get('/oauth/google/callback', async (req, res: Response): Promise<void> => {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  try {
    const { code, state } = req.query as { code?: string; state?: string };
    if (!code || !state) {
      res.redirect(`${frontendUrl}/dashboard/accounts?oauth=error`);
      return;
    }
    const decoded = JSON.parse(Buffer.from(state, 'base64url').toString('utf8')) as {
      userId: string;
      workspaceId: string;
    };
    await handleGoogleOAuthCallback(code, decoded.userId, decoded.workspaceId);
    res.redirect(`${frontendUrl}/dashboard/accounts?oauth=success`);
  } catch (err) {
    console.error('Google OAuth callback error:', err);
    res.redirect(`${frontendUrl}/dashboard/accounts?oauth=error`);
  }
});

export default router;
