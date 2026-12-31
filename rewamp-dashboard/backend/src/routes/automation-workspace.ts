import { Router, Response } from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import multer from 'multer';
import { z } from 'zod';
import { prisma, withDbRetry } from '../utils/prisma.js';
import { appendHashtagsToText } from '../utils/hashtags.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import {
  reconcileDueScheduledDrafts,
  registerHistoryCacheInvalidator,
} from '../services/scheduled-reconciler.service.js';
import { uploadYouTubeVideo } from '../services/google-oauth.service.js';
import { publishInstagramReel, scheduleInstagramReel, uploadVideoToCloudinary } from '../services/instagram.service.js';
import { publishFacebookPost, publishFacebookVideo } from '../services/facebook.service.js';
import { extractVideoFrames, getMediaRootDir, normalizeCoverAspect, probeVideoDimensions } from '../services/ffmpeg-media.service.js';
import { isLocalOrPrivateUrl, resolveLocalDraftVideo, resolveLocalThumbnail } from '../services/media-asset.service.js';
import { searchYouTubeTrends } from '../services/youtube.service.js';
import { filterDedupeAndRankIdeas, type IdeaSortOption } from '../services/idea-ranking.service.js';
import {
  generateAutomationMetadata,
  generateAutomationScripts,
  generateAutomationThumbnail,
  loadCreatorContext,
} from '../services/automation-creative.service.js';
import { emitNotification } from '../services/notification.service.js';
import { captureWorkspaceSnapshots } from '../services/analytics-snapshots.service.js';
import { syncProjectPublishState } from '../services/production-planner.service.js';
import { geminiJson } from '../utils/gemini.js';

const router = Router();
router.use(requireAuth);
const videoUpload = multer({
  dest: os.tmpdir(),
  limits: {
    fileSize: 2 * 1024 * 1024 * 1024, // 2 GB video
    fieldSize: 50 * 1024 * 1024, // 50 MB for JSON payload with thumbnails
  },
});

const targetSchema = z.object({
  youtube: z.object({
    accountId: z.string().min(1),
    privacyStatus: z.enum(['private', 'unlisted', 'public']).default('private'),
    isShort: z.boolean().default(false),
    madeForKids: z.boolean().default(false),
    synthetic: z.boolean().default(false),
    notifySubscribers: z.boolean().default(true),
    scheduleAt: z.string().datetime().optional(),
    categoryId: z.string().optional(),
    tags: z.array(z.string()).default([]),
  }).optional(),
  instagram: z.object({
    accountId: z.string().min(1),
    shareToFeed: z.boolean().default(true),
    scheduleAt: z.string().datetime().optional(),
  }).optional(),
  facebook: z.object({
    pageId: z.string().min(1),
    publishType: z.enum(['video', 'post']).default('video'),
    title: z.string().default(''),
    description: z.string().default(''),
    scheduleAt: z.string().datetime().optional(),
  }).optional(),
}).refine((value) => Boolean(value.youtube || value.instagram || value.facebook), {
  message: 'Select at least one target platform.',
});

const publishSchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(1).max(200),
  description: z.string().default(''),
  caption: z.string().default(''),
  tags: z.array(z.string()).default([]),
  hashtags: z.array(z.string()).default([]),
  facebookHashtags: z.array(z.string()).default([]),
  video: z.string().optional(),
  videoUrl: z.string().url().optional(),
  thumbnail: z.string().optional(),
  thumbnails: z.object({
    youtube: z.string().optional(),
    instagram: z.string().optional(),
    facebook: z.string().optional(),
  }).optional(),
  targets: targetSchema,
});

const draftSchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(1).max(200).default('Untitled video'),
  topic: z.string().default(''),
  script: z.string().default(''),
  youtubeScript: z.string().default(''),
  instagramScript: z.string().default(''),
  facebookScript: z.string().default(''),
  selectedPillar: z.string().default(''),
  audience: z.string().default(''),
  tone: z.string().default(''),
  language: z.string().default('English'),
  duration: z.string().default('60 seconds'),
  customCoverPrompt: z.string().default(''),
  canvasFormat: z.enum(['9:16', '16:9', '1:1']).default('16:9'),
  description: z.string().default(''),
  caption: z.string().default(''),
  tags: z.array(z.string()).default([]),
  hashtags: z.array(z.string()).default([]),
  facebookHashtags: z.array(z.string()).default([]),
  video: z.string().optional(),
  videoUrl: z.string().optional(),
  videoName: z.string().optional(),
  videoSize: z.number().optional(),
  thumbnail: z.string().optional(),
  thumbnailUrl: z.string().optional(),
  thumbnailPrompt: z.string().optional(),
  scriptSources: z
    .array(
      z.object({
        title: z.string(),
        publisher: z.string(),
        publishedAt: z.string().optional(),
        url: z.string(),
        claim: z.string(),
      })
    )
    .optional(),
  thumbnails: z.object({
    youtube: z.string().optional(),
    instagram: z.string().optional(),
    facebook: z.string().optional(),
  }).optional(),
  selectedRefs: z.array(z.unknown()).default([]),
  targets: z.record(z.string(), z.unknown()).default({}),
}).passthrough();

function dataUriToBuffer(dataUri: string) {
  const match = dataUri.match(/^data:(video\/[\w.+-]+);base64,(.+)$/);
  if (!match) throw new Error('Video must be a valid base64 video data URI.');
  return { mimeType: match[1], data: Buffer.from(match[2], 'base64') };
}

export function extractBase64Image(thumbnail?: string): { coverUrl?: string; coverDataUri?: string; buffer?: Buffer } {
  const trimmed = thumbnail?.trim();
  if (!trimmed) return {};
  if (/^https?:\/\//i.test(trimmed)) {
    return { coverUrl: trimmed };
  }
  if (trimmed.startsWith('/api/media/thumbnails/')) {
    return {};
  }
  const dataUriMatch = trimmed.match(/^data:image\/[\w.+-]+;base64,(.+)$/i);
  if (dataUriMatch) {
    return {
      coverDataUri: trimmed,
      buffer: Buffer.from(dataUriMatch[1], 'base64'),
    };
  }
  // Raw base64 fallback
  if (/^[A-Za-z0-9+/=\r\n]+$/.test(trimmed)) {
    return {
      coverDataUri: `data:image/jpeg;base64,${trimmed}`,
      buffer: Buffer.from(trimmed, 'base64'),
    };
  }
  return {};
}

async function account(req: AuthRequest, id: string, platform: 'YOUTUBE' | 'INSTAGRAM' | 'FACEBOOK') {
  const value = await prisma.socialAccount.findFirst({
    where: { id, workspaceId: req.user!.workspaceId, platform, status: 'ACTIVE' },
    select: { id: true, name: true, platform: true, connectionType: true, accountType: true, metadata: true, externalId: true },
  });
  if (!value) throw new Error(`${platform} account is not connected or active.`);
  return value;
}

function resultStatus(results: Record<string, unknown>) {
  const values = Object.values(results) as Array<{ status?: string }>;
  const success = values.filter((value) => value.status === 'success' || value.status === 'scheduled').length;
  return success === values.length ? 'completed' : success ? 'partial' : 'failed';
}

export function summarizePublishFailure(results: Record<string, unknown>): string | undefined {
  const failedEntries = Object.entries(results)
    .filter(([, val]) => (val as { status?: string })?.status === 'failed')
    .map(([plat, val]) => `${plat.toUpperCase()}: ${(val as { error?: string })?.error || 'Publish failed'}`);
  return failedEntries.length ? failedEntries.join(' · ') : undefined;
}

const KEYWORD_SYNONYMS: Record<string, string[]> = {
  'ai tools': ['ai', 'artificial intelligence', 'chatgpt', 'gpt', 'gemini', 'claude', 'ai agent', 'automation', 'llm', 'copilot', 'midjourney', 'sora'],
  'artificial intelligence': ['ai', 'chatgpt', 'gemini', 'claude', 'machine learning', 'ai tools', 'ai agent', 'automation'],
  'personal finance': ['finance', 'sip', 'mutual fund', 'investing', 'stock market', 'budgeting', 'wealth', 'tax', 'money'],
  'digital marketing': ['marketing', 'seo', 'social media', 'ads', 'meta ads', 'google ads', 'content strategy', 'branding'],
  'cricket': ['cricket', 'ipl', 't20', 'odi', 'test match', 'bcci', 'virat', 'rohit'],
  'fitness': ['fitness', 'workout', 'gym', 'exercise', 'fat loss', 'muscle', 'diet', 'nutrition'],
};

const DISCOVERY_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const ideaSearchCache = new Map<string, { expiresAt: number; items: unknown[]; fetchedAt: string }>();

function expandKeywordTerms(query: string): string[] {
  const norm = query.toLowerCase().trim();
  const baseTerms = norm.split(/\s+/).filter((w) => w.length >= 2);
  const synonyms = KEYWORD_SYNONYMS[norm] || [];
  return Array.from(new Set([norm, ...baseTerms, ...synonyms]));
}

function scoreRelevance(text: string, terms: string[], fullQuery: string): number {
  const lower = text.toLowerCase();
  if (lower.includes(fullQuery.toLowerCase())) return 95;
  let hits = 0;
  for (const t of terms) {
    if (lower.includes(t)) hits += 1;
  }
  if (hits === 0) return 0;
  if (hits >= 3) return 88;
  if (hits === 2) return 76;
  return 64;
}

