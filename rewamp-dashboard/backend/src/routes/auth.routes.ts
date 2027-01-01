import { Router, Request as ExpressRequest, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../utils/prisma.js';
import { deleteCloudinaryAssetIfUnreferenced, revokeUpstreamOAuthToken } from '../services/compliance-cleanup.service.js';
import { decryptSecret } from '../utils/crypto.js';
import { sendEmail } from '../utils/mailer.js';
import { AuthRequest, invalidateAuthCache, requireAuth, signToken } from '../middleware/auth.js';
import { getGoogleSignInUrl, signInWithGoogle } from '../services/google-auth.service.js';
import { consumeOAuthTransaction, createOAuthTransaction, redactOAuthError } from '../services/oauth-transaction.service.js';
import { connectFacebookWithCode, connectInstagramWithUnifiedLogin, getMetaAuthorizationUrl } from '../services/meta-oauth.service.js';

const router = Router();

const passwordPolicy = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/[A-Za-z]/, 'Password must include a letter')
  .regex(/\d/, 'Password must include a number')
  .regex(/[^A-Za-z0-9]/, 'Password must include a special character');

const registerSchema = z.object({
  email: z.string().email(),
  password: passwordPolicy,
  name: z.string().min(2).max(80),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  secure:
    process.env.NODE_ENV === 'production' &&
    !(process.env.FRONTEND_URL || 'http://localhost:3000').startsWith('http://'),
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

function metaCallbackUri(req: ExpressRequest, platform: 'facebook' | 'instagram'): string {
  const configured = (platform === 'facebook' ? process.env.FB_REDIRECT_URI : process.env.IG_REDIRECT_URI)?.trim();
  if (configured) return configured;
  const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const protocol = forwardedProto || req.protocol;
  return `${protocol}://${req.get('host')}/auth/${platform}/callback`;
}

router.get('/google/url', async (_req, res: Response): Promise<void> => {
  try {
    res.json({ url: await getGoogleSignInUrl() });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.get('/google/callback', async (req, res: Response): Promise<void> => {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  try {
    const { code, state, error } = req.query as { code?: string; state?: string; error?: string };
    if (error || !code || !state) {
      res.redirect(`${frontendUrl}/login?oauth=cancelled`);
      return;
    }
    const { user, workspace, needsOnboarding } = await signInWithGoogle(code, state);
    const token = signToken({ userId: user.id, role: user.role });
    res.cookie('auth_token', token, COOKIE_OPTIONS);
    const destination = needsOnboarding ? '/onboarding' : '/dashboard';
    res.redirect(`${frontendUrl}${destination}?oauth=google-success&workspace=${encodeURIComponent(workspace.id)}`);
  } catch (err) {
    console.error('Google app login error:', (err as Error).message);
    res.redirect(`${frontendUrl}/login?oauth=error`);
  }
});

router.get('/facebook', requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const state = await createOAuthTransaction({ provider: 'FACEBOOK', userId: req.user!.id, workspaceId: req.user!.workspaceId });
    res.redirect(getMetaAuthorizationUrl('facebook', state, metaCallbackUri(req, 'facebook')));
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.get('/facebook/callback', async (req, res: Response): Promise<void> => {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  try {
    const { code, state, error, error_description } = req.query as {
      code?: string;
      state?: string;
      error?: string;
      error_description?: string;
    };
    if (error) {
      const msg = error_description || error;
      res.redirect(`${frontendUrl}/dashboard/accounts?oauth=error&platform=facebook&message=${encodeURIComponent(msg)}`);
      return;
    }
    if (!code || !state) {
      res.redirect(`${frontendUrl}/dashboard/accounts?oauth=cancelled&platform=facebook`);
      return;
    }
    const transaction = await consumeOAuthTransaction(state, 'FACEBOOK');
    await connectFacebookWithCode(code, transaction.userId, transaction.workspaceId, metaCallbackUri(req, 'facebook'));
    res.redirect(`${frontendUrl}/dashboard/accounts?oauth=success&platform=facebook`);
  } catch (err) {
    const message = redactOAuthError(err).slice(0, 240);
    console.error('Meta Facebook OAuth error:', message);
    res.redirect(`${frontendUrl}/dashboard/accounts?oauth=error&platform=facebook&message=${encodeURIComponent(message)}`);
  }
});

router.get('/instagram', requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const state = await createOAuthTransaction({ provider: 'INSTAGRAM', userId: req.user!.id, workspaceId: req.user!.workspaceId });
    const authUrl = getMetaAuthorizationUrl('instagram', state, metaCallbackUri(req, 'instagram'));
    const safeUrl = new URL(authUrl);
    safeUrl.searchParams.set('state', '[REDACTED]');
    console.info('[MetaOAuth] Redirecting to Instagram Business Login:', safeUrl.toString());
    res.redirect(authUrl);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.get('/instagram/callback', async (req, res: Response): Promise<void> => {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  try {
    const { code, state, error, error_description } = req.query as {
      code?: string;
      state?: string;
      error?: string;
      error_description?: string;
    };
    if (error) {
      const msg = error_description || error;
      res.redirect(`${frontendUrl}/dashboard/accounts?oauth=error&platform=instagram&message=${encodeURIComponent(msg)}`);
      return;
    }
    if (!code || !state) {
      res.redirect(`${frontendUrl}/dashboard/accounts?oauth=cancelled&platform=instagram`);
      return;
    }
    const transaction = await consumeOAuthTransaction(state, 'INSTAGRAM');
    await connectInstagramWithUnifiedLogin(code, transaction.userId, transaction.workspaceId, metaCallbackUri(req, 'instagram'));
    res.redirect(`${frontendUrl}/dashboard/accounts?oauth=success&platform=instagram`);
  } catch (err) {
    const message = redactOAuthError(err).slice(0, 240);
    console.error('Meta Instagram Unified Login error:', message);
    res.redirect(`${frontendUrl}/dashboard/accounts?oauth=error&platform=instagram&message=${encodeURIComponent(message)}`);
  }
});

router.post('/register', async (req, res: Response): Promise<void> => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten() });
      return;
    }

    const { email, password, name } = parsed.data;
    const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (existing) {
      res.status(409).json({ error: 'Email is already registered' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    // Security: Never allow self-assigning ADMIN on public registration
    const user = await prisma.user.create({
      data: {
        email: email.toLowerCase(),
        passwordHash,
        name,
        role: 'USER',
        workspaces: {
          create: { name: `${name}'s Workspace` },
        },
      },
      include: { workspaces: { take: 1 } },
    });

    await prisma.activityLog.create({
      data: { userId: user.id, action: 'USER_REGISTERED', entityType: 'User', entityId: user.id },
    });

    void sendEmail({
      to: user.email,
      subject: 'Welcome to Crevo',
      html: `<p>Hi ${user.name},</p><p>Your <strong>${user.role}</strong> account is ready on Crevo.</p>`,
    }).catch((err) => console.warn('Welcome email failed:', (err as Error).message));

    const token = signToken({ userId: user.id, role: user.role });
    res.cookie('auth_token', token, COOKIE_OPTIONS);
    res.status(201).json({
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        workspaceId: user.workspaces[0]?.id,
      },
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Failed to register user' });
  }
});

router.post('/login', async (req, res: Response): Promise<void> => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid credentials format' });
      return;
    }

    const { email, password } = parsed.data;
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: { workspaces: { take: 1, orderBy: { createdAt: 'asc' } } },
    });

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    if (!user.isActive) {
      res.status(403).json({ error: 'Account is deactivated. Contact an administrator.' });
      return;
    }

    let workspace = user.workspaces[0];
    if (!workspace) {
      workspace = await prisma.workspace.create({
        data: { name: `${user.name}'s Workspace`, ownerId: user.id },
      });
    }

    await prisma.activityLog.create({
      data: { userId: user.id, action: 'USER_LOGIN', entityType: 'User', entityId: user.id },
    });

    const istTime = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date());
    const userAgent = String(req.headers['user-agent'] || 'Unknown device/browser').slice(0, 160);
    void sendEmail({
      to: user.email,
      subject: 'Successful Login to Crevo',
      html: `<p>Hi ${user.name || 'Creator'},</p><p>You successfully logged in to <strong>Crevo</strong> on <strong>${istTime} IST</strong>.</p><p><strong>Device / Browser:</strong> ${userAgent}</p><p>If this was not you, please reset your password immediately to secure your account.</p>`,
      text: `Hi ${user.name || 'Creator'},\n\nYou successfully logged in to Crevo on ${istTime} IST.\nDevice / Browser: ${userAgent}\n\nIf this was not you, please reset your password immediately.`,
    }).catch((err) => console.warn('Login email failed:', (err as Error).message));

    const token = signToken({ userId: user.id, role: user.role });
    res.cookie('auth_token', token, COOKIE_OPTIONS);
    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        workspaceId: workspace.id,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

router.post('/logout', (req: AuthRequest, res: Response): void => {
  if (req.user?.id) {
    invalidateAuthCache(req.user.id);
  }
  res.clearCookie('auth_token', { path: '/' });
  res.json({ ok: true });
});

router.post('/refresh', requireAuth, (req: AuthRequest, res: Response): void => {
  const token = signToken({ userId: req.user!.id, role: req.user!.role });
  res.cookie('auth_token', token, COOKIE_OPTIONS);
  res.json({ token, user: req.user });
});

router.delete('/account', requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    if (req.body?.confirmation !== 'DELETE MY ACCOUNT') {
      res.status(400).json({ error: 'Type DELETE MY ACCOUNT to confirm account deletion.' });
      return;
    }
    const userId = req.user!.id;
    const workspaceId = req.user!.workspaceId;

    // Best-effort upstream OAuth revocation & Cloudinary cleanup before cascade delete
    try {
      const [accounts, thumbnails, ytDrafts] = await Promise.all([
        workspaceId
          ? prisma.socialAccount.findMany({
              where: { workspaceId },
              select: { platform: true, accessTokenEncrypted: true },
            })
          : Promise.resolve([]),
        workspaceId
          ? prisma.thumbnailAsset.findMany({
              where: { workspaceId },
              select: { id: true, imageUrl: true },
            })
          : Promise.resolve([]),
        workspaceId
          ? prisma.youtubeDraft.findMany({
              where: { workspaceId },
              select: { id: true, thumbnailUrl: true },
            })
          : Promise.resolve([]),
      ]);

      await Promise.allSettled([
        ...accounts.map(async (acc) => {
          if (!acc.accessTokenEncrypted) return false;
          const token = decryptSecret(acc.accessTokenEncrypted);
          return revokeUpstreamOAuthToken(acc.platform, token);
        }),
        ...thumbnails.map((item) => deleteCloudinaryAssetIfUnreferenced(item.imageUrl, item.id)),
        ...ytDrafts.map((item) => deleteCloudinaryAssetIfUnreferenced(item.thumbnailUrl, item.id)),
      ]);
    } catch (cleanupErr) {
      console.warn('Best-effort account cleanup warning:', (cleanupErr as Error).message);
    }

    await prisma.user.delete({ where: { id: userId } });
    invalidateAuthCache(userId);
    res.clearCookie('auth_token', { path: '/' });
    res.json({ ok: true });
  } catch (err) {
    console.error('Account deletion error:', err);
    res.status(500).json({ error: 'Unable to delete your account. Please contact support.' });
  }
});

router.get('/me', requireAuth, (req: AuthRequest, res: Response): void => {
  // Sliding session renewal so active browser sessions stay signed in across refreshes
  const token = signToken({ userId: req.user!.id, role: req.user!.role });
  res.cookie('auth_token', token, COOKIE_OPTIONS);
  res.json({ user: req.user, token });
});

router.get('/profile', requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const workspaceId = req.user!.workspaceId;

    const [user, workspace, pref, topics, brandKit, nicheBrief, accounts] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          isActive: true,
          googleSubject: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { id: true, name: true, createdAt: true, updatedAt: true },
      }),
      prisma.onboardingPreference.findUnique({
        where: { workspaceId_userId: { workspaceId, userId } },
      }),
      prisma.onboardingTopic.findUnique({
        where: { workspaceId_userId: { workspaceId, userId } },
      }),
      prisma.brandKit.findUnique({ where: { workspaceId } }),
      prisma.nicheBrief.findFirst({
        where: { workspaceId, isCurrent: true },
        include: { pillars: true },
        orderBy: { version: 'desc' },
      }),
      prisma.socialAccount.findMany({
        where: { workspaceId },
        select: {
          id: true,
          platform: true,
          connectionType: true,
          name: true,
          handle: true,
          avatarUrl: true,
          status: true,
          followerCount: true,
          lastSyncedAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        isActive: user.isActive,
        hasGoogleLogin: Boolean(user.googleSubject),
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
      workspace,
      preferences: pref?.data ?? null,
      topics: topics?.data ?? null,
      brandKit,
      nicheBrief,
      accounts,
    });
  } catch (err) {
    console.error('Get profile error:', err);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

router.patch('/profile', requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = z.object({
      name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80).optional(),
      workspaceName: z.string().trim().min(2, 'Workspace name must be at least 2 characters').max(100).optional(),
    }).safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update' });
      return;
    }

    const userId = req.user!.id;
    const workspaceId = req.user!.workspaceId;

    const [user, workspace] = await Promise.all([
      parsed.data.name
        ? prisma.user.update({
            where: { id: userId },
            data: { name: parsed.data.name },
            select: { id: true, email: true, name: true, role: true, isActive: true, createdAt: true, updatedAt: true },
          })
        : prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, email: true, name: true, role: true, isActive: true, createdAt: true, updatedAt: true },
          }),
      parsed.data.workspaceName
        ? prisma.workspace.update({
            where: { id: workspaceId },
            data: { name: parsed.data.workspaceName },
            select: { id: true, name: true, createdAt: true, updatedAt: true },
          })
        : prisma.workspace.findUnique({
            where: { id: workspaceId },
            select: { id: true, name: true, createdAt: true, updatedAt: true },
          }),
    ]);

    res.json({ user, workspace });
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

