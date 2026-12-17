import { Router } from 'express';
import {
  cancelScheduledInstagramReel,
  listScheduledInstagramReels,
  publishInstagramReel,
  scheduleInstagramReel,
} from '../services/instagram.service.js';
import workspace from './instagram-workspace.js';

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
  finance: 'finance', fitness: 'fitness', tech: 'tech', marketing: 'digitalmarketing', travel: 'travel',
};

function scoreReel(likes = 0, comments = 0, views = 0) {
  return Math.round(views * 0.1) + likes + comments * 3;
}

router.get('/trending-reels', async (req, res) => {
  try {
    const rawNiche = String(req.query.niche || 'finance').toLowerCase().replace(/[^a-z0-9_]/g, '');
    const hashtag = NICHE_HASHTAGS[rawNiche] || rawNiche || 'finance';
    const mode = req.query.mode === 'recent' ? 'recent_media' : 'top_media';
    const token = process.env.APIFY_API_TOKEN?.trim();
    if (!token) {
      res.json({ ok: true, hashtag, mode, isLive: false, provider: 'unconfigured', reels: [] });
      return;
    }

    const apifyUrl = `https://api.apify.com/v2/acts/apify~instagram-hashtag-scraper/run-sync-get-dataset-items?token=${encodeURIComponent(token)}`;
    const response = await fetch(apifyUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hashtags: [hashtag], resultsType: 'reels', resultsLimit: 20 }),
    });
    const items = await response.json() as Array<{ id?: string; shortCode?: string; url?: string; caption?: string; likesCount?: number; commentsCount?: number; videoPlayCount?: number; videoViewCount?: number; ownerUsername?: string; timestamp?: string }>;
    if (!response.ok || !Array.isArray(items)) throw new Error('Failed to fetch trending reels from Apify');
    const reels = items.map((item, index) => {
      const likes = item.likesCount || 0; const comments = item.commentsCount || 0; const views = item.videoPlayCount || item.videoViewCount || 0;
      return { id: item.id || item.shortCode || `apify_${index}`, media_type: 'VIDEO', permalink: item.url || (item.shortCode ? `https://www.instagram.com/reel/${item.shortCode}/` : '#'), caption: item.caption || '', like_count: likes, comments_count: comments, view_count: views, owner_username: item.ownerUsername || '', timestamp: item.timestamp || new Date().toISOString(), score: scoreReel(likes, comments, views) };
    }).sort((a, b) => b.score - a.score).slice(0, 10);
    res.json({ ok: true, hashtag, mode, isLive: true, provider: 'apify', reels });
  } catch (err) {
    res.status(502).json({ ok: false, error: (err as Error).message || 'Trending reels provider failed' });
  }
});

router.use(workspace);

export default router;
