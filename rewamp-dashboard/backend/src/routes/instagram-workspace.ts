import { Router } from 'express';
import { z } from 'zod';
import {
  canSpendApifyBudget,
  getCachedTrends,
  getDynamicResultLimit,
  reconcileApifyReservation,
  recordApifyUsage,
  reserveApifyBudget,
  runDeduplicatedApify,
  storeCachedTrends,
} from '../services/apify-budget-cache.service.js';
import { AuthRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { prisma } from '../utils/prisma.js';
import { creative } from '../services/instagram-creative.js';
import {
  listInstagramMediaComments,
  listInstagramMediaWithStats,
  postInstagramComment,
  publishInstagramReel,
  replyToInstagramCommentByAccount,
  scheduleInstagramReel,
  searchInstagramHashtagReels,
  uploadVideoToCloudinary,
} from '../services/instagram.service.js';
import { publishFacebookVideo } from '../services/facebook.service.js';

const router = Router();
router.use(requireAuth);

const owner = (req: AuthRequest) => ({
  userId: req.user!.id,
  workspaceId: req.user!.workspaceId,
});

async function preferences(req: AuthRequest) {
  const scope = owner(req);
  const [brand, pref, trainedPrompts] = await Promise.all([
    prisma.brandKit.findUnique({ where: { workspaceId: scope.workspaceId } }),
    prisma.onboardingPreference.findUnique({
      where: { workspaceId_userId: scope },
    }),
    prisma.instagramPromptTraining.findMany({
      where: scope,
      orderBy: { updatedAt: 'desc' },
      take: 25,
    }),
  ]);
  const fields = [
    'contentLanguages',
    'brandVoice',
    'audienceDescription',
    'mainNiche',
    'audienceAgeRanges',
    'audienceLocation',
    'goals',
    'preferredVideoLength',
    'brandName',
    'industry',
  ];
  return {
    brand,
    preferences: Object.fromEntries(
      Object.entries(pref?.data || {}).filter(([k]) => fields.includes(k)),
    ),
    trainedPrompts,
  };
}

const db = prisma.instagramDraft;

function scoreReel(likes = 0, comments = 0, views = 0) {
  return Math.round(views * 0.1) + likes + comments * 3;
}

function normalizeReels(
  raw: Array<{
    id?: string;
    media_type?: string;
    permalink?: string;
    caption?: string;
    like_count?: number;
    comments_count?: number;
    view_count?: number;
    thumbnail_url?: string;
    video_url?: string;
    top_comments?: string[];
    owner_username?: string;
    timestamp?: string;
  }>,
) {
  const withRawScore = raw.map((item, index) => {
    const likes = Number(item.like_count || 0);
    const comments = Number(item.comments_count || 0);
    const views = Number(item.view_count || 0);
    const rawScore = scoreReel(likes, comments, views);
    const engagementRate =
      views > 0
        ? ((likes + comments) / views) * 100
        : likes > 0
          ? Math.min(100, (comments / likes) * 10 + 2)
          : 0;
    return {
      id: item.id || `ig_${index}`,
      mediaType: item.media_type || 'VIDEO',
      permalink: item.permalink || '#',
      caption: item.caption || '',
      title:
        (item.caption || '').split('\n')[0].slice(0, 90) ||
        `Instagram Reel #${index + 1}`,
      likeCount: likes,
      commentCount: comments,
      viewCount: views,
      thumbnailUrl: item.thumbnail_url || '',
      ...(item.video_url ? { videoUrl: item.video_url } : {}),
      ...(item.top_comments?.length ? { topComments: item.top_comments } : {}),
      ownerUsername: item.owner_username || '',
      publishedAt: item.timestamp || new Date().toISOString(),
      engagementRate,
      rawScore,
    };
  });

  const maxScore = Math.max(1, ...withRawScore.map((r) => r.rawScore));
  return withRawScore
    .map(({ rawScore, ...rest }) => ({
      ...rest,
      trendScore: Math.max(
        1,
        Math.min(100, Math.round((rawScore / maxScore) * 100)),
      ),
    }))
    .sort((a, b) => b.trendScore - a.trendScore)
    .slice(0, 10);
}

router.get('/workspace', async (req: AuthRequest, res) => {
  const { workspaceId } = owner(req);
  const [settings, accounts, facebookAccounts] = await Promise.all([
    preferences(req),
    prisma.socialAccount.findMany({
      where: {
        workspaceId,
        platform: 'INSTAGRAM',
        connectionType: 'OAUTH_AUTHORIZED',
        status: 'ACTIVE',
      },
      select: { id: true, name: true, handle: true, avatarUrl: true },
    }),
    prisma.socialAccount.findMany({
      where: {
        workspaceId,
        platform: 'FACEBOOK',
        connectionType: 'OAUTH_AUTHORIZED',
        status: 'ACTIVE',
      },
      select: { id: true, name: true, handle: true, avatarUrl: true },
    }),
  ]);

  const envInstagramConfigured = Boolean(
    process.env.INSTAGRAM_ACCOUNT_ID?.trim() &&
      process.env.INSTAGRAM_ACCESS_TOKEN?.trim(),
  );
  const cloudinaryConfigured = Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim(),
  );

  const normalizedAccounts = [
    ...accounts,
    ...(envInstagramConfigured && accounts.length === 0
      ? [
          {
            id: 'env',
            name: 'Instagram (.env account)',
            handle: process.env.INSTAGRAM_ACCOUNT_ID!.trim(),
            avatarUrl: null,
          },
        ]
      : []),
  ];

  res.json({
    ...settings,
    accounts: normalizedAccounts,
    facebookAccounts,
    envInstagramConfigured,
    cloudinaryConfigured,
  });
});

