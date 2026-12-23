import crypto from 'node:crypto';
import { prisma } from '../utils/prisma.js';
import { decryptSecret } from '../utils/crypto.js';

export interface CommentAutomationRule {
  id: string;
  workspaceId: string;
  name: string;
  platform: 'INSTAGRAM' | 'FACEBOOK';
  socialAccountId: string;
  postId?: string; // optional: specific post/reel ID, or empty for all posts
  keywords: string[];
  matchType: 'exact' | 'contains';
  dmMessage: string;
  resourceLink?: string;
  publicReply?: string;
  enabled: boolean;
  stats: {
    totalMatches: number;
    dmsSent: number;
    dmFailed: number;
    duplicatesPrevented: number;
    publicRepliesSent: number;
    lastExecutedAt?: string;
    lastError?: string;
  };
  createdAt: string;
  updatedAt: string;
}

const processedCommentIds = new Set<string>();

export function verifyMetaWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | undefined,
  appSecret: string
): boolean {
  if (!signatureHeader || !appSecret) return false;
  const expected =
    'sha256=' +
    crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(signatureHeader), Buffer.from(expected));
  } catch {
    return false;
  }
}

export function matchCommentKeyword(
  commentText: string,
  keywords: string[],
  matchType: 'exact' | 'contains'
): boolean {
  const text = commentText.trim().toLowerCase();
  if (!text || keywords.length === 0) return false;
  return keywords.some((kw) => {
    const clean = kw.trim().toLowerCase();
    if (!clean) return false;
    if (matchType === 'exact') {
      const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|\\b)${escaped}(\\b|$)`, 'i').test(text);
    }
    return text.includes(clean);
  });
}

export async function listAutomationRules(workspaceId: string): Promise<CommentAutomationRule[]> {
  const rows = await prisma.contentDraft.findMany({
    where: { workspaceId, title: { startsWith: '__COMMENT_RULE__:' } },
    orderBy: { updatedAt: 'desc' },
  });
  return rows
    .map((r) => {
      try {
        return JSON.parse(r.body) as CommentAutomationRule;
      } catch {
        return null;
      }
    })
    .filter((x): x is CommentAutomationRule => Boolean(x));
}

export async function saveAutomationRule(
  workspaceId: string,
  userId: string,
  rule: CommentAutomationRule
): Promise<CommentAutomationRule> {
  await prisma.contentDraft.upsert({
    where: { id: rule.id },
    create: {
      id: rule.id,
      workspaceId,
      userId,
      title: `__COMMENT_RULE__:${rule.name}`,
      body: JSON.stringify(rule),
      platform: rule.platform,
      status: rule.enabled ? 'SCHEDULED' : 'DRAFT',
    },
    update: {
      title: `__COMMENT_RULE__:${rule.name}`,
      body: JSON.stringify(rule),
      platform: rule.platform,
      status: rule.enabled ? 'SCHEDULED' : 'DRAFT',
    },
  });
  return rule;
}

export async function deleteAutomationRule(workspaceId: string, ruleId: string): Promise<void> {
  await prisma.contentDraft.deleteMany({
    where: { id: ruleId, workspaceId, title: { startsWith: '__COMMENT_RULE__:' } },
  });
}

export async function processMetaCommentEvent(event: {
  platform: 'INSTAGRAM' | 'FACEBOOK';
  accountExternalId: string;
  commentId: string;
  postId?: string;
  commentText: string;
  commenterName?: string;
}): Promise<{ matched: boolean; dmSent: boolean; duplicate: boolean; reason?: string }> {
  const dedupKey = `${event.platform}:${event.commentId}`;
  if (processedCommentIds.has(dedupKey)) {
    return { matched: false, dmSent: false, duplicate: true, reason: 'Duplicate webhook event' };
  }
  const execTitle = `__COMMENT_EXEC__:${dedupKey}`;
  const existingExec = await prisma.contentDraft.findFirst({
    where: { title: execTitle },
    select: { id: true },
  }).catch(() => null);
  if (existingExec) {
    processedCommentIds.add(dedupKey);
    return { matched: false, dmSent: false, duplicate: true, reason: 'Already processed in DB' };
  }
  processedCommentIds.add(dedupKey);
  if (processedCommentIds.size > 5000) {
    const first = processedCommentIds.values().next().value;
    if (first) processedCommentIds.delete(first);
  }

  const accounts = await prisma.socialAccount.findMany({
    where: { externalId: event.accountExternalId, platform: event.platform },
    orderBy: { updatedAt: 'desc' },
  });
  const account = accounts.find((a) => Boolean(a.accessTokenEncrypted)) || accounts[0];
  if (!account || !account.accessTokenEncrypted) {
    return { matched: false, dmSent: false, duplicate: false, reason: 'Connected account or token not found' };
  }

  // Save incoming comment to Smart Inbox (InboxConversation + InboxMessage) automatically
  try {
    const now = new Date();
    const conv = await prisma.inboxConversation.upsert({
      where: {
        socialAccountId_externalThreadId: {
          socialAccountId: account.id,
          externalThreadId: event.commentId,
        },
      },
      create: {
        socialAccountId: account.id,
        externalThreadId: event.commentId,
        platform: event.platform,
        authorName: event.commenterName || 'Social User',
        lastMessageText: event.commentText,
        lastMessageAt: now,
        status: 'UNREAD',
        unreadCount: 1,
      },
      update: {
        lastMessageText: event.commentText,
        lastMessageAt: now,
      },
    });
    await prisma.inboxMessage.upsert({
      where: {
        conversationId_externalId: {
          conversationId: conv.id,
          externalId: event.commentId,
        },
      },
      create: {
        conversationId: conv.id,
        externalId: event.commentId,
        authorName: event.commenterName || 'Social User',
        isFromOwner: false,
        text: event.commentText,
        publishedAt: now,
      },
      update: { text: event.commentText },
    });
  } catch (err) {
    console.warn('[CommentToDM] Smart Inbox upsert warning:', (err as Error).message);
  }
  const matchingAccountIds = new Set(accounts.map((a) => a.id));

  const rules = await listAutomationRules(account.workspaceId);
  const matchingRule = rules.find(
    (r) =>
      r.enabled &&
      r.platform === event.platform &&
      matchingAccountIds.has(r.socialAccountId) &&
      (!r.postId || r.postId === event.postId) &&
      matchCommentKeyword(event.commentText, r.keywords, r.matchType)
  );

  if (!matchingRule) {
    return { matched: false, dmSent: false, duplicate: false, reason: 'No matching rule' };
  }

  const token = decryptSecret(account.accessTokenEncrypted);
  const fullDm = [matchingRule.dmMessage.trim(), matchingRule.resourceLink?.trim()].filter(Boolean).join('\n\n');
  let dmSent = false;
  let lastError = '';
  let messageId = '';

  try {
    const msgRes = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(account.externalId)}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipient: { comment_id: event.commentId },
        message: { text: fullDm },
        access_token: token,
      }),
    });
    dmSent = msgRes.ok;
    if (msgRes.ok) {
      const okBody = (await msgRes.json().catch(() => ({}))) as { message_id?: string };
      messageId = okBody.message_id || '';
    } else {
      const errBody = (await msgRes.json().catch(() => ({}))) as { error?: { message?: string; code?: number } };
      lastError = errBody.error?.message
        ? `Meta API (${msgRes.status}${errBody.error.code ? `/#${errBody.error.code}` : ''}): ${errBody.error.message}`
        : `Meta API failed (${msgRes.status})`;
      console.error('[CommentToDM] Private reply failed:', lastError);
    }
  } catch (err) {
    dmSent = false;
    lastError = (err as Error).message || 'Network error';
  }

  // Persist DB execution marker to prevent duplicates across restarts & power Automation History / Direct Messages
  await prisma.contentDraft.create({
    data: {
      workspaceId: account.workspaceId,
      userId: account.userId,
      title: execTitle,
      body: JSON.stringify({
        ruleId: matchingRule.id,
        ruleName: matchingRule.name,
        platform: event.platform,
        accountId: account.id,
        accountName: account.name,
        commentId: event.commentId,
        postId: event.postId || '',
        commenterName: event.commenterName || 'Instagram/Facebook User',
        commentText: event.commentText,
        matchedKeyword: matchingRule.keywords.join(', '),
        dmMessage: matchingRule.dmMessage,
        resourceLink: matchingRule.resourceLink || '',
        messageId,
        dmSent,
        status: dmSent ? 'SENT' : 'FAILED',
        lastError,
        at: new Date().toISOString(),
      }),
      platform: event.platform,
      status: dmSent ? 'PUBLISHED' : 'FAILED',
    },
  }).catch(() => {});

  if (dmSent && matchingRule.publicReply?.trim()) {
    const replyEndpoint =
      event.platform === 'INSTAGRAM'
        ? `https://graph.facebook.com/v21.0/${encodeURIComponent(event.commentId)}/replies`
        : `https://graph.facebook.com/v21.0/${encodeURIComponent(event.commentId)}/comments`;
    await fetch(replyEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: matchingRule.publicReply.trim(), access_token: token }),
    }).catch(() => {});
  }

  matchingRule.stats.totalMatches += 1;
  if (dmSent) {
    matchingRule.stats.dmsSent += 1;
    matchingRule.stats.lastError = undefined;
  } else {
    matchingRule.stats.dmFailed += 1;
    if (lastError) matchingRule.stats.lastError = lastError;
  }
  matchingRule.stats.lastExecutedAt = new Date().toISOString();
  await saveAutomationRule(account.workspaceId, account.userId, matchingRule).catch(() => {});

  return { matched: true, dmSent, duplicate: false, reason: lastError || undefined };
}

export async function listAutomationExecutions(workspaceId: string) {
  const rows = await prisma.contentDraft.findMany({
    where: { workspaceId, title: { startsWith: '__COMMENT_EXEC__:' } },
    orderBy: { updatedAt: 'desc' },
    take: 100,
  });
  return rows
    .map((r) => {
      try {
        const d = JSON.parse(r.body) as Record<string, unknown>;
        return {
          id: r.id,
          platform: String(d.platform || r.platform),
          accountName: String(d.accountName || ''),
          ruleName: String(d.ruleName || ''),
          commenterName: String(d.commenterName || 'User'),
          commentText: String(d.commentText || ''),
          matchedKeyword: String(d.matchedKeyword || ''),
          dmMessage: String(d.dmMessage || ''),
          resourceLink: String(d.resourceLink || ''),
          messageId: String(d.messageId || ''),
          status: String(d.status || (d.dmSent ? 'SENT' : 'FAILED')),
          lastError: String(d.lastError || ''),
          at: String(d.at || r.updatedAt.toISOString()),
        };
      } catch {
        return null;
      }
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));
}
