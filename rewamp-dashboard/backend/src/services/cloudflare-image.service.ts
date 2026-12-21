import { promises as fs } from 'node:fs';
import path from 'node:path';

const CLOUDFLARE_FLUX2_MODEL = '@cf/black-forest-labs/flux-2-dev';
const CLOUDFLARE_FLUX_MODEL = '@cf/black-forest-labs/flux-1-schnell';

export type CloudflareImageErrorCode =
  | 'MISSING_CREDENTIALS'
  | 'INVALID_CREDENTIALS'
  | 'QUOTA_EXCEEDED'
  | 'MODEL_UNAVAILABLE'
  | 'TIMEOUT'
  | 'INVALID_PROMPT'
  | 'GENERATION_FAILED';

export class CloudflareImageError extends Error {
  code: CloudflareImageErrorCode;
  status?: number;

  constructor(code: CloudflareImageErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'CloudflareImageError';
    this.code = code;
    this.status = status;
  }
}

function getCloudflareCredentials(): { accountId: string; apiToken: string } {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim() || '';
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim() || '';

  if (
    !accountId ||
    !apiToken ||
    accountId === 'your_account_id' ||
    apiToken === 'your_api_token'
  ) {
    throw new CloudflareImageError(
      'MISSING_CREDENTIALS',
      'Cloudflare Workers AI credentials (CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN) are missing or still set to placeholders in backend .env.'
    );
  }

  if (accountId.startsWith('cfut_') || !/^[0-9a-f]{32}$/i.test(accountId)) {
    throw new CloudflareImageError(
      'INVALID_CREDENTIALS',
      'CLOUDFLARE_ACCOUNT_ID must be a 32-character hex Account ID (check if CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN were swapped).'
    );
  }

  return { accountId, apiToken };
}

function isValidImageBuffer(buf: Buffer): boolean {
  if (buf.length < 1000) return false;
  const isPng =
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isWebp =
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP';
  return isPng || isJpeg || isWebp;
}

/**
 * Generates an AI image using Cloudflare Workers AI
 * (@cf/black-forest-labs/flux-2-dev with native width/height & reference image support,
 * falling back to flux-1-schnell) and writes it to `outPath`.
 */
