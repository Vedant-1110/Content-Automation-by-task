import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type Response } from 'express';
import multer from 'multer';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { getMediaRootDir } from '../services/ffmpeg-media.service.js';
import { uploadImageToCloudinary } from '../services/instagram.service.js';

const router = Router();
router.use(requireAuth);

const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 1,
  },
});

type SupportedImageFormat = {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  ext: 'jpg' | 'png' | 'webp';
};

export function detectImageMagicBytes(buf: Buffer): SupportedImageFormat | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }
  // WEBP: "RIFF" .... "WEBP"
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }
  return null;
}

export function extractImageDimensions(
  buf: Buffer,
  mimeType: SupportedImageFormat['mimeType']
): { width: number; height: number } | null {
  try {
    if (mimeType === 'image/png' && buf.length >= 24) {
      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      if (width > 0 && height > 0) return { width, height };
    }

    if (mimeType === 'image/webp' && buf.length >= 30) {
      const chunk = buf.subarray(12, 16).toString('ascii');
      if (chunk === 'VP8X' && buf.length >= 30) {
        const w = 1 + buf.readUIntLE(24, 3);
        const h = 1 + buf.readUIntLE(27, 3);
        return { width: w, height: h };
      }
      if (chunk === 'VP8 ' && buf.length >= 30) {
        const w = buf.readUInt16LE(26) & 0x3fff;
        const h = buf.readUInt16LE(28) & 0x3fff;
        return { width: w, height: h };
      }
      if (chunk === 'VP8L' && buf.length >= 25) {
        const bits = buf.readUInt32LE(21);
        const w = (bits & 0x3fff) + 1;
        const h = ((bits >> 14) & 0x3fff) + 1;
        return { width: w, height: h };
      }
    }

    if (mimeType === 'image/jpeg') {
      let offset = 2;
      while (offset + 8 < buf.length) {
        if (buf[offset] !== 0xff) {
          offset += 1;
          continue;
        }
        const marker = buf[offset + 1];
        if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
          offset += 2;
          continue;
        }
        const segLen = buf.readUInt16BE(offset + 2);
        if (segLen < 2) break;
        if (
          (marker >= 0xc0 && marker <= 0xc3) ||
          (marker >= 0xc5 && marker <= 0xc7) ||
          (marker >= 0xc9 && marker <= 0xcb) ||
          (marker >= 0xcd && marker <= 0xcf)
        ) {
          if (offset + 9 <= buf.length) {
            const height = buf.readUInt16BE(offset + 5);
            const width = buf.readUInt16BE(offset + 7);
            if (width > 0 && height > 0) return { width, height };
          }
          break;
        }
        offset += 2 + segLen;
      }
    }
  } catch {
    return null;
  }
  return null;
}

router.post('/upload', (req: AuthRequest, res: Response) => {
  imageUpload.single('file')(req, res, (multerErr) => {
    void (async () => {
      try {
        if (multerErr) {
          res.status(400).json({
            error:
              multerErr.code === 'LIMIT_FILE_SIZE'
                ? 'Image exceeds 15 MB maximum upload limit.'
                : multerErr.message || 'Upload error',
          });
          return;
        }

        const file = req.file;
        if (!file || !file.buffer?.length) {
          res.status(400).json({ error: 'Please select or paste a valid image file.' });
          return;
        }

        const detected = detectImageMagicBytes(file.buffer);
        if (!detected) {
          res.status(400).json({
            error: 'Unsupported image format. Please upload a valid JPG, PNG, or WEBP image.',
          });
          return;
        }

        const dims = extractImageDimensions(file.buffer, detected.mimeType);
        if (dims && (dims.width < 120 || dims.height < 120)) {
          res.status(400).json({
            error: `Image dimensions too small (${dims.width}×${dims.height}px). Minimum 120×120px required.`,
          });
          return;
        }

        const hasCloudinary = Boolean(
          process.env.CLOUDINARY_CLOUD_NAME &&
            process.env.CLOUDINARY_API_KEY &&
            process.env.CLOUDINARY_API_SECRET
        );

        let url = '';
        let storage: 'cloudinary' | 'local' = 'local';

        if (hasCloudinary) {
          try {
            const dataUri = `data:${detected.mimeType};base64,${file.buffer.toString('base64')}`;
            url = await uploadImageToCloudinary(dataUri);
            storage = 'cloudinary';
          } catch (cloudErr) {
            console.warn(
              '[MediaUpload] Cloudinary fallback to local persistent disk:',
              (cloudErr as Error).message
            );
          }
        }

        if (!url) {
          const thumbsDir = path.join(getMediaRootDir(), 'thumbnails');
          await fs.promises.mkdir(thumbsDir, { recursive: true });
          const safeWorkspace = req.user!.workspaceId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'ws';
          const filename = `${safeWorkspace}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${detected.ext}`;
          await fs.promises.writeFile(path.join(thumbsDir, filename), file.buffer);
          url = `/api/media/thumbnails/${filename}`;
          storage = 'local';
        }

        res.status(201).json({
          ok: true,
          url,
          storage,
          mimeType: detected.mimeType,
          size: file.size,
          width: dims?.width ?? null,
          height: dims?.height ?? null,
        });
      } catch (err) {
        res.status(500).json({ error: (err as Error).message || 'Thumbnail upload failed.' });
      }
    })();
  });
});

export default router;
