import { google, youtube_v3 } from 'googleapis';
import { Readable } from 'node:stream';
import { prisma } from '../utils/prisma.js';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';
import { syncYouTubeAccount } from './youtube.service.js';
import { embedCoverFrameInVideo, normalizeYouTubeThumbnail } from './ffmpeg-media.service.js';

function getOAuth2Client() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI || 'http://localhost:4000/api/accounts/oauth/google/callback';

  if (!clientId || !clientSecret) {
    throw new Error(
      'Google OAuth 2.0 credentials (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET) are not configured in backend .env.'
    );
  }

  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

export function getGoogleAuthUrl(state: string): string {
  const oauth2Client = getOAuth2Client();
  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: [
      'https://www.googleapis.com/auth/youtube.readonly',
      'https://www.googleapis.com/auth/youtube.force-ssl',
      'https://www.googleapis.com/auth/youtube.upload',
      'https://www.googleapis.com/auth/yt-analytics.readonly',
    ],
    state,
  });
}

export async function handleGoogleOAuthCallback(
  code: string,
  userId: string,
  workspaceId: string
) {
  const oauth2Client = getOAuth2Client();
  const { tokens } = await oauth2Client.getToken(code);
  oauth2Client.setCredentials(tokens);

  const yt = google.youtube({ version: 'v3', auth: oauth2Client });
  const channelRes = await yt.channels.list({
    part: ['snippet', 'statistics', 'contentDetails'],
    mine: true,
  });

  const channel = channelRes.data.items?.[0];
  if (!channel || !channel.id) {
    throw new Error('No YouTube channel found for this Google account.');
  }

  const accessTokenEncrypted = tokens.access_token ? encryptSecret(tokens.access_token) : null;
  const refreshTokenEncrypted = tokens.refresh_token ? encryptSecret(tokens.refresh_token) : null;
  const tokenExpiresAt = tokens.expiry_date ? new Date(tokens.expiry_date) : null;

  const account = await prisma.socialAccount.upsert({
    where: {
      workspaceId_platform_externalId: {
        workspaceId,
        platform: 'YOUTUBE',
        externalId: channel.id,
      },
    },
    create: {
      workspaceId,
      userId,
      platform: 'YOUTUBE',
      connectionType: 'OAUTH_AUTHORIZED',
      externalId: channel.id,
      name: channel.snippet?.title || 'YouTube Channel',
      handle: channel.snippet?.customUrl || null,
      avatarUrl:
        channel.snippet?.thumbnails?.high?.url ||
        channel.snippet?.thumbnails?.default?.url ||
        null,
      status: 'ACTIVE',
      followerCount: Number(channel.statistics?.subscriberCount || 0),
      accessTokenEncrypted,
      refreshTokenEncrypted,
      tokenExpiresAt,
    },
    update: {
      connectionType: 'OAUTH_AUTHORIZED',
      status: 'ACTIVE',
      accessTokenEncrypted,
      ...(refreshTokenEncrypted ? { refreshTokenEncrypted } : {}),
      tokenExpiresAt,
    },
  });

  await syncYouTubeAccount(account.id).catch((err) => {
    console.warn('Initial OAuth sync warning:', (err as Error).message);
  });

  return account;
}

export async function getAuthorizedYouTubeClient(
  socialAccountId: string
): Promise<youtube_v3.Youtube> {
  const account = await prisma.socialAccount.findUnique({
    where: { id: socialAccountId },
  });

  if (!account || account.connectionType !== 'OAUTH_AUTHORIZED') {
    throw new Error('Account is not OAuth-authorized.');
  }

  const oauth2Client = getOAuth2Client();
  const accessToken = account.accessTokenEncrypted
    ? decryptSecret(account.accessTokenEncrypted)
    : undefined;
  const refreshToken = account.refreshTokenEncrypted
    ? decryptSecret(account.refreshTokenEncrypted)
    : undefined;

  oauth2Client.setCredentials({
    access_token: accessToken,
    refresh_token: refreshToken,
    expiry_date: account.tokenExpiresAt ? account.tokenExpiresAt.getTime() : undefined,
  });

  return google.youtube({ version: 'v3', auth: oauth2Client });
}

