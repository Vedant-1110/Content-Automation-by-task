import { Router, Response } from 'express';
import { Platform } from '@prisma/client';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { generateCompleteContentPackage } from '../services/content-orchestrator.service.js';
import {
  generateThumbnailWithFfmpeg,
  getMediaRootDir,
} from '../services/ffmpeg-media.service.js';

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
    const { trendId, topic, description, platform, format } = req.body as {
      trendId?: string;
      topic?: string;
      description?: string;
      platform?: Platform;
      format?: string;
    };
    const pkg = await generateCompleteContentPackage({
      workspaceId: req.user!.workspaceId,
      userId: req.user!.id,
      trendId,
      topic,
      description,
      platform,
      format,
    });
    const strategy = (pkg.strategyJson as Record<string, unknown> | null) || {};
    res.status(201).json({
      package: pkg,
      aiUsed: Boolean(strategy.aiUsed),
      aiNote: typeof strategy.aiNote === 'string' ? strategy.aiNote : undefined,
    });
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

router.get('/packages/:id/thumbnail.png', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const pkg = await prisma.contentPackage.findFirst({
      where: { id: String(req.params.id), workspaceId: req.user!.workspaceId },
    });
    if (!pkg) {
      res.status(404).send('Content package not found');
      return;
    }

    const existingFilePath = path.join(getMediaRootDir(), pkg.id, 'thumbnail.png');
    let filePath = existingFilePath;

    if (!existsSync(existingFilePath)) {
      const brandKit = await prisma.brandKit.findUnique({
        where: { workspaceId: req.user!.workspaceId },
      });
      const existingStrategy = (pkg.strategyJson as Record<string, unknown> | null) || {};
      const savedPrompt =
        typeof existingStrategy.thumbnailPrompt === 'string'
          ? existingStrategy.thumbnailPrompt
          : undefined;

      const generated = await generateThumbnailWithFfmpeg({
        packageId: pkg.id,
        headline: pkg.title,
        backgroundPrompt: savedPrompt,
        brandName: brandKit?.brandName || 'Rewamp Creator',
        primaryColor: brandKit?.primaryColor || '#4f46e5',
        secondaryColor: brandKit?.secondaryColor || '#0f172a',
        width: pkg.platform === 'INSTAGRAM' ? 1080 : 1280,
        height: pkg.platform === 'INSTAGRAM' ? 1080 : 720,
      });
      filePath = generated.filePath;
    }

    if (!existsSync(filePath)) {
      res.status(500).send('Failed to generate PNG thumbnail');
      return;
    }

    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="thumbnail-${pkg.id}.png"`);
    }
    res.sendFile(filePath);
  } catch (err) {
    console.error('FFmpeg thumbnail.png error:', err);
    res.status(500).json({ error: (err as Error).message || 'Failed to generate PNG thumbnail' });
  }
});

router.post('/packages/:id/thumbnail', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const pkg = await prisma.contentPackage.findFirst({
      where: { id: String(req.params.id), workspaceId: req.user!.workspaceId },
    });
    if (!pkg) {
      res.status(404).json({ error: 'Content package not found' });
      return;
    }

    const { prompt, title } = req.body as { prompt?: string; title?: string };
    const brandKit = await prisma.brandKit.findUnique({
      where: { workspaceId: req.user!.workspaceId },
    });

    const headline = title?.trim() || pkg.title;
    const result = await generateThumbnailWithFfmpeg({
      packageId: pkg.id,
      headline,
      backgroundPrompt: prompt,
      brandName: brandKit?.brandName || 'Rewamp Creator',
      primaryColor: brandKit?.primaryColor || '#4f46e5',
      secondaryColor: brandKit?.secondaryColor || '#0f172a',
      width: pkg.platform === 'INSTAGRAM' ? 1080 : 1280,
      height: pkg.platform === 'INSTAGRAM' ? 1080 : 720,
    });

    const existingStrategy = (pkg.strategyJson as Record<string, unknown> | null) || {};
    const updated = await prisma.contentPackage.update({
      where: { id: pkg.id },
      data: {
        ...(title?.trim() ? { title: title.trim() } : {}),
        strategyJson: {
          ...existingStrategy,
          thumbnailUrl: result.imageUrl,
          thumbnailPrompt: prompt?.trim() || '',
          usedAiBackground: result.usedAiBackground,
        },
      },
    });

    res.json({
      package: updated,
      thumbnailUrl: result.imageUrl,
      usedAiBackground: result.usedAiBackground,
      resolvedPrompt: result.resolvedPrompt,
      ...(result.aiError ? { aiError: result.aiError } : {}),
    });
  } catch (err) {
    console.error('Generate FFmpeg thumbnail error:', err);
    res.status(500).json({ error: (err as Error).message || 'Failed to generate thumbnail' });
  }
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
