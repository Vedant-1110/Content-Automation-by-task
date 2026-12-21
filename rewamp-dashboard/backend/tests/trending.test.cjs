const test = require('node:test');
const assert = require('node:assert/strict');
const { createJiti } = (() => {
  try {
    return require('jiti');
  } catch {
    return { createJiti: null };
  }
})();

// Load TypeScript modules via tsx/register or direct tsx if available
const tsxRegister = (() => {
  try {
    return require('tsx/cjs/api');
  } catch {
    return null;
  }
})();

if (tsxRegister && typeof tsxRegister.register === 'function') {
  tsxRegister.register();
}

const {
  NormalizedTrendItemSchema,
  computeContentHash,
  redactProviderSecrets,
} = require('../src/trending/types.ts');
const { computeTrendScore } = require('../src/trending/scoring.ts');
const { persistConnectorResult } = require('../src/trending/ingestRunner.ts');
const { serializeBigInt } = require('../src/services/trendingRead.service.ts');

test('NormalizedTrendItemSchema validates and applies IN default region', () => {
  const parsed = NormalizedTrendItemSchema.parse({
    externalId: 'vid_123',
    platform: 'YOUTUBE',
    kind: 'video',
    title: 'AI Automation in 2026',
    url: 'https://www.youtube.com/watch?v=vid_123',
    views: 50000,
    likes: 2500,
    comments: 120,
  });

  assert.equal(parsed.region, 'IN');
  assert.equal(parsed.shares, 0);
  assert.deepEqual(parsed.hashtags, []);
});

test('computeContentHash is deterministic and changes when metadata changes', () => {
  const h1 = computeContentHash({
    title: 'Test Title',
    description: 'Desc',
    url: 'https://example.com/1',
  });
  const h2 = computeContentHash({
    title: 'Test Title',
    description: 'Desc',
    url: 'https://example.com/1',
  });
  const h3 = computeContentHash({
    title: 'Updated Title',
    description: 'Desc',
    url: 'https://example.com/1',
  });

  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});

test('redactProviderSecrets masks API keys and bearer tokens', () => {
  const raw = 'Request failed at https://serpapi.com/search.json?api_key=secret123&q=ai Authorization: Bearer tok_abc';
  const safe = redactProviderSecrets(raw);
  assert.ok(!safe.includes('secret123'));
  assert.ok(!safe.includes('tok_abc'));
  assert.ok(safe.includes('[REDACTED]'));
});

test('computeTrendScore classifies first fetch as new and subsequent growth accurately', () => {
  const first = computeTrendScore(
    { views: 10000, likes: 500, comments: 40, shares: 10, metrics: {}, publishedAt: new Date() },
    null,
    0
  );
  assert.equal(first.classification, 'new');
  assert.equal(first.growthPercent, 0);
  assert.ok(first.trendScore > 0);
  assert.ok(first.confidenceScore >= 75);

  const rising = computeTrendScore(
    { views: 500000, likes: 25000, comments: 1500, shares: 400, metrics: {}, publishedAt: new Date() },
    { score: 30 },
    2
  );
  assert.equal(rising.classification, 'rising');
  assert.ok(rising.growthPercent >= 15);

  const declining = computeTrendScore(
    { views: 100, likes: 2, comments: 0, shares: 0, metrics: {}, publishedAt: new Date() },
    { score: 50 },
    3
  );
  assert.equal(declining.classification, 'declining');
  assert.ok(declining.growthPercent <= -10);
});

test('serializeBigInt converts safe BigInts to number and huge BigInts to string', () => {
  assert.equal(serializeBigInt(BigInt(42000)), 42000);
  assert.equal(serializeBigInt(BigInt('9007199254740999')), '9007199254740999');
  assert.equal(serializeBigInt(null), 0);
});

test('persistConnectorResult deduplicates/upserts TrendItems and appends snapshots only on metric change', async () => {
  const itemsStore = new Map();
  const snapshotsStore = [];
  const keywordsStore = [];

  const mockDb = {
    trendItem: {
      async findUnique({ where }) {
        const key = `${where.sourceId_externalId_region.sourceId}:${where.sourceId_externalId_region.externalId}:${where.sourceId_externalId_region.region}`;
        const row = itemsStore.get(key);
        if (!row) return null;
        const itemSnaps = snapshotsStore
          .filter((s) => s.trendItemId === row.id)
          .sort((a, b) => b.capturedAt - a.capturedAt);
        return {
          ...row,
          snapshots: itemSnaps.slice(0, 1),
          _count: { snapshots: itemSnaps.length },
        };
      },
      async create({ data }) {
        const id = `item_${itemsStore.size + 1}`;
        const row = { id, ...data };
        itemsStore.set(`${data.sourceId}:${data.externalId}:${data.region}`, row);
        return row;
      },
      async update({ where, data }) {
        for (const [k, v] of itemsStore.entries()) {
          if (v.id === where.id) {
            const updated = { ...v, ...data };
            itemsStore.set(k, updated);
            return updated;
          }
        }
        throw new Error('Not found');
      },
    },
    trendSnapshot: {
      async create({ data }) {
        const snap = { id: `snap_${snapshotsStore.length + 1}`, ...data };
        snapshotsStore.push(snap);
        return snap;
      },
    },
    trendKeyword: {
      async create({ data }) {
        const kw = { id: `kw_${keywordsStore.length + 1}`, ...data };
        keywordsStore.push(kw);
        return kw;
      },
      async upsert({ create }) {
        const kw = { id: `kw_${keywordsStore.length + 1}`, ...create };
        keywordsStore.push(kw);
        return kw;
      },
    },
  };

  const payload = {
    items: [
      {
        externalId: 'yt_abc',
        platform: 'YOUTUBE',
        kind: 'video',
        title: 'Test Video',
        description: null,
        url: 'https://youtube.com/watch?v=yt_abc',
        thumbnailUrl: null,
        authorName: 'Creator',
        authorId: 'ch_1',
        region: 'IN',
        language: null,
        category: null,
        hashtags: [],
        keywords: [],
        views: 1000,
        likes: 50,
        comments: 5,
        shares: 0,
        metrics: {},
        publishedAt: new Date(),
        rank: 1,
        rawPayload: {},
      },
    ],
    keywords: [
      {
        keyword: 'ai tools',
        region: 'IN',
        interestScore: 80,
        interestOverTime: [],
        relatedQueries: [],
        isRising: true,
        rawPayload: {},
      },
    ],
    unitsUsed: 1,
    costEstimate: 0,
  };

  const r1 = await persistConnectorResult(mockDb, 'src_yt', 'IN', payload);
  assert.equal(r1.inserted, 1);
  assert.equal(r1.updated, 0);
  assert.equal(snapshotsStore.length, 1);
  assert.equal(keywordsStore.length, 1);

  // Second run with identical metrics should update lastSeenAt without duplicating item or snapshot
  const r2 = await persistConnectorResult(mockDb, 'src_yt', 'IN', payload);
  assert.equal(r2.inserted, 0);
  assert.equal(r2.updated, 1);
  assert.equal(itemsStore.size, 1);
  assert.equal(snapshotsStore.length, 1);
  assert.equal(keywordsStore.length, 2); // keyword history preserved!

  // Third run with higher views should append a second snapshot
  const r3 = await persistConnectorResult(mockDb, 'src_yt', 'IN', {
    ...payload,
    items: [{ ...payload.items[0], views: 500000, likes: 20000 }],
  });
  assert.equal(r3.updated, 1);
  assert.equal(snapshotsStore.length, 2);
});
