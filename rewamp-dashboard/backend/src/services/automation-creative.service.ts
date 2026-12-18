import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ffmpeg from 'ffmpeg-static';
import { z } from 'zod';
import { prisma } from '../utils/prisma.js';
import { geminiJson } from '../utils/gemini.js';
import { generateImageWithCloudflareFlux } from './cloudflare-image.service.js';

const execFileAsync = promisify(execFile);

export interface Scope {
  userId: string;
  workspaceId: string;
}

const ASPECT_DIMENSIONS: Record<'16:9' | '9:16' | '1:1', { w: number; h: number }> = {
  '16:9': { w: 1280, h: 720 },
  '9:16': { w: 1080, h: 1920 },
  '1:1': { w: 1080, h: 1080 },
};

async function loadCreatorContext(scope: Scope) {
  const [brand, pref, topics, nicheBrief] = await Promise.all([
    prisma.brandKit.findUnique({ where: { workspaceId: scope.workspaceId } }),
    prisma.onboardingPreference.findUnique({
      where: { workspaceId_userId: scope },
    }),
    prisma.onboardingTopic.findUnique({
      where: { workspaceId_userId: scope },
    }),
    prisma.nicheBrief.findFirst({
      where: { workspaceId: scope.workspaceId, isCurrent: true },
      include: { pillars: true },
      orderBy: { version: 'desc' },
    }),
  ]);

  return {
    brand,
    preferences: pref?.data || {},
    topics: topics?.data || {},
    nicheBrief,
  };
}

async function processBufferToDataUrl(
  rawBuffer: Buffer,
  aspectRatio: '16:9' | '9:16' | '1:1'
): Promise<string> {
  const dim = ASPECT_DIMENSIONS[aspectRatio];
  const dir = await mkdtemp(join(tmpdir(), 'auto-img-'));
  try {
    const srcPath = join(dir, 'source');
    const destPath = join(dir, 'out.jpg');
    await writeFile(srcPath, rawBuffer);
    await execFileAsync(
      ffmpeg!,
      [
        '-i',
        srcPath,
        '-vf',
        `scale=${dim.w}:${dim.h}:force_original_aspect_ratio=increase,crop=${dim.w}:${dim.h}`,
        '-frames:v',
        '1',
        '-q:v',
        '2',
        destPath,
      ],
      { timeout: 20000 }
    );
    const outBuf = await readFile(destPath);
    return `data:image/jpeg;base64,${outBuf.toString('base64')}`;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function generateFluxImage(
  prompt: string,
  aspectRatio: '16:9' | '9:16' | '1:1'
): Promise<string> {
  const dim = ASPECT_DIMENSIONS[aspectRatio];
  const dir = await mkdtemp(join(tmpdir(), 'auto-flux-'));
  try {
    const outPath = join(dir, 'source');
    const destPath = join(dir, 'frame.jpg');
    await generateImageWithCloudflareFlux({ prompt, outPath });
    await execFileAsync(
      ffmpeg!,
      [
        '-i',
        outPath,
        '-vf',
        `scale=${dim.w}:${dim.h}:force_original_aspect_ratio=increase,crop=${dim.w}:${dim.h}`,
        '-frames:v',
        '1',
        '-q:v',
        '2',
        destPath,
      ],
      { timeout: 20000 }
    );
    const outBuf = await readFile(destPath);
    return `data:image/jpeg;base64,${outBuf.toString('base64')}`;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function parseImageDataUri(dataUri: string): { mimeType: string; data: string } | null {
  const match = dataUri.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i);
  if (!match) return null;
  const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  return { mimeType: mime, data: match[2] };
}

async function generateGeminiImageWithRef(params: {
  prompt: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  referenceImage?: { mimeType: string; data: string } | null;
}): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const models = ['gemini-2.5-flash-image', 'gemini-3.1-flash-image'];
  const instruction = params.referenceImage
    ? `Using the attached reference image as visual inspiration/subject guidance, create a high-contrast, scroll-stopping ${params.aspectRatio} social media thumbnail image matching this prompt: ${params.prompt}. Keep clean negative space for overlay headline text. Do not render random garbled text.`
    : `Create a high-contrast, studio-lit ${params.aspectRatio} social media thumbnail background image for: ${params.prompt}. No text, letters, or watermarks inside the image.`;

  const parts: Array<Record<string, unknown>> = [];
  if (params.referenceImage) {
    parts.push({
      inlineData: {
        mimeType: params.referenceImage.mimeType,
        data: params.referenceImage.data,
      },
    });
  }
  parts.push({ text: instruction });

  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          signal: AbortSignal.timeout(45000),
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { responseModalities: ['IMAGE'] },
          }),
        }
      );
      if (!res.ok) continue;
      const payload = (await res.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }>;
          };
        }>;
      };
      const imagePart = payload.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
      if (!imagePart?.data) continue;
      const rawBuf = Buffer.from(imagePart.data, 'base64');
      return await processBufferToDataUrl(rawBuf, params.aspectRatio);
    } catch {
      // try next Gemini image model
    }
  }
  return null;
}

