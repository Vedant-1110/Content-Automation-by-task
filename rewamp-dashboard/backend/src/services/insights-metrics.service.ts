import { google } from 'googleapis';
import { prisma } from '../utils/prisma.js';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';

export interface PlatformMetricStatus {
  accountId: string;
  accountName: string;
  platform: string;
  shares: number | null;
  subscribersGained?: number | null;
  subscribersLost?: number | null;
  netGrowth?: number | null;
  startingFollowers?: number | null;
  currentFollowers: number;
  reconnectRequired?: boolean;
  reason?: string;
}

export interface InsightsMetricsSummary {
  shares: number | null;
  sharesPartial: boolean;
  growthPercentage: number | null;
  netGrowth: number | null;
  startingFollowers: number | null;
  currentFollowers: number;
  platformStatuses: PlatformMetricStatus[];
  reconnectHints: Array<{ accountId: string; accountName: string; platform: string; reason: string }>;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const metricsCache = new Map<string, { data: InsightsMetricsSummary; expiresAt: number }>();

export function clearInsightsCache(workspaceId?: string): void {
  if (!workspaceId) {
    metricsCache.clear();
    return;
  }
  for (const key of metricsCache.keys()) {
    if (key.startsWith(`${workspaceId}:`)) {
      metricsCache.delete(key);
    }
  }
}

async function upsertDailyMetricPoint(params: {
  workspaceId: string;
  socialAccountId: string;
  metricKey: string;
  value: number;
  periodStart: Date;
  source?: string;
}): Promise<void> {
  const existing = await prisma.metricPoint.findFirst({
    where: {
      socialAccountId: params.socialAccountId,
      metricKey: params.metricKey,
      periodStart: params.periodStart,
    },
    select: { id: true },
  });
  if (existing) {
    await prisma.metricPoint.update({
      where: { id: existing.id },
      data: { value: params.value, capturedAt: new Date() },
    });
  } else {
    await prisma.metricPoint.create({
      data: {
        workspaceId: params.workspaceId,
        socialAccountId: params.socialAccountId,
        metricKey: params.metricKey,
        value: params.value,
        periodStart: params.periodStart,
        isSettled: params.periodStart <= new Date(Date.now() - 48 * 60 * 60 * 1000),
        source: params.source || 'api',
      },
    });
  }
}

async function fetchYouTubeAnalytics(
  account: {
    id: string;
    name: string;
    externalId: string;
    followerCount: number;
    accessTokenEncrypted: string | null;
    refreshTokenEncrypted: string | null;
    connectionType: string;
  },
  startDate: string,
  endDate: string
): Promise<PlatformMetricStatus> {
  if (account.connectionType !== 'OAUTH_AUTHORIZED' || !account.accessTokenEncrypted) {
    return {
      accountId: account.id,
      accountName: account.name,
      platform: 'YOUTUBE',
      shares: null,
      currentFollowers: account.followerCount,
      reconnectRequired: true,
      reason: 'Read-only tracked channel. Connect with Google OAuth to access YouTube Analytics.',
    };
  }

  try {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const redirectUri = process.env.GOOGLE_REDIRECT_URI;
    const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
    const accessToken = decryptSecret(account.accessTokenEncrypted);
    const refreshToken = account.refreshTokenEncrypted ? decryptSecret(account.refreshTokenEncrypted) : undefined;
    oauth2Client.setCredentials({ access_token: accessToken, refresh_token: refreshToken });

    const { token } = await oauth2Client.getAccessToken();
    const activeToken = token || accessToken;
    if (token && token !== accessToken) {
      await prisma.socialAccount
        .update({ where: { id: account.id }, data: { accessTokenEncrypted: encryptSecret(token) } })
        .catch(() => {});
    }

    const url = new URL('https://youtubeanalytics.googleapis.com/v2/reports');
    url.searchParams.set('ids', 'channel==MINE');
    url.searchParams.set('startDate', startDate);
    url.searchParams.set('endDate', endDate);
    url.searchParams.set('metrics', 'shares,subscribersGained,subscribersLost');

    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${activeToken}` },
      signal: AbortSignal.timeout(8000),
    });
    const json = (await res.json().catch(() => ({}))) as {
      rows?: Array<Array<number>>;
      error?: { code?: number; message?: string };
    };

    if (!res.ok) {
      const msg = json.error?.message || `YouTube Analytics API (${res.status})`;
      const isScopeError = res.status === 401 || res.status === 403;
      return {
        accountId: account.id,
        accountName: account.name,
        platform: 'YOUTUBE',
        shares: null,
        currentFollowers: account.followerCount,
        reconnectRequired: isScopeError,
        reason: isScopeError
          ? 'Missing YouTube Analytics permission (yt-analytics.readonly). Reconnect YouTube to load Shares and Subscriber Growth.'
          : msg,
      };
    }

    const row = Array.isArray(json.rows) && json.rows.length > 0 ? json.rows[0] : [0, 0, 0];
    const shares = Number(row[0] ?? 0);
    const subscribersGained = Number(row[1] ?? 0);
    const subscribersLost = Number(row[2] ?? 0);
    const netGrowth = subscribersGained - subscribersLost;

    return {
      accountId: account.id,
      accountName: account.name,
      platform: 'YOUTUBE',
      shares,
      subscribersGained,
      subscribersLost,
      netGrowth,
      startingFollowers: Math.max(0, account.followerCount - netGrowth),
      currentFollowers: account.followerCount,
    };
  } catch (err) {
    return {
      accountId: account.id,
      accountName: account.name,
      platform: 'YOUTUBE',
      shares: null,
      currentFollowers: account.followerCount,
      reason: (err as Error).message || 'Failed to query YouTube Analytics',
    };
  }
}

async function fetchInstagramMetrics(
  account: {
    id: string;
    name: string;
    externalId: string;
    followerCount: number;
    accessTokenEncrypted: string | null;
  },
  startMs: number
): Promise<PlatformMetricStatus> {
  if (!account.accessTokenEncrypted) {
    return {
      accountId: account.id,
      accountName: account.name,
      platform: 'INSTAGRAM',
      shares: null,
      currentFollowers: account.followerCount,
      reconnectRequired: true,
      reason: 'Missing Instagram access token. Reconnect Instagram.',
    };
  }
  try {
    const token = decryptSecret(account.accessTokenEncrypted);
    const profileRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(account.externalId)}?fields=followers_count&access_token=${encodeURIComponent(token)}`,
      { signal: AbortSignal.timeout(7000) }
    );
    const profileJson = (await profileRes.json().catch(() => ({}))) as {
      followers_count?: number;
      error?: { message?: string; code?: number };
    };

    let currentFollowers = account.followerCount;
    if (profileRes.ok && typeof profileJson.followers_count === 'number') {
      currentFollowers = profileJson.followers_count;
      await prisma.socialAccount
        .update({ where: { id: account.id }, data: { followerCount: currentFollowers, lastSyncedAt: new Date() } })
        .catch(() => {});
    } else if (profileJson.error?.code === 190 || profileRes.status === 401) {
      return {
        accountId: account.id,
        accountName: account.name,
        platform: 'INSTAGRAM',
        shares: null,
        currentFollowers,
        reconnectRequired: true,
        reason: 'Instagram token expired or missing insights permission. Reconnect Instagram.',
      };
    }

    const mediaRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(account.externalId)}/media?fields=id,timestamp&limit=15&access_token=${encodeURIComponent(token)}`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (!mediaRes.ok) {
      return {
        accountId: account.id,
        accountName: account.name,
        platform: 'INSTAGRAM',
        shares: null,
        currentFollowers,
        reason: 'Instagram media insights unavailable for this account.',
      };
    }

    const mediaJson = (await mediaRes.json().catch(() => ({}))) as {
      data?: Array<{ id: string; timestamp?: string }>;
    };
    const recentMedia = (mediaJson.data || []).filter((m) =>
      m.timestamp ? new Date(m.timestamp).getTime() >= startMs : true
    );

    if (recentMedia.length === 0) {
      return {
        accountId: account.id,
        accountName: account.name,
        platform: 'INSTAGRAM',
        shares: 0,
        currentFollowers,
      };
    }

    let totalShares = 0;
    let supportedCount = 0;
    await Promise.all(
      recentMedia.slice(0, 10).map(async (m) => {
        try {
          const insRes = await fetch(
            `https://graph.facebook.com/v21.0/${encodeURIComponent(m.id)}/insights?metric=shares&access_token=${encodeURIComponent(token)}`,
            { signal: AbortSignal.timeout(5000) }
          );
          if (!insRes.ok) return;
          const insJson = (await insRes.json().catch(() => ({}))) as {
            data?: Array<{ name?: string; values?: Array<{ value?: number }> }>;
          };
          const shareMetric = (insJson.data || []).find((d) => d.name === 'shares');
          if (shareMetric) {
            supportedCount += 1;
            totalShares += Number(shareMetric.values?.[0]?.value ?? 0);
          }
        } catch {
          // ignore individual media insight failure
        }
      })
    );

    return {
      accountId: account.id,
      accountName: account.name,
      platform: 'INSTAGRAM',
      shares: supportedCount > 0 ? totalShares : null,
      currentFollowers,
      ...(supportedCount === 0 ? { reason: 'Instagram shares metric not returned for recent media.' } : {}),
    };
  } catch (err) {
    return {
      accountId: account.id,
      accountName: account.name,
      platform: 'INSTAGRAM',
      shares: null,
      currentFollowers: account.followerCount,
      reason: (err as Error).message || 'Failed to fetch Instagram metrics',
    };
  }
}

