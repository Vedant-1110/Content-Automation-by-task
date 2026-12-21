import crypto from 'node:crypto';
import { z } from 'zod';

export const DEFAULT_TRENDING_REGION = (
  process.env.TRENDING_DEFAULT_REGION || 'IN'
)
  .trim()
  .toUpperCase() || 'IN';

export const ConnectorTargetSchema = z.object({
  id: z.string(),
  region: z.string().min(2).max(10).default(DEFAULT_TRENDING_REGION),
  category: z.string().nullable().optional(),
  query: z.string().default(''),
  targetType: z.string().default('region'),
});

export type ConnectorTarget = z.infer<typeof ConnectorTargetSchema>;

export const NormalizedTrendItemSchema = z.object({
  externalId: z.string().min(1),
  platform: z.string().min(1),
  kind: z.enum(['video', 'post', 'reel', 'hashtag', 'query']),
  title: z.string().min(1),
  description: z.string().nullable().optional(),
  url: z.string().min(1),
  thumbnailUrl: z.string().nullable().optional(),
  authorName: z.string().nullable().optional(),
  authorId: z.string().nullable().optional(),
  region: z.string().min(2).max(10).default(DEFAULT_TRENDING_REGION),
  language: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  hashtags: z.array(z.string()).default([]),
  keywords: z.array(z.string()).default([]),
  views: z.number().int().nonnegative().default(0),
  likes: z.number().int().nonnegative().default(0),
  comments: z.number().int().nonnegative().default(0),
  shares: z.number().int().nonnegative().default(0),
  metrics: z.record(z.string(), z.unknown()).default({}),
  publishedAt: z.date().nullable().optional(),
  rank: z.number().int().positive().nullable().optional(),
  rawPayload: z.record(z.string(), z.unknown()).default({}),
});

export type NormalizedTrendItem = z.infer<typeof NormalizedTrendItemSchema>;

export const NormalizedTrendKeywordSchema = z.object({
  keyword: z.string().min(1),
  region: z.string().min(2).max(10).default(DEFAULT_TRENDING_REGION),
  interestScore: z.number().nonnegative().default(0),
  interestOverTime: z
    .array(z.object({ date: z.string(), value: z.number() }))
    .default([]),
  relatedQueries: z
    .array(
      z.object({
        query: z.string(),
        value: z.union([z.string(), z.number()]).optional(),
      })
    )
    .default([]),
  isRising: z.boolean().default(false),
  rawPayload: z.record(z.string(), z.unknown()).default({}),
});

export type NormalizedTrendKeyword = z.infer<typeof NormalizedTrendKeywordSchema>;

export interface ConnectorFetchResult {
  items: NormalizedTrendItem[];
  keywords: NormalizedTrendKeyword[];
  unitsUsed: number;
  costEstimate: number;
}

export interface TrendConnector {
  sourceKey: string;
  fetch(target: ConnectorTarget): Promise<ConnectorFetchResult>;
}

/**
 * Deterministic SHA-256 hash of mutable metadata fields.
 * Used to detect whether item metadata actually changed on re-fetch
 * so redundant TrendItem metadata updates can be skipped when only metrics/snapshots change.
 */
export function computeContentHash(item: {
  title: string;
  description?: string | null;
  url: string;
  thumbnailUrl?: string | null;
  authorName?: string | null;
}): string {
  const canonical = [
    item.title.trim(),
    (item.description || '').trim(),
    item.url.trim(),
    (item.thumbnailUrl || '').trim(),
    (item.authorName || '').trim(),
  ].join('|');
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export function extractHashtags(text: string | null | undefined): string[] {
  if (!text) return [];
  const matches = text.match(/#[a-zA-Z0-9_]+/g) || [];
  return Array.from(new Set(matches.map((tag) => tag.slice(1).toLowerCase()))).slice(0, 20);
}

export function redactProviderSecrets(message: string): string {
  return message
    .replace(/(api_key|key|token|access_token|secret)=([^&\s]+)/gi, '$1=[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]');
}
