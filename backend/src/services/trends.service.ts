const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached<T>(key: string, data: T): void {
  cache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

export interface TrendingTopic {
  query: string;
  searchVolume?: number;
  increasePercentage?: number;
  categories?: string[];
  trendBreakdown?: string[];
  serpapiLink?: string;
}

export async function getTrendingNow(geo = 'IN', hours = 24, categoryId?: string): Promise<{
  cached: boolean;
  geo: string;
  trends: TrendingTopic[];
}> {
  const apiKey = process.env.SERPAPI_KEY;
  if (!apiKey) {
    throw new Error('SERPAPI_KEY is not configured in backend/.env');
  }

  const cacheKey = `trending:${geo}:${hours}:${categoryId || 'all'}`;
  const cachedData = getCached<{ geo: string; trends: TrendingTopic[] }>(cacheKey);
  if (cachedData) {
    return { cached: true, ...cachedData };
  }

  const url = new URL('https://serpapi.com/search.json');
  url.searchParams.set('engine', 'google_trends_trending_now');
  url.searchParams.set('geo', geo);
  url.searchParams.set('hours', String(hours));
  if (categoryId && categoryId !== 'all') {
    url.searchParams.set('category_id', categoryId);
  }
  url.searchParams.set('api_key', apiKey);

  const response = await fetch(url.toString());
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`SerpApi error (${response.status}): ${text}`);
  }

  const json = (await response.json()) as {
    trending_searches?: Array<{
      query?: string;
      search_volume?: number;
      increase_percentage?: number;
      categories?: Array<{ name?: string }>;
      trend_breakdown?: string[];
      serpapi_google_trends_link?: string;
    }>;
  };

  const trends: TrendingTopic[] = (json.trending_searches || []).map((item) => ({
    query: item.query || '',
    searchVolume: item.search_volume,
    increasePercentage: item.increase_percentage,
    categories: (item.categories || []).map((c) => c.name || '').filter(Boolean),
    trendBreakdown: item.trend_breakdown || [],
    serpapiLink: item.serpapi_google_trends_link,
  }));

  const result = { geo, trends };
  setCached(cacheKey, result);
  return { cached: false, ...result };
}

export async function getKeywordTrends(q: string, geo = 'IN'): Promise<{
  cached: boolean;
  query: string;
  geo: string;
  interestOverTime: Array<{ date: string; value: number }>;
  relatedQueries: Array<{ query: string; value?: string | number }>;
}> {
  const apiKey = process.env.SERPAPI_KEY;
  if (!apiKey) {
    throw new Error('SERPAPI_KEY is not configured in backend/.env');
  }

  const cacheKey = `keyword:${geo}:${q.toLowerCase()}`;
  const cachedData = getCached<{
    query: string;
    geo: string;
    interestOverTime: Array<{ date: string; value: number }>;
    relatedQueries: Array<{ query: string; value?: string | number }>;
  }>(cacheKey);
  if (cachedData) {
    return { cached: true, ...cachedData };
  }

  const url = new URL('https://serpapi.com/search.json');
  url.searchParams.set('engine', 'google_trends');
  url.searchParams.set('q', q);
  url.searchParams.set('geo', geo);
  url.searchParams.set('data_type', 'TIMESERIES');
  url.searchParams.set('api_key', apiKey);

  const response = await fetch(url.toString());
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`SerpApi error (${response.status}): ${text}`);
  }

  const json = (await response.json()) as {
    interest_over_time?: {
      timeline_data?: Array<{
        date?: string;
        values?: Array<{ extracted_value?: number }>;
      }>;
    };
    related_queries?: {
      rising?: Array<{ query?: string; value?: string | number }>;
    };
  };

  const interestOverTime = (json.interest_over_time?.timeline_data || []).map((point) => ({
    date: point.date || '',
    value: point.values?.[0]?.extracted_value ?? 0,
  }));

  const relatedQueries = (json.related_queries?.rising || []).map((item) => ({
    query: item.query || '',
    value: item.value,
  }));

  const result = { query: q, geo, interestOverTime, relatedQueries };
  setCached(cacheKey, result);
  return { cached: false, ...result };
}
