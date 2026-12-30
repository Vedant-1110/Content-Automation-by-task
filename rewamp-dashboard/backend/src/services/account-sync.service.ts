import { prisma } from '../utils/prisma.js';
import { syncYouTubeAccount } from './youtube.service.js';
import { refreshGoogleAccountToken } from './google-oauth.service.js';
import { syncLinkedInAccount } from './linkedin.service.js';
import { syncFacebookAccount } from './facebook.service.js';
import { syncInstagramAccount } from './instagram.service.js';
import { emitNotification } from './notification.service.js';

export type NormalizedConnectionStatus =
  | 'CONNECTED'
  | 'SYNCING'
  | 'STALE'
  | 'EXPIRED'
  | 'REAUTH_REQUIRED'
  | 'PERMISSION_MISSING'
  | 'SYNC_FAILED'
  | 'DISCONNECTED';

const STALE_THRESHOLD_MS =
  Math.max(10, Number(process.env.ACCOUNT_SYNC_STALE_MIN) || 60) * 60_000;

const inFlightSyncs = new Map<string, Promise<{ ok: boolean; error?: string }>>();
const workspaceAutoSyncAt = new Map<string, number>();

function isPermanentAuthError(message: string): boolean {
  return /\b(invalid_grant|token has been expired|revoked|error validating access token|session has expired|oauth.*190|401|unauthorized|permission.*missing|reauth)\b|unsupported state|unable to authenticate data|invalid encrypted payload|token decryption failed/i.test(
    message
  );
}

function isMissingPermissionError(message: string): boolean {
  return /\b(permission|scope|error #10|error #200|insufficient|missing.*scope)\b/i.test(message);
}

function isTransientNetworkError(message: string): boolean {
  return /\b(timeout|timed out|etimedout|econnreset|enotfound|eai_again|fetch failed|502|503|504|429|rate limit)\b/i.test(
    message
  );
}

export function computeConnectionStatus(account: {
  id: string;
  platform: string;
  connectionType: string;
  status: string;
  lastSyncedAt: Date | null;
  tokenExpiresAt: Date | null;
  accessTokenEncrypted?: string | null;
  refreshTokenEncrypted?: string | null;
  scopes?: string[];
  metadata?: unknown;
}): {
  connectionStatus: NormalizedConnectionStatus;
  connectionStatusLabel: string;
  lastSyncError: string | null;
  needsReconnect: boolean;
} {
  const meta =
    account.metadata && typeof account.metadata === 'object'
      ? (account.metadata as Record<string, unknown>)
      : {};
  const lastSyncError = typeof meta.lastSyncError === 'string' ? meta.lastSyncError : null;

  if (inFlightSyncs.has(account.id)) {
    return {
      connectionStatus: 'SYNCING',
      connectionStatusLabel: 'Synchronising',
      lastSyncError,
      needsReconnect: false,
    };
  }

  if (account.status === 'DISCONNECTED') {
    return {
      connectionStatus: 'DISCONNECTED',
      connectionStatusLabel: 'Disconnected',
      lastSyncError,
      needsReconnect: true,
    };
  }

  if (account.status === 'REAUTH_REQUIRED' || (lastSyncError && isPermanentAuthError(lastSyncError))) {
    return {
      connectionStatus: 'REAUTH_REQUIRED',
      connectionStatusLabel: 'Reconnection required',
      lastSyncError,
      needsReconnect: true,
    };
  }

  if (lastSyncError && isMissingPermissionError(lastSyncError)) {
    return {
      connectionStatus: 'PERMISSION_MISSING',
      connectionStatusLabel: 'Permission missing',
      lastSyncError,
      needsReconnect: true,
    };
  }

  if (
    account.connectionType === 'OAUTH_AUTHORIZED' &&
    account.tokenExpiresAt &&
    account.tokenExpiresAt.getTime() <= Date.now() &&
    !account.refreshTokenEncrypted
  ) {
    return {
      connectionStatus: 'EXPIRED',
      connectionStatusLabel: 'Authentication expired',
      lastSyncError,
      needsReconnect: true,
    };
  }

  if (account.status === 'ERROR' || (lastSyncError && !isPermanentAuthError(lastSyncError))) {
    return {
      connectionStatus: 'SYNC_FAILED',
      connectionStatusLabel: 'Synchronisation failed',
      lastSyncError,
      needsReconnect: false,
    };
  }

  if (!account.lastSyncedAt || Date.now() - account.lastSyncedAt.getTime() > STALE_THRESHOLD_MS) {
    return {
      connectionStatus: 'STALE',
      connectionStatusLabel: 'Connected (data stale)',
      lastSyncError: null,
      needsReconnect: false,
    };
  }

  return {
    connectionStatus: 'CONNECTED',
    connectionStatusLabel: 'Connected',
    lastSyncError: null,
    needsReconnect: false,
  };
}

async function runWithBackoff<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: Error = new Error('Sync failed');
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err as Error;
      if (isPermanentAuthError(lastErr.message) || !isTransientNetworkError(lastErr.message)) {
        throw lastErr;
      }
      if (attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, 800 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastErr;
}

export async function syncAccountSafely(
  accountId: string
): Promise<{ ok: boolean; skipped?: boolean; error?: string; result?: unknown }> {
  const existing = inFlightSyncs.get(accountId);
  if (existing) {
    return existing;
  }

  const job = (async () => {
    const account = await prisma.socialAccount.findUnique({ where: { id: accountId } });
    if (!account) return { ok: false, error: 'Account not found' };
    if (account.status === 'DISCONNECTED' || account.status === 'REAUTH_REQUIRED') {
      return { ok: false, skipped: true, error: 'Account requires manual reconnection.' };
    }

    const prevMeta =
      account.metadata && typeof account.metadata === 'object'
        ? (account.metadata as Record<string, unknown>)
        : {};

    try {
      // Proactive OAuth token refresh for YouTube when nearing expiry (within 10 minutes)
      if (
        account.platform === 'YOUTUBE' &&
        account.connectionType === 'OAUTH_AUTHORIZED' &&
        account.refreshTokenEncrypted &&
        (!account.tokenExpiresAt || account.tokenExpiresAt.getTime() <= Date.now() + 10 * 60_000)
      ) {
        await refreshGoogleAccountToken(account.id);
      }

      const result = await runWithBackoff(async () => {
        if (account.platform === 'YOUTUBE') return syncYouTubeAccount(account.id);
        if (account.platform === 'LINKEDIN') return syncLinkedInAccount(account.id);
        if (account.platform === 'FACEBOOK') return syncFacebookAccount(account.id);
        if (account.platform === 'INSTAGRAM') return syncInstagramAccount(account.id);
        throw new Error(`Sync for ${account.platform} is not yet configured.`);
      });

      const { lastSyncError: _clearErr, ...cleanMeta } = prevMeta;
      await prisma.socialAccount.update({
        where: { id: account.id },
        data: {
          status: 'ACTIVE',
          lastSyncedAt: new Date(),
          metadata: cleanMeta as never,
        },
      });

      return { ok: true, result };
    } catch (err) {
      const msg = (err as Error).message || 'Synchronisation failed';
      const permAuth = isPermanentAuthError(msg);
      const missingPerm = isMissingPermissionError(msg);

      // Preserve ACTIVE status on transient network failures; only mark REAUTH_REQUIRED on revoked/expired auth
      await prisma.socialAccount.update({
        where: { id: account.id },
        data: {
          status: permAuth ? 'REAUTH_REQUIRED' : account.status === 'ACTIVE' ? 'ACTIVE' : 'ERROR',
          metadata: {
            ...prevMeta,
            lastSyncError: msg,
            lastSyncFailedAt: new Date().toISOString(),
            ...(missingPerm ? { permissionMissing: true } : {}),
          } as never,
        },
      }).catch(() => {});

      if (permAuth || missingPerm) {
        void emitNotification({
          userId: account.userId,
          workspaceId: account.workspaceId,
          type: 'warning',
          category: 'accounts',
          title: permAuth
            ? `${account.platform} reconnection required`
            : `${account.platform} permissions missing`,
          message: `${account.name}: ${msg}`,
          link: '/dashboard/accounts',
          dedupeKey: `account-sync-warn:${account.id}:${permAuth ? 'reauth' : 'perm'}`,
        }).catch(() => {});
      }

      return { ok: false, error: msg };
    } finally {
      inFlightSyncs.delete(accountId);
    }
  })();

  inFlightSyncs.set(accountId, job);
  return job;
}

export async function syncWorkspaceStaleAccounts(workspaceId: string, force = false): Promise<{
  synced: number;
  failed: number;
}> {
  const now = Date.now();
  const lastAuto = workspaceAutoSyncAt.get(workspaceId) || 0;
  if (!force && now - lastAuto < 5 * 60_000) {
    return { synced: 0, failed: 0 };
  }
  workspaceAutoSyncAt.set(workspaceId, now);

  const staleBefore = new Date(now - STALE_THRESHOLD_MS);
  const accounts = await prisma.socialAccount.findMany({
    where: {
      workspaceId,
      status: 'ACTIVE',
      ...(force
        ? {}
        : {
            OR: [{ lastSyncedAt: null }, { lastSyncedAt: { lt: staleBefore } }],
          }),
    },
    select: { id: true },
    take: 10,
  });

  if (accounts.length === 0) return { synced: 0, failed: 0 };

  const results = await Promise.all(accounts.map((a) => syncAccountSafely(a.id)));
  return {
    synced: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok && !r.skipped).length,
  };
}

