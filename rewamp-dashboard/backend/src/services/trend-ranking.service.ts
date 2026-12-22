export type DateWindow = '24h' | '3d' | '7d' | '30d';

export interface RankableTrendItem {
  id: string;
  title: string;
  caption?: string;
  url: string;
  author?: string;
  publishedAt?: string | null;
  views: number;
  likes: number;
  comments: number;
  shares?: number;
  growthPercent?: number;
  hashtags?: string[];
}

export interface ScoredTrendItem<T extends RankableTrendItem> {
  item: T;
  trendScore: number;
  engagementRate: number;
  viewsPerDay: number;
  detectedLanguage: string;
  relevanceScore: number;
}

const WINDOW_HOURS: Record<DateWindow, number> = {
  '24h': 24,
  '3d': 72,
  '7d': 168,
  '30d': 720,
};

const HINGLISH_WORDS = /\b(kaise|kya|hai|hain|aap|mein|nahi|karo|paisa|bharat|karna|wala|dekho|samjho|sabse)\b/i;

export function detectContentLanguage(text: string): string {
  const s = text.trim();
  if (!s) return 'unknown';
  if (/[\u0900-\u097F]/.test(s)) return 'Hindi';
  if (/[\u0A80-\u0AFF]/.test(s)) return 'Gujarati';
  if (/[\u0B80-\u0BFF]/.test(s)) return 'Tamil';
  if (/[\u0C00-\u0C7F]/.test(s)) return 'Telugu';
  if (/[\u0980-\u09FF]/.test(s)) return 'Bengali';
  if (/[\u0A00-\u0A7F]/.test(s)) return 'Punjabi';
  if (/[\u0D00-\u0D7F]/.test(s)) return 'Malayalam';
  if (HINGLISH_WORDS.test(s)) return 'Hinglish';
  if (/[a-zA-Z]{3,}/.test(s)) return 'English';
  return 'unknown';
}

export function normalizeCanonicalUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    u.search = '';
    u.hash = '';
    return u.toString().replace(/\/+$/, '').toLowerCase();
  } catch {
    return rawUrl.split('?')[0].trim().toLowerCase();
  }
}

export function deduplicateTrends<T extends RankableTrendItem>(items: T[]): T[] {
  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();
  const seenFingerprints = new Set<string>();
  const out: T[] = [];

  for (const item of items) {
    const idKey = item.id.trim().toLowerCase();
    const urlKey = item.url && item.url !== '#' ? normalizeCanonicalUrl(item.url) : '';
    const fp = `${(item.author || '').toLowerCase()}::${item.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60)}`;

    if (idKey && seenIds.has(idKey)) continue;
    if (urlKey && seenUrls.has(urlKey)) continue;
    if (fp.length > 5 && seenFingerprints.has(fp)) continue;

    if (idKey) seenIds.add(idKey);
    if (urlKey) seenUrls.add(urlKey);
    if (fp.length > 5) seenFingerprints.add(fp);
    out.push(item);
  }
  return out;
}

export function filterByPublishedAge<T extends RankableTrendItem>(
  items: T[],
  window: DateWindow = '3d'
): T[] {
  const maxAgeMs = (WINDOW_HOURS[window] || 72) * 3600_000;
  const now = Date.now();
  return items.filter((item) => {
    if (!item.publishedAt) return false;
    const ts = new Date(item.publishedAt).getTime();
    if (Number.isNaN(ts)) return false;
    return now - ts <= maxAgeMs;
  });
}

export function scoreAndRankTrends<T extends RankableTrendItem>(
  items: T[],
  opts: {
    query?: string;
    language?: string;
    window?: DateWindow;
  } = {}
): Array<ScoredTrendItem<T>> {
  const windowHours = WINDOW_HOURS[opts.window || '3d'] || 72;
  const now = Date.now();
  const queryTokens = (opts.query || '')
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/^#/, '').trim())
    .filter((t) => t.length > 2);

  const deduped = deduplicateTrends(items);
  const langFilter = (opts.language || 'all').toLowerCase();

  const filteredByLang =
    langFilter === 'all'
      ? deduped
      : deduped.filter((item) => {
          const lang = detectContentLanguage(`${item.title} ${item.caption || ''}`).toLowerCase();
          return lang === langFilter || (langFilter === 'hindi' && lang === 'hinglish');
        });

  return filteredByLang
    .map((item) => {
      const ts = item.publishedAt ? new Date(item.publishedAt).getTime() : now - windowHours * 3600_000;
      const ageHours = Math.max(1, (now - (Number.isNaN(ts) ? now : ts)) / 3600_000);
      const ageDays = Math.max(1 / 24, ageHours / 24);
      const viewsPerDay = Math.round(item.views / ageDays);
      const engagementRate =
        item.views > 0 ? ((item.likes + item.comments + (item.shares || 0)) / item.views) * 100 : 0;

      // 1. Freshness (30%)
      const freshness = Math.max(0, 1 - ageHours / (windowHours * 1.25));

      // 2. Log-scaled views velocity (25%)
      const velocityNorm = Math.min(1, Math.log10(Math.max(1, viewsPerDay)) / 6);

      // 3. Engagement rate (20%)
      const engNorm = Math.min(1, engagementRate / 10);

      // 4. Topic relevance (15%)
      const hay = `${item.title} ${item.caption || ''} ${(item.hashtags || []).join(' ')}`.toLowerCase();
      const matched = queryTokens.filter((t) => hay.includes(t)).length;
      const relevance = queryTokens.length > 0 ? Math.min(1, matched / queryTokens.length) : 0.7;

      // 5. Verified recent growth (10%, redistributed if unavailable)
      const hasGrowth = typeof item.growthPercent === 'number' && item.growthPercent > 0;
      const growthNorm = hasGrowth ? Math.min(1, item.growthPercent! / 50) : 0;

      const rawScore = hasGrowth
        ? freshness * 0.30 + velocityNorm * 0.25 + engNorm * 0.20 + relevance * 0.15 + growthNorm * 0.10
        : (freshness * 0.30 + velocityNorm * 0.25 + engNorm * 0.20 + relevance * 0.15) / 0.90;

      const trendScore = Math.min(99, Math.max(1, Math.round(rawScore * 100)));
      const detectedLanguage = detectContentLanguage(`${item.title} ${item.caption || ''}`);

      return {
        item,
        trendScore,
        engagementRate,
        viewsPerDay,
        detectedLanguage,
        relevanceScore: Math.round(relevance * 100),
      };
    })
    .sort((a, b) => b.trendScore - a.trendScore);
}
