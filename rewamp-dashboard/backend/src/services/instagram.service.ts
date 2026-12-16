import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { prisma } from '../utils/prisma.js';
import { processAutomaticReply } from './automatic-reply.service.js';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';

const IG_GRAPH_VERSION = 'v21.0';
const IG_GRAPH_BASE = `https://graph.facebook.com/${IG_GRAPH_VERSION}`;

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
  const url = pathOrUrl.startsWith('http')
    ? new URL(pathOrUrl)
    : new URL(
        `${IG_GRAPH_BASE}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`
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
  formData.append('file', videoDataUri);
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

async function waitForContainerReady(
  creationId: string,
  accessToken: string
): Promise<void> {
  const maxAttempts = 20;

  for (let i = 0; i < maxAttempts; i++) {
    const statusRes = await fetch(
      `https://graph.facebook.com/v21.0/${creationId}?fields=status_code&access_token=${encodeURIComponent(accessToken)}`
    );

    const statusJson = (await statusRes.json()) as {
      status_code?: string;
      error?: { message?: string };
    };

    if (statusJson.error) {
      throw new Error(
        statusJson.error.message ||
          'Failed to check Instagram container status'
      );
    }

    if (statusJson.status_code === 'FINISHED') {
      return;
    }

    if (statusJson.status_code === 'ERROR') {
      throw new Error('Instagram failed to process the video container');
    }

    await new Promise((resolve) => setTimeout(resolve, 3000));
  }

  throw new Error('Timed out waiting for Instagram to process the Reel');
}

export async function publishInstagramReel(params: {
  videoUrl?: string;
  videoDataUri?: string;
  caption?: string;
}): Promise<{ cloudinaryUrl: string; creationId: string; mediaId: string }> {
  const { accountId, accessToken } = getInstagramConfig();

  let publicVideoUrl = params.videoUrl?.trim();

  if (!publicVideoUrl) {
    if (!params.videoDataUri) {
      throw new Error('Either videoUrl or videoDataUri is required');
    }

    publicVideoUrl = await uploadVideoToCloudinary(params.videoDataUri);
  }

  // Step 1: Create IG Reel media container
  const createUrl = new URL(
    `https://graph.facebook.com/v21.0/${accountId}/media`
  );

  createUrl.searchParams.set('media_type', 'REELS');
  createUrl.searchParams.set('video_url', publicVideoUrl);

  if (params.caption) {
    createUrl.searchParams.set('caption', params.caption);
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
    `https://graph.facebook.com/v21.0/${accountId}/media_publish`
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

  return {
    cloudinaryUrl: publicVideoUrl,
    creationId: createJson.id,
    mediaId: publishJson.id,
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

    try {
      const mediaResponse = await instagramFetch<{
        data?: InstagramMedia[];
      }>(
        `/${account.externalId}/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count&limit=25`,
        accessToken
      );

      for (const media of mediaResponse.data || []) {
        if (!media.id) continue;

        const bodyText = media.caption || 'Instagram Post';
        const title =
          bodyText.length > 90
            ? `${bodyText.slice(0, 87)}...`
            : bodyText;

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
  caption?: string;
  scheduledAt: string;
  status: 'SCHEDULED' | 'PUBLISHING' | 'PUBLISHED' | 'FAILED';
  creationId?: string;
  mediaId?: string;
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

  const job: ScheduledInstagramReel = {
    id: crypto.randomUUID(),
    cloudinaryUrl: publicVideoUrl,
    caption: params.caption?.trim() || undefined,
    scheduledAt: scheduledDate.toISOString(),
    status: 'SCHEDULED',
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
          caption: current[idx].caption,
        });
        const updated = readScheduledReels();
        const uIdx = updated.findIndex((item) => item.id === id);
        if (uIdx !== -1) {
          updated[uIdx].status = 'PUBLISHED';
          updated[uIdx].creationId = res.creationId;
          updated[uIdx].mediaId = res.mediaId;
          updated[uIdx].publishedAt = new Date().toISOString();
          writeScheduledReels(updated);
        }
      } catch (err) {
        const updated = readScheduledReels();
        const uIdx = updated.findIndex((item) => item.id === id);
        if (uIdx !== -1) {
          updated[uIdx].status = 'FAILED';
          updated[uIdx].error = (err as Error).message;
          writeScheduledReels(updated);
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
