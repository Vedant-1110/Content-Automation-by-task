import { getKeywordTrends, getTrendingNow } from '../../services/trends.service.js';
import {
  DEFAULT_TRENDING_REGION,
  NormalizedTrendItemSchema,
  NormalizedTrendKeywordSchema,
  type ConnectorFetchResult,
  type ConnectorTarget,
  type TrendConnector,
} from '../types.js';

/**
 * SerpApi / Google Trends Terms & Storage Notice:
 * - SerpApi returns public Google Trends search interest data subject to SerpApi plan
 *   rate limits and monthly search credits.
 * - Storage rule: Google "trending now" queries are stored in `trend_items` (kind='query',
 *   platform='GOOGLE_TRENDS') for unified cross-platform feed queries, AND recorded in
 *   `trend_keywords` (`isRising=true`) so keyword interest history is preserved.
 */
export const googleTrendsConnector: TrendConnector = {
  sourceKey: 'google_trends',

  async fetch(target: ConnectorTarget): Promise<ConnectorFetchResult> {
    if (!process.env.SERPAPI_KEY?.trim()) {
      throw new Error('SERPAPI_KEY is not configured');
    }

    const region = (target.region || DEFAULT_TRENDING_REGION).toUpperCase();
    const query = target.query?.trim() || '';
    const category = target.category?.trim() || undefined;

    if (query) {
      const kwData = await getKeywordTrends({ q: query, geo: region });
      const latestPoint = kwData.interestOverTime.at(-1);
      const parsedKw = NormalizedTrendKeywordSchema.safeParse({
        keyword: kwData.query,
        region,
        interestScore: latestPoint?.value ?? 0,
        interestOverTime: kwData.interestOverTime,
        relatedQueries: kwData.relatedQueries,
        isRising: kwData.relatedQueries.length > 0,
        rawPayload: kwData as unknown as Record<string, unknown>,
      });

      return {
        items: [],
        keywords: parsedKw.success ? [parsedKw.data] : [],
        unitsUsed: 1,
        costEstimate: 0.01,
      };
    }

    const trending = await getTrendingNow(region, 24, category);
    const items = [];
    const keywords = [];

    for (let i = 0; i < trending.trends.length; i += 1) {
      const topic = trending.trends[i];
      const slug = topic.query
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || `topic-${i}`;

      const parsedItem = NormalizedTrendItemSchema.safeParse({
        externalId: slug,
        platform: 'GOOGLE_TRENDS',
        kind: 'query',
        title: topic.query,
        description: topic.trendBreakdown?.join(', ') || null,
        url:
          topic.serpapiLink ||
          `https://trends.google.com/trends/explore?q=${encodeURIComponent(topic.query)}&geo=${encodeURIComponent(region)}`,
        thumbnailUrl: null,
        authorName: null,
        authorId: null,
        region,
        language: null,
        category: topic.categories?.[0] || category || null,
        hashtags: [],
        keywords: [topic.query.toLowerCase(), ...(topic.trendBreakdown || []).map((k) => k.toLowerCase())].slice(0, 15),
        views: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        metrics: {
          searchVolume: topic.searchVolume ?? 0,
          increasePercentage: topic.increasePercentage ?? 0,
          categories: topic.categories ?? [],
          trendBreakdown: topic.trendBreakdown ?? [],
        },
        publishedAt: null,
        rank: i + 1,
        rawPayload: topic as unknown as Record<string, unknown>,
      });

      if (parsedItem.success) {
        items.push(parsedItem.data);
      }

      const parsedKw = NormalizedTrendKeywordSchema.safeParse({
        keyword: topic.query,
        region,
        interestScore: topic.searchVolume ?? topic.increasePercentage ?? 0,
        interestOverTime: [],
        relatedQueries: (topic.trendBreakdown || []).map((q) => ({ query: q })),
        isRising: true,
        rawPayload: topic as unknown as Record<string, unknown>,
      });
      if (parsedKw.success) {
        keywords.push(parsedKw.data);
      }
    }

    return {
      items,
      keywords,
      unitsUsed: 1,
      costEstimate: 0.01,
    };
  },
};
