import crypto from 'node:crypto';
import { prisma } from '../utils/prisma.js';
import { encryptSecret } from '../utils/crypto.js';
import { syncFacebookAccount } from './facebook.service.js';
import { syncInstagramAccount } from './instagram.service.js';

export const META_GRAPH_VERSION = process.env.META_API_VERSION?.trim() || 'v27.0';
const META_GRAPH_BASE = `https://graph.facebook.com/${META_GRAPH_VERSION}`;
const META_LOGIN_BASE = `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`;

type MetaErrorPayload = {
  message?: string;
  type?: string;
  code?: number;
  error_subcode?: number;
  fbtrace_id?: string;
};

function formatMetaError(err: MetaErrorPayload | undefined, fallback: string): string {
  if (!err?.message) return fallback;
  const parts = [err.message];
  if (typeof err.code === 'number') parts.push(`code=${err.code}`);
  if (typeof err.error_subcode === 'number') parts.push(`subcode=${err.error_subcode}`);
  return parts.join(' | ');
}

export function resolvePublicBackendUrl(): string | null {
  const explicit = process.env.PUBLIC_BACKEND_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  const sampleRedirect = process.env.IG_REDIRECT_URI?.trim() || process.env.FB_REDIRECT_URI?.trim();
  if (sampleRedirect) {
    try {
      return new URL(sampleRedirect).origin;
    } catch {
      return null;
    }
  }
  return null;
}

type MetaPage = { id: string; name: string; access_token?: string };
type MetaInstagramAccount = { id: string; username?: string };

function config(kind: 'facebook' | 'instagram', redirectUriOverride?: string) {
  const appId = process.env.META_APP_ID?.trim();
  const appSecret = process.env.META_APP_SECRET?.trim();
  const configId = (kind === 'facebook' ? process.env.META_CONFIG_ID : process.env.META_IG_CONFIG_ID)?.trim();
  const publicBase = resolvePublicBackendUrl();
  const defaultPath = kind === 'facebook' ? '/auth/facebook/callback' : '/auth/instagram/callback';
  const envRedirect = (kind === 'facebook' ? process.env.FB_REDIRECT_URI : process.env.IG_REDIRECT_URI)?.trim();
  const redirectUri = redirectUriOverride?.trim() || envRedirect || (publicBase ? `${publicBase}${defaultPath}` : '');
  if (!appId || !appSecret || !configId || !redirectUri) throw new Error(`Meta ${kind} OAuth is not configured.`);
  return { appId, appSecret, configId, redirectUri };
}

export function getMetaAuthorizationUrl(kind: 'facebook' | 'instagram', state: string, redirectUriOverride?: string): string {
  const { appId, configId, redirectUri } = config(kind, redirectUriOverride);
  const params = new URLSearchParams({
    client_id: appId,
    config_id: configId,
    redirect_uri: redirectUri,
    response_type: 'code',
    override_default_response_type: 'true',
    state,
  });
  return `${META_LOGIN_BASE}?${params.toString()}`;
}

async function metaGet<T>(path: string, accessToken: string): Promise<T> {
  const url = path.startsWith('http') ? new URL(path) : new URL(`${META_GRAPH_BASE}${path}`);
  if (!url.searchParams.has('access_token')) url.searchParams.set('access_token', accessToken);
  const response = await fetch(url);
  const data = await response.json().catch(() => ({})) as T & { error?: MetaErrorPayload };
  if (!response.ok || data.error) throw new Error(formatMetaError(data.error, `Meta Graph request failed (${response.status})`));
  return data;
}

async function fetchAll<T>(path: string, accessToken: string): Promise<T[]> {
  const result: T[] = [];
  let next: string | undefined = path;
  while (next) {
    const page: { data?: T[]; paging?: { next?: string } } = await metaGet<{ data?: T[]; paging?: { next?: string } }>(next, accessToken);
    result.push(...(page.data || []));
    next = page.paging?.next;
  }
  return result;
}

