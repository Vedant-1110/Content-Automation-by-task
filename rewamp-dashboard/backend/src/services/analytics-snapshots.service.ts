import { prisma } from '../utils/prisma.js';
import type { Platform } from '@prisma/client';

export type AnalyticsTimeRange = '24h' | '7d' | '30d' | '90d' | '12m' | 'custom';
export type AnalyticsViewMode = 'interval' | 'cumulative';

const MILESTONE_WINDOWS: Array<{ label: string; hours: number }> = [
  { label: '1h', hours: 1 },
  { label: '6h', hours: 6 },
  { label: '12h', hours: 12 },
  { label: '24h', hours: 24 },
  { label: '48h', hours: 48 },
  { label: '7d', hours: 168 },
];

export async function captureWorkspaceSnapshots(workspaceId: string): Promise<{ captured: number }> {
  const [videos, workspace] = await Promise.all([
    prisma.socialVideo.findMany({
      where: { socialAccount: { workspaceId } },
      select: {
        id: true,
        socialAccountId: true,
        viewCount: true,
        likeCount: true,
        commentCount: true,
        publishedAt: true,
        createdAt: true,
        socialAccount: { select: { userId: true, platform: true } },
      },
      orderBy: { publishedAt: 'desc' },
      take: 250,
    }),
    prisma.workspace.findUnique({ where: { id: workspaceId }, select: { ownerId: true } }),
  ]);

  if (!videos.length) return { captured: 0 };

  const now = new Date();
  const hourBucket = now.toISOString().slice(0, 13); // e.g. 2026-12-26T14
  let captured = 0;

  for (const v of videos) {
    const userId = v.socialAccount?.userId || workspace?.ownerId || '';
    if (!userId || !v.socialAccount?.platform) continue;

    await prisma.analyticsSnapshot.upsert({
      where: {
        workspaceId_socialAccountId_contentId_bucketDate: {
          workspaceId,
          socialAccountId: v.socialAccountId,
          contentId: v.id,
          bucketDate: hourBucket,
        },
      },
      create: {
        userId,
        workspaceId,
        socialAccountId: v.socialAccountId,
        platform: v.socialAccount.platform,
        contentId: v.id,
        views: v.viewCount,
        likes: v.likeCount,
        comments: v.commentCount,
        shares: 0,
        bucketDate: hourBucket,
      },
      update: {
        views: v.viewCount,
        likes: v.likeCount,
        comments: v.commentCount,
        recordedAt: now,
      },
    }).catch(() => {});
    captured += 1;

    // Capture due post milestones for recent posts (published within last 10 days)
    const pubAt = v.publishedAt || v.createdAt;
    const ageHours = (now.getTime() - pubAt.getTime()) / 3_600_000;
    if (ageHours >= 0 && ageHours <= 240) {
      for (const m of MILESTONE_WINDOWS) {
        if (ageHours < m.hours) continue;
        const dueAt = new Date(pubAt.getTime() + m.hours * 3_600_000);
        const existing = await prisma.postSnapshot.findFirst({
          where: { workspaceId, videoId: v.id, windowLabel: m.label },
          select: { id: true },
        });
        if (!existing) {
          await prisma.postSnapshot.create({
            data: {
              workspaceId,
              videoId: v.id,
              windowLabel: m.label,
              dueAt,
              capturedAt: now,
              status: 'captured',
              views: Number(v.viewCount),
              likes: v.likeCount,
              comments: v.commentCount,
            },
          }).catch(() => {});
        }
      }
    }
  }

  return { captured };
}

function resolveRangeBounds(params: {
  range: AnalyticsTimeRange;
  startDate?: string;
  endDate?: string;
}): { start: Date; end: Date; hourly: boolean } {
  const end =
    params.range === 'custom' && params.endDate
      ? new Date(`${params.endDate}T23:59:59.999Z`)
      : new Date();
  const validEnd = Number.isNaN(end.getTime()) ? new Date() : end;

  if (params.range === '24h') {
    return {
      start: new Date(validEnd.getTime() - 24 * 3_600_000),
      end: validEnd,
      hourly: true,
    };
  }
  if (params.range === 'custom' && params.startDate) {
    const start = new Date(`${params.startDate}T00:00:00.000Z`);
    if (!Number.isNaN(start.getTime())) {
      const spanHours = (validEnd.getTime() - start.getTime()) / 3_600_000;
      return { start, end: validEnd, hourly: spanHours <= 48 };
    }
  }

  const days =
    params.range === '7d'
      ? 7
      : params.range === '90d'
        ? 90
        : params.range === '12m'
          ? 365
          : 30;
  return {
    start: new Date(validEnd.getTime() - days * 86_400_000),
    end: validEnd,
    hourly: false,
  };
}

