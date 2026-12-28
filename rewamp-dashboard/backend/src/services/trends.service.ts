import { redactProviderSecrets } from '../trending/types.js';

const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour for keyword searches, avoids stale results

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached<T>(key: string, data: T, ttlMs = CACHE_TTL_MS): void {
  cache.set(key, { data, expiresAt: Date.now() + ttlMs });
}

export interface TrendingTopic {
  query: string;
  searchVolume?: number;
  increasePercentage?: number;
  categories?: string[];
  trendBreakdown?: string[];
  serpapiLink?: string;
}

export interface KeywordTrendItem {
  query: string;
  title?: string;
  type?: string;
  value?: string | number;
  extractedValue?: number;
  category: 'rising' | 'top';
}

export interface KeywordTrendsResponse {
  cached: boolean;
  query: string;
  geo: string;
  date: string;
  hl: string;
  categoryId?: string;
  searchType: string;
  source: string;
  lastUpdatedAt: string;
  interestNote: string;
  interestOverTime: Array<{ date: string; value: number }>;
  relatedQueries: KeywordTrendItem[];
  relatedTopics: KeywordTrendItem[];
}

const DATE_RANGE_MAP: Record<string, string> = {
  '24h': 'now 1-d',
  '7d': 'now 7-d',
  '30d': 'today 1-m',
  '90d': 'today 3-m',
  '12m': 'today 12-m',
  'now 1-d': 'now 1-d',
  'now 7-d': 'now 7-d',
  'today 1-m': 'today 1-m',
  'today 3-m': 'today 3-m',
  'today 12-m': 'today 12-m',
};

function detectLanguageForQuery(q: string, explicitHl?: string): string {
  if (explicitHl && explicitHl.trim()) return explicitHl.trim().toLowerCase();
  if (/[\u0A80-\u0AFF]/.test(q)) return 'gu';
  if (/[\u0900-\u097F]/.test(q)) return 'hi';
  return 'en';
}

async function fetchSerpApiJson<T>(url: URL): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url.toString(), { signal: AbortSignal.timeout(15000) });
  } catch (err) {
    throw new Error(`Google Trends request failed: ${(err as Error).message}`);
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    if (response.status === 401 || response.status === 403) {
      throw new Error('Invalid or unauthorized SERPAPI_KEY for Google Trends.');
    }
    if (response.status === 429) {
      throw new Error('SerpAPI quota exhausted for Google Trends. Please try again later.');
    }
    throw new Error(redactProviderSecrets(`SerpAPI error (${response.status}): ${text.slice(0, 200)}`));
  }

  const json = (await response.json()) as { error?: string } & T;
  if (json.error) {
    throw new Error(redactProviderSecrets(json.error));
  }
  return json;
}

export async function getTrendingNow(geo = 'IN', hours = 24, categoryId?: string): Promise<{
  cached: boolean;
  geo: string;
  source: string;
  lastUpdatedAt: string;
  trends: TrendingTopic[];
}> {
  const apiKey = process.env.SERPAPI_KEY?.trim();
  if (!apiKey) {
    throw new Error('SERPAPI_KEY is not configured in backend/.env');
  }

  const cleanGeo = geo.trim().toUpperCase() === 'WW' ? '' : geo.trim().toUpperCase() || 'IN';
  const cleanHours = [4, 24, 48, 168].includes(hours) ? hours : 24;
  const cacheKey = `trending:v2:${cleanGeo || 'WW'}:${cleanHours}:${categoryId || 'all'}`;
  const cachedData = getCached<{
    geo: string;
    source: string;
    lastUpdatedAt: string;
    trends: TrendingTopic[];
  }>(cacheKey);
  if (cachedData) {
    return { cached: true, ...cachedData };
  }

  const existing = inFlight.get(cacheKey);
  if (existing) {
    return existing as Promise<{
      cached: boolean;
      geo: string;
      source: string;
      lastUpdatedAt: string;
      trends: TrendingTopic[];
    }>;
  }

  const job = (async () => {
    const url = new URL('https://serpapi.com/search.json');
    url.searchParams.set('engine', 'google_trends_trending_now');
    if (cleanGeo) url.searchParams.set('geo', cleanGeo);
    url.searchParams.set('hours', String(cleanHours));
    if (categoryId && categoryId !== 'all') {
      url.searchParams.set('category_id', categoryId);
    }
    url.searchParams.set('api_key', apiKey);

    const json = await fetchSerpApiJson<{
      trending_searches?: Array<{
        query?: string;
        search_volume?: number;
        increase_percentage?: number;
        categories?: Array<{ name?: string }>;
        trend_breakdown?: string[];
        serpapi_google_trends_link?: string;
      }>;
    }>(url);

    const trends: TrendingTopic[] = (json.trending_searches || []).map((item) => ({
      query: item.query || '',
      searchVolume: item.search_volume,
      increasePercentage: item.increase_percentage,
      categories: (item.categories || []).map((c) => c.name || '').filter(Boolean),
      trendBreakdown: item.trend_breakdown || [],
      serpapiLink: item.serpapi_google_trends_link,
    }));

    const result = {
      geo: cleanGeo || 'WW',
      source: 'SerpAPI · Google Trends Trending Now',
      lastUpdatedAt: new Date().toISOString(),
      trends,
    };
    setCached(cacheKey, result, 30 * 60 * 1000);
    return { cached: false, ...result };
  })();

  inFlight.set(cacheKey, job);
  try {
    return await job;
  } finally {
    inFlight.delete(cacheKey);
  }
}

