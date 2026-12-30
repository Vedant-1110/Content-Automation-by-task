import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { prisma } from '../utils/prisma.js';
import { processAutomaticReply } from './automatic-reply.service.js';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';
import { processMetaCommentEvent } from './comment-to-dm.service.js';
import { buildWorkspaceTitleLookup } from '../utils/video-title.js';

async function subscribeInstagramToAppWebhooks(
  igUserId: string,
  accessToken: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const url = `https://graph.instagram.com/v21.0/${encodeURIComponent(igUserId)}/subscribed_apps?subscribed_fields=comments,messages&access_token=${encodeURIComponent(accessToken)}`;
    const res = await fetch(url, { method: 'POST' });
    if (res.ok) {
      console.info('[MetaWebhook] Subscribed Instagram account to comments,messages:', igUserId);
      return { ok: true };
    }
    const errBody = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number } };
    const msg = errBody.error?.message || `HTTP ${res.status}`;
    console.warn('[MetaWebhook] Failed to subscribe Instagram account:', igUserId, msg);
    return { ok: false, error: msg };
  } catch (err) {
    const msg = (err as Error).message || 'Network error';
    console.warn('[MetaWebhook] Error subscribing Instagram account:', igUserId, msg);
    return { ok: false, error: msg };
  }
}
import { publishFacebookVideo } from './facebook.service.js';

const IG_GRAPH_VERSION = 'v21.0';
const IG_GRAPH_BASE = `https://graph.facebook.com/${IG_GRAPH_VERSION}`;
const IG_DIRECT_GRAPH_BASE = `https://graph.instagram.com/${IG_GRAPH_VERSION}`;

export function getInstagramGraphBase(accessToken?: string): string {
  return accessToken?.trim().startsWith('IG') ? IG_DIRECT_GRAPH_BASE : IG_GRAPH_BASE;
}

interface InstagramProfile {
  id: string;
  username?: string;
  name?: string;
  profile_picture_url?: string;
  followers_count?: number;
  media_count?: number;
}

interface InstagramMedia {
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

interface InstagramComment {
  id: string;
  text?: string;
  timestamp?: string;
  username?: string;
  like_count?: number;
}

async function instagramFetch<T>(
  pathOrUrl: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const graphBase = getInstagramGraphBase(accessToken);
  const url = pathOrUrl.startsWith('http')
    ? new URL(pathOrUrl)
    : new URL(
      `${graphBase}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`
    );

  url.searchParams.set('access_token', accessToken);

  const response = await fetch(url.toString(), init);
  const data = (await response.json()) as {
    error?: { message?: string };
  };

  if (!response.ok || data.error) {
    throw new Error(
      data.error?.message || `Instagram API request failed (${response.status})`
    );
  }

  return data as T;
}

function getCloudinaryConfig() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error(
      'Cloudinary credentials (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) are not configured in backend/.env'
    );
  }

  return { cloudName, apiKey, apiSecret };
}

function getInstagramConfig() {
  const accountId = process.env.INSTAGRAM_ACCOUNT_ID;
  const accessToken = process.env.INSTAGRAM_ACCESS_TOKEN;

  if (!accountId || !accessToken) {
    throw new Error(
      'Instagram credentials (INSTAGRAM_ACCOUNT_ID, INSTAGRAM_ACCESS_TOKEN) are not configured in backend/.env'
    );
  }

  return { accountId, accessToken };
}

export async function resolveInstagramCredentials(socialAccountId?: string): Promise<{
  accountId: string;
  accessToken: string;
  socialAccountId?: string;
}> {
  if (socialAccountId && socialAccountId !== 'env') {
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
      throw new Error(
        'No Instagram access token is available for this account. Reconnect Instagram or configure INSTAGRAM_ACCESS_TOKEN.'
      );
    }
    return {
      accountId: account.externalId,
      accessToken,
      socialAccountId: account.id,
    };
  }
  return getInstagramConfig();
}

export function getInstagramAuthUrl(state: string): string {
  const appId = process.env.INSTAGRAM_APP_ID?.trim();
  const instagramSecret = process.env.INSTAGRAM_APP_SECRET?.trim();
  if (appId && instagramSecret) {
    const redirectUri = process.env.INSTAGRAM_REDIRECT_URI?.trim() || 'http://localhost:4000/api/accounts/oauth/instagram/callback';
    const scope = process.env.INSTAGRAM_SCOPES || 'instagram_business_basic,instagram_business_content_publishing,instagram_business_manage_comments';
    const params = new URLSearchParams({ client_id: appId, redirect_uri: redirectUri, response_type: 'code', state, scope });
    return `https://www.instagram.com/oauth/authorize?${params.toString()}`;
  }

  const facebookAppId = process.env.FACEBOOK_APP_ID?.trim();
  const facebookRedirectUri = process.env.FACEBOOK_REDIRECT_URI?.trim() || 'http://localhost:4000/api/accounts/oauth/facebook/callback';
  if (!facebookAppId || !process.env.FACEBOOK_APP_SECRET?.trim()) throw new Error('Configure Meta App credentials before connecting Instagram.');
  const scope = process.env.INSTAGRAM_FACEBOOK_SCOPES || 'public_profile,pages_show_list,pages_read_engagement,instagram_basic,instagram_content_publish,instagram_manage_comments';
  const params = new URLSearchParams({ client_id: facebookAppId, redirect_uri: facebookRedirectUri, response_type: 'code', state, scope });
  return `https://www.facebook.com/${IG_GRAPH_VERSION}/dialog/oauth?${params.toString()}`;
}

