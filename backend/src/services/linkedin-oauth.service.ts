import { prisma } from '../utils/prisma.js';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';
import { fetchLinkedInProfile, syncLinkedInAccount } from './linkedin.service.js';

const LINKEDIN_AUTH_URL = 'https://www.linkedin.com/oauth/v2/authorization';
const LINKEDIN_TOKEN_URL = 'https://www.linkedin.com/oauth/v2/accessToken';
const LINKEDIN_API_BASE = 'https://api.linkedin.com';

function getLinkedInOAuthConfig() {
  const clientId = process.env.LINKEDIN_CLIENT_ID;
  const clientSecret = process.env.LINKEDIN_CLIENT_SECRET;
  const redirectUri =
    process.env.LINKEDIN_REDIRECT_URI ||
    'http://localhost:4000/api/accounts/oauth/linkedin/callback';

  if (!clientId || !clientSecret) {
    throw new Error(
      'LinkedIn OAuth 2.0 credentials (LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET) are not configured in backend .env.'
    );
  }

  return { clientId, clientSecret, redirectUri };
}

export function getLinkedInAuthUrl(state: string): string {
  const { clientId, redirectUri } = getLinkedInOAuthConfig();
  const scopes = process.env.LINKEDIN_SCOPES || 'openid profile email w_member_social';

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    scope: scopes,
  });

  return `${LINKEDIN_AUTH_URL}?${params.toString()}`;
}

export async function handleLinkedInOAuthCallback(
  code: string,
  userId: string,
  workspaceId: string
) {
  const { clientId, clientSecret, redirectUri } = getLinkedInOAuthConfig();

  const tokenRes = await fetch(LINKEDIN_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text().catch(() => '');
    throw new Error(`LinkedIn token exchange failed (${tokenRes.status}): ${errText}`);
  }

  const tokens = (await tokenRes.json()) as {
    access_token?: string;
    expires_in?: number;
    refresh_token?: string;
    scope?: string;
  };

  if (!tokens.access_token) {
    throw new Error('LinkedIn OAuth did not return an access token.');
  }

  return upsertLinkedInAccountFromToken(
    tokens.access_token,
    userId,
    workspaceId,
    tokens.refresh_token,
    tokens.expires_in
  );
}

export async function upsertLinkedInAccountFromToken(
  accessToken: string,
  userId: string,
  workspaceId: string,
  refreshToken?: string,
  expiresInSeconds?: number
) {
  const profile = await fetchLinkedInProfile(accessToken);

  const accessTokenEncrypted = encryptSecret(accessToken);
  const refreshTokenEncrypted = refreshToken ? encryptSecret(refreshToken) : null;
  const tokenExpiresAt = expiresInSeconds
    ? new Date(Date.now() + expiresInSeconds * 1000)
    : null;

  const account = await prisma.socialAccount.upsert({
    where: {
      workspaceId_platform_externalId: {
        workspaceId,
        platform: 'LINKEDIN',
        externalId: profile.externalId,
      },
    },
    create: {
      workspaceId,
      userId,
      platform: 'LINKEDIN',
      connectionType: 'OAUTH_AUTHORIZED',
      externalId: profile.externalId,
      name: profile.name,
      handle: profile.handle,
      avatarUrl: profile.avatarUrl,
      status: 'ACTIVE',
      followerCount: 0,
      accessTokenEncrypted,
      refreshTokenEncrypted,
      tokenExpiresAt,
      metadata: profile.email ? { email: profile.email } : undefined,
    },
    update: {
      connectionType: 'OAUTH_AUTHORIZED',
      name: profile.name,
      handle: profile.handle,
      avatarUrl: profile.avatarUrl,
      status: 'ACTIVE',
      accessTokenEncrypted,
      ...(refreshTokenEncrypted ? { refreshTokenEncrypted } : {}),
      ...(tokenExpiresAt ? { tokenExpiresAt } : {}),
    },
  });

  await syncLinkedInAccount(account.id).catch((err) => {
    console.warn('Initial LinkedIn sync warning:', (err as Error).message);
  });

  return account;
}

async function getLinkedInAccessToken(socialAccountId: string): Promise<{
  accessToken: string;
  externalId: string;
}> {
  const account = await prisma.socialAccount.findUnique({
    where: { id: socialAccountId },
  });

  if (!account || account.platform !== 'LINKEDIN') {
    throw new Error('LinkedIn account not found.');
  }

  if (account.connectionType !== 'OAUTH_AUTHORIZED') {
    throw new Error('LinkedIn account is not OAuth-authorized.');
  }

  const accessToken = account.accessTokenEncrypted
    ? decryptSecret(account.accessTokenEncrypted)
    : process.env.LINKEDIN_ACCESS_TOKEN;

  if (!accessToken) {
    throw new Error('LinkedIn access token is missing. Please reconnect your LinkedIn account.');
  }

  return { accessToken, externalId: account.externalId };
}

export async function publishLinkedInPost(
  socialAccountId: string,
  text: string
): Promise<{ id: string }> {
  const { accessToken, externalId } = await getLinkedInAccessToken(socialAccountId);
  const version = process.env.LINKEDIN_API_VERSION || '202405';

  const res = await fetch(`${LINKEDIN_API_BASE}/rest/posts`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0',
      'LinkedIn-Version': version,
    },
    body: JSON.stringify({
      author: `urn:li:person:${externalId}`,
      commentary: text,
      visibility: 'PUBLIC',
      distribution: {
        feedDistribution: 'MAIN_FEED',
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Failed to publish LinkedIn post (${res.status}): ${errText}`);
  }

  const postId = res.headers.get('x-restli-id') || `li-post-${Date.now()}`;
  return { id: postId };
}

export async function replyToLinkedInComment(
  socialAccountId: string,
  externalThreadId: string,
  text: string
): Promise<{ id: string }> {
  const { accessToken, externalId } = await getLinkedInAccessToken(socialAccountId);
  // externalThreadId is stored as "<postUrn>::<commentId>" or "<postUrn>"
  const [postUrn, parentCommentUrn] = externalThreadId.split('::');

  const res = await fetch(
    `${LINKEDIN_API_BASE}/v2/socialActions/${encodeURIComponent(postUrn)}/comments`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'X-Restli-Protocol-Version': '2.0.0',
      },
      body: JSON.stringify({
        actor: `urn:li:person:${externalId}`,
        message: { text },
        ...(parentCommentUrn ? { parentComment: parentCommentUrn } : {}),
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Failed to post LinkedIn reply (${res.status}): ${errText}`);
  }

  const data = (await res.json().catch(() => ({}))) as { id?: string };
  return { id: data.id || `li-comment-${Date.now()}` };
}
