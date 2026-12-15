import { Router, Response } from 'express';
import { ConversationStatus, Platform } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { replyToYouTubeComment } from '../services/google-oauth.service.js';
import { replyToLinkedInComment } from '../services/linkedin-oauth.service.js';
import { replyToFacebookComment } from '../services/facebook.service.js';
import { replyToInstagramComment } from '../services/instagram.service.js';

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
    const { name, keyword, replyText } = req.body as {
      name?: string;
      keyword?: string;
      replyText?: string;
    };
    if (!name?.trim() || !keyword?.trim() || !replyText?.trim()) {
      res.status(400).json({ error: 'name, keyword, and replyText are required' });
      return;
    }
    const rule = await prisma.automationRule.create({
      data: {
        workspaceId: req.user!.workspaceId,
        name: name.trim(),
        platform: 'YOUTUBE',
        triggerType: 'KEYWORD_MATCH',
        conditions: { keyword: keyword.trim().toLowerCase() },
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
    const suggestionsByTone: Record<string, string[]> = {
      friendly: [
        `Thanks so much, ${author}! Really glad you enjoyed "${videoTitle}"! 🙌`,
        `Appreciate the support, ${author}! More videos like this coming soon!`,
        `Thank you for watching, ${author}! Let us know what you'd like to see next.`,
      ],
      professional: [
        `Thank you for your feedback, ${author}. We appreciate you watching "${videoTitle}".`,
        `We appreciate your comment, ${author}. Please feel free to share any questions.`,
        `Thank you for engaging with "${videoTitle}", ${author}.`,
      ],
      formal: [
        `Dear ${author}, thank you for taking the time to comment on "${videoTitle}".`,
        `We sincerely appreciate your response regarding "${videoTitle}", ${author}.`,
        `Thank you for your thoughtful feedback, ${author}.`,
      ],
      conversational: [
        `Hey ${author}! Thanks for checking out "${videoTitle}" — glad you liked it!`,
        `Awesome to hear, ${author}! What was your favorite part?`,
        `Thanks ${author}! Stay tuned for the next one!`,
      ],
    };

    const suggestions = suggestionsByTone[tone] || suggestionsByTone.friendly;
    res.json({
      simulated: true,
      tone,
      suggestions: suggestions.map((text, idx) => ({ id: `sug-${idx}`, text })),
    });
  } catch (err) {
    console.error('Smart reply error:', err);
    res.status(500).json({ error: 'Failed to generate smart replies' });
  }
});

export default router;