export async function handleInstagramOAuthCallback(code: string, userId: string, workspaceId: string) {
  const appId = process.env.INSTAGRAM_APP_ID?.trim();
  const appSecret = process.env.INSTAGRAM_APP_SECRET?.trim();
  if (!appId || !appSecret) {
    const facebookAppId = process.env.FACEBOOK_APP_ID?.trim();
    const facebookAppSecret = process.env.FACEBOOK_APP_SECRET?.trim();
    const facebookRedirectUri = process.env.FACEBOOK_REDIRECT_URI?.trim() || 'http://localhost:4000/api/accounts/oauth/facebook/callback';
    if (!facebookAppId || !facebookAppSecret) throw new Error('Meta OAuth is not configured.');
    const tokenUrl = new URL(`${IG_GRAPH_BASE}/oauth/access_token`);
    tokenUrl.searchParams.set('client_id', facebookAppId); tokenUrl.searchParams.set('client_secret', facebookAppSecret); tokenUrl.searchParams.set('redirect_uri', facebookRedirectUri); tokenUrl.searchParams.set('code', code);
    const tokenResponse = await fetch(tokenUrl.toString());
    const token = await tokenResponse.json() as { access_token?: string; error?: { message?: string } };
    if (!tokenResponse.ok || !token.access_token) throw new Error(token.error?.message || 'Meta OAuth token exchange failed.');
    const pages = await instagramFetch<{ data?: Array<{ access_token?: string; instagram_business_account?: { id?: string } }> }>('/me/accounts?fields=access_token,instagram_business_account', token.access_token);
    const instagramPage = pages.data?.find((page) => page.instagram_business_account?.id);
    if (!instagramPage?.instagram_business_account?.id) throw new Error('No eligible Instagram professional account is linked to a Facebook Page.');
    return connectInstagramFromToken(instagramPage.access_token || token.access_token, userId, workspaceId, instagramPage.instagram_business_account.id);
  }
  const redirectUri = process.env.INSTAGRAM_REDIRECT_URI?.trim() || 'http://localhost:4000/api/accounts/oauth/instagram/callback';
  const tokenRes = await fetch('https://api.instagram.com/oauth/access_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: appId, client_secret: appSecret, grant_type: 'authorization_code', redirect_uri: redirectUri, code }),
  });
  const token = (await tokenRes.json().catch(() => ({}))) as { access_token?: string; user_id?: string; error_message?: string };
  if (!tokenRes.ok || !token.access_token || !token.user_id) throw new Error(token.error_message || 'Instagram OAuth token exchange failed.');
  return connectInstagramFromToken(token.access_token, userId, workspaceId, token.user_id);
}

export async function uploadImageToCloudinary(
  imageDataUri: string
): Promise<string> {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = 'rewamp-covers';

  const paramsToSign = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto
    .createHash('sha1')
    .update(paramsToSign)
    .digest('hex');

  const formData = new FormData();
  formData.append('file', imageDataUri);
  formData.append('api_key', apiKey);
  formData.append('timestamp', String(timestamp));
  formData.append('folder', folder);
  formData.append('signature', signature);

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    {
      method: 'POST',
      body: formData,
    }
  );

  const data = (await res.json()) as {
    secure_url?: string;
    error?: { message?: string };
  };

  if (!res.ok || !data.secure_url) {
    throw new Error(
      data.error?.message || `Cloudinary image upload failed (${res.status})`
    );
  }

  return data.secure_url;
}

export async function uploadVideoToCloudinary(
  videoDataUri: string
): Promise<string> {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = 'rewamp-reels';

  const paramsToSign = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto
    .createHash('sha1')
    .update(paramsToSign)
    .digest('hex');

  const formData = new FormData();
  if (/^(data:|https?:\/\/)/i.test(videoDataUri.trim())) {
    formData.append('file', videoDataUri);
  } else {
    const fileBytes = await fs.promises.readFile(videoDataUri);
    const fileName = path.basename(videoDataUri) || 'video.mp4';
    formData.append(
      'file',
      new Blob([new Uint8Array(fileBytes)], { type: 'video/mp4' }),
      fileName.includes('.') ? fileName : `${fileName}.mp4`
    );
  }
  formData.append('api_key', apiKey);
  formData.append('timestamp', String(timestamp));
  formData.append('folder', folder);
  formData.append('signature', signature);

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/video/upload`,
    {
      method: 'POST',
      body: formData,
    }
  );

  const data = (await res.json()) as {
    secure_url?: string;
    error?: { message?: string };
  };

  if (!res.ok || !data.secure_url) {
    throw new Error(
      data.error?.message || `Cloudinary upload failed (${res.status})`
    );
  }

  return data.secure_url;
}

export async function uploadRawResourceToCloudinary(
  filePath: string,
  originalName: string
): Promise<string> {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = 'rewamp-resources';

  const paramsToSign = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto
    .createHash('sha1')
    .update(paramsToSign)
    .digest('hex');

  const fs = await import('node:fs');
  const buf = await fs.promises.readFile(filePath);
  const formData = new FormData();
  formData.append('file', new Blob([new Uint8Array(buf)]), originalName);
  formData.append('api_key', apiKey);
  formData.append('timestamp', String(timestamp));
  formData.append('folder', folder);
  formData.append('signature', signature);

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`,
    {
      method: 'POST',
      body: formData,
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    secure_url?: string;
    error?: { message?: string };
  };
  if (!res.ok || !data.secure_url) {
    throw new Error(
      data.error?.message || `Cloudinary resource upload failed (${res.status})`
    );
  }
  return data.secure_url;
}

