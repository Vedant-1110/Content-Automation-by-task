import { Router, Response } from 'express';
import { ConversationStatus, Platform } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { replyToYouTubeComment } from '../services/google-oauth.service.js';

const router = Router();
router.use(requireAuth);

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
    const { text } = req.body as { text?: string };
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

    // Post external reply via YouTube Data API v3 (OAuth 2.0)
    const inserted = await replyToYouTubeComment(
      conv.socialAccountId,
      conv.externalThreadId,
      text.trim()
    );

    const msg = await prisma.inboxMessage.create({
      data: {
        conversationId: conv.id,
        externalId: inserted.id || `yt-${Date.now()}`,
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

export default router;
