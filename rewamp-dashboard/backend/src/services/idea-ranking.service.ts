export type IdeaSortOption =
  | 'best_performing'
  | 'most_viewed'
  | 'most_recent'
  | 'highest_engagement'
  | 'views_per_day';

export interface RawYouTubeCandidate {
  id?: string | null;
  title?: string | null;
  description?: string | null;
  tags?: string[] | null;
  channelId?: string | null;
  channelTitle?: string | null;
  channelCountry?: string | null;
  url?: string | null;
  thumbnailUrl?: string | null;
  publishedAt?: string | null;
  viewCount?: number | null;
  likeCount?: number | null;
  commentCount?: number | null;
  viewsPerDay?: number | null;
  engagementRate?: number | null;
  duration?: string | null;
}

export interface RankedIdeaItem extends RawYouTubeCandidate {
  id: string;
  title: string;
  platform: 'YouTube';
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  viewsPerDay: number | null;
  engagementRate: number | null;
  trendScore: number;
  relevanceScore: number;
  reason: string;
}

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function canonicalVideoUrl(id: string, url?: string): string {
  if (id) return `https://www.youtube.com/watch?v=${id}`;
  return (url || '').trim().toLowerCase();
}

export function computeAccurateMetrics(item: RawYouTubeCandidate, nowMs = Date.now()) {
  const views = typeof item.viewCount === 'number' && Number.isFinite(item.viewCount) ? item.viewCount : null;
  const likes = typeof item.likeCount === 'number' && Number.isFinite(item.likeCount) ? item.likeCount : null;
  const comments =
    typeof item.commentCount === 'number' && Number.isFinite(item.commentCount) ? item.commentCount : null;

  const publishedMs = item.publishedAt ? new Date(item.publishedAt).getTime() : NaN;
  const ageDays = Number.isFinite(publishedMs)
    ? Math.max(1 / 24, (nowMs - publishedMs) / 86_400_000)
    : null;

  const viewsPerDay =
    views !== null && ageDays !== null ? Math.round(views / Math.max(1, ageDays)) : null;

  const engagementRate =
    views !== null && views > 0 && (likes !== null || comments !== null)
      ? Number(((((likes ?? 0) + (comments ?? 0)) / views) * 100).toFixed(2))
      : null;

  return { views, likes, comments, ageDays, viewsPerDay, engagementRate };
}