router.get('/discover/search', async (req: AuthRequest, res: Response) => {
  try {
    const query = String(req.query.q || '').trim();
    const country = String(req.query.country || 'IN').toUpperCase();
    const platform = String(req.query.platform || 'all').toLowerCase();
    const sortBy = (String(req.query.sortBy || 'best_performing') as IdeaSortOption);
    const windowDays = Math.min(365, Math.max(1, Number(req.query.days) || 90));
    const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const format: 'all' | 'shorts' | 'long' =
      req.query.format === 'shorts'
        ? 'shorts'
        : req.query.format === 'videos' || req.query.format === 'long'
          ? 'long'
          : 'all';
    if (!query) {
      res.status(400).json({ error: 'Search keyword (q) is required.' });
      return;
    }

    if (platform !== 'all' && platform !== 'youtube') {
      res.json({
        items: [],
        country,
        platform,
        message: `${platform.charAt(0).toUpperCase() + platform.slice(1)} keyword discovery is not available in Composer. Select YouTube or All platforms.`,
      });
      return;
    }

    const cacheKey = `search:v4:${query.toLowerCase()}:${country}:${platform}:${format}:${sortBy}:${windowDays}:24h`;
    const cached = !refresh ? ideaSearchCache.get(cacheKey) : undefined;
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ items: cached.items, cached: true, fetchedAt: cached.fetchedAt });
      return;
    }

    const terms = expandKeywordTerms(query);
    const ytResults = await searchYouTubeTrends({
      query,
      regionCode: country === 'WW' ? undefined : country,
      strictCountry: country !== 'WW',
      maxResults: 30,
      format,
      publishedAfter: new Date(Date.now() - windowDays * 86_400_000).toISOString(),
    });

    const runRank = (minViewsThreshold: number) =>
      filterDedupeAndRankIdeas({
        candidates: ytResults,
        country,
        windowDays,
        minViews: minViewsThreshold,
        sortBy,
        limit: 15,
        relevanceScorer: (v) => {
          const text = `${v.title || ''} ${v.description || ''} ${v.channelTitle || ''}`;
          const rel = scoreRelevance(text, terms, query);
          return rel >= 60 ? rel / 100 : null;
        },
      });
    let scored = runRank(1000);
    if (scored.length < 10) scored = runRank(200);
    if (scored.length < 10) scored = runRank(0);

    const fetchedAt = new Date().toISOString();
    ideaSearchCache.set(cacheKey, { expiresAt: Date.now() + DISCOVERY_CACHE_TTL_MS, items: scored, fetchedAt });
    res.json({ items: scored, cached: false, fetchedAt });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Keyword trend search failed.' });
  }
});

router.get('/discover/personalized', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const workspaceId = req.user!.workspaceId;
    const country = String(req.query.country || 'IN').toUpperCase();
    const platform = String(req.query.platform || 'all').toLowerCase();
    const nicheIdParam = typeof req.query.nicheId === 'string' ? req.query.nicheId.trim() : '';
    const nicheNameParam = typeof req.query.niche === 'string' ? req.query.niche.trim() : '';
    const sortBy = (String(req.query.sortBy || 'best_performing') as IdeaSortOption);
    const windowDays = Math.min(365, Math.max(1, Number(req.query.days) || 30));
    const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const format: 'all' | 'shorts' | 'long' =
      req.query.format === 'shorts'
        ? 'shorts'
        : req.query.format === 'videos' || req.query.format === 'long'
          ? 'long'
          : 'all';

    if (platform !== 'all' && platform !== 'youtube') {
      res.json({
        hasPreferences: true,
        suggestedTopics: [],
        items: [],
        country,
        platform,
        message: `${platform.charAt(0).toUpperCase() + platform.slice(1)} personalized discovery is not available in Composer. Select YouTube or All platforms.`,
      });
      return;
    }

    const hasExplicitNiche = Boolean(nicheIdParam || nicheNameParam);
    const selectedNiche = nicheIdParam
      ? await prisma.nicheBrief.findFirst({
          where: {
            workspaceId,
            isCurrent: true,
            isArchived: false,
            OR: [{ profileId: nicheIdParam }, { id: nicheIdParam }],
          },
          include: { pillars: { orderBy: { targetSharePercent: 'desc' } } },
        })
      : nicheNameParam
        ? await prisma.nicheBrief.findFirst({
            where: {
              workspaceId,
              isCurrent: true,
              isArchived: false,
              OR: [
                { profileName: { equals: nicheNameParam, mode: 'insensitive' } },
                { category: { equals: nicheNameParam, mode: 'insensitive' } },
              ],
            },
            include: { pillars: { orderBy: { targetSharePercent: 'desc' } } },
          })
        : await prisma.nicheBrief.findFirst({
            where: { workspaceId, isCurrent: true, isArchived: false },
            include: { pillars: { orderBy: { targetSharePercent: 'desc' } } },
            orderBy: [{ isActiveProfile: 'desc' }, { version: 'desc' }],
          });

    const nicheSignature = selectedNiche
      ? `${selectedNiche.id}-v${selectedNiche.version}-${selectedNiche.updatedAt.getTime()}`
      : (nicheNameParam || 'profile').toLowerCase();
    const cacheKey = `personalized:v3:${userId}:${country}:${platform}:${(nicheIdParam || nicheNameParam || 'profile').toLowerCase()}:${nicheSignature}:${format}:${sortBy}:${windowDays}:24h`;
    const cached = !refresh ? ideaSearchCache.get(cacheKey) : undefined;
    if (cached && cached.expiresAt > Date.now()) {
      res.json({
        hasPreferences: true,
        items: cached.items,
        country,
        platform,
        cached: true,
        fetchedAt: cached.fetchedAt,
      });
      return;
    }

    const extractStrings = (val: unknown): string[] => {
      if (Array.isArray(val)) {
        return val
          .map((item) => (typeof item === 'string' ? item : (item as { name?: string; label?: string })?.name || (item as { label?: string })?.label || ''))
          .filter(Boolean);
      }
      if (typeof val === 'string' && val.trim()) {
        return val.split(',').map((s) => s.trim()).filter(Boolean);
      }
      return [];
    };

    let suggestedTopics: string[] = [];
    if (hasExplicitNiche || selectedNiche) {
      const activeNiche =
        selectedNiche?.profileName ||
        selectedNiche?.category ||
        nicheNameParam;
      const weightedPillars = [...(selectedNiche?.pillars || [])]
        .sort((a, b) => (b.targetSharePercent || 0) - (a.targetSharePercent || 0))
        .map((p) => p.name)
        .filter(Boolean);
      const nicheMeta =
        selectedNiche?.metadata && typeof selectedNiche.metadata === 'object'
          ? (selectedNiche.metadata as Record<string, unknown>)
          : {};
      const metaTopics = [
        ...extractStrings(nicheMeta.topics),
        ...extractStrings(nicheMeta.keywords),
      ];
      suggestedTopics = [...new Set([activeNiche, ...weightedPillars, ...metaTopics])]
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 6);
    } else {
      const ctx = await loadCreatorContext({ userId, workspaceId });
      const brief = ctx.nicheBrief as { pillars?: unknown; niche?: string } | null;
      const pref = (ctx.preferences || {}) as Record<string, unknown>;
      const topicsData = (ctx.topics || {}) as Record<string, unknown>;
      const rawPillars = extractStrings(brief?.pillars);
      const fallbackTopics = [
        ...extractStrings(topicsData.topics),
        ...extractStrings(topicsData.selectedTopics),
        ...extractStrings(topicsData.interests),
        ...extractStrings(topicsData.keywords),
        ...extractStrings(pref.topics),
        ...extractStrings(pref.interests),
      ];
      const fallbackNiche = String(brief?.niche || pref.niche || pref.industry || pref.contentNiche || '').trim();
      suggestedTopics = [...new Set([...(fallbackNiche ? [fallbackNiche] : []), ...rawPillars, ...fallbackTopics])]
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 6);
    }

    if (suggestedTopics.length === 0) {
      res.json({
        hasPreferences: false,
        suggestedTopics: [],
        items: [],
        country,
        platform,
      });
      return;
    }

    const primaryQuery = suggestedTopics[0];
    const secondaryQuery =
      suggestedTopics.length > 1 ? `${suggestedTopics[0]} ${suggestedTopics[1]}` : null;
    const publishedAfter = new Date(Date.now() - windowDays * 86_400_000).toISOString();

    const queryBatches = await Promise.all([
      searchYouTubeTrends({
        query: primaryQuery,
        regionCode: country === 'WW' ? undefined : country,
        strictCountry: country !== 'WW',
        format,
        maxResults: 25,
        publishedAfter,
      }),
      ...(secondaryQuery
        ? [
            searchYouTubeTrends({
              query: secondaryQuery,
              regionCode: country === 'WW' ? undefined : country,
              strictCountry: country !== 'WW',
              format,
              maxResults: 20,
              publishedAfter,
            }).catch(() => []),
          ]
        : []),
    ]);
    const rawItems = queryBatches.flat();

    const genericStopWords = new Set([
      'and', 'the', 'for', 'with', 'from', 'that', 'this', 'your', 'about',
      'story', 'stories', 'video', 'videos', 'tips', 'guide', 'best', 'how', 'why', 'what',
    ]);
    const topicPhrases = suggestedTopics
      .map((t) => t.toLowerCase().trim())
      .filter((t) => t.includes(' ') && t.length > 5);
    const topicTokens = Array.from(
      new Set(
        suggestedTopics
          .flatMap((t) => t.toLowerCase().split(/[\s,&/]+/))
          .filter((w) => w.length > 2 && !genericStopWords.has(w))
      )
    );

    const weightedPillarDefs = [...(selectedNiche?.pillars || [])].map((p) => ({
      tokens: p.name
        .toLowerCase()
        .split(/[\s,&/]+/)
        .filter((w) => w.length > 2),
      weight: Math.max(0, Number(p.targetSharePercent) || 0) / 100,
    }));

    const runPersonalizedRank = (minViewsThreshold: number) =>
      filterDedupeAndRankIdeas({
        candidates: rawItems,
        country,
        windowDays,
        minViews: minViewsThreshold,
        sortBy,
        limit: 15,
        relevanceScorer: (item) => {
          const hay = `${item.title || ''} ${item.description || ''} ${(item.tags || []).join(' ')}`.toLowerCase();
          const phraseMatched = topicPhrases.some((ph) => hay.includes(ph));
          const matchedTokens = topicTokens.filter((tok) => hay.includes(tok));
          const isRelevant =
            topicTokens.length === 0 ||
            phraseMatched ||
            matchedTokens.length >= 1;
          if (!isRelevant) return null;
          let pillarWeightBoost = 0;
          for (const wp of weightedPillarDefs) {
            if (wp.tokens.some((tok) => hay.includes(tok))) {
              pillarWeightBoost = Math.max(pillarWeightBoost, wp.weight * 0.25);
            }
          }
          const baseScore = phraseMatched
            ? Math.min(1, 0.72 + matchedTokens.length * 0.08)
            : Math.min(1, Math.max(0.45, matchedTokens.length / Math.min(3, Math.max(1, topicTokens.length))));
          return Math.min(1, baseScore + pillarWeightBoost);
        },
      });
    let deduped = runPersonalizedRank(1000);
    if (deduped.length < 10) deduped = runPersonalizedRank(200);
    if (deduped.length < 10) deduped = runPersonalizedRank(0);

    const fetchedAt = new Date().toISOString();
    ideaSearchCache.set(cacheKey, {
      expiresAt: Date.now() + DISCOVERY_CACHE_TTL_MS,
      items: deduped,
      fetchedAt,
    });

    res.json({
      hasPreferences: true,
      suggestedTopics,
      items: deduped,
      country,
      platform,
      cached: false,
      fetchedAt,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to load personalized discovery' });
  }
});

