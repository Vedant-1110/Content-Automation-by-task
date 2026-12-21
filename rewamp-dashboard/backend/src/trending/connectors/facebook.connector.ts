import { fetchFacebookTrendsViaApify } from '../../services/facebook-trends.service.js';
import {
  DEFAULT_TRENDING_REGION,
  NormalizedTrendItemSchema,
  extractHashtags,
  type ConnectorFetchResult,
  type ConnectorTarget,
  type TrendConnector,
} from '../types.js';

/**
 * Facebook / Apify Terms & Storage Notice:
 * - Only public Facebook Page/hashtag posts & reels returned via Apify actor runs
 *   should be stored; never ingest private profiles or bypass Meta access controls.
 * - Items unseen for 30 days are automatically purged by the retention job.
 */
export const facebookConnector: TrendConnector = {
  sourceKey: 'facebook',

  async fetch(target: ConnectorTarget): Promise<ConnectorFetchResult> {
    if (!process.env.APIFY_API_TOKEN?.trim()) {
      throw new Error('APIFY_API_TOKEN is not configured');
    }

    const region = (target.region || DEFAULT_TRENDING_REGION).toUpperCase();
    const query = target.query?.trim() || target.category?.trim() || 'finance';

    const result = await fetchFacebookTrendsViaApify({
      query,
      mode: 'top',
      format: 'all',
    });

    const items = result.videos
      .map((v, index) =>
        NormalizedTrendItemSchema.safeParse({
          externalId: String(v.id || `fb_${index}`),
          platform: 'FACEBOOK',
          kind: v.mediaType === 'REELS' ? 'reel' : v.mediaType === 'VIDEO' ? 'video' : 'post',
          title: v.title || v.caption?.slice(0, 120) || 'Facebook Trending Post',
          description: v.caption || null,
          url: v.permalink || 'https://www.facebook.com',
          thumbnailUrl: v.thumbnailUrl || null,
          authorName: v.ownerUsername || null,
          authorId: null,
          region,
          language: null,
          category: target.category || query,
          hashtags: Array.from(new Set([result.hashtag.toLowerCase(), ...extractHashtags(v.caption)])),
          keywords: [query.toLowerCase()],
          views: Math.max(0, Math.round(Number(v.viewCount || 0))),
          likes: Math.max(0, Math.round(Number(v.likeCount || 0))),
          comments: Math.max(0, Math.round(Number(v.commentCount || 0))),
          shares: Math.max(0, Math.round(Number(v.shareCount || 0))),
          metrics: {
            engagementRate: v.engagementRate ?? 0,
            providerTrendScore: v.trendScore ?? 0,
          },
          publishedAt: v.publishedAt ? new Date(v.publishedAt) : null,
          rank: index + 1,
          rawPayload: v as unknown as Record<string, unknown>,
        })
      )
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
