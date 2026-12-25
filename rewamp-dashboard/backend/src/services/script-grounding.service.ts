import { z } from 'zod';
import { geminiJson } from '../utils/gemini.js';

export interface ScriptSourceReference {
  title: string;
  publisher: string;
  publishedAt?: string;
  url: string;
  claim: string;
}

export interface FactClaim {
  claim: string;
  value?: string;
  date?: string;
  confidence: 'confirmed' | 'market_expectation' | 'context';
  sourceTitle: string;
}

export interface ScriptFactSheet {
  requiresGrounding: boolean;
  verifiedAvailable: boolean;
  groundingSummary: string;
  verifiedFacts: FactClaim[];
  unverifiedOrSpeculativeNotes: string[];
  sources: ScriptSourceReference[];
  requiredTopics: string[];
}

interface RawSearchSnippet {
  title: string;
  publisher: string;
  publishedAt?: string;
  url: string;
  snippet: string;
}

const FACT_CACHE = new Map<string, { expiresAt: number; sheet: ScriptFactSheet }>();

export function requiresFactualGrounding(topic: string, niche: string, format: string): boolean {
  const combined = `${topic} ${niche} ${format}`.toLowerCase();
  // Pure fictional storytelling shouldn't trigger external news lookups unless explicitly news/factual
  const isNewsFormat = /news|trending update|current|breaking|market update/.test(combined);
  if (isNewsFormat) return true;

  const isFiction = /emotional stor|fiction|drama|short film|horror stor|love stor|comedy skit/.test(
    `${niche} ${format}`.toLowerCase()
  );
  if (isFiction) return false;

  return /\b(news|pce|gdp|cpi|inflation|fed|fomc|rbi|sebi|bea|bls|gold|silver|bitcoin|btc|crypto|stock|nifty|sensex|nasdaq|interest rate|economy|economic|earnings|ai release|announcement|launch|update|2025|2026|data|report|policy|law|budget|election|science|study|research)\b/i.test(
    combined
  );
}

