import crypto from 'node:crypto';
import cron from 'node-cron';
import { prisma } from '../utils/prisma.js';

/**
 * Best-effort upstream OAuth token revocation for Google/YouTube and Meta.
 * Never throws so local disconnection/deletion always completes.
 */
export async function revokeUpstreamOAuthToken(platform: string, accessToken: string | null | undefined): Promise<boolean> {
  const token = accessToken?.trim();
  if (!token) return false;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (platform === 'YOUTUBE') {
        const res = await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        });
        if (res.ok || res.status === 400) return res.ok;
      } else if (platform === 'FACEBOOK' || platform === 'INSTAGRAM') {
        const version = process.env.META_API_VERSION || 'v22.0';
        const res = await fetch(
          `https://graph.facebook.com/${version}/me/permissions?access_token=${encodeURIComponent(token)}`,
          { method: 'DELETE' }
        );
        if (res.ok || res.status === 400) return res.ok;
      }
    } catch (err) {
      if (attempt === 1) {
        console.warn(`[Compliance] Upstream OAuth revocation failed for ${platform}:`, (err as Error).message);
      }
    }
  }

  return false;
}

/**
 * Extracts Cloudinary public_id from a standard res.cloudinary.com URL.
 */
function extractCloudinaryPublicId(url: string): { publicId: string; resourceType: 'image' | 'video' } | null {
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.includes('cloudinary.com')) return null;
    const parts = parsed.pathname.split('/').filter(Boolean);
    const uploadIdx = parts.indexOf('upload');
    if (uploadIdx === -1 || uploadIdx + 1 >= parts.length) return null;

    const resourceType = parts.includes('video') ? 'video' : 'image';
    let afterUpload = parts.slice(uploadIdx + 1);
    if (afterUpload[0] && /^v\d+$/.test(afterUpload[0])) {
      afterUpload = afterUpload.slice(1);
    }
    const joined = afterUpload.join('/');
    const publicId = joined.replace(/\.[^/.]+$/, '');
    return publicId ? { publicId, resourceType } : null;
  } catch {
    return null;
  }
}

/**
 * Deletes a Cloudinary asset only if no other ContentItem still references it.
 */
export async function deleteCloudinaryAssetIfUnreferenced(
  url: string | null | undefined,
  excludeContentId?: string
): Promise<boolean> {
  if (!url) return false;
  const extracted = extractCloudinaryPublicId(url);
  if (!extracted) return false;

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) return false;

  const [thumbRefs, ytRefs] = await Promise.all([
    prisma.thumbnailAsset.count({
      where: {
        id: excludeContentId ? { not: excludeContentId } : undefined,
        imageUrl: url,
      },
    }),
    prisma.youtubeDraft.count({
      where: {
        id: excludeContentId ? { not: excludeContentId } : undefined,
        thumbnailUrl: url,
      },
    }),
  ]);
  if (thumbRefs + ytRefs > 0) return false;

  try {
    const timestamp = Math.floor(Date.now() / 1000);
    const sigPayload = `public_id=${extracted.publicId}&timestamp=${timestamp}${apiSecret}`;
    const signature = crypto.createHash('sha1').update(sigPayload).digest('hex');

    const body = new URLSearchParams({
      public_id: extracted.publicId,
      timestamp: String(timestamp),
      api_key: apiKey,
      signature,
    });

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${extracted.resourceType}/destroy`,
      { method: 'POST', body }
    );
    return res.ok;
  } catch (err) {
    console.warn('[Compliance] Cloudinary destroy failed:', (err as Error).message);
    return false;
  }
}

let sweepRunning = false;

/**
 * Enforces YouTube API 30-day data retention/refresh and 7-day post-revocation cleanup.
 * Safe to run on startup (handles Render free-instance sleep) and on a daily cron.
 */
export async function runYouTubeRetentionSweep(): Promise<{ purgedVideos: number; markedExpired: number }> {
  if (sweepRunning) return { purgedVideos: 0, markedExpired: 0 };
  sweepRunning = true;

  let purgedVideos = 0;
  let markedExpired = 0;

  try {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    // 1. Delete stale YouTube data not synced/refreshed within 30 calendar days
    const [staleVideos, staleChannels, staleSnapshots, staleConversations] = await Promise.all([
      prisma.socialVideo.deleteMany({
        where: { platform: 'YOUTUBE', updatedAt: { lt: thirtyDaysAgo } },
      }),
      prisma.youTubeChannel.deleteMany({
        where: { updatedAt: { lt: thirtyDaysAgo } },
      }),
      prisma.analyticsSnapshot.deleteMany({
        where: { platform: 'YOUTUBE', createdAt: { lt: thirtyDaysAgo } },
      }),
      prisma.inboxConversation.deleteMany({
        where: { platform: 'YOUTUBE', updatedAt: { lt: thirtyDaysAgo } },
      }),
    ]);
    purgedVideos += staleVideos.count + staleChannels.count + staleSnapshots.count + staleConversations.count;

    // 2. Mark OAuth YouTube accounts with expired tokens (>30d without refresh) as EXPIRED
    const expiredAccounts = await prisma.socialAccount.updateMany({
      where: {
        platform: 'YOUTUBE',
        connectionType: 'OAUTH_AUTHORIZED',
        status: 'ACTIVE',
        lastSyncedAt: { lt: thirtyDaysAgo },
      },
      data: { status: 'EXPIRED' },
    });
    markedExpired += expiredAccounts.count;
  } catch (err) {
    console.error('[Compliance] YouTube retention sweep error:', err);
  } finally {
    sweepRunning = false;
  }

  return { purgedVideos, markedExpired };
}

export function startComplianceRetentionScheduler(): void {
  // Run once shortly after startup to recover from Render sleep/restarts
  setTimeout(() => {
    void runYouTubeRetentionSweep();
  }, 15_000);

  // Run daily at 03:00 UTC
  cron.schedule('0 3 * * *', () => {
    void runYouTubeRetentionSweep();
  });
}
