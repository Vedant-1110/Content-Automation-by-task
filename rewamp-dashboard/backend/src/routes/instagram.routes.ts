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

export default router;
