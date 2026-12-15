import { Router } from 'express';
import { publishInstagramReel } from '../services/instagram.service.js';

const router = Router();

router.post('/upload-reel', async (req, res) => {
  try {
    const { videoUrl, videoDataUri, caption } = req.body as {
      videoUrl?: string;
      videoDataUri?: string;
      caption?: string;
    };

    const result = await publishInstagramReel({ videoUrl, videoDataUri, caption });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ ok: false, error: (err as Error).message });
  }
});

export default router;