router.get('/trends', async (req: AuthRequest, res) => {
  try {
    const rawQuery = String(req.query.q || req.query.niche || 'finance')
      .toLowerCase()
      .replace(/^#/, '')
      .replace(/[^a-z0-9_]/g, '');
    const hashtag = rawQuery || 'finance';
    const mode = req.query.mode === 'recent' ? 'recent' : 'top';
    const format = String(req.query.format || 'all');
    const country = String(req.query.country || 'IN').toUpperCase();
    const cacheOnly = req.query.cacheOnly === '1';

    const cached = await getCachedTrends('INSTAGRAM', hashtag, country).catch(() => []);
    if (cached.length >= 5 || cacheOnly) {
      res.json({
        reels: cached.map((c) => ({
          id: c.externalId,
          title: c.title,
          caption: c.description || '',
          thumbnailUrl: c.thumbnailUrl || '',
          permalink: c.url,
          ownerUsername: c.authorName || '',
          viewCount: Number(c.views),
          likeCount: Number(c.likes),
          commentCount: Number(c.comments),
          trendScore: c.trendScore,
        })),
        cached: true,
      });
      return;
    }

    let apifyError = '';
    const apifyToken = process.env.APIFY_API_TOKEN?.trim();
    if (apifyToken) {
      const dynamicLimit = await getDynamicResultLimit('INSTAGRAM').catch(() => 10);
      if (dynamicLimit <= 0) {
        res.json({ reels: [], cached: false, budgetExhausted: true, message: 'Instagram monthly Apify budget reached.' });
        return;
      }
      const reservation = await reserveApifyBudget('INSTAGRAM', dynamicLimit).catch(() => ({ reserved: true, reservationAmount: 0, reason: '' }));
      if (!reservation.reserved) {
        res.json({ reels: [], cached: false, budgetExhausted: true, message: reservation.reason });
        return;
      }
      try {
        const items = await runDeduplicatedApify(`INSTAGRAM:${hashtag}:${format}:${country}`, async () => {
          const apifyUrl = `https://api.apify.com/v2/acts/apify~instagram-hashtag-scraper/run-sync-get-dataset-items?token=${encodeURIComponent(apifyToken)}`;
          const response = await fetch(apifyUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: AbortSignal.timeout(90000),
            body: JSON.stringify({
              hashtags: [hashtag],
              resultsType: format === 'all' ? 'posts' : 'reels',
              resultsLimit: dynamicLimit,
            }),
          });
          const data = (await response.json().catch(() => null)) as
            | Array<Record<string, unknown>>
            | { error?: { message?: string } }
            | null;
          if (!response.ok || !Array.isArray(data)) {
            await reconcileApifyReservation('INSTAGRAM', reservation.reservationAmount, 0).catch(() => {});
            const detail = data && !Array.isArray(data) ? data.error?.message : undefined;
            throw new Error(
              detail
                ? `Apify Instagram scraper failed (${response.status}): ${detail}`
                : `Failed to fetch trending reels from Apify (${response.status})`
            );
          }
          await reconcileApifyReservation('INSTAGRAM', reservation.reservationAmount, data.length).catch(() => {});
          return data;
        }) as Array<{
          id?: string;
          shortCode?: string;
          type?: string;
          url?: string;
          caption?: string;
          likesCount?: number;
          commentsCount?: number;
          videoPlayCount?: number;
          videoViewCount?: number;
          displayUrl?: string;
          videoUrl?: string;
          video_url?: string;
          firstComment?: string;
          latestComments?: Array<{ text?: string }>;
          ownerUsername?: string;
          timestamp?: string;
        }>;

        const filtered = items.filter((item) => {
          if (format === 'reels') {
            return (
              item.type === 'Video' ||
              Boolean(item.videoPlayCount || item.videoViewCount || item.videoUrl || item.video_url)
            );
          }
          return true;
        });

        const reels = normalizeReels(
          filtered.map((item, index) => {
            const topComments = [
              item.firstComment,
              ...(item.latestComments || []).map((c) => c.text),
            ]
              .map((t) => String(t || '').trim().slice(0, 160))
              .filter(Boolean)
              .slice(0, 5);
            return {
              id: item.id || item.shortCode || `apify_${index}`,
              media_type: item.type === 'Video' ? 'VIDEO' : item.type || 'REELS',
              permalink:
                item.url ||
                (item.shortCode
                  ? `https://www.instagram.com/reel/${item.shortCode}/`
                  : '#'),
              caption: item.caption || '',
              like_count: item.likesCount || 0,
              comments_count: item.commentsCount || 0,
              view_count: item.videoPlayCount || item.videoViewCount || 0,
              thumbnail_url: item.displayUrl || '',
              video_url: item.videoUrl || item.video_url || '',
              top_comments: topComments,
              owner_username: item.ownerUsername || '',
              timestamp: item.timestamp || new Date().toISOString(),
            };
          }),
        );
        res.json({ ok: true, hashtag, mode, isLive: true, provider: 'apify', reels });
        return;
      } catch (err) {
        apifyError = (err as Error).message;
      }
    }

    // Fallback: try Instagram Graph API Hashtag Search if an IG account is connected
    const igAccount = await prisma.socialAccount.findFirst({
      where: {
        workspaceId: req.user!.workspaceId,
        platform: 'INSTAGRAM',
        connectionType: 'OAUTH_AUTHORIZED',
        status: 'ACTIVE',
      },
      select: { id: true },
    });

    if (
      igAccount ||
      (process.env.INSTAGRAM_ACCOUNT_ID?.trim() &&
        process.env.INSTAGRAM_ACCESS_TOKEN?.trim())
    ) {
      try {
        const graphItems = await searchInstagramHashtagReels(
          hashtag,
          mode,
          igAccount?.id || 'env',
        );
        const reels = normalizeReels(graphItems);
        res.json({
          ok: true,
          hashtag,
          mode,
          isLive: true,
          provider: 'instagram_graph',
          reels,
        });
        return;
      } catch {
        // Fall through cleanly if hashtag search permission is unavailable
      }
    }

    if (apifyError) {
      throw new Error(apifyError);
    }

    res.json({
      ok: true,
      hashtag,
      mode,
      isLive: false,
      provider: 'unconfigured',
      reels: [],
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: (err as Error).message || 'Trending reels provider failed',
    });
  }
});

