import { prisma } from '../utils/prisma.js';
import { decryptSecret } from '../utils/crypto.js';

export interface MetaInstagramTrendItem {
  id: string;
  platform: 'INSTAGRAM';
  provider: 'META_GRAPH_API';
  hashtag: string;
  hashtagId: string;
  caption: string;
  title: string;
  mediaType: string;
  likeCount: number | null;
  commentCount: number | null;
  viewCount: number | null;
  permalink: string;
  url: string;
  publishedAt: string | null;
  fetchedAt: string;
  engagementScore: number;
}

const hashtagIdCache = new Map<string, { id: string; expiresAt: number }>();
const mediaCache = new Map<string, { items: MetaInstagramTrendItem[]; expiresAt: number }>();
const rollingHashtagQuota = new Map<string, Array<{ tag: string; at: number }>>();

const META_GRAPH_VERSION = process.env.META_GRAPH_VERSION || 'v27.0';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function normalizeHashtag(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^#/, '')
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 50);
}

function trackHashtagQuota(igUserId: string, tag: string): boolean {
  const now = Date.now();
  const list = (rollingHashtagQuota.get(igUserId) || []).filter(
    (entry) => now - entry.at < SEVEN_DAYS_MS
  );
  const alreadyUsed = list.some((e) => e.tag === tag);
  if (!alreadyUsed && list.length >= 30) {
    rollingHashtagQuota.set(igUserId, list);
    return false;
  }
  if (!alreadyUsed) {
    list.push({ tag, at: now });
  }
  rollingHashtagQuota.set(igUserId, list);
  return true;
}

export async function resolveDynamicHashtags(params: {
  workspaceId: string;
  explicitQuery?: string;
  niche?: string;
}): Promise<string[]> {
  const tags: string[] = [];
  if (params.explicitQuery?.trim()) {
    for (const part of params.explicitQuery.split(/[\s,]+/)) {
      const clean = normalizeHashtag(part);
      if (clean.length >= 2) tags.push(clean);
    }
    const joined = normalizeHashtag(params.explicitQuery);
    if (joined.length >= 2 && !tags.includes(joined)) tags.unshift(joined);
  }
  if (params.niche?.trim()) {
    const clean = normalizeHashtag(params.niche);
    if (clean.length >= 2) tags.push(clean);
  }

  if (tags.length === 0) {
    const brief = await prisma.nicheBrief.findFirst({
      where: { workspaceId: params.workspaceId },
      orderBy: { updatedAt: 'desc' },
      include: { pillars: true },
    });
    if (brief?.category) {
      const c = normalizeHashtag(brief.category);
      if (c) tags.push(c);
    }
    if (brief?.pillars?.length) {
      for (const p of brief.pillars.slice(0, 3)) {
        const pn = normalizeHashtag(p.name);
        if (pn) tags.push(pn);
      }
    }
  }

  return Array.from(new Set(tags)).slice(0, 3);
}

