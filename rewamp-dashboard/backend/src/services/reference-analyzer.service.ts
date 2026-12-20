import { z } from 'zod';
import { geminiJsonParts, type GeminiPart } from '../utils/gemini.js';

export interface RawRefInput {
  id?: string;
  title?: string;
  caption?: string;
  description?: string;
  tags?: string[];
  topComments?: string[];
  channelTitle?: string;
  ownerUsername?: string;
  platform?: string;
  url?: string;
  permalink?: string;
  thumbnailUrl?: string;
  videoUrl?: string;
  viewCount?: number;
  likeCount?: number;
  commentCount?: number;
  shareCount?: number;
  duration?: string | null;
}

export interface ReferenceBreakdown {
  title: string;
  platform: string;
  url: string;
  channelTitle: string;
  views: number;
  likes: number;
  comments: number;
  actualContentSummary: string;
  openingHook: string;
  viralFormula: string;
  keyBeats: string[];
  suggestedVisualScenes: string;
  targetToneAndLanguage: string;
}

const breakdownSchema = z.object({
  actualContentSummary: z.string().min(10),
  openingHook: z.string().min(5),
  viralFormula: z.string().min(5),
  keyBeats: z.array(z.string().min(3)).min(1).max(6),
  suggestedVisualScenes: z.string().min(5),
  targetToneAndLanguage: z.string().default('Engaging and punchy'),
});

const cache = new Map<string, { data: ReferenceBreakdown; expiresAt: number }>();
const CACHE_TTL_MS = 30 * 60 * 1000;

export function extractYouTubeVideoId(url?: string, id?: string): string | null {
  const candidates = [url, id].filter((v): v is string => Boolean(v));
  for (const val of candidates) {
    const urlMatch = val.match(
      /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i
    );
    if (urlMatch) return urlMatch[1];
    if (/^[A-Za-z0-9_-]{11}$/.test(val.trim()) && !val.includes('_')) {
      // Only treat bare 11-char ID as YT if platform or URL looks YouTube
      if (candidates.some((c) => /youtube|youtu\.be/i.test(c))) return val.trim();
    }
  }
  return null;
}

export function collectBriefReferences(brief: Record<string, unknown>): RawRefInput[] {
  const list: RawRefInput[] = [];
  const pushItem = (item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return;
    const obj = item as RawRefInput;
    if (obj.title || obj.caption || obj.description || obj.url || obj.permalink || obj.id) {
      list.push(obj);
    }
  };

  if (Array.isArray(brief.refs)) brief.refs.forEach(pushItem);
  if (Array.isArray(brief.selectedRefs)) brief.selectedRefs.forEach(pushItem);
  if (brief.ref) pushItem(brief.ref);

  const seen = new Set<string>();
  const deduped: RawRefInput[] = [];
  for (const item of list) {
    const key = (item.url || item.permalink || item.id || item.title || '').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
    if (deduped.length >= 3) break;
  }
  return deduped;
}