router.get('/drafts', async (req: AuthRequest, res) => {
  res.json(
    await db.findMany({
      where: owner(req),
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        title: true,
        status: true,
        result: true,
        updatedAt: true,
      },
    }),
  );
});

router.get('/drafts/:id', async (req: AuthRequest, res) => {
  const d = await db.findFirst({
    where: { ...owner(req), id: String(req.params.id) },
  });
  if (!d) {
    res.status(404).json({ error: 'Draft unavailable' });
    return;
  }
  res.json(d);
});

router.put('/drafts/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id),
    scope = owner(req),
    state = req.body;
  if (!state || typeof state.topic !== 'string' || state.id !== id) {
    res.status(400).json({ error: 'Invalid draft' });
    return;
  }
  const data = {
    title: String(state.title || state.topic || 'Untitled reel'),
    state,
  };
  await db.upsert({
    where: { id, ...scope },
    create: { id, ...scope, ...data },
    update: data,
    select: { id: true },
  });
  res.json({ id });
});

router.get('/prompts', async (req: AuthRequest, res) => {
  const prompts = await prisma.instagramPromptTraining.findMany({
    where: owner(req),
    orderBy: { updatedAt: 'desc' },
  });
  res.json({ prompts });
});

router.post('/prompts', async (req: AuthRequest, res) => {
  try {
    const body = z
      .object({
        name: z.string().trim().min(1).max(100),
        prompt: z.string().trim().min(3).max(2000),
        keywords: z.array(z.string().trim().min(1)).max(30).default([]),
        style: z.string().trim().max(50).optional(),
      })
      .parse(req.body);
    const created = await prisma.instagramPromptTraining.create({
      data: {
        ...owner(req),
        name: body.name,
        prompt: body.prompt,
        keywords: body.keywords,
        style: body.style || null,
      },
    });
    res.status(201).json({ prompt: created });
  } catch (err) {
    res.status(400).json({
      error:
        err instanceof z.ZodError
          ? 'Enter a preset name and prompt (at least 3 characters).'
          : (err as Error).message,
    });
  }
});

