import crypto from 'node:crypto';
import { prisma } from '../utils/prisma.js';
import { encryptSecret } from '../utils/crypto.js';
import { syncFacebookAccount } from './facebook.service.js';
import { syncInstagramAccount } from './instagram.service.js';

export const META_GRAPH_VERSION = 'v27.0';
const META_GRAPH_BASE = `https://graph.facebook.com/${META_GRAPH_VERSION}`;
const META_LOGIN_BASE = `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`;

type MetaPage = { id: string; name: string; access_token?: string };
type MetaInstagramAccount = { id: string; username?: string };

function config(kind: 'facebook' | 'instagram', redirectUriOverride?: string) {
  const appId = process.env.META_APP_ID?.trim();
  const appSecret = process.env.META_APP_SECRET?.trim();
  const configId = (kind === 'facebook' ? process.env.META_CONFIG_ID : process.env.META_IG_CONFIG_ID)?.trim();
  const redirectUri = (kind === 'facebook' ? process.env.FB_REDIRECT_URI : process.env.IG_REDIRECT_URI)?.trim();
  if (!appId || !appSecret || !configId || !redirectUri) throw new Error(`Meta ${kind} OAuth is not configured.`);
  return { appId, appSecret, configId, redirectUri: redirectUriOverride?.trim() || redirectUri };
}

export function getMetaAuthorizationUrl(kind: 'facebook' | 'instagram', state: string, redirectUriOverride?: string): string {
  const { appId, configId, redirectUri } = config(kind, redirectUriOverride);
  const params = new URLSearchParams({
    client_id: appId,
    config_id: configId,
    redirect_uri: redirectUri,
    response_type: 'code',
    state,
    display: 'popup',
    prompt: 'login',
    // Prevent Meta from silently reusing the previously authorized person.
    // The user can then authenticate again and choose the creator account.
    auth_type: 'reauthorize',
  });
  return `${META_LOGIN_BASE}?${params.toString()}`;
}

async function metaGet<T>(path: string, accessToken: string): Promise<T> {
  const url = path.startsWith('http') ? new URL(path) : new URL(`${META_GRAPH_BASE}${path}`);
  if (!url.searchParams.has('access_token')) url.searchParams.set('access_token', accessToken);
  const response = await fetch(url);
  const data = await response.json().catch(() => ({})) as T & { error?: { message?: string } };
  if (!response.ok || data.error) throw new Error(data.error?.message || `Meta Graph request failed (${response.status})`);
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
  tokenUrl.searchParams.set('code', code);
  tokenUrl.searchParams.set('redirect_uri', redirectUri);
  const response = await fetch(tokenUrl);
  const data = await response.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error?: { message?: string } };
  if (!response.ok || !data.access_token) throw new Error(data.error?.message || 'Meta authorization code exchange failed.');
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
  let clientBusinessId: string | null = null;
  const business: { client_business_id?: string } = {};
  try {
    const businessData = await metaGet<{ client_business_id?: string }>('/me?fields=client_business_id', token.access_token!);
    business.client_business_id = businessData.client_business_id;
    clientBusinessId = businessData.client_business_id || null;
  } catch {
    // Optional metadata; assigned account discovery remains authoritative.
  }
  const assignedAccounts = await fetchAll<{ id: string }>('/me/assigned_instagram_accounts', token.access_token!);
  const instagramAccounts = await Promise.all(assignedAccounts.filter((item) => item.id).map(async (item) => {
    try {
      return await metaGet<MetaInstagramAccount>(`/${item.id}?fields=id,username`, token.access_token!);
    } catch {
      return { id: item.id };
    }
  }));
  if (!instagramAccounts.length) throw new Error('No Instagram professional account was shared with this app.');

  const accounts = [];
  for (const instagram of instagramAccounts) {
    const account = await prisma.socialAccount.upsert({
      where: { workspaceId_platform_externalId: { workspaceId, platform: 'INSTAGRAM', externalId: instagram.id } },
      create: { workspaceId, userId, platform: 'INSTAGRAM', connectionType: 'OAUTH_AUTHORIZED', externalId: instagram.id, name: instagram.username ? `@${instagram.username}` : 'Instagram professional account', handle: instagram.username ? `@${instagram.username}` : `ig:${instagram.id}`, status: 'ACTIVE', followerCount: 0, accessTokenEncrypted: encryptSecret(token.access_token!), scopes: ['instagram_basic'], accountType: 'PROFESSIONAL', metadata: { oauthProvider: 'meta-unified-login', tokenKind: 'business-integration-system-user', clientBusinessId: business.client_business_id || null } },
      update: { userId, name: instagram.username ? `@${instagram.username}` : 'Instagram professional account', handle: instagram.username ? `@${instagram.username}` : `ig:${instagram.id}`, status: 'ACTIVE', accessTokenEncrypted: encryptSecret(token.access_token!), scopes: ['instagram_basic'], accountType: 'PROFESSIONAL', metadata: { oauthProvider: 'meta-unified-login', tokenKind: 'business-integration-system-user', clientBusinessId: business.client_business_id || null } },
    });
    await syncInstagramAccount(account.id).catch(() => undefined);
    accounts.push(account);
  }
  return accounts;
}

export function newOAuthState() { return crypto.randomBytes(32).toString('base64url'); }
