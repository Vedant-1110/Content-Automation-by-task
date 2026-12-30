import crypto from 'node:crypto';
import { prisma } from '../utils/prisma.js';
import { decryptSecret } from '../utils/crypto.js';
import { emitNotification } from './notification.service.js';

export type ActionDeliveryStatus = 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED';

export interface CommentAutomationRule {
  id: string;
  workspaceId: string;
  name: string;
  platform: 'INSTAGRAM' | 'FACEBOOK';
  socialAccountId: string;
  postId?: string; // optional: specific post/reel ID, or empty for all eligible posts
  keywords: string[];
  matchType: 'exact' | 'contains';
  enablePrivateDm: boolean;
  dmMessage: string;
  resourceName?: string;
  resourceLink?: string;
  enablePublicReply: boolean;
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

function normalizeRule(raw: Partial<CommentAutomationRule>): CommentAutomationRule | null {
  if (!raw || !raw.id || !raw.name || !raw.platform || !raw.socialAccountId) return null;
  const dmMessage = String(raw.dmMessage || '');
  const publicReply = raw.publicReply ? String(raw.publicReply) : '';
  return {
    id: raw.id,
    workspaceId: String(raw.workspaceId || ''),
    name: raw.name,
    platform: raw.platform,
    socialAccountId: raw.socialAccountId,
    postId: raw.postId || undefined,
    keywords: Array.isArray(raw.keywords) ? raw.keywords : [],
    matchType: raw.matchType === 'exact' ? 'exact' : 'contains',
    enablePrivateDm:
      typeof raw.enablePrivateDm === 'boolean' ? raw.enablePrivateDm : Boolean(dmMessage.trim()),
    dmMessage,
    resourceName: raw.resourceName || undefined,
    resourceLink: raw.resourceLink || undefined,
    enablePublicReply:
      typeof raw.enablePublicReply === 'boolean'
        ? raw.enablePublicReply
        : Boolean(publicReply.trim()),
    publicReply: publicReply || undefined,
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
    stats: {
      totalMatches: raw.stats?.totalMatches || 0,
      dmsSent: raw.stats?.dmsSent || 0,
      dmFailed: raw.stats?.dmFailed || 0,
      duplicatesPrevented: raw.stats?.duplicatesPrevented || 0,
      publicRepliesSent: raw.stats?.publicRepliesSent || 0,
      lastExecutedAt: raw.stats?.lastExecutedAt,
      lastError: raw.stats?.lastError,
    },
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}

export async function listAutomationRules(workspaceId: string): Promise<CommentAutomationRule[]> {
  const rows = await prisma.contentDraft.findMany({
    where: { workspaceId, title: { startsWith: '__COMMENT_RULE__:' } },
    orderBy: { updatedAt: 'desc' },
  });
  return rows
    .map((r) => {
      try {
        return normalizeRule(JSON.parse(r.body) as Partial<CommentAutomationRule>);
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

function buildDmText(rule: Pick<CommentAutomationRule, 'dmMessage' | 'resourceName' | 'resourceLink'>): string {
  const msg = rule.dmMessage.trim();
  const link = rule.resourceLink?.trim();
  const resName = rule.resourceName?.trim();
  const resourceLine = link ? (resName ? `${resName}: ${link}` : link) : '';
  return [msg, resourceLine].filter(Boolean).join('\n\n');
}

async function sendMetaPrivateReply(params: {
  accountExternalId: string;
  commentId: string;
  text: string;
  token: string;
}): Promise<{ ok: boolean; messageId: string; error: string }> {
  try {
    const msgRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(params.accountExternalId)}/messages`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient: { comment_id: params.commentId },
          message: { text: params.text },
          access_token: params.token,
        }),
      }
    );
    if (msgRes.ok) {
      const okBody = (await msgRes.json().catch(() => ({}))) as { message_id?: string };
      return { ok: true, messageId: okBody.message_id || '', error: '' };
    }
    const errBody = (await msgRes.json().catch(() => ({}))) as {
      error?: { message?: string; code?: number };
    };
    const error = errBody.error?.message
      ? `Meta API (${msgRes.status}${errBody.error.code ? `/#${errBody.error.code}` : ''}): ${errBody.error.message}`
      : `Meta API failed (${msgRes.status})`;
    return { ok: false, messageId: '', error };
  } catch (err) {
    return { ok: false, messageId: '', error: (err as Error).message || 'Network error' };
  }
}

async function sendMetaPublicReply(params: {
  platform: 'INSTAGRAM' | 'FACEBOOK';
  commentId: string;
  message: string;
  token: string;
}): Promise<{ ok: boolean; replyId: string; error: string }> {
  const replyEndpoint =
    params.platform === 'INSTAGRAM'
      ? `https://graph.facebook.com/v21.0/${encodeURIComponent(params.commentId)}/replies`
      : `https://graph.facebook.com/v21.0/${encodeURIComponent(params.commentId)}/comments`;
  try {
    const res = await fetch(replyEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: params.message, access_token: params.token }),
    });
    if (res.ok) {
      const okBody = (await res.json().catch(() => ({}))) as { id?: string };
      return { ok: true, replyId: okBody.id || '', error: '' };
    }
    const errBody = (await res.json().catch(() => ({}))) as {
      error?: { message?: string; code?: number };
    };
    const error = errBody.error?.message
      ? `Meta Reply API (${res.status}${errBody.error.code ? `/#${errBody.error.code}` : ''}): ${errBody.error.message}`
      : `Meta Reply API failed (${res.status})`;
    return { ok: false, replyId: '', error };
  } catch (err) {
    return { ok: false, replyId: '', error: (err as Error).message || 'Network error' };
  }
}

async function recordOutgoingInboxMessage(params: {
  socialAccountId: string;
  commentId: string;
  accountName: string;
  externalId: string;
  text: string;
  status: 'SENT' | 'FAILED';
}): Promise<void> {
  try {
    const conv = await prisma.inboxConversation.findUnique({
      where: {
        socialAccountId_externalThreadId: {
          socialAccountId: params.socialAccountId,
          externalThreadId: params.commentId,
        },
      },
      select: { id: true },
    });
    if (!conv || !params.externalId) return;
    await prisma.inboxMessage.upsert({
      where: {
        conversationId_externalId: {
          conversationId: conv.id,
          externalId: params.externalId,
        },
      },
      create: {
        conversationId: conv.id,
        externalId: params.externalId,
        authorName: params.accountName,
        isFromOwner: true,
        text: params.text,
        publishedAt: new Date(),
        replyStatus: params.status,
      },
      update: {
        text: params.text,
        replyStatus: params.status,
      },
    });
  } catch {
    // non-fatal
  }
}

function computeOverallStatus(
  dmStatus: ActionDeliveryStatus,
  publicReplyStatus: ActionDeliveryStatus
): string {
  if (dmStatus === 'FAILED' && publicReplyStatus === 'FAILED') return 'FAILED';
  if (dmStatus === 'FAILED' && publicReplyStatus === 'SENT') return 'PARTIAL';
  if (dmStatus === 'SENT' && publicReplyStatus === 'FAILED') return 'PARTIAL';
  if (dmStatus === 'FAILED') return 'FAILED';
  if (publicReplyStatus === 'FAILED') return 'FAILED';
  if (dmStatus === 'SENT' || publicReplyStatus === 'SENT') return 'SENT';
  return 'SKIPPED';
}

export async function processMetaCommentEvent(event: {
  platform: 'INSTAGRAM' | 'FACEBOOK';
  accountExternalId: string;
  commentId: string;
  postId?: string;
  commentText: string;
  commenterId?: string;
  commenterName?: string;
  publishedAt?: Date;
}): Promise<{
  matched: boolean;
  dmSent: boolean;
  publicReplySent: boolean;
  duplicate: boolean;
  reason?: string;
}> {
  // Ignore comments generated by the connected creator account to prevent reply loops
  if (event.commenterId && event.commenterId === event.accountExternalId) {
    return {
      matched: false,
      dmSent: false,
      publicReplySent: false,
      duplicate: false,
      reason: 'Ignored self-comment from connected account',
    };
  }

  const dedupKey = `${event.platform}:${event.commentId}`;
  if (processedCommentIds.has(dedupKey)) {
    return {
      matched: false,
      dmSent: false,
      publicReplySent: false,
      duplicate: true,
      reason: 'Duplicate webhook event',
    };
  }
  const execTitle = `__COMMENT_EXEC__:${dedupKey}`;
  const existingExec = await prisma.contentDraft
    .findFirst({
      where: { title: execTitle },
      select: { id: true },
    })
    .catch(() => null);
  if (existingExec) {
    processedCommentIds.add(dedupKey);
    console.info(`[IG-DEDUP] Already processed in DB: ${dedupKey}`);
    return {
      matched: false,
      dmSent: false,
      publicReplySent: false,
      duplicate: true,
      reason: 'Already processed in DB',
    };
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
    return {
      matched: false,
      dmSent: false,
      publicReplySent: false,
      duplicate: false,
      reason: 'Connected account or token not found',
    };
  }

  // Save incoming comment to Smart Inbox (InboxConversation + InboxMessage) automatically
  try {
    const messageTime = event.publishedAt || new Date();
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
        lastMessageAt: messageTime,
        status: 'UNREAD',
        unreadCount: 1,
      },
      update: {
        lastMessageText: event.commentText,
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
        publishedAt: messageTime,
      },
      update: { text: event.commentText },
    });
  } catch (err) {
    console.warn('[CommentToDM] Smart Inbox upsert warning:', (err as Error).message);
  }
  const matchingAccountIds = new Set(accounts.map((a) => a.id));

async function claimExecutionAction(params: {
  platform: string;
  accountExternalId: string;
  mediaId?: string;
  commentId: string;
  actionType: 'PUBLIC_REPLY' | 'PRIVATE_DM';
  ruleId: string;
}): Promise<{ claimed: boolean; recordId?: string; existingStatus?: string }> {
  try {
    const created = await prisma.commentAutomationExecution.create({
      data: {
        platform: params.platform,
        accountExternalId: params.accountExternalId,
        mediaId: params.mediaId || '',
        commentId: params.commentId,
        actionType: params.actionType,
        ruleId: params.ruleId,
        status: 'PROCESSING',
      },
      select: { id: true },
    });
    return { claimed: true, recordId: created.id };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code !== 'P2002') throw err;

    const existing = await prisma.commentAutomationExecution.findUnique({
      where: {
        platform_accountExternalId_commentId_actionType: {
          platform: params.platform,
          accountExternalId: params.accountExternalId,
          commentId: params.commentId,
          actionType: params.actionType,
        },
      },
      select: { id: true, status: true },
    });
    if (!existing) return { claimed: false };
    if (existing.status === 'FAILED') {
      const updated = await prisma.commentAutomationExecution.updateMany({
        where: { id: existing.id, status: 'FAILED' },
        data: { status: 'PROCESSING', ruleId: params.ruleId, error: null },
      });
      if (updated.count === 1) {
        return { claimed: true, recordId: existing.id };
      }
    }
    return { claimed: false, existingStatus: existing.status };
  }
}

