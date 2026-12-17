import { Router, Response } from 'express';
import { prisma } from '../utils/prisma.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { generateAIImages, generateThumbnailConcept } from '../services/ai-image.service.js';

const router = Router();
router.use(requireAuth);

const PRESETS: Record<string, { width: number; height: number }> = {
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 1080, height: 1920 },
  '1:1': { width: 1080, height: 1080 },
  '4:5': { width: 1080, height: 1350 },
};

router.get('/', async (req: AuthRequest, res: Response): Promise<void> => {
  const thumbnails = await prisma.thumbnailAsset.findMany({
    where: { workspaceId: req.user!.workspaceId },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });
  res.json({ thumbnails });
});

router.post('/generate', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const {
      title,
      topic,
      scriptText,
      style = 'Automatic',
      aspectRatio = '16:9',
      variations = 2,
      customPrompt,
      contentPackageId,
    } = req.body as {
      title?: string;
      topic?: string;
      scriptText?: string;
      style?: string;
      aspectRatio?: string;
      variations?: number;
      customPrompt?: string;
      contentPackageId?: string;
    };

    if (!title?.trim()) {
      res.status(400).json({ error: 'Video title is required' });
      return;
    }

    const dims = PRESETS[aspectRatio] || PRESETS['16:9'];
    const concept = await generateThumbnailConcept({
      title: title.trim(),
      topic,
      scriptText,
      style,
      customPrompt,
    });

    const result = await generateAIImages({
      prompt: concept.visualPrompt,
      aspectRatio,
      count: variations,
    });

    const created = await Promise.all(
      result.images.map((imgUrl) =>
        prisma.thumbnailAsset.create({
          data: {
            workspaceId: req.user!.workspaceId,
            userId: req.user!.id,
            contentPackageId: contentPackageId || null,
            title: title.trim(),
            headline: concept.headline,
            prompt: concept.visualPrompt,
            provider: result.provider,
            model: result.model,
            style,
            width: dims.width,
            height: dims.height,
            aspectRatio,
            imageUrl: imgUrl,
            editConfigJson: {
              textX: 8,
              textY: 42,
              fontSize: 56,
              textColor: '#ffffff',
              shadow: true,
              brightness: 100,
              contrast: 105,
              saturate: 105,
            },
          },
        })
      )
    );

    res.status(201).json({ thumbnails: created, concept });
  } catch (err) {
    console.error('AI thumbnail generation error:', err);
    res.status(400).json({ error: (err as Error).message || 'Thumbnail generation failed' });
  }
});

router.patch('/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  const id = String(req.params.id);
  const existing = await prisma.thumbnailAsset.findFirst({
    where: { id, workspaceId: req.user!.workspaceId },
  });
  if (!existing) {
    res.status(404).json({ error: 'Thumbnail not found' });
    return;
  }

  const { headline, editConfigJson } = req.body as {
    headline?: string;
    editConfigJson?: Record<string, unknown>;
  };

  const updated = await prisma.thumbnailAsset.update({
    where: { id },
    data: {
      ...(headline !== undefined ? { headline } : {}),
      ...(editConfigJson !== undefined ? { editConfigJson: editConfigJson as object } : {}),
    },
  });
  res.json({ thumbnail: updated });
});

router.delete('/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  await prisma.thumbnailAsset.deleteMany({
    where: { id: String(req.params.id), workspaceId: req.user!.workspaceId },
  });
  res.json({ ok: true });
});

export default router;