async function describeReferenceImageForFlux(
  userPrompt: string,
  refImg: { mimeType: string; data: string }
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return userPrompt;

  const visionModels = ['gemini-2.5-flash', 'gemini-3-flash-preview'];
  const instruction = `You are a visual prompt engineer for FLUX.1 image generation.
Combine the visual subject, person/object details, lighting, color palette, and mood from the attached reference image with the user's thumbnail request: "${userPrompt}".
Return ONLY a single concise descriptive image generation prompt (under 110 words) suitable for a dramatic, high-contrast social media thumbnail background with clean negative space and NO text/letters.`;

  for (const model of visionModels) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          signal: AbortSignal.timeout(30000),
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { inlineData: { mimeType: refImg.mimeType, data: refImg.data } },
                  { text: instruction },
                ],
              },
            ],
          }),
        }
      );
      if (!res.ok) continue;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.at(-1)?.text?.trim();
      if (text && text.length > 12) return text;
    } catch {
      // try next model
    }
  }

  return userPrompt;
}

export async function generateAutomationScripts(
  scope: Scope,
  input: {
    action: 'Generate' | 'Shorten' | 'Expand' | 'Regenerate';
    targetPlatform?: 'unified' | 'all' | 'youtube' | 'instagram' | 'facebook';
    brief: Record<string, unknown>;
  },
  loadContext = loadCreatorContext
) {
  const ctx = await loadContext(scope);
  const mergedContext = JSON.stringify({
    ...input.brief,
    creatorProfile: {
      brand: ctx.brand,
      preferences: ctx.preferences,
      nicheBrief: input.brief.nicheBrief || ctx.nicheBrief,
    },
  }).slice(0, 55000);

  const target = input.targetPlatform || 'unified';

  if (target === 'unified') {
    const unified = z
      .object({ script: z.string().min(1) })
      .parse(
        await geminiJson(
          `${input.action} ONE unified, high-retention spoken Final Script works seamlessly across YouTube, Instagram Reels, and Facebook Video. Ground it in the brief, active Niche Brief (category, positioningStatement, persona, painPoint, and selectedPillar), brand voice, language, duration, CTA, and any reference items without copying references verbatim. Format cleanly with labeled timestamped sections ([00:00] Hook, Core Story/Value, Visual Cues, CTA). Return JSON { "script": string }.` +
            ' Context JSON: ' +
            mergedContext
        )
      );

    return {
      targetPlatform: 'unified',
      script: unified.script,
      youtubeScript: unified.script,
      instagramScript: unified.script,
      facebookScript: unified.script,
    };
  }

  if (target !== 'all') {
    const platformLabel =
      target === 'youtube'
        ? 'YouTube (engaging hook, clear structured value, visual cues, and subscribe CTA)'
        : target === 'instagram'
          ? 'Instagram Reels (ultra-fast 2-second hook, pattern interrupts, punchy spoken cadence, on-screen text cues, and save/share CTA)'
          : 'Facebook Video & Post (relatable story hook, scroll-stopping mid-roll, community discussion/share CTA)';

    const single = z
      .object({ script: z.string().min(1) })
      .parse(
        await geminiJson(
          `${input.action} an original spoken final script specifically tailored for ${platformLabel}, grounded in the brief, active Niche Brief (category, positioning, audience persona, pain point, and selected pillar), and any reference items. Never copy references verbatim. Return JSON { "script": string } with labeled timestamped sections.` +
            ' Context JSON: ' +
            mergedContext
        )
      );

    return {
      targetPlatform: target,
      script: single.script,
    };
  }

  const multiSchema = z.object({
    script: z.string().min(1),
    youtubeScript: z.string().min(1),
    instagramScript: z.string().min(1),
    facebookScript: z.string().min(1),
  });

  const result = multiSchema.parse(
    await geminiJson(
      `${input.action} an original content script package from ONE unified brief into THREE platform-tailored final scripts (plus a unified master script). Ground every script in the brief, Niche Brief (category, positioningStatement, persona, painPoint, and selectedPillar), brand voice, language, and any selected references without copying references verbatim.
Return JSON with exactly these 4 string fields:
- "script": Unified master spoken script with labeled timestamped sections ([00:00] Hook, Intro, Core Points, Visual Directions, CTA).
- "youtubeScript": Final YouTube script optimized for YouTube retention, clear chapter flow, visual b-roll cues, and subscribe CTA.
- "instagramScript": Final Instagram Reel script optimized for a 2-second vertical hook, fast pattern interrupts, on-screen text cues, and save/share CTA.
- "facebookScript": Final Facebook Video/Page script optimized for relatable storytelling, mid-video curiosity, and comment/share community CTA.
Context JSON: ` + mergedContext
    )
  );

  return result;
}