async function fetchFacebookMetrics(
  account: {
    id: string;
    name: string;
    externalId: string;
    followerCount: number;
    accessTokenEncrypted: string | null;
  },
  startMs: number
): Promise<PlatformMetricStatus> {
  if (!account.accessTokenEncrypted) {
    return {
      accountId: account.id,
      accountName: account.name,
      platform: 'FACEBOOK',
      shares: null,
      currentFollowers: account.followerCount,
      reconnectRequired: true,
      reason: 'Missing Facebook access token. Reconnect Facebook.',
    };
  }
  try {
    const token = decryptSecret(account.accessTokenEncrypted);
    const pageRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(account.externalId)}?fields=followers_count,fan_count&access_token=${encodeURIComponent(token)}`,
      { signal: AbortSignal.timeout(7000) }
    );
    const pageJson = (await pageRes.json().catch(() => ({}))) as {
      followers_count?: number;
      fan_count?: number;
      error?: { message?: string; code?: number };
    };

    let currentFollowers = account.followerCount;
    if (pageRes.ok) {
      const nextCount = pageJson.followers_count ?? pageJson.fan_count;
      if (typeof nextCount === 'number') {
        currentFollowers = nextCount;
        await prisma.socialAccount
          .update({ where: { id: account.id }, data: { followerCount: currentFollowers, lastSyncedAt: new Date() } })
          .catch(() => {});
      }
    } else if (pageJson.error?.code === 190 || pageRes.status === 401) {
      return {
        accountId: account.id,
        accountName: account.name,
        platform: 'FACEBOOK',
        shares: null,
        currentFollowers,
        reconnectRequired: true,
        reason: 'Facebook Page token expired. Reconnect Facebook.',
      };
    }

    const postsRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(account.externalId)}/posts?fields=id,created_time,shares&limit=25&access_token=${encodeURIComponent(token)}`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (!postsRes.ok) {
      return {
        accountId: account.id,
        accountName: account.name,
        platform: 'FACEBOOK',
        shares: null,
        currentFollowers,
        reason: 'Facebook Page posts shares unavailable.',
      };
    }

    const postsJson = (await postsRes.json().catch(() => ({}))) as {
      data?: Array<{ id: string; created_time?: string; shares?: { count?: number } }>;
    };
    const inRangePosts = (postsJson.data || []).filter((p) =>
      p.created_time ? new Date(p.created_time).getTime() >= startMs : true
    );
    const totalShares = inRangePosts.reduce((sum, p) => sum + Number(p.shares?.count ?? 0), 0);

    return {
      accountId: account.id,
      accountName: account.name,
      platform: 'FACEBOOK',
      shares: totalShares,
      currentFollowers,
    };
  } catch (err) {
    return {
      accountId: account.id,
      accountName: account.name,
      platform: 'FACEBOOK',
      shares: null,
      currentFollowers: account.followerCount,
      reason: (err as Error).message || 'Failed to fetch Facebook metrics',
    };
  }
}

