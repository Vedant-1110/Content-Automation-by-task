import { Router, Response } from 'express';
import { Platform } from '@prisma/client';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { generateCompleteContentPackage } from '../services/content-orchestrator.service.js';

const router = Router();
router.use(requireAuth);

router.get('/packages', async (req: AuthRequest, res: Response): Promise<void> => {
  const packages = await prisma.contentPackage.findMany({
    where: { workspaceId: req.user!.workspaceId },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });
  res.json({ packages });
});

router.post('/generate', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { trendId, topic, platform, format } = req.body as {
      trendId?: string;
      topic?: string;
      platform?: Platform;
      format?: string;
    };
    const pkg = await generateCompleteContentPackage({
      workspaceId: req.user!.workspaceId,
      userId: req.user!.id,
      trendId,
      topic,
      platform,
      format,
    });
    res.status(201).json({ package: pkg });
  } catch (err) {
    console.error('Generate content package error:', err);
    res.status(500).json({ error: (err as Error).message || 'Failed to generate content package' });
  }
});

router.patch('/packages/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  const id = String(req.params.id);
  const existing = await prisma.contentPackage.findFirst({
    where: { id, workspaceId: req.user!.workspaceId },
  });
  if (!existing) {
    res.status(404).json({ error: 'Content package not found' });
    return;
  }

  const { title, scriptText, captionText, status } = req.body as {
    title?: string;
    scriptText?: string;
    captionText?: string;
    status?: string;
  };

  const updated = await prisma.contentPackage.update({
    where: { id },
    data: {
      ...(title !== undefined ? { title } : {}),
      ...(scriptText !== undefined ? { scriptText } : {}),
      ...(captionText !== undefined ? { captionText } : {}),
      ...(status !== undefined ? { status } : {}),
    },
  });
  res.json({ package: updated });
});

router.get('/packages/:id/thumbnail.svg', async (req: AuthRequest, res: Response): Promise<void> => {
  const pkg = await prisma.contentPackage.findFirst({
    where: { id: String(req.params.id), workspaceId: req.user!.workspaceId },
  });
  if (!pkg?.thumbnailSvg) {
    res.status(404).send('Thumbnail not found');
    return;
  }
  res.setHeader('Content-Type', 'image/svg+xml');
  res.setHeader('Content-Disposition', `attachment; filename="thumbnail-${pkg.id}.svg"`);
  res.send(pkg.thumbnailSvg);
});

router.get('/packages/:id/subtitles.srt', async (req: AuthRequest, res: Response): Promise<void> => {
  const pkg = await prisma.contentPackage.findFirst({
    where: { id: String(req.params.id), workspaceId: req.user!.workspaceId },
  });
  if (!pkg?.subtitlesSrt) {
    res.status(404).send('Subtitles not found');
    return;
  }
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="subtitles-${pkg.id}.srt"`);
  res.send(pkg.subtitlesSrt);
});

router.get('/brand-kit', async (req: AuthRequest, res: Response): Promise<void> => {
  const kit = await prisma.brandKit.findUnique({
    where: { workspaceId: req.user!.workspaceId },
  });
  res.json({ brandKit: kit });
});

router.put('/brand-kit', async (req: AuthRequest, res: Response): Promise<void> => {
  const { brandName, primaryColor, secondaryColor, voice } = req.body as {
    brandName?: string;
    primaryColor?: string;
    secondaryColor?: string;
    voice?: string;
  };
  const kit = await prisma.brandKit.upsert({
    where: { workspaceId: req.user!.workspaceId },
    create: {
      workspaceId: req.user!.workspaceId,
      brandName: brandName || 'My Brand',
      primaryColor: primaryColor || '#4f46e5',
      secondaryColor: secondaryColor || '#0f172a',
      voice: voice || 'Professional & Engaging',
    },
    update: {
      ...(brandName ? { brandName } : {}),
      ...(primaryColor ? { primaryColor } : {}),
      ...(secondaryColor ? { secondaryColor } : {}),
      ...(voice ? { voice } : {}),
    },
  });
  res.json({ brandKit: kit });
});

export default router;
