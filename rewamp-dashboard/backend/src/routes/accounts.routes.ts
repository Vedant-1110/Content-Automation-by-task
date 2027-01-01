import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma, withDbRetry } from '../utils/prisma.js';
import { revokeUpstreamOAuthToken } from '../services/compliance-cleanup.service.js';
import { decryptSecret } from '../utils/crypto.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { signToken } from '../middleware/auth.js';
import { resolveYouTubeChannel, syncYouTubeAccount } from '../services/youtube.service.js';
import { getGoogleAuthUrl, handleGoogleOAuthCallback, refreshGoogleAccountToken } from '../services/google-oauth.service.js';
import { syncLinkedInAccount } from '../services/linkedin.service.js';
import {
  getLinkedInAuthUrl,
  handleLinkedInOAuthCallback,
  publishLinkedInPost,
  upsertLinkedInAccountFromToken,
} from '../services/linkedin-oauth.service.js';
import {
  connectBufferLinkedInChannels,
  createBufferPost,
  listBufferChannels,
} from '../services/buffer.service.js';
import {
  connectFacebookFromToken,
  getFacebookAuthUrl,
  handleFacebookOAuthCallback,
  publishFacebookPost,
  syncFacebookAccount,
} from '../services/facebook.service.js';
import {
  connectInstagramFromToken,
  getInstagramAuthUrl,
  handleInstagramOAuthCallback,
  syncInstagramAccount,
} from '../services/instagram.service.js';
import { consumeOAuthTransaction, createOAuthTransaction, redactOAuthError } from '../services/oauth-transaction.service.js';
import { signInWithGoogle } from '../services/google-auth.service.js';
import {
  computeConnectionStatus,
  syncAccountSafely,
  syncWorkspaceStaleAccounts,
} from '../services/account-sync.service.js';
import { emitNotification } from '../services/notification.service.js';

const router = Router();

// OAuth callbacks are redirected directly by external providers without Authorization headers
router.get('/oauth/google/callback', async (req, res: Response): Promise<void> => {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  try {
    const { code, state } = req.query as { code?: string; state?: string };
    if (!code || !state) {
      res.redirect(`${frontendUrl}/dashboard/accounts?oauth=error&platform=youtube`);
      return;
    }
    try {
      const transaction = await consumeOAuthTransaction(state, 'YOUTUBE');
      await handleGoogleOAuthCallback(code, transaction.userId, transaction.workspaceId);
      res.redirect(`${frontendUrl}/dashboard/accounts?oauth=success&platform=youtube`);
    } catch (youtubeFlowError) {
      // The same registered callback also accepts app-login states.
      const { user, workspace, needsOnboarding } = await signInWithGoogle(code, state);
      const token = signToken({ userId: user.id, role: user.role });
      res.cookie('auth_token', token, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 7 * 24 * 60 * 60 * 1000, secure: process.env.NODE_ENV === 'production' });
      res.redirect(`${frontendUrl}${needsOnboarding ? '/onboarding' : '/dashboard'}?oauth=google-success&workspace=${encodeURIComponent(workspace.id)}`);
      void youtubeFlowError;
    }
  } catch (err) {
    console.error('Google OAuth callback error:', redactOAuthError(err));
    res.redirect(`${frontendUrl}/dashboard/accounts?oauth=error&platform=youtube`);
  }
});

router.get('/oauth/linkedin/callback', async (req, res: Response): Promise<void> => {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  try {
    const { code, state, error: oauthError } = req.query as {
      code?: string;
      state?: string;
      error?: string;
    };
    if (oauthError || !code || !state) {
      res.redirect(`${frontendUrl}/dashboard/accounts?oauth=error&platform=linkedin`);
      return;
    }
    const transaction = await consumeOAuthTransaction(state, 'LINKEDIN');
    const account = await handleLinkedInOAuthCallback(code, transaction.userId, transaction.workspaceId);
    await prisma.activityLog.create({
      data: {
        userId: transaction.userId,
        action: 'LINKEDIN_ACCOUNT_CONNECTED',
        entityType: 'SocialAccount',
        entityId: account.id,
        details: { externalId: account.externalId, name: account.name },
      },
    });
    res.redirect(`${frontendUrl}/dashboard/accounts?oauth=success&platform=linkedin`);
  } catch (err) {
    console.error('LinkedIn OAuth callback error:', redactOAuthError(err));
    res.redirect(`${frontendUrl}/dashboard/accounts?oauth=error&platform=linkedin`);
  }
});

