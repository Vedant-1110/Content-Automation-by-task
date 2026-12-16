import { prisma } from '../utils/prisma.js';
import { processAutomaticReply } from './automatic-reply.service.js';
import { decryptSecret } from '../utils/crypto.js';
import { syncBufferLinkedInAccount } from './buffer.service.js';

const LINKEDIN_API_BASE = 'https://api.linkedin.com';
const LINKEDIN_VERSION = process.env.LINKEDIN_API_VERSION || '202405';

export interface LinkedInProfile {
  externalId: string;
  name: string;
  handle: string | null;
  avatarUrl: string | null;
  email: string | null;
}

async function linkedinFetch<T>(url: string, accessToken: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'X-Restli-Protocol-Version': '2.0.0',
      'LinkedIn-Version': LINKEDIN_VERSION,
      ...(init.headers || {}),
    },
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    const err = new Error(`LinkedIn API error (${res.status}): ${bodyText || res.statusText}`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }

  return (await res.json()) as T;
}

/**
 * Fetches the authenticated LinkedIn member's profile using OpenID Connect `/v2/userinfo`
 * with a fallback to legacy `/v2/me` if OpenID scopes are not used.
 */
export async function fetchLinkedInProfile(accessToken: string): Promise<LinkedInProfile> {
  try {
    const userInfo = await linkedinFetch<{
      sub?: string;
      name?: string;
      given_name?: string;
      family_name?: string;
      picture?: string;
      email?: string;
    }>(`${LINKEDIN_API_BASE}/v2/userinfo`, accessToken);

    if (userInfo.sub) {
      const fullName =
        userInfo.name ||
        [userInfo.given_name, userInfo.family_name].filter(Boolean).join(' ') ||
        'LinkedIn Member';
      return {
        externalId: userInfo.sub,
        name: fullName,
        handle: userInfo.email || `linkedin:${userInfo.sub}`,
        avatarUrl: userInfo.picture || null,
        email: userInfo.email || null,
      };
    }
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status === 401) {
      throw new Error('LinkedIn access token is invalid or expired.');
    }
    // Fall through to legacy /v2/me if /v2/userinfo is unavailable for this token's scopes
  }

  const me = await linkedinFetch<{
    id?: string;
    localizedFirstName?: string;
    localizedLastName?: string;
    vanityName?: string;
  }>(`${LINKEDIN_API_BASE}/v2/me`, accessToken);

  if (!me.id) {
    throw new Error('Unable to retrieve LinkedIn profile from access token.');
  }

  const name =
    [me.localizedFirstName, me.localizedLastName].filter(Boolean).join(' ') || 'LinkedIn Member';

  return {
    externalId: me.id,
    name,
    handle: me.vanityName ? `in/${me.vanityName}` : `linkedin:${me.id}`,
    avatarUrl: null,
    email: null,
  };
}

interface LinkedInPostItem {
  id?: string;
  commentary?: string;
  createdAt?: number;
  publishedAt?: number;
  content?: {
    article?: { title?: string; description?: string; source?: string };
  };
}

/**
 * Synchronizes a connected LinkedIn account: refreshes profile details and,
 * when read-post scopes are granted on the LinkedIn app, syncs recent posts & comments.
 */
