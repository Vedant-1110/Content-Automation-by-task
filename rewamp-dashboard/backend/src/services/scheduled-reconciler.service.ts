import { prisma } from '../utils/prisma.js';
import { decryptSecret } from '../utils/crypto.js';
import { getAuthorizedYouTubeClient } from './google-oauth.service.js';
import { readScheduledReels } from './instagram.service.js';
import { syncProjectPublishState } from './production-planner.service.js';
import { captureWorkspaceSnapshots } from './analytics-snapshots.service.js';

type PlatformKey = 'youtube' | 'instagram' | 'facebook';

interface PlatformResultEntry {
  status?: 'success' | 'scheduled' | 'failed';
  url?: string | null;
  externalId?: string | null;
  accountId?: string | null;
  accountName?: string | null;
  publishedAt?: string | null;
  error?: string | null;
  result?: Record<string, unknown>;
}

let historyInvalidator: ((workspaceId: string) => void) | null = null;
let reconcilerRunning = false;

export function registerHistoryCacheInvalidator(fn: (workspaceId: string) => void): void {
  historyInvalidator = fn;
}

function invalidateWorkspaceHistory(workspaceId: string): void {
  try {
    historyInvalidator?.(workspaceId);
  } catch {
    // ignore cache invalidation error
  }
}

export function computeDraftLifecycleFromResults(
  results: Record<string, PlatformResultEntry | undefined>,
  targets?: Record<string, Record<string, unknown> | undefined>
): {
  draftStatus: 'SCHEDULED' | 'PUBLISHED' | 'FAILED';
  nextScheduledFor: Date | null;
  hasScheduled: boolean;
  hasSuccess: boolean;
  hasFailed: boolean;
} {
  const values = Object.values(results).filter((r): r is PlatformResultEntry => Boolean(r && typeof r === 'object'));
  const hasScheduled = values.some((r) => r.status === 'scheduled');
  const hasSuccess = values.some((r) => r.status === 'success');
  const hasFailed = values.some((r) => r.status === 'failed');

  const draftStatus: 'SCHEDULED' | 'PUBLISHED' | 'FAILED' = hasScheduled
    ? 'SCHEDULED'
    : hasSuccess
      ? 'PUBLISHED'
      : 'FAILED';

  let nextScheduledFor: Date | null = null;
  if (hasScheduled) {
    const times: Date[] = [];
    for (const plat of ['youtube', 'instagram', 'facebook'] as const) {
      if (results[plat]?.status !== 'scheduled') continue;
      const cand =
        (typeof targets?.[plat]?.scheduleAt === 'string' ? (targets[plat]!.scheduleAt as string) : null) ||
        (typeof results[plat]?.publishedAt === 'string' ? results[plat]!.publishedAt : null);
      if (cand) {
        const d = new Date(cand);
        if (!Number.isNaN(d.getTime())) times.push(d);
      }
    }
    times.sort((a, b) => a.getTime() - b.getTime());
    nextScheduledFor = times[0] ?? null;
  }

  return { draftStatus, nextScheduledFor, hasScheduled, hasSuccess, hasFailed };
}

export async function syncScheduledContentDraftPlatform(params: {
  draftId?: string;
  externalJobId?: string;
  platform: PlatformKey;
  outcome: 'success' | 'failed';
  url?: string | null;
  externalId?: string | null;
  accountId?: string | null;
  publishedAt?: string | null;
  error?: string | null;
}): Promise<boolean> {
  let draft = params.draftId
    ? await prisma.contentDraft.findUnique({
        where: { id: params.draftId },
        select: { id: true, workspaceId: true, status: true, body: true },
      })
    : null;

  if (!draft && params.externalJobId) {
    const candidates = await prisma.contentDraft.findMany({
      where: {
        status: 'SCHEDULED',
        body: { contains: params.externalJobId },
        NOT: { title: { startsWith: '__COMMENT_' } },
      },
      select: { id: true, workspaceId: true, status: true, body: true },
      take: 3,
    });
    draft = candidates[0] ?? null;
  }

  if (!draft?.body) return false;

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(draft.body) as Record<string, unknown>;
  } catch {
    return false;
  }

  const prevResults = (
    parsed.results && typeof parsed.results === 'object' && !Array.isArray(parsed.results)
      ? parsed.results
      : {}
  ) as Record<string, PlatformResultEntry | undefined>;
  const targets = (
    parsed.targets && typeof parsed.targets === 'object' && !Array.isArray(parsed.targets)
      ? parsed.targets
      : {}
  ) as Record<string, Record<string, unknown> | undefined>;

  const prevEntry = prevResults[params.platform] || {};
  // Never overwrite an already confirmed successful publish
  if (prevEntry.status === 'success' && params.outcome === 'failed') {
    return false;
  }

  const nowIso = params.publishedAt || new Date().toISOString();
  const nextResults: Record<string, PlatformResultEntry | undefined> = {
    ...prevResults,
    [params.platform]: {
      ...prevEntry,
      status: params.outcome,
      ...(params.url ? { url: params.url } : {}),
      ...(params.externalId ? { externalId: params.externalId } : {}),
      ...(params.accountId ? { accountId: params.accountId } : {}),
      publishedAt: nowIso,
      ...(params.outcome === 'failed'
        ? { error: params.error || 'Scheduled publish failed' }
        : { error: null }),
    },
  };

  const lifecycle = computeDraftLifecycleFromResults(nextResults, targets);

  await prisma.contentDraft.update({
    where: { id: draft.id },
    data: {
      body: JSON.stringify({ ...parsed, results: nextResults }),
      status: lifecycle.draftStatus,
      scheduledFor: lifecycle.nextScheduledFor,
    },
  });

  const linkedProjects = await prisma.contentProject.findMany({
    where: { workspaceId: draft.workspaceId, linkedDraftId: draft.id },
    select: { id: true },
  });
  for (const proj of linkedProjects) {
    await syncProjectPublishState(draft.workspaceId, proj.id).catch(() => {});
  }

  invalidateWorkspaceHistory(draft.workspaceId);
  if (lifecycle.draftStatus === 'PUBLISHED') {
    void captureWorkspaceSnapshots(draft.workspaceId).catch(() => {});
  }
  return true;
}