router.get('/workspace', async (req: AuthRequest, res: Response) => {
  const workspaceId = req.user!.workspaceId;
  const accounts = await prisma.socialAccount.findMany({
    where: { workspaceId, platform: { in: ['YOUTUBE', 'INSTAGRAM', 'FACEBOOK'] }, status: 'ACTIVE' },
    select: {
      id: true,
      name: true,
      handle: true,
      platform: true,
      connectionType: true,
      accountType: true,
      metadata: true,
      avatarUrl: true,
      followerCount: true,
    },
  });
  res.json({ accounts });
});

router.post('/scripts', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z.object({
      action: z.enum(['Generate', 'Shorten', 'Expand', 'Regenerate']).default('Generate'),
      targetPlatform: z.enum(['unified', 'all', 'youtube', 'instagram', 'facebook']).default('unified'),
      brief: z.record(z.string(), z.unknown()),
    }).parse(req.body);

    const result = await generateAutomationScripts(
      { userId: req.user!.id, workspaceId: req.user!.workspaceId },
      parsed
    );
    void emitNotification({
      userId: req.user!.id,
      workspaceId: req.user!.workspaceId,
      type: 'success',
      category: 'content',
      title: 'Script generated',
      message: `${parsed.action} script is ready (${String(parsed.brief?.topic || 'Untitled')}).`,
      link: '/dashboard/composer',
    }).catch(() => {});
    res.json(result);
  } catch (err) {
    console.error(
      '[Scripts] generation error:',
      err instanceof z.ZodError ? JSON.stringify(err.issues) : (err as Error).message
    );
    const message =
      err instanceof z.ZodError
        ? `Invalid AI response format (${err.issues.map((i) => i.path.join('.')).filter(Boolean).join(', ') || 'schema mismatch'}). Please try again.`
        : (err as Error).message || 'Script generation failed. Please try again.';
    void emitNotification({
      userId: req.user!.id,
      workspaceId: req.user!.workspaceId,
      type: 'error',
      category: 'content',
      title: 'Script generation failed',
      message,
      link: '/dashboard/composer',
    }).catch(() => {});
    res.status(502).json({ error: message });
  }
});

router.post('/metadata', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z.object({
      brief: z.record(z.string(), z.unknown()),
    }).parse(req.body);

    const result = await generateAutomationMetadata(
      { userId: req.user!.id, workspaceId: req.user!.workspaceId },
      parsed.brief
    );
    res.json(result);
  } catch (err) {
    res.status(502).json({
      error: err instanceof z.ZodError ? 'Unexpected metadata format from AI. Please try again.' : (err as Error).message,
    });
  }
});

router.post('/thumbnail', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z.object({
      mode: z.enum(['custom', 'concepts', 'script_prompt']).default('custom'),
      thumbMode: z.enum(['keep_layout', 'merge_refs', 'custom_only', 'script_default']).default('script_default'),
      prompt: z.string().optional(),
      referenceImage: z.string().max(12_000_000).optional(),
      referenceThumbUrls: z.array(z.string().url()).max(3).default([]),
      aspectRatio: z.enum(['16:9', '9:16', '4:5', '1:1', '1.91:1']).default('16:9'),
      platform: z.enum(['youtube', 'instagram', 'facebook']).optional(),
      contentType: z.string().optional(),
      targetWidth: z.number().int().positive().max(7680).optional(),
      targetHeight: z.number().int().positive().max(7680).optional(),
      brief: z.record(z.string(), z.unknown()).default({}),
    }).parse(req.body);

    const result = await generateAutomationThumbnail(
      { userId: req.user!.id, workspaceId: req.user!.workspaceId },
      parsed
    );
    void emitNotification({
      userId: req.user!.id,
      workspaceId: req.user!.workspaceId,
      type: 'success',
      category: 'content',
      title: parsed.mode === 'script_prompt' ? 'Thumbnail prompt ready' : 'Thumbnail generated',
      message: `${parsed.platform ? parsed.platform.toUpperCase() : 'Composer'} thumbnail asset finished processing.`,
      link: '/dashboard/composer',
    }).catch(() => {});
    res.json(result);
  } catch (err) {
    const errMsg = (err as Error).message || 'Thumbnail generation failed.';
    void emitNotification({
      userId: req.user!.id,
      workspaceId: req.user!.workspaceId,
      type: 'error',
      category: 'content',
      title: 'Thumbnail generation failed',
      message: errMsg,
      link: '/dashboard/composer',
    }).catch(() => {});
    res.status(400).json({ error: errMsg });
  }
});

router.post('/extract-frame', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z.object({
      video: z.string().optional(),
      videoUrl: z.string().url().optional(),
      aspectRatio: z.enum(['16:9', '9:16', '1:1']).default('9:16'),
    }).parse(req.body);

    let buffer: Buffer;
    if (parsed.video) {
      buffer = dataUriToBuffer(parsed.video).data;
    } else if (parsed.videoUrl) {
      const dl = await fetch(parsed.videoUrl, { signal: AbortSignal.timeout(25000) });
      if (!dl.ok) throw new Error(`Could not load video URL (${dl.status}).`);
      buffer = Buffer.from(await dl.arrayBuffer());
    } else {
      throw new Error('Upload a video or paste a video URL first in Step 04.');
    }

    const frames = await extractVideoFrames(buffer, parsed.aspectRatio);
    if (!frames.length) throw new Error('Could not extract frames from this video.');
    res.json({ frames });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Frame extraction failed.' });
  }
});

router.post('/proxy-image', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z.object({
      imageUrl: z.string().url(),
      aspectRatio: z.enum(['16:9', '9:16', '1:1']).default('9:16'),
    }).parse(req.body);
    const dl = await fetch(parsed.imageUrl, { signal: AbortSignal.timeout(8000) });
    if (!dl.ok) throw new Error(`Could not download image (${dl.status}).`);
    const buf = Buffer.from(await dl.arrayBuffer());
    const dataUri = await normalizeCoverAspect(buf, parsed.aspectRatio);
    res.json({ image: dataUri });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Could not load reference image.' });
  }
});

const historyCache = new Map<string, { expiresAt: number; payload: unknown }>();
export function invalidateHistoryCache(workspaceId: string): void {
  for (const key of historyCache.keys()) {
    if (key.startsWith(`${workspaceId}:`)) {
      historyCache.delete(key);
    }
  }
}
registerHistoryCacheInvalidator(invalidateHistoryCache);

