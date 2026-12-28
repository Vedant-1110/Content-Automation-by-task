export interface FacebookTrendVideo {
  id: string;
  mediaType: string;
  permalink: string;
  caption: string;
  title: string;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  viewCount: number;
  thumbnailUrl: string;
  videoUrl?: string;
  ownerUsername: string;
  publishedAt: string;
  engagementRate: number;
  trendScore: number;
}

export interface FacebookTrendsResult {
  ok: true;
  query: string;
  hashtag: string;
  mode: 'top' | 'recent';
  format: 'videos' | 'all';
  isLive: boolean;
  provider: 'apify' | 'unconfigured' | 'cache' | 'budget_exhausted';
  videos: FacebookTrendVideo[];
}

export const FACEBOOK_NICHE_HASHTAGS: Record<string, string> = {
  finance: 'finance',
  tech: 'tech',
  fitness: 'fitness',
  marketing: 'digitalmarketing',
  travel: 'travel',
  fashion: 'fashion',
  food: 'food',
  education: 'education',
};

interface ApifyMediaAttachment {
  __typename?: string;
  is_video?: boolean;
  playable_url?: string;
  videoUrl?: string;
  thumbnail?: string;
  thumbnailUrl?: string;
  photo_image?: { uri?: string };
  image?: { uri?: string };
}

