import { google, youtube_v3 } from 'googleapis';
import { prisma } from '../utils/prisma.js';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';
import { syncYouTubeAccount } from './youtube.service.js';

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
