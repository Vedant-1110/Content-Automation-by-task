import { Router } from 'express';
import {
  cancelScheduledInstagramReel,
  listScheduledInstagramReels,
  publishInstagramReel,
  scheduleInstagramReel,
} from '../services/instagram.service.js';

const router = Router();

router.post('/upload-reel', async (req, res) => {
  try {
    const { videoUrl, videoDataUri, caption, scheduledAt } = req.body as {
      videoUrl?: string;
      videoDataUri?: string;
      caption?: string;
      scheduledAt?: string;
    };

    if (scheduledAt && scheduledAt.trim()) {
      const targetTime = new Date(scheduledAt).getTime();
      if (Number.isNaN(targetTime)) {
        res.status(400).json({ ok: false, error: 'Invalid scheduledAt date/time' });
        return;
      }
      if (targetTime > Date.now()) {
        const job = await scheduleInstagramReel({
          videoUrl,
          videoDataUri,
          caption,
          scheduledAt,
        });
        res.json({ ok: true, scheduled: true, job, cloudinaryUrl: job.cloudinaryUrl });
        return;
      }
    }

    const result = await publishInstagramReel({ videoUrl, videoDataUri, caption });
    res.json({ ok: true, scheduled: false, ...result });
  } catch (err) {
    res.status(500).json({ ok: false, error: (err as Error).message });
  }
});

router.get('/scheduled-reels', (_req, res) => {
  try {
    const jobs = listScheduledInstagramReels();
    res.json({ ok: true, jobs });
  } catch (err) {
    res.status(500).json({ ok: false, error: (err as Error).message });
  }
});

router.delete('/scheduled-reels/:id', (req, res) => {
  try {
    const removed = cancelScheduledInstagramReel(req.params.id);
    if (!removed) {
      res.status(404).json({ ok: false, error: 'Scheduled reel not found or already processing/published' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: (err as Error).message });
  }
});

const NICHE_HASHTAGS: Record<string, string> = {
  finance: 'finance',
  fitness: 'fitness',
  tech: 'tech',
  marketing: 'digitalmarketing',
  travel: 'travel',
};

function scoreReel(likeCount = 0, commentsCount = 0, viewCount = 0) {
  return Math.round(viewCount * 0.1) + likeCount + commentsCount * 3;
}

function getDemoTrendingReels(hashtag: string) {
  const base = [
    { caption: `5 ${hashtag} habits that changed everything in 2026`, likes: 48200, comments: 1420, views: 620000, user: 'wealthwithalex', hoursAgo: 4 },
    { caption: `Stop making this #1 ${hashtag} mistake`, likes: 39100, comments: 2150, views: 510000, user: 'smartmoney.io', hoursAgo: 6 },
    { caption: `How I started with ${hashtag} from scratch`, likes: 31500, comments: 890, views: 410000, user: 'dailyfinance', hoursAgo: 9 },
    { caption: `The truth about ${hashtag} nobody talks about`, likes: 27800, comments: 1640, views: 380000, user: 'investorbrief', hoursAgo: 12 },
    { caption: `3 tools I use daily for ${hashtag}`, likes: 24300, comments: 610, views: 295000, user: 'fintechinsider', hoursAgo: 15 },
    { caption: `Beginner's guide to ${hashtag} in 60 seconds`, likes: 19800, comments: 540, views: 240000, user: 'moneyclarity', hoursAgo: 18 },
    { caption: `Why most people fail at ${hashtag}`, likes: 17600, comments: 920, views: 215000, user: 'compoundclub', hoursAgo: 20 },
    { caption: `My 2026 ${hashtag} breakdown (step by step)`, likes: 15200, comments: 430, views: 185000, user: 'budgetblueprint', hoursAgo: 22 },
    { caption: `Save this ${hashtag} checklist for later`, likes: 12900, comments: 310, views: 150000, user: 'richhabits', hoursAgo: 26 },
    { caption: `Quick ${hashtag} tip you can apply today`, likes: 10400, comments: 280, views: 120000, user: 'cashflowlab', hoursAgo: 30 },
  ];

  return base
    .map((item, idx) => ({
      id: `demo_${hashtag}_${idx + 1}`,
      media_type: 'VIDEO',
      permalink: `https://www.instagram.com/explore/tags/${encodeURIComponent(hashtag)}/`,
      caption: `${item.caption} #${hashtag} #reels`,
      like_count: item.likes,
      comments_count: item.comments,
      view_count: item.views,
      owner_username: item.user,
      timestamp: new Date(Date.now() - item.hoursAgo * 3600 * 1000).toISOString(),
      score: scoreReel(item.likes, item.comments, item.views),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
}

router.get('/trending-reels', async (req, res) => {
  try {
    const rawNiche = String(req.query.niche || 'finance')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '');
    const hashtag = NICHE_HASHTAGS[rawNiche] || rawNiche || 'finance';
    const mode = req.query.mode === 'recent' ? 'recent_media' : 'top_media';

    const apifyToken = process.env.APIFY_API_TOKEN || '';
    const isLive = Boolean(apifyToken);

    if (!isLive) {
      res.json({ ok: true, hashtag, mode, isLive: false, provider: 'demo', reels: getDemoTrendingReels(hashtag) });
      return;
    }

    const apifyUrl = `https://api.apify.com/v2/acts/apify~instagram-hashtag-scraper/run-sync-get-dataset-items?token=${encodeURIComponent(apifyToken)}`;
    const apifyRes = await fetch(apifyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hashtags: [hashtag],
        resultsType: 'reels',
        resultsLimit: 20,
      }),
    });

    const items = (await apifyRes.json()) as Array<{
      id?: string;
      shortCode?: string;
      url?: string;
      caption?: string;
      likesCount?: number;
      commentsCount?: number;
      videoPlayCount?: number;
      videoViewCount?: number;
      ownerUsername?: string;
      timestamp?: string;
    }>;

    if (!apifyRes.ok || !Array.isArray(items)) {
      throw new Error('Failed to fetch trending reels from Apify');
    }

    const reels = items
      .map((item, idx) => {
        const likes = item.likesCount || 0;
        const comments = item.commentsCount || 0;
        const views = item.videoPlayCount || item.videoViewCount || 0;
        return {
          id: item.id || item.shortCode || `apify_${idx}`,
          media_type: 'VIDEO',
          permalink: item.url || (item.shortCode ? `https://www.instagram.com/reel/${item.shortCode}/` : '#'),
          caption: item.caption || '',
          like_count: likes,
          comments_count: comments,
          view_count: views,
          owner_username: item.ownerUsername || '',
          timestamp: item.timestamp || new Date().toISOString(),
          score: scoreReel(likes, comments, views),
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);

    res.json({ ok: true, hashtag, mode, isLive: true, provider: 'apify', reels });
  } catch (err) {
    res.status(500).json({ ok: false, error: (err as Error).message });
  }
});

export default router;