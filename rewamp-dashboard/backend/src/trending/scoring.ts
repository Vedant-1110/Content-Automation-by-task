import type { NormalizedTrendItem } from './types.js';

export type TrendClassificationValue = 'new' | 'rising' | 'peak' | 'declining';

export interface ScoreResult {
  trendScore: number;
  confidenceScore: number;
  growthPercent: number;
  classification: TrendClassificationValue;
}

/**
 * Scoring formula:
 * - Engagement-weighted base score (log-scaled for cross-platform comparability, 0-100):
 *     weighted = views * 0.01 + likes * 1.0 + comments * 3.0 + shares * 5.0 + searchVolume * 0.05
 *     trendScore = min(100, round(log10(1 + weighted) * 14.5 * 100) / 100)
 * - Confidence score (0-100):
 *     +25 if views > 0 or searchVolume > 0
 *     +20 if likes > 0
 *     +15 if comments > 0
 *     +15 if publishedAt is known
 *     +25 * min(1, snapshotCount / 3) (historical backing)
 * - Growth & Classification:
 *     - First fetch (previousScore == null): growthPercent = 0, classification = 'new'
 *     - Subsequent fetches: growthPercent = ((trendScore - previousScore) / max(1, previousScore)) * 100
 *       * growthPercent >= 15 => 'rising'
 *       * growthPercent <= -10 => 'declining'
 *       * otherwise => 'peak'
 */
export function computeTrendScore(
  item: Pick<NormalizedTrendItem, 'views' | 'likes' | 'comments' | 'shares' | 'metrics' | 'publishedAt'> & {
    rank?: number | null;
  },
  previousSnapshot?: { score: number } | null,
  snapshotCount = 0
): ScoreResult {
  const searchVolume = Number(item.metrics?.searchVolume || 0);
  const increasePct = Number(item.metrics?.increasePercentage || 0);

  const weighted =
    item.views * 0.01 +
    item.likes * 1.0 +
    item.comments * 3.0 +
    item.shares * 5.0 +
    searchVolume * 0.05 +
    Math.max(0, increasePct) * 0.5;

  const rankBonus = item.rank && item.rank >= 1 && item.rank <= 50 ? (51 - item.rank) * 0.25 : 0;
  const rawScore = weighted > 0 ? Math.log10(1 + weighted) * 14.5 + rankBonus : rankBonus;
  const trendScore = Math.min(100, Math.round(rawScore * 100) / 100);

  let confidenceScore = 0;
  if (item.views > 0 || searchVolume > 0) confidenceScore += 25;
  if (item.likes > 0) confidenceScore += 20;
  if (item.comments > 0) confidenceScore += 15;
  if (item.publishedAt) confidenceScore += 15;
  confidenceScore += Math.round(25 * Math.min(1, snapshotCount / 3));
  confidenceScore = Math.min(100, confidenceScore);

  if (!previousSnapshot) {
    return {
      trendScore,
      confidenceScore,
      growthPercent: 0,
      classification: 'new',
    };
  }

  const prevScore = Math.max(1, previousSnapshot.score);
  const growthPercent = Math.round(((trendScore - prevScore) / prevScore) * 10000) / 100;

  let classification: TrendClassificationValue = 'peak';
  if (growthPercent >= 15) {
    classification = 'rising';
  } else if (growthPercent <= -10) {
    classification = 'declining';
  }

  return {
    trendScore,
    confidenceScore,
    growthPercent,
    classification,
  };
}