router.get('/history', async (req: AuthRequest, res: Response) => {
  try {
  const workspaceId = req.user!.workspaceId;
  const light = req.query.light === '1' || req.query.light === 'true';
  const draftsOnly = req.query.draftsOnly === '1' || req.query.draftsOnly === 'true';
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 25));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const bypassCache = req.query.refresh === '1';
  if (bypassCache) {
    await reconcileDueScheduledDrafts({ workspaceId }).catch(() => 0);
  }
  const cacheKey = `${workspaceId}:${draftsOnly ? 'drafts' : light ? 'light' : 'full'}:${limit}:${offset}`;

  if (!bypassCache) {
    const cached = historyCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }
  }

  type HistoryDraftRow = {
    id: string;
    title: string;
    platform: string;
    status: string;
    scheduledFor: Date | null;
    createdAt: Date;
    updatedAt: Date;
    results?: unknown;
    targets?: unknown;
    thumbnail?: string | null;
    lastOpenSection?: string | null;
    contentType?: string | null;
    completedSteps?: number;
  };

  const fetchContentRecords = (): Promise<HistoryDraftRow[]> => {
    if (draftsOnly) {
      return prisma.$queryRaw<
        Array<
          HistoryDraftRow & {
            hasTopic?: boolean;
            hasPersonalize?: boolean;
            hasScript?: boolean;
            hasVideo?: boolean;
            hasThumbnail?: boolean;
            hasDetails?: boolean;
          }
        >
      >`
        SELECT
          c.id,
          c.title,
          c.platform::text AS platform,
          c.status::text AS status,
          c."scheduledFor",
          c."createdAt",
          c."updatedAt",
          j.parsed->>'lastOpenSection' AS "lastOpenSection",
          (length(trim(COALESCE(j.parsed->>'topic', ''))) > 0) AS "hasTopic",
          (j.parsed->'personalize' IS NOT NULL AND j.parsed->'personalize'::text <> '{}') AS "hasPersonalize",
          (length(trim(COALESCE(j.parsed->>'script', j.parsed->>'finalScript', ''))) > 0) AS "hasScript",
          (length(trim(COALESCE(j.parsed->>'videoUrl', ''))) > 0) AS "hasVideo",
          (length(trim(COALESCE(j.parsed->>'thumbnailUrl', j.parsed->>'thumbnail', ''))) > 0) AS "hasThumbnail",
          (length(trim(COALESCE(j.parsed->>'caption', ''))) > 0) AS "hasDetails",
          CASE
            WHEN (j.parsed->>'thumbnailUrl') LIKE 'http%' OR (j.parsed->>'thumbnailUrl') LIKE '/api/media/%' THEN j.parsed->>'thumbnailUrl'
            WHEN (j.parsed->>'thumbnail') LIKE 'http%' OR (j.parsed->>'thumbnail') LIKE '/api/media/%' THEN j.parsed->>'thumbnail'
            ELSE NULL
          END AS thumbnail
        FROM "ContentDraft" c
        LEFT JOIN LATERAL (
          SELECT CASE WHEN pg_input_is_valid(c.body, 'jsonb') THEN c.body::jsonb ELSE NULL END AS parsed
        ) j ON true
        WHERE c."workspaceId" = ${workspaceId}
          AND c.status = 'DRAFT'
          AND c.title NOT LIKE '__COMMENT_%'
        ORDER BY c."updatedAt" DESC
        LIMIT ${limit}
        OFFSET ${offset}
      `.then((rows) =>
        rows.map((r) => ({
          ...r,
          contentType: r.hasVideo
            ? 'Video'
            : r.hasScript
              ? 'Script'
              : r.hasTopic
                ? 'Idea'
                : 'Draft',
          completedSteps: [
            Boolean(r.hasTopic),
            Boolean(r.hasPersonalize),
            Boolean(r.hasScript),
            Boolean(r.hasVideo),
            Boolean(r.hasThumbnail),
            Boolean(r.hasDetails),
          ].filter(Boolean).length,
        }))
      );
    }
    if (light) {
      return prisma.contentDraft.findMany({
        where: {
          workspaceId,
          NOT: { title: { startsWith: '__COMMENT_' } },
        },
        select: {
          id: true,
          title: true,
          platform: true,
          status: true,
          scheduledFor: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: 'desc' },
        skip: offset,
        take: limit,
      });
    }
    return prisma.$queryRaw<HistoryDraftRow[]>`
      SELECT
        c.id,
        c.title,
        c.platform::text AS platform,
        c.status::text AS status,
        c."scheduledFor",
        c."createdAt",
        c."updatedAt",
        j.parsed->'results' AS results,
        j.parsed->'targets' AS targets,
        CASE
          WHEN (j.parsed->>'thumbnail') LIKE 'http%' OR (j.parsed->>'thumbnail') LIKE '/api/media/%' THEN j.parsed->>'thumbnail'
          ELSE NULL
        END AS thumbnail
      FROM "ContentDraft" c
      LEFT JOIN LATERAL (
        SELECT CASE
          WHEN c.status::text <> 'DRAFT' AND pg_input_is_valid(c.body, 'jsonb')
          THEN c.body::jsonb
          ELSE NULL
        END AS parsed
      ) j ON true
      WHERE c."workspaceId" = ${workspaceId}
        AND c.title NOT LIKE '__COMMENT_%'
      ORDER BY c."updatedAt" DESC
      LIMIT ${limit}
      OFFSET ${offset}
    `;
  };

  const [contentRecords, youtubeRecords, instagramRecords, socialAccounts] = await withDbRetry(() =>
    Promise.all([
      fetchContentRecords(),
      offset === 0
        ? prisma.youtubeDraft.findMany({
            where: { workspaceId },
            select: { id: true, title: true, status: true, createdAt: true, updatedAt: true },
            orderBy: { updatedAt: 'desc' },
            take: limit,
          })
        : Promise.resolve([]),
      offset === 0
        ? prisma.instagramDraft.findMany({
            where: { workspaceId },
            select: { id: true, title: true, status: true, updatedAt: true },
            orderBy: { updatedAt: 'desc' },
            take: limit,
          })
        : Promise.resolve([]),
      light
        ? Promise.resolve([])
        : prisma.socialAccount.findMany({
            where: { workspaceId },
            select: { id: true, name: true, platform: true },
          }),
    ])
  );
  const accountMap = new Map(socialAccounts.map((a) => [a.id, a]));
  const items = [
    ...contentRecords.map((r) => {
      if (light) {
        return {
          id: r.id,
          source: 'automation' as const,
          title: r.title,
          platform: r.platform,
          status: r.status.toLowerCase(),
          scheduledFor: r.scheduledFor,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        };
      }
      const rawResults = (r.results && typeof r.results === 'object' ? r.results : {}) as Record<string, Record<string, unknown>>;
      const rawTargets = (r.targets && typeof r.targets === 'object' ? r.targets : {}) as Record<string, Record<string, unknown>>;
      const platformResults: Array<{
        platform: string;
        accountId?: string | null;
        accountName?: string | null;
        externalId?: string | null;
        url?: string | null;
        status: 'success' | 'scheduled' | 'failed';
        publishedAt?: string | null;
        error?: string | null;
      }> = [];

      for (const plat of ['youtube', 'instagram', 'facebook'] as const) {
        const resObj = rawResults[plat];
        const targetObj = rawTargets[plat];
        if (resObj && typeof resObj === 'object') {
          const st = resObj.status === 'success' || resObj.status === 'scheduled' || resObj.status === 'failed' ? resObj.status : null;
          if (!st) continue;
          const accId = (typeof resObj.accountId === 'string' ? resObj.accountId : null) ||
            (typeof targetObj?.accountId === 'string' ? targetObj.accountId : typeof targetObj?.pageId === 'string' ? targetObj.pageId : null);
          const accName = (typeof resObj.accountName === 'string' ? resObj.accountName : null) ||
            (accId ? accountMap.get(accId)?.name || null : null);
          const innerRes = (resObj.result && typeof resObj.result === 'object' ? resObj.result : {}) as Record<string, unknown>;
          const url = (typeof resObj.url === 'string' ? resObj.url : null) ||
            (typeof innerRes.url === 'string' ? innerRes.url : null) ||
            (typeof innerRes.permalink === 'string' ? innerRes.permalink : null);
          const externalId = (typeof resObj.externalId === 'string' ? resObj.externalId : null) ||
            (typeof innerRes.videoId === 'string' ? innerRes.videoId : null) ||
            (typeof innerRes.mediaId === 'string' ? innerRes.mediaId : null) ||
            (typeof innerRes.id === 'string' ? innerRes.id : null);
          platformResults.push({
            platform: plat.toUpperCase(),
            accountId: accId,
            accountName: accName,
            externalId,
            url,
            status: st,
            publishedAt: typeof resObj.publishedAt === 'string' ? resObj.publishedAt : r.updatedAt.toISOString(),
            error: typeof resObj.error === 'string' ? resObj.error : null,
          });
        } else if (r.status === 'SCHEDULED' && targetObj && typeof targetObj === 'object') {
          const accId = typeof targetObj.accountId === 'string' ? targetObj.accountId : typeof targetObj.pageId === 'string' ? targetObj.pageId : null;
          platformResults.push({
            platform: plat.toUpperCase(),
            accountId: accId,
            accountName: accId ? accountMap.get(accId)?.name || null : null,
            externalId: null,
            url: null,
            status: 'scheduled',
            publishedAt: typeof targetObj.scheduleAt === 'string' ? targetObj.scheduleAt : r.scheduledFor?.toISOString() || null,
            error: null,
          });
        }
      }

      const hasSuccess = platformResults.some((p) => p.status === 'success');
      const hasFailed = platformResults.some((p) => p.status === 'failed');
      const effectiveStatus = hasSuccess && hasFailed ? 'partly_published' : r.status.toLowerCase();
      const latestPublishedAt =
        platformResults
          .filter((p) => p.status === 'success' && p.publishedAt)
          .map((p) => p.publishedAt as string)
          .sort()
          .pop() || (r.status === 'PUBLISHED' ? r.updatedAt.toISOString() : null);
      const errorSummary = platformResults
        .filter((p) => p.status === 'failed' && p.error)
        .map((p) => `${p.platform}: ${p.error}`)
        .join(' · ') || null;
      const thumbnailUrl = typeof r.thumbnail === 'string' && r.thumbnail.trim() ? r.thumbnail : null;

      return {
        id: r.id,
        source: 'automation' as const,
        title: r.title,
        platform: r.platform,
        status: effectiveStatus,
        scheduledFor: r.scheduledFor,
        publishedAt: latestPublishedAt,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        thumbnailUrl,
        error: errorSummary,
        platformResults,
        ...(r.lastOpenSection ? { lastOpenSection: r.lastOpenSection } : {}),
        ...(r.contentType ? { contentType: r.contentType } : {}),
        ...(typeof r.completedSteps === 'number' ? { completedSteps: r.completedSteps } : {}),
      };
    }),
    ...youtubeRecords.map((r) => ({
      id: r.id,
      source: 'youtube' as const,
      title: r.title,
      platform: 'YOUTUBE',
      status: r.status.toLowerCase(),
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    })),
    ...instagramRecords.map((r) => ({
      id: r.id,
      source: 'instagram' as const,
      title: r.title,
      platform: 'INSTAGRAM',
      status: r.status.toLowerCase(),
      createdAt: r.updatedAt,
      updatedAt: r.updatedAt,
    })),
  ].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  const payload = {
    items,
    hasMore: contentRecords.length === limit,
    limit,
    offset,
  };
  historyCache.set(cacheKey, { expiresAt: Date.now() + 15_000, payload });
  res.json(payload);
  } catch (err) {
    console.error('History error:', err);
    res.status(500).json({ error: (err as Error).message || 'Failed to load history' });
  }
});
router.get('/drafts', async (req: AuthRequest, res: Response) => {
  const workspaceId = req.user!.workspaceId;
  const [contentRecords, youtubeRecords, instagramRecords] = await Promise.all([
    prisma.contentDraft.findMany({ where: { workspaceId, status: 'DRAFT' }, orderBy: { updatedAt: 'desc' }, take: 100 }),
    prisma.youtubeDraft.findMany({ where: { workspaceId, status: { in: ['Draft', 'draft', 'DRAFT'] } }, orderBy: { updatedAt: 'desc' }, take: 100 }),
    prisma.instagramDraft.findMany({ where: { workspaceId, status: { in: ['Draft', 'draft', 'DRAFT'] } }, orderBy: { updatedAt: 'desc' }, take: 100 }),
  ]);
  const items = [
    ...contentRecords.map((record) => ({ id: record.id, title: record.title, status: 'DRAFT', platform: record.platform, source: 'automation', createdAt: record.createdAt, updatedAt: record.updatedAt, results: {} })),
    ...youtubeRecords.map((record) => ({ id: `youtube-${record.id}`, title: record.title, status: 'DRAFT', platform: 'YOUTUBE', source: 'legacy', createdAt: record.createdAt, updatedAt: record.updatedAt, results: record.result || {} })),
    ...instagramRecords.map((record) => ({ id: `instagram-${record.id}`, title: record.title, status: 'DRAFT', platform: 'INSTAGRAM', source: 'legacy', createdAt: record.updatedAt, updatedAt: record.updatedAt, results: record.result || {} })),
  ].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  res.json({ items });
});