async function fetchYouTubeContext(videoId: string): Promise<{
  description?: string;
  tags?: string[];
  topComments: string[];
}> {
  const ytKey = process.env.YOUTUBE_API_KEY?.trim();
  if (!ytKey) return { topComments: [] };

  const [vRes, cRes] = await Promise.all([
    fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(videoId)}&key=${encodeURIComponent(ytKey)}`,
      { signal: AbortSignal.timeout(6000) }
    ).catch(() => null),
    fetch(
      `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&videoId=${encodeURIComponent(videoId)}&order=relevance&maxResults=6&textFormat=plainText&key=${encodeURIComponent(ytKey)}`,
      { signal: AbortSignal.timeout(6000) }
    ).catch(() => null),
  ]);

  let description: string | undefined;
  let tags: string[] | undefined;
  const topComments: string[] = [];

  if (vRes?.ok) {
    const vJson = (await vRes.json().catch(() => null)) as {
      items?: Array<{ snippet?: { description?: string; tags?: string[] } }>;
    } | null;
    const snip = vJson?.items?.[0]?.snippet;
    if (snip?.description) description = snip.description.slice(0, 700);
    if (Array.isArray(snip?.tags)) tags = snip.tags.slice(0, 12);
  }

  if (cRes?.ok) {
    const cJson = (await cRes.json().catch(() => null)) as {
      items?: Array<{
        snippet?: { topLevelComment?: { snippet?: { textDisplay?: string } } };
      }>;
    } | null;
    for (const item of cJson?.items || []) {
      const text = item.snippet?.topLevelComment?.snippet?.textDisplay?.trim();
      if (text) topComments.push(text.slice(0, 160));
    }
  }

  return { description, tags, topComments };
}

async function fetchVideoInlinePart(videoUrl?: string): Promise<GeminiPart | null> {
  if (!videoUrl || !/^https?:\/\//i.test(videoUrl)) return null;
  try {
    const res = await fetch(videoUrl, { signal: AbortSignal.timeout(12000) });
    if (!res.ok) return null;
    const rawCt = (res.headers.get('content-type') || 'video/mp4').split(';')[0].trim();
    const mimeType = rawCt.startsWith('video/') ? rawCt : 'video/mp4';
    const lenHeader = Number(res.headers.get('content-length') || 0);
    if (lenHeader > 12_000_000) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1024 || buf.length > 12_000_000) return null;
    return { inlineData: { mimeType, data: buf.toString('base64') } };
  } catch {
    return null;
  }
}

async function fetchImageInlinePart(imageUrl?: string): Promise<GeminiPart | null> {
  if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) return null;
  try {
    const res = await fetch(imageUrl, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
    if (!contentType.startsWith('image/')) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 500 || buf.length > 3_500_000) return null;
    return { inlineData: { mimeType: contentType, data: buf.toString('base64') } };
  } catch {
    return null;
  }
}

async function analyzeSingleReference(ref: RawRefInput): Promise<ReferenceBreakdown> {
  const refUrl = ref.url || ref.permalink || '';
  const platform =
    ref.platform ||
    (/instagram\.com/i.test(refUrl)
      ? 'Instagram'
      : /facebook\.com|fb\.watch/i.test(refUrl)
        ? 'Facebook'
        : /youtu/i.test(refUrl) || ref.channelTitle
          ? 'YouTube'
          : 'Social');
  const ytId =
    platform === 'YouTube' || /youtu/i.test(refUrl)
      ? extractYouTubeVideoId(refUrl, ref.id)
      : null;

  const cacheKey = `${ytId || refUrl || ref.id || ref.title || ''}:${ref.title || ''}`.slice(0, 200);
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  let description = ref.description || ref.caption || '';
  let tags = ref.tags || [];
  let topComments: string[] = Array.isArray(ref.topComments) ? ref.topComments.slice(0, 6) : [];

  if (ytId) {
    const ytCtx = await fetchYouTubeContext(ytId).catch(() => ({
      description: undefined as string | undefined,
      tags: undefined as string[] | undefined,
      topComments: [] as string[],
    }));
    if (ytCtx.description && (!description || description.length < ytCtx.description.length)) {
      description = ytCtx.description;
    }
    if (ytCtx.tags?.length && !tags.length) tags = ytCtx.tags;
    if (ytCtx.topComments.length) {
      topComments = [...topComments, ...ytCtx.topComments].slice(0, 6);
    }
  }

  const promptText =
    `Deconstruct this trending ${platform} reference video/reel so a creator can produce an original high-retention video with the SAME engaging energy, topic appeal, and viral structure.
Reference Metadata:
- Title: ${ref.title || 'Untitled'}
- Creator/Channel: ${ref.channelTitle || ref.ownerUsername || 'Creator'}
- Description/Caption: ${description || '(none)'}
- Tags: ${tags.join(', ') || '(none)'}
- Stats: ${Number(ref.viewCount || 0).toLocaleString()} views, ${Number(ref.likeCount || 0).toLocaleString()} likes, ${Number(ref.commentCount || 0).toLocaleString()} comments
- Top Viewer Comments (clues on what moments viewers loved): ${topComments.length ? topComments.join(' | ') : '(none)'}

Return ONLY valid JSON:
{
  "actualContentSummary": "2-3 concrete sentences describing what ACTUALLY happens or is shown/discussed in this clip/video.",
  "openingHook": "What grabs attention in the first 1-3 seconds (visual action + spoken/text premise).",
  "viralFormula": "Why people watched to the end, replayed, laughed, or commented (emotional trigger, punchline, twist, pacing).",
  "keyBeats": ["Beat 1 (Setup/Hook)", "Beat 2 (Escalation)", "Beat 3 (Twist/Payoff)"],
  "suggestedVisualScenes": "Concrete visual subjects, expressions, props, and camera cues for a matching viral video and thumbnail.",
  "targetToneAndLanguage": "Tone, genre (e.g. sitcom comedy, street reaction, finance explainer, tech demo), and natural language feel."
}`;

  let parsed: z.infer<typeof breakdownSchema> | null = null;

  // 1. For YouTube: try native Gemini multimodal video understanding directly on the watch URL
  if (ytId) {
    const watchUrl = `https://www.youtube.com/watch?v=${ytId}`;
    try {
      const raw = await geminiJsonParts(
        [
          { fileData: { fileUri: watchUrl } },
          { text: promptText },
        ],
        { models: ['gemini-3-flash-preview', 'gemini-3.5-flash'], timeoutMs: 35000 }
      );
      parsed = breakdownSchema.parse(raw);
    } catch {
      parsed = null;
    }
  }

  // 2. For Instagram / Facebook Reels with a direct MP4 videoUrl: watch/transcribe video & audio via Gemini
  if (!parsed && ref.videoUrl) {
    const videoPart = await fetchVideoInlinePart(ref.videoUrl);
    if (videoPart) {
      try {
        const raw = await geminiJsonParts(
          [
            videoPart,
            {
              text: `Watch and listen closely to this ${platform} Reel video (spoken dialogue, visuals, pacing, and punchline).\n${promptText}`,
            },
          ],
          { models: ['gemini-3-flash-preview', 'gemini-3.5-flash'], timeoutMs: 45000 }
        );
        parsed = breakdownSchema.parse(raw);
      } catch {
        parsed = null;
      }
    }
  }

  // 3. Fallback: inspect thumbnail image visually + caption/tags/comments
  if (!parsed) {
    const imgPart = await fetchImageInlinePart(ref.thumbnailUrl);
    const parts: GeminiPart[] = imgPart
      ? [imgPart, { text: `Inspect the attached cover/frame image alongside this metadata.\n${promptText}` }]
      : [{ text: promptText }];
    try {
      const raw = await geminiJsonParts(parts, { timeoutMs: 25000 });
      parsed = breakdownSchema.parse(raw);
    } catch {
      parsed = null;
    }
  }

  const breakdown: ReferenceBreakdown = {
    title: ref.title || 'Selected Reference',
    platform,
    url: ytId ? `https://www.youtube.com/watch?v=${ytId}` : refUrl,
    channelTitle: ref.channelTitle || ref.ownerUsername || '',
    views: Number(ref.viewCount || 0),
    likes: Number(ref.likeCount || 0),
    comments: Number(ref.commentCount || 0),
    actualContentSummary:
      parsed?.actualContentSummary || description || ref.title || 'Trending social video reference',
    openingHook:
      parsed?.openingHook || `Open immediately on the central premise of "${ref.title || 'the reference'}".`,
    viralFormula:
      parsed?.viralFormula || 'High curiosity gap, emotional relatable payoff, and fast retention pacing.',
    keyBeats:
      parsed?.keyBeats || ['Immediate 0-3s hook', 'Fast escalating tension/value', 'Memorable twist or punchline payoff'],
    suggestedVisualScenes:
      parsed?.suggestedVisualScenes || `Close-up expressive reaction and clear visual prop tied to ${ref.title || 'the scene'}.`,
    targetToneAndLanguage:
      parsed?.targetToneAndLanguage || 'High-energy engaging creator delivery',
  };

  if (cacheKey && parsed) {
    cache.set(cacheKey, { data: breakdown, expiresAt: Date.now() + CACHE_TTL_MS });
  }
  return breakdown;
}