export function filterDedupeAndRankIdeas(params: {
  candidates: RawYouTubeCandidate[];
  relevanceScorer: (item: RawYouTubeCandidate) => number | null; // returns 0..1 or null if irrelevant
  country?: string;
  windowDays?: number;
  minViews?: number;
  maxPerChannel?: number;
  limit?: number;
  sortBy?: IdeaSortOption;
}): RankedIdeaItem[] {
  const nowMs = Date.now();
  const windowDays = params.windowDays ?? 30;
  const minViews = params.minViews ?? 1000;
  const maxPerChannel = params.maxPerChannel ?? 2;
  const limit = params.limit ?? 12;
  const sortBy = params.sortBy ?? 'best_performing';

  // 1. Deduplicate by ID, canonical URL, and normalized title BEFORE scoring
  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const uniqueCandidates: Array<{
    item: RawYouTubeCandidate;
    metrics: ReturnType<typeof computeAccurateMetrics>;
    relevance: number;
  }> = [];

  for (const item of params.candidates) {
    const id = (item.id || '').trim();
    const title = (item.title || '').trim();
    if (!id || !title) continue;
    if (/^(deleted video|private video)$/i.test(title)) continue;

    const url = canonicalVideoUrl(id, item.url || undefined);
    const normTitle = normalizeTitle(title);
    if (seenIds.has(id.toLowerCase()) || seenUrls.has(url) || (normTitle && seenTitles.has(normTitle))) {
      continue;
    }

    const metrics = computeAccurateMetrics(item, nowMs);
    if (metrics.views === null) continue; // unavailable stats
    if (metrics.ageDays !== null && metrics.ageDays > windowDays + 1) continue;

    // Quality gate: exclude < minViews unless newly emerging (< 48h, >= 500 views, positive engagement)
    const isEmerging =
      metrics.ageDays !== null &&
      metrics.ageDays <= 2 &&
      metrics.views >= 500 &&
      (metrics.engagementRate ?? 0) > 0;
    if (metrics.views < minViews && !isEmerging) continue;

    // Country check when strict country is set and channelCountry is known
    if (
      params.country &&
      params.country !== 'WW' &&
      item.channelCountry &&
      item.channelCountry.toUpperCase() !== params.country.toUpperCase()
    ) {
      continue;
    }

    const relevance = params.relevanceScorer(item);
    if (relevance === null || relevance < 0.45) continue;

    seenIds.add(id.toLowerCase());
    seenUrls.add(url);
    if (normTitle) seenTitles.add(normTitle);
    uniqueCandidates.push({ item, metrics, relevance });
  }

  if (uniqueCandidates.length === 0) return [];

  // 2. Compute pool normalization bounds (logarithmic for views & views/day)
  const maxLogViews = Math.max(
    3,
    ...uniqueCandidates.map((c) => Math.log10(Math.max(100, c.metrics.views ?? 100)))
  );
  const maxLogVpd = Math.max(
    2,
    ...uniqueCandidates.map((c) => Math.log10(Math.max(10, c.metrics.viewsPerDay ?? 10)))
  );
  const maxEng = Math.max(
    1,
    ...uniqueCandidates.map((c) => c.metrics.engagementRate ?? 0)
  );

  // 3. Score with weighted factors:
  //    40% total views (log) + 25% velocity (log) + 20% relevance + 10% engagement + 5% freshness
  const scored: RankedIdeaItem[] = uniqueCandidates.map(({ item, metrics, relevance }) => {
    const views = metrics.views ?? 0;
    const vpd = metrics.viewsPerDay ?? 0;
    const eng = metrics.engagementRate ?? 0;

    const viewsNorm = Math.min(
      1,
      Math.max(0, (Math.log10(Math.max(100, views)) - 2) / Math.max(1, maxLogViews - 2))
    );
    const vpdNorm = Math.min(
      1,
      Math.max(0, (Math.log10(Math.max(10, vpd)) - 1) / Math.max(1, maxLogVpd - 1))
    );
    const engNorm = metrics.engagementRate !== null ? Math.min(1, eng / maxEng) : 0;
    const recencyNorm =
      metrics.ageDays !== null ? Math.max(0, 1 - metrics.ageDays / windowDays) : 0.3;

    let rawScore = Math.round(
      (viewsNorm * 0.40 +
        vpdNorm * 0.25 +
        relevance * 0.20 +
        engNorm * 0.10 +
        recencyNorm * 0.05) *
        100
    );

    // Performance evidence guard: low-view zero-engagement videos cannot score high
    if (views < 500 && eng === 0) {
      rawScore = Math.min(rawScore, 35);
    }

    const finalScore = Math.max(0, Math.min(100, rawScore));

    return {
      ...item,
      id: item.id!,
      title: item.title!,
      platform: 'YouTube' as const,
      url: canonicalVideoUrl(item.id!, item.url || undefined),
      viewCount: metrics.views,
      likeCount: metrics.likes,
      commentCount: metrics.comments,
      viewsPerDay: metrics.viewsPerDay,
      engagementRate: metrics.engagementRate,
      trendScore: finalScore,
      relevanceScore: Math.round(relevance * 100),
      reason: `Relevance ${Math.round(relevance * 100)}% · ${views.toLocaleString()} views`,
    };
  });

  // 4. Sort according to selected sort option
  const sorted = scored.sort((a, b) => {
    if (sortBy === 'most_viewed') return (b.viewCount ?? -1) - (a.viewCount ?? -1);
    if (sortBy === 'most_recent') {
      const aMs = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
      const bMs = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
      return bMs - aMs;
    }
    if (sortBy === 'highest_engagement') return (b.engagementRate ?? -1) - (a.engagementRate ?? -1);
    if (sortBy === 'views_per_day') return (b.viewsPerDay ?? -1) - (a.viewsPerDay ?? -1);
    return b.trendScore - a.trendScore;
  });

  // 5. Channel diversity cap (at most maxPerChannel per channel when diverse alternatives exist)
  const channelCounts = new Map<string, number>();
  const diverse: RankedIdeaItem[] = [];
  const overflow: RankedIdeaItem[] = [];

  for (const item of sorted) {
    const chKey = (item.channelId || item.channelTitle || item.id).toLowerCase();
    const count = channelCounts.get(chKey) || 0;
    if (count < maxPerChannel) {
      channelCounts.set(chKey, count + 1);
      diverse.push(item);
    } else {
      overflow.push(item);
    }
  }

  return [...diverse, ...overflow].slice(0, limit);
}