router.get('/:id', async (req: AuthRequest, res: Response) => {
  const startedAt = Date.now();
  const contentId = String(req.params.id);
  const lite = req.query.lite === '1';
  if (lite) {
    try {
      const rows = await prisma.$queryRaw<Array<{ id: string; title: string; status: string; createdAt: Date; updatedAt: Date; liteBody: unknown }>>`
        SELECT id, title, status, "createdAt", "updatedAt",
          (body::jsonb - 'thumbnail' - 'thumbnails' - 'video') AS "liteBody"
        FROM "ContentDraft"
        WHERE id = ${contentId} AND "workspaceId" = ${req.user!.workspaceId}
        LIMIT 1
      `;
      const row = rows[0];
      if (!row) { res.status(404).json({ error: 'Automation item not found.' }); return; }
      const data = (row.liteBody && typeof row.liteBody === 'object' ? row.liteBody : {}) as Record<string, unknown>;
      console.info(`[DraftLoad] id=${contentId} lite=1 ms=${Date.now() - startedAt}`);
      res.json({ ...data, id: row.id, title: row.title, status: row.status, createdAt: row.createdAt, updatedAt: row.updatedAt });
      return;
    } catch (err) {
      console.warn('[DraftLoad] lite query fallback:', (err as Error).message);
    }
  }
  const record = await prisma.contentDraft.findFirst({ where: { id: contentId, workspaceId: req.user!.workspaceId } });
  if (!record) { res.status(404).json({ error: 'Automation item not found.' }); return; }
  try {
    const data = JSON.parse(record.body) as Record<string, unknown>;
    console.info(`[DraftLoad] id=${contentId} lite=0 ms=${Date.now() - startedAt}`);
    res.json({ ...data, id: record.id, title: record.title, status: record.status, createdAt: record.createdAt, updatedAt: record.updatedAt });
  } catch { res.status(500).json({ error: 'Automation item data is invalid.' }); }
});

router.get('/:id/media', async (req: AuthRequest, res: Response) => {
  const contentId = String(req.params.id);
  const record = await prisma.contentDraft.findFirst({ where: { id: contentId, workspaceId: req.user!.workspaceId } });
  if (!record) { res.status(404).json({ error: 'Automation item not found.' }); return; }
  try {
    const data = JSON.parse(record.body) as { thumbnail?: string; thumbnails?: { youtube?: string; instagram?: string; facebook?: string } };
    res.json({ thumbnail: data.thumbnail || '', thumbnails: data.thumbnails || {} });
  } catch {
    res.json({ thumbnail: '', thumbnails: {} });
  }
});

router.post('/drafts/video', videoUpload.single('videoFile'), async (req: AuthRequest, res: Response) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'No video file uploaded.' });
    return;
  }
  try {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.mp4';
    const safeName = `${crypto.randomUUID()}${ext}`;
    const targetDir = path.join(getMediaRootDir(), 'draft-videos');
    await fs.promises.mkdir(targetDir, { recursive: true });
    const targetPath = path.join(targetDir, safeName);
    await fs.promises.copyFile(file.path, targetPath);
    await fs.promises.unlink(file.path).catch(() => {});

    const previousVideoUrl =
      typeof req.body?.previousVideoUrl === 'string' ? req.body.previousVideoUrl.trim() : '';
    const draftId = typeof req.body?.draftId === 'string' ? req.body.draftId.trim() : '';
    if (previousVideoUrl.startsWith('/api/media/draft-videos/')) {
      const prevFileName = path.basename(previousVideoUrl.split('?')[0]);
      if (prevFileName && prevFileName !== safeName) {
        const otherRefs = await prisma.contentDraft.count({
          where: {
            workspaceId: req.user!.workspaceId,
            ...(draftId ? { NOT: { id: draftId } } : {}),
            body: { contains: prevFileName },
          },
        });
        if (otherRefs === 0) {
          await fs.promises.unlink(path.join(targetDir, prevFileName)).catch(() => {});
        }
      }
    }

    const videoMeta = await probeVideoDimensions(targetPath);

    res.status(201).json({
      videoUrl: `/api/media/draft-videos/${safeName}`,
      videoName: file.originalname || safeName,
      videoSize: file.size,
      mimeType: file.mimetype || 'video/mp4',
      ...(videoMeta ? { videoMeta } : {}),
    });
  } catch (err) {
    await fs.promises.unlink(file.path).catch(() => {});
    res.status(500).json({ error: (err as Error).message || 'Failed to store uploaded video.' });
  }
});

router.post('/drafts', async (req: AuthRequest, res: Response) => {
  let rawPayload = req.body as Record<string, unknown>;
  if (typeof rawPayload?.body === 'string') {
    try {
      const inner = JSON.parse(rawPayload.body) as Record<string, unknown>;
      rawPayload = { ...inner, id: rawPayload.id ?? inner.id, title: rawPayload.title ?? inner.title };
    } catch {
      // keep rawPayload as-is if body is not JSON
    }
  }
  const parsed = draftSchema.safeParse(rawPayload);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid draft.' }); return; }
  const input = parsed.data;
  const id = input.id || crypto.randomUUID();
  const body = JSON.stringify({ automationCenter: true, ...input });
  const record = await prisma.contentDraft.upsert({
    where: { id },
    create: { id, workspaceId: req.user!.workspaceId, userId: req.user!.id, title: input.title, body, platform: 'YOUTUBE', status: 'DRAFT' },
    update: { title: input.title, body, status: 'DRAFT' },
  });
  res.status(201).json({ id: record.id, status: record.status, updatedAt: record.updatedAt });
});

const inFlightPublishes = new Set<string>();

async function fetchPublicVideoBuffer(
  videoUrl?: string
): Promise<{ mimeType: string; data: Buffer } | undefined> {
  if (!videoUrl || isLocalOrPrivateUrl(videoUrl) || !/^https?:\/\//i.test(videoUrl)) {
    return undefined;
  }
  const resp = await fetch(videoUrl, { signal: AbortSignal.timeout(60_000) });
  if (!resp.ok) {
    throw new Error(`Failed to download public video (${resp.status})`);
  }
  const contentLength = Number(resp.headers.get('content-length') || '0');
  if (contentLength > 500 * 1024 * 1024) {
    throw new Error('Video exceeds 500 MB download limit for YouTube upload.');
  }
  const ab = await resp.arrayBuffer();
  const data = Buffer.from(ab);
  if (data.length === 0) return undefined;
  const mimeType = resp.headers.get('content-type')?.split(';')[0]?.trim() || 'video/mp4';
  return { mimeType, data };
}

