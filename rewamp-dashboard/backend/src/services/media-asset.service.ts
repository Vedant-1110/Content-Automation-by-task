import fs from 'node:fs';
import path from 'node:path';
import { getMediaRootDir } from './ffmpeg-media.service.js';

export interface ResolvedVideoAsset {
  filePath?: string;
  mimeType: string;
  size: number;
  data: Buffer;
}

export function isLocalOrPrivateUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim().toLowerCase();
  if (
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('file:') ||
    trimmed.startsWith('/') ||
    trimmed.includes('/api/media/draft-videos/') ||
    trimmed.includes('/api/media/thumbnails/')
  ) {
    return true;
  }
  return (
    trimmed.includes('://localhost') ||
    trimmed.includes('://127.0.0.1') ||
    trimmed.includes('://0.0.0.0')
  );
}

export async function resolveLocalDraftVideo(
  videoUrl?: string
): Promise<ResolvedVideoAsset | undefined> {
  if (!videoUrl) return undefined;
  const match = videoUrl.match(/\/api\/media\/draft-videos\/([^/?#]+)/);
  if (!match?.[1]) return undefined;

  const safeName = path.basename(match[1]);
  const filePath = path.join(getMediaRootDir(), 'draft-videos', safeName);
  if (!fs.existsSync(filePath)) return undefined;

  const stat = await fs.promises.stat(filePath);
  if (!stat.isFile() || stat.size === 0) return undefined;

  const ext = path.extname(safeName).toLowerCase();
  const mimeType =
    ext === '.mov' ? 'video/quicktime' : ext === '.webm' ? 'video/webm' : 'video/mp4';
  const data = await fs.promises.readFile(filePath);
  return { filePath, mimeType, size: stat.size, data };
}

export async function resolveLocalThumbnail(
  thumbnailUrl?: string
): Promise<{ coverDataUri: string; buffer: Buffer; mimeType: string } | undefined> {
  if (!thumbnailUrl) return undefined;
  const match = thumbnailUrl.match(/\/api\/media\/thumbnails\/([^/?#]+)/);
  if (!match?.[1]) return undefined;

  const safeName = path.basename(match[1]);
  const filePath = path.join(getMediaRootDir(), 'thumbnails', safeName);
  if (!fs.existsSync(filePath)) return undefined;

  const buffer = await fs.promises.readFile(filePath);
  if (!buffer.length) return undefined;

  const ext = path.extname(safeName).toLowerCase();
  const mimeType =
    ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return {
    mimeType,
    buffer,
    coverDataUri: `data:${mimeType};base64,${buffer.toString('base64')}`,
  };
}