router.delete('/prompts/:id', async (req: AuthRequest, res) => {
  const deleted = await prisma.instagramPromptTraining.deleteMany({
    where: { ...owner(req), id: String(req.params.id) },
  });
  if (!deleted.count) {
    res.status(404).json({ error: 'Prompt preset not found' });
    return;
  }
  res.json({ ok: true });
});

router.post('/creative', async (req: AuthRequest, res) => {
  try {
    const { action, brief, index } = z
      .object({
        action: z.enum([
          'Generate',
          'Regenerate',
          'Shorten',
          'Expand',
          'Change tone',
          'SEO',
          'art',
          'custom_art',
          'suggest_reply',
        ]),
        brief: z.record(z.string(), z.unknown()),
        index: z.number().int().min(0).max(2).optional(),
      })
      .parse(req.body);

    const prefs = await preferences(req);
    const useTraining = brief.useTrainedPrompts !== false;
    const trainedKeywords = useTraining
      ? Array.from(
          new Set(
            prefs.trainedPrompts.flatMap((p) => p.keywords || []),
          ),
        )
      : [];
    const trainedPromptSummaries = useTraining
      ? prefs.trainedPrompts.slice(0, 6).map((p) => ({
          name: p.name,
          prompt: p.prompt,
          keywords: p.keywords,
        }))
      : [];

    res.json(
      await creative(
        action,
        {
          ...brief,
          brand: prefs.brand,
          preferences: prefs.preferences,
          trainedKeywords,
          trainedPrompts: trainedPromptSummaries,
        },
        index,
      ),
    );
  } catch (e) {
    res.status(502).json({
      error:
        e instanceof z.ZodError
          ? 'Unexpected creative response. Please regenerate.'
          : (e as Error).message,
    });
  }
});