async function verifyYouTubeScheduledStatus(
  accountId: string,
  videoId: string,
  scheduleAtMs: number
): Promise<{ status: 'success' | 'failed' | 'pending'; url?: string; publishedAt?: string; error?: string }> {
  try {
    const yt = await getAuthorizedYouTubeClient(accountId);
    const resp = await yt.videos.list({
      part: ['status', 'snippet'],
      id: [videoId],
    });
    const item = resp.data.items?.[0];
    if (!item?.status) return { status: 'pending' };

    const uploadStatus = item.status.uploadStatus || '';
    if (uploadStatus === 'rejected' || uploadStatus === 'failed') {
      return {
        status: 'failed',
        error: item.status.rejectionReason || item.status.failureReason || `YouTube upload ${uploadStatus}`,
      };
    }

    const isPublic = item.status.privacyStatus === 'public';
    const publishAtCleared = !item.status.publishAt && Date.now() >= scheduleAtMs && uploadStatus === 'processed';
    if (isPublic || publishAtCleared) {
      return {
        status: 'success',
        url: `https://www.youtube.com/watch?v=${videoId}`,
        publishedAt: item.snippet?.publishedAt || new Date().toISOString(),
      };
    }
    return { status: 'pending' };
  } catch {
    return { status: 'pending' };
  }
}

async function verifyFacebookScheduledStatus(
  accountId: string,
  externalId: string
): Promise<{ status: 'success' | 'failed' | 'pending'; url?: string; publishedAt?: string }> {
  try {
    const acc = await prisma.socialAccount.findUnique({
      where: { id: accountId },
      select: { accessTokenEncrypted: true },
    });
    if (!acc?.accessTokenEncrypted) return { status: 'pending' };
    const token = decryptSecret(acc.accessTokenEncrypted);
    const res = await fetch(
      `https://graph.facebook.com/v22.0/${encodeURIComponent(externalId)}?fields=id,published,scheduled_publish_time,permalink_url&access_token=${encodeURIComponent(token)}`
    );
    if (!res.ok) return { status: 'pending' };
    const data = (await res.json()) as {
      id?: string;
      published?: boolean;
      scheduled_publish_time?: number;
      permalink_url?: string;
    };
    if (data.published === true || (data.id && !data.scheduled_publish_time)) {
      const url = data.permalink_url
        ? data.permalink_url.startsWith('http')
          ? data.permalink_url
          : `https://www.facebook.com${data.permalink_url}`
        : `https://www.facebook.com/${externalId}`;
      return { status: 'success', url, publishedAt: new Date().toISOString() };
    }
    return { status: 'pending' };
  } catch {
    return { status: 'pending' };
  }
}