async function exchangeCode(code: string, kind: 'facebook' | 'instagram', redirectUriOverride?: string) {
  const { appId, appSecret, redirectUri } = config(kind, redirectUriOverride);
  const tokenUrl = new URL(`${META_GRAPH_BASE}/oauth/access_token`);
  tokenUrl.searchParams.set('client_id', appId);
  tokenUrl.searchParams.set('client_secret', appSecret);
  tokenUrl.searchParams.set('redirect_uri', redirectUri);
  tokenUrl.searchParams.set('code', code);
  const response = await fetch(tokenUrl);
  const data = await response.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error?: MetaErrorPayload };
  if (!response.ok || !data.access_token) throw new Error(formatMetaError(data.error, 'Meta authorization code exchange failed.'));
  return data;
}

async function exchangeLongLivedUserToken(shortLivedToken: string) {
  const { appId, appSecret } = config('facebook');
  const url = new URL(`${META_GRAPH_BASE}/oauth/access_token`);
  url.searchParams.set('grant_type', 'fb_exchange_token');
  url.searchParams.set('client_id', appId);
  url.searchParams.set('client_secret', appSecret);
  url.searchParams.set('fb_exchange_token', shortLivedToken);
  const response = await fetch(url);
  const data = await response.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error?: { message?: string } };
  if (!response.ok || !data.access_token) throw new Error(data.error?.message || 'Meta long-lived token exchange failed.');
  return data;
}

export async function connectFacebookWithCode(code: string, userId: string, workspaceId: string, redirectUriOverride?: string) {
  const shortToken = await exchangeCode(code, 'facebook', redirectUriOverride);
  const longToken = await exchangeLongLivedUserToken(shortToken.access_token!);
  const pages = await fetchAll<MetaPage>('/me/accounts?fields=id,name,access_token', longToken.access_token!);
  if (!pages.length) throw new Error('No Facebook Pages were shared with this app.');

  const accounts = [];
  for (const page of pages) {
    if (!page.access_token) continue;
    const account = await prisma.socialAccount.upsert({
      where: { workspaceId_platform_externalId: { workspaceId, platform: 'FACEBOOK', externalId: page.id } },
      create: { workspaceId, userId, platform: 'FACEBOOK', connectionType: 'OAUTH_AUTHORIZED', externalId: page.id, name: page.name, handle: `fb:${page.id}`, status: 'ACTIVE', followerCount: 0, accessTokenEncrypted: encryptSecret(page.access_token), scopes: ['pages_show_list', 'pages_read_engagement', 'business_management'], accountType: 'PAGE', metadata: { oauthProvider: 'meta', tokenKind: 'page' } },
      update: { userId, name: page.name, status: 'ACTIVE', accessTokenEncrypted: encryptSecret(page.access_token), scopes: ['pages_show_list', 'pages_read_engagement', 'business_management'], accountType: 'PAGE', metadata: { oauthProvider: 'meta', tokenKind: 'page' } },
    });
    await syncFacebookAccount(account.id).catch(() => undefined);
    accounts.push(account);
  }
  if (!accounts.length) throw new Error('Meta returned no usable Facebook Page access tokens.');
  return accounts;
}