async function publish(req: AuthRequest, res: Response) {
  const uploadedFile = req.file;
  let lockId: string | null = null;
  try {
  const rawBody = typeof req.body?.payload === 'string' ? JSON.parse(req.body.payload) : req.body;
  const parsed = publishSchema.safeParse(rawBody);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const fieldPath = issue?.path?.join('.') || 'request';
    res.status(400).json({
      error: issue ? `${fieldPath}: ${issue.message}` : 'Invalid automation request.',
      field: fieldPath,
      details: parsed.error.issues,
    });
    return;
  }
  const input = parsed.data;
  if (input.id) {
    if (inFlightPublishes.has(input.id)) {
      res.status(409).json({ error: 'Publishing is already in progress for this post.' });
      return;
    }
    inFlightPublishes.add(input.id);
    lockId = input.id;
  }
  const needsVideo = Boolean(
    input.targets.youtube ||
    input.targets.instagram ||
    (input.targets.facebook && input.targets.facebook.publishType !== 'post')
  );
  const localDraftVideoBuffer =
    !uploadedFile && !input.video ? await resolveLocalDraftVideo(input.videoUrl) : undefined;
  const videoBuffer = uploadedFile
    ? { mimeType: uploadedFile.mimetype || 'video/mp4', data: await fs.promises.readFile(uploadedFile.path) }
    : input.video
      ? dataUriToBuffer(input.video)
      : localDraftVideoBuffer
        ? { mimeType: localDraftVideoBuffer.mimeType, data: localDraftVideoBuffer.data }
        : undefined;
  if (needsVideo && !videoBuffer && (!input.videoUrl || isLocalOrPrivateUrl(input.videoUrl))) {
    res.status(400).json({ error: 'VIDEO_STORAGE_MISSING: The uploaded video could not be found. Please upload your video again.' });
    return;
  }

  const id = input.id || crypto.randomUUID();
  const results: Record<string, unknown> = {};
  let preservedDraftBody: Record<string, unknown> = {};
  if (input.id) {
    const existingDraft = await prisma.contentDraft.findFirst({
      where: { id: input.id, workspaceId: req.user!.workspaceId },
      select: { body: true },
    });
    if (existingDraft?.body) {
      try {
        const parsedBody = JSON.parse(existingDraft.body) as Record<string, unknown>;
        preservedDraftBody = parsedBody;
        const prevResults = parsedBody.results as Record<string, { status?: string }> | undefined;
        for (const plat of ['youtube', 'instagram', 'facebook'] as const) {
          const prev = prevResults?.[plat];
          if (prev && (prev.status === 'success' || prev.status === 'scheduled')) {
            results[plat] = prev;
          }
        }
      } catch {
        // ignore non-JSON body
      }
    }
  }
  let publicVideoUrl = isLocalOrPrivateUrl(input.videoUrl) ? undefined : input.videoUrl;
  const needsCloudinary = Boolean(
    input.targets.instagram ||
    (input.targets.facebook && input.targets.facebook.publishType !== 'post')
  );

  try {
    const cloudinarySource = uploadedFile?.path || input.video || localDraftVideoBuffer?.filePath;
    if (needsCloudinary && !publicVideoUrl && cloudinarySource) {
      publicVideoUrl = await uploadVideoToCloudinary(cloudinarySource);
    }
  } catch (error) {
    if (input.targets.instagram) results.instagram = { status: 'failed', error: `Cloudinary upload failed: ${(error as Error).message}` };
    if (input.targets.facebook && input.targets.facebook.publishType !== 'post') {
      results.facebook = { status: 'failed', error: `Cloudinary upload failed: ${(error as Error).message}` };
    }
  }

  const resolveThumb = async (
    raw?: string
  ): Promise<{ coverUrl?: string; coverDataUri?: string; buffer?: Buffer }> => {
    const localThumb = await resolveLocalThumbnail(raw);
    if (localThumb) return localThumb;
    const extracted = extractBase64Image(raw);
    if (extracted.buffer) return extracted;
    if (extracted.coverUrl && !isLocalOrPrivateUrl(extracted.coverUrl)) {
      try {
        const resp = await fetch(extracted.coverUrl, { signal: AbortSignal.timeout(15000) });
        if (resp.ok) {
          const arr = await resp.arrayBuffer();
          const buffer = Buffer.from(arr);
          if (buffer.length > 0) {
            const mimeType = resp.headers.get('content-type') || 'image/jpeg';
            return {
              coverUrl: extracted.coverUrl,
              coverDataUri: `data:${mimeType};base64,${buffer.toString('base64')}`,
              buffer,
            };
          }
        }
      } catch (thumbFetchErr) {
        console.warn('[Publish] Failed to download remote thumbnail URL:', (thumbFetchErr as Error).message);
      }
    }
    return extracted;
  };
  const ytThumb = await resolveThumb(input.thumbnails?.youtube || input.thumbnail);
  const rawIgThumb = await resolveThumb(input.thumbnails?.instagram || input.thumbnail);
  const igThumb = rawIgThumb.buffer
    ? {
        ...rawIgThumb,
        coverUrl: undefined,
        coverDataUri: await normalizeCoverAspect(rawIgThumb.buffer, '9:16').catch(
          () => rawIgThumb.coverDataUri
        ),
      }
    : rawIgThumb;
  const fbThumb = await resolveThumb(input.thumbnails?.facebook || input.thumbnail);

  const jobs: Array<Promise<void>> = [];

  if (input.targets.youtube) {
    jobs.push((async () => {
      try {
        const target = input.targets.youtube!;
        const a = await account(req, target.accountId, 'YOUTUBE');
        if (a.connectionType !== 'OAUTH_AUTHORIZED') {
          throw new Error(
            `"${a.name}" is a Public Tracked (read-only) YouTube channel. Reconnect it using Google OAuth in Connected Accounts to publish videos.`
          );
        }
        const effectiveVideoBuffer =
          videoBuffer || (publicVideoUrl ? await fetchPublicVideoBuffer(publicVideoUrl) : undefined);
        if (!effectiveVideoBuffer) {
          throw new Error('YouTube requires an uploaded video file, not only a public URL.');
        }
        const effectivePrivacy = target.scheduleAt ? 'private' : target.privacyStatus;
        const result = await uploadYouTubeVideo({
          socialAccountId: a.id,
          title: input.title,
          description: appendHashtagsToText(input.description, input.hashtags),
          tags: target.tags.length ? target.tags : input.tags,
          categoryId: target.categoryId,
          privacyStatus: effectivePrivacy,
          publishAt: target.scheduleAt,
          madeForKids: target.madeForKids,
          notifySubscribers: target.notifySubscribers,
          synthetic: target.synthetic,
          mimeType: effectiveVideoBuffer.mimeType,
          data: effectiveVideoBuffer.data,
          thumbnail: ytThumb.buffer,
          embedShortCover: target.isShort,
        });
        results.youtube = {
          status: target.scheduleAt ? 'scheduled' : 'success',
          url: result.url,
          externalId: result.videoId,
          accountId: a.id,
          accountName: a.name,
          publishedAt: new Date().toISOString(),
          result,
        };
      } catch (error) {
        results.youtube = { status: 'failed', error: (error as Error).message };
      }
    })());
  }

  if (input.targets.instagram && !results.instagram) {
    jobs.push((async () => {
      try {
        const target = input.targets.instagram!;
        const a = await account(req, target.accountId, 'INSTAGRAM');
        if (!publicVideoUrl) throw new Error('Instagram requires a public video URL or Cloudinary configuration.');
        const fullCaption = appendHashtagsToText(input.caption, input.hashtags);
        if (target.scheduleAt) {
          const result = await scheduleInstagramReel({
            videoUrl: publicVideoUrl,
            caption: fullCaption,
            scheduledAt: target.scheduleAt,
            socialAccountId: a.id,
            coverUrl: igThumb.coverUrl,
            coverDataUri: igThumb.coverDataUri,
            shareToFeed: target.shareToFeed,
            draftId: id,
          });
          results.instagram = {
            status: 'scheduled',
            externalId: result.id,
            accountId: a.id,
            accountName: a.name,
            publishedAt: target.scheduleAt,
          };
        } else {
          const result = await publishInstagramReel({
            videoUrl: publicVideoUrl,
            caption: fullCaption,
            socialAccountId: a.id,
            coverUrl: igThumb.coverUrl,
            coverDataUri: igThumb.coverDataUri,
            shareToFeed: target.shareToFeed,
          });
          results.instagram = {
            status: 'success',
            url: result.permalink,
            externalId: result.mediaId,
            accountId: a.id,
            accountName: a.name,
            publishedAt: new Date().toISOString(),
          };
        }
      } catch (error) {
        results.instagram = { status: 'failed', error: (error as Error).message };
      }
    })());
  }

  if (input.targets.facebook && !results.facebook) {
    jobs.push((async () => {
      try {
        const target = input.targets.facebook!;
        const a = await account(req, target.pageId, 'FACEBOOK');
        const fbTags = input.facebookHashtags.length ? input.facebookHashtags : input.hashtags;
        const fullFbText = appendHashtagsToText(target.description || input.description || input.caption, fbTags);

        if (target.publishType === 'post') {
          const msg = [target.title || input.title, fullFbText].filter(Boolean).join('\n\n');
          if (!msg.trim()) throw new Error('Facebook post message cannot be empty.');
          const result = await publishFacebookPost(a.id, msg);
          results.facebook = {
            status: 'success',
            url: `https://www.facebook.com/${result.id}`,
            externalId: result.id,
            accountId: a.id,
            accountName: a.name,
            publishedAt: new Date().toISOString(),
          };
        } else {
          if (!publicVideoUrl) throw new Error('Facebook video requires a public video URL or Cloudinary configuration.');
          const result = await publishFacebookVideo({
            socialAccountId: a.id,
            videoUrl: publicVideoUrl,
            title: target.title || input.title,
            description: fullFbText,
            scheduledPublishTime: target.scheduleAt ? Math.floor(new Date(target.scheduleAt).getTime() / 1000) : undefined,
            thumbnailBuffer: fbThumb.buffer,
          });
          results.facebook = {
            status: result.scheduled ? 'scheduled' : 'success',
            url: result.url,
            externalId: result.id,
            accountId: a.id,
            accountName: a.name,
            publishedAt: target.scheduleAt || new Date().toISOString(),
            result,
          };
        }
      } catch (error) {
        results.facebook = { status: 'failed', error: (error as Error).message };
      }
    })());
  }

  await Promise.allSettled(jobs);
  const status = resultStatus(results);
  const resultValues = Object.values(results) as Array<{ status?: string }>;
  const hasRemainingScheduled = resultValues.some((r) => r?.status === 'scheduled');
  const hasAnySuccess = resultValues.some((r) => r?.status === 'success');
  const nextDraftStatus = hasRemainingScheduled
    ? 'SCHEDULED'
    : hasAnySuccess
      ? 'PUBLISHED'
      : 'FAILED';
  const scheduledCandidates = [
    input.targets.youtube?.scheduleAt,
    input.targets.instagram?.scheduleAt,
    input.targets.facebook?.scheduleAt,
  ]
    .filter((v): v is string => typeof v === 'string' && Boolean(v))
    .map((v) => new Date(v))
    .filter((d) => !Number.isNaN(d.getTime()))
    .sort((a, b) => a.getTime() - b.getTime());
  const nextScheduledFor = hasRemainingScheduled ? scheduledCandidates[0] ?? null : null;

  const preservedTargets =
    preservedDraftBody.targets &&
    typeof preservedDraftBody.targets === 'object' &&
    !Array.isArray(preservedDraftBody.targets)
      ? (preservedDraftBody.targets as Record<string, unknown>)
      : {};
  const mergedTargets = { ...preservedTargets, ...input.targets };
  const body = JSON.stringify({
    ...preservedDraftBody,
    automationCenter: true,
    title: input.title,
    targets: mergedTargets,
    results,
    videoUrl: publicVideoUrl || (typeof preservedDraftBody.videoUrl === 'string' ? preservedDraftBody.videoUrl : input.videoUrl),
    thumbnail:
      input.thumbnail ||
      input.thumbnails?.youtube ||
      input.thumbnails?.instagram ||
      input.thumbnails?.facebook ||
      preservedDraftBody.thumbnail,
    thumbnails: input.thumbnails || preservedDraftBody.thumbnails,
    description: input.description ?? preservedDraftBody.description,
    caption: input.caption ?? preservedDraftBody.caption,
    hashtags: input.hashtags?.length ? input.hashtags : preservedDraftBody.hashtags,
  });
  await prisma.contentDraft.upsert({
    where: { id },
    create: {
      id,
      workspaceId: req.user!.workspaceId,
      userId: req.user!.id,
      title: input.title,
      body,
      platform: 'YOUTUBE',
      status: nextDraftStatus,
      scheduledFor: nextScheduledFor,
    },
    update: {
      title: input.title,
      body,
      status: nextDraftStatus,
      ...(nextScheduledFor ? { scheduledFor: nextScheduledFor } : {}),
    },
  });

  const linkedProjects = await prisma.contentProject.findMany({
    where: { workspaceId: req.user!.workspaceId, linkedDraftId: id },
    select: { id: true },
  });
  for (const proj of linkedProjects) {
    await syncProjectPublishState(req.user!.workspaceId, proj.id).catch(() => {});
  }

  const errorSummary = summarizePublishFailure(results);
  invalidateHistoryCache(req.user!.workspaceId);
  if (status !== 'failed') {
    void captureWorkspaceSnapshots(req.user!.workspaceId).catch(() => {});
  }

  const resultEntries = Object.entries(results) as Array<
    [string, { status?: string } | undefined]
  >;
  const succeededPlatforms = resultEntries
    .filter(([, r]) => r && (r.status === 'success' || r.status === 'scheduled'))
    .map(([p, r]) => `${p.toUpperCase()} (${r?.status})`);
  const hasScheduled = resultEntries.some(([, r]) => r?.status === 'scheduled');
  void emitNotification({
    userId: req.user!.id,
    workspaceId: req.user!.workspaceId,
    type: status === 'failed' ? 'error' : status === 'partial' ? 'warning' : 'success',
    category: 'publishing',
    title:
      status === 'failed'
        ? `Publish failed: ${input.title}`
        : status === 'partial'
          ? `Partially published: ${input.title}`
          : hasScheduled
            ? `Post scheduled: ${input.title}`
            : `Published: ${input.title}`,
    message:
      status === 'failed'
        ? errorSummary || 'Publishing failed on all selected platforms.'
        : status === 'partial'
          ? `Succeeded: ${succeededPlatforms.join(', ')}. ${errorSummary || ''}`.trim()
          : `Completed on ${succeededPlatforms.join(', ') || 'selected platforms'}.`,
    link: '/dashboard/content',
    dedupeKey: `publish:${id}:${status}`,
  }).catch(() => {});

  res.status(status === 'failed' ? 502 : 200).json({
    automationId: id,
    status,
    results,
    ...(errorSummary ? { error: errorSummary } : {}),
  });
  } finally {
    if (lockId) {
      inFlightPublishes.delete(lockId);
    }
    if (uploadedFile?.path) {
      fs.promises.unlink(uploadedFile.path).catch(() => {});
    }
  }
}

