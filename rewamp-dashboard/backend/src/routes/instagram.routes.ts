import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth } from '../middleware/auth.js';
import { fetchInstagramHashtagReelsViaApify } from '../trending/connectors/instagram.connector.js';
import { fetchMetaInstagramHashtagTrends } from '../services/meta-instagram-trends.service.js';
import { redactProviderSecrets } from '../trending/types.js';
import {
  cancelScheduledInstagramReel,
  listScheduledInstagramReels,
  publishInstagramReel,
  scheduleInstagramReel,
} from '../services/instagram.service.js';
import workspace from './instagram-workspace.js';

const router = Router();

const instagramLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Too many Instagram API requests. Please try again shortly.' },
});

router.post('/upload-reel', requireAuth, instagramLimiter, async (req, res) => {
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

router.get('/scheduled-reels', requireAuth, instagramLimiter, (_req, res) => {
  try {
    const jobs = listScheduledInstagramReels();
    res.json({ ok: true, jobs });
  } catch (err) {
    res.status(500).json({ ok: false, error: (err as Error).message });
  }
});

router.delete('/scheduled-reels/:id', requireAuth, instagramLimiter, (req, res) => {
  try {
    const removed = cancelScheduledInstagramReel(String(req.params.id));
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

router.get('/trending-reels', requireAuth, instagramLimiter, async (req, res) => {
  try {
    const rawNiche = String(req.query.niche || '').trim();
    const explicitQ = String(req.query.hashtag || req.query.q || '').trim();
    const hashtag = explicitQ || NICHE_HASHTAGS[rawNiche.toLowerCase()] || rawNiche || 'trending';
    const mode = req.query.mode === 'recent' ? 'recent_media' : 'top_media';
    const providerMode = (process.env.IG_TREND_PROVIDER_MODE || 'meta_only').toLowerCase();
    const workspaceId = (req as { user?: { workspaceId?: string } }).user?.workspaceId;

    if (providerMode !== 'apify_only' && workspaceId) {
      try {
        const metaResult = await fetchMetaInstagramHashtagTrends({
          workspaceId,
          explicitQuery: explicitQ || undefined,
          niche: rawNiche || undefined,
          limit: 20,
        });
        if (metaResult.items.length > 0 || providerMode === 'meta_only') {
          res.json({
            ok: true,
            hashtag: metaResult.hashtagsSearched[0] || hashtag,
            hashtagsSearched: metaResult.hashtagsSearched,
            mode,
            isLive: true,
            cached: metaResult.cached,
            provider: 'META_GRAPH_API',
            reels: metaResult.items.map((item) => ({
              id: item.id,
              media_type: item.mediaType,
              permalink: item.permalink,
              caption: item.caption,
              like_count: item.likeCount,
              comments_count: item.commentCount,
              view_count: item.viewCount,
              timestamp: item.publishedAt,
              fetched_at: item.fetchedAt,
              provider: 'META_GRAPH_API',
            })),
          });
          return;
        }
      } catch (metaErr) {
        console.warn('[IG Trends] Meta Graph API fallback:', (metaErr as Error).message);
        if (providerMode === 'meta_only') {
          res.status(502).json({ error: (metaErr as Error).message || 'Meta Instagram trend discovery failed.' });
          return;
        }
      }
    }

    const token = process.env.APIFY_API_TOKEN?.trim();
    if (!token) {
      res.json({ ok: true, hashtag, mode, isLive: false, provider: 'unconfigured', reels: [] });
      return;
    }

    const { reels: items } = await fetchInstagramHashtagReelsViaApify(hashtag);
    const reels = items.map((item, index) => {
      const likes = item.likesCount || 0;
      const comments = item.commentsCount || 0;
      const views = item.videoPlayCount || item.videoViewCount || 0;
      return {
        id: item.id || item.shortCode || `apify_${index}`,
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
    }).sort((a, b) => b.score - a.score).slice(0, 10);
    res.json({ ok: true, hashtag, mode, isLive: true, provider: 'apify', reels });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: redactProviderSecrets((err as Error).message || 'Trending reels provider failed'),
    });
  }
});

router.use(workspace);

export default router;
