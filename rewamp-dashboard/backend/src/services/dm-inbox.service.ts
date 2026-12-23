import { prisma } from '../utils/prisma.js';
import { decryptSecret } from '../utils/crypto.js';
import { getInstagramGraphBase } from './instagram.service.js';
import { generateSmartReplySuggestions } from './automatic-reply.service.js';

export interface DmAccountSummary {
  id: string;
  platform: 'INSTAGRAM' | 'FACEBOOK';
  externalId: string;
  name: string;
  handle: string | null;
  avatarUrl: string | null;
  status: string;
  accountType: string | null;
}

export interface DmMessageItem {
  id: string;
  text: string;
  senderId: string;
  senderName: string;
  isFromOwner: boolean;
  createdAt: string;
}

export interface DmThreadItem {
  id: string;
  threadExternalId: string;
  accountId: string;
  accountName: string;
  accountHandle: string | null;
  platform: 'INSTAGRAM' | 'FACEBOOK';
  participantId: string;
  participantName: string;
  lastMessage: string;
  updatedAt: string;
  messages: DmMessageItem[];
}

interface GraphMessage {
  id?: string;
  message?: string;
  from?: { id?: string; name?: string; username?: string; email?: string };
  to?: { data?: Array<{ id?: string; name?: string; username?: string }> };
  created_time?: string;
}

interface GraphConversation {
  id?: string;
  updated_time?: string;
  participants?: {
    data?: Array<{ id?: string; name?: string; username?: string }>;
  };
  messages?: {
    data?: GraphMessage[];
  };
}

export async function listWorkspaceDmAccounts(workspaceId: string): Promise<DmAccountSummary[]> {
  const accounts = await prisma.socialAccount.findMany({
    where: {
      workspaceId,
      platform: { in: ['INSTAGRAM', 'FACEBOOK'] },
      status: 'ACTIVE',
    },
    select: {
      id: true,
      platform: true,
      externalId: true,
      name: true,
      handle: true,
      avatarUrl: true,
      status: true,
      accountType: true,
    },
    orderBy: [{ platform: 'asc' }, { createdAt: 'desc' }],
  });

  return accounts.map((a) => ({
    ...a,
    platform: a.platform as 'INSTAGRAM' | 'FACEBOOK',
  }));
}

