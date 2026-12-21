import 'dotenv/config';
import { PrismaClient } from '../../src/generated/trending-client/index.js';

const trendingPrisma = new PrismaClient({
  datasourceUrl: process.env.TRENDING_DIRECT_URL || process.env.TRENDING_DATABASE_URL,
});

const DEFAULT_SOURCES = [
  {
    key: 'youtube',
    name: 'YouTube Data API v3',
    isActive: true,
    rateLimitPerMin: 60,
    dailyQuotaLimit: Number(process.env.YOUTUBE_DAILY_QUOTA_LIMIT || 9000),
    pollIntervalMin: Number(process.env.TRENDING_YOUTUBE_INTERVAL_MIN || 60),
  },
  {
    key: 'google_trends',
    name: 'Google Trends (SerpApi)',
    isActive: true,
    rateLimitPerMin: 20,
    dailyQuotaLimit: Number(process.env.SERPAPI_DAILY_QUOTA_LIMIT || 100),
    pollIntervalMin: Number(process.env.TRENDING_GOOGLE_INTERVAL_MIN || 180),
  },
  {
    key: 'instagram',
    name: 'Instagram Reels (Apify)',
    isActive: true,
    rateLimitPerMin: 10,
    dailyQuotaLimit: Number(process.env.APIFY_IG_DAILY_QUOTA_LIMIT || 50),
    pollIntervalMin: Number(process.env.TRENDING_INSTAGRAM_INTERVAL_MIN || 360),
  },
  {
    key: 'facebook',
    name: 'Facebook Trending Videos (Apify)',
    isActive: true,
    rateLimitPerMin: 10,
    dailyQuotaLimit: Number(process.env.APIFY_FB_DAILY_QUOTA_LIMIT || 50),
    pollIntervalMin: Number(process.env.TRENDING_FACEBOOK_INTERVAL_MIN || 360),
  },
];

const DEFAULT_REGION = (process.env.TRENDING_DEFAULT_REGION || 'IN').toUpperCase();

async function main() {
  for (const src of DEFAULT_SOURCES) {
    const source = await trendingPrisma.trendSource.upsert({
      where: { key: src.key },
      update: {
        name: src.name,
        rateLimitPerMin: src.rateLimitPerMin,
        dailyQuotaLimit: src.dailyQuotaLimit,
        pollIntervalMin: src.pollIntervalMin,
      },
      create: src,
    });

    if (src.key === 'youtube' || src.key === 'google_trends') {
      await trendingPrisma.ingestionTarget.upsert({
        where: {
          sourceId_region_targetType_query: {
            sourceId: source.id,
            region: DEFAULT_REGION,
            targetType: 'region',
            query: '',
          },
        },
        update: {},
        create: {
          sourceId: source.id,
          region: DEFAULT_REGION,
          targetType: 'region',
          query: '',
          intervalMin: src.pollIntervalMin,
          isActive: true,
        },
      });
    } else {
      for (const hashtag of ['finance', 'tech', 'marketing']) {
        await trendingPrisma.ingestionTarget.upsert({
          where: {
            sourceId_region_targetType_query: {
              sourceId: source.id,
              region: DEFAULT_REGION,
              targetType: 'hashtag',
              query: hashtag,
            },
          },
          update: {},
          create: {
            sourceId: source.id,
            region: DEFAULT_REGION,
            category: hashtag,
            targetType: 'hashtag',
            query: hashtag,
            intervalMin: src.pollIntervalMin,
            isActive: true,
          },
        });
      }
    }
  }

  console.log(`Seeded ${DEFAULT_SOURCES.length} TrendSources and default ${DEFAULT_REGION} IngestionTargets.`);
}

main()
  .catch((err) => {
    console.error('Failed to seed trending_db:', err);
    process.exit(1);
  })
  .finally(async () => {
    await trendingPrisma.$disconnect();
  });