export async function reconcileDueScheduledDrafts(opts?: { workspaceId?: string }): Promise<number> {
  if (reconcilerRunning) return 0;
  reconcilerRunning = true;
  let repairedCount = 0;

  try {
    const scheduledDrafts = await prisma.contentDraft.findMany({
      where: {
        status: 'SCHEDULED',
        ...(opts?.workspaceId ? { workspaceId: opts.workspaceId } : {}),
        NOT: { title: { startsWith: '__COMMENT_' } },
      },
      select: { id: true, workspaceId: true, scheduledFor: true, body: true },
      take: 100,
    });

    if (scheduledDrafts.length === 0) return 0;
    const igReels = readScheduledReels();
    const now = Date.now();

    for (const draft of scheduledDrafts) {
      if (!draft.body) continue;
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(draft.body) as Record<string, unknown>;
      } catch {
        continue;
      }

      const rawResults = (
        parsed.results && typeof parsed.results === 'object' && !Array.isArray(parsed.results)
          ? parsed.results
          : {}
      ) as Record<string, PlatformResultEntry | undefined>;
      const targets = (
        parsed.targets && typeof parsed.targets === 'object' && !Array.isArray(parsed.targets)
          ? parsed.targets
          : {}
      ) as Record<string, Record<string, unknown> | undefined>;

      let changed = false;
      const nextResults: Record<string, PlatformResultEntry | undefined> = { ...rawResults };

      for (const plat of ['youtube', 'instagram', 'facebook'] as const) {
        const entry = nextResults[plat];
        if (!entry || entry.status !== 'scheduled') continue;

        const targetObj = targets[plat];
        const schedIso =
          (typeof targetObj?.scheduleAt === 'string' ? targetObj.scheduleAt : null) ||
          (typeof entry.publishedAt === 'string' ? entry.publishedAt : null) ||
          draft.scheduledFor?.toISOString() ||
          null;
        const schedMs = schedIso ? new Date(schedIso).getTime() : NaN;
        const isDue = Number.isFinite(schedMs) ? schedMs <= now : false;

        if (plat === 'instagram') {
          const job = igReels.find(
            (r) =>
              (entry.externalId && r.id === entry.externalId) ||
              (r.draftId && r.draftId === draft.id)
          );
          if (job?.status === 'PUBLISHED') {
            nextResults.instagram = {
              ...entry,
              status: 'success',
              url: job.permalink || entry.url || null,
              externalId: job.mediaId || entry.externalId || null,
              publishedAt: job.publishedAt || schedIso || new Date().toISOString(),
              error: null,
            };
            changed = true;
          } else if (job?.status === 'FAILED') {
            nextResults.instagram = {
              ...entry,
              status: 'failed',
              error: job.error || 'Scheduled Reel publishing failed.',
            };
            changed = true;
          }
          continue;
        }

        if (!isDue) continue;
        const accountId =
          (typeof entry.accountId === 'string' ? entry.accountId : null) ||
          (typeof targetObj?.accountId === 'string'
            ? (targetObj.accountId as string)
            : typeof targetObj?.pageId === 'string'
              ? (targetObj.pageId as string)
              : null);
        const externalId = typeof entry.externalId === 'string' ? entry.externalId : null;
        if (!accountId || !externalId) continue;

        if (plat === 'youtube') {
          const ytCheck = await verifyYouTubeScheduledStatus(accountId, externalId, schedMs);
          if (ytCheck.status === 'success') {
            nextResults.youtube = {
              ...entry,
              status: 'success',
              url: ytCheck.url || entry.url || null,
              publishedAt: ytCheck.publishedAt || schedIso || new Date().toISOString(),
              error: null,
            };
            changed = true;
          } else if (ytCheck.status === 'failed') {
            nextResults.youtube = {
              ...entry,
              status: 'failed',
              error: ytCheck.error || 'YouTube upload failed.',
            };
            changed = true;
          }
        } else if (plat === 'facebook') {
          const fbCheck = await verifyFacebookScheduledStatus(accountId, externalId);
          if (fbCheck.status === 'success') {
            nextResults.facebook = {
              ...entry,
              status: 'success',
              url: fbCheck.url || entry.url || null,
              publishedAt: fbCheck.publishedAt || schedIso || new Date().toISOString(),
              error: null,
            };
            changed = true;
          }
        }
      }

      const lifecycle = computeDraftLifecycleFromResults(nextResults, targets);
      const hasAnyResult = Object.values(nextResults).some((r) => Boolean(r && r.status));

      // Also repair legacy records where results have zero 'scheduled' left but DB status remained 'SCHEDULED'
      if (changed || (hasAnyResult && !lifecycle.hasScheduled && lifecycle.draftStatus !== 'SCHEDULED')) {
        await prisma.contentDraft.update({
          where: { id: draft.id },
          data: {
            body: JSON.stringify({ ...parsed, results: nextResults }),
            status: lifecycle.draftStatus,
            scheduledFor: lifecycle.nextScheduledFor,
          },
        });

        const linkedProjects = await prisma.contentProject.findMany({
          where: { workspaceId: draft.workspaceId, linkedDraftId: draft.id },
          select: { id: true },
        });
        for (const proj of linkedProjects) {
          await syncProjectPublishState(draft.workspaceId, proj.id).catch(() => {});
        }

        invalidateWorkspaceHistory(draft.workspaceId);
        if (lifecycle.draftStatus === 'PUBLISHED') {
          void captureWorkspaceSnapshots(draft.workspaceId).catch(() => {});
        }
        repairedCount += 1;
      }
    }

    return repairedCount;
  } finally {
    reconcilerRunning = false;
  }
}

export function startScheduledDraftReconciler(): void {
  void reconcileDueScheduledDrafts().catch(() => {});
  setInterval(() => {
    void reconcileDueScheduledDrafts().catch(() => {});
  }, 60_000);
}