router.post(
  '/publish',
  requireRole('ADMIN', 'STRATEGIST', 'USER'),
  async (req: AuthRequest, res) => {
    const parsed = z
      .object({
        approved: z.literal(true),
        id: z.string(),
        accountId: z.string().min(1),
        title: z.string().trim().min(1).max(200),
        caption: z.string().max(2200),
        shareToFeed: z.boolean().default(true),
        scheduleAt: z.string().datetime().optional(),
        cover: z.string().max(4_000_000).optional(),
        video: z.string().optional(),
        videoUrl: z.string().url().optional(),
        crossPostFacebook: z.boolean().default(false),
        facebookAccountId: z.string().optional(),
        facebookTitle: z.string().max(200).optional(),
        facebookCaption: z.string().max(5000).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res
        .status(400)
        .json({ error: 'Confirm approval and check Reel/video details.' });
      return;
    }

    const d = parsed.data;
    const scope = owner(req);
    const where = { ...scope, id: d.id };

    if (!d.video && !d.videoUrl) {
      res
        .status(400)
        .json({ error: 'Select a video from your computer or provide a public video URL.' });
      return;
    }

    if (d.video) {
      const comma = d.video.indexOf(',');
      const header = d.video.slice(0, comma + 1);
      const bytes = Buffer.from(d.video.slice(comma + 1), 'base64');
      if (
        comma === -1 ||
        !/^data:video\/[\w.+-]+;base64,$/.test(header) ||
        !bytes.length ||
        bytes.length > 70 * 1024 * 1024
      ) {
        res
          .status(400)
          .json({ error: 'Video must be a valid video file up to 70 MB.' });
        return;
      }
    }

    if (d.scheduleAt && Date.parse(d.scheduleAt) <= Date.now()) {
      res
        .status(400)
        .json({ error: 'Choose a future local date and time for scheduling.' });
      return;
    }

    if (d.accountId !== 'env') {
      const igAcc = await prisma.socialAccount.findFirst({
        where: {
          id: d.accountId,
          workspaceId: scope.workspaceId,
          platform: 'INSTAGRAM',
          status: 'ACTIVE',
        },
      });
      if (!igAcc) {
        res.status(400).json({ error: 'Selected Instagram account not found.' });
        return;
      }
    } else if (
      !process.env.INSTAGRAM_ACCOUNT_ID?.trim() ||
      !process.env.INSTAGRAM_ACCESS_TOKEN?.trim()
    ) {
      res.status(400).json({
        error: 'Connect an Instagram account or configure INSTAGRAM_ACCOUNT_ID and INSTAGRAM_ACCESS_TOKEN.',
      });
      return;
    }

    let fbAccountId: string | undefined;
    if (d.crossPostFacebook) {
      if (!d.facebookAccountId) {
        res.status(400).json({
          error: 'Select a Facebook Page/account for 1-click cross-posting.',
        });
        return;
      }
      const fbAcc = await prisma.socialAccount.findFirst({
        where: {
          id: d.facebookAccountId,
          workspaceId: scope.workspaceId,
          platform: 'FACEBOOK',
          status: 'ACTIVE',
        },
      });
      if (!fbAcc) {
        res.status(400).json({ error: 'Selected Facebook account not found.' });
        return;
      }
      fbAccountId = fbAcc.id;
    }

    const existingDraft = await db.findFirst({ where });
    if (!existingDraft) {
      await db.create({
        data: {
          ...where,
          title: d.title,
          state: { id: d.id, topic: d.title },
          status: 'Uploading',
        },
      });
    } else {
      const lock = await db.updateMany({
        where: { ...where, status: { in: ['Draft', 'Failed', 'Scheduled', 'Published'] } },
        data: { status: 'Uploading' },
      });
      if (!lock.count) {
        res.status(409).json({
          error: 'This draft is currently uploading. Check history before retrying.',
        });
        return;
      }
    }

    const coverDataUri = d.cover
      ? d.cover.startsWith('data:image/')
        ? d.cover
        : `data:image/jpeg;base64,${d.cover}`
      : undefined;

    try {
      if (d.scheduleAt) {
        const job = await scheduleInstagramReel({
          videoUrl: d.videoUrl,
          videoDataUri: d.video,
          caption: d.caption,
          scheduledAt: d.scheduleAt,
          socialAccountId: d.accountId,
          coverDataUri,
          shareToFeed: d.shareToFeed,
          draftId: d.id,
          crossPostFacebookAccountId: fbAccountId,
          facebookCaption: d.facebookCaption || d.caption,
          facebookTitle: d.facebookTitle || d.title,
        });
        const resultPayload = {
          scheduled: true,
          scheduledAt: job.scheduledAt,
          jobId: job.id,
          cloudinaryUrl: job.cloudinaryUrl,
          coverUrl: job.coverUrl || null,
          coverStatus: job.coverUrl ? 'Applied' : 'Skipped',
          facebookScheduled: Boolean(fbAccountId),
        };
        await db.update({
          where,
          data: { status: 'Scheduled', result: resultPayload },
          select: { id: true },
        });
        res.json({ ok: true, scheduled: true, status: 'Scheduled', job, result: resultPayload });
        return;
      }

      const igResult = await publishInstagramReel({
        videoUrl: d.videoUrl,
        videoDataUri: d.video,
        caption: d.caption,
        socialAccountId: d.accountId,
        coverDataUri,
        shareToFeed: d.shareToFeed,
      });

      let facebookResult: {
        ok: boolean;
        id?: string;
        url?: string;
        error?: string;
      } | undefined;

      if (fbAccountId) {
        try {
          const fb = await publishFacebookVideo({
            socialAccountId: fbAccountId,
            videoUrl: igResult.cloudinaryUrl,
            title: d.facebookTitle || d.title,
            description: d.facebookCaption || d.caption,
          });
          facebookResult = { ok: true, id: fb.id, url: fb.url };
        } catch (fbErr) {
          facebookResult = {
            ok: false,
            error: (fbErr as Error).message || 'Facebook cross-post failed',
          };
        }
      }

      const resultPayload = {
        url: igResult.permalink,
        mediaId: igResult.mediaId,
        creationId: igResult.creationId,
        cloudinaryUrl: igResult.cloudinaryUrl,
        coverUrl: igResult.coverUrl || null,
        coverStatus: igResult.coverUrl ? 'Applied' : 'Skipped',
        facebook: facebookResult || null,
      };

      await db.update({
        where,
        data: { status: 'Published', result: resultPayload },
        select: { id: true },
      });

      res.json({
        ok: true,
        scheduled: false,
        status: 'Published',
        result: resultPayload,
      });
    } catch (err) {
      await db.updateMany({ where, data: { status: 'Failed' } });
      res.status(502).json({
        error:
          (err as Error).message ||
          'Instagram upload failed. Check your connected account & Cloudinary settings.',
      });
    }
  },
);

router.post(
  '/crosspost-facebook',
  requireRole('ADMIN', 'STRATEGIST', 'USER'),
  async (req: AuthRequest, res) => {
    try {
      const parsed = z
        .object({
          draftId: z.string().optional(),
          facebookAccountId: z.string().min(1),
          videoUrl: z.string().url().optional(),
          video: z.string().optional(),
          title: z.string().max(200).optional(),
          description: z.string().max(5000).optional(),
        })
        .parse(req.body);

      const fbAcc = await prisma.socialAccount.findFirst({
        where: {
          id: parsed.facebookAccountId,
          workspaceId: req.user!.workspaceId,
          platform: 'FACEBOOK',
          status: 'ACTIVE',
        },
      });
      if (!fbAcc) {
        res.status(404).json({ error: 'Connected Facebook Page/account not found.' });
        return;
      }

      let publicVideoUrl = parsed.videoUrl;
      if (!publicVideoUrl) {
        if (!parsed.video) {
          res.status(400).json({ error: 'Provide a video file or Cloudinary URL.' });
          return;
        }
        publicVideoUrl = await uploadVideoToCloudinary(parsed.video);
      }

      const fb = await publishFacebookVideo({
        socialAccountId: fbAcc.id,
        videoUrl: publicVideoUrl,
        title: parsed.title,
        description: parsed.description,
      });

      if (parsed.draftId) {
        const draft = await db.findFirst({
          where: { ...owner(req), id: parsed.draftId },
        });
        if (draft) {
          const prev = (draft.result as Record<string, unknown> | null) || {};
          await db.update({
            where: { id: draft.id },
            data: {
              result: {
                ...prev,
                cloudinaryUrl: prev.cloudinaryUrl || publicVideoUrl,
                facebook: { ok: true, id: fb.id, url: fb.url },
              },
            },
          });
        }
      }

      res.json({ ok: true, facebook: { ok: true, id: fb.id, url: fb.url } });
    } catch (err) {
      res.status(502).json({
        error: (err as Error).message || 'Facebook 1-click upload failed.',
      });
    }
  },
);

router.get('/media', async (req: AuthRequest, res) => {
  try {
    const accountId =
      typeof req.query.accountId === 'string' && req.query.accountId
        ? req.query.accountId
        : undefined;

    if (accountId && accountId !== 'env') {
      const own = await prisma.socialAccount.findFirst({
        where: {
          id: accountId,
          workspaceId: req.user!.workspaceId,
          platform: 'INSTAGRAM',
        },
      });
      if (!own) {
        res.status(404).json({ error: 'Instagram account not found' });
        return;
      }
    }

    try {
      const media = await listInstagramMediaWithStats(accountId);
      res.json({ ok: true, isLive: true, media });
      return;
    } catch (liveErr) {
      // Fallback to synced SocialVideo records in DB if live API fails/unconfigured
      const dbMedia = await prisma.socialVideo.findMany({
        where: {
          socialAccount: {
            workspaceId: req.user!.workspaceId,
            platform: 'INSTAGRAM',
            ...(accountId && accountId !== 'env' ? { id: accountId } : {}),
          },
        },
        orderBy: { publishedAt: 'desc' },
        take: 20,
      });
      res.json({
        ok: true,
        isLive: false,
        note: (liveErr as Error).message,
        media: dbMedia.map((m) => ({
          id: m.externalId,
          caption: m.description || m.title,
          mediaType: 'VIDEO',
          thumbnailUrl: m.thumbnailUrl || '',
          permalink: m.url || '#',
          timestamp: (m.publishedAt || m.createdAt).toISOString(),
          likeCount: m.likeCount,
          commentsCount: m.commentCount,
          viewCount: Number(m.viewCount || 0),
        })),
      });
    }
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/media/:mediaId/comments', async (req: AuthRequest, res) => {
  try {
    const mediaId = String(req.params.mediaId);
    const accountId =
      typeof req.query.accountId === 'string' ? req.query.accountId : undefined;
    const comments = await listInstagramMediaComments(mediaId, accountId);
    res.json({ ok: true, comments });
  } catch (err) {
    res.status(502).json({
      error: (err as Error).message || 'Could not load Instagram comments.',
    });
  }
});

router.post('/media/:mediaId/comments', async (req: AuthRequest, res) => {
  try {
    const mediaId = String(req.params.mediaId);
    const { message, accountId } = z
      .object({
        message: z.string().trim().min(1).max(2200),
        accountId: z.string().optional(),
      })
      .parse(req.body);
    const posted = await postInstagramComment(mediaId, message, accountId);
    res.status(201).json({ ok: true, comment: posted });
  } catch (err) {
    res.status(502).json({
      error: (err as Error).message || 'Could not post Instagram comment.',
    });
  }
});

router.post('/comments/:commentId/replies', async (req: AuthRequest, res) => {
  try {
    const commentId = String(req.params.commentId);
    const { message, accountId } = z
      .object({
        message: z.string().trim().min(1).max(2200),
        accountId: z.string().optional(),
      })
      .parse(req.body);
    const reply = await replyToInstagramCommentByAccount(
      commentId,
      message,
      accountId,
    );
    res.status(201).json({ ok: true, reply });
  } catch (err) {
    res.status(502).json({
      error: (err as Error).message || 'Could not post Instagram reply.',
    });
  }
});

router.use(
  (
    _err: unknown,
    _req: AuthRequest,
    res: import('express').Response,
    _next: import('express').NextFunction,
  ) => {
    res.status(500).json({
      error: 'Instagram workspace request failed. Check database connectivity.',
    });
  },
);

export default router;