async function fetchAccountConversations(account: {
  id: string;
  platform: string;
  externalId: string;
  name: string;
  handle: string | null;
  accessTokenEncrypted: string | null;
}): Promise<{ threads: DmThreadItem[]; warning?: string }> {
  if (!account.accessTokenEncrypted) {
    return {
      threads: [],
      warning: `${account.name} (${account.platform}) has no access token. Reconnect it in Connected Accounts.`,
    };
  }

  let token: string;
  try {
    token = decryptSecret(account.accessTokenEncrypted);
  } catch {
    return {
      threads: [],
      warning: `${account.name} (${account.platform}) token could not be decrypted. Please reconnect.`,
    };
  }

  const platform = account.platform as 'INSTAGRAM' | 'FACEBOOK';
  const graphBase =
    platform === 'INSTAGRAM'
      ? getInstagramGraphBase(token)
      : 'https://graph.facebook.com/v21.0';

  const fields = 'id,updated_time,participants,messages.limit(25){id,message,from,to,created_time}';
  const url =
    platform === 'INSTAGRAM'
      ? `${graphBase}/${encodeURIComponent(account.externalId)}/conversations?platform=instagram&fields=${encodeURIComponent(fields)}&limit=20&access_token=${encodeURIComponent(token)}`
      : `${graphBase}/${encodeURIComponent(account.externalId)}/conversations?fields=${encodeURIComponent(fields)}&limit=20&access_token=${encodeURIComponent(token)}`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    const json = (await res.json().catch(() => ({}))) as {
      data?: GraphConversation[];
      error?: { message?: string; code?: number };
    };

    if (!res.ok || json.error) {
      const msg = json.error?.message || `Meta API error (${res.status})`;
      return {
        threads: [],
        warning: `${account.name} (${platform}): ${msg}`,
      };
    }

    const threads: DmThreadItem[] = (json.data || []).map((conv, idx) => {
      const participants = conv.participants?.data || [];
      const other =
        participants.find(
          (p) =>
            p.id &&
            p.id !== account.externalId &&
            p.username !== account.handle?.replace(/^@/, '')
        ) || participants[0];

      const rawMsgs = [...(conv.messages?.data || [])].reverse();
      const messages: DmMessageItem[] = rawMsgs
        .filter((m) => Boolean(m.message?.trim()))
        .map((m, mIdx) => {
          const senderId = m.from?.id || '';
          const senderName = m.from?.username
            ? `@${m.from.username}`
            : m.from?.name || other?.username || other?.name || 'User';
          const isFromOwner =
            senderId === account.externalId ||
            (Boolean(account.handle) &&
              m.from?.username?.toLowerCase() === account.handle?.replace(/^@/, '').toLowerCase());
          return {
            id: m.id || `msg_${idx}_${mIdx}`,
            text: m.message || '',
            senderId,
            senderName: isFromOwner ? account.name : senderName,
            isFromOwner,
            createdAt: m.created_time || conv.updated_time || new Date().toISOString(),
          };
        });

      const participantName = other?.username
        ? `@${other.username}`
        : other?.name || messages.find((m) => !m.isFromOwner)?.senderName || 'Conversation';
      const participantId =
        other?.id || messages.find((m) => !m.isFromOwner)?.senderId || '';
      const lastMsg = messages.at(-1);

      return {
        id: `${account.id}:${conv.id || idx}`,
        threadExternalId: conv.id || `thread_${idx}`,
        accountId: account.id,
        accountName: account.name,
        accountHandle: account.handle,
        platform,
        participantId,
        participantName,
        lastMessage: lastMsg?.text || '(No text message)',
        updatedAt: conv.updated_time || lastMsg?.createdAt || new Date().toISOString(),
        messages,
      };
    });

    return { threads };
  } catch (err) {
    return {
      threads: [],
      warning: `${account.name} (${platform}): ${(err as Error).message || 'Failed to fetch messages'}`,
    };
  }
}

export async function listWorkspaceDmThreads(params: {
  workspaceId: string;
  accountId?: string;
  platform?: string;
  search?: string;
}): Promise<{
  accounts: DmAccountSummary[];
  threads: DmThreadItem[];
  warnings: string[];
}> {
  const accounts = await prisma.socialAccount.findMany({
    where: {
      workspaceId: params.workspaceId,
      platform:
        params.platform === 'INSTAGRAM' || params.platform === 'FACEBOOK'
          ? params.platform
          : { in: ['INSTAGRAM', 'FACEBOOK'] },
      status: 'ACTIVE',
      ...(params.accountId && params.accountId !== 'ALL' ? { id: params.accountId } : {}),
    },
    select: {
      id: true,
      platform: true,
      externalId: true,
      name: true,
      handle: true,
      avatarUrl: true,
      status: true,
      accountType: true,
      accessTokenEncrypted: true,
    },
    orderBy: [{ platform: 'asc' }, { createdAt: 'desc' }],
  });

  const allAccounts = await listWorkspaceDmAccounts(params.workspaceId);
  const results = await Promise.all(accounts.map((acc) => fetchAccountConversations(acc)));

  const warnings = results
    .map((r) => r.warning)
    .filter((w): w is string => Boolean(w));

  let threads = results
    .flatMap((r) => r.threads)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  if (params.search?.trim()) {
    const q = params.search.trim().toLowerCase();
    threads = threads.filter(
      (t) =>
        t.participantName.toLowerCase().includes(q) ||
        t.accountName.toLowerCase().includes(q) ||
        t.lastMessage.toLowerCase().includes(q)
    );
  }

  return { accounts: allAccounts, threads, warnings };
}