router.get('/oauth/facebook/callback', async (req, res: Response): Promise<void> => {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  try {
    const { code, state, error: oauthError } = req.query as {
      code?: string;
      state?: string;
      error?: string;
    };
    if (oauthError || !code || !state) {
      res.redirect(`${frontendUrl}/dashboard/accounts?oauth=error&platform=facebook`);
      return;
    }
    try {
      const transaction = await consumeOAuthTransaction(state, 'FACEBOOK');
      const accounts = await handleFacebookOAuthCallback(code, transaction.userId, transaction.workspaceId);
      for (const acc of accounts) {
        await prisma.activityLog.create({ data: { userId: transaction.userId, action: 'FACEBOOK_ACCOUNT_CONNECTED', entityType: 'SocialAccount', entityId: acc.id, details: { externalId: acc.externalId, name: acc.name, via: 'oauth' } } });
      }
      res.redirect(`${frontendUrl}/dashboard/accounts?oauth=success&platform=facebook`);
    } catch (facebookFlowError) {
      const transaction = await consumeOAuthTransaction(state, 'INSTAGRAM');
      const account = await handleInstagramOAuthCallback(code, transaction.userId, transaction.workspaceId);
      if (account) await prisma.activityLog.create({ data: { userId: transaction.userId, action: 'INSTAGRAM_ACCOUNT_CONNECTED', entityType: 'SocialAccount', entityId: account.id, details: { externalId: account.externalId, name: account.name, via: 'facebook-login' } } });
      res.redirect(`${frontendUrl}/dashboard/accounts?oauth=success&platform=instagram`);
      void facebookFlowError;
    }
  } catch (err) {
    console.error('Facebook OAuth callback error:', redactOAuthError(err));
    res.redirect(`${frontendUrl}/dashboard/accounts?oauth=error&platform=facebook`);
  }
});

router.get('/oauth/instagram/callback', async (req, res: Response): Promise<void> => {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  try {
    const { code, state, error: oauthError } = req.query as { code?: string; state?: string; error?: string };
    if (oauthError || !code || !state) { res.redirect(`${frontendUrl}/dashboard/accounts?oauth=error&platform=instagram`); return; }
    const transaction = await consumeOAuthTransaction(state, 'INSTAGRAM');
    const account = await handleInstagramOAuthCallback(code, transaction.userId, transaction.workspaceId);
    if (account) await prisma.activityLog.create({ data: { userId: transaction.userId, action: 'INSTAGRAM_ACCOUNT_CONNECTED', entityType: 'SocialAccount', entityId: account.id, details: { externalId: account.externalId, name: account.name, via: 'oauth' } } });
    res.redirect(`${frontendUrl}/dashboard/accounts?oauth=success&platform=instagram`);
  } catch (err) {
    console.error('Instagram OAuth callback error:', redactOAuthError(err));
    res.redirect(`${frontendUrl}/dashboard/accounts?oauth=error&platform=instagram`);
  }
});

router.use(requireAuth);

const publicAccount = (account: Record<string, unknown>) => {
  const { accessTokenEncrypted: _access, refreshTokenEncrypted: _refresh, ...safe } = account;
  const computed = computeConnectionStatus(
    account as Parameters<typeof computeConnectionStatus>[0]
  );
  return {
    ...safe,
    ...computed,
  };
};

