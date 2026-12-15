import { Router } from 'express';
import { getKeywordTrends, getTrendingNow } from '../services/trends.service.js';

const router = Router();

router.get('/trending', async (req, res) => {
  try {
    const geo = typeof req.query.geo === 'string' && req.query.geo.trim() ? req.query.geo.trim().toUpperCase() : 'IN';
    const hours = typeof req.query.hours === 'string' ? Number(req.query.hours) || 24 : 24;
    const categoryId = typeof req.query.category === 'string' && req.query.category.trim() ? req.query.category.trim() : undefined;
    const data = await getTrendingNow(geo, hours, categoryId);
    res.json({ ok: true, ...data });
  } catch (err) {
    res.status(500).json({ ok: false, error: (err as Error).message });
  }
});

router.get('/search', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) {
      res.status(400).json({ ok: false, error: 'Query parameter "q" is required' });
      return;
    }
    const geo = typeof req.query.geo === 'string' && req.query.geo.trim() ? req.query.geo.trim().toUpperCase() : 'IN';
    const data = await getKeywordTrends(q, geo);
    res.json({ ok: true, ...data });
  } catch (err) {
    res.status(500).json({ ok: false, error: (err as Error).message });
  }
});

export default router;
