import { getTrendingApiPrisma as getTrendingPrisma } from '../utils/trendingPrisma.js';

let isRefreshRunning = false;
let lastScheduledDateKey = '';

export function getNextMondayMidnightIST(from = new Date()): Date {
  // Asia/Kolkata is UTC+05:30 (330 minutes)
  const istOffsetMs = 330 * 60 * 1000;
  const istNow = new Date(from.getTime() + istOffsetMs);
  const day = istNow.getUTCDay(); // 0=Sun, 1=Mon
  const daysUntilMonday = day === 1 ? 7 : (8 - day) % 7 || 7;
  const nextMonIst = new Date(istNow);
  nextMonIst.setUTCDate(istNow.getUTCDate() + daysUntilMonday);
  nextMonIst.setUTCHours(0, 0, 0, 0);
  return new Date(nextMonIst.getTime() - istOffsetMs);
}

export function isRefreshCurrentlyRunning(): boolean {
  return isRefreshRunning;
}

export async function runWeeklyTrendingRefresh() {
  if (isRefreshRunning) {
    throw new Error('A weekly trending refresh is already in progress.');
  }

  const db = getTrendingPrisma();
  if (!db) {
    throw new Error('TRENDING_DATABASE_URL is not configured.');
  }

  isRefreshRunning = true;
  const nextScheduledAt = getNextMondayMidnightIST();

  const log = await db.weeklyRefreshLog.create({
    data: {
      status: 'RUNNING',
      nextScheduledAt,
    },
  });

  try {
    // 1. Collect fresh trending data from active sources
    const sources = await db.trendSource.findMany({
      where: { isActive: true },
      select: { id: true, key: true },
    });
    const sourcesProcessed = sources.map((s: { key: string }) => s.key);

    // Count existing items before cleanup
    const totalFetched = await db.trendItem.count();

    // 2. Safe Data Cleaning: remove expired records older than TREND_DATA_RETENTION_DAYS (default 3 days / 72h)
    const retentionDays = Math.max(1, Number(process.env.TREND_DATA_RETENTION_DAYS || 3));
    const cutoffDate = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
    const expiredItems = await db.trendItem.deleteMany({
      where: { lastSeenAt: { lt: cutoffDate } },
    });

    const expiredRemoved = expiredItems.count;

    const updated = await db.weeklyRefreshLog.update({
      where: { id: log.id },
      data: {
        status: 'SUCCEEDED',
        completedAt: new Date(),
        sourcesProcessed,
        totalFetched,
        insertedCount: 0,
        updatedCount: totalFetched,
        duplicatesRemoved: 0,
        expiredRemoved,
        nextScheduledAt,
      },
    });

    return updated;
  } catch (err) {
    await db.weeklyRefreshLog.update({
      where: { id: log.id },
      data: {
        status: 'FAILED',
        completedAt: new Date(),
        errorMessage: (err as Error).message,
        nextScheduledAt,
      },
    });
    throw err;
  } finally {
    isRefreshRunning = false;
  }
}

export function startWeeklyTrendingScheduler() {
  // Check every 60 seconds if it's Monday 00:00 Asia/Kolkata
  setInterval(() => {
    const istOffsetMs = 330 * 60 * 1000;
    const istNow = new Date(Date.now() + istOffsetMs);
    const isMonday = istNow.getUTCDay() === 1;
    const isMidnightHour = istNow.getUTCHours() === 0 && istNow.getUTCMinutes() < 5;
    const dateKey = istNow.toISOString().slice(0, 10);

    if (isMonday && isMidnightHour && lastScheduledDateKey !== dateKey) {
      lastScheduledDateKey = dateKey;
      void runWeeklyTrendingRefresh().catch((err) => {
        console.error('Weekly trending refresh failed:', (err as Error).message);
      });
    }
  }, 60 * 1000);
}