export async function connectInstagramWithUnifiedLogin(code: string, userId: string, workspaceId: string, redirectUriOverride?: string) {
  const token = await exchangeCode(code, 'instagram', redirectUriOverride);
  let accessToken = token.access_token!;
  let expiresIn = token.expires_in;
  let clientBusinessId: string | null = null;
  const business: { client_business_id?: string } = {};
  try {
    const businessData = await metaGet<{ client_business_id?: string }>('/me?fields=client_business_id', accessToken);
    business.client_business_id = businessData.client_business_id;
    clientBusinessId = businessData.client_business_id || null;
  } catch {
    // Optional metadata; account discovery below remains authoritative.
  }

  let instagramAccounts: MetaInstagramAccount[] = [];
  let tokenKind = 'business-integration-system-user';

  // 1. Try Business Integration System User endpoint (/me/assigned_instagram_accounts)
  try {
    const assignedAccounts = await fetchAll<{ id: string }>('/me/assigned_instagram_accounts', accessToken);
    if (assignedAccounts.length > 0) {
      instagramAccounts = await Promise.all(
        assignedAccounts
          .filter((item) => item.id)
          .map(async (item) => {
            try {
              return await metaGet<MetaInstagramAccount>(`/${item.id}?fields=id,username`, accessToken);
            } catch {
              return { id: item.id };
            }
          })
      );
    }
  } catch {
    // Fall through to Facebook Page-linked Instagram Business Account discovery
  }

  // 2. Fallback: User Access Token -> /me/accounts?fields=instagram_business_account{id,username}
  if (!instagramAccounts.length) {
    try {
      const longToken = await exchangeLongLivedUserToken(accessToken).catch(() => null);
      if (longToken?.access_token) {
        accessToken = longToken.access_token;
        expiresIn = longToken.expires_in ?? expiresIn;
      }
      const pages = await fetchAll<MetaPage & { instagram_business_account?: MetaInstagramAccount }>(
        '/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}',
        accessToken
      );
      const seen = new Set<string>();
      for (const page of pages) {
        const ig = page.instagram_business_account;
        if (ig?.id && !seen.has(ig.id)) {
          seen.add(ig.id);
          instagramAccounts.push(ig);
        }
      }
      if (instagramAccounts.length > 0) {
        tokenKind = 'user-page-linked';
      }
    } catch (pageErr) {
      console.warn('[MetaOAuth] Page-linked Instagram discovery failed:', (pageErr as Error).message);
    }
  }

  if (!instagramAccounts.length) {
    throw new Error('No Instagram professional account was shared with this app. Ensure your Instagram Professional account is linked to a Facebook Page and selected in Edit settings.');
  }

  const tokenExpiresAt = expiresIn ? new Date(Date.now() + expiresIn * 1000) : null;
  const igScopes = [
    'instagram_basic',
    'instagram_content_publish',
    'instagram_manage_comments',
    'instagram_manage_insights',
    'instagram_manage_messages',
    'pages_show_list',
    'pages_read_engagement',
    'business_management',
  ];
  const accounts = [];
  for (const instagram of instagramAccounts) {
    const account = await prisma.socialAccount.upsert({
      where: { workspaceId_platform_externalId: { workspaceId, platform: 'INSTAGRAM', externalId: instagram.id } },
      create: { workspaceId, userId, platform: 'INSTAGRAM', connectionType: 'OAUTH_AUTHORIZED', externalId: instagram.id, name: instagram.username ? `@${instagram.username}` : 'Instagram professional account', handle: instagram.username ? `@${instagram.username}` : `ig:${instagram.id}`, status: 'ACTIVE', followerCount: 0, accessTokenEncrypted: encryptSecret(accessToken), tokenExpiresAt, scopes: igScopes, accountType: 'PROFESSIONAL', metadata: { oauthProvider: 'meta-unified-login', tokenKind, clientBusinessId: business.client_business_id || null } },
      update: { userId, name: instagram.username ? `@${instagram.username}` : 'Instagram professional account', handle: instagram.username ? `@${instagram.username}` : `ig:${instagram.id}`, status: 'ACTIVE', accessTokenEncrypted: encryptSecret(accessToken), tokenExpiresAt, scopes: igScopes, accountType: 'PROFESSIONAL', metadata: { oauthProvider: 'meta-unified-login', tokenKind, clientBusinessId: business.client_business_id || null } },
    });
    await syncInstagramAccount(account.id).catch(() => undefined);
    accounts.push(account);
  }
  return accounts;
}

export function newOAuthState() { return crypto.randomBytes(32).toString('base64url'); }
