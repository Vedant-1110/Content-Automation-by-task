import { searchYouTubeTrends } from '../../services/youtube.service.js';
import {
  DEFAULT_TRENDING_REGION,
  NormalizedTrendItemSchema,
  extractHashtags,
  type ConnectorFetchResult,
  type ConnectorTarget,
  type TrendConnector,
} from '../types.js';

/**
 * YouTube Data API v3 Terms & Caching Notice:
 * - Google API Services / YouTube API Terms limit caching of YouTube API data
 *   to 30 days max; our retention job purges unseen TrendItems after 30 days.
 * - Quota cost: videos.list(mostPopular) = 1 unit; search.list + videos.list = ~101 units.
 */
export const youtubeConnector: TrendConnector = {
  sourceKey: 'youtube',

  async fetch(target: ConnectorTarget): Promise<ConnectorFetchResult> {
    if (!process.env.YOUTUBE_API_KEY?.trim()) {
      throw new Error('YOUTUBE_API_KEY is not configured');
    }

    const region = (target.region || DEFAULT_TRENDING_REGION).toUpperCase();
    const query = target.query?.trim() || undefined;
    const categoryId = target.category?.trim() || undefined;

    const [chartItems, freshItems] = await Promise.all([
      searchYouTubeTrends({
        query,
        regionCode: region,
        videoCategoryId: categoryId,
        maxResults: query ? 25 : 50,
      }),
      !query
        ? searchYouTubeTrends({
            query: 'trending',
            regionCode: region,
            videoCategoryId: categoryId,
            publishedAfter: new Date(Date.now() - 3 * 86_400_000).toISOString(),
            maxResults: 25,
          }).catch(() => [])
        : Promise.resolve([]),
    ]);

    const seenIds = new Set<string>();
    const rawItems = [...chartItems, ...freshItems].filter((v) => {
      const id = String(v.id || '');
      if (!id || seenIds.has(id)) return false;
      seenIds.add(id);
      return true;
    });

    const items = rawItems
      .map((video, index) =>
        NormalizedTrendItemSchema.safeParse({
          externalId: String(video.id || `yt_${index}`),
          platform: 'YOUTUBE',
          kind: 'video',
          title: video.title || 'Untitled YouTube Video',
          description: null,
          url: video.url || `https://www.youtube.com/watch?v=${video.id}`,
          thumbnailUrl: video.thumbnailUrl || null,
          authorName: video.channelTitle || null,
          authorId: (video as { channelId?: string }).channelId || null,
          region,
          language: null,
          category: categoryId || null,
          hashtags: extractHashtags(video.title),
          keywords: query ? [query.toLowerCase()] : [],
          views: Math.max(0, Math.round(Number(video.viewCount || 0))),
          likes: Math.max(0, Math.round(Number(video.likeCount || 0))),
          comments: Math.max(0, Math.round(Number(video.commentCount || 0))),
          shares: 0,
          metrics: {
            duration: video.duration || null,
            engagementRate: video.engagementRate ?? 0,
            viewsPerDay: video.viewsPerDay ?? 0,
            providerTrendScore: video.trendScore ?? 0,
          },
          publishedAt: video.publishedAt ? new Date(video.publishedAt) : null,
          rank: index + 1,
          rawPayload: video as unknown as Record<string, unknown>,
        })
      )
      .filter((parsed) => parsed.success)
      .map((parsed) => parsed.data);

    const unitsUsed = query ? 101 : 1;
    return {
      items,
      keywords: [],
      unitsUsed,
      costEstimate: 0,
    };
  },
};
