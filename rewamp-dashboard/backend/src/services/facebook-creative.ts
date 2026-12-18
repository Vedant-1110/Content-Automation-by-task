import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ffmpeg from 'ffmpeg-static';
import { z } from 'zod';
import { generateImageWithCloudflareFlux } from './cloudflare-image.service.js';

const GEMINI_MODEL = 'gemini-3-flash-preview';

async function callGeminiJson<T>(prompt: string, schema: z.ZodType<T>): Promise<T> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in backend .env.');
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API failed (${res.status}): ${errText.slice(0, 200) || 'Check model access and quota.'}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = data.candidates?.[0]?.content?.parts?.at(-1)?.text;
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  return schema.parse(JSON.parse(rawText));
}

const scriptResponseSchema = z.object({
  hook: z.string(),
  body: z.string(),
  cta: z.string(),
  postCaption: z.string(),
  hashtags: z.array(z.string()),
  thumbnailPrompt: z.string(),
  thumbnailHeadline: z.string(),
});

export interface FacebookReferenceVideo {
  title: string;
  caption?: string;
  ownerUsername?: string;
  permalink?: string;
  viewCount?: number;
  likeCount?: number;
  commentCount?: number;
  shareCount?: number;
  trendScore?: number;
}

export async function generateFacebookScript(input: {
  topic: string;
  audience?: string;
  tone?: string;
  objective?: string;
  cta?: string;
  instructions?: string;
  refs?: FacebookReferenceVideo[];
}) {
  const prompt = `You are an expert Facebook Page content strategist and short-video scriptwriter.
Create an original Facebook post & video script package for the following brief.
If "refs" (1-3 top-performing Facebook reference videos) are provided, synthesize their winning hook style, pacing, and audience triggers without copying them verbatim or inventing false claims.
Brief JSON: ${JSON.stringify(input).slice(0, 24000)}

Return JSON with exactly these keys:
- "hook": Attention-grabbing opening line (1-2 sentences)
- "body": Main video/post script body (clear, engaging, structured)
- "cta": Call-to-action closing line
- "postCaption": Ready-to-publish Facebook Page post text combining the hook, key takeaway, and CTA
- "hashtags": Array of 4 to 6 relevant hashtags (each starting with #)
- "thumbnailPrompt": Detailed visual scene prompt (no text in image) for an AI image generator (16:9 Facebook thumbnail)
- "thumbnailHeadline": Short 3-6 word headline suitable for a thumbnail overlay`;

  return callGeminiJson(prompt, scriptResponseSchema);
}

const postCopySchema = z.object({
  postText: z.string(),
  hashtags: z.array(z.string()),
});

export async function generateFacebookPostCopy(input: {
  topic: string;
  tone?: string;
  objective?: string;
  instructions?: string;
}) {
  const prompt = `You are a Facebook Page social media manager.
Write an engaging Facebook Page post for this brief: ${JSON.stringify(input).slice(0, 8000)}
Return JSON with:
- "postText": Complete Facebook post copy ready to publish
- "hashtags": Array of 3 to 5 relevant hashtags starting with #`;

  return callGeminiJson(prompt, postCopySchema);
}

const replySuggestionSchema = z.object({
  reply: z.string(),
});

export async function generateFacebookReplySuggestion(input: {
  commentText: string;
  author?: string;
  postTitle?: string;
  tone?: string;
}) {
  const prompt = `You are managing a brand's Facebook Page.
Write a natural, helpful, concise reply to this comment on our Facebook post.
Context: ${JSON.stringify(input).slice(0, 4000)}
Return JSON with:
- "reply": A friendly, direct reply (1-3 sentences, no markdown)`;

  return callGeminiJson(prompt, replySuggestionSchema);
}

export async function generateFacebookThumbnail(prompt: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'fb-thumb-'));
  try {
    const outPath = join(dir, 'source');
    const dest = join(dir, 'thumb.jpg');
    await generateImageWithCloudflareFlux({ prompt, outPath });

    await promisify(execFile)(
      ffmpeg!,
      [
        '-i',
        outPath,
        '-vf',
        'scale=1280:720:force_original_aspect_ratio=decrease',
        '-frames:v',
        '1',
        '-q:v',
        '2',
        dest,
      ],
      { timeout: 20000 }
    );

    const buf = await readFile(dest);
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