export async function getKeywordTrends(params: {
  q: string;
  geo?: string;
  date?: string;
  hl?: string;
  cat?: string;
  gprop?: string;
}): Promise<KeywordTrendsResponse> {
  const apiKey = process.env.SERPAPI_KEY?.trim();
  if (!apiKey) {
    throw new Error('SERPAPI_KEY is not configured in backend/.env');
  }

  const q = params.q.trim();
  const cleanGeo =
    params.geo && params.geo.trim().toUpperCase() !== 'WW'
      ? params.geo.trim().toUpperCase()
      : '';
  const mappedDate = DATE_RANGE_MAP[(params.date || '30d').trim()] || 'today 1-m';
  const hl = detectLanguageForQuery(q, params.hl);
  const cat = params.cat && params.cat !== 'all' ? params.cat.trim() : '';
  const gprop = params.gprop && params.gprop !== 'web' && params.gprop !== 'all' ? params.gprop.trim() : '';

  const cacheKey = `keyword:v2:${q.toLowerCase()}:${cleanGeo || 'WW'}:${mappedDate}:${hl}:${cat || 'all'}:${gprop || 'web'}`;
  const cachedData = getCached<Omit<KeywordTrendsResponse, 'cached'>>(cacheKey);
  if (cachedData) {
    return { cached: true, ...cachedData };
  }

  const existing = inFlight.get(cacheKey);
  if (existing) {
    return existing as Promise<KeywordTrendsResponse>;
  }

  const job = (async () => {
    const fetchKeywordBundle = async (opts: {
      dateArg: string;
      catArg: string;
      gpropArg: string;
    }) => {
      const buildUrl = (dataType: 'TIMESERIES' | 'RELATED_QUERIES' | 'RELATED_TOPICS') => {
        const url = new URL('https://serpapi.com/search.json');
        url.searchParams.set('engine', 'google_trends');
        url.searchParams.set('q', q);
        if (cleanGeo) url.searchParams.set('geo', cleanGeo);
        url.searchParams.set('date', opts.dateArg);
        url.searchParams.set('hl', hl);
        if (opts.catArg) url.searchParams.set('cat', opts.catArg);
        if (opts.gpropArg) url.searchParams.set('gprop', opts.gpropArg);
        url.searchParams.set('data_type', dataType);
        url.searchParams.set('api_key', apiKey);
        return url;
      };

      return Promise.all([
        fetchSerpApiJson<{
          interest_over_time?: {
            timeline_data?: Array<{
              date?: string;
              values?: Array<{ extracted_value?: number }>;
            }>;
          };
        }>(buildUrl('TIMESERIES')).catch(() => ({ interest_over_time: undefined })),
        fetchSerpApiJson<{
          related_queries?: {
            rising?: Array<{ query?: string; value?: string | number; extracted_value?: number }>;
            top?: Array<{ query?: string; value?: string | number; extracted_value?: number }>;
          };
        }>(buildUrl('RELATED_QUERIES')).catch(() => ({ related_queries: undefined })),
        fetchSerpApiJson<{
          related_topics?: {
            rising?: Array<{ topic?: { title?: string; type?: string }; value?: string | number; extracted_value?: number }>;
            top?: Array<{ topic?: { title?: string; type?: string }; value?: string | number; extracted_value?: number }>;
          };
        }>(buildUrl('RELATED_TOPICS')).catch(() => ({ related_topics: undefined })),
      ]);
    };

    let [timeseriesRes, queriesRes, topicsRes] = await fetchKeywordBundle({
      dateArg: mappedDate,
      catArg: cat,
      gpropArg: gprop,
    });

    const hasNarrowFilters = Boolean(cat || gprop || mappedDate === 'now 1-d' || mappedDate === 'now 7-d');
    const isBundleEmpty =
      !(timeseriesRes.interest_over_time?.timeline_data?.length) &&
      !(queriesRes.related_queries?.top?.length || queriesRes.related_queries?.rising?.length) &&
      !(topicsRes.related_topics?.top?.length || topicsRes.related_topics?.rising?.length);

    if (isBundleEmpty && hasNarrowFilters) {
      [timeseriesRes, queriesRes, topicsRes] = await fetchKeywordBundle({
        dateArg: 'today 1-m',
        catArg: '',
        gpropArg: '',
      });
    }

    const interestOverTime = (timeseriesRes.interest_over_time?.timeline_data || []).map((point) => ({
      date: point.date || '',
      value: point.values?.[0]?.extracted_value ?? 0,
    }));

    const isUsefulSearchQuery = (raw: string): boolean => {
      const text = raw.trim();
      if (!text || text.length > 50) return false;
      const words = text.split(/\s+/);
      if (words.length > 5) return false;
      if (/\b(is|are|was|were|in|of|the|and|or|to|for|with|by|from|that|which|who)$/i.test(text)) {
        return false;
      }
      return true;
    };

    const mapQueryList = (
      arr: Array<{ query?: string; value?: string | number; extracted_value?: number }> | undefined,
      category: 'rising' | 'top'
    ): KeywordTrendItem[] =>
      (arr || [])
        .filter((i) => i.query && isUsefulSearchQuery(i.query))
        .map((i) => ({
          query: i.query!.trim(),
          value: i.value,
          extractedValue: i.extracted_value,
          category,
        }));

    const seenQueries = new Set<string>();
    const relatedQueries: KeywordTrendItem[] = [
      ...mapQueryList(queriesRes.related_queries?.top, 'top'),
      ...mapQueryList(queriesRes.related_queries?.rising, 'rising'),
    ].filter((item) => {
      const key = `${item.category}:${item.query.toLowerCase()}`;
      if (seenQueries.has(key)) return false;
      seenQueries.add(key);
      return true;
    });

    const mapTopicList = (
      arr: Array<{ topic?: { title?: string; type?: string }; value?: string | number; extracted_value?: number }> | undefined,
      category: 'rising' | 'top'
    ): KeywordTrendItem[] =>
      (arr || [])
        .filter((i) => i.topic?.title)
        .map((i) => ({
          query: i.topic!.title!,
          title: i.topic!.title!,
          type: i.topic!.type,
          value: i.value,
          extractedValue: i.extracted_value,
          category,
        }));

    const relatedTopics: KeywordTrendItem[] = [
      ...mapTopicList(topicsRes.related_topics?.rising, 'rising'),
      ...mapTopicList(topicsRes.related_topics?.top, 'top'),
    ];

    const result: Omit<KeywordTrendsResponse, 'cached'> = {
      query: q,
      geo: cleanGeo || 'WW',
      date: mappedDate,
      hl,
      categoryId: cat || 'all',
      searchType: gprop || 'web',
      source: 'SerpAPI · Google Trends',
      lastUpdatedAt: new Date().toISOString(),
      interestNote:
        'Interest values represent Google Trends relative search interest (0–100 index) for the selected region and time window, not absolute search volume.',
      interestOverTime,
      relatedQueries,
      relatedTopics,
    };

    setCached(cacheKey, result);
    return { cached: false, ...result };
  })();

  inFlight.set(cacheKey, job);
  try {
    return await job;
  } finally {
    inFlight.delete(cacheKey);
  }
}
