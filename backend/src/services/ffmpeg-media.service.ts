import { execFile } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import ffmpegPath from 'ffmpeg-static';
import {
  CloudflareImageError,
  generateImageWithCloudflareFlux,
} from './cloudflare-image.service.js';

const execFileAsync = promisify(execFile);

export function getMediaRootDir(): string {
  return path.resolve(process.cwd(), 'uploads', 'media');
}

function getFfmpegBin(): string {
  if (!ffmpegPath) {
    throw new Error('ffmpeg-static binary is not available on this platform.');
  }
  return ffmpegPath;
}

function getFontArg(): string {
  const candidates = [
    'C:\\Windows\\Fonts\\arialbd.ttf',
    'C:\\Windows\\Fonts\\arial.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  ];
  for (const c of candidates) {
    if (existsSync(c)) {
      const escaped = c.replace(/\\/g, '/').replace(/:/g, '\\:');
      return `fontfile='${escaped}':`;
    }
  }
  return '';
}

function escapeDrawText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%')
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

function wrapLines(text: string, maxChars = 28, maxLines = 4): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if ((current + ' ' + word).trim().length <= maxChars) {
      current = (current + ' ' + word).trim();
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function normalizeHex(hex: string | undefined, fallback: string): string {
  const clean = (hex || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(clean) ? clean : fallback;
}

async function buildBackgroundPrompt(headline: string, userPrompt?: string): Promise<string> {
  const base = userPrompt?.trim()
    ? `${userPrompt.trim()}, cinematic lighting, high contrast, ultra sharp, no text, no watermark`
    : `dramatic high-contrast visual background for "${headline}", cinematic lighting, photography style, no text, no watermark`;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return base.slice(0, 220);

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `Write a single concise image generation prompt (max 30 words, no text/words in the image) for a thumbnail background.\nTitle: ${headline}\nUser direction: ${userPrompt?.trim() || 'engaging cinematic scene'}\nReturn ONLY the prompt text.`,
                },
              ],
            },
          ],
        }),
      }
    );
    if (res.ok) {
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (text) return `${text.replace(/[\r\n]+/g, ' ').slice(0, 200)}, no text`;
    }
  } catch (err) {
    console.warn('Gemini thumbnail prompt fallback:', (err as Error).message);
  }

  return base.slice(0, 220);
}

/**
 * Generates a real AI background image via Cloudflare Workers AI (FLUX.1 schnell)
 * and composites a branded PNG thumbnail using FFmpeg.
 */
export async function generateThumbnailWithFfmpeg(opts: {
  packageId: string;
  headline: string;
  backgroundPrompt?: string;
  brandName?: string;
  primaryColor?: string;
  secondaryColor?: string;
  width?: number;
  height?: number;
}): Promise<{
  filePath: string;
  imageUrl: string;
  usedAiBackground: boolean;
  resolvedPrompt: string;
  aiError?: string;
}> {
  const ffmpeg = getFfmpegBin();
  const width = opts.width || 1280;
  const height = opts.height || 720;
  const primary = normalizeHex(opts.primaryColor, '#4f46e5');
  const secondary = normalizeHex(opts.secondaryColor, '#0f172a');
  const brand = escapeDrawText((opts.brandName || 'REWAMP').slice(0, 24));
  const lines = wrapLines(opts.headline, width >= 1200 ? 26 : 20, 3);
  const fontArg = getFontArg();

  const outDir = path.join(getMediaRootDir(), opts.packageId);
  await fs.mkdir(outDir, { recursive: true });
  const bgPath = path.join(outDir, 'thumbnail-bg.jpg');
  const filePath = path.join(outDir, 'thumbnail.png');

  const resolvedPrompt = await buildBackgroundPrompt(opts.headline, opts.backgroundPrompt);
  let usedAiBackground = false;
  let aiError: string | undefined;

  try {
    await generateImageWithCloudflareFlux({
      prompt: resolvedPrompt,
      outPath: bgPath,
      steps: 4,
    });
    usedAiBackground = true;
  } catch (err) {
    aiError =
      err instanceof CloudflareImageError
        ? `${err.code}: ${err.message}`
        : (err as Error).message;
    console.warn('Cloudflare FLUX thumbnail background fallback:', aiError);
  }

  const overlayFilters: string[] = [
    ...(usedAiBackground
      ? [
          `scale=${width}:${height}:force_original_aspect_ratio=increase`,
          `crop=${width}:${height}`,
          `drawbox=x=0:y=0:w=${width}:h=${height}:color=black@0.45:t=fill`,
        ]
      : []),
    `drawbox=x=0:y=0:w=18:h=${height}:color=${primary}:t=fill`,
    `drawbox=x=64:y=64:w=260:h=48:color=${primary}@0.88:t=fill`,
    `drawtext=${fontArg}text='${brand}':fontcolor=white:fontsize=22:x=84:y=78`,
  ];

  const startY = Math.round(height * 0.36);
  const fontSize = width >= 1200 ? 58 : 46;
  lines.forEach((line, idx) => {
    const safe = escapeDrawText(line);
    if (safe) {
      overlayFilters.push(
        `drawtext=${fontArg}text='${safe}':fontcolor=white:fontsize=${fontSize}:x=64:y=${
          startY + idx * (fontSize + 18)
        }`
      );
    }
  });

  overlayFilters.push(
    `drawbox=x=64:y=${height - 110}:w=240:h=50:color=white:t=fill`,
    `drawtext=${fontArg}text='WATCH NOW':fontcolor=${secondary}:fontsize=22:x=96:y=${height - 95}`
  );

  const inputArgs = usedAiBackground
    ? ['-i', bgPath]
    : ['-f', 'lavfi', '-i', `color=c=${secondary}:s=${width}x${height}:d=1`];

  try {
    await execFileAsync(ffmpeg, [
      '-y',
      ...inputArgs,
      '-vf',
      overlayFilters.join(','),
      '-frames:v',
      '1',
      filePath,
    ]);
  } catch (ffmpegErr) {
    throw new Error(`FFmpeg thumbnail processing failed: ${(ffmpegErr as Error).message}`);
  }

  return {
    filePath,
    imageUrl: `/api/media/${opts.packageId}/thumbnail.png?v=${Date.now()}`,
    usedAiBackground,
    resolvedPrompt,
    ...(aiError ? { aiError } : {}),
  };
}
