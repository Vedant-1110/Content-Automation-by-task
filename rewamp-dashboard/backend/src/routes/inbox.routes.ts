import { Router, Response } from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import multer from 'multer';
import { ConversationStatus, Platform } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { replyToYouTubeComment } from '../services/google-oauth.service.js';
import { replyToLinkedInComment } from '../services/linkedin-oauth.service.js';
import { replyToFacebookComment } from '../services/facebook.service.js';
import { replyToInstagramComment, uploadRawResourceToCloudinary } from '../services/instagram.service.js';
import { generateSmartReplySuggestions } from '../services/automatic-reply.service.js';
import {
  listWorkspaceDmAccounts,
  listWorkspaceDmThreads,
  sendWorkspaceDmReply,
  suggestDmReplies,
} from '../services/dm-inbox.service.js';
import {
  CommentAutomationRule,
  deleteAutomationRule,
  listAutomationExecutions,
  listAutomationRules,
  matchCommentKeyword,
  processMetaCommentEvent,
  retryAutomationExecution,
  saveAutomationRule,
} from '../services/comment-to-dm.service.js';
import { lastWebhookEventAt, lastWebhookVerifiedAt } from './meta-webhook.routes.js';
import { subscribeWorkspaceMetaWebhooks } from '../services/facebook.service.js';
import { getMediaRootDir } from '../services/ffmpeg-media.service.js';

const router = Router();
router.use(requireAuth);

const ALLOWED_RESOURCE_EXTS = new Set([
  '.pdf', '.ppt', '.pptx', '.doc', '.docx', '.xls', '.xlsx',
  '.png', '.jpg', '.jpeg', '.webp', '.zip',
]);
const resourceUpload = multer({
  dest: os.tmpdir(),
  limits: { fileSize: 25 * 1024 * 1024 }, // 25 MB
});

