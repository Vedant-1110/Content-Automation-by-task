import { prisma } from './prisma.js';

const REDACTED_KEYS = ['token', 'access_token', 'refresh_token', 'password', 'secret', 'authorization'];

function redactMetadata(obj?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!obj) return undefined;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (REDACTED_KEYS.some((rk) => k.toLowerCase().includes(rk))) {
      clean[k] = '[REDACTED]';
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

export const audit = {
  async log(params: {
    userId?: string;
    action: string;
    entityType?: string;
    entityId?: string;
    details?: Record<string, unknown>;
  }) {
    try {
      await prisma.activityLog.create({
        data: {
          userId: params.userId || null,
          action: params.action,
          entityType: params.entityType || null,
          entityId: params.entityId || null,
          details: (redactMetadata(params.details) as object) || undefined,
        },
      });
    } catch (err) {
      console.error('Audit log write failed:', (err as Error).message);
    }
  },
};