export async function generateAutomationMetadata(
  scope: Scope,
  brief: Record<string, unknown>,
  loadContext = loadCreatorContext
) {
  const ctx = await loadContext(scope);
  const contextStr = JSON.stringify({
    ...brief,
    creatorProfile: {
      brand: ctx.brand,
      preferences: ctx.preferences,
      nicheBrief: brief.nicheBrief || ctx.nicheBrief,
    },
  }).slice(0, 55000);

  const schema = z.object({
    titles: z.array(z.string().min(1).max(120)).min(3).max(5),
    youtubeTitle: z.string(),
    youtubeDescription: z.string(),
    youtubeTags: z.string(),
    instagramCaption: z.string(),
    instagramHashtags: z.string(),
    instagramFirstComment: z.string().optional().default(''),
    facebookTitle: z.string(),
    facebookDescription: z.string(),
    facebookHashtags: z.string(),
  });

  return schema.parse(
    await geminiJson(
      `Generate platform-specific publishing metadata from the brief and final scripts for YouTube, Instagram Reels, and Facebook.
Return JSON with:
- "titles": 5 distinct high-CTR hook titles (under 100 chars each)
- "youtubeTitle": Best YouTube video title (under 100 chars)
- "youtubeDescription": Complete SEO-friendly YouTube description with summary, timestamps/chapters, and CTA
- "youtubeTags": Comma-separated YouTube tags
- "instagramCaption": Engaging Instagram Reel caption with hook, key value, and CTA
- "instagramHashtags": Space-separated Instagram hashtags starting with #
- "instagramFirstComment": Conversation-starting pinned/first comment
- "facebookTitle": Punchy Facebook video/post headline
- "facebookDescription": Engaging Facebook Page video/post copy encouraging shares and comments
- "facebookHashtags": Space-separated Facebook hashtags starting with #
Context JSON: ` + contextStr
    )
  );
}

const THUMB_STYLES = [
  'Bold punchy high-contrast advertising photograph, extreme closeup, tactile detail, dramatic rim lighting, saturated complementary colors against deep dark shadows, clear negative space for headline text',
  'Cinematic film still, evocative studio environment, foreground depth, warm amber rim light against cool deep shadows, dramatic focal subject',
  'Contemporary editorial studio photograph, striking visual metaphor, crisp directional lighting, clean minimal background with generous negative space',
];

