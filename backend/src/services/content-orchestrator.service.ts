import { Platform } from '@prisma/client';
import { prisma } from '../utils/prisma.js';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generateBrandedThumbnailSvg(opts: {
  headline: string;
  brandName: string;
  primaryColor: string;
  secondaryColor: string;
  width?: number;
  height?: number;
}): string {
  const w = opts.width || 1280;
  const h = opts.height || 720;
  const words = opts.headline.slice(0, 70).split(/\s+/);
  const mid = Math.ceil(words.length / 2);
  const line1 = escapeXml(words.slice(0, mid).join(' '));
  const line2 = escapeXml(words.slice(mid).join(' '));
  const safeBrand = escapeXml(opts.brandName.slice(0, 30));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${opts.secondaryColor}" />
      <stop offset="100%" stop-color="${opts.primaryColor}" />
    </linearGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#bg)" rx="24" />
  <circle cx="${w - 140}" cy="120" r="180" fill="#ffffff" fill-opacity="0.06" />
  <rect x="72" y="72" width="240" height="44" rx="22" fill="#ffffff" fill-opacity="0.16" />
  <text x="192" y="100" text-anchor="middle" fill="#ffffff" font-family="Inter, Arial, sans-serif" font-size="20" font-weight="700">${safeBrand}</text>
  <text x="72" y="${Math.round(h * 0.42)}" fill="#ffffff" font-family="Inter, Arial, sans-serif" font-size="${w >= 1200 ? 58 : 48}" font-weight="800">
    <tspan x="72" dy="0">${line1}</tspan>
    ${line2 ? `<tspan x="72" dy="72">${line2}</tspan>` : ''}
  </text>
  <rect x="72" y="${h - 110}" width="320" height="52" rx="12" fill="#ffffff" />
  <text x="232" y="${h - 77}" text-anchor="middle" fill="${opts.secondaryColor}" font-family="Inter, Arial, sans-serif" font-size="22" font-weight="700">WATCH NOW</text>
</svg>`;
}

export function generateSrtFromScript(scriptText: string): string {
  const lines = scriptText
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  return lines
    .map((line, idx) => {
      const startSec = idx * 5;
      const endSec = startSec + 5;
      const fmt = (s: number) => {
        const hrs = String(Math.floor(s / 3600)).padStart(2, '0');
        const mins = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
        const secs = String(s % 60).padStart(2, '0');
        return `${hrs}:${mins}:${secs},000`;
      };
      return `${idx + 1}\n${fmt(startSec)} --> ${fmt(endSec)}\n${line}\n`;
    })
    .join('\n');
}

export async function generateCompleteContentPackage(params: {
  workspaceId: string;
  userId: string;
  trendId?: string;
  topic?: string;
  description?: string;
  platform?: Platform;
  format?: string;
}) {
  const [brandKit, trend] = await Promise.all([
    prisma.brandKit.findUnique({ where: { workspaceId: params.workspaceId } }),
    params.trendId
      ? prisma.discoveredTrend.findFirst({
          where: { id: params.trendId, workspaceId: params.workspaceId },
        })
      : Promise.resolve(null),
  ]);

  const topic = trend?.title || params.topic || 'AI Content Automation';
  const userDescription = params.description?.trim() || '';
  const platform: Platform = params.platform || 'YOUTUBE';
  const format = params.format || (platform === 'INSTAGRAM' ? 'Reel / Carousel' : 'Short Video');

  const brandName = brandKit?.brandName || 'Rewamp Creator';
  const primaryColor = brandKit?.primaryColor || '#4f46e5';
  const secondaryColor = brandKit?.secondaryColor || '#0f172a';

  const title = topic;
  let scriptText = userDescription
    ? `[HOOK]\nEveryone is talking about ${topic} right now — ${userDescription.slice(0, 120)}.\n\n[BODY]\n1. ${userDescription}\n2. How you can apply ${topic} today in your workflow.\n\n[CTA]\nFollow ${brandName} for more practical breakdowns!`
    : `[HOOK]\nEveryone is talking about ${topic} right now — here is what actually matters.\n\n[BODY]\n1. Why ${topic} is gaining momentum.\n2. How you can apply it today in your workflow.\n\n[CTA]\nFollow ${brandName} for more practical breakdowns!`;
  const captionText = userDescription || topic;
  const hooks = trend?.suggestedHooks?.length
    ? trend.suggestedHooks
    : [`Stop scrolling: ${topic} explained in 60 seconds`, `Why ${topic} matters right now`];
  const hashtags = [`#${topic.replace(/[^a-zA-Z0-9]/g, '')}`, '#ContentCreation', '#CreatorEconomy'];
  const seoKeywords = [topic, `${topic} guide`, `${topic} trends`];
  let aiUsed = false;
  let aiNote = 'GEMINI_API_KEY is not set in backend .env; using template fallback.';

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey) {
    try {
      const prompt = `Write a fresh, unique ${platform} ${format} video script for:
Topic / Title: "${topic}"
${userDescription ? `User Description / Context: "${userDescription}"` : ''}
Brand: ${brandName}
Brand Voice: ${brandKit?.voice || 'Professional & Engaging'}

Make sure the script is original, specific to the topic and user description, and NOT generic.
Return ONLY valid JSON with this exact key:
{
  "scriptText": "scene-by-scene script clearly structured with [HOOK], [BODY], and [CTA]"
}`;
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.9,
              responseMimeType: 'application/json',
            },
          }),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const match = raw.match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]) as Partial<{
            scriptText: string;
          }>;
          if (parsed.scriptText) {
            scriptText = parsed.scriptText;
            aiUsed = true;
            aiNote = 'Script generated with Gemini API (title & description preserved).';
          } else {
            aiNote = 'Gemini did not return scriptText; used fallback template.';
          }
        } else {
          aiNote = 'Gemini returned an unexpected format; used fallback template.';
        }
      } else {
        const errBody = await res.text().catch(() => '');
        aiNote = `Gemini API error (${res.status}): ${errBody.slice(0, 140) || res.statusText}`;
        console.warn('Gemini content generation error:', aiNote);
      }
    } catch (err) {
      aiNote = `Gemini request failed: ${(err as Error).message}`;
      console.warn('Gemini content generation fallback:', aiNote);
    }
  }

  const thumbnailSvg = generateBrandedThumbnailSvg({
    headline: title,
    brandName,
    primaryColor,
    secondaryColor,
    width: platform === 'INSTAGRAM' ? 1080 : 1280,
    height: platform === 'INSTAGRAM' ? 1080 : 720,
  });

  const subtitlesSrt = generateSrtFromScript(scriptText);

  const carouselSlidesJson = [
    { slide: 1, title: hooks[0] || title, body: `Swipe to learn about ${topic}` },
    { slide: 2, title: 'Why It Matters', body: captionText },
    { slide: 3, title: 'Next Step', body: `Follow ${brandName} for more!` },
  ];

  const pkg = await prisma.contentPackage.create({
    data: {
      workspaceId: params.workspaceId,
      userId: params.userId,
      trendId: trend?.id || null,
      title,
      platform,
      format,
      strategyJson: {
        targetAudience: 'Creators & Builders',
        tone: brandKit?.voice || 'Professional & Engaging',
        recommendedTime: 'Tue/Thu 10:00 AM',
        userDescription: userDescription || undefined,
        aiUsed,
        aiNote,
      },
      scriptText,
      captionText,
      hashtags,
      seoKeywords,
      hooks,
      thumbnailSvg,
      carouselSlidesJson,
      subtitlesSrt,
      status: 'DRAFT',
    },
  });

  return pkg;
}