router.get('/providers', (_req: AuthRequest, res: Response): void => {
  const providers = [
    { provider: 'INSTAGRAM', configured: Boolean(process.env.INSTAGRAM_APP_ID && process.env.INSTAGRAM_APP_SECRET), capabilities: ['profile', 'media', 'comments', 'publishing'] },
    { provider: 'FACEBOOK', configured: Boolean(process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET), capabilities: ['pages', 'publishing', 'comments', 'messaging'] },
    { provider: 'LINKEDIN', configured: Boolean(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET), capabilities: ['profile', 'publishing'] },
    { provider: 'YOUTUBE', configured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET), capabilities: ['channel', 'videos', 'analytics', 'comments', 'upload'] },
  ];
  res.json({ providers });
});

router.get('/', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const accounts = await withDbRetry(() =>
      prisma.socialAccount.findMany({
        where: { workspaceId: req.user!.workspaceId },
        include: {
          youtubeChannel: true,
          _count: { select: { videos: true, conversations: true } },
        },
        orderBy: { createdAt: 'desc' },
      })
    );
    res.json({ accounts: accounts.map((account) => publicAccount(account as unknown as Record<string, unknown>)) });
  } catch (err) {
    console.error('List accounts error:', err);
    res.status(500).json({ error: 'Failed to load connected accounts' });
  }
});

router.get('/:id/details', async (req: AuthRequest, res: Response): Promise<void> => {
  const account = await prisma.socialAccount.findFirst({ where: { id: String(req.params.id), workspaceId: req.user!.workspaceId } });
  if (!account) { res.status(404).json({ error: 'Account not found' }); return; }
  res.json({ account: publicAccount(account as unknown as Record<string, unknown>) });
});

router.post('/:id/reconnect', async (req: AuthRequest, res: Response): Promise<void> => {
  const account = await prisma.socialAccount.findFirst({ where: { id: String(req.params.id), workspaceId: req.user!.workspaceId } });
  if (!account) { res.status(404).json({ error: 'Account not found' }); return; }
  const provider = account.platform === 'YOUTUBE' ? 'google' : account.platform.toLowerCase();
  const endpoint = provider === 'google' ? '/accounts/oauth/google/url' : `/accounts/oauth/${provider}/url`;
  res.json({ reconnect: true, provider, authorizationEndpoint: endpoint });
});

router.post('/:id/refresh', async (req: AuthRequest, res: Response): Promise<void> => {
  const account = await prisma.socialAccount.findFirst({ where: { id: String(req.params.id), workspaceId: req.user!.workspaceId } });
  if (!account) { res.status(404).json({ error: 'Account not found' }); return; }
  if (account.platform !== 'YOUTUBE' || !account.refreshTokenEncrypted) {
    res.status(409).json({ error: 'This provider does not support automatic token refresh; reconnect the account.' }); return;
  }
  try {
    const refreshed = await refreshGoogleAccountToken(account.id);
    res.json({ account: publicAccount(refreshed as unknown as Record<string, unknown>) });
  } catch (err) {
    await prisma.socialAccount.update({ where: { id: account.id }, data: { status: 'REAUTH_REQUIRED' } });
    res.status(409).json({ error: 'The provider rejected the refresh. Reconnect this account.' });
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

router.post('/sync-stale', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const force = req.query.force === '1' || req.body?.force === true;
    const summary = await syncWorkspaceStaleAccounts(req.user!.workspaceId, force);
    res.json({ ok: true, ...summary });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Auto-sync failed' });
  }
});

router.post('/:id/sync', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const account = await withDbRetry(() =>
      prisma.socialAccount.findFirst({
        where: { id, workspaceId: req.user!.workspaceId },
      })
    );

    if (!account) {
      res.status(404).json({ error: 'Account not found in your workspace' });
      return;
    }

    const syncOutcome = await syncAccountSafely(account.id);
    if (!syncOutcome.ok) {
      res.status(syncOutcome.skipped ? 409 : 502).json({
        error: syncOutcome.error || 'Synchronization failed',
      });
      return;
    }
    res.json({ ok: true, syncResult: syncOutcome.result });
  } catch (err) {
    console.error('Manual sync error:', err);
    res.status(500).json({ error: (err as Error).message || 'Synchronization failed' });
  }
});

