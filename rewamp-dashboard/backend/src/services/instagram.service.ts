import { prisma } from '../utils/prisma.js';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';

const IG_GRAPH_VERSION = process.env.INSTAGRAM_GRAPH_VERSION || 'v21.0';

function getGraphBase(accessToken: string, overrideHost?: string): string {
  if (overrideHost === 'graph.instagram.com' || accessToken.startsWith('IG')) {
    return `https://graph.instagram.com/${IG_GRAPH_VERSION}`;
  }
  return `https://graph.facebook.com/${IG_GRAPH_VERSION}`;
}

interface InstagramProfileResponse {
  id?: string;
  user_id?: string;
  username?: string;
  name?: string;
  profile_picture_url?: string;
  followers_count?: number;
  follows_count?: number;
  media_count?: number;
}

interface InstagramMediaItem {
  id: string;
  caption?: string;
  media_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  timestamp?: string;
  like_count?: number;
  comments_count?: number;
}

interface InstagramCommentItem {
  id: string;
  text?: string;
  username?: string;
  from?: { id?: string; username?: string };
  timestamp?: string;
  like_count?: number;
}

async function igFetch<T>(
  path: string,
  accessToken: string,
  init: RequestInit = {},
  overrideHost?: string
): Promise<T> {
  const base = getGraphBase(accessToken, overrideHost);
  const url = new URL(`${base}${path.startsWith('/') ? '' : '/'}${path}`);
  if (!url.searchParams.has('access_token')) {
    url.searchParams.set('access_token', accessToken);
  }

  const res = await fetch(url.toString(), init);
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: { message?: string; code?: number };
  };

  if (!res.ok || data?.error) {
    const msg = data?.error?.message || res.statusText || 'Instagram Graph API request failed';
    const err = new Error(`Instagram API error (${res.status}): ${msg}`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }

  return data;
}

async function resolveInstagramAccountId(
  accessToken: string,
  providedAccountId?: string
): Promise<{ accountId: string; apiHost: string }> {
  const isIgToken = accessToken.startsWith('IG');
  const apiHost = isIgToken ? 'graph.instagram.com' : 'graph.facebook.com';

  if (providedAccountId?.trim()) {
    return { accountId: providedAccountId.trim(), apiHost };
  }

  if (isIgToken) {
    const me = await igFetch<{ id?: string; user_id?: string }>(
      '/me?fields=id,user_id,username',
      accessToken,
      {},
      'graph.instagram.com'
    );
    const id = me.user_id || me.id;
    if (!id) {
      throw new Error('Unable to resolve Instagram account ID from access token.');
    }
    return { accountId: id, apiHost: 'graph.instagram.com' };
  }

  // Facebook Graph token: try discovering linked Instagram Business Account via /me/accounts
  const pages = await igFetch<{
    data?: Array<{ id: string; instagram_business_account?: { id: string } }>;
  }>('/me/accounts?fields=id,instagram_business_account', accessToken, {}, 'graph.facebook.com');

  const igId = pages.data?.find((p) => p.instagram_business_account?.id)?.instagram_business_account?.id;
  if (!igId) {
    throw new Error(
      'No Instagram Business Account ID was provided or found via /me/accounts. Please provide INSTAGRAM_ACCOUNT_ID.'
    );
  }
  return { accountId: igId, apiHost: 'graph.facebook.com' };
}

export async function connectInstagramFromToken(
  accessToken: string,
  userId: string,
  workspaceId: string,
  providedAccountId?: string
) {
  const { accountId, apiHost } = await resolveInstagramAccountId(accessToken, providedAccountId);

  const profile = await igFetch<InstagramProfileResponse>(
    `/${accountId}?fields=id,username,name,profile_picture_url,followers_count,follows_count,media_count`,
    accessToken,
    {},
    apiHost
  );

  const externalId = profile.id || accountId;
  const accessTokenEncrypted = encryptSecret(accessToken);

  const account = await prisma.socialAccount.upsert({
    where: {
      workspaceId_platform_externalId: {
        workspaceId,
        platform: 'INSTAGRAM',
        externalId,
      },
    },
    create: {
      workspaceId,
      userId,
      platform: 'INSTAGRAM',
      connectionType: 'OAUTH_AUTHORIZED',
      externalId,
      name: profile.name || profile.username || 'Instagram Account',
      handle: profile.username ? `@${profile.username}` : `ig:${externalId}`,
      avatarUrl: profile.profile_picture_url || null,
      status: 'ACTIVE',
      followerCount: Number(profile.followers_count || 0),
      accessTokenEncrypted,
      metadata: {
        apiHost,
        mediaCount: Number(profile.media_count || 0),
      },
    },
    update: {
      connectionType: 'OAUTH_AUTHORIZED',
      name: profile.name || profile.username || 'Instagram Account',
      handle: profile.username ? `@${profile.username}` : `ig:${externalId}`,
      avatarUrl: profile.profile_picture_url || null,
      status: 'ACTIVE',
      followerCount: Number(profile.followers_count || 0),
      accessTokenEncrypted,
      metadata: {
        apiHost,
        mediaCount: Number(profile.media_count || 0),
      },
    },
  });

  await syncInstagramAccount(account.id).catch((err) => {
    console.warn(`Initial Instagram sync warning (${externalId}):`, (err as Error).message);
  });

  return prisma.socialAccount.findUnique({
    where: { id: account.id },
    include: {
      youtubeChannel: true,
      _count: { select: { videos: true, conversations: true } },
    },
  });
}

