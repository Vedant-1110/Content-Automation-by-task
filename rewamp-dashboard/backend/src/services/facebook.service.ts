import { prisma } from '../utils/prisma.js';
import { processAutomaticReply } from './automatic-reply.service.js';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';
import { processMetaCommentEvent } from './comment-to-dm.service.js';
import { buildWorkspaceTitleLookup, normalizeMediaUrl } from '../utils/video-title.js';

const FB_GRAPH_VERSION = process.env.FACEBOOK_GRAPH_VERSION || 'v21.0';
const FB_GRAPH_BASE = `https://graph.facebook.com/${FB_GRAPH_VERSION}`;
const FB_OAUTH_DIALOG = `https://www.facebook.com/${FB_GRAPH_VERSION}/dialog/oauth`;

interface FacebookPageItem {
  id: string;
  name: string;
  username?: string;
  fan_count?: number;
  followers_count?: number;
  picture?: { data?: { url?: string } };
  access_token?: string;
}

interface FacebookUserMe {
  id: string;
  name?: string;
  picture?: { data?: { url?: string } };
}

interface FacebookCommentItem {
  id: string;
  from?: { id?: string; name?: string };
  message?: string;
  created_time?: string;
  like_count?: number;
}

interface FacebookPostItem {
  id: string;
  message?: string;
  story?: string;
  created_time?: string;
  full_picture?: string;
  permalink_url?: string;
  reactions?: { summary?: { total_count?: number } };
  comments?: {
    summary?: { total_count?: number };
    data?: FacebookCommentItem[];
  };
}

async function fbFetch<T>(pathOrUrl: string, accessToken: string, init: RequestInit = {}): Promise<T> {
  const url = pathOrUrl.startsWith('http')
    ? new URL(pathOrUrl)
    : new URL(`${FB_GRAPH_BASE}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`);

  if (!url.searchParams.has('access_token')) {
    url.searchParams.set('access_token', accessToken);
  }

  const res = await fetch(url.toString(), init);
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: { message?: string; code?: number; type?: string };
  };

  if (!res.ok || data?.error) {
    const msg = data?.error?.message || res.statusText || 'Facebook Graph API request failed';
    const err = new Error(`Facebook API error (${res.status}): ${msg}`) as Error & {
      status?: number;
      fbCode?: number;
    };
    err.status = res.status;
    err.fbCode = data?.error?.code;
    throw err;
  }

  return data;
}

function getFacebookOAuthConfig() {
  const appId = process.env.FACEBOOK_APP_ID?.trim();
  const appSecret = process.env.FACEBOOK_APP_SECRET?.trim();
  const redirectUri =
    process.env.FACEBOOK_REDIRECT_URI?.trim() ||
    'http://localhost:4000/api/accounts/oauth/facebook/callback';

  if (!appId || !appSecret) {
    throw new Error(
      'Facebook OAuth credentials (FACEBOOK_APP_ID, FACEBOOK_APP_SECRET) are not configured in backend .env.'
    );
  }

  return { appId, appSecret, redirectUri };
}

export function getFacebookAuthUrl(state: string): string {
  const { appId, redirectUri } = getFacebookOAuthConfig();
  const scopes =
    process.env.FACEBOOK_SCOPES ||
    'public_profile,user_friends,pages_show_list,pages_read_engagement,pages_manage_posts,pages_manage_engagement';

  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    state,
    scope: scopes,
    response_type: 'code',
  });

  return `${FB_OAUTH_DIALOG}?${params.toString()}`;
}

export async function handleFacebookOAuthCallback(
  code: string,
  userId: string,
  workspaceId: string
) {
  const { appId, appSecret, redirectUri } = getFacebookOAuthConfig();

  const tokenUrl = new URL(`${FB_GRAPH_BASE}/oauth/access_token`);
  tokenUrl.searchParams.set('client_id', appId);
  tokenUrl.searchParams.set('client_secret', appSecret);
  tokenUrl.searchParams.set('redirect_uri', redirectUri);
  tokenUrl.searchParams.set('code', code);

  const tokenRes = await fetch(tokenUrl.toString());
  const tokenData = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: { message?: string };
  };

  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(
      `Facebook OAuth token exchange failed: ${tokenData.error?.message || tokenRes.statusText}`
    );
  }

  return connectFacebookFromToken(
    tokenData.access_token,
    userId,
    workspaceId,
    tokenData.expires_in
  );
}