export interface ApifyFacebookItem {
  id?: string;
  postId?: string;
  videoId?: string;
  shortcode?: string;
  hashtag?: string;
  type?: string;
  __typename?: string;
  __isNode?: string;
  mediaType?: string;
  isVideo?: boolean;
  url?: string;
  postUrl?: string;
  reelUrl?: string;
  permalink_url?: string;
  canonical_uri_with_fallback?: string;
  topLevelUrl?: string;
  facebookUrl?: string;
  text?: string;
  caption?: string;
  message?: string;
  animated_image_caption?: string | null;
  likesCount?: number;
  likes?: number;
  like_count?: number;
  reactionsCount?: number;
  reactionCount?: number;
  commentsCount?: number;
  comments?: number;
  comment_count?: number;
  sharesCount?: number;
  shares?: number;
  share_count?: number;
  playCount?: number;
  play_count?: number;
  videoPlayCount?: number;
  video_play_count?: number;
  videoViewCount?: number;
  viewsCount?: number;
  views?: number;
  videoUrl?: string;
  video_url?: string;
  playableUrl?: string;
  playable_url?: string;
  videoDuration?: number;
  thumbnailUrl?: string;
  thumbnail?: string;
  imageUrl?: string;
  fullPicture?: string;
  image?: { uri?: string };
  preferred_thumbnail?: { image?: { uri?: string } };
  media?: ApifyMediaAttachment[];
  attachments?: ApifyMediaAttachment[];
  pageName?: string;
  ownerName?: string;
  ownerUsername?: string;
  video_owner?: { name?: string; id?: string; is_verified?: boolean };
  owner?: { name?: string; id?: string };
  author?: { name?: string; url?: string; id?: string };
  user?: { name?: string; url?: string; id?: string };
  time?: string;
  creationTime?: string;
  creation_time?: number | string;
  created_time?: string;
  timestamp?: string;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const trendsCache = new Map<string, { expiresAt: number; data: FacebookTrendsResult }>();

export function clearFacebookTrendsCache(): void {
  trendsCache.clear();
}

export function scoreFacebookVideo(
  likes = 0,
  comments = 0,
  views = 0,
  shares = 0,
): number {
  return Math.round(views * 0.1) + likes + comments * 3 + shares * 5;
}

export function isFacebookVideoItem(item: ApifyFacebookItem): boolean {
  if (
    item.isVideo ||
    item.type === 'Video' ||
    item.type === 'video' ||
    item.__typename === 'Video' ||
    item.__isNode === 'Video' ||
    item.mediaType === 'VIDEO' ||
    item.mediaType === 'REELS'
  ) {
    return true;
  }

  if (
    item.videoUrl ||
    item.video_url ||
    item.playableUrl ||
    item.playable_url ||
    item.reelUrl ||
    item.videoId ||
    (item.videoDuration && item.videoDuration > 0)
  ) {
    return true;
  }

  const views =
    item.play_count ??
    item.playCount ??
    item.video_play_count ??
    item.videoPlayCount ??
    item.videoViewCount ??
    item.viewsCount ??
    item.views ??
    0;
  if (Number(views) > 0) {
    return true;
  }

  const permalink = String(
    item.permalink_url ||
      item.reelUrl ||
      item.postUrl ||
      item.url ||
      item.topLevelUrl ||
      item.facebookUrl ||
      item.canonical_uri_with_fallback ||
      '',
  );
  if (/\/(reel|reels|videos|watch)\b/i.test(permalink)) {
    return true;
  }

  const attachments = [...(item.media || []), ...(item.attachments || [])];
  return attachments.some(
    (m) =>
      Boolean(m?.is_video || m?.playable_url || m?.videoUrl) ||
      m?.__typename === 'Video',
  );
}

function extractThumbnail(item: ApifyFacebookItem): string {
  if (item.preferred_thumbnail?.image?.uri) return item.preferred_thumbnail.image.uri;
  if (item.image?.uri) return item.image.uri;
  if (item.thumbnailUrl) return item.thumbnailUrl;
  if (item.thumbnail) return item.thumbnail;
  if (item.imageUrl) return item.imageUrl;
  if (item.fullPicture) return item.fullPicture;
  const attachments = [...(item.media || []), ...(item.attachments || [])];
  for (const m of attachments) {
    const uri =
      m?.thumbnailUrl ||
      m?.thumbnail ||
      m?.photo_image?.uri ||
      m?.image?.uri;
    if (uri) return uri;
  }
  return '';
}

function extractTitleFromCanonicalUri(uri?: string): string {
  if (!uri) return '';
  try {
    const { pathname } = new URL(uri);
    const match = pathname.match(/\/videos\/([^/]+)\/\d+/);
    if (!match?.[1] || /^\d+$/.test(match[1])) return '';
    const decoded = decodeURIComponent(match[1]).replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
    return decoded;
  } catch {
    return '';
  }
}

function extractVideoUrl(item: ApifyFacebookItem): string {
  if (item.videoUrl) return item.videoUrl;
  if (item.video_url) return item.video_url;
  if (item.playableUrl) return item.playableUrl;
  if (item.playable_url) return item.playable_url;
  const attachments = [...(item.media || []), ...(item.attachments || [])];
  for (const m of attachments) {
    const uri = m?.playable_url || m?.videoUrl;
    if (uri) return uri;
  }
  return '';
}

function extractPublishedAt(item: ApifyFacebookItem): string {
  const raw =
    item.time ||
    item.creationTime ||
    item.created_time ||
    item.creation_time ||
    item.timestamp;
  if (!raw) return new Date().toISOString();
  if (typeof raw === 'number') {
    const ms = raw < 1e12 ? raw * 1000 : raw;
    return new Date(ms).toISOString();
  }
  const parsed = Date.parse(String(raw));
  return Number.isNaN(parsed) ? new Date().toISOString() : new Date(parsed).toISOString();
}

export function normalizeFacebookVideos(
  raw: ApifyFacebookItem[],
  mode: 'top' | 'recent' = 'top',
): FacebookTrendVideo[] {
  const withRawScore = raw.map((item, index) => {
    const likes = Number(
      item.likesCount ?? item.likes ?? item.like_count ?? item.reactionsCount ?? item.reactionCount ?? 0,
    );
    const comments = Number(item.commentsCount ?? item.comments ?? item.comment_count ?? 0);
    const shares = Number(item.sharesCount ?? item.shares ?? item.share_count ?? 0);
    const views = Number(
      item.play_count ??
        item.playCount ??
        item.video_play_count ??
        item.videoPlayCount ??
        item.videoViewCount ??
        item.viewsCount ??
        item.views ??
        0,
    );
    const rawScore = scoreFacebookVideo(likes, comments, views, shares);
    const engagementRate =
      views > 0 && likes + comments + shares > 0
        ? ((likes + comments + shares) / views) * 100
        : likes > 0
          ? Math.min(100, ((comments + shares) / likes) * 10 + 2)
          : 0;

    const permalink =
      item.permalink_url ||
      item.reelUrl ||
      item.postUrl ||
      item.url ||
      item.topLevelUrl ||
      item.facebookUrl ||
      item.canonical_uri_with_fallback ||
      '#';

    const ownerUsername =
      item.video_owner?.name ||
      item.owner?.name ||
      item.pageName ||
      item.author?.name ||
      item.user?.name ||
      item.ownerName ||
      item.ownerUsername ||
      '';

    const slugCaption = extractTitleFromCanonicalUri(item.canonical_uri_with_fallback);
    const caption = String(
      item.text || item.caption || item.message || item.animated_image_caption || slugCaption || '',
    ).trim();
    const firstLine = caption
      .split('\n')
      .map((line) => line.trim())
      .find(Boolean);
    const isReel =
      Boolean(item.reelUrl) ||
      item.mediaType === 'REELS' ||
      /\/reel\b/i.test(permalink);
    const isVideo = isFacebookVideoItem(item);

    const fallbackTitle = ownerUsername
      ? `${ownerUsername}${item.hashtag ? ` · #${item.hashtag}` : ''} Video`
      : `Facebook Video #${index + 1}`;
    const videoUrl = extractVideoUrl(item);

    return {
      id: String(item.postId || item.videoId || item.id || item.shortcode || `fb_${index}`),
      mediaType: isReel ? 'REELS' : isVideo ? 'VIDEO' : 'POST',
      permalink,
      caption,
      title: firstLine ? firstLine.slice(0, 90) : fallbackTitle,
      likeCount: likes,
      commentCount: comments,
      shareCount: shares,
      viewCount: views,
      thumbnailUrl: extractThumbnail(item),
      ...(videoUrl ? { videoUrl } : {}),
      ownerUsername,
      publishedAt: extractPublishedAt(item),
      engagementRate,
      rawScore,
    };
  });

  const maxScore = Math.max(1, ...withRawScore.map((v) => v.rawScore));
  const scored = withRawScore.map(({ rawScore, ...rest }) => ({
    ...rest,
    _rawScore: rawScore,
    trendScore: Math.max(1, Math.min(100, Math.round((rawScore / maxScore) * 100))),
  }));

  scored.sort((a, b) => {
    if (mode === 'recent') {
      const timeDiff = Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
      if (timeDiff !== 0) return timeDiff;
    }
    return b.trendScore - a.trendScore || b._rawScore - a._rawScore || b.viewCount - a.viewCount;
  });

  return scored.slice(0, 10).map(({ _rawScore, ...video }) => video);
}

import {
  getCachedTrends,
  getDynamicResultLimit,
  reconcileApifyReservation,
  reserveApifyBudget,
  runDeduplicatedApify,
  storeCachedTrends,
} from './apify-budget-cache.service.js';

export async function fetchFacebookTrendsViaApify(options: {
  query?: string;
  mode?: 'top' | 'recent';
  format?: 'videos' | 'all';
  country?: string;
  cacheOnly?: boolean;
  bypassCache?: boolean;
}): Promise<FacebookTrendsResult> {
  const rawInput = String(options.query || 'finance').trim();
  const mode: 'top' | 'recent' = options.mode === 'recent' ? 'recent' : 'top';
  const format: 'videos' | 'all' = options.format === 'all' ? 'all' : 'videos';

  const isFacebookUrl = /^https?:\/\/(www\.|m\.|mbasic\.|web\.)?(facebook\.com|fb\.watch)\//i.test(
    rawInput,
  );

