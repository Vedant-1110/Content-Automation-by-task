import { execFile } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import ffmpegPath from 'ffmpeg-static';
import {
  CloudflareImageError,
  generateImageWithCloudflareFlux,
} from './cloudflare-image.service.js';

const execFileAsync = promisify(execFile);

export async function probeVideoDimensions(filePath: string): Promise<{
  width: number;
  height: number;
  aspectRatio: '9:16' | '16:9' | '4:5' | '1:1' | 'custom';
  orientation: 'vertical' | 'landscape' | 'square';
} | null> {
  if (!ffmpegPath) return null;
  try {
    const { stderr } = await execFileAsync(ffmpegPath, ['-i', filePath], { timeout: 10000 }).catch(
      (err: { stderr?: string }) => ({ stderr: err.stderr || '' })
    );
    const dimMatch = stderr.match(/Stream\s+#\d+:\d+.*Video:.*?,\s+(\d{2,5})x(\d{2,5})\b/);
    if (!dimMatch) return null;
    let width = Number(dimMatch[1]);
    let height = Number(dimMatch[2]);
    const rotMatch = stderr.match(/rotate\s*:\s*(-?\d+)/i);
    const rot = rotMatch ? Math.abs(Number(rotMatch[1])) % 360 : 0;
    if (rot === 90 || rot === 270) {
      [width, height] = [height, width];
    }
    if (!width || !height) return null;
    const ratio = width / height;
    let aspectRatio: '9:16' | '16:9' | '4:5' | '1:1' | 'custom' = 'custom';
    if (Math.abs(ratio - 9 / 16) < 0.08) aspectRatio = '9:16';
    else if (Math.abs(ratio - 16 / 9) < 0.1) aspectRatio = '16:9';
    else if (Math.abs(ratio - 4 / 5) < 0.06) aspectRatio = '4:5';
    else if (Math.abs(ratio - 1) < 0.06) aspectRatio = '1:1';
    const orientation =
      width === height ? 'square' : width < height ? 'vertical' : 'landscape';
    return { width, height, aspectRatio, orientation };
  } catch {
    return null;
  }
}

export async function embedCoverFrameInVideo(
  videoBuffer: Buffer,
  coverBuffer: Buffer,
  durationSec = 0.4
): Promise<Buffer> {
  const ffmpeg = getFfmpegBin();
  const dir = await fs.mkdtemp(path.join(tmpdir(), 'rewamp-short-cover-'));
  try {
    const inVideo = path.join(dir, 'input.mp4');
    const inCover = path.join(dir, 'cover.img');
    const outVideo = path.join(dir, 'output.mp4');
    await Promise.all([
      fs.writeFile(inVideo, videoBuffer),
      fs.writeFile(inCover, coverBuffer),
    ]);
    await execFileAsync(
      ffmpeg,
      [
        '-y',
        '-i',
        inVideo,
        '-i',
        inCover,
        '-filter_complex',
        `[1:v][0:v]scale2ref=w=iw:h=ih:force_original_aspect_ratio=increase[cov_s][vid];[cov_s]crop=iw:ih[cov];[vid][cov]overlay=0:0:enable='between(t,0,${durationSec})'`,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '20',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'copy',
        '-movflags',
        '+faststart',
        outVideo,
      ],
      { timeout: 90000 }
    );
    return await fs.readFile(outVideo);
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function normalizeYouTubeThumbnail(coverBuffer: Buffer): Promise<Buffer> {
  const ffmpeg = getFfmpegBin();
  const dir = await fs.mkdtemp(path.join(tmpdir(), 'rewamp-yt-thumb-'));
  try {
    const src = path.join(dir, 'src.img');
    const dest = path.join(dir, 'thumb.jpg');
    await fs.writeFile(src, coverBuffer);
    await execFileAsync(
      ffmpeg,
      [
        '-y',
        '-i',
        src,
        '-vf',
        'scale=1280:720:force_original_aspect_ratio=decrease',
        '-frames:v',
        '1',
        '-q:v',
        '3',
        dest,
      ],
      { timeout: 20000 }
    );
    const out = await fs.readFile(dest);
    return out.length > 0 && out.length <= 2_000_000 ? out : coverBuffer;
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export function getMediaRootDir(): string {
  return path.resolve(process.cwd(), 'uploads', 'media');
}

function getFfmpegBin(): string {
  if (!ffmpegPath) {
    throw new Error('ffmpeg-static binary is not available on this platform.');
  }
  return ffmpegPath;
}

function hasIndicOrNonAsciiText(text?: string): boolean {
  return Boolean(text && /[^\x00-\x7F]/.test(text));
}

function getFontArg(text?: string): string {
  const indicFirst = hasIndicOrNonAsciiText(text);
  const candidates = indicFirst
    ? [
        'C:\\Windows\\Fonts\\Nirmala.ttc',
        'C:\\Windows\\Fonts\\NirmalaB.ttf',
        'C:\\Windows\\Fonts\\Shruti.ttf',
        'C:\\Windows\\Fonts\\Mangal.ttf',
        '/usr/share/fonts/truetype/noto/NotoSansGujarati-Bold.ttf',
        '/usr/share/fonts/truetype/noto/NotoSansDevanagari-Bold.ttf',
        '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
        'C:\\Windows\\Fonts\\arialbd.ttf',
      ]
    : [
        'C:\\Windows\\Fonts\\impact.ttf',
        'C:\\Windows\\Fonts\\arialbd.ttf',
        'C:\\Windows\\Fonts\\Nirmala.ttc',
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

function escapeDrawTextFilePath(filePath: string): string {
  return filePath.replace(/\\/g, '/').replace(/:/g, '\\:');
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

  for (const model of ['gemini-3-flash-preview', 'gemini-3.5-flash-lite']) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          signal: AbortSignal.timeout(20000),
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
      console.warn(`Gemini (${model}) thumbnail prompt fallback:`, (err as Error).message);
    }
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
  const brand = (opts.brandName || 'REWAMP').replace(/[\r\n]+/g, ' ').trim().slice(0, 24) || 'REWAMP';
  const lines = wrapLines(opts.headline, width >= 1200 ? 24 : 18, 3);
  const headlineFontArg = getFontArg(opts.headline);
  const brandFontArg = getFontArg(brand);

  const outDir = path.join(getMediaRootDir(), opts.packageId);
  await fs.mkdir(outDir, { recursive: true });
  const bgPath = path.join(outDir, 'thumbnail-bg.jpg');
  const filePath = path.join(outDir, 'thumbnail.png');
  const textDir = await fs.mkdtemp(path.join(tmpdir(), 'rewamp-thumb-txt-'));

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

  try {
    const brandFile = path.join(textDir, 'brand.txt');
    const ctaFile = path.join(textDir, 'cta.txt');
    await fs.writeFile(brandFile, brand, 'utf8');
    await fs.writeFile(ctaFile, 'WATCH NOW', 'utf8');

    const overlayFilters: string[] = [
      ...(usedAiBackground
        ? [
            `scale=${width}:${height}:force_original_aspect_ratio=increase`,
            `crop=${width}:${height}`,
            `drawbox=x=0:y=0:w=${width}:h=${height}:color=black@0.48:t=fill`,
          ]
        : []),
      `drawbox=x=0:y=0:w=18:h=${height}:color=${primary}:t=fill`,
      `drawbox=x=64:y=64:w=260:h=48:color=${primary}@0.90:t=fill`,
      `drawtext=${brandFontArg}textfile='${escapeDrawTextFilePath(brandFile)}':text_shaping=1:fontcolor=white:fontsize=22:x=84:y=78`,
    ];

    const startY = Math.round(height * 0.34);
    const fontSize = width >= 1200 ? 58 : 44;
    for (let idx = 0; idx < lines.length; idx++) {
      const lineText = lines[idx]?.trim();
      if (!lineText) continue;
      const lineFile = path.join(textDir, `line-${idx}.txt`);
      await fs.writeFile(lineFile, lineText, 'utf8');
      overlayFilters.push(
        `drawtext=${headlineFontArg}textfile='${escapeDrawTextFilePath(lineFile)}':text_shaping=1:fontcolor=white:shadowcolor=black@0.85:shadowx=3:shadowy=3:fontsize=${fontSize}:x=64:y=${
          startY + idx * (fontSize + 20)
        }`
      );
    }

    overlayFilters.push(
      `drawbox=x=64:y=${height - 110}:w=240:h=50:color=white:t=fill`,
      `drawtext=${brandFontArg}textfile='${escapeDrawTextFilePath(ctaFile)}':text_shaping=1:fontcolor=${secondary}:fontsize=22:x=96:y=${height - 95}`
    );

    const inputArgs = usedAiBackground
      ? ['-i', bgPath]
      : ['-f', 'lavfi', '-i', `color=c=${secondary}:s=${width}x${height}:d=1`];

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
  } finally {
    await fs.rm(textDir, { recursive: true, force: true }).catch(() => undefined);
  }

  return {
    filePath,
    imageUrl: `/api/media/${opts.packageId}/thumbnail.png?v=${Date.now()}`,
    usedAiBackground,
    resolvedPrompt,
    ...(aiError ? { aiError } : {}),
  };
}

export async function normalizeCoverAspect(
  imageBuffer: Buffer,
  aspectRatio: '16:9' | '9:16' | '4:5' | '1:1'
): Promise<string> {
  const ffmpeg = getFfmpegBin();
  const dims =
    aspectRatio === '9:16'
      ? { w: 1080, h: 1920 }
      : aspectRatio === '4:5'
        ? { w: 1080, h: 1350 }
        : aspectRatio === '1:1'
          ? { w: 1080, h: 1080 }
          : { w: 1280, h: 720 };
  const dir = await fs.mkdtemp(path.join(tmpdir(), 'rewamp-cover-norm-'));
  try {
    const src = path.join(dir, 'src.img');
    const dest = path.join(dir, 'cover.jpg');
    await fs.writeFile(src, imageBuffer);
    // Blurred ambient backdrop + full centered uncropped subject so 16:9 YT covers never clip when mapped to 9:16 Reels
    const filter = `[0:v]split=2[bg][fg];[bg]scale=${dims.w}:${dims.h}:force_original_aspect_ratio=increase,crop=${dims.w}:${dims.h},boxblur=24:6,eq=brightness=-0.12[b];[fg]scale=${dims.w}:${dims.h}:force_original_aspect_ratio=decrease[f];[b][f]overlay=(W-w)/2:(H-h)/2`;
    await execFileAsync(
      ffmpeg,
      ['-y', '-i', src, '-filter_complex', filter, '-frames:v', '1', '-q:v', '2', dest],
      { timeout: 20000 }
    );
    const out = await fs.readFile(dest);
    return `data:image/jpeg;base64,${out.toString('base64')}`;
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function extractVideoFrames(
  videoBuffer: Buffer,
  aspectRatio: '16:9' | '9:16' | '1:1'
): Promise<string[]> {
  const ffmpeg = getFfmpegBin();
  const dims =
    aspectRatio === '9:16'
      ? { w: 1080, h: 1920 }
      : aspectRatio === '1:1'
        ? { w: 1080, h: 1080 }
        : { w: 1280, h: 720 };
  const dir = await fs.mkdtemp(path.join(tmpdir(), 'rewamp-frames-'));
  try {
    const inVideo = path.join(dir, 'video.mp4');
    await fs.writeFile(inVideo, videoBuffer);
    const timestamps = ['0.4', '1.8', '3.5'];
    const frames: string[] = [];

    for (let idx = 0; idx < timestamps.length; idx++) {
      const dest = path.join(dir, `frame_${idx}.jpg`);
      try {
        await execFileAsync(
          ffmpeg,
          [
            '-y',
            '-ss',
            timestamps[idx],
            '-i',
            inVideo,
            '-vf',
            `scale=${dims.w}:${dims.h}:force_original_aspect_ratio=increase,crop=${dims.w}:${dims.h}`,
            '-frames:v',
            '1',
            '-q:v',
            '2',
            dest,
          ],
          { timeout: 20000 }
        );
        const buf = await fs.readFile(dest).catch(() => null);
        if (buf && buf.length > 500) {
          frames.push(`data:image/jpeg;base64,${buf.toString('base64')}`);
        }
      } catch {
        // Video may be shorter than later timestamps; ignore cleanly
      }
    }

    if (frames.length === 0) {
      const fallbackDest = path.join(dir, 'frame_first.jpg');
      await execFileAsync(
        ffmpeg,
        [
          '-y',
          '-i',
          inVideo,
          '-vf',
          `scale=${dims.w}:${dims.h}:force_original_aspect_ratio=increase,crop=${dims.w}:${dims.h}`,
          '-frames:v',
          '1',
          '-q:v',
          '2',
          fallbackDest,
        ],
        { timeout: 20000 }
      );
      const buf = await fs.readFile(fallbackDest);
      if (buf.length > 500) {
        frames.push(`data:image/jpeg;base64,${buf.toString('base64')}`);
      }
    }
    return frames;
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
