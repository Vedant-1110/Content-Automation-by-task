/**
 * Per-platform API quota & rate-limit guard (Task C-05).
 */
const DAILY_LIMITS: Record<string, number> = {
  YOUTUBE: 10000, // 10,000 units/day default
  INSTAGRAM: 4800, // ~200 calls/hour * 24h
  FACEBOOK: 4800,
  LINKEDIN: 1000,
};

const usageMap = new Map<string, { date: string; used: number }>();

export function reserveQuota(platform: string, cost = 1): { allowed: boolean; remaining: number } {
  const today = new Date().toISOString().slice(0, 10);
  const key = `${platform}:${today}`;
  const limit = DAILY_LIMITS[platform] ?? 1000;
  const current = usageMap.get(key);

  if (!current || current.date !== today) {
    usageMap.set(key, { date: today, used: cost });
    return { allowed: true, remaining: limit - cost };
  }

  if (current.used + cost > limit) {
    return { allowed: false, remaining: Math.max(0, limit - current.used) };
  }

  current.used += cost;
  return { allowed: true, remaining: limit - current.used };
}

export function getQuotaStatus() {
  const today = new Date().toISOString().slice(0, 10);
  return Object.entries(DAILY_LIMITS).map(([platform, limit]) => {
    const used = usageMap.get(`${platform}:${today}`)?.used ?? 0;
    return { platform, limit, used, remaining: Math.max(0, limit - used) };
  });
}