export function extractRequiredTopicEntities(topic: string): string[] {
  const cleaned = topic
    .replace(/^(big news|breaking news|update|news)\s*[:\-–]\s*/i, '')
    .trim();
  if (!cleaned) return [];

  const stop = new Set([
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'about', 'what', 'why', 'how',
    'out', 'its', 'into', 'over', 'after', 'before', 'news', 'big', 'breaking', 'impact', 'effect',
    'on', 'of', 'in', 'to', 'at', 'by', 'is', 'are', 'will', 'today', 'latest', 'update', 'data',
  ]);

  const rawTokens = cleaned
    .split(/[\s,;&/+–-]+/)
    .map((t) => t.replace(/[^\p{L}\p{N}%$.-]/gu, '').trim())
    .filter((t) => t.length >= 2 && !stop.has(t.toLowerCase()));

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const tok of rawTokens) {
    const key = tok.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(tok);
    }
  }
  return unique.slice(0, 8);
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchGoogleNewsRss(query: string, country: string): Promise<RawSearchSnippet[]> {
  const isIn = country.toUpperCase() === 'IN';
  const gl = isIn ? 'IN' : 'US';
  const ceid = isIn ? 'IN:en' : 'US:en';
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-${gl}&gl=${gl}&ceid=${ceid}`;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      headers: { 'User-Agent': 'RewampAI/1.0' },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items: RawSearchSnippet[] = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/g;
    let m: RegExpExecArray | null;
    while ((m = itemRegex.exec(xml)) !== null && items.length < 8) {
      const block = m[1];
      const title = decodeXmlEntities((block.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
      const link = decodeXmlEntities((block.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '');
      const pubDate = decodeXmlEntities((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '');
      const source = decodeXmlEntities((block.match(/<source[^>]*>([\s\S]*?)<\/source>/) || [])[1] || 'Google News');
      const desc = decodeXmlEntities((block.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || '');
      if (title && link) {
        items.push({ title, publisher: source, publishedAt: pubDate || undefined, url: link, snippet: desc });
      }
    }
    return items;
  } catch {
    return [];
  }
}

async function fetchSerpApiSnippets(query: string, country: string): Promise<RawSearchSnippet[]> {
  const apiKey = process.env.SERPAPI_KEY?.trim();
  if (!apiKey) return [];
  try {
    const url = new URL('https://serpapi.com/search.json');
    url.searchParams.set('q', query);
    url.searchParams.set('gl', country === 'IN' ? 'in' : 'us');
    url.searchParams.set('hl', 'en');
    url.searchParams.set('tbm', 'nws');
    url.searchParams.set('num', '8');
    url.searchParams.set('api_key', apiKey);
    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      news_results?: Array<{ title?: string; link?: string; source?: string; date?: string; snippet?: string }>;
      organic_results?: Array<{ title?: string; link?: string; source?: string; date?: string; snippet?: string }>;
    };
    const rows = data.news_results || data.organic_results || [];
    return rows
      .filter((r) => r.title && r.link)
      .slice(0, 8)
      .map((r) => ({
        title: r.title!,
        publisher: r.source || 'Web Source',
        publishedAt: r.date,
        url: r.link!,
        snippet: r.snippet || '',
      }));
  } catch {
    return [];
  }
}

async function fetchGeminiGroundedSummary(query: string, country: string): Promise<{
  text: string;
  chunks: Array<{ title: string; url: string }>;
}> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return { text: '', chunks: [] };
  const models = [
    process.env.GEMINI_TEXT_MODEL,
    'gemini-3-flash-preview',
    'gemini-3.5-flash',
    'gemini-2.5-flash',
  ].filter((m, i, arr): m is string => Boolean(m) && arr.indexOf(m) === i);

  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          signal: AbortSignal.timeout(15000),
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: `Research verified, recent facts and exact numbers for: "${query}" (Region: ${country || 'US/Global'}). Prioritize official releases (BEA, BLS, Federal Reserve, RBI, SEBI, official announcements). List exact dates, confirmed numbers vs expectations, and clearly state if any figure is unavailable.`,
                  },
                ],
              },
            ],
            tools: [{ google_search: {} }],
          }),
        }
      );
      if (!res.ok) continue;
      const data = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
          groundingMetadata?: {
            groundingChunks?: Array<{ web?: { title?: string; uri?: string } }>;
          };
        }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n').trim() || '';
      const chunks = (data.candidates?.[0]?.groundingMetadata?.groundingChunks || [])
        .map((c) => ({ title: c.web?.title || '', url: c.web?.uri || '' }))
        .filter((c) => c.title && c.url)
        .slice(0, 8);
      if (text) return { text, chunks };
    } catch {
      // try next model
    }
  }
  return { text: '', chunks: [] };
}

export async function buildInternalFactSheet(params: {
  topic: string;
  niche: string;
  format: string;
  country?: string;
}): Promise<ScriptFactSheet> {
  const requiredTopics = extractRequiredTopicEntities(params.topic);
  if (!requiresFactualGrounding(params.topic, params.niche, params.format)) {
    return {
      requiresGrounding: false,
      verifiedAvailable: true,
      groundingSummary: '',
      verifiedFacts: [],
      unverifiedOrSpeculativeNotes: [],
      sources: [],
      requiredTopics,
    };
  }

  const country = (params.country || 'US').toUpperCase();
  const isNews = /news|trending/i.test(`${params.format} ${params.topic}`);
  const cacheTtlMs = isNews ? 30 * 60_000 : 6 * 60 * 60_000;
  const cacheKey = `${params.topic.toLowerCase().trim()}|${country}|${params.niche.toLowerCase()}`;
  const hit = FACT_CACHE.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.sheet;
  }

  const searchQuery = params.topic
    .replace(/^(big news|breaking news|update)\s*[:\-–]\s*/i, '')
    .trim();

  const [rssResults, serpResults, geminiGrounded] = await Promise.all([
    fetchGoogleNewsRss(searchQuery, country),
    fetchSerpApiSnippets(searchQuery, country),
    fetchGeminiGroundedSummary(searchQuery, country),
  ]);

  const combinedSnippets = [...serpResults, ...rssResults];
  const hasAnyExternalEvidence =
    combinedSnippets.length > 0 || Boolean(geminiGrounded.text) || geminiGrounded.chunks.length > 0;

  if (!hasAnyExternalEvidence) {
    const fallbackSheet: ScriptFactSheet = {
      requiresGrounding: true,
      verifiedAvailable: false,
      groundingSummary:
        'Live external news/data verification could not confirm current figures for this topic. Do NOT invent dates, percentages, prices, or breaking statistics; provide an educational breakdown of how these indicators interact and clearly note that live numbers should be checked from official releases (e.g. BEA, BLS, Federal Reserve, RBI).',
      verifiedFacts: [],
      unverifiedOrSpeculativeNotes: [
        'Live release values were unavailable at generation time; avoid citing unverified current percentages or prices as confirmed facts.',
      ],
      sources: [],
      requiredTopics,
    };
    FACT_CACHE.set(cacheKey, { expiresAt: Date.now() + 5 * 60_000, sheet: fallbackSheet });
    return fallbackSheet;
  }

  try {
    const synthesisPrompt = `Synthesize an internal FACT SHEET strictly from the retrieved evidence below for the topic "${params.topic}".
CRITICAL RULES:
- Extract ONLY facts, dates, numbers, and designations directly supported by the retrieved evidence.
- Separate confirmed events from market expectations and speculative outcomes.
- Never invent statistics or dates missing from the evidence.

Retrieved News/Search Snippets:
${JSON.stringify(combinedSnippets.slice(0, 10))}

Gemini Grounded Search Notes:
${geminiGrounded.text.slice(0, 3000)}

Grounded Web Chunks:
${JSON.stringify(geminiGrounded.chunks)}

Return JSON:
{
  "groundingSummary": string,
  "verifiedFacts": [{ "claim": string, "value": string, "date": string, "confidence": "confirmed" | "market_expectation" | "context", "sourceTitle": string }],
  "unverifiedOrSpeculativeNotes": string[],
  "sources": [{ "title": string, "publisher": string, "publishedAt": string, "url": string, "claim": string }]
}`;

    const parsed = z
      .object({
        groundingSummary: z.string().default(''),
        verifiedFacts: z
          .array(
            z.object({
              claim: z.string(),
              value: z.string().optional(),
              date: z.string().optional(),
              confidence: z.enum(['confirmed', 'market_expectation', 'context']).default('context'),
              sourceTitle: z.string().default('Retrieved source'),
            })
          )
          .default([]),
        unverifiedOrSpeculativeNotes: z.array(z.string()).default([]),
        sources: z
          .array(
            z.object({
              title: z.string(),
              publisher: z.string().default('Source'),
              publishedAt: z.string().optional(),
              url: z.string().default(''),
              claim: z.string().default(''),
            })
          )
          .default([]),
      })
      .parse(
        await geminiJson(synthesisPrompt, {
          maxOutputTokens: 2048,
          timeoutMs: 30000,
        })
      );

    // Ensure every returned source URL comes from retrieved snippets/chunks
    const validUrls = new Set([
      ...combinedSnippets.map((s) => s.url),
      ...geminiGrounded.chunks.map((c) => c.url),
    ]);
    const verifiedSources = parsed.sources
      .filter((s) => s.title && s.url && validUrls.has(s.url))
      .slice(0, 6);

    const fallbackSources: ScriptSourceReference[] =
      verifiedSources.length > 0
        ? verifiedSources
        : [
            ...combinedSnippets.slice(0, 4).map((s) => ({
              title: s.title,
              publisher: s.publisher,
              publishedAt: s.publishedAt,
              url: s.url,
              claim: s.snippet || s.title,
            })),
            ...geminiGrounded.chunks.slice(0, 4).map((c) => ({
              title: c.title,
              publisher: 'Web Reference',
              url: c.url,
              claim: c.title,
            })),
          ].slice(0, 6);

    const sheet: ScriptFactSheet = {
      requiresGrounding: true,
      verifiedAvailable: parsed.verifiedFacts.length > 0 || fallbackSources.length > 0,
      groundingSummary:
        parsed.groundingSummary ||
        'Use only the verified figures and dates in this fact sheet; qualify any unconfirmed expectations.',
      verifiedFacts: parsed.verifiedFacts.slice(0, 12),
      unverifiedOrSpeculativeNotes: parsed.unverifiedOrSpeculativeNotes.slice(0, 6),
      sources: fallbackSources,
      requiredTopics,
    };

    FACT_CACHE.set(cacheKey, { expiresAt: Date.now() + cacheTtlMs, sheet });
    return sheet;
  } catch {
    const basicSources: ScriptSourceReference[] = combinedSnippets.slice(0, 5).map((s) => ({
      title: s.title,
      publisher: s.publisher,
      publishedAt: s.publishedAt,
      url: s.url,
      claim: s.snippet || s.title,
    }));
    return {
      requiresGrounding: true,
      verifiedAvailable: basicSources.length > 0,
      groundingSummary:
        basicSources.length > 0
          ? 'Refer only to the retrieved headlines below and avoid inventing unverified exact numbers.'
          : 'Live numbers unavailable; provide a balanced educational explanation without inventing breaking statistics.',
      verifiedFacts: basicSources.map((s) => ({
        claim: s.claim,
        date: s.publishedAt,
        confidence: 'confirmed' as const,
        sourceTitle: s.title,
      })),
      unverifiedOrSpeculativeNotes: [],
      sources: basicSources,
      requiredTopics,
    };
  }
}