async function fetchFacebookFriendCount(accessToken: string): Promise<number | null> {
  try {
    const friendsRes = await fbFetch<{
      data?: Array<{ id: string }>;
      summary?: { total_count?: number };
    }>('/me/friends?limit=1', accessToken);
    if (typeof friendsRes.summary?.total_count === 'number') {
      return friendsRes.summary.total_count;
    }
    if (Array.isArray(friendsRes.data)) {
      return friendsRes.data.length;
    }
    return null;
  } catch (err) {
    console.warn('Facebook /me/friends skipped:', (err as Error).message);
    return null;
  }
}

/**
 * Connects managed Facebook Pages (or falls back to the authenticated User profile if no Pages exist)
 * using a Facebook User Access Token.
 */
export async function connectFacebookFromToken(
  userAccessToken: string,
  userId: string,
  workspaceId: string,
  expiresInSeconds?: number
) {
  const tokenExpiresAt = expiresInSeconds
    ? new Date(Date.now() + expiresInSeconds * 1000)
    : null;

  let pages: FacebookPageItem[] = [];
  try {
    const pagesRes = await fbFetch<{ data?: FacebookPageItem[] }>(
      '/me/accounts?fields=id,name,username,fan_count,followers_count,picture{url},access_token',
      userAccessToken
    );
    pages = pagesRes.data || [];
  } catch (err) {
    // If pages_show_list is not granted on this token, fall back to /me
    console.warn('Facebook /me/accounts skipped, falling back to /me:', (err as Error).message);
  }

  const connectedAccounts = [];

  if (pages.length > 0) {
    for (const page of pages) {
      const pageToken = page.access_token || userAccessToken;
      const accessTokenEncrypted = encryptSecret(pageToken);
      const followerCount = Number(page.followers_count ?? page.fan_count ?? 0);

      const account = await prisma.socialAccount.upsert({
        where: {
          workspaceId_platform_externalId: {
            workspaceId,
            platform: 'FACEBOOK',
            externalId: page.id,
          },
        },
        create: {
          workspaceId,
          userId,
          platform: 'FACEBOOK',
          connectionType: 'OAUTH_AUTHORIZED',
          externalId: page.id,
          name: page.name || 'Facebook Page',
          handle: page.username ? `@${page.username}` : `fb:${page.id}`,
          avatarUrl: page.picture?.data?.url || null,
          status: 'ACTIVE',
          followerCount,
          accessTokenEncrypted,
          tokenExpiresAt,
          metadata: { accountKind: 'page' },
        },
        update: {
          connectionType: 'OAUTH_AUTHORIZED',
          name: page.name || 'Facebook Page',
          handle: page.username ? `@${page.username}` : `fb:${page.id}`,
          avatarUrl: page.picture?.data?.url || null,
          status: 'ACTIVE',
          followerCount,
          accessTokenEncrypted,
          ...(tokenExpiresAt ? { tokenExpiresAt } : {}),
          metadata: { accountKind: 'page' },
        },
      });

      await syncFacebookAccount(account.id).catch((err) => {
        console.warn(`Initial Facebook Page sync warning (${page.id}):`, (err as Error).message);
      });

      const full = await prisma.socialAccount.findUnique({
        where: { id: account.id },
        include: {
          youtubeChannel: true,
          _count: { select: { videos: true, conversations: true } },
        },
      });
      if (full) connectedAccounts.push(full);
    }

    return connectedAccounts;
  }

  // Fallback: connect the Facebook user profile directly
  const me = await fbFetch<FacebookUserMe>('/me?fields=id,name,picture{url}', userAccessToken);
  if (!me.id) {
    throw new Error('Unable to retrieve Facebook profile from access token.');
  }

  const friendCount = (await fetchFacebookFriendCount(userAccessToken)) ?? 0;
  const accessTokenEncrypted = encryptSecret(userAccessToken);
  const account = await prisma.socialAccount.upsert({
    where: {
      workspaceId_platform_externalId: {
        workspaceId,
        platform: 'FACEBOOK',
        externalId: me.id,
      },
    },
    create: {
      workspaceId,
      userId,
      platform: 'FACEBOOK',
      connectionType: 'OAUTH_AUTHORIZED',
      externalId: me.id,
      name: me.name || 'Facebook Account',
      handle: `fb:${me.id}`,
      avatarUrl: me.picture?.data?.url || null,
      status: 'ACTIVE',
      followerCount: friendCount,
      accessTokenEncrypted,
      tokenExpiresAt,
      metadata: { accountKind: 'user' },
    },
    update: {
      connectionType: 'OAUTH_AUTHORIZED',
      name: me.name || 'Facebook Account',
      avatarUrl: me.picture?.data?.url || null,
      status: 'ACTIVE',
      followerCount: friendCount,
      accessTokenEncrypted,
      ...(tokenExpiresAt ? { tokenExpiresAt } : {}),
      metadata: { accountKind: 'user' },
    },
  });

  await syncFacebookAccount(account.id).catch((err) => {
    console.warn(`Initial Facebook user sync warning (${me.id}):`, (err as Error).message);
  });

  const full = await prisma.socialAccount.findUnique({
    where: { id: account.id },
    include: {
      youtubeChannel: true,
      _count: { select: { videos: true, conversations: true } },
    },
  });
  if (full) connectedAccounts.push(full);

  return connectedAccounts;
}

