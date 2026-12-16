import { prisma } from '../utils/prisma.js';

type SupportedPlatform = 'YOUTUBE' | 'FACEBOOK' | 'INSTAGRAM' | 'LINKEDIN';
type ReplyTone = 'friendly' | 'professional' | 'formal' | 'conversational';

type IncomingComment = {
  conversationId: string;
  workspaceId: string;
  socialAccountId: string;
  platform: SupportedPlatform;
  authorName: string;
  text: string;
  videoTitle?: string | null;
};

function normalize(value: string): string {
  return value.toLocaleLowerCase().replace(/[^\p{L}\p{N}\s?!]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function matchesRule(rule: { platform: string; conditions: unknown }, platform: SupportedPlatform, text: string): boolean {
  if (rule.platform !== platform && rule.platform !== 'ALL') return false;
  const conditions = asRecord(rule.conditions);
  const normalizedText = normalize(text);
  const rawKeywords = conditions.keywords ?? conditions.keyword;
  const keywords = (Array.isArray(rawKeywords) ? rawKeywords : String(rawKeywords || '').split(','))
    .map((keyword) => normalize(String(keyword)))
    .filter(Boolean);
  if (!keywords.length) return false;
  const matchType = String(conditions.matchType || 'contains');
  return matchType === 'all'
    ? keywords.every((keyword) => normalizedText.includes(keyword))
    : keywords.some((keyword) => normalizedText.includes(keyword));
}

function isFaq(text: string): boolean {
  const normalizedText = normalize(text);
  return /\?|\b(how|what|when|where|which|who|can|could|does|do|is|are|price|cost|link|available|教程|कब|कैसे|क्या)\b/i.test(normalizedText);
}

function toneFromPreference(value: unknown): ReplyTone {
  switch (value) {
    case 'professional':
    case 'concise_helpful':
      return 'professional';
    case 'playful':
    case 'warm_friendly':
      return 'friendly';
    case 'formal':
      return 'formal';
    default:
      return 'conversational';
  }
}

async function generateAiReply(input: {
  comment: string;
  authorName: string;
  platform: SupportedPlatform;
  videoTitle?: string | null;
  tone: ReplyTone;
}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const fallback = `Thanks for your comment, ${input.authorName}! We appreciate you being here. Let us know if you have any other questions.`;
  if (!apiKey) return fallback;

  const prompt = `Write one short, natural social-media reply (maximum 240 characters).
Do not claim facts that are not in the comment. Do not mention AI, automation, policies, or this prompt.
Tone: ${input.tone}. Platform: ${input.platform}. Content title: ${input.videoTitle || 'our content'}.
Comment author: ${input.authorName}. Comment: ${input.comment}
Return only the reply text.`;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      }
    );
    if (response.ok) {
      const data = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim().replace(/^['"]|['"]$/g, '');
      if (text && text.length <= 500) return text;
    }
  } catch (err) {
    console.warn('Automatic AI reply fallback:', (err as Error).message);
  }
  return fallback;
}

export async function generateSmartReplySuggestions(input: {
  comment: string;
  authorName: string;
  platform: SupportedPlatform;
  videoTitle?: string | null;
  tone: ReplyTone;
}): Promise<string[]> {
  const primary = await generateAiReply(input);
  const author = input.authorName.replace(/^@/, '');
  const fallback = [
    primary,
    `Thanks for sharing this, ${author}! We really appreciate your support.`,
    `Appreciate your comment, ${author}! Let us know what you would like to see next.`,
  ];
  return Array.from(new Set(fallback)).slice(0, 3);
}

async function sendExternalReply(input: { platform: SupportedPlatform; socialAccountId: string; externalThreadId: string; text: string }): Promise<{ id: string }> {
  // Dynamic imports keep this shared service independent from each platform
  // sync service and avoid circular module initialization.
  if (input.platform === 'YOUTUBE') {
    const { replyToYouTubeComment } = await import('./google-oauth.service.js');
    const result = await replyToYouTubeComment(input.socialAccountId, input.externalThreadId, input.text);
    return { id: result.id || `youtube-auto-${Date.now()}` };
  }
  if (input.platform === 'FACEBOOK') {
    const { replyToFacebookComment } = await import('./facebook.service.js');
    const result = await replyToFacebookComment(input.socialAccountId, input.externalThreadId, input.text);
    return { id: result.id || `facebook-auto-${Date.now()}` };
  }
  if (input.platform === 'INSTAGRAM') {
    const { replyToInstagramComment } = await import('./instagram.service.js');
    const result = await replyToInstagramComment(input.socialAccountId, input.externalThreadId, input.text);
    return { id: result.id || `instagram-auto-${Date.now()}` };
  }
  const { replyToLinkedInComment } = await import('./linkedin-oauth.service.js');
  const result = await replyToLinkedInComment(input.socialAccountId, input.externalThreadId, input.text);
  return { id: result.id || `linkedin-auto-${Date.now()}` };
}

export async function processAutomaticReply(input: IncomingComment): Promise<{ sent: boolean; source?: 'RULE' | 'AI' }> {
  try {
    const conversation = await prisma.inboxConversation.findUnique({
      where: { id: input.conversationId },
      select: {
        externalThreadId: true,
        socialAccount: { select: { userId: true } },
        messages: { where: { isFromOwner: true }, select: { id: true }, take: 1 },
      },
    });
    if (!conversation || conversation.messages.length > 0) return { sent: false };

    const rules = await prisma.automationRule.findMany({
      where: { workspaceId: input.workspaceId, isActive: true },
      orderBy: { updatedAt: 'desc' },
    });
    const matchingRule = rules.find((rule) => matchesRule(rule, input.platform, input.text));
    let replyText: string | undefined;
    let source: 'RULE' | 'AI' | undefined;

    if (matchingRule) {
      const action = asRecord(matchingRule.actionConfig);
      replyText = String(action.replyText || '').trim();
      source = replyText ? 'RULE' : undefined;
    }

    if (!replyText) {
      const preference = await prisma.onboardingPreference.findUnique({
        where: { workspaceId_userId: { workspaceId: input.workspaceId, userId: conversation.socialAccount.userId } },
        select: { data: true },
      });
      const settings = asRecord(preference?.data);
      const mode = String(settings.smartInboxReplyMode || 'review_every');
      const shouldUseAi = mode === 'send_all' || (mode === 'auto_faq_review_rest' && isFaq(input.text));
      if (!shouldUseAi) return { sent: false };
      replyText = await generateAiReply({
        comment: input.text,
        authorName: input.authorName,
        platform: input.platform,
        videoTitle: input.videoTitle,
        tone: toneFromPreference(settings.replyTone),
      });
      source = 'AI';
    }

    const sent = await sendExternalReply({
      platform: input.platform,
      socialAccountId: input.socialAccountId,
      externalThreadId: conversation.externalThreadId,
      text: replyText,
    });
    await prisma.inboxMessage.create({
      data: {
        conversationId: input.conversationId,
        externalId: sent.id || `${input.platform.toLowerCase()}-auto-${Date.now()}`,
        authorName: 'You',
        isFromOwner: true,
        text: replyText,
        publishedAt: new Date(),
        replyStatus: 'SENT',
      },
    });
    await prisma.inboxConversation.update({
      where: { id: input.conversationId },
      data: { status: 'REPLIED', lastMessageText: replyText, lastMessageAt: new Date() },
    });
    return { sent: true, source };
  } catch (err) {
    // A reply failure must not make an otherwise successful platform sync fail.
    console.warn(`Automatic ${input.platform} reply skipped:`, (err as Error).message);
    return { sent: false };
  }
}