let syncSchedulerTimer: NodeJS.Timeout | null = null;
let syncSchedulerRunning = false;

export function startAccountSyncScheduler(): void {
  if (syncSchedulerTimer) return;
  if (process.env.AUTO_SYNC_ENABLED === 'false') {
    console.info('[AutoSync] Disabled via AUTO_SYNC_ENABLED=false');
    return;
  }
  const intervalMin = Math.max(1, Number(process.env.AUTO_SYNC_INTERVAL_MINUTES) || 5);
  const concurrency = Math.max(1, Math.min(5, Number(process.env.AUTO_SYNC_CONCURRENCY) || 3));
  const intervalMs = intervalMin * 60_000;
  console.info(`[AutoSync] Scheduler started (interval=${intervalMin}m, concurrency=${concurrency})`);

  const runTick = async () => {
    if (syncSchedulerRunning) return;
    syncSchedulerRunning = true;
    try {
      const accounts = await prisma.socialAccount.findMany({
        where: {
          status: 'ACTIVE',
          connectionType: 'OAUTH_AUTHORIZED',
          platform: { in: ['INSTAGRAM', 'FACEBOOK', 'YOUTUBE'] },
        },
        select: { id: true },
        take: 30,
      });
      for (let i = 0; i < accounts.length; i += concurrency) {
        const batch = accounts.slice(i, i + concurrency);
        await Promise.all(batch.map((acc) => syncAccountSafely(acc.id).catch(() => {})));
      }
    } catch (err) {
      console.warn('[AutoSync] tick error:', (err as Error).message);
    } finally {
      syncSchedulerRunning = false;
    }
  };

  setTimeout(() => void runTick(), 10_000);
  syncSchedulerTimer = setInterval(() => void runTick(), intervalMs);
}