export async function syncFacebookAccount(socialAccountId: string): Promise<{
  postsSynced: number;
  commentsSynced: number;
  note?: string;
}> {
  const account = await prisma.socialAccount.findUnique({
    where: { id: socialAccountId },
  });

  if (!account || account.platform !== 'FACEBOOK') {
    throw new Error('Facebook social account not found');
  }

  const accessToken = account.accessTokenEncrypted
    ? decryptSecret(account.accessTokenEncrypted)
    : process.env.FACEBOOK_ACCESS_TOKEN?.trim();

  if (!accessToken) {
    throw new Error(
      'No Facebook access token is available for this account. Reconnect or configure FACEBOOK_ACCESS_TOKEN in .env.'
    );
  }

  const syncJob = await prisma.syncJob.create({
    data: {
      socialAccountId: account.id,
      status: 'RUNNING',
    },
  });

  try {
    const meta = (account.metadata as Record<string, unknown> | null) || {};
    const isPage = meta.accountKind === 'page';

    if (isPage) {
      const page = await fbFetch<FacebookPageItem>(
        `/${account.externalId}?fields=id,name,username,fan_count,followers_count,picture{url}`,
        accessToken
      );
      await prisma.socialAccount.update({
        where: { id: account.id },
        data: {
          name: page.name || account.name,
          handle: page.username ? `@${page.username}` : account.handle,
          avatarUrl: page.picture?.data?.url || account.avatarUrl,
          followerCount: Number(page.followers_count ?? page.fan_count ?? account.followerCount),
          status: 'ACTIVE',
          lastSyncedAt: new Date(),
        },
      });
    } else {
      const me = await fbFetch<FacebookUserMe>('/me?fields=id,name,picture{url}', accessToken);
      const friendCount = await fetchFacebookFriendCount(accessToken);
      await prisma.socialAccount.update({
        where: { id: account.id },
        data: {
          name: me.name || account.name,
          avatarUrl: me.picture?.data?.url || account.avatarUrl,
          ...(friendCount !== null ? { followerCount: friendCount } : {}),
          status: 'ACTIVE',
          lastSyncedAt: new Date(),
        },
      });
    }

    let postsSynced = 0;
    let commentsSynced = 0;
    let note: string | undefined;

    try {
      const [postsRes, videosRes, titleLookup, existingVideos] = await Promise.all([
        fbFetch<{ data?: FacebookPostItem[] }>(
          `/${account.externalId}/posts?fields=id,message,story,created_time,full_picture,permalink_url,reactions.summary(true),comments.summary(true){id,from,message,created_time,like_count}&limit=25`,
          accessToken
        ),
        fbFetch<{ data?: Array<{ id?: string; title?: string; description?: string; permalink_url?: string }> }>(
          `/${account.externalId}/videos?fields=id,title,description,permalink_url&limit=25`,
          accessToken
        ).catch(() => ({ data: [] })),
        buildWorkspaceTitleLookup(account.workspaceId),
        prisma.socialVideo.findMany({
          where: { socialAccountId: account.id },
          select: { externalId: true, title: true },
        }),
      ]);

      const existingTitleByExt = new Map(existingVideos.map((v) => [v.externalId, v.title]));
      const fbVideoTitleByKey = new Map<string, string>();
      for (const vid of videosRes.data || []) {
        const t = vid.title?.trim();
        if (!t) continue;
        if (vid.id) fbVideoTitleByKey.set(vid.id, t);
        const normUrl = normalizeMediaUrl(vid.permalink_url);
        if (normUrl) fbVideoTitleByKey.set(normUrl, t);
      }

      for (const post of postsRes.data || []) {
        if (!post.id) continue;
        const bodyText = post.message || post.story || 'Facebook Post';
        const fallbackTitle = bodyText.length > 90 ? `${bodyText.slice(0, 87)}...` : bodyText;
        const postTail = post.id.includes('_') ? post.id.split('_').pop() || '' : post.id;
        const nativeTitle =
          fbVideoTitleByKey.get(post.id) ||
          (postTail ? fbVideoTitleByKey.get(postTail) : undefined) ||
          fbVideoTitleByKey.get(normalizeMediaUrl(post.permalink_url));
        const title =
          titleLookup.resolve({
            externalId: post.id,
            url: post.permalink_url,
            caption: post.message || post.story || '',
            currentTitle: existingTitleByExt.get(post.id),
            nativeTitle,
          }) || fallbackTitle;

        let fbViews: number | undefined;
        try {
          const vIns = await fbFetch<{
            data?: Array<{ name?: string; values?: Array<{ value?: number }> }>;
          }>(`/${post.id}/video_insights?metric=total_video_views`, accessToken);
          const v = vIns.data?.[0]?.values?.[0]?.value;
          if (typeof v === 'number' && Number.isFinite(v)) fbViews = v;
        } catch {
          try {
            const pIns = await fbFetch<{
              data?: Array<{ name?: string; values?: Array<{ value?: number }> }>;
            }>(`/${post.id}/insights?metric=post_video_views`, accessToken);
            const v = pIns.data?.[0]?.values?.[0]?.value;
            if (typeof v === 'number' && Number.isFinite(v)) fbViews = v;
          } catch {
            // Preserve existing viewCount if video insights are unavailable
          }
        }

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
            description: post.message || post.story || '',
            thumbnailUrl: post.full_picture || null,
            publishedAt: post.created_time ? new Date(post.created_time) : new Date(),
            likeCount: Number(post.reactions?.summary?.total_count || 0),
            commentCount: Number(post.comments?.summary?.total_count || 0),
            ...(fbViews !== undefined ? { viewCount: fbViews } : {}),
            url: post.permalink_url || `https://www.facebook.com/${post.id}`,
          },
          update: {
            title,
            description: post.message || post.story || '',
            thumbnailUrl: post.full_picture || null,
            likeCount: Number(post.reactions?.summary?.total_count || 0),
            commentCount: Number(post.comments?.summary?.total_count || 0),
            ...(fbViews !== undefined ? { viewCount: fbViews } : {}),
          },
        });
        postsSynced++;

        for (const c of post.comments?.data || []) {
          if (!c.id || !c.message) continue;
          const publishedAt = c.created_time ? new Date(c.created_time) : new Date();
          const authorName = c.from?.name || 'Facebook User';

          const conv = await prisma.inboxConversation.upsert({
            where: {
              socialAccountId_externalThreadId: {
                socialAccountId: account.id,
                externalThreadId: c.id,
              },
            },
            create: {
              socialAccountId: account.id,
              videoId: upsertedPost.id,
              externalThreadId: c.id,
              platform: 'FACEBOOK',
              authorName,
              authorChannelId: c.from?.id || null,
              lastMessageText: c.message,
              lastMessageAt: publishedAt,
              status: 'UNREAD',
              unreadCount: 1,
            },
            update: {
              authorName,
              lastMessageText: c.message,
            },
          });

          const existingFbMsg = await prisma.inboxMessage.findUnique({
            where: {
              conversationId_externalId: {
                conversationId: conv.id,
                externalId: c.id,
              },
            },
            select: { id: true },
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
              isFromOwner: c.from?.id === account.externalId,
              text: c.message,
              likeCount: Number(c.like_count || 0),
              publishedAt,
            },
            update: {
              text: c.message,
              likeCount: Number(c.like_count || 0),
            },
          });

          if (c.from?.id !== account.externalId && c.message) {
            await processMetaCommentEvent({
              platform: 'FACEBOOK',
              accountExternalId: account.externalId,
              commentId: c.id,
              postId: post.id,
              commentText: c.message,
              commenterName: authorName,
              publishedAt,
            }).catch((err) => {
              console.warn('[FacebookSync] Comment-to-DM error:', (err as Error).message);
            });
          }
          if (c.from?.id !== account.externalId) {
            await processAutomaticReply({
              conversationId: conv.id,
              workspaceId: account.workspaceId,
              socialAccountId: account.id,
              platform: 'FACEBOOK',
              authorName,
              text: c.message,
              videoTitle: post.message || post.story,
            });
          }
          commentsSynced++;
        }
      }
    } catch (postErr) {
      note = `Profile synced. Reading posts/comments skipped (${(postErr as Error).message}).`;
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

async function getFacebookAccessToken(
  socialAccountId: string,
  options?: { requirePageForPublishing?: boolean }
): Promise<{
  accessToken: string;
  externalId: string;
  accountName: string;
}> {
  const account = await prisma.socialAccount.findUnique({
    where: { id: socialAccountId },
  });

  if (!account || account.platform !== 'FACEBOOK') {
    throw new Error('Facebook account not found.');
  }

  const meta = (account.metadata as { accountKind?: string; tokenKind?: string } | null) || null;
  if (
    options?.requirePageForPublishing &&
    meta?.accountKind === 'user' &&
    meta?.tokenKind !== 'page'
  ) {
    throw new Error(
      `"${account.name}" is connected as a personal Facebook profile. Meta API only allows publishing posts and videos to a Facebook Page. Reconnect Facebook in Connected Accounts and select a Facebook Page.`
    );
  }

  const accessToken = account.accessTokenEncrypted
    ? decryptSecret(account.accessTokenEncrypted)
    : process.env.FACEBOOK_ACCESS_TOKEN?.trim();

  if (!accessToken) {
    throw new Error('Facebook access token is missing. Please reconnect your Facebook account.');
  }

  return { accessToken, externalId: account.externalId, accountName: account.name };
}

export async function publishFacebookPost(
  socialAccountId: string,
  message: string
): Promise<{ id: string }> {
  const { accessToken, externalId } = await getFacebookAccessToken(socialAccountId, {
    requirePageForPublishing: true,
  });
  const res = await fbFetch<{ id?: string }>(`/${externalId}/feed`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
  });
  return { id: res.id || `fb-post-${Date.now()}` };
}