router.post('/upload', videoUpload.single('videoFile'), publish);
router.post('/schedule', videoUpload.single('videoFile'), publish);

router.post('/adapt-thumbnail', async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      thumbnailUrl: z.string().min(1),
      ratios: z.array(z.enum(['16:9', '9:16', '4:5', '1:1'])).min(1),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid adapt-thumbnail request.' });
    return;
  }
  try {
    const localThumb = await resolveLocalThumbnail(parsed.data.thumbnailUrl);
    const master = localThumb || extractBase64Image(parsed.data.thumbnailUrl);
    if (!master.buffer || master.buffer.length === 0) {
      res.status(400).json({ error: 'Master thumbnail image could not be loaded.' });
      return;
    }
    const uniqueRatios = Array.from(new Set(parsed.data.ratios));
    const variants: Record<string, string> = {};
    for (const ratio of uniqueRatios) {
      variants[ratio] = await normalizeCoverAspect(master.buffer, ratio);
    }
    res.json({ variants });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Thumbnail adaptation failed.' });
  }
});

router.post('/reframe-topic', async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      sourceTitle: z.string().trim().min(1).max(400),
      sourceDescription: z.string().max(1000).optional(),
      category: z.string().optional(),
      platform: z.string().optional(),
      nicheId: z.string().optional(),
      nicheName: z.string().optional(),
      language: z.string().optional(),
      tone: z.string().optional(),
      scriptFormat: z.string().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'sourceTitle is required.' });
    return;
  }
  const { sourceTitle, sourceDescription, category, platform, nicheId, nicheName, language, tone, scriptFormat } = parsed.data;
  try {
    const ctx = await loadCreatorContext({
      userId: req.user!.id,
      workspaceId: req.user!.workspaceId,
      nicheId,
    });
    const prefs = (ctx.preferences || {}) as Record<string, unknown>;
    const prefLang = Array.isArray(prefs.contentLanguages) ? String(prefs.contentLanguages[0] || '').trim() : '';
    const targetLang = language?.trim() || prefLang || 'English';
    const targetTone = tone?.trim() || (typeof prefs.scriptTone === 'string' ? prefs.scriptTone : '') || 'Conversational';
    const targetFormat = scriptFormat?.trim() || (typeof prefs.scriptFormat === 'string' ? prefs.scriptFormat : '') || 'Auto — AI Recommended';
    const briefName = nicheName?.trim() || (ctx.nicheBrief as { profileName?: string } | null)?.profileName || '';

    const sourceParts = sourceTitle
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    const potentialCreatorSegments = sourceParts.slice(1).filter((p) => p.split(/\s+/).length <= 3);

    const validateTopic = (candidate: string): string | null => {
      if (!candidate || candidate.length < 10) return 'Topic too short.';
      if (candidate.includes('|') || candidate.includes('#')) return 'Contains separator or hashtag.';
      if (candidate.toLowerCase() === sourceTitle.toLowerCase()) return 'Copied original title.';
      for (const seg of potentialCreatorSegments) {
        if (seg.length >= 4 && candidate.toLowerCase().includes(seg.toLowerCase())) {
          return `Contains source branding/creator name "${seg}".`;
        }
      }
      return null;
    };

    const basePrompt = [
      `You are a professional social media content strategist specialising in original content ideation.`,
      `Your task is to analyse the provided reference video metadata, identify its underlying subject and generate one completely original content topic.`,
      `Do not copy, paraphrase or simply clean the original video title. Understand the subject and develop a fresh, meaningful content angle that remains relevant to the original idea.`,
      `Never include the original creator's name, channel name, source branding, promotional keywords, hashtags or unnecessary separators unless an entity is genuinely essential to the subject.`,
      `Personalise the topic according to the user's niche, niche brief, language, content style, target platform and available preferences.`,
      `The generated topic must provide a clear direction for subsequent script generation.`,
      `Return only one final topic in ${targetLang} (6 to 15 words). Do not include explanations, quotation marks, labels or additional commentary.`,
      `Return JSON: {"topic": "..."}`,
      `Reference title: "${sourceTitle}"`,
      sourceDescription ? `Reference description: "${sourceDescription}"` : '',
      platform ? `Platform: ${platform}` : '',
      category ? `Category: ${category}` : '',
      briefName ? `Niche: ${briefName}` : '',
      `Tone: ${targetTone} | Script format: ${targetFormat}`,
    ]
      .filter(Boolean)
      .join('\n');

    let generated = '';
    let lastReason = '';
    for (let attempt = 1; attempt <= 2; attempt++) {
      const prompt =
        attempt === 1
          ? basePrompt
          : `${basePrompt}\nCORRECTION REQUIRED: Previous attempt failed validation (${lastReason}). Generate a completely original ${targetLang} topic without any creator names, channel names, or separators.`;
      const ai = (await geminiJson(prompt)) as { topic?: string };
      const candidate = (ai.topic || '').replace(/^["'“”]+|["'“”]+$/g, '').trim();
      const errReason = validateTopic(candidate);
      if (!errReason) {
        generated = candidate;
        break;
      }
      lastReason = errReason;
    }

    if (!generated) {
      res.status(502).json({
        error: `Could not generate a valid personalised topic (${lastReason || 'validation failed'}). Please retry.`,
      });
      return;
    }
    res.json({ topic: generated });
  } catch (err) {
    res.status(502).json({ error: (err as Error).message || 'AI topic generation failed. Please retry.' });
  }
});