export async function getTimeVsViewsSeries(params: {
  workspaceId: string;
  platform?: string;
  accountId?: string;
  contentId?: string;
  range: AnalyticsTimeRange;
  startDate?: string;
  endDate?: string;
}) {
  const { start, end, hourly } = resolveRangeBounds(params);
  const platformUpper =
    params.platform && params.platform !== 'all'
      ? (params.platform.toUpperCase() as Platform)
      : undefined;

  const videoWhere = {
    ...(params.accountId && params.accountId !== 'all' ? { socialAccountId: params.accountId } : {}),
    ...(params.contentId && params.contentId !== 'all' ? { id: params.contentId } : {}),
    socialAccount: {
      workspaceId: params.workspaceId,
      ...(platformUpper ? { platform: platformUpper } : {}),
    },
  };

  let snapshotCount = await prisma.analyticsSnapshot.count({
    where: { workspaceId: params.workspaceId },
  });
  if (snapshotCount === 0) {
    await captureWorkspaceSnapshots(params.workspaceId);
    snapshotCount = await prisma.analyticsSnapshot.count({
      where: { workspaceId: params.workspaceId },
    });
  }

  const spanMs = Math.max(86_400_000, end.getTime() - start.getTime());
  const prevStart = new Date(start.getTime() - spanMs);

  const [snapshots, prevSnapshots, videos, milestones] = await Promise.all([
    prisma.analyticsSnapshot.findMany({
      where: {
        workspaceId: params.workspaceId,
        ...(platformUpper ? { platform: platformUpper } : {}),
        ...(params.accountId && params.accountId !== 'all'
          ? { socialAccountId: params.accountId }
          : {}),
        ...(params.contentId && params.contentId !== 'all' ? { contentId: params.contentId } : {}),
        recordedAt: { gte: start, lte: end },
      },
      orderBy: { bucketDate: 'asc' },
    }),
    prisma.analyticsSnapshot.findMany({
      where: {
        workspaceId: params.workspaceId,
        ...(platformUpper ? { platform: platformUpper } : {}),
        ...(params.accountId && params.accountId !== 'all'
          ? { socialAccountId: params.accountId }
          : {}),
        ...(params.contentId && params.contentId !== 'all' ? { contentId: params.contentId } : {}),
        recordedAt: { gte: prevStart, lt: start },
      },
      orderBy: { bucketDate: 'asc' },
    }),
    prisma.socialVideo.findMany({
      where: videoWhere,
      select: {
        id: true,
        title: true,
        viewCount: true,
        likeCount: true,
        commentCount: true,
        publishedAt: true,
        url: true,
        socialAccount: { select: { id: true, name: true, platform: true } },
      },
      orderBy: { viewCount: 'desc' },
      take: 40,
    }),
    params.contentId && params.contentId !== 'all'
      ? prisma.postSnapshot.findMany({
          where: { workspaceId: params.workspaceId, videoId: params.contentId },
          orderBy: { dueAt: 'asc' },
        })
      : Promise.resolve([]),
  ]);

  const bucketFor = (bucketDate: string): string => {
    if (hourly) {
      return bucketDate.length >= 13 ? `${bucketDate.slice(0, 13)}:00` : bucketDate;
    }
    return bucketDate.slice(0, 10);
  };

  // Track cumulative view counts per contentId at each bucket
  const perBucketContent = new Map<
    string,
    Map<string, { views: number; platform: Platform; likes: number; comments: number }>
  >();

  for (const snap of snapshots) {
    const key = bucketFor(snap.bucketDate);
    let contentMap = perBucketContent.get(key);
    if (!contentMap) {
      contentMap = new Map();
      perBucketContent.set(key, contentMap);
    }
    contentMap.set(snap.contentId, {
      views: Number(snap.views),
      platform: snap.platform,
      likes: snap.likes,
      comments: snap.comments,
    });
  }

  if (perBucketContent.size <= 1 && videos.length > 0) {
    for (const v of videos) {
      if (!v.publishedAt || v.publishedAt < start || v.publishedAt > end) continue;
      const iso = v.publishedAt.toISOString();
      const key = bucketFor(iso);
      let contentMap = perBucketContent.get(key);
      if (!contentMap) {
        contentMap = new Map();
        perBucketContent.set(key, contentMap);
      }
      if (!contentMap.has(v.id)) {
        contentMap.set(v.id, {
          views: Number(v.viewCount || 0),
          platform: v.socialAccount.platform,
          likes: v.likeCount || 0,
          comments: v.commentCount || 0,
        });
      }
    }
  }

  const sortedBuckets = Array.from(perBucketContent.keys()).sort((a, b) => a.localeCompare(b));
  const lastSeenByContent = new Map<string, number>();
  for (const prevSnap of prevSnapshots) {
    lastSeenByContent.set(prevSnap.contentId, Number(prevSnap.views));
  }

  const series = sortedBuckets.map((bucket) => {
    const contentMap = perBucketContent.get(bucket)!;
    let cumulativeViews = 0;
    let intervalViews = 0;
    let youtubeViews = 0;
    let instagramViews = 0;
    let facebookViews = 0;
    let youtubeInterval = 0;
    let instagramInterval = 0;
    let facebookInterval = 0;

    for (const [cid, rec] of contentMap.entries()) {
      cumulativeViews += rec.views;
      const prev = lastSeenByContent.get(cid);
      const delta = prev !== undefined ? Math.max(0, rec.views - prev) : rec.views;
      intervalViews += delta;
      lastSeenByContent.set(cid, rec.views);

      if (rec.platform === 'YOUTUBE') {
        youtubeViews += rec.views;
        youtubeInterval += delta;
      } else if (rec.platform === 'INSTAGRAM') {
        instagramViews += rec.views;
        instagramInterval += delta;
      } else if (rec.platform === 'FACEBOOK') {
        facebookViews += rec.views;
        facebookInterval += delta;
      }
    }

    return {
      bucket,
      label: hourly ? `${bucket.slice(11, 16)}` : bucket.slice(5),
      cumulativeViews,
      intervalViews,
      youtubeViews,
      instagramViews,
      facebookViews,
      youtubeInterval,
      instagramInterval,
      facebookInterval,
    };
  });

  // Compute previous-period baseline views only when genuine historical snapshots exist
  let previousPeriodViews: number | null = null;
  if (prevSnapshots.length > 0) {
    const latestPrevByContent = new Map<string, number>();
    for (const s of prevSnapshots) {
      latestPrevByContent.set(s.contentId, Number(s.views));
    }
    previousPeriodViews = Array.from(latestPrevByContent.values()).reduce((sum, v) => sum + v, 0);
  }

  const totalCurrentViews = videos.reduce((sum, v) => sum + Number(v.viewCount), 0);
  const totalIntervalViews = series.reduce((sum, pt) => sum + pt.intervalViews, 0);
  const daySpan = Math.max(1, Math.round(spanMs / 86_400_000));
  const bestDayPoint =
    series.length > 0
      ? series.reduce((best, pt) => (pt.intervalViews > best.intervalViews ? pt : best), series[0])
      : null;
  const highestViewedContent = videos[0]
    ? {
        id: videos[0].id,
        title: videos[0].title,
        platform: videos[0].socialAccount.platform,
        views: Number(videos[0].viewCount),
        url: videos[0].url,
      }
    : null;

  const growthPercentage =
    previousPeriodViews !== null && previousPeriodViews > 0
      ? ((totalCurrentViews - previousPeriodViews) / previousPeriodViews) * 100
      : null;

  const hasEnoughHistory = sortedBuckets.length >= 2;
  const historyNotice = hasEnoughHistory
    ? null
    : 'Snapshot collection just started for this period. Future syncs and hourly background captures will populate progressive view gains automatically.';

  return {
    range: params.range,
    start: start.toISOString(),
    end: end.toISOString(),
    hourly,
    hasEnoughHistory,
    historyNotice,
    totalSnapshots: snapshotCount,
    summary: {
      totalViews: totalCurrentViews,
      intervalViewsGained: totalIntervalViews,
      averageDailyViews: Math.round(totalCurrentViews / daySpan),
      highestViewedContent,
      bestDay: bestDayPoint
        ? {
            bucket: bestDayPoint.bucket,
            intervalViews: bestDayPoint.intervalViews,
            cumulativeViews: bestDayPoint.cumulativeViews,
          }
        : null,
      previousPeriodViews,
      growthPercentage,
    },
    series,
    contentOptions: videos.map((v) => ({
      id: v.id,
      title: v.title,
      platform: v.socialAccount.platform,
      accountName: v.socialAccount.name,
      views: Number(v.viewCount),
      publishedAt: v.publishedAt?.toISOString() || null,
    })),
    milestones: milestones.map((m) => ({
      windowLabel: m.windowLabel,
      views: m.views,
      likes: m.likes,
      comments: m.comments,
      capturedAt: m.capturedAt?.toISOString() || null,
    })),
  };
}

let snapshotTimer: NodeJS.Timeout | null = null;

export function startAnalyticsSnapshotScheduler(): void {
  if (snapshotTimer) return;
  const runSweep = async () => {
    try {
      const workspaces = await prisma.workspace.findMany({
        select: { id: true },
        take: 100,
      });
      for (const ws of workspaces) {
        await captureWorkspaceSnapshots(ws.id).catch(() => {});
      }
    } catch {
      // non-fatal background snapshot sweep
    }
  };

  setTimeout(() => {
    void runSweep();
  }, 45_000).unref();

  snapshotTimer = setInterval(() => {
    void runSweep();
  }, 60 * 60_000);
  snapshotTimer.unref();
}