export async function publishFacebookVideo(params: {
  socialAccountId: string;
  videoUrl: string;
  title?: string;
  description?: string;
  scheduledPublishTime?: number;
  thumbnailBuffer?: Buffer;
}): Promise<{ id: string; url: string; scheduled: boolean; thumbnailStatus?: string }> {
  const { accessToken, externalId } = await getFacebookAccessToken(params.socialAccountId, {
    requirePageForPublishing: true,
  });
  const payload: Record<string, unknown> = {
    file_url: params.videoUrl,
  };
  if (params.description?.trim()) {
    payload.description = params.description.trim();
  }
  if (params.title?.trim()) {
    payload.title = params.title.trim();
  }
  if (params.scheduledPublishTime) {
    const nowSec = Math.floor(Date.now() / 1000);
    if (params.scheduledPublishTime < nowSec + 600) {
      throw new Error('Facebook scheduled videos must be set at least 10 minutes in the future.');
    }
    if (params.scheduledPublishTime > nowSec + 30 * 86400) {
      throw new Error('Facebook scheduled videos must be within 30 days.');
    }
    payload.published = false;
    payload.scheduled_publish_time = params.scheduledPublishTime;
  }

  const res = await fbFetch<{ id?: string }>(`/${externalId}/videos`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const id = res.id || `fb-video-${Date.now()}`;
  let thumbnailStatus: string | undefined;

  if (params.thumbnailBuffer && params.thumbnailBuffer.length > 0 && !id.startsWith('fb-video-')) {
    const isPng =
      params.thumbnailBuffer.length >= 4 &&
      params.thumbnailBuffer[0] === 0x89 &&
      params.thumbnailBuffer[1] === 0x50 &&
      params.thumbnailBuffer[2] === 0x4e &&
      params.thumbnailBuffer[3] === 0x47;
    const thumbMime = isPng ? 'image/png' : 'image/jpeg';
    const thumbName = isPng ? 'thumbnail.png' : 'thumbnail.jpg';

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        if (attempt > 1) {
          await new Promise((r) => setTimeout(r, attempt * 2000));
        }
        const form = new FormData();
        form.append('access_token', accessToken);
        form.append('is_preferred', 'true');
        form.append(
          'source',
          new Blob([new Uint8Array(params.thumbnailBuffer)], { type: thumbMime }),
          thumbName
        );
        const thumbRes = await fetch(`${FB_GRAPH_BASE}/${id}/thumbnails`, {
          method: 'POST',
          body: form,
        });
        const thumbJson = (await thumbRes.json().catch(() => ({}))) as {
          success?: boolean;
          error?: { message?: string; code?: number };
        };
        if (thumbRes.ok && thumbJson.success !== false) {
          thumbnailStatus = 'Applied ✓';
          break;
        }
        const errMsg = thumbJson.error?.message || `HTTP ${thumbRes.status}`;
        thumbnailStatus = `Facebook video uploaded, thumbnail skipped (${errMsg})`;
        if (attempt < 3 && /processing|not ready|temporarily|try again/i.test(errMsg)) {
          continue;
        }
        console.warn('[Facebook] Thumbnail upload skipped:', { videoId: id, errMsg });
        break;
      } catch (thumbErr) {
        const msg = (thumbErr as Error).message;
        thumbnailStatus = `Facebook video uploaded, thumbnail skipped (${msg})`;
        if (attempt === 3) {
          console.warn('[Facebook] Thumbnail upload error:', { videoId: id, msg });
        }
      }
    }
  }

  return {
    id,
    url: `https://www.facebook.com/${externalId}/videos/${id}`,
    scheduled: Boolean(params.scheduledPublishTime),
    ...(thumbnailStatus ? { thumbnailStatus } : {}),
  };
}