export async function getInsightsMetrics(params: {
  workspaceId: string;
  accounts: Array<{
    id: string;
    name: string;
    platform: string;
    externalId: string;
    followerCount: number;
    accessTokenEncrypted: string | null;
    refreshTokenEncrypted: string | null;
    connectionType: string;
  }>;
  days: number;
  forceRefresh?: boolean;
}): Promise<InsightsMetricsSummary> {
  const { workspaceId, accounts, days, forceRefresh = false } = params;
  const cacheKey = `${workspaceId}:${days}:${accounts.map((a) => a.id).sort().join(',')}`;
  if (!forceRefresh) {
    const cached = metricsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
  }

  const end = new Date();
  const start = new Date(end.getTime() - days * 86_400_000);
  const startDate = start.toISOString().slice(0, 10);
  const endDate = end.toISOString().slice(0, 10);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  const statuses = await Promise.all(
    accounts.map(async (acc) => {
      if (acc.platform === 'YOUTUBE') {
        return fetchYouTubeAnalytics(acc, startDate, endDate);
      }
      if (acc.platform === 'INSTAGRAM') {
        return fetchInstagramMetrics(acc, start.getTime());
      }
      if (acc.platform === 'FACEBOOK') {
        return fetchFacebookMetrics(acc, start.getTime());
      }
      return {
        accountId: acc.id,
        accountName: acc.name,
        platform: acc.platform,
        shares: null,
        currentFollowers: acc.followerCount,
      } as PlatformMetricStatus;
    })
  );

  // Store daily follower/subscriber snapshots in Neon (deduplicated per day)
  await Promise.all(
    statuses.map((s) =>
      upsertDailyMetricPoint({
        workspaceId,
        socialAccountId: s.accountId,
        metricKey: s.platform === 'YOUTUBE' ? 'subscribers' : 'followers',
        value: s.currentFollowers,
        periodStart: today,
      }).catch(() => {})
    )
  );

  // Compute historical baseline from MetricPoint for accounts without direct netGrowth
  const accountIds = accounts.map((a) => a.id);
  const historicalPoints = accountIds.length
    ? await prisma.metricPoint.findMany({
        where: {
          workspaceId,
          socialAccountId: { in: accountIds },
          metricKey: { in: ['subscribers', 'followers'] },
          periodStart: { gte: start },
        },
        orderBy: { periodStart: 'asc' },
      })
    : [];

  let totalNetGrowth = 0;
  let totalStartingFollowers = 0;
  let hasGrowthData = false;
  let currentFollowersTotal = 0;

  for (const s of statuses) {
    currentFollowersTotal += s.currentFollowers;
    if (typeof s.netGrowth === 'number' && typeof s.startingFollowers === 'number') {
      totalNetGrowth += s.netGrowth;
      totalStartingFollowers += s.startingFollowers;
      hasGrowthData = true;
    } else {
      const earliest = historicalPoints.find((p) => p.socialAccountId === s.accountId);
      if (earliest) {
        const startVal = earliest.value;
        s.startingFollowers = startVal;
        s.netGrowth = s.currentFollowers - startVal;
        totalNetGrowth += s.netGrowth;
        totalStartingFollowers += startVal;
        hasGrowthData = true;
      }
    }
  }

  const shareValues = statuses.map((s) => s.shares).filter((v): v is number => v !== null);
  const shares = shareValues.length > 0 ? shareValues.reduce((a, b) => a + b, 0) : null;
  const sharesPartial = shareValues.length > 0 && shareValues.length < statuses.length;

  const growthPercentage =
    hasGrowthData && totalStartingFollowers > 0
      ? ((currentFollowersTotal - totalStartingFollowers) / totalStartingFollowers) * 100
      : hasGrowthData && totalNetGrowth === 0
        ? 0
        : null;

  const reconnectHints = statuses
    .filter((s) => s.reconnectRequired && s.reason)
    .map((s) => ({
      accountId: s.accountId,
      accountName: s.accountName,
      platform: s.platform,
      reason: s.reason!,
    }));

  const result: InsightsMetricsSummary = {
    shares,
    sharesPartial,
    growthPercentage,
    netGrowth: hasGrowthData ? totalNetGrowth : null,
    startingFollowers: hasGrowthData ? totalStartingFollowers : null,
    currentFollowers: currentFollowersTotal,
    platformStatuses: statuses,
    reconnectHints,
  };

  metricsCache.set(cacheKey, { data: result, expiresAt: Date.now() + CACHE_TTL_MS });
  return result;
}
