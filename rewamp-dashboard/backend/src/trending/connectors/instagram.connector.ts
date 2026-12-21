import {
  DEFAULT_TRENDING_REGION,
  NormalizedTrendItemSchema,
  extractHashtags,
  type ConnectorFetchResult,
  type ConnectorTarget,
  type TrendConnector,
} from '../types.js';

const NICHE_HASHTAGS: Record<string, string> = {
  finance: 'finance',
  fitness: 'fitness',
  tech: 'tech',
  marketing: 'digitalmarketing',
  travel: 'travel',
};

interface ApifyReelRaw {
  id?: string;
  shortCode?: string;
  url?: string;
  caption?: string;
  likesCount?: number;
  commentsCount?: number;
  videoPlayCount?: number;
  videoViewCount?: number;
  displayUrl?: string;
  ownerUsername?: string;
  ownerId?: string;
  timestamp?: string;
}

export async function fetchInstagramHashtagReelsViaApify(nicheOrHashtag: string): Promise<{
  hashtag: string;
  reels: ApifyReelRaw[];
}> {
  const token = process.env.APIFY_API_TOKEN?.trim();
  if (!token) {
    throw new Error('APIFY_API_TOKEN is not configured');
  }

  const rawNiche = nicheOrHashtag.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
  const hashtag = NICHE_HASHTAGS[rawNiche] || rawNiche || 'finance';
  const apifyUrl = `https://api.apify.com/v2/acts/apify~instagram-hashtag-scraper/run-sync-get-dataset-items?token=${encodeURIComponent(token)}`;

  const response = await fetch(apifyUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(45000),
    body: JSON.stringify({
      hashtags: [hashtag],
      resultsType: 'reels',
      resultsLimit: 20,
    }),
  });

  if (response.status === 429) {
    throw new Error('Apify HTTP 429 rate limit exceeded');
  }

  const items = (await response.json().catch(() => null)) as ApifyReelRaw[] | null;
  if (!response.ok || !Array.isArray(items)) {
    throw new Error(`Failed to fetch trending reels from Apify (${response.status})`);
  }

  return { hashtag, reels: items };
}

/**
 * Instagram / Apify Terms & Storage Notice:
 * - Only public hashtag reels returned via Apify actor runs should be stored;
 *   do not store private user data or bypass Meta rate limits.
 * - Items unseen for 30 days are automatically purged by the retention job.
 */
export const instagramConnector: TrendConnector = {
  sourceKey: 'instagram',

  async fetch(target: ConnectorTarget): Promise<ConnectorFetchResult> {
    const region = (target.region || DEFAULT_TRENDING_REGION).toUpperCase();
    const query = target.query?.trim() || target.category?.trim() || 'finance';
    const { hashtag, reels } = await fetchInstagramHashtagReelsViaApify(query);

    const items = reels
      .map((item, index) => {
        const externalId = item.id || item.shortCode || `ig_${hashtag}_${index}`;
        const permalink =
          item.url || (item.shortCode ? `https://www.instagram.com/reel/${item.shortCode}/` : 'https://www.instagram.com');
        const caption = item.caption || '';
        return NormalizedTrendItemSchema.safeParse({
          externalId,
          platform: 'INSTAGRAM',
          kind: 'reel',
          title: caption.slice(0, 120) || `Instagram Reel #${hashtag}`,
          description: caption || null,
          url: permalink,
          thumbnailUrl: item.displayUrl || null,
          authorName: item.ownerUsername || null,
          authorId: item.ownerId || null,
          region,
          language: null,
          category: target.category || hashtag,
          hashtags: Array.from(new Set([hashtag.toLowerCase(), ...extractHashtags(caption)])),
          keywords: [hashtag.toLowerCase()],
          views: Math.max(0, Math.round(Number(item.videoPlayCount || item.videoViewCount || 0))),
          likes: Math.max(0, Math.round(Number(item.likesCount || 0))),
          comments: Math.max(0, Math.round(Number(item.commentsCount || 0))),
          shares: 0,
          metrics: { hashtag },
          publishedAt: item.timestamp ? new Date(item.timestamp) : null,
          rank: index + 1,
          rawPayload: item as unknown as Record<string, unknown>,
        });
      })
      .filter((parsed) => parsed.success)
      .map((parsed) => parsed.data);

    return {
      items,
      keywords: [],
      unitsUsed: 1,
      costEstimate: 0.05,
    };
  },
};