export async function listFacebookMediaComments(
  socialAccountId: string,
  objectId: string
): Promise<Array<{ id: string; author: string; text: string; createdAt: string; likeCount: number }>> {
  const { accessToken } = await getFacebookAccessToken(socialAccountId);
  const res = await fbFetch<{ data?: FacebookCommentItem[] }>(
    `/${objectId}/comments?fields=id,from,message,created_time,like_count&limit=50`,
    accessToken
  );
  return (res.data || []).map((c) => ({
    id: c.id,
    author: c.from?.name || 'Facebook User',
    text: c.message || '',
    createdAt: c.created_time || new Date().toISOString(),
    likeCount: Number(c.like_count || 0),
  }));
}

export async function postFacebookComment(
  socialAccountId: string,
  objectId: string,
  message: string
): Promise<{ id: string }> {
  const { accessToken } = await getFacebookAccessToken(socialAccountId);
  const res = await fbFetch<{ id?: string }>(`/${objectId}/comments`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
  });
  return { id: res.id || `fb-comment-${Date.now()}` };
}

export async function replyToFacebookComment(
  socialAccountId: string,
  commentId: string,
  message: string
): Promise<{ id: string }> {
  const { accessToken } = await getFacebookAccessToken(socialAccountId);
  const res = await fbFetch<{ id?: string }>(`/${commentId}/comments`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
  });
  return { id: res.id || `fb-comment-${Date.now()}` };
}