export async function fetchMetaInstagramHashtagTrends(params: {
  workspaceId: string;
  explicitQuery?: string;
  niche?: string;
  limit?: number;
}): Promise<{
  items: MetaInstagramTrendItem[];
  hashtagsSearched: string[];
  cached: boolean;
  accountHandle?: string | null;
}> {
  const account = await prisma.socialAccount.findFirst({
    where: {
      workspaceId: params.workspaceId,
      platform: 'INSTAGRAM',
      status: 'ACTIVE',
      accessTokenEncrypted: { not: null },
    },
    orderBy: { updatedAt: 'desc' },
  });

  if (!account || !account.accessTokenEncrypted) {
    throw new Error('No active connected Instagram Professional account found.');
  }

  const token = decryptSecret(account.accessTokenEncrypted);
  const igUserId = account.externalId;
  const hashtags = await resolveDynamicHashtags({
    workspaceId: params.workspaceId,
    explicitQuery: params.explicitQuery,
    niche: params.niche,
  });

  if (hashtags.length === 0) {
    return { items: [], hashtagsSearched: [], cached: false, accountHandle: account.handle };
  }

  const cacheKey = `${igUserId}:${hashtags.join(',')}`;
  const cached = mediaCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      items: cached.items.slice(0, params.limit || 20),
      hashtagsSearched: hashtags,
      cached: true,
      accountHandle: account.handle,
    };
  }

  const allItems = new Map<string, MetaInstagramTrendItem>();
  const nowIso = new Date().toISOString();

  for (const tag of hashtags) {
    if (!trackHashtagQuota(igUserId, tag)) {
      continue;
    }

    let hashtagId = hashtagIdCache.get(tag)?.expiresAt && hashtagIdCache.get(tag)!.expiresAt > Date.now()
      ? hashtagIdCache.get(tag)!.id
      : undefined;

    if (!hashtagId) {
      const searchUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/ig_hashtag_search?user_id=${encodeURIComponent(igUserId)}&q=${encodeURIComponent(tag)}&access_token=${encodeURIComponent(token)}`;
      const searchRes = await fetch(searchUrl, { signal: AbortSignal.timeout(12000) });
      const searchData = (await searchRes.json().catch(() => ({}))) as {
        data?: Array<{ id: string }>;
        error?: { message?: string; code?: number };
      };
      if (!searchRes.ok || searchData.error) {
        throw new Error(searchData.error?.message || `Meta Hashtag Search failed (${searchRes.status})`);
      }
      hashtagId = searchData.data?.[0]?.id;
      if (hashtagId) {
        hashtagIdCache.set(tag, { id: hashtagId, expiresAt: Date.now() + CACHE_TTL_MS });
      }
    }

    if (!hashtagId) continue;

    const fields = 'id,caption,media_type,like_count,comments_count,permalink,timestamp';
    const [topRes, recentRes] = await Promise.all([
      fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${hashtagId}/top_media?user_id=${encodeURIComponent(igUserId)}&fields=${fields}&limit=15&access_token=${encodeURIComponent(token)}`,
        { signal: AbortSignal.timeout(12000) }
      ),
      fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${hashtagId}/recent_media?user_id=${encodeURIComponent(igUserId)}&fields=${fields}&limit=15&access_token=${encodeURIComponent(token)}`,
        { signal: AbortSignal.timeout(12000) }
      ),
    ]);

    for (const r of [topRes, recentRes]) {
      const body = (await r.json().catch(() => ({}))) as {
        data?: Array<{
          id: string;
          caption?: string;
          media_type?: string;
          like_count?: number;
          comments_count?: number;
          permalink?: string;
          timestamp?: string;
        }>;
      };
      if (!r.ok || !Array.isArray(body.data)) continue;

      for (const m of body.data) {
        if (!m.id || allItems.has(m.id)) continue;
        const likes = typeof m.like_count === 'number' ? m.like_count : null;
        const comments = typeof m.comments_count === 'number' ? m.comments_count : null;
        const engagementScore = (likes ?? 0) + (comments ?? 0) * 3;
        const caption = m.caption || '';
        allItems.set(m.id, {
          id: m.id,
          platform: 'INSTAGRAM',
          provider: 'META_GRAPH_API',
          hashtag: tag,
          hashtagId,
          caption,
          title: caption.split('\n')[0]?.slice(0, 100) || `#${tag}`,
          mediaType: m.media_type || 'VIDEO',
          likeCount: likes,
          commentCount: comments,
          viewCount: null,
          permalink: m.permalink || '',
          url: m.permalink || '',
          publishedAt: m.timestamp || null,
          fetchedAt: nowIso,
          engagementScore,
        });
      }
    }
  }

  const ranked = Array.from(allItems.values()).sort(
    (a, b) => b.engagementScore - a.engagementScore
  );

  mediaCache.set(cacheKey, { items: ranked, expiresAt: Date.now() + CACHE_TTL_MS });

  return {
    items: ranked.slice(0, params.limit || 20),
    hashtagsSearched: hashtags,
    cached: false,
    accountHandle: account.handle,
  };
}
