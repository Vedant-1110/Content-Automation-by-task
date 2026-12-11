import { prisma } from '../utils/prisma.js';
import { searchYouTubeTrends } from './youtube.service.js';
import { generateKeywordsWithAI, summarizeTrendWithAI } from './ai-provider.service.js';
import { reserveQuota } from '../utils/quota.js';

function classifyScore(score: number, freshnessScore: number): string {
  if (score >= 80 && freshnessScore >= 70) return 'Rapidly Growing';
  if (score >= 70) return 'Trending';
  if (freshnessScore >= 80 && score >= 50) return 'Emerging';
  if (score >= 40) return 'Stable';
  return 'Declining';
}

export async function runTrendDiscoveryForWorkspace(
  workspaceId: string,
  userId: string,
  force = false
) {
  // Cooldown cache: skip duplicate YouTube API calls if a successful run completed within 15 minutes
  if (!force) {
    const recent = await prisma.researchJob.findFirst({
      where: {
        workspaceId,
        status: 'SUCCESS',
        completedAt: { gte: new Date(Date.now() - 15 * 60 * 1000) },
      },
      orderBy: { completedAt: 'desc' },
    });
    if (recent) {
      return {
        itemsCollected: recent.itemsCollected,
        trendsDetected: recent.trendsDetected,
        cached: true,
      };
    }
  }

  const job = await prisma.researchJob.create({
    data: { workspaceId, status: 'RUNNING' },
  });

  try {
    // 1. Load user preferences, topics, and niche brief from PostgreSQL
    const [prefRow, topicRow, nicheBrief] = await Promise.all([
      prisma.onboardingPreference.findFirst({ where: { workspaceId, userId } }),
      prisma.onboardingTopic.findFirst({ where: { workspaceId, userId } }),
      prisma.nicheBrief.findFirst({ where: { workspaceId, isCurrent: true } }),
    ]);

    const prefs = (prefRow?.data || {}) as Record<string, unknown>;
    const topics = (topicRow?.data || {}) as Record<string, unknown>;

    const niche = String(prefs.mainNiche || nicheBrief?.category || 'Technology');
    const industry = String(prefs.industry || '');
    const interests = Array.isArray(topics.interests) ? (topics.interests as string[]) : [];
    const customTopics = Array.isArray(topics.customTopics) ? (topics.customTopics as string[]) : [];
    const keywordsToTrack = Array.isArray(topics.keywordsToTrack) ? (topics.keywordsToTrack as string[]) : [];

    // 2. Generate personalized research keywords
    const keywords = await generateKeywordsWithAI({
      niche,
      industry,
      interests,
      customTopics,
      keywordsToTrack,
    });

    const activeKeywords = keywords.length > 0 ? keywords : [niche];

    for (const kw of activeKeywords) {
      await prisma.researchKeyword.upsert({
        where: { workspaceId_keyword: { workspaceId, keyword: kw } },
        create: { workspaceId, userId, keyword: kw, source: 'ai' },
        update: { isActive: true },
      });
    }

    // 3. Collect real YouTube data for each keyword (respecting quota)
    let itemsCollected = 0;
    const collectedByKeyword: Record<
      string,
      Array<{ title: string; url: string; views: number; likes: number; comments: number; publishedAt: Date }>
    > = {};

    for (const kw of activeKeywords.slice(0, 4)) {
      const quota = reserveQuota('YOUTUBE', 100);
      if (!quota.allowed) break;

      const results = await searchYouTubeTrends({ query: kw, maxResults: 8 });
      collectedByKeyword[kw] = [];

      for (const item of results) {
        if (!item.id || !item.title) continue;
        const pubDate = item.publishedAt ? new Date(item.publishedAt) : new Date();

        await prisma.collectedContent.upsert({
          where: {
            workspaceId_platform_externalId: {
              workspaceId,
              platform: 'YOUTUBE',
              externalId: item.id,
            },
          },
          create: {
            workspaceId,
            platform: 'YOUTUBE',
            externalId: item.id,
            title: item.title,
            author: item.channelTitle || null,
            sourceUrl: item.url,
            publishedAt: pubDate,
            views: item.viewCount,
            likes: item.likeCount,
            comments: item.commentCount,
            keywords: [kw],
            format: 'video',
          },
          update: {
            views: item.viewCount,
            likes: item.likeCount,
            comments: item.commentCount,
            collectedAt: new Date(),
          },
        });

        collectedByKeyword[kw].push({
          title: item.title,
          url: item.url,
          views: item.viewCount,
          likes: item.likeCount,
          comments: item.commentCount,
          publishedAt: pubDate,
        });
        itemsCollected++;
      }
    }

    // 4. Score & cluster each keyword group using weighted algorithm:
    // 30% relevance + 25% engagement + 25% growth/velocity + 10% freshness + 10% source frequency
    let trendsDetected = 0;
    const now = Date.now();

    for (const [kw, items] of Object.entries(collectedByKeyword)) {
      if (items.length === 0) continue;

      const avgViews = items.reduce((s, i) => s + i.views, 0) / items.length;
      const avgEngagement = items.reduce((s, i) => s + i.likes + i.comments * 2, 0) / items.length;
      const avgAgeDays =
        items.reduce((s, i) => s + Math.max(0.1, (now - i.publishedAt.getTime()) / 86400000), 0) /
        items.length;

      const relevanceScore = 85; // Matched directly to user's preference-derived keyword
      const engagementScore = Math.min(100, Math.round((Math.log10(avgEngagement + 1) / 5) * 100));
      const velocityScore = Math.min(100, Math.round((Math.log10(avgViews / avgAgeDays + 1) / 5) * 100));
      const freshnessScore = Math.max(10, Math.min(100, Math.round(100 - avgAgeDays * 5)));
      const sourceFreqScore = Math.min(100, items.length * 15);

      const trendScore = Math.round(
        relevanceScore * 0.3 +
          engagementScore * 0.25 +
          velocityScore * 0.25 +
          freshnessScore * 0.1 +
          sourceFreqScore * 0.1
      );

      const confidenceScore = Math.min(100, Math.round(40 + items.length * 7));
      const classification = classifyScore(trendScore, freshnessScore);

      const ai = await summarizeTrendWithAI({
        topic: kw,
        niche,
        sampleTitles: items.slice(0, 5).map((i) => i.title),
      });

      await prisma.discoveredTrend.create({
        data: {
          workspaceId,
          userId,
          title: kw,
          summary: ai.summary,
          classification,
          trendScore,
          confidenceScore,
          growthPercent: Number((velocityScore * 0.4).toFixed(1)),
          platforms: ['YOUTUBE'],
          recommendedFormat: 'Short / Explainer Video',
          suggestedHooks: ai.hooks,
          sourceUrls: items.slice(0, 4).map((i) => i.url),
        },
      });
      trendsDetected++;
    }

    await prisma.researchJob.update({
      where: { id: job.id },
      data: {
        status: 'SUCCESS',
        itemsCollected,
        trendsDetected,
        completedAt: new Date(),
      },
    });

    return { itemsCollected, trendsDetected };
  } catch (err) {
    await prisma.researchJob.update({
      where: { id: job.id },
      data: {
        status: 'FAILED',
        errorMessage: (err as Error).message,
        completedAt: new Date(),
      },
    });
    throw err;
  }
}