export async function syncLinkedInAccount(socialAccountId: string): Promise<{
  postsSynced: number;
  commentsSynced: number;
  note?: string;
}> {
  const account = await prisma.socialAccount.findUnique({
    where: { id: socialAccountId },
  });

  if (!account || account.platform !== 'LINKEDIN') {
    throw new Error('LinkedIn social account not found');
  }

  const meta = (account.metadata as Record<string, unknown> | null) || {};
  if (meta.provider === 'buffer' || (!account.accessTokenEncrypted && process.env.BUFFER_API_KEY)) {
    return syncBufferLinkedInAccount(socialAccountId);
  }

  const accessToken = account.accessTokenEncrypted
    ? decryptSecret(account.accessTokenEncrypted)
    : process.env.LINKEDIN_ACCESS_TOKEN;

  if (!accessToken) {
    throw new Error(
      'No LinkedIn access token is available for this account. Reconnect via LinkedIn OAuth or configure LINKEDIN_ACCESS_TOKEN.'
    );
  }

  const syncJob = await prisma.syncJob.create({
    data: {
      socialAccountId: account.id,
      status: 'RUNNING',
    },
  });

  try {
    const profile = await fetchLinkedInProfile(accessToken);

    await prisma.socialAccount.update({
      where: { id: account.id },
      data: {
        name: profile.name,
        handle: profile.handle || account.handle,
        avatarUrl: profile.avatarUrl || account.avatarUrl,
        status: 'ACTIVE',
        lastSyncedAt: new Date(),
      },
    });

    let postsSynced = 0;
    let commentsSynced = 0;
    let note: string | undefined;

    // Attempt to fetch recent posts if the app has r_member_social / Community Management permissions
    const authorUrn = encodeURIComponent(`urn:li:person:${profile.externalId}`);
    try {
      const postsRes = await linkedinFetch<{ elements?: LinkedInPostItem[] }>(
        `${LINKEDIN_API_BASE}/rest/posts?author=${authorUrn}&q=author&count=20`,
        accessToken
      );

      for (const post of postsRes.elements || []) {
        if (!post.id) continue;
        const text = post.commentary || post.content?.article?.title || 'LinkedIn Post';
        const title = text.length > 90 ? `${text.slice(0, 87)}...` : text;
        const publishedMs = post.publishedAt || post.createdAt;
        const publishedAt = publishedMs ? new Date(publishedMs) : new Date();

        const upsertedPost = await prisma.socialVideo.upsert({
          where: {
            socialAccountId_externalId: {
              socialAccountId: account.id,
              externalId: post.id,
            },
          },
          create: {
            socialAccountId: account.id,
            externalId: post.id,
            title,
            description: post.commentary || post.content?.article?.description || '',
            publishedAt,
            url: `https://www.linkedin.com/feed/update/${encodeURIComponent(post.id)}/`,
          },
          update: {
            title,
            description: post.commentary || post.content?.article?.description || '',
          },
        });
        postsSynced++;

        // Attempt to fetch comments for this post
        try {
          const commentsRes = await linkedinFetch<{
            elements?: Array<{
              id?: string;
              actor?: string;
              message?: { text?: string };
              created?: { time?: number };
            }>;
          }>(
            `${LINKEDIN_API_BASE}/v2/socialActions/${encodeURIComponent(post.id)}/comments?count=20`,
            accessToken
          );

          for (const c of commentsRes.elements || []) {
            if (!c.id || !c.message?.text) continue;
            const commentTime = c.created?.time ? new Date(c.created.time) : new Date();
            const threadId = `${post.id}::${c.id}`;

            const conv = await prisma.inboxConversation.upsert({
              where: {
                socialAccountId_externalThreadId: {
                  socialAccountId: account.id,
                  externalThreadId: threadId,
                },
              },
              create: {
                socialAccountId: account.id,
                videoId: upsertedPost.id,
                externalThreadId: threadId,
                platform: 'LINKEDIN',
                authorName: c.actor || 'LinkedIn Member',
                lastMessageText: c.message.text,
                lastMessageAt: commentTime,
                status: 'UNREAD',
                unreadCount: 1,
              },
              update: {
                lastMessageText: c.message.text,
              },
            });

            await prisma.inboxMessage.upsert({
              where: {
                conversationId_externalId: {
                  conversationId: conv.id,
                  externalId: c.id,
                },
              },
              create: {
                conversationId: conv.id,
                externalId: c.id,
                authorName: c.actor || 'LinkedIn Member',
                isFromOwner: c.actor === `urn:li:person:${profile.externalId}`,
                text: c.message.text,
                publishedAt: commentTime,
              },
              update: {
                text: c.message.text,
              },
            });
            if (c.actor !== `urn:li:person:${profile.externalId}`) {
              await processAutomaticReply({
                conversationId: conv.id,
                workspaceId: account.workspaceId,
                socialAccountId: account.id,
                platform: 'LINKEDIN',
                authorName: c.actor || 'LinkedIn Member',
                text: c.message.text,
                videoTitle: post.commentary,
              });
            }
            commentsSynced++;
          }
        } catch {
          // Comments endpoint may require additional permissions; skip gracefully
        }
      }
    } catch (postErr) {
      const status = (postErr as { status?: number })?.status;
      if (status === 403 || status === 401) {
        note =
          'Profile synced. Reading LinkedIn posts/comments requires Community Management API (r_member_social) approval on your LinkedIn app.';
      } else {
        console.warn('LinkedIn post sync skipped:', (postErr as Error).message);
      }
    }

    await prisma.syncJob.update({
      where: { id: syncJob.id },
      data: {
        status: 'SUCCESS',
        itemsSynced: postsSynced + commentsSynced,
        completedAt: new Date(),
      },
    });

    return { postsSynced, commentsSynced, ...(note ? { note } : {}) };
  } catch (err) {
    await prisma.syncJob.update({
      where: { id: syncJob.id },
      data: {
        status: 'FAILED',
        errorMessage: (err as Error).message,
        completedAt: new Date(),
      },
    });
    await prisma.socialAccount.update({
      where: { id: account.id },
      data: { status: 'ERROR' },
    });
    throw err;
  }
}