router.delete('/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const account = await withDbRetry(() =>
      prisma.socialAccount.findFirst({
        where: { id, workspaceId: req.user!.workspaceId },
      })
    );

    if (!account) {
      res.status(404).json({ error: 'Account not found in your workspace' });
      return;
    }

    if (account.accessTokenEncrypted) {
      await revokeUpstreamOAuthToken(account.platform, decryptSecret(account.accessTokenEncrypted));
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
    void emitNotification({
      userId: req.user!.id,
      workspaceId: req.user!.workspaceId,
      type: 'warning',
      category: 'accounts',
      title: `${account.platform} account disconnected`,
      message: `${account.name} was disconnected from your workspace.`,
      link: '/dashboard/accounts',
    }).catch(() => {});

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
  void (async () => {
   try {
    const state = await createOAuthTransaction({ provider: 'YOUTUBE', userId: req.user!.id, workspaceId: req.user!.workspaceId });
    const url = getGoogleAuthUrl(state);
    res.json({ url });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
  })();
});

router.get('/oauth/linkedin/status', (_req: AuthRequest, res: Response): void => {
  const oauthConfigured = Boolean(
    process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET
  );
  const tokenConfigured = Boolean(process.env.LINKEDIN_ACCESS_TOKEN);
  res.json({
    configured: oauthConfigured || tokenConfigured,
    oauthConfigured,
    tokenConfigured,
    message: oauthConfigured
      ? 'LinkedIn OAuth 2.0 is configured.'
      : tokenConfigured
        ? 'LinkedIn Access Token is configured in .env.'
        : 'LinkedIn credentials (LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET, or LINKEDIN_ACCESS_TOKEN) are not yet configured.',
  });
});

router.get('/oauth/linkedin/url', (req: AuthRequest, res: Response): void => {
  void (async () => {
   try {
    const state = await createOAuthTransaction({ provider: 'LINKEDIN', userId: req.user!.id, workspaceId: req.user!.workspaceId });
    const url = getLinkedInAuthUrl(state);
    res.json({ url });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
  })();
});

const connectLinkedInTokenSchema = z.object({
  accessToken: z.string().optional(),
});

router.post('/linkedin/token', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = connectLinkedInTokenSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request body' });
      return;
    }

    const token = parsed.data.accessToken?.trim() || process.env.LINKEDIN_ACCESS_TOKEN?.trim();
    if (!token) {
      res.status(400).json({
        error:
          'No LinkedIn access token provided, and LINKEDIN_ACCESS_TOKEN is not set in backend .env.',
      });
      return;
    }

    const account = await upsertLinkedInAccountFromToken(
      token,
      req.user!.id,
      req.user!.workspaceId
    );

    await prisma.activityLog.create({
      data: {
        userId: req.user!.id,
        action: 'LINKEDIN_ACCOUNT_CONNECTED',
        entityType: 'SocialAccount',
        entityId: account.id,
        details: { externalId: account.externalId, name: account.name, via: 'access_token' },
      },
    });

    const fullAccount = await prisma.socialAccount.findUnique({
      where: { id: account.id },
      include: {
        youtubeChannel: true,
        _count: { select: { videos: true, conversations: true } },
      },
    });

    res.status(201).json({ account: fullAccount });
  } catch (err) {
    console.error('Connect LinkedIn token error:', err);
    res.status(400).json({ error: (err as Error).message || 'Failed to connect LinkedIn account' });
  }
});