const resetOtpStore = new Map<string, { code: string; expiresAt: number }>();

router.post('/forgot-password', async (req, res: Response): Promise<void> => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Email is required' });
      return;
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (user) {
      const code = String(Math.floor(100000 + Math.random() * 900000));
      resetOtpStore.set(email, { code, expiresAt: Date.now() + 10 * 60 * 1000 });
      await sendEmail({
        to: email,
        subject: 'Your Crevo Password Reset Code',
        html: `<p>Hi ${user.name},</p><p>Your 6-digit password reset code is: <strong>${code}</strong></p><p>This code expires in 10 minutes.</p>`,
      });
    }

    res.json({ ok: true, message: 'If an account exists, a 6-digit reset code has been sent to your email.' });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Failed to send reset code' });
  }
});

router.post('/reset-password', async (req, res: Response): Promise<void> => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const code = String(req.body?.code || '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!email || !code || !passwordPolicy.safeParse(newPassword).success) {
      res.status(400).json({
        error: 'Password must be at least 8 characters and include a letter, number, and special character',
      });
      return;
    }

    const entry = resetOtpStore.get(email);
    if (!entry || entry.code !== code || Date.now() > entry.expiresAt) {
      res.status(400).json({ error: 'Invalid or expired reset code' });
      return;
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({ where: { email }, data: { passwordHash } });
    resetOtpStore.delete(email);

    void sendEmail({
      to: email,
      subject: 'Your Crevo Password Was Updated',
      html: `<p>Your password has been successfully updated.</p>`,
    }).catch(() => {});

    res.json({ ok: true, message: 'Password updated successfully. You can now sign in.' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Failed to reset password' });
  }
});

export default router;