export async function syncInstagramAccount(socialAccountId: string): Promise<{
  postsSynced: number;
  commentsSynced: number;
  note?: string;
}> {
  const account = await prisma.socialAccount.findUnique({
    where: { id: socialAccountId },
  });

  if (!account || account.platform !== 'INSTAGRAM') {
    throw new Error('Instagram social account not found');
  }

  const accessToken = account.accessTokenEncrypted
    ? decryptSecret(account.accessTokenEncrypted)
    : process.env.INSTAGRAM_ACCESS_TOKEN?.trim();

  if (!accessToken) {
    throw new Error(
      'No Instagram access token is available for this account. Reconnect or configure INSTAGRAM_ACCESS_TOKEN in .env.'
    );
  }

  const meta = (account.metadata as Record<string, unknown> | null) || {};
  const apiHost = typeof meta.apiHost === 'string' ? meta.apiHost : undefined;

  const syncJob = await prisma.syncJob.create({
    data: {
      socialAccountId: account.id,
      status: 'RUNNING',
    },
  });

  try {
    const profile = await igFetch<InstagramProfileResponse>(
      `/${account.externalId}?fields=id,username,name,profile_picture_url,followers_count,follows_count,media_count`,
      accessToken,
      {},
      apiHost
    );

    await prisma.socialAccount.update({
      where: { id: account.id },
      data: {
        name: profile.name || profile.username || account.name,
        handle: profile.username ? `@${profile.username}` : account.handle,
        avatarUrl: profile.profile_picture_url || account.avatarUrl,
        followerCount: Number(profile.followers_count ?? account.followerCount),
        status: 'ACTIVE',
        lastSyncedAt: new Date(),
        metadata: {
          ...meta,
          mediaCount: Number(profile.media_count ?? meta.mediaCount ?? 0),
        },
      },
    });

    let postsSynced = 0;
    let commentsSynced = 0;
    let note: string | undefined;

    try {
      const mediaRes = await igFetch<{ data?: InstagramMediaItem[] }>(
        `/${account.externalId}/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count&limit=25`,
        accessToken,
        {},
        apiHost
      );

      for (const item of mediaRes.data || []) {
        if (!item.id) continue;
        const caption = item.caption || '';
        const title = caption
          ? caption.length > 90
            ? `${caption.slice(0, 87)}...`
            : caption
          : `Instagram ${item.media_type || 'Post'}`;

        const upsertedMedia = await prisma.socialVideo.upsert({
          where: {
            socialAccountId_externalId: {
              socialAccountId: account.id,
              externalId: item.id,
            },
          },
          create: {
            socialAccountId: account.id,
            externalId: item.id,
            title,
            description: caption,
            thumbnailUrl: item.thumbnail_url || item.media_url || null,
            publishedAt: item.timestamp ? new Date(item.timestamp) : new Date(),
            likeCount: Number(item.like_count || 0),
            commentCount: Number(item.comments_count || 0),
            url: item.permalink || null,
          },
          update: {
            title,
            description: caption,
            thumbnailUrl: item.thumbnail_url || item.media_url || null,
            likeCount: Number(item.like_count || 0),
            commentCount: Number(item.comments_count || 0),
          },
        });
        postsSynced++;

        if (postsSynced <= 10 && Number(item.comments_count || 0) > 0) {
          try {
            const commentsRes = await igFetch<{ data?: InstagramCommentItem[] }>(
              `/${item.id}/comments?fields=id,text,username,timestamp,like_count&limit=20`,
              accessToken,
              {},
              apiHost
            );

            for (const c of commentsRes.data || []) {
              if (!c.id || !c.text) continue;
              const authorName = c.username || c.from?.username || 'Instagram User';
              const publishedAt = c.timestamp ? new Date(c.timestamp) : new Date();

              const conv = await prisma.inboxConversation.upsert({
                where: {
                  socialAccountId_externalThreadId: {
                    socialAccountId: account.id,
                    externalThreadId: c.id,
                  },
                },
                create: {
                  socialAccountId: account.id,
                  videoId: upsertedMedia.id,
                  externalThreadId: c.id,
                  platform: 'INSTAGRAM',
                  authorName,
                  lastMessageText: c.text,
                  lastMessageAt: publishedAt,
                  status: 'UNREAD',
                  unreadCount: 1,
                },
                update: {
                  authorName,
                  lastMessageText: c.text,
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
                  authorName,
                  isFromOwner:
                    Boolean(profile.username) && authorName === profile.username,
                  text: c.text,
                  likeCount: Number(c.like_count || 0),
                  publishedAt,
                },
                update: {
                  text: c.text,
                  likeCount: Number(c.like_count || 0),
                },
              });
              commentsSynced++;
            }
          } catch {
            // Comments may be disabled or lack permission on a specific media item
          }
        }
      }
    } catch (mediaErr) {
      note = `Profile synced. Reading media/comments skipped (${(mediaErr as Error).message}).`;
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

export async function replyToInstagramComment(
  socialAccountId: string,
  commentId: string,
  message: string
): Promise<{ id: string }> {
  const account = await prisma.socialAccount.findUnique({
    where: { id: socialAccountId },
  });

  if (!account || account.platform !== 'INSTAGRAM') {
    throw new Error('Instagram account not found.');
  }

  const accessToken = account.accessTokenEncrypted
    ? decryptSecret(account.accessTokenEncrypted)
    : process.env.INSTAGRAM_ACCESS_TOKEN?.trim();

  if (!accessToken) {
    throw new Error('Instagram access token is missing. Please reconnect your Instagram account.');
  }

  const meta = (account.metadata as Record<string, unknown> | null) || {};
  const apiHost = typeof meta.apiHost === 'string' ? meta.apiHost : undefined;

  const res = await igFetch<{ id?: string }>(
    `/${commentId}/replies?message=${encodeURIComponent(message)}`,
    accessToken,
    { method: 'POST' },
    apiHost
  );

  return { id: res.id || `ig-reply-${Date.now()}` };
}