export async function generateAutomationThumbnail(
  scope: Scope,
  input: {
    mode: 'custom' | 'concepts' | 'script_prompt';
    prompt?: string;
    referenceImage?: string;
    aspectRatio: '16:9' | '9:16' | '1:1';
    brief: Record<string, unknown>;
  },
  loadContext = loadCreatorContext
) {
  const ctx = await loadContext(scope);
  const topic = String(input.brief.topic || input.brief.title || 'Your Video').trim() || 'Your Video';
  const finalScript = String(input.brief.script || '').trim();
  const refImg = input.referenceImage ? parseImageDataUri(input.referenceImage) : null;

  if (input.mode === 'script_prompt') {
    if (!finalScript && !topic) {
      throw new Error('Write or paste a Final Script (or topic) first so AI can draft a thumbnail prompt.');
    }
    const drafted = z
      .object({
        prompt: z.string().min(10),
        headline: z.string().trim().min(1).max(60).optional(),
      })
      .parse(
        await geminiJson(
          `Read this Final Script carefully and identify the exact concrete things, props, people, actions, numbers, comparisons, or scenes discussed inside it. Turn those specific elements from the script into ONE vivid, high-contrast ${input.aspectRatio} thumbnail visual prompt (under 90 words) with clear focal subject, dramatic lighting, and clean negative space for overlay text (no text/letters inside the background image itself). Return JSON { "prompt": string, "headline": "3-5 word viewer hook" }. Context: ` +
            JSON.stringify({
              topic,
              title: input.brief.title,
              script: finalScript,
              nicheBrief: input.brief.nicheBrief || ctx.nicheBrief,
              brand: ctx.brand,
            }).slice(0, 35000)
        )
      );
    return {
      prompt: drafted.prompt,
      headline: drafted.headline || topic.split(/\s+/).slice(0, 5).join(' '),
      ideas: [],
    };
  }

  if (input.mode === 'custom') {
    const rawPrompt = String(input.prompt || '').trim();
    if (rawPrompt.length < 3) {
      throw new Error('Enter a thumbnail prompt (at least 3 characters).');
    }

    let meta: { headline?: string; accent?: string } | null = null;
    try {
      meta = z
        .object({
          headline: z.string().trim().min(1).max(60),
          accent: z.string().optional().catch(undefined),
        })
        .parse(
          await geminiJson(
            'Based on this custom thumbnail prompt and brief, return JSON { "headline": "3-5 punchy viewer hook words", "accent": "#RRGGBB hex color" }. Context: ' +
              JSON.stringify({ prompt: rawPrompt, topic, title: input.brief.title, language: input.brief.language }).slice(0, 8000)
          )
        );
    } catch {
      meta = null;
    }

    let image = '';
    let source = '';
    let usedPrompt = rawPrompt;

    if (refImg) {
      const geminiImg = await generateGeminiImageWithRef({
        prompt: rawPrompt,
        aspectRatio: input.aspectRatio,
        referenceImage: refImg,
      });
      if (geminiImg) {
        image = geminiImg;
        source = 'Gemini Image · Reference + Prompt';
      } else {
        const blendedPrompt = await describeReferenceImageForFlux(rawPrompt, refImg);
        usedPrompt = blendedPrompt;
        const fluxImg = await generateFluxImage(
          `${blendedPrompt}. Clean ${input.aspectRatio} social thumbnail background, strictly no text, no letters, no watermarks.`,
          input.aspectRatio
        ).catch(() => '');
        if (fluxImg) {
          image = fluxImg;
          source = 'FLUX · Vision-Guided Reference + Prompt';
        } else {
          image = input.referenceImage!;
          source = 'Uploaded Reference Image';
        }
      }
    } else {
      const fluxPrompt = `${rawPrompt}. High-contrast ${input.aspectRatio} social media thumbnail composition, clean negative space for headline, no accidental garbled text, no watermarks.`;
      usedPrompt = fluxPrompt;
      const fluxImg = await generateFluxImage(fluxPrompt, input.aspectRatio).catch(() => '');
      if (fluxImg) {
        image = fluxImg;
        source = 'FLUX · Custom Prompt';
      } else {
        const geminiImg = await generateGeminiImageWithRef({
          prompt: rawPrompt,
          aspectRatio: input.aspectRatio,
        });
        if (geminiImg) {
          image = geminiImg;
          source = 'Gemini Image · Custom Prompt';
        } else {
          source = 'Template fallback · Custom Prompt';
        }
      }
    }

    return {
      ideas: [
        {
          i: 0,
          headline: meta?.headline || topic.split(/\s+/).slice(0, 5).join(' '),
          accent: meta?.accent,
          composition: 'studio' as const,
          prompt: usedPrompt,
          image,
          source,
          ratio: input.aspectRatio,
        },
      ],
    };
  }

  // 'concepts' mode: 3 variations grounded in exact Final Script items/scenes
  const briefContext = JSON.stringify({
    ...input.brief,
    script: finalScript,
    customGuidance: input.prompt || '',
    brand: ctx.brand,
    nicheBrief: input.brief.nicheBrief || ctx.nicheBrief,
  }).slice(0, 35000);

  let concepts: Array<{ headline: string; prompt: string; accent?: string }> | null = null;
  try {
    concepts = z
      .object({
        ideas: z
          .array(
            z.object({
              headline: z.string().trim().min(1).max(60),
              prompt: z.string().min(12),
              accent: z.string().optional().catch(undefined),
            })
          )
          .length(3),
      })
      .parse(
        await geminiJson(
          `Read the Final Script and brief carefully. Identify the specific items, objects, tools, numbers, comparisons, people, or scenes explicitly mentioned inside the Final Script — build the thumbnail visuals around THOSE EXACT things from the script (not generic stock concepts). Return JSON { "ideas": [{ "headline": string, "prompt": string, "accent": "#RRGGBB" }] } with exactly 3 distinct concepts (Bold, Cinematic, Editorial). Each headline must be 3-5 punchy words. Each prompt must describe concrete visual subjects/props from the script, lighting, and negative space (strictly no text/words/letters in the generated image). If customGuidance is provided, weave it in too. Context: ` +
            briefContext
        )
      ).ideas;
  } catch {
    concepts = null;
  }

  let refDescription = '';
  if (refImg) {
    refDescription = await describeReferenceImageForFlux(
      input.prompt?.trim() || topic,
      refImg
    );
  }

  const ideas = await Promise.all(
    [0, 1, 2].map(async (i) => {
      const headline =
        concepts?.[i]?.headline ||
        [
          `${topic} Explained`,
          `Inside ${topic}`,
          `Master ${topic}`,
        ][i]
          .split(/\s+/)
          .slice(0, 5)
          .join(' ');
      const prompt = [
        THUMB_STYLES[i],
        refDescription ? `Reference visual context: ${refDescription}` : '',
        input.prompt?.trim() ? `User direction: ${input.prompt.trim()}` : '',
        concepts?.[i]?.prompt || `Striking visual representing ${topic}`,
        'Strictly no text, no words, no letters, no logos, no watermarks.',
      ]
        .filter(Boolean)
        .join('. ');

      let image = '';
      if (i === 0 && refImg) {
        image =
          (await generateGeminiImageWithRef({
            prompt,
            aspectRatio: input.aspectRatio,
            referenceImage: refImg,
          })) || '';
      }
      if (!image) {
        image = await generateFluxImage(prompt, input.aspectRatio).catch(() => '');
      }
      if (!image && refImg) {
        image = input.referenceImage!;
      }

      return {
        i,
        headline,
        accent: concepts?.[i]?.accent,
        composition: 'studio' as const,
        prompt,
        image,
        source:
          (image ? (refImg ? 'FLUX + Reference' : 'FLUX') : 'Template fallback') +
          (concepts ? ' · Gemini' : ' · brief'),
        ratio: input.aspectRatio,
      };
    })
  );

  return {
    ideas,
    suggestedPrompt: concepts?.[0]?.prompt || '',
  };
}