export async function refreshGoogleAccountToken(socialAccountId: string) {
  const account = await prisma.socialAccount.findUnique({ where: { id: socialAccountId } });
  if (!account || account.platform !== 'YOUTUBE' || !account.refreshTokenEncrypted) throw new Error('This YouTube account has no refresh token; reconnect it.');
  const oauth2Client = getOAuth2Client();
  oauth2Client.setCredentials({ refresh_token: decryptSecret(account.refreshTokenEncrypted) });
  const { token } = await oauth2Client.getAccessToken();
  if (!token) throw new Error('Google did not return a refreshed access token; reconnect the account.');
  return prisma.socialAccount.update({ where: { id: account.id }, data: { accessTokenEncrypted: encryptSecret(token), tokenExpiresAt: oauth2Client.credentials.expiry_date ? new Date(oauth2Client.credentials.expiry_date) : null, status: 'ACTIVE' } });
}

export async function replyToYouTubeComment(
  socialAccountId: string,
  parentCommentId: string,
  text: string
) {
  const yt = await getAuthorizedYouTubeClient(socialAccountId);
  const res = await yt.comments.insert({
    part: ['snippet'],
    requestBody: {
      snippet: {
        parentId: parentCommentId,
        textOriginal: text,
      },
    },
  });
  return res.data;
}

export async function uploadYouTubeVideo(input: { socialAccountId: string; title: string; description: string; tags: string[]; categoryId?: string; privacyStatus: 'public' | 'private' | 'unlisted'; publishAt?: string; madeForKids: boolean; notifySubscribers: boolean; mimeType: string; data: Buffer; synthetic?: boolean; thumbnail?: Buffer; embedShortCover?: boolean; signal?: AbortSignal }, client?: youtube_v3.Youtube) {
  const yt = client ?? await getAuthorizedYouTubeClient(input.socialAccountId);
  let videoPayload = input.data;
  let videoMime = input.mimeType;
  let shortCoverEmbedded = false;

  if (input.embedShortCover && input.thumbnail) {
    try {
      const embedded = await embedCoverFrameInVideo(input.data, input.thumbnail);
      if (embedded.length > 0) {
        videoPayload = embedded;
        videoMime = 'video/mp4';
        shortCoverEmbedded = true;
      }
    } catch (embedErr) {
      console.warn('Short Frame-1 cover embed skipped:', (embedErr as Error).message);
    }
  }

  const uploaded = await yt.videos.insert({
    part: ['snippet', 'status'],
    notifySubscribers: input.notifySubscribers,
    requestBody: { snippet: { title: input.title, description: input.description, tags: input.tags, categoryId: input.categoryId || '27' }, status: { privacyStatus: input.privacyStatus, publishAt: input.publishAt, containsSyntheticMedia: input.synthetic, selfDeclaredMadeForKids: input.madeForKids } },
    media: { mimeType: videoMime, body: Readable.from(videoPayload) },
  }, { signal: input.signal });
  if (!uploaded.data.id) throw new Error('YouTube accepted the upload but did not return a video ID.');
  let thumbnailStatus = shortCoverEmbedded
    ? 'Embedded into Short Frame 1 ✓'
    : 'Skipped';
  if (input.thumbnail) {
    try {
      if (input.embedShortCover) {
        await waitForYouTubeProcessing(yt, uploaded.data.id);
      }
      const jpgThumb = await normalizeYouTubeThumbnail(input.thumbnail).catch(() => input.thumbnail!);
      await yt.thumbnails.set({ videoId: uploaded.data.id, media: { mimeType: 'image/jpeg', body: Readable.from(jpgThumb) } });
      thumbnailStatus = shortCoverEmbedded ? 'Embedded into Short Frame 1 + Applied ✓' : 'Applied';
    } catch (thumbErr) {
      if (!shortCoverEmbedded) {
        const reason = (thumbErr as Error)?.message || 'Permission or eligibility error';
        thumbnailStatus = `Custom thumbnail failed (${reason}). Video uploaded; verify phone / Intermediate Features in YouTube Studio.`;
      }
    }
  }
  return { thumbnailStatus, videoId: uploaded.data.id, url: `https://www.youtube.com/watch?v=${uploaded.data.id}`, status: uploaded.data.status?.uploadStatus || 'uploaded', privacyStatus: uploaded.data.status?.privacyStatus };
}

async function waitForYouTubeProcessing(
  yt: youtube_v3.Youtube,
  videoId: string,
  maxAttempts = 10,
  delayMs = 2500
): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await yt.videos.list({
        part: ['processingDetails'],
        id: [videoId],
      });
      const status = res.data.items?.[0]?.processingDetails?.processingStatus;
      if (status === 'succeeded' || status === 'failed' || status === 'terminated') return;
    } catch {
      // continue polling
    }
    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}