router.get('/buffer/status', (_req: AuthRequest, res: Response): void => {
  const configured = Boolean(process.env.BUFFER_API_KEY?.trim());
  res.json({
    configured,
    message: configured
      ? 'Buffer API is configured.'
      : 'BUFFER_API_KEY is not yet configured in backend .env.',
  });
});

router.get('/buffer/channels', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const service = typeof req.query.service === 'string' ? req.query.service : 'linkedin';
    const channels = await listBufferChannels(service || undefined);
    res.json({ channels });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Failed to load Buffer channels' });
  }
});

const connectBufferLinkedInSchema = z.object({
  channelId: z.string().optional(),
});

router.post('/linkedin/buffer', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = connectBufferLinkedInSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request body' });
      return;
    }

    const accounts = await connectBufferLinkedInChannels(
      req.user!.id,
      req.user!.workspaceId,
      parsed.data.channelId
    );

    for (const acc of accounts) {
      await prisma.activityLog.create({
        data: {
          userId: req.user!.id,
          action: 'LINKEDIN_BUFFER_CONNECTED',
          entityType: 'SocialAccount',
          entityId: acc.id,
          details: { externalId: acc.externalId, name: acc.name, via: 'buffer' },
        },
      });
    }

    res.status(201).json({ accounts, account: accounts[0] });
  } catch (err) {
    console.error('Connect LinkedIn via Buffer error:', err);
    res.status(400).json({ error: (err as Error).message || 'Failed to connect LinkedIn via Buffer' });
  }
});

const publishPostSchema = z.object({
  text: z.string().min(1, 'Post text is required'),
  mode: z.enum(['addToQueue', 'shareNow']).optional(),
});

router.post('/:id/publish', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const parsed = publishPostSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid post payload' });
      return;
    }

    const account = await prisma.socialAccount.findFirst({
      where: { id, workspaceId: req.user!.workspaceId },
    });

    if (!account) {
      res.status(404).json({ error: 'Account not found in your workspace' });
      return;
    }

    if (account.platform === 'FACEBOOK') {
      const result = await publishFacebookPost(account.id, parsed.data.text);
      res.status(201).json({ ok: true, post: result });
      return;
    }

    if (account.platform !== 'LINKEDIN') {
      res.status(400).json({ error: `Publishing for ${account.platform} is not yet configured.` });
      return;
    }

    const meta = (account.metadata as Record<string, unknown> | null) || {};
    const result =
      meta.provider === 'buffer' || (!account.accessTokenEncrypted && process.env.BUFFER_API_KEY)
        ? await createBufferPost(account.id, parsed.data.text, parsed.data.mode || 'addToQueue')
        : await publishLinkedInPost(account.id, parsed.data.text);

    res.status(201).json({ ok: true, post: result });
  } catch (err) {
    console.error('Publish post error:', err);
    res.status(400).json({ error: (err as Error).message || 'Failed to publish post' });
  }
});

router.get('/oauth/facebook/status', (_req: AuthRequest, res: Response): void => {
  const oauthConfigured = Boolean(
    process.env.FACEBOOK_APP_ID?.trim() && process.env.FACEBOOK_APP_SECRET?.trim()
  );
  const tokenConfigured = Boolean(process.env.FACEBOOK_ACCESS_TOKEN?.trim());
  res.json({
    configured: oauthConfigured || tokenConfigured,
    oauthConfigured,
    tokenConfigured,
    message: tokenConfigured
      ? 'Facebook Access Token is configured in .env.'
      : oauthConfigured
        ? 'Facebook OAuth is configured.'
        : 'Facebook credentials (FACEBOOK_APP_ID, FACEBOOK_APP_SECRET, or FACEBOOK_ACCESS_TOKEN) are not yet configured.',
  });
});

router.get('/oauth/instagram/url', (req: AuthRequest, res: Response): void => {
  void (async () => {
    try {
      const state = await createOAuthTransaction({ provider: 'INSTAGRAM', userId: req.user!.id, workspaceId: req.user!.workspaceId });
      res.json({ url: getInstagramAuthUrl(state) });
    } catch (err) { res.status(400).json({ error: (err as Error).message }); }
  })();
});