async function completeExecutionAction(
  recordId: string | undefined,
  status: 'SENT' | 'FAILED' | 'SKIPPED',
  externalMessageId?: string,
  error?: string
) {
  if (!recordId) return;
  await prisma.commentAutomationExecution
    .update({
      where: { id: recordId },
      data: {
        status,
        externalMessageId: externalMessageId || null,
        error: error || null,
      },
    })
    .catch(() => {});
}

  const rules = await listAutomationRules(account.workspaceId);
  const matchingRule = rules.find((r) => {
    if (
      !r.enabled ||
      r.platform !== event.platform ||
      !matchingAccountIds.has(r.socialAccountId) ||
      (r.postId && r.postId !== event.postId) ||
      !matchCommentKeyword(event.commentText, r.keywords, r.matchType)
    ) {
      return false;
    }
    // Only process comments created at or after the rule's activation timestamp
    const ruleCreatedAtMs = r.createdAt ? new Date(r.createdAt).getTime() : 0;
    if (ruleCreatedAtMs > 0) {
      if (!event.publishedAt || event.publishedAt.getTime() < ruleCreatedAtMs) {
        return false;
      }
    }
    return true;
  });

  if (!matchingRule) {
    console.info(`[IG-RULE] No matching rule for ${event.platform} comment ${event.commentId}`);
    return {
      matched: false,
      dmSent: false,
      publicReplySent: false,
      duplicate: false,
      reason: 'No matching rule',
    };
  }

  const token = decryptSecret(account.accessTokenEncrypted);
  const wantsDm = matchingRule.enablePrivateDm && Boolean(matchingRule.dmMessage?.trim());
  const wantsPublicReply =
    matchingRule.enablePublicReply && Boolean(matchingRule.publicReply?.trim());

  let dmStatus: ActionDeliveryStatus = wantsDm ? 'PENDING' : 'SKIPPED';
  let dmError = '';
  let messageId = '';
  let publicReplyStatus: ActionDeliveryStatus = wantsPublicReply ? 'PENDING' : 'SKIPPED';
  let publicReplyError = '';
  let publicReplyId = '';

  const fullDm = buildDmText(matchingRule);

  if (wantsDm) {
    const dmClaim = await claimExecutionAction({
      platform: event.platform,
      accountExternalId: account.externalId,
      mediaId: event.postId,
      commentId: event.commentId,
      actionType: 'PRIVATE_DM',
      ruleId: matchingRule.id,
    });
    if (!dmClaim.claimed) {
      dmStatus = (dmClaim.existingStatus as ActionDeliveryStatus) || 'SKIPPED';
      console.info(`[IG-DM-DEDUP] Skipping PRIVATE_DM for ${event.commentId} (status=${dmStatus})`);
    } else {
      console.info(`[IG-DM] Sending private reply for comment ${event.commentId} (rule ${matchingRule.id})`);
      const dmResult = await sendMetaPrivateReply({
        accountExternalId: account.externalId,
        commentId: event.commentId,
        text: fullDm,
        token,
      });
      dmStatus = dmResult.ok ? 'SENT' : 'FAILED';
      dmError = dmResult.error;
      messageId = dmResult.messageId;
      await completeExecutionAction(dmClaim.recordId, dmStatus, messageId, dmError);
      if (!dmResult.ok) {
        console.error(`[IG-DM-ERROR] Private reply failed for ${event.commentId}:`, dmError);
      } else {
        console.info(`[IG-DM-SUCCESS] Private reply sent for ${event.commentId}, messageId=${messageId}`);
        await recordOutgoingInboxMessage({
          socialAccountId: account.id,
          commentId: event.commentId,
          accountName: account.name,
          externalId: messageId || `dm_${event.commentId}`,
          text: `[Auto DM] ${fullDm}`,
          status: 'SENT',
        });
      }
    }
  }

  // Send public reply independently of private DM delivery status
  if (wantsPublicReply) {
    const replyClaim = await claimExecutionAction({
      platform: event.platform,
      accountExternalId: account.externalId,
      mediaId: event.postId,
      commentId: event.commentId,
      actionType: 'PUBLIC_REPLY',
      ruleId: matchingRule.id,
    });
    if (!replyClaim.claimed) {
      publicReplyStatus = (replyClaim.existingStatus as ActionDeliveryStatus) || 'SKIPPED';
      console.info(`[IG-REPLY-DEDUP] Skipping PUBLIC_REPLY for ${event.commentId} (status=${publicReplyStatus})`);
    } else {
      const replyResult = await sendMetaPublicReply({
        platform: event.platform,
        commentId: event.commentId,
        message: matchingRule.publicReply!.trim(),
        token,
      });
      publicReplyStatus = replyResult.ok ? 'SENT' : 'FAILED';
      publicReplyError = replyResult.error;
      publicReplyId = replyResult.replyId;
      await completeExecutionAction(replyClaim.recordId, publicReplyStatus, publicReplyId, publicReplyError);
      console.info(`[IG-PUBLIC-REPLY] ${publicReplyStatus} for ${event.commentId}`, publicReplyError || publicReplyId);
      if (replyResult.ok) {
        await recordOutgoingInboxMessage({
          socialAccountId: account.id,
          commentId: event.commentId,
          accountName: account.name,
          externalId: publicReplyId || `reply_${event.commentId}`,
          text: `[Auto Reply] ${matchingRule.publicReply!.trim()}`,
          status: 'SENT',
        });
      }
    }
  }

  const dmSent = dmStatus === 'SENT';
  const publicReplySent = publicReplyStatus === 'SENT';
  const overallStatus = computeOverallStatus(dmStatus, publicReplyStatus);
  const combinedError = [dmError, publicReplyError].filter(Boolean).join(' · ');

  console.info('[CommentToDM] Evaluated comment:', {
    platform: event.platform,
    accountId: account.id,
    commentId: event.commentId,
    postId: event.postId || null,
    ruleId: matchingRule.id,
    overallStatus,
    dmStatus,
    publicReplyStatus,
    error: combinedError || null,
  });

  // Persist DB execution marker to prevent duplicates across restarts & power Automation History / Direct Messages
  await prisma.contentDraft
    .create({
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
          resourceName: matchingRule.resourceName || '',
          resourceLink: matchingRule.resourceLink || '',
          publicReply: matchingRule.publicReply || '',
          enablePrivateDm: wantsDm,
          enablePublicReply: wantsPublicReply,
          messageId,
          publicReplyId,
          dmSent,
          dmStatus,
          dmError,
          publicReplySent,
          publicReplyStatus,
          publicReplyError,
          status: overallStatus,
          lastError: combinedError,
          at: new Date().toISOString(),
        }),
        platform: event.platform,
        status: overallStatus === 'SENT' ? 'PUBLISHED' : 'FAILED',
      },
    })
    .catch(() => {});

  matchingRule.stats.totalMatches += 1;
  if (dmSent) {
    matchingRule.stats.dmsSent += 1;
  } else if (wantsDm) {
    matchingRule.stats.dmFailed += 1;
  }
  if (publicReplySent) {
    matchingRule.stats.publicRepliesSent += 1;
  }
  if (combinedError) {
    matchingRule.stats.lastError = combinedError;
  } else {
    matchingRule.stats.lastError = undefined;
  }
  matchingRule.stats.lastExecutedAt = new Date().toISOString();
  await saveAutomationRule(account.workspaceId, account.userId, matchingRule).catch(() => {});

  void emitNotification({
    userId: account.userId,
    workspaceId: account.workspaceId,
    type: overallStatus === 'FAILED' ? 'error' : overallStatus === 'PARTIAL' ? 'warning' : 'success',
    category: 'inbox',
    title:
      overallStatus === 'FAILED'
        ? `Comment automation failed (${matchingRule.name})`
        : `Comment automation triggered (${matchingRule.name})`,
    message:
      overallStatus === 'FAILED'
        ? combinedError || `Failed responding to ${event.commenterName || 'commenter'} on ${event.platform}.`
        : `Processed keyword "${matchingRule.keywords[0] || ''}" from ${event.commenterName || 'user'} on ${event.platform}.`,
    link: '/dashboard/inbox',
    dedupeKey: `comment-auto:${event.commentId}`,
  }).catch(() => {});

  return {
    matched: true,
    dmSent,
    publicReplySent,
    duplicate: false,
    reason: combinedError || undefined,
  };
}