router.post('/automations/upload-resource', resourceUpload.single('file'), async (req: AuthRequest, res: Response): Promise<void> => {
  const uploaded = req.file;
  try {
    if (!uploaded) {
      res.status(400).json({ error: 'No file uploaded.' });
      return;
    }
    const ext = path.extname(uploaded.originalname || '').toLowerCase();
    if (!ALLOWED_RESOURCE_EXTS.has(ext)) {
      res.status(400).json({ error: `Unsupported file type "${ext}". Allowed: PDF, PPT/PPTX, DOC/DOCX, XLS/XLSX, Images, ZIP.` });
      return;
    }
    const safeName = `${Date.now()}-${path.basename(uploaded.originalname).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    let url: string;
    if (ext === '.pdf' || ext === '.zip') {
      const resourcesDir = path.join(getMediaRootDir(), 'resources');
      await fs.promises.mkdir(resourcesDir, { recursive: true });
      const destPath = path.join(resourcesDir, safeName);
      await fs.promises.copyFile(uploaded.path, destPath);
      const baseUrl = (process.env.PUBLIC_BACKEND_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
      url = `${baseUrl}/api/media/resources/${encodeURIComponent(safeName)}`;
    } else {
      url = await uploadRawResourceToCloudinary(uploaded.path, safeName);
    }
    res.status(201).json({
      url,
      filename: uploaded.originalname,
      size: uploaded.size,
      mimeType: uploaded.mimetype,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to upload resource file' });
  } finally {
    if (uploaded?.path) {
      fs.promises.unlink(uploaded.path).catch(() => {});
    }
  }
});

router.get('/webhook-status', (_req: AuthRequest, res: Response): void => {
  res.json({
    webhookConnected: Boolean(lastWebhookVerifiedAt || lastWebhookEventAt),
    lastWebhookVerifiedAt,
    lastWebhookEventAt,
    callbackPath: '/api/webhooks/meta',
  });
});

router.post('/webhook-subscribe', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const results = await subscribeWorkspaceMetaWebhooks(req.user!.workspaceId);
    res.json({ ok: true, results });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to subscribe accounts' });
  }
});

router.get('/automations/history', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const executions = await listAutomationExecutions(req.user!.workspaceId);
    res.json({ executions });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to load automation history' });
  }
});

router.post('/automations/history/:id/retry', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const execution = await retryAutomationExecution(req.user!.workspaceId, String(req.params.id));
    res.json({ ok: true, execution });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Retry failed' });
  }
});

router.get('/automations/posts', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const socialAccountId = typeof req.query.socialAccountId === 'string' ? req.query.socialAccountId : undefined;
    const posts = await prisma.socialVideo.findMany({
      where: {
        socialAccount: { workspaceId: req.user!.workspaceId },
        ...(socialAccountId ? { socialAccountId } : {}),
      },
      select: {
        id: true,
        externalId: true,
        title: true,
        publishedAt: true,
        socialAccount: { select: { platform: true } },
      },
      orderBy: { publishedAt: 'desc' },
      take: 30,
    });
    res.json({
      posts: posts.map((p) => ({
        id: p.id,
        externalId: p.externalId,
        title: p.title,
        platform: p.socialAccount.platform,
        publishedAt: p.publishedAt,
      })),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to load posts' });
  }
});

router.get('/automations', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const rules = await listAutomationRules(req.user!.workspaceId);
    res.json({ rules });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to load automations' });
  }
});

router.post('/automations', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = z.object({
      id: z.string().optional(),
      name: z.string().min(1).max(120),
      platform: z.enum(['INSTAGRAM', 'FACEBOOK']),
      socialAccountId: z.string().min(1),
      postId: z.string().optional(),
      keywords: z.array(z.string().min(1)).min(1),
      matchType: z.enum(['exact', 'contains']).default('contains'),
      enablePrivateDm: z.boolean().default(true),
      dmMessage: z.string().max(1000).optional().default(''),
      resourceName: z.string().max(160).optional().default(''),
      resourceLink: z.string().url().optional().or(z.literal('')),
      enablePublicReply: z.boolean().default(false),
      publicReply: z.string().max(300).optional().default(''),
      enabled: z.boolean().default(true),
    }).parse(req.body);

    if (!parsed.enablePrivateDm && !parsed.enablePublicReply) {
      res.status(400).json({ error: 'Enable at least one action: Private DM or Public Comment Reply.' });
      return;
    }
    if (parsed.enablePrivateDm && !parsed.dmMessage.trim()) {
      res.status(400).json({ error: 'Private DM message is required when Private DM is enabled.' });
      return;
    }
    if (parsed.enablePublicReply && !parsed.publicReply.trim()) {
      res.status(400).json({ error: 'Public reply message is required when Public Comment Reply is enabled.' });
      return;
    }

    const existingRules = parsed.id ? await listAutomationRules(req.user!.workspaceId) : [];
    const existing = parsed.id ? existingRules.find((r) => r.id === parsed.id) : undefined;

    const now = new Date().toISOString();
    const rule: CommentAutomationRule = {
      id: parsed.id || crypto.randomUUID(),
      workspaceId: req.user!.workspaceId,
      name: parsed.name,
      platform: parsed.platform,
      socialAccountId: parsed.socialAccountId,
      postId: parsed.postId?.trim() || undefined,
      keywords: parsed.keywords,
      matchType: parsed.matchType,
      enablePrivateDm: parsed.enablePrivateDm,
      dmMessage: parsed.dmMessage.trim(),
      resourceName: parsed.resourceName?.trim() || undefined,
      resourceLink: parsed.resourceLink?.trim() || undefined,
      enablePublicReply: parsed.enablePublicReply,
      publicReply: parsed.publicReply?.trim() || undefined,
      enabled: parsed.enabled,
      stats: existing?.stats || {
        totalMatches: 0,
        dmsSent: 0,
        dmFailed: 0,
        duplicatesPrevented: 0,
        publicRepliesSent: 0,
      },
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    const saved = await saveAutomationRule(req.user!.workspaceId, req.user!.id, rule);
    res.status(201).json({ rule: saved });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Invalid automation rule' });
  }
});

router.patch('/automations/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const ruleId = String(req.params.id);
    const body = z.object({ enabled: z.boolean() }).parse(req.body);
    const rules = await listAutomationRules(req.user!.workspaceId);
    const existing = rules.find((r) => r.id === ruleId);
    if (!existing) {
      res.status(404).json({ error: 'Automation rule not found.' });
      return;
    }
    const updated: CommentAutomationRule = {
      ...existing,
      enabled: body.enabled,
      updatedAt: new Date().toISOString(),
    };
    const saved = await saveAutomationRule(req.user!.workspaceId, req.user!.id, updated);
    res.json({ rule: saved });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Failed to update automation rule' });
  }
});

router.post('/automations/:id/test', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const ruleId = String(req.params.id);
    const rules = await listAutomationRules(req.user!.workspaceId);
    const rule = rules.find((r) => r.id === ruleId);
    if (!rule) {
      res.status(404).json({ error: 'Automation rule not found.' });
      return;
    }
    const account = await prisma.socialAccount.findFirst({
      where: { id: rule.socialAccountId, workspaceId: req.user!.workspaceId },
    });
    if (!account) {
      res.status(404).json({ error: 'Connected account not found.' });
      return;
    }
    const recentMsgs = await prisma.inboxMessage.findMany({
      where: { conversation: { socialAccountId: account.id }, isFromOwner: false },
      orderBy: { publishedAt: 'desc' },
      take: 25,
    });
    const matchedMsg = recentMsgs.find((m) => matchCommentKeyword(m.text, rule.keywords, rule.matchType));
    if (!matchedMsg || !matchedMsg.externalId) {
      res.status(404).json({ error: `No recent comment matching "${rule.keywords.join(', ')}" found in Smart Inbox.` });
      return;
    }
    const result = await processMetaCommentEvent({
      platform: rule.platform,
      accountExternalId: account.externalId,
      commentId: matchedMsg.externalId,
      commentText: matchedMsg.text,
      commenterName: matchedMsg.authorName,
    });
    res.json({ ok: true, commentText: matchedMsg.text, commentId: matchedMsg.externalId, result });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Test failed' });
  }
});

router.delete('/automations/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    await deleteAutomationRule(req.user!.workspaceId, String(req.params.id));
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to delete automation' });
  }
});

router.get('/conversations', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { accountId, platform, status, search } = req.query as Record<string, string | undefined>;

    const where: Record<string, unknown> = {
      socialAccount: { workspaceId: req.user!.workspaceId },
    };

    if (accountId && accountId !== 'all') {
      where.socialAccountId = accountId;
    }
    if (platform && platform !== 'ALL') {
      where.platform = platform as Platform;
    }
    if (status && status !== 'ALL') {
      where.status = status as ConversationStatus;
    }
    if (search?.trim()) {
      where.OR = [
        { authorName: { contains: search.trim(), mode: 'insensitive' } },
        { lastMessageText: { contains: search.trim(), mode: 'insensitive' } },
      ];
    }

    const conversations = await prisma.inboxConversation.findMany({
      where,
      include: {
        socialAccount: {
          select: { id: true, name: true, handle: true, platform: true, connectionType: true, avatarUrl: true },
        },
        video: {
          select: { id: true, title: true, thumbnailUrl: true, url: true },
        },
      },
      orderBy: { lastMessageAt: 'desc' },
      take: 100,
    });

    res.json({ conversations });
  } catch (err) {
    console.error('List conversations error:', err);
    res.status(500).json({ error: 'Failed to load inbox conversations' });
  }
});

router.get('/conversations/:id/messages', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const conv = await prisma.inboxConversation.findFirst({
      where: {
        id,
        socialAccount: { workspaceId: req.user!.workspaceId },
      },
      include: {
        socialAccount: true,
        video: true,
        messages: { orderBy: { publishedAt: 'asc' } },
      },
    });

    if (!conv) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }

    // Mark as READ if currently UNREAD
    if (conv.status === 'UNREAD') {
      await prisma.inboxConversation.update({
        where: { id: conv.id },
        data: { status: 'READ', unreadCount: 0 },
      });
    }

    res.json({ conversation: conv, messages: conv.messages });
  } catch (err) {
    console.error('Get conversation messages error:', err);
    res.status(500).json({ error: 'Failed to load messages' });
  }
});

const updateStatusSchema = z.object({
  status: z.enum(['UNREAD', 'READ', 'PENDING', 'REPLIED', 'RESOLVED']),
});

router.patch('/conversations/:id/status', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const parsed = updateStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }

    const conv = await prisma.inboxConversation.findFirst({
      where: { id, socialAccount: { workspaceId: req.user!.workspaceId } },
    });

    if (!conv) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }

    const updated = await prisma.inboxConversation.update({
      where: { id: conv.id },
      data: {
        status: parsed.data.status,
        unreadCount: parsed.data.status === 'UNREAD' ? 1 : 0,
      },
    });

    res.json({ conversation: updated });
  } catch (err) {
    console.error('Update conversation status error:', err);
    res.status(500).json({ error: 'Failed to update status' });
  }
});

router.post('/conversations/:id/reply', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const body = req.body as { text?: string; message?: string };
    const text = body.text ?? body.message;
    if (!text?.trim()) {
      res.status(400).json({ error: 'Reply text is required' });
      return;
    }

    const conv = await prisma.inboxConversation.findFirst({
      where: { id, socialAccount: { workspaceId: req.user!.workspaceId } },
      include: { socialAccount: true },
    });

    if (!conv) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }

    if (conv.socialAccount.connectionType === 'PUBLIC_TRACKED') {
      res.status(403).json({
        error:
          'External YouTube comment replies require an OAuth-authorized YouTube account. This channel is currently connected in Public Channel Tracking (API key) mode.',
      });
      return;
    }

    // Post external reply via platform API (OAuth 2.0)
    const inserted =
      conv.platform === 'LINKEDIN'
        ? await replyToLinkedInComment(
            conv.socialAccountId,
            conv.externalThreadId,
            text.trim()
          )
        : conv.platform === 'FACEBOOK'
          ? await replyToFacebookComment(
              conv.socialAccountId,
              conv.externalThreadId,
              text.trim()
            )
          : conv.platform === 'INSTAGRAM'
            ? await replyToInstagramComment(
                conv.socialAccountId,
                conv.externalThreadId,
                text.trim()
              )
            : await replyToYouTubeComment(
                conv.socialAccountId,
                conv.externalThreadId,
                text.trim()
              );

    const msg = await prisma.inboxMessage.create({
      data: {
        conversationId: conv.id,
        externalId: inserted.id || `${conv.platform.toLowerCase()}-${Date.now()}`,
        authorName: conv.socialAccount.name,
        isFromOwner: true,
        text: text.trim(),
        publishedAt: new Date(),
        replyStatus: 'SENT',
      },
    });

    await prisma.inboxConversation.update({
      where: { id: conv.id },
      data: { status: 'REPLIED', lastMessageText: text.trim(), lastMessageAt: new Date() },
    });

    res.status(201).json({ message: msg });
  } catch (err) {
    console.error('Reply error:', err);
    res.status(500).json({ error: 'Failed to send reply' });
  }
});

router.get('/rules', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const rules = await prisma.automationRule.findMany({
      where: { workspaceId: req.user!.workspaceId },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ rules });
  } catch (err) {
    console.error('List rules error:', err);
    res.status(500).json({ error: 'Failed to load automation rules' });
  }
});

router.post('/rules', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { name, keyword, replyText, platform = 'YOUTUBE', matchType = 'contains' } = req.body as {
      name?: string;
      keyword?: string;
      replyText?: string;
      platform?: 'YOUTUBE' | 'FACEBOOK' | 'INSTAGRAM' | 'LINKEDIN';
      matchType?: 'contains' | 'all';
    };
    if (!name?.trim() || !keyword?.trim() || !replyText?.trim()) {
      res.status(400).json({ error: 'name, keyword, and replyText are required' });
      return;
    }
    const rule = await prisma.automationRule.create({
      data: {
        workspaceId: req.user!.workspaceId,
        name: name.trim(),
        platform: platform || 'YOUTUBE',
        triggerType: 'KEYWORD_MATCH',
        conditions: {
          keywords: keyword.split(',').map((item) => item.trim().toLowerCase()).filter(Boolean),
          matchType: matchType === 'all' ? 'all' : 'contains',
        },
        actionType: 'SEND_PREDEFINED_REPLY',
        actionConfig: { replyText: replyText.trim() },
        isActive: true,
      },
    });
    res.status(201).json({ rule });
  } catch (err) {
    console.error('Create rule error:', err);
    res.status(500).json({ error: 'Failed to create rule' });
  }
});

router.delete('/rules/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    await prisma.automationRule.deleteMany({
      where: { id: String(req.params.id), workspaceId: req.user!.workspaceId },
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete rule error:', err);
    res.status(500).json({ error: 'Failed to delete rule' });
  }
});

router.post('/conversations/:id/smart-replies', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const { tone = 'friendly' } = req.body as { tone?: string };
    const conv = await prisma.inboxConversation.findFirst({
      where: { id, socialAccount: { workspaceId: req.user!.workspaceId } },
      include: { video: true },
    });

    if (!conv) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }

    const author = conv.authorName.replace(/^@/, '');
    const videoTitle = conv.video?.title || 'our video';
    const suggestions = await generateSmartReplySuggestions({
      comment: conv.lastMessageText,
      authorName: author,
      platform: conv.platform as 'YOUTUBE' | 'FACEBOOK' | 'INSTAGRAM' | 'LINKEDIN',
      videoTitle,
      tone: tone as 'friendly' | 'professional' | 'formal' | 'conversational',
    });
    res.json({
      simulated: !process.env.GEMINI_API_KEY,
      tone,
      suggestions: suggestions.map((text, idx) => ({ id: `sug-${idx}`, text })),
    });
  } catch (err) {
    console.error('Smart reply error:', err);
    res.status(500).json({ error: 'Failed to generate smart replies' });
  }
});

// Direct Messages (Instagram & Facebook multi-account chatbox)
router.get('/dm/accounts', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const accounts = await listWorkspaceDmAccounts(req.user!.workspaceId);
    res.json({ accounts });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to load messaging accounts' });
  }
});

router.get('/dm/threads', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { accountId, platform, search } = req.query as Record<string, string | undefined>;
    const data = await listWorkspaceDmThreads({
      workspaceId: req.user!.workspaceId,
      accountId,
      platform,
      search,
    });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to load direct messages' });
  }
});

router.post('/dm/send', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = z.object({
      accountId: z.string().min(1),
      recipientId: z.string().min(1),
      text: z.string().min(1).max(2000),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid DM payload' });
      return;
    }

    const result = await sendWorkspaceDmReply({
      workspaceId: req.user!.workspaceId,
      accountId: parsed.data.accountId,
      recipientId: parsed.data.recipientId,
      text: parsed.data.text,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Failed to send direct message' });
  }
});

router.post('/dm/smart-reply', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = z.object({
      platform: z.enum(['INSTAGRAM', 'FACEBOOK']),
      participantName: z.string().min(1),
      lastMessage: z.string().min(1),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'participantName and lastMessage are required' });
      return;
    }

    const suggestions = await suggestDmReplies(parsed.data);
    res.json({
      suggestions: suggestions.map((text, idx) => ({ id: `dm-sug-${idx}`, text })),
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate smart replies' });
  }
});

export default router;