export type MessagingEligibility =
  | 'ACTIVE'
  | 'AWAITING_CUSTOMER_REPLY'
  | 'EXPIRED'
  | 'UNKNOWN';

export function computeMessagingEligibility(
  messages: Array<{ direction?: string; isFromMe?: boolean; createdAt?: string | Date }>
): { eligibility: MessagingEligibility; lastIncomingAt: string | null; windowExpiresAt: string | null } {
  const incoming = messages
    .filter((m) => m.direction === 'INBOUND' || m.direction === 'INCOMING' || m.isFromMe === false)
    .map((m) => (m.createdAt ? new Date(m.createdAt).getTime() : 0))
    .filter((ms) => ms > 0)
    .sort((a, b) => b - a);

  if (incoming.length === 0) {
    return {
      eligibility: messages.length > 0 ? 'AWAITING_CUSTOMER_REPLY' : 'UNKNOWN',
      lastIncomingAt: null,
      windowExpiresAt: null,
    };
  }

  const latestMs = incoming[0];
  const expiresMs = latestMs + 24 * 60 * 60 * 1000;
  return {
    eligibility: Date.now() <= expiresMs ? 'ACTIVE' : 'EXPIRED',
    lastIncomingAt: new Date(latestMs).toISOString(),
    windowExpiresAt: new Date(expiresMs).toISOString(),
  };
}

export async function sendWorkspaceDmReply(params: {
  workspaceId: string;
  accountId: string;
  recipientId: string;
  text: string;
}): Promise<{ messageId: string; sentAt: string }> {
  const account = await prisma.socialAccount.findFirst({
    where: {
      id: params.accountId,
      workspaceId: params.workspaceId,
      platform: { in: ['INSTAGRAM', 'FACEBOOK'] },
    },
  });

  if (!account || !account.accessTokenEncrypted) {
    throw new Error('Connected account or access token not found.');
  }

  const token = decryptSecret(account.accessTokenEncrypted);
  const graphBase =
    account.platform === 'INSTAGRAM'
      ? getInstagramGraphBase(token)
      : 'https://graph.facebook.com/v21.0';

  const endpoint = `${graphBase}/${encodeURIComponent(account.externalId)}/messages`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({
      recipient: { id: params.recipientId },
      message: { text: params.text.trim() },
      access_token: token,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    message_id?: string;
    error?: { message?: string; code?: number; error_subcode?: number; fbtrace_id?: string };
  };

  if (!res.ok || data.error) {
    console.error('[DM Reply Error]', {
      platform: account.platform,
      endpoint,
      recipientId: params.recipientId,
      status: res.status,
      code: data.error?.code,
      subcode: data.error?.error_subcode,
      fbtrace_id: data.error?.fbtrace_id,
      message: data.error?.message,
    });
    if (data.error?.code === 10 || /outside of allowed window/i.test(data.error?.message || '')) {
      throw new Error(
        `Messaging window closed (#10${data.error?.error_subcode ? `/${data.error.error_subcode}` : ''}): ${data.error?.message || 'Meta requires the recipient to send a message within the last 24 hours before you can send another DM.'}`
      );
    }
    throw new Error(
      data.error?.message
        ? `Meta Messaging API (${res.status}): ${data.error.message}`
        : `Failed to send DM (${res.status})`
    );
  }

  return {
    messageId: data.message_id || `dm_${Date.now()}`,
    sentAt: new Date().toISOString(),
  };
}

export async function suggestDmReplies(params: {
  platform: 'INSTAGRAM' | 'FACEBOOK';
  participantName: string;
  lastMessage: string;
}) {
  return generateSmartReplySuggestions({
    comment: params.lastMessage,
    authorName: params.participantName,
    platform: params.platform,
    videoTitle: 'Direct Message',
    tone: 'friendly',
  });
}