router.get('/oauth/facebook/url', (req: AuthRequest, res: Response): void => {
  void (async () => {
   try {
    const state = await createOAuthTransaction({ provider: 'FACEBOOK', userId: req.user!.id, workspaceId: req.user!.workspaceId });
    const url = getFacebookAuthUrl(state);
    res.json({ url });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
  })();
});

const connectFacebookTokenSchema = z.object({
  accessToken: z.string().optional(),
});

router.post('/facebook/token', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = connectFacebookTokenSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request body' });
      return;
    }

    const token =
      parsed.data.accessToken?.trim() || process.env.FACEBOOK_ACCESS_TOKEN?.trim();
    if (!token) {
      res.status(400).json({
        error:
          'No Facebook access token provided, and FACEBOOK_ACCESS_TOKEN is not set in backend .env.',
      });
      return;
    }

    const accounts = await connectFacebookFromToken(
      token,
      req.user!.id,
      req.user!.workspaceId
    );

    for (const acc of accounts) {
      await prisma.activityLog.create({
        data: {
          userId: req.user!.id,
          action: 'FACEBOOK_ACCOUNT_CONNECTED',
          entityType: 'SocialAccount',
          entityId: acc.id,
          details: { externalId: acc.externalId, name: acc.name, via: 'access_token' },
        },
      });
      void emitNotification({
        userId: req.user!.id,
        workspaceId: req.user!.workspaceId,
        type: 'success',
        category: 'accounts',
        title: 'Facebook account connected',
        message: `${acc.name} is now connected and ready.`,
        link: '/dashboard/accounts',
        dedupeKey: `account-connect:${acc.id}`,
      }).catch(() => {});
    }

    res.status(201).json({ accounts, account: accounts[0] });
  } catch (err) {
    console.error('Connect Facebook token error:', err);
    res.status(400).json({ error: (err as Error).message || 'Failed to connect Facebook account' });
  }
});

router.get('/instagram/status', (_req: AuthRequest, res: Response): void => {
  const tokenConfigured = Boolean(process.env.INSTAGRAM_ACCESS_TOKEN?.trim());
  const accountIdConfigured = Boolean(process.env.INSTAGRAM_ACCOUNT_ID?.trim());
  res.json({
    configured: tokenConfigured,
    tokenConfigured,
    accountIdConfigured,
    message: tokenConfigured
      ? 'Instagram Access Token is configured in .env.'
      : 'INSTAGRAM_ACCESS_TOKEN is not yet configured in backend .env.',
  });
});

const connectInstagramTokenSchema = z.object({
  accountId: z.string().optional(),
  accessToken: z.string().optional(),
});

router.post('/instagram/token', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = connectInstagramTokenSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request body' });
      return;
    }

    const token =
      parsed.data.accessToken?.trim() || process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
    const accountId =
      parsed.data.accountId?.trim() || process.env.INSTAGRAM_ACCOUNT_ID?.trim();

    if (!token) {
      res.status(400).json({
        error:
          'No Instagram access token provided, and INSTAGRAM_ACCESS_TOKEN is not set in backend .env.',
      });
      return;
    }

    const account = await connectInstagramFromToken(
      token,
      req.user!.id,
      req.user!.workspaceId,
      accountId
    );

    if (account) {
      await prisma.activityLog.create({
        data: {
          userId: req.user!.id,
          action: 'INSTAGRAM_ACCOUNT_CONNECTED',
          entityType: 'SocialAccount',
          entityId: account.id,
          details: { externalId: account.externalId, name: account.name, via: 'access_token' },
        },
      });
    }

    res.status(201).json({ account });
  } catch (err) {
    console.error('Connect Instagram token error:', err);
    res.status(400).json({ error: (err as Error).message || 'Failed to connect Instagram account' });
  }
});

export default router;