  const sanitized = rawInput
    .toLowerCase()
    .replace(/^#/, '')
    .replace(/[^a-z0-9_]/g, '');
  const hashtag = FACEBOOK_NICHE_HASHTAGS[sanitized] || sanitized || 'finance';

  const apifyToken = process.env.APIFY_API_TOKEN?.trim();
  if (!apifyToken) {
    return {
      ok: true,
      query: rawInput || hashtag,
      hashtag,
      mode,
      format,
      isLive: false,
      provider: 'unconfigured',
      videos: [],
    };
  }

  const cacheKey = `${isFacebookUrl ? rawInput : hashtag}|${mode}|${format}`;
  const region = (options.country || 'IN').toUpperCase();
  if (!options.bypassCache) {
    const cached = trendsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    const dbCached =
      mode === 'top' && format === 'videos'
        ? await getCachedTrends('FACEBOOK', hashtag, region).catch(() => [])
        : [];
    if (dbCached.length >= 5 || options.cacheOnly) {
      return {
        ok: true,
        query: rawInput || hashtag,
        hashtag,
        mode,
        format,
        isLive: false,
        provider: 'cache',
        videos: dbCached.map((c) => ({
          id: c.externalId,
          title: c.title,
          caption: c.description || '',
          thumbnailUrl: c.thumbnailUrl || '',
          permalink: c.url,
          ownerUsername: c.authorName || '',
          viewCount: Number(c.views),
          likeCount: Number(c.likes),
          commentCount: Number(c.comments),
          shareCount: 0,
          mediaType: 'video',
          publishedAt: c.publishedAt ? c.publishedAt.toISOString() : c.lastSeenAt.toISOString(),
          engagementRate: 0,
          trendScore: c.trendScore,
        })),
      };
    }
  }

  const dynamicLimit = await getDynamicResultLimit('FACEBOOK').catch(() => 10);
  if (dynamicLimit <= 0) {
    return {
      ok: true,
      query: rawInput || hashtag,
      hashtag,
      mode,
      format,
      isLive: false,
      provider: 'budget_exhausted',
      videos: [],
    };
  }
  const reservation = await reserveApifyBudget('FACEBOOK', dynamicLimit).catch(() => ({ reserved: true, reservationAmount: 0, reason: '' }));
  if (!reservation.reserved) {
    return {
      ok: true,
      query: rawInput || hashtag,
      hashtag,
      mode,
      format,
      isLive: false,
      provider: 'budget_exhausted',
      videos: [],
    };
  }

  const rawActorId = isFacebookUrl
    ? process.env.APIFY_FACEBOOK_REELS_ACTOR?.trim() || 'apify~facebook-reels-scraper'
    : process.env.APIFY_FACEBOOK_HASHTAG_ACTOR?.trim() || 'apify~facebook-hashtag-scraper';
  const actorId = rawActorId.replace('/', '~');

  const actorInput = isFacebookUrl
    ? {
        startUrls: [{ url: rawInput }],
        resultsLimit: dynamicLimit,
      }
    : {
        keywordList: [hashtag],
        resultsLimit: dynamicLimit,
      };

  const payload = await runDeduplicatedApify(`FACEBOOK:${cacheKey}:${region}`, async () => {
    const apifyUrl = `https://api.apify.com/v2/acts/${encodeURIComponent(actorId)}/run-sync-get-dataset-items?token=${encodeURIComponent(apifyToken)}`;
    const response = await fetch(apifyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(90000),
      body: JSON.stringify(actorInput),
    });
    const data = (await response.json().catch(() => null)) as
      | ApifyFacebookItem[]
      | { error?: { message?: string } }
      | null;
    if (!response.ok || !Array.isArray(data)) {
      await reconcileApifyReservation('FACEBOOK', reservation.reservationAmount, 0).catch(() => {});
      const detail = data && !Array.isArray(data) ? data.error?.message : undefined;
      throw new Error(
        detail
          ? `Apify Facebook scraper failed (${response.status}): ${detail}`
          : `Failed to fetch trending Facebook videos from Apify (${response.status})`,
      );
    }
    await reconcileApifyReservation('FACEBOOK', reservation.reservationAmount, data.length).catch(() => {});
    return data;
  });

  const filtered =
    format === 'videos' && !isFacebookUrl
      ? payload.filter((item) => isFacebookVideoItem(item))
      : payload;

  const videos = normalizeFacebookVideos(filtered, mode);

  const result: FacebookTrendsResult = {
    ok: true,
    query: isFacebookUrl ? rawInput : hashtag,
    hashtag,
    mode,
    format,
    isLive: true,
    provider: 'apify',
    videos,
  };

  if (!options.bypassCache && videos.length > 0) {
    trendsCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: result });
    await storeCachedTrends(
      'FACEBOOK',
      hashtag,
      region,
      videos.map((v) => ({
        externalId: v.id,
        title: v.title,
        description: v.caption,
        url: v.permalink,
        thumbnailUrl: v.thumbnailUrl,
        authorName: v.ownerUsername,
        views: v.viewCount,
        likes: v.likeCount,
        comments: v.commentCount,
        trendScore: v.trendScore,
      }))
    ).catch(() => {});
  }

  return result;
}