export async function subscribePageToAppWebhooks(
  pageId: string,
  pageAccessToken: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/subscribed_apps`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscribed_fields: ['feed', 'messages', 'messaging_postbacks'],
          access_token: pageAccessToken,
        }),
      }
    );
    if (res.ok) {
      console.info('[MetaWebhook] Subscribed page/account to app webhooks:', pageId);
      return { ok: true };
    }
    const errBody = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number } };
    const msg = errBody.error?.message || `HTTP ${res.status}`;
    console.warn('[MetaWebhook] Failed to subscribe page to app webhooks:', pageId, msg);
    return { ok: false, error: msg };
  } catch (err) {
    const msg = (err as Error).message || 'Network error';
    console.warn('[MetaWebhook] Error subscribing page to app webhooks:', pageId, msg);
    return { ok: false, error: msg };
  }
}

export async function subscribeWorkspaceMetaWebhooks(workspaceId: string) {
  const accounts = await prisma.socialAccount.findMany({
    where: {
      workspaceId,
      platform: { in: ['FACEBOOK', 'INSTAGRAM'] },
      status: 'ACTIVE',
      accessTokenEncrypted: { not: null },
    },
    select: { id: true, platform: true, externalId: true, name: true, accessTokenEncrypted: true },
  });
  const results = [];
  for (const acc of accounts) {
    if (!acc.accessTokenEncrypted) continue;
    const token = decryptSecret(acc.accessTokenEncrypted);
    const r = await subscribePageToAppWebhooks(acc.externalId, token);
    results.push({ id: acc.id, platform: acc.platform, name: acc.name, ...r });
  }
  return results;
}