async function waitForContainerReady(
  creationId: string,
  accessToken: string
): Promise<void> {
  const maxAttempts = 60; // Up to ~4.5 minutes (3s x 10 + 5s x 50) for Meta server-side Reel transcoding
  const graphBase = getInstagramGraphBase(accessToken);
  let lastStatusCode = 'UNKNOWN';
  let lastStatusDetail = '';

  for (let i = 0; i < maxAttempts; i++) {
    const statusRes = await fetch(
      `${graphBase}/${creationId}?fields=status_code,status&access_token=${encodeURIComponent(accessToken)}`
    );

    const statusJson = (await statusRes.json()) as {
      status_code?: string;
      status?: string;
      error?: { message?: string };
    };

    if (statusJson.error) {
      throw new Error(
        statusJson.error.message ||
        'Failed to check Instagram container status'
      );
    }

    if (statusJson.status_code) {
      lastStatusCode = statusJson.status_code;
    }
    if (statusJson.status) {
      lastStatusDetail = statusJson.status;
    }

    if (statusJson.status_code === 'FINISHED' || statusJson.status_code === 'PUBLISHED') {
      return;
    }

    if (statusJson.status_code === 'ERROR' || statusJson.status_code === 'EXPIRED') {
      throw new Error(
        statusJson.status
          ? `Instagram failed to process the video container: ${statusJson.status}`
          : 'Instagram failed to process the video container'
      );
    }

    const delayMs = i < 10 ? 3000 : 5000;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  const detail = lastStatusDetail ? ` - ${lastStatusDetail}` : '';
  throw new Error(
    `Timed out waiting for Instagram to process the Reel (last status: ${lastStatusCode}${detail})`
  );
}

export async function publishInstagramReel(params: {
  videoUrl?: string;
  videoDataUri?: string;
  caption?: string;
  socialAccountId?: string;
  coverUrl?: string;
  coverDataUri?: string;
  shareToFeed?: boolean;
}): Promise<{
  cloudinaryUrl: string;
  coverUrl?: string;
  creationId: string;
  mediaId: string;
  permalink: string;
}> {
  const { accountId, accessToken } = await resolveInstagramCredentials(
    params.socialAccountId
  );

  let publicVideoUrl = params.videoUrl?.trim();

  if (!publicVideoUrl) {
    if (!params.videoDataUri) {
      throw new Error('Either videoUrl or videoDataUri is required');
    }

    publicVideoUrl = await uploadVideoToCloudinary(params.videoDataUri);
  }

  let publicCoverUrl = params.coverUrl?.trim();
  if (!publicCoverUrl && params.coverDataUri) {
    publicCoverUrl = await uploadImageToCloudinary(params.coverDataUri);
  }

  const graphBase = getInstagramGraphBase(accessToken);

  // Step 1: Create IG Reel media container
  const createUrl = new URL(
    `${graphBase}/${accountId}/media`
  );

  createUrl.searchParams.set('media_type', 'REELS');
  createUrl.searchParams.set('video_url', publicVideoUrl);

  if (params.caption) {
    createUrl.searchParams.set('caption', params.caption);
  }
  if (publicCoverUrl) {
    createUrl.searchParams.set('cover_url', publicCoverUrl);
  }
  if (params.shareToFeed !== undefined) {
    createUrl.searchParams.set('share_to_feed', String(params.shareToFeed));
  }

  createUrl.searchParams.set('access_token', accessToken);

  const createRes = await fetch(createUrl.toString(), { method: 'POST' });

  const createJson = (await createRes.json()) as {
    id?: string;
    error?: { message?: string };
  };

  if (!createRes.ok || !createJson.id) {
    throw new Error(
      createJson.error?.message ||
      'Failed to create Instagram Reel container'
    );
  }

  // Step 2: Wait for video processing
  await waitForContainerReady(createJson.id, accessToken);

  // Step 3: Publish Reel
  const publishUrl = new URL(
    `${graphBase}/${accountId}/media_publish`
  );

  publishUrl.searchParams.set('creation_id', createJson.id);
  publishUrl.searchParams.set('access_token', accessToken);

  const publishRes = await fetch(publishUrl.toString(), { method: 'POST' });

  const publishJson = (await publishRes.json()) as {
    id?: string;
    error?: { message?: string };
  };

  if (!publishRes.ok || !publishJson.id) {
    throw new Error(
      publishJson.error?.message || 'Failed to publish Instagram Reel'
    );
  }

  let permalink = `https://www.instagram.com/reel/${publishJson.id}/`;
  try {
    const mediaInfo = await instagramFetch<{ permalink?: string }>(
      `/${publishJson.id}?fields=permalink`,
      accessToken
    );
    if (mediaInfo.permalink) permalink = mediaInfo.permalink;
  } catch {
    // best-effort permalink lookup
  }

  return {
    cloudinaryUrl: publicVideoUrl,
    ...(publicCoverUrl ? { coverUrl: publicCoverUrl } : {}),
    creationId: createJson.id,
    mediaId: publishJson.id,
    permalink,
  };
}

/**
 * Connects an Instagram professional account using an access token.
 */
export async function connectInstagramFromToken(
  accessToken: string,
  userId: string,
  workspaceId: string,
  accountId?: string
) {
  const instagramAccountId =
    accountId?.trim() || process.env.INSTAGRAM_ACCOUNT_ID?.trim();

  if (!instagramAccountId) {
    throw new Error(
      'Instagram account ID is missing. Provide accountId or configure INSTAGRAM_ACCOUNT_ID in backend/.env.'
    );
  }

  const profile = await instagramFetch<InstagramProfile>(
    `/${instagramAccountId}?fields=id,username,name,profile_picture_url,followers_count,media_count`,
    accessToken
  );

  if (!profile.id) {
    throw new Error('Unable to retrieve Instagram profile from access token.');
  }

  const accessTokenEncrypted = encryptSecret(accessToken);

  const account = await prisma.socialAccount.upsert({
    where: {
      workspaceId_platform_externalId: {
        workspaceId,
        platform: 'INSTAGRAM',
        externalId: profile.id,
      },
    },

    create: {
      workspaceId,
      userId,
      platform: 'INSTAGRAM',
      connectionType: 'OAUTH_AUTHORIZED',
      externalId: profile.id,
      name: profile.name || profile.username || 'Instagram Account',
      handle: profile.username ? `@${profile.username}` : `ig:${profile.id}`,
      avatarUrl: profile.profile_picture_url || null,
      status: 'ACTIVE',
      followerCount: Number(profile.followers_count || 0),
      accessTokenEncrypted,
      metadata: {
        accountKind: 'professional',
      },
    },

    update: {
      connectionType: 'OAUTH_AUTHORIZED',
      name: profile.name || profile.username || 'Instagram Account',
      handle: profile.username ? `@${profile.username}` : `ig:${profile.id}`,
      avatarUrl: profile.profile_picture_url || null,
      status: 'ACTIVE',
      followerCount: Number(profile.followers_count || 0),
      accessTokenEncrypted,
      metadata: {
        accountKind: 'professional',
      },
    },
  });
  void subscribeInstagramToAppWebhooks(profile.id, accessToken).catch(() => {});

  await syncInstagramAccount(account.id).catch((err) => {
    console.warn(
      `Initial Instagram sync warning (${profile.id}):`,
      (err as Error).message
    );
  });

  return await prisma.socialAccount.findUnique({
    where: { id: account.id },
    include: {
      youtubeChannel: true,
      _count: {
        select: {
          videos: true,
          conversations: true,
        },
      },
    },
  });
}

/**
 * Synchronizes Instagram profile, media, and comments into the database.
 */
export async function syncInstagramAccount(
  socialAccountId: string
): Promise<{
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
      'No Instagram access token is available for this account. Reconnect or configure INSTAGRAM_ACCESS_TOKEN in backend/.env.'
    );
  }

  const syncJob = await prisma.syncJob.create({
    data: {
      socialAccountId: account.id,
      status: 'RUNNING',
    },
  });

  try {
    const profile = await instagramFetch<InstagramProfile>(
      `/${account.externalId}?fields=id,username,name,profile_picture_url,followers_count,media_count`,
      accessToken
    );

    await prisma.socialAccount.update({
      where: { id: account.id },
      data: {
        name: profile.name || profile.username || account.name,
        handle: profile.username ? `@${profile.username}` : account.handle,
        avatarUrl: profile.profile_picture_url || account.avatarUrl,
        followerCount: Number(
          profile.followers_count ?? account.followerCount
        ),
        status: 'ACTIVE',
        lastSyncedAt: new Date(),
      },
    });

    let postsSynced = 0;
    let commentsSynced = 0;
    let note: string | undefined;
    const liveMediaIds: string[] = [];
    const liveCommentIds: string[] = [];

    try {
      const [mediaResponse, titleLookup, existingVideos] = await Promise.all([
        instagramFetch<{ data?: InstagramMedia[] }>(
          `/${account.externalId}/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count&limit=25`,
          accessToken
        ),
        buildWorkspaceTitleLookup(account.workspaceId),
        prisma.socialVideo.findMany({
          where: { socialAccountId: account.id },
          select: { externalId: true, title: true },
        }),
      ]);
      const existingTitleByExt = new Map(existingVideos.map((v) => [v.externalId, v.title]));

      for (const media of mediaResponse.data || []) {
        if (!media.id) continue;
        liveMediaIds.push(media.id);

        const bodyText = media.caption || 'Instagram Post';
        const fallbackTitle =
          bodyText.length > 90
            ? `${bodyText.slice(0, 87)}...`
            : bodyText;
        const title =
          titleLookup.resolve({
            externalId: media.id,
            url: media.permalink,
            caption: media.caption || '',
            currentTitle: existingTitleByExt.get(media.id),
          }) || fallbackTitle;

        let mediaViews: number | undefined;
        try {
          const ins = await instagramFetch<{
            data?: Array<{ name?: string; values?: Array<{ value?: number }> }>;
          }>(`/${media.id}/insights?metric=views`, accessToken);
          const v = ins.data?.find((m) => m.name === 'views')?.values?.[0]?.value;
          if (typeof v === 'number' && Number.isFinite(v)) {
            mediaViews = v;
          }
        } catch {
          // Preserve existing viewCount if insights permission is unavailable
        }

        const upsertedPost = await prisma.socialVideo.upsert({
          where: {
            socialAccountId_externalId: {
              socialAccountId: account.id,
              externalId: media.id,
            },
          },

          create: {
            socialAccountId: account.id,
            externalId: media.id,
            title,
            description: media.caption || '',
            thumbnailUrl: media.thumbnail_url || media.media_url || null,
            publishedAt: media.timestamp
              ? new Date(media.timestamp)
              : new Date(),
            likeCount: Number(media.like_count || 0),
            commentCount: Number(media.comments_count || 0),
            ...(mediaViews !== undefined ? { viewCount: mediaViews } : {}),
            url:
              media.permalink ||
              `https://www.instagram.com/p/${media.id}/`,
          },

          update: {
            title,
            description: media.caption || '',
            thumbnailUrl: media.thumbnail_url || media.media_url || null,
            likeCount: Number(media.like_count || 0),
            commentCount: Number(media.comments_count || 0),
            ...(mediaViews !== undefined ? { viewCount: mediaViews } : {}),
            url:
              media.permalink ||
              `https://www.instagram.com/p/${media.id}/`,
          },
        });

        postsSynced++;

        // Synchronize comments for each media item
        try {
          const commentsResponse = await instagramFetch<{
            data?: InstagramComment[];
          }>(
            `/${media.id}/comments?fields=id,text,timestamp,username,like_count&limit=25`,
            accessToken
          );

          for (const comment of commentsResponse.data || []) {
            if (!comment.id || !comment.text) continue;
            liveCommentIds.push(comment.id);

            const publishedAt = comment.timestamp
              ? new Date(comment.timestamp)
              : new Date();

            const authorName = comment.username || 'Instagram User';

            const conversation = await prisma.inboxConversation.upsert({
              where: {
                socialAccountId_externalThreadId: {
                  socialAccountId: account.id,
                  externalThreadId: comment.id,
                },
              },

              create: {
                socialAccountId: account.id,
                videoId: upsertedPost.id,
                externalThreadId: comment.id,
                platform: 'INSTAGRAM',
                authorName,
                authorChannelId: comment.username || null,
                lastMessageText: comment.text,
                lastMessageAt: publishedAt,
                status: 'UNREAD',
                unreadCount: 1,
              },

              update: {
                authorName,
                lastMessageText: comment.text,
                lastMessageAt: publishedAt,
              },
            });

            const existingComment = await prisma.inboxMessage.findUnique({
              where: {
                conversationId_externalId: {
                  conversationId: conversation.id,
                  externalId: comment.id,
                },
              },
              select: { id: true },
            });

            await prisma.inboxMessage.upsert({
              where: {
                conversationId_externalId: {
                  conversationId: conversation.id,
                  externalId: comment.id,
                },
              },

              create: {
                conversationId: conversation.id,
                externalId: comment.id,
                authorName,
                isFromOwner: false,
                text: comment.text,
                likeCount: Number(comment.like_count || 0),
                publishedAt,
              },

              update: {
                text: comment.text,
                likeCount: Number(comment.like_count || 0),
              },
            });

            if (comment.text) {
              await processMetaCommentEvent({
                platform: 'INSTAGRAM',
                accountExternalId: account.externalId,
                commentId: comment.id,
                postId: upsertedPost.externalId,
                commentText: comment.text,
                commenterName: authorName,
                publishedAt,
              }).catch((err) => {
                console.warn('[InstagramSync] Comment-to-DM error:', (err as Error).message);
              });
            }
            await processAutomaticReply({
              conversationId: conversation.id,
              workspaceId: account.workspaceId,
              socialAccountId: account.id,
              platform: 'INSTAGRAM',
              authorName,
              text: comment.text,
              videoTitle: media.caption,
            });

            commentsSynced++;
          }
        } catch (commentErr) {
          console.warn(
            `Instagram comments skipped for media ${media.id}:`,
            (commentErr as Error).message
          );
        }
      }
      // Reconcile deleted/unavailable posts and their conversations only after successful API retrieval
      await prisma.socialVideo.deleteMany({
        where: {
          socialAccountId: account.id,
          ...(liveMediaIds.length > 0 ? { externalId: { notIn: liveMediaIds } } : {}),
        },
      });
      await prisma.inboxConversation.deleteMany({
        where: {
          socialAccountId: account.id,
          ...(liveCommentIds.length > 0 ? { externalThreadId: { notIn: liveCommentIds } } : {}),
        },
      });
    } catch (postErr) {
      note = `Profile synced. Reading media/comments skipped (${(postErr as Error).message}).`;
    }

    await prisma.syncJob.update({
      where: { id: syncJob.id },
      data: {
        status: 'SUCCESS',
        itemsSynced: postsSynced + commentsSynced,
        completedAt: new Date(),
      },
    });

    return {
      postsSynced,
      commentsSynced,
      ...(note ? { note } : {}),
    };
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

export interface ScheduledInstagramReel {
  id: string;
  cloudinaryUrl: string;
  coverUrl?: string;
  caption?: string;
  scheduledAt: string;
  status: 'SCHEDULED' | 'PUBLISHING' | 'PUBLISHED' | 'FAILED';
  socialAccountId?: string;
  shareToFeed?: boolean;
  draftId?: string;
  crossPostFacebookAccountId?: string;
  facebookCaption?: string;
  facebookTitle?: string;
  creationId?: string;
  mediaId?: string;
  permalink?: string;
  facebookPostId?: string;
  facebookUrl?: string;
  facebookError?: string;
  error?: string;
  createdAt: string;
  publishedAt?: string;
}

const SCHEDULED_REELS_FILE = path.resolve(
  process.cwd(),
  'uploads',
  'scheduled-reels.json'
);

function readScheduledReels(): ScheduledInstagramReel[] {
  try {
    if (!fs.existsSync(SCHEDULED_REELS_FILE)) {
      return [];
    }
    const raw = fs.readFileSync(SCHEDULED_REELS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeScheduledReels(items: ScheduledInstagramReel[]): void {
  fs.mkdirSync(path.dirname(SCHEDULED_REELS_FILE), { recursive: true });
  fs.writeFileSync(SCHEDULED_REELS_FILE, JSON.stringify(items, null, 2), 'utf8');
}

export function listScheduledInstagramReels(): ScheduledInstagramReel[] {
  return readScheduledReels().sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function cancelScheduledInstagramReel(id: string): boolean {
  const items = readScheduledReels();
  const target = items.find((item) => item.id === id);
  if (!target || target.status !== 'SCHEDULED') {
    return false;
  }
  writeScheduledReels(items.filter((item) => item.id !== id));
  return true;
}

export async function scheduleInstagramReel(params: {
  videoUrl?: string;
  videoDataUri?: string;
  caption?: string;
  scheduledAt: string;
  socialAccountId?: string;
  coverUrl?: string;
  coverDataUri?: string;
  shareToFeed?: boolean;
  draftId?: string;
  crossPostFacebookAccountId?: string;
  facebookCaption?: string;
  facebookTitle?: string;
}): Promise<ScheduledInstagramReel> {
  const scheduledDate = new Date(params.scheduledAt);
  if (Number.isNaN(scheduledDate.getTime())) {
    throw new Error('Invalid scheduled date/time');
  }

  let publicVideoUrl = params.videoUrl?.trim();
  if (!publicVideoUrl) {
    if (!params.videoDataUri) {
      throw new Error('Either videoUrl or videoDataUri is required');
    }
    publicVideoUrl = await uploadVideoToCloudinary(params.videoDataUri);
  }

  let publicCoverUrl = params.coverUrl?.trim();
  if (!publicCoverUrl && params.coverDataUri) {
    publicCoverUrl = await uploadImageToCloudinary(params.coverDataUri);
  }

  const job: ScheduledInstagramReel = {
    id: crypto.randomUUID(),
    cloudinaryUrl: publicVideoUrl,
    ...(publicCoverUrl ? { coverUrl: publicCoverUrl } : {}),
    caption: params.caption?.trim() || undefined,
    scheduledAt: scheduledDate.toISOString(),
    status: 'SCHEDULED',
    socialAccountId: params.socialAccountId,
    shareToFeed: params.shareToFeed,
    draftId: params.draftId,
    crossPostFacebookAccountId: params.crossPostFacebookAccountId,
    facebookCaption: params.facebookCaption?.trim() || undefined,
    facebookTitle: params.facebookTitle?.trim() || undefined,
    createdAt: new Date().toISOString(),
  };

  const items = readScheduledReels();
  items.push(job);
  writeScheduledReels(items);

  return job;
}

let schedulerRunning = false;

export async function processDueScheduledReels(): Promise<void> {
  if (schedulerRunning) return;
  schedulerRunning = true;
  try {
    const now = Date.now();
    const items = readScheduledReels();
    const dueIds = items
      .filter(
        (item) =>
          item.status === 'SCHEDULED' &&
          new Date(item.scheduledAt).getTime() <= now
      )
      .map((item) => item.id);

    for (const id of dueIds) {
      const current = readScheduledReels();
      const idx = current.findIndex((item) => item.id === id);
      if (idx === -1 || current[idx].status !== 'SCHEDULED') continue;

      current[idx].status = 'PUBLISHING';
      writeScheduledReels(current);

      try {
        const res = await publishInstagramReel({
          videoUrl: current[idx].cloudinaryUrl,
          coverUrl: current[idx].coverUrl,
          caption: current[idx].caption,
          socialAccountId: current[idx].socialAccountId,
          shareToFeed: current[idx].shareToFeed,
        });

        let facebookPostId: string | undefined;
        let facebookUrl: string | undefined;
        let facebookError: string | undefined;
        if (current[idx].crossPostFacebookAccountId) {
          try {
            const fb = await publishFacebookVideo({
              socialAccountId: current[idx].crossPostFacebookAccountId!,
              videoUrl: current[idx].cloudinaryUrl,
              title: current[idx].facebookTitle,
              description:
                current[idx].facebookCaption || current[idx].caption,
            });
            facebookPostId = fb.id;
            facebookUrl = fb.url;
          } catch (fbErr) {
            facebookError = (fbErr as Error).message;
          }
        }

        const updated = readScheduledReels();
        const uIdx = updated.findIndex((item) => item.id === id);
        if (uIdx !== -1) {
          updated[uIdx].status = 'PUBLISHED';
          updated[uIdx].creationId = res.creationId;
          updated[uIdx].mediaId = res.mediaId;
          updated[uIdx].permalink = res.permalink;
          updated[uIdx].facebookPostId = facebookPostId;
          updated[uIdx].facebookUrl = facebookUrl;
          updated[uIdx].facebookError = facebookError;
          updated[uIdx].publishedAt = new Date().toISOString();
          writeScheduledReels(updated);
        }

        if (current[idx].draftId) {
          await prisma.instagramDraft
            .updateMany({
              where: { id: current[idx].draftId },
              data: {
                status: 'Published',
                result: {
                  url: res.permalink,
                  mediaId: res.mediaId,
                  cloudinaryUrl: res.cloudinaryUrl,
                  coverStatus: res.coverUrl ? 'Applied' : 'Skipped',
                  facebookUrl: facebookUrl || null,
                  facebookPostId: facebookPostId || null,
                  facebookError: facebookError || null,
                },
              },
            })
            .catch(() => { });

          try {
            const linkedDraft = await prisma.contentDraft.findUnique({
              where: { id: current[idx].draftId },
              select: { id: true, body: true },
            });
            if (linkedDraft?.body) {
              const parsed = JSON.parse(linkedDraft.body) as Record<string, unknown>;
              const prevResults = (parsed.results && typeof parsed.results === 'object' ? parsed.results : {}) as Record<string, Record<string, unknown>>;
              const prevIg = prevResults.instagram || {};
              const nextResults = {
                ...prevResults,
                instagram: {
                  ...prevIg,
                  status: 'success',
                  url: res.permalink,
                  externalId: res.mediaId,
                  publishedAt: new Date().toISOString(),
                },
              };
              const allDone = Object.values(nextResults).every((r) => r?.status === 'success');
              await prisma.contentDraft.update({
                where: { id: linkedDraft.id },
                data: {
                  body: JSON.stringify({ ...parsed, results: nextResults }),
                  ...(allDone ? { status: 'PUBLISHED' } : {}),
                },
              });
            }
          } catch {
            // Keep scheduled job completion intact even if ContentDraft update fails
          }
        }
      } catch (err) {
        const updated = readScheduledReels();
        const uIdx = updated.findIndex((item) => item.id === id);
        if (uIdx !== -1) {
          updated[uIdx].status = 'FAILED';
          updated[uIdx].error = (err as Error).message;
          writeScheduledReels(updated);
        }
        if (current[idx].draftId) {
          await prisma.instagramDraft
            .updateMany({
              where: { id: current[idx].draftId },
              data: { status: 'Failed' },
            })
            .catch(() => { });
        }
      }
    }
  } finally {
    schedulerRunning = false;
  }
}

export function startInstagramReelScheduler(): void {
  void processDueScheduledReels();
  setInterval(() => {
    void processDueScheduledReels();
  }, 15000);
}

/**
 * Replies to an Instagram comment via the Graph API.
 */
export async function replyToInstagramComment(
  socialAccountId: string,
  commentId: string,
  message: string
): Promise<{ id: string }> {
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
      'No Instagram access token is available for this account. Reconnect or configure INSTAGRAM_ACCESS_TOKEN in backend/.env.'
    );
  }

  const res = await instagramFetch<{ id?: string }>(
    `/${commentId}/replies`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    }
  );

  return { id: res.id || `ig-comment-${Date.now()}` };
}

export interface InstagramLiveMediaItem {
  id: string;
  caption: string;
  mediaType: string;
  mediaProductType?: string;
  mediaUrl?: string;
  thumbnailUrl?: string;
  permalink: string;
  timestamp: string;
  likeCount: number;
  commentsCount: number;
  viewCount: number;
  reach?: number;
  saved?: number;
  shares?: number;
}

export async function listInstagramMediaWithStats(
  socialAccountId?: string
): Promise<InstagramLiveMediaItem[]> {
  const { accountId, accessToken } = await resolveInstagramCredentials(
    socialAccountId
  );
  const mediaRes = await instagramFetch<{
    data?: Array<InstagramMedia & { media_product_type?: string }>;
  }>(
    `/${accountId}/media?fields=id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count&limit=20`,
    accessToken
  );

  const items = mediaRes.data || [];
  return Promise.all(
    items.map(async (m) => {
      let viewCount = 0;
      let reach: number | undefined;
      let saved: number | undefined;
      let shares: number | undefined;

      if (m.media_type === 'VIDEO' || m.media_product_type === 'REELS') {
        try {
          const insights = await instagramFetch<{
            data?: Array<{ name?: string; values?: Array<{ value?: number }> }>;
          }>(
            `/${m.id}/insights?metric=views,reach,saved,shares`,
            accessToken
          );
          for (const metric of insights.data || []) {
            const val = Number(metric.values?.[0]?.value ?? 0);
            if (metric.name === 'views' || metric.name === 'plays') viewCount = val;
            if (metric.name === 'reach') reach = val;
            if (metric.name === 'saved') saved = val;
            if (metric.name === 'shares') shares = val;
          }
        } catch {
          // insights permission may not be enabled on token; fallback gracefully
        }
      }

      return {
        id: m.id,
        caption: m.caption || '',
        mediaType: m.media_type || 'VIDEO',
        mediaProductType: m.media_product_type,
        mediaUrl: m.media_url,
        thumbnailUrl: m.thumbnail_url || m.media_url,
        permalink: m.permalink || `https://www.instagram.com/p/${m.id}/`,
        timestamp: m.timestamp || new Date().toISOString(),
        likeCount: Number(m.like_count || 0),
        commentsCount: Number(m.comments_count || 0),
        viewCount,
        reach,
        saved,
        shares,
      };
    })
  );
}

export async function listInstagramMediaComments(
  mediaId: string,
  socialAccountId?: string
): Promise<
  Array<{
    id: string;
    text: string;
    timestamp: string;
    username: string;
    likeCount: number;
    replies: Array<{
      id: string;
      text: string;
      timestamp: string;
      username: string;
      likeCount: number;
    }>;
  }>
> {
  const { accessToken } = await resolveInstagramCredentials(socialAccountId);
  const res = await instagramFetch<{
    data?: Array<
      InstagramComment & {
        replies?: { data?: InstagramComment[] };
      }
    >;
  }>(
    `/${mediaId}/comments?fields=id,text,timestamp,username,like_count,replies{id,text,timestamp,username,like_count}&limit=50`,
    accessToken
  );

  return (res.data || []).map((c) => ({
    id: c.id,
    text: c.text || '',
    timestamp: c.timestamp || new Date().toISOString(),
    username: c.username || 'instagram_user',
    likeCount: Number(c.like_count || 0),
    replies: (c.replies?.data || []).map((r) => ({
      id: r.id,
      text: r.text || '',
      timestamp: r.timestamp || new Date().toISOString(),
      username: r.username || 'instagram_user',
      likeCount: Number(r.like_count || 0),
    })),
  }));
}

export async function postInstagramComment(
  mediaId: string,
  message: string,
  socialAccountId?: string
): Promise<{ id: string }> {
  const { accessToken } = await resolveInstagramCredentials(socialAccountId);
  const res = await instagramFetch<{ id?: string }>(
    `/${mediaId}/comments`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    }
  );
  return { id: res.id || `ig-comment-${Date.now()}` };
}

export async function replyToInstagramCommentByAccount(
  commentId: string,
  message: string,
  socialAccountId?: string
): Promise<{ id: string }> {
  const { accessToken } = await resolveInstagramCredentials(socialAccountId);
  const res = await instagramFetch<{ id?: string }>(
    `/${commentId}/replies`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    }
  );
  return { id: res.id || `ig-reply-${Date.now()}` };
}

