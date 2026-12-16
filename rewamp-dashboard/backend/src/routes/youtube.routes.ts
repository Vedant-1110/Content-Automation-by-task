import { Router, Response } from 'express';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { uploadYouTubeVideo } from '../services/google-oauth.service.js';

import workspace from './youtube-workspace.js';
const router = Router();
router.use(requireAuth); router.use(workspace);

router.post('/publish', requireRole('ADMIN', 'STRATEGIST', 'USER'), async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { packageId, socialAccountId, approved, videoDataUri, title, description, tags = [], categoryId, privacyStatus = 'private', publishAt, madeForKids = false, notifySubscribers = true } = req.body as Record<string, unknown>;
    if (approved !== true) { res.status(400).json({ error: 'Explicit approval is required before uploading to YouTube.' }); return; }
    if (typeof packageId !== 'string' || typeof socialAccountId !== 'string' || typeof videoDataUri !== 'string') { res.status(400).json({ error: 'packageId, socialAccountId, and a video file are required.' }); return; }
    const [pkg, account] = await Promise.all([prisma.contentPackage.findFirst({ where: { id: packageId, workspaceId: req.user!.workspaceId } }), prisma.socialAccount.findFirst({ where: { id: socialAccountId, workspaceId: req.user!.workspaceId, platform: 'YOUTUBE', connectionType: 'OAUTH_AUTHORIZED' } })]);
    if (!pkg) { res.status(404).json({ error: 'Content package not found.' }); return; }
    if (!account) { res.status(409).json({ error: 'Choose an OAuth-authorized YouTube channel with the youtube.upload permission.' }); return; }
    const match = /^data:([^;]+);base64,(.+)$/.exec(videoDataUri);
    if (!match || !match[1].startsWith('video/')) { res.status(400).json({ error: 'Upload a valid video file.' }); return; }
    const bytes = Buffer.from(match[2], 'base64');
    if (!bytes.length || bytes.length > 70 * 1024 * 1024) { res.status(400).json({ error: 'Video must be between 1 byte and 70 MB for this direct upload endpoint.' }); return; }
    const result = await uploadYouTubeVideo({ socialAccountId: account.id, title: typeof title === 'string' ? title : pkg.title, description: typeof description === 'string' ? description : pkg.captionText, tags: Array.isArray(tags) ? tags.filter((tag): tag is string => typeof tag === 'string').slice(0, 30) : pkg.seoKeywords, categoryId: typeof categoryId === 'string' ? categoryId : undefined, privacyStatus: ['public', 'private', 'unlisted'].includes(String(privacyStatus)) ? privacyStatus as 'public' | 'private' | 'unlisted' : 'private', publishAt: typeof publishAt === 'string' && publishAt ? publishAt : undefined, madeForKids: Boolean(madeForKids), notifySubscribers: Boolean(notifySubscribers), mimeType: match[1], data: bytes });
    await prisma.contentPackage.update({ where: { id: pkg.id }, data: { status: 'PUBLISHED', captionText: typeof description === 'string' ? description : pkg.captionText, strategyJson: { ...((pkg.strategyJson as object | null) || {}), youtubeVideoId: result.videoId, youtubeUrl: result.url, publishingStatus: result.status } } });
    res.status(201).json({ result });
  } catch (err) { console.error('YouTube publish error:', err); res.status(500).json({ error: (err as Error).message || 'YouTube upload failed.' }); }
});
export default router;