router.post('/:id/retry', async (req: AuthRequest, res: Response) => {
  try {
    const existing = await prisma.contentDraft.findFirst({
      where: { id: String(req.params.id), workspaceId: req.user!.workspaceId },
    });
    if (!existing) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(existing.body) as Record<string, unknown>;
    } catch {
      res.status(400).json({ error: 'Post has no publishable payload.' });
      return;
    }
    const targets = (parsed.targets && typeof parsed.targets === 'object' ? parsed.targets : {}) as Record<string, Record<string, unknown>>;
    const results = (parsed.results && typeof parsed.results === 'object' ? parsed.results : {}) as Record<string, Record<string, unknown>>;
    const rawVideoUrl = typeof parsed.videoUrl === 'string' ? parsed.videoUrl : undefined;
    let publicVideoUrl = isLocalOrPrivateUrl(rawVideoUrl) ? undefined : rawVideoUrl;
    const description = typeof parsed.description === 'string' ? parsed.description : '';
    const caption = typeof parsed.caption === 'string' ? parsed.caption : '';

    const failedPlatforms = (['youtube', 'instagram', 'facebook'] as const).filter(
      (p) => results[p]?.status === 'failed' && targets[p]
    );
    if (failedPlatforms.length === 0) {
      res.status(400).json({ error: 'No failed platforms to retry.' });
      return;
    }

    const retryNeedsCloudinary = Boolean(
      failedPlatforms.includes('instagram') ||
        (failedPlatforms.includes('facebook') && targets.facebook?.publishType !== 'post')
    );
    if (retryNeedsCloudinary && !publicVideoUrl && rawVideoUrl) {
      const localRetryVideo = await resolveLocalDraftVideo(rawVideoUrl);
      if (localRetryVideo?.filePath) {
        publicVideoUrl = await uploadVideoToCloudinary(localRetryVideo.filePath);
      }
    }

    const jobs: Promise<void>[] = [];
    if (failedPlatforms.includes('youtube')) {
      jobs.push((async () => {
        try {
          const target = targets.youtube!;
          const a = await account(req, String(target.accountId || ''), 'YOUTUBE');
          if (a.connectionType !== 'OAUTH_AUTHORIZED') {
            throw new Error(`"${a.name}" is a Public Tracked (read-only) YouTube channel.`);
          }
          const localBuf = await resolveLocalDraftVideo(rawVideoUrl);
          const ytBuf = localBuf
            ? { mimeType: localBuf.mimeType, data: localBuf.data }
            : await fetchPublicVideoBuffer(publicVideoUrl || rawVideoUrl);
          if (!ytBuf) {
            throw new Error('YouTube retry requires an uploaded video file or accessible video URL.');
          }
          const thumbRaw =
            (parsed.thumbnails as Record<string, string> | undefined)?.youtube ||
            (typeof parsed.thumbnail === 'string' ? parsed.thumbnail : undefined);
          const localThumb = await resolveLocalThumbnail(thumbRaw);
          const thumb = localThumb || extractBase64Image(thumbRaw);
          const result = await uploadYouTubeVideo({
            socialAccountId: a.id,
            title: existing.title,
            description,
            tags: Array.isArray(target.tags) ? (target.tags as string[]) : [],
            privacyStatus: (target.privacyStatus as 'public' | 'private' | 'unlisted') || 'private',
            publishAt: typeof target.scheduleAt === 'string' ? target.scheduleAt : undefined,
            madeForKids: Boolean(target.madeForKids),
            notifySubscribers: target.notifySubscribers !== false,
            synthetic: Boolean(target.synthetic),
            mimeType: ytBuf.mimeType,
            data: ytBuf.data,
            thumbnail: thumb.buffer,
            embedShortCover: Boolean(target.isShort),
          });
          results.youtube = {
            status: target.scheduleAt ? 'scheduled' : 'success',
            url: result.url,
            externalId: result.videoId,
            accountId: a.id,
            accountName: a.name,
            publishedAt: new Date().toISOString(),
            result,
          };
        } catch (err) {
          results.youtube = { status: 'failed', error: (err as Error).message };
        }
      })());
    }

    if (failedPlatforms.includes('instagram')) {
      jobs.push((async () => {
        try {
          const target = targets.instagram!;
          const a = await account(req, String(target.accountId || ''), 'INSTAGRAM');
          if (!publicVideoUrl) throw new Error('Instagram requires a public video URL or Cloudinary configuration.');
          const igThumbRaw =
            (parsed.thumbnails as Record<string, string> | undefined)?.instagram ||
            (typeof parsed.thumbnail === 'string' ? parsed.thumbnail : undefined);
          const igLocal = await resolveLocalThumbnail(igThumbRaw);
          const igResolved = igLocal || extractBase64Image(igThumbRaw);
          const igCoverDataUri = igResolved.buffer
            ? await normalizeCoverAspect(igResolved.buffer, '9:16').catch(
                () => igResolved.coverDataUri
              )
            : igResolved.coverDataUri;
          const result = await publishInstagramReel({
            videoUrl: publicVideoUrl,
            caption,
            socialAccountId: a.id,
            shareToFeed: target.shareToFeed !== false,
            coverUrl: igCoverDataUri ? undefined : ('coverUrl' in igResolved ? igResolved.coverUrl : undefined),
            coverDataUri: igCoverDataUri,
          });
          results.instagram = {
            status: 'success',
            url: result.permalink,
            externalId: result.mediaId,
            accountId: a.id,
            accountName: a.name,
            publishedAt: new Date().toISOString(),
          };
        } catch (err) {
          results.instagram = { status: 'failed', error: (err as Error).message };
        }
      })());
    }

    if (failedPlatforms.includes('facebook')) {
      jobs.push((async () => {
        try {
          const target = targets.facebook!;
          const a = await account(req, String(target.pageId || ''), 'FACEBOOK');
          const fullFbText = String(target.description || description || caption || '');
          if (target.publishType === 'post') {
            const msg = [String(target.title || existing.title), fullFbText].filter(Boolean).join('\n\n');
            const result = await publishFacebookPost(a.id, msg);
            results.facebook = {
              status: 'success',
              url: `https://www.facebook.com/${result.id}`,
              externalId: result.id,
              accountId: a.id,
              accountName: a.name,
              publishedAt: new Date().toISOString(),
            };
          } else {
            if (!publicVideoUrl) throw new Error('Facebook video requires a public video URL or Cloudinary configuration.');
            const result = await publishFacebookVideo({
              socialAccountId: a.id,
              videoUrl: publicVideoUrl,
              title: String(target.title || existing.title),
              description: fullFbText,
            });
            results.facebook = {
              status: result.scheduled ? 'scheduled' : 'success',
              url: result.url,
              externalId: result.id,
              accountId: a.id,
              accountName: a.name,
              publishedAt: new Date().toISOString(),
              result,
            };
          }
        } catch (err) {
          results.facebook = { status: 'failed', error: (err as Error).message };
        }
      })());
    }

    await Promise.allSettled(jobs);
    const status = resultStatus(results);
    const nextBody = JSON.stringify({
      ...parsed,
      ...(publicVideoUrl ? { videoUrl: publicVideoUrl } : {}),
      results,
    });
    await prisma.contentDraft.update({
      where: { id: existing.id },
      data: {
        body: nextBody,
        status: status === 'completed' ? 'PUBLISHED' : status === 'partial' ? 'SCHEDULED' : 'FAILED',
      },
    });
    const errorSummary = summarizePublishFailure(results);
    invalidateHistoryCache(req.user!.workspaceId);
    res.status(status === 'failed' ? 502 : 200).json({
      automationId: existing.id,
      status,
      results,
      ...(errorSummary ? { error: errorSummary } : {}),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Retry failed.' });
  }
});

router.post('/:id/duplicate', async (req: AuthRequest, res: Response) => {
  try {
    const contentId = String(req.params.id);
    const workspaceId = req.user!.workspaceId;
    const existing = await prisma.contentDraft.findFirst({
      where: { id: contentId, workspaceId },
    });
    if (!existing) {
      res.status(404).json({ error: 'Draft not found.' });
      return;
    }

    let bodyObj: Record<string, unknown> = {};
    try {
      bodyObj = JSON.parse(existing.body) as Record<string, unknown>;
    } catch {
      bodyObj = {};
    }

    const copyTitle = `${existing.title || 'Untitled post'} (Copy)`.slice(0, 190);
    const { results: _dropResults, ...cleanBody } = bodyObj;
    const duplicated = await prisma.contentDraft.create({
      data: {
        workspaceId,
        userId: req.user!.id,
        title: copyTitle,
        body: JSON.stringify({
          ...cleanBody,
          title: copyTitle,
          automationCenter: true,
        }),
        platform: existing.platform,
        status: 'DRAFT',
      },
    });
    invalidateHistoryCache(workspaceId);
    res.status(201).json({
      id: duplicated.id,
      title: duplicated.title,
      status: duplicated.status,
      updatedAt: duplicated.updatedAt,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Could not duplicate draft.' });
  }
});

router.put('/:id', async (req: AuthRequest, res: Response) => {
  const contentId = String(req.params.id);
  const existing = await prisma.contentDraft.findFirst({ where: { id: contentId, workspaceId: req.user!.workspaceId } });
  if (!existing) { res.status(404).json({ error: 'Automation item not found.' }); return; }
  const incoming = req.body as Record<string, unknown>;
  let current: Record<string, unknown> = {};
  try { current = JSON.parse(existing.body) as Record<string, unknown>; } catch { /* replace invalid legacy data */ }
  const next: Record<string, unknown> = { ...current, automationCenter: true, ...incoming };
  const title = typeof next.title === 'string' && next.title.trim() ? next.title.trim() : existing.title;
  const status = ['DRAFT', 'SCHEDULED', 'PUBLISHED', 'FAILED'].includes(String(incoming.status)) ? String(incoming.status) as 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'FAILED' : existing.status;
  const record = await prisma.contentDraft.update({ where: { id: existing.id }, data: { title, body: JSON.stringify(next), status } });
  invalidateHistoryCache(req.user!.workspaceId);
  res.json({ id: record.id, title: record.title, status: record.status, updatedAt: record.updatedAt });
});

router.delete('/:id', async (req: AuthRequest, res: Response) => {
  const contentId = String(req.params.id);
  const workspaceId = req.user!.workspaceId;

  const existing = await prisma.contentDraft.findFirst({ where: { id: contentId, workspaceId } });
  if (existing) {
    await prisma.contentDraft.delete({ where: { id: existing.id } });
    invalidateHistoryCache(workspaceId);
    res.status(204).send();
    return;
  }

  const ytExisting = await prisma.youtubeDraft.findFirst({ where: { id: contentId, workspaceId } });
  if (ytExisting) {
    await prisma.youtubeDraft.delete({ where: { id: ytExisting.id } });
    invalidateHistoryCache(workspaceId);
    res.status(204).send();
    return;
  }

  const igExisting = await prisma.instagramDraft.findFirst({ where: { id: contentId, workspaceId } });
  if (igExisting) {
    await prisma.instagramDraft.delete({ where: { id: igExisting.id } });
    invalidateHistoryCache(workspaceId);
    res.status(204).send();
    return;
  }

  res.status(404).json({ error: 'Automation item not found.' });
});

export default router;