export async function analyzeSelectedReferences(
  brief: Record<string, unknown>
): Promise<ReferenceBreakdown[]> {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey || /^(fixture|mock|test)/i.test(apiKey)) {
    return [];
  }

  const refs = collectBriefReferences(brief);
  if (!refs.length) return [];

  return Promise.all(refs.map((ref) => analyzeSingleReference(ref)));
}

export function buildReferenceGroundingInstruction(breakdowns: ReferenceBreakdown[]): string {
  if (!breakdowns.length) return '';
  const multiRule =
    breakdowns.length > 1
      ? `\n- MULTI-VIDEO MERGE RULE (${breakdowns.length} references selected): Synthesize ALL ${breakdowns.length} selected references seamlessly into ONE cohesive unified narrative arc (do NOT drop Reference #2${breakdowns.length > 2 ? '/#3' : ''} and do NOT write disjointed disconnected segments). Open with the strongest 0-2s hook tension across the references, weave the core mechanism/punchline/insights from EACH selected reference naturally together in the middle beats, and land one unified high-impact twist/CTA payoff.`
      : '';
  return `
CRITICAL CREATIVE DIRECTION (SELECTED VIRAL REFERENCES):
The creator explicitly selected ${breakdowns.length} famous high-performing reference video(s)/reel(s) below.
1. Treat these analyzed references (referenceBreakdowns) as your PRIMARY blueprint for subject matter, story dynamic, hook style, pacing, comedic/emotional tension, and why audiences loved it.${multiRule}
2. Recreate that exact magnetic entertainment/value hook in a fresh, original spoken script so viewers feel the SAME level of curiosity, humor, or clarity as the famous reference (never copy dialogue verbatim, make it original and performable).
3. If saved NicheBrief or onboardingPreferences describe an unrelated category/brand/test niche (e.g. a different industry), DO NOT let them hijack or overwrite the topic of the selected viral video(s)! Only apply creator preferences (language, pacing, tone) that complement the selected reference(s).
referenceBreakdowns: ${JSON.stringify(breakdowns).slice(0, 14000)}
`;
}