export async function searchInstagramHashtagReels(
  hashtag: string,
  mode: 'top' | 'recent',
  socialAccountId?: string
) {
  const { accountId, accessToken } = await resolveInstagramCredentials(
    socialAccountId
  );
  const cleanTag = hashtag.replace(/^#/, '').trim();
  const searchRes = await instagramFetch<{ data?: Array<{ id: string }> }>(
    `/ig_hashtag_search?user_id=${encodeURIComponent(accountId)}&q=${encodeURIComponent(cleanTag)}`,
    accessToken
  );
  const hashtagId = searchRes.data?.[0]?.id;
  if (!hashtagId) return [];

  const endpoint = mode === 'recent' ? 'recent_media' : 'top_media';
  const mediaRes = await instagramFetch<{
    data?: Array<InstagramMedia & { media_product_type?: string }>;
  }>(
    `/${hashtagId}/${endpoint}?user_id=${encodeURIComponent(accountId)}&fields=id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count&limit=25`,
    accessToken
  );

  return (mediaRes.data || []).map((item) => ({
    id: item.id,
    media_type: item.media_type || 'VIDEO',
    permalink: item.permalink || `https://www.instagram.com/p/${item.id}/`,
    caption: item.caption || '',
    like_count: Number(item.like_count || 0),
    comments_count: Number(item.comments_count || 0),
    view_count: 0,
    thumbnail_url: item.thumbnail_url || item.media_url || '',
    video_url: item.media_type === 'VIDEO' ? item.media_url || '' : '',
    owner_username: '',
    timestamp: item.timestamp || new Date().toISOString(),
  }));
}

let igCommentPollingTimer: NodeJS.Timeout | null = null;
let igCommentPollingRunning = false;

export function startInstagramCommentPollingScheduler(): void {
  if (igCommentPollingTimer) return;
  const intervalMs = Math.max(60_000, Number(process.env.IG_COMMENT_POLL_MS) || 120_000);
  console.info(`[IG-POLL] Scheduler started (interval=${Math.round(intervalMs / 1000)}s)`);

  const runPoll = async () => {
    if (igCommentPollingRunning) return;
    igCommentPollingRunning = true;
    try {
      const accounts = await prisma.socialAccount.findMany({
        where: {
          platform: 'INSTAGRAM',
          status: 'ACTIVE',
          connectionType: 'OAUTH_AUTHORIZED',
        },
        select: { id: true, name: true, externalId: true },
        take: 20,
      });
      console.info(`[IG-ACCOUNT] Eligible accounts: ${accounts.length}`);
      for (const acc of accounts) {
        try {
          const res = await syncInstagramAccount(acc.id);
          console.info(`[IG-COMMENTS] Synced ${acc.name} (${acc.externalId}):`, res);
        } catch (accErr) {
          console.warn(`[IG-POLL] Account ${acc.id} failed:`, (accErr as Error).message);
        }
      }
    } catch (err) {
      console.warn('[IG-POLL] tick error:', (err as Error).message);
    } finally {
      igCommentPollingRunning = false;
    }
  };

  setTimeout(() => void runPoll(), 5_000);
  igCommentPollingTimer = setInterval(() => void runPoll(), intervalMs);
}