export async function retryAutomationExecution(workspaceId: string, executionId: string) {
  const row = await prisma.contentDraft.findFirst({
    where: { id: executionId, workspaceId, title: { startsWith: '__COMMENT_EXEC__:' } },
  });
  if (!row) {
    throw new Error('Automation execution record not found.');
  }
  const d = JSON.parse(row.body) as Record<string, unknown>;
  const platform = String(d.platform || row.platform) as 'INSTAGRAM' | 'FACEBOOK';
  const accountId = String(d.accountId || '');
  const commentId = String(d.commentId || '');
  if (!accountId || !commentId) {
    throw new Error('Execution record is missing account or comment details.');
  }

  const account = await prisma.socialAccount.findUnique({ where: { id: accountId } });
  if (!account || !account.accessTokenEncrypted) {
    throw new Error('Connected account or access token not found.');
  }
  const token = decryptSecret(account.accessTokenEncrypted);

  let dmStatus = (d.dmStatus as ActionDeliveryStatus) || (d.dmSent ? 'SENT' : 'FAILED');
  let dmError = String(d.dmError || '');
  let messageId = String(d.messageId || '');
  let publicReplyStatus =
    (d.publicReplyStatus as ActionDeliveryStatus) || (d.publicReplySent ? 'SENT' : 'SKIPPED');
  let publicReplyError = String(d.publicReplyError || '');
  let publicReplyId = String(d.publicReplyId || '');

  const wantsDm = Boolean(d.enablePrivateDm ?? d.dmMessage);
  const wantsPublicReply = Boolean(d.enablePublicReply ?? d.publicReply);

  // Retry private DM ONLY if it was enabled and not already SENT
  if (wantsDm && dmStatus !== 'SENT') {
    const fullDm = buildDmText({
      dmMessage: String(d.dmMessage || ''),
      resourceName: String(d.resourceName || ''),
      resourceLink: String(d.resourceLink || ''),
    });
    const dmResult = await sendMetaPrivateReply({
      accountExternalId: account.externalId,
      commentId,
      text: fullDm,
      token,
    });
    dmStatus = dmResult.ok ? 'SENT' : 'FAILED';
    dmError = dmResult.error;
    messageId = dmResult.messageId || messageId;
    if (dmResult.ok) {
      await recordOutgoingInboxMessage({
        socialAccountId: account.id,
        commentId,
        accountName: account.name,
        externalId: messageId || `dm_${commentId}`,
        text: `[Auto DM] ${fullDm}`,
        status: 'SENT',
      });
    }
  }

  // Retry public reply ONLY if enabled, not already SENT, and DM is either SENT or not enabled
  if (wantsPublicReply && publicReplyStatus !== 'SENT') {
    if (wantsDm && dmStatus !== 'SENT') {
      publicReplyStatus = 'SKIPPED';
      publicReplyError = 'Skipped public reply because private DM delivery failed.';
    } else if (String(d.publicReply || '').trim()) {
      const replyResult = await sendMetaPublicReply({
        platform,
        commentId,
        message: String(d.publicReply).trim(),
        token,
      });
      publicReplyStatus = replyResult.ok ? 'SENT' : 'FAILED';
      publicReplyError = replyResult.error;
      publicReplyId = replyResult.replyId || publicReplyId;
      if (replyResult.ok) {
        await recordOutgoingInboxMessage({
          socialAccountId: account.id,
          commentId,
          accountName: account.name,
          externalId: publicReplyId || `reply_${commentId}`,
          text: `[Auto Reply] ${String(d.publicReply).trim()}`,
          status: 'SENT',
        });
      }
    }
  }

  const overallStatus = computeOverallStatus(dmStatus, publicReplyStatus);
  const combinedError = [dmError, publicReplyError].filter(Boolean).join(' · ');

  const updatedBody = {
    ...d,
    messageId,
    publicReplyId,
    dmSent: dmStatus === 'SENT',
    dmStatus,
    dmError,
    publicReplySent: publicReplyStatus === 'SENT',
    publicReplyStatus,
    publicReplyError,
    status: overallStatus,
    lastError: combinedError,
    at: new Date().toISOString(),
  };

  await prisma.contentDraft.update({
    where: { id: row.id },
    data: {
      body: JSON.stringify(updatedBody),
      status: overallStatus === 'SENT' ? 'PUBLISHED' : 'FAILED',
    },
  });

  return updatedBody;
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
        const dmStatus =
          (d.dmStatus as ActionDeliveryStatus) || (d.dmSent ? 'SENT' : 'FAILED');
        const publicReplyStatus =
          (d.publicReplyStatus as ActionDeliveryStatus) ||
          (d.publicReplySent ? 'SENT' : d.publicReply ? 'SKIPPED' : 'SKIPPED');
        return {
          id: r.id,
          ruleId: String(d.ruleId || ''),
          platform: String(d.platform || r.platform),
          accountId: String(d.accountId || ''),
          accountName: String(d.accountName || ''),
          ruleName: String(d.ruleName || ''),
          commenterName: String(d.commenterName || 'User'),
          commentText: String(d.commentText || ''),
          matchedKeyword: String(d.matchedKeyword || ''),
          dmMessage: String(d.dmMessage || ''),
          resourceName: String(d.resourceName || ''),
          resourceLink: String(d.resourceLink || ''),
          publicReply: String(d.publicReply || ''),
          messageId: String(d.messageId || ''),
          dmStatus,
          dmError: String(d.dmError || ''),
          publicReplyStatus,
          publicReplyError: String(d.publicReplyError || ''),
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
