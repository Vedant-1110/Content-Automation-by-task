import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import ffmpeg from 'ffmpeg-static';
import { generateImageWithCloudflareFlux } from './cloudflare-image.service.js';

export interface ThumbnailConcept {
  headline: string;
  visualPrompt: string;
}

export async function generateThumbnailConcept(params: {
  title: string;
  topic?: string;
  scriptText?: string;
  style?: string;
  customPrompt?: string;
}): Promise<ThumbnailConcept> {
  if (params.customPrompt?.trim()) {
    return {
      headline: params.title.split(/\s+/).slice(0, 4).join(' ').toUpperCase(),
      visualPrompt: params.customPrompt.trim(),
    };
  }

  const fallbackPrompt = `High-contrast, studio-lit ${params.style || 'professional'} YouTube thumbnail background representing "${params.title}". Clean composition with strong focal subject, dramatic lighting, vibrant depth, and clear negative space for headline text. No text inside the image.`;
  const fallbackHeadline = params.title.split(/\s+/).slice(0, 4).join(' ').toUpperCase();

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return { headline: fallbackHeadline, visualPrompt: fallbackPrompt };
  }

  try {
    const prompt = `You are a professional YouTube thumbnail art director.
Video Title: "${params.title}"
Topic: "${params.topic || params.title}"
Style: "${params.style || 'Automatic'}"
Script excerpt: "${(params.scriptText || '').slice(0, 300)}"

Return ONLY JSON:
{
  "headline": "2-4 punchy uppercase words for the thumbnail",
  "visualPrompt": "detailed image generation prompt describing the visual scene, subject, lighting, colors, and composition with negative space for text. Explicitly state NO TEXT in the generated image."
}`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      }
    );

    if (res.ok) {
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]) as Partial<ThumbnailConcept>;
        if (parsed.headline && parsed.visualPrompt) {
          return { headline: parsed.headline, visualPrompt: parsed.visualPrompt };
        }
      }
    }
  } catch (err) {
    console.warn('Gemini concept generation fallback:', (err as Error).message);
  }

  return { headline: fallbackHeadline, visualPrompt: fallbackPrompt };
}

export async function generateAIImages(params: {
  prompt: string;
  aspectRatio: string;
  count: number;
}): Promise<{ provider: string; model: string; images: string[] }> {
  const count = Math.min(Math.max(params.count, 1), 4);
  const targetDim =
    params.aspectRatio === '9:16'
      ? { w: 768, h: 1344 }
      : params.aspectRatio === '1:1'
        ? { w: 1024, h: 1024 }
        : { w: 1280, h: 720 };

  const images: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const dir = await mkdtemp(join(tmpdir(), 'cf-thumb-'));
    try {
      const outPath = join(dir, 'source');
      const destPath = join(dir, 'frame.jpg');
      await generateImageWithCloudflareFlux({
        prompt: `${params.prompt}${i > 0 ? `, variation ${i + 1}` : ''}`,
        outPath,
        width: targetDim.w,
        height: targetDim.h,
        preferSchnell: true,
      });

      await promisify(execFile)(
        ffmpeg!,
        [
          '-i',
          outPath,
          '-vf',
          `scale=${targetDim.w}:${targetDim.h}:force_original_aspect_ratio=increase,crop=${targetDim.w}:${targetDim.h}`,
          '-frames:v',
          '1',
          '-q:v',
          '2',
          destPath,
        ],
        { timeout: 20000 }
      );
      const buf = await readFile(destPath);
      images.push(`data:image/jpeg;base64,${buf.toString('base64')}`);
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  return {
    provider: 'cloudflare',
    model: '@cf/black-forest-labs/flux-1-schnell',
    images,
  };
}