export async function generateImageWithCloudflareFlux(opts: {
  prompt: string;
  outPath: string;
  steps?: number;
  width?: number;
  height?: number;
  referenceImageBuffer?: Buffer;
  extraReferenceBuffers?: Buffer[];
  preferSchnell?: boolean;
  timeoutMs?: number;
}): Promise<{ outPath: string; byteLength: number }> {
  const { accountId, apiToken } = getCloudflareCredentials();

  const prompt = opts.prompt?.trim() || '';
  if (prompt.length < 3) {
    throw new CloudflareImageError(
      'INVALID_PROMPT',
      'Image generation prompt must be at least 3 characters.'
    );
  }

  const defaultSteps = Math.max(1, Math.min(4, Math.round(Number(process.env.CLOUDFLARE_FLUX_STEPS || 4))));
  const steps = Math.max(1, Math.min(8, Math.round(opts.steps ?? defaultSteps)));
  const width = opts.width ?? 1024;
  const height = opts.height ?? 1024;
  const timeoutMs = opts.timeoutMs ?? 45000;
  const hasRefImages = Boolean(
    opts.referenceImageBuffer?.length || (opts.extraReferenceBuffers || []).some((b) => b?.length)
  );
  // Default to lightweight @cf/black-forest-labs/flux-1-schnell (4 steps) to conserve the 10,000/day free Neuron quota.
  // Only use FLUX.2 when reference images are explicitly provided and preferSchnell is not true.
  const useFlux2 = !opts.preferSchnell && hasRefImages && process.env.CLOUDFLARE_ALLOW_FLUX2 === 'true';

  const maskedAccount = accountId.length > 8 ? `${accountId.slice(0, 4)}...${accountId.slice(-4)}` : '****';
  console.info(
    `[CloudflareImage] account=${maskedAccount} model=${useFlux2 ? CLOUDFLARE_FLUX2_MODEL : CLOUDFLARE_FLUX_MODEL} steps=${steps} dims=${width}x${height}`
  );

  if (useFlux2) {
    try {
      const flux2Endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
        accountId
      )}/ai/run/${CLOUDFLARE_FLUX2_MODEL}`;
      const form = new FormData();
      form.append('prompt', prompt.slice(0, 1200));
      form.append('width', String(width));
      form.append('height', String(height));
      const allRefBufs = [
        ...(opts.referenceImageBuffer?.length ? [opts.referenceImageBuffer] : []),
        ...(opts.extraReferenceBuffers || []).filter((b) => b?.length),
      ].slice(0, 3);
      allRefBufs.forEach((buf, idx) => {
        form.append(
          `input_image_${idx}`,
          new Blob([new Uint8Array(buf)], { type: 'image/jpeg' }),
          `ref_${idx}.jpg`
        );
      });

      const r2 = await fetch(flux2Endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiToken}` },
        body: form,
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (r2.ok) {
        const ct = (r2.headers.get('content-type') || '').toLowerCase();
        let buf2: Buffer | null = null;
        if (ct.includes('application/json')) {
          const payload2 = (await r2.json().catch(() => null)) as {
            success?: boolean;
            result?: { image?: string };
          } | null;
          if (payload2?.success !== false && payload2?.result?.image) {
            buf2 = Buffer.from(payload2.result.image, 'base64');
          }
        } else {
          buf2 = Buffer.from(await r2.arrayBuffer());
        }
        if (buf2 && isValidImageBuffer(buf2)) {
          await fs.mkdir(path.dirname(opts.outPath), { recursive: true });
          await fs.writeFile(opts.outPath, buf2);
          return { outPath: opts.outPath, byteLength: buf2.length };
        }
      } else if (r2.status === 402 || r2.status === 429) {
        const errTxt2 = await r2.text().catch(() => '');
        throw new CloudflareImageError(
          'QUOTA_EXCEEDED',
          `Cloudflare Workers AI daily free neuron quota exceeded (${r2.status}): ${errTxt2.slice(0, 180)}`,
          r2.status
        );
      }
    } catch (err2) {
      if (err2 instanceof CloudflareImageError) throw err2;
      // Fall back to flux-1-schnell below for model/routing errors
    }
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    accountId
  )}/ai/run/${CLOUDFLARE_FLUX_MODEL}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt, steps }),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if ((err as Error).name === 'AbortError') {
      throw new CloudflareImageError(
        'TIMEOUT',
        `Cloudflare Workers AI request timed out after ${timeoutMs}ms.`
      );
    }
    throw new CloudflareImageError(
      'GENERATION_FAILED',
      `Cloudflare Workers AI network error: ${(err as Error).message}`
    );
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error(`Cloudflare Workers AI HTTP ${res.status} response:`, errText.slice(0, 500));

    let cfCode: number | undefined;
    let cfMessage = errText.slice(0, 200);
    try {
      const parsed = JSON.parse(errText) as {
        errors?: Array<{ code?: number; message?: string }>;
      };
      if (parsed.errors?.[0]) {
        cfCode = parsed.errors[0].code;
        cfMessage = parsed.errors[0].message || cfMessage;
      }
    } catch {
      // Non-JSON error body
    }

    if (res.status === 401 || res.status === 403 || cfCode === 6003 || cfCode === 6111) {
      throw new CloudflareImageError(
        'INVALID_CREDENTIALS',
        `Cloudflare authentication/header failed (${res.status}): ${cfMessage}`,
        res.status
      );
    }
    if (res.status === 402 || res.status === 429) {
      throw new CloudflareImageError(
        'QUOTA_EXCEEDED',
        `Cloudflare Workers AI quota or credits exceeded (${res.status}): ${cfMessage}`,
        res.status
      );
    }
    if (res.status === 404) {
      const isRoutingOrAccountError =
        cfCode === 7003 || /could not route|object identifier/i.test(cfMessage);
      if (isRoutingOrAccountError) {
        throw new CloudflareImageError(
          'INVALID_CREDENTIALS',
          `Invalid Cloudflare Account ID or route (404, code ${cfCode ?? 'unknown'}): ${cfMessage}`,
          res.status
        );
      }
      throw new CloudflareImageError(
        'MODEL_UNAVAILABLE',
        `Cloudflare model ${CLOUDFLARE_FLUX_MODEL} not found (404): ${cfMessage}`,
        res.status
      );
    }
    if (res.status === 503) {
      throw new CloudflareImageError(
        'MODEL_UNAVAILABLE',
        `Cloudflare model ${CLOUDFLARE_FLUX_MODEL} is temporarily unavailable (503): ${cfMessage}`,
        res.status
      );
    }
    if (res.status === 400) {
      throw new CloudflareImageError(
        'INVALID_PROMPT',
        `Cloudflare rejected the request (400): ${cfMessage}`,
        res.status
      );
    }
    throw new CloudflareImageError(
      'GENERATION_FAILED',
      `Cloudflare Workers AI error (${res.status}): ${cfMessage}`,
      res.status
    );
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  let imageBuffer: Buffer;

  if (contentType.includes('application/json')) {
    const payload = (await res.json()) as {
      success?: boolean;
      result?: { image?: string };
      errors?: Array<{ message?: string }>;
    };
    if (payload.success === false || !payload.result?.image) {
      const msg = payload.errors?.map((e) => e.message).filter(Boolean).join('; ');
      throw new CloudflareImageError(
        'GENERATION_FAILED',
        msg || 'Cloudflare Workers AI did not return an image in result.image.'
      );
    }
    imageBuffer = Buffer.from(payload.result.image, 'base64');
  } else {
    imageBuffer = Buffer.from(await res.arrayBuffer());
  }

  if (!isValidImageBuffer(imageBuffer)) {
    throw new CloudflareImageError(
      'GENERATION_FAILED',
      `Cloudflare returned invalid image data (${imageBuffer.length} bytes, magic bytes did not match PNG/JPEG/WebP).`
    );
  }

  await fs.mkdir(path.dirname(opts.outPath), { recursive: true });
  await fs.writeFile(opts.outPath, imageBuffer);

  return { outPath: opts.outPath, byteLength: imageBuffer.length };
}
