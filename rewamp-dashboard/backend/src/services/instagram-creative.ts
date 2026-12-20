import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ffmpeg from 'ffmpeg-static';
import { generateImageWithCloudflareFlux } from './cloudflare-image.service.js';
import { z } from 'zod';
import { geminiJson as gemini } from '../utils/gemini.js';
import {
  analyzeSelectedReferences,
  buildReferenceGroundingInstruction,
} from './reference-analyzer.service.js';
import {
  assembleNicheBlueprintPrompt,
  detectNicheFromText,
} from './thumbnail-blueprints.js';

const styles = [
  'Bold high-contrast vertical Reel cover photo, closeup expressive subject centered inside 4:5 grid safe box, clean dark top space',
  'Warm cinematic film still, vivid amber rim lighting against deep background, centered hero inside 4:5 safe frame',
  'Clean editorial studio photograph, crisp directional light, uncluttered backdrop, hero centered inside 4:5 grid safe box',
];

async function generateGeminiReelImage(prompt: string): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  for (const model of ['gemini-2.5-flash-image', 'gemini-3.1-flash-image']) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          signal: AbortSignal.timeout(45000),
          body: JSON.stringify({
            contents: [{
              parts: [{
                text: `Create a high-contrast 9:16 Instagram Reel cover photo: ${prompt}. Keep the focal subject centered inside the 4:5 profile grid safe area with at least 12% clean margin from edges. Strictly no text, letters, logos, or watermarks.`,
              }],
            }],
            generationConfig: {
              responseModalities: ['IMAGE'],
              imageConfig: { aspectRatio: '9:16' },
            },
          }),
        }
      );
      if (!res.ok) continue;
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string } }> } }>;
      };
      const data = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData?.data;
      if (!data) continue;
      const dir = await mkdtemp(join(tmpdir(), 'ig-gem-'));
      try {
        const src = join(dir, 'raw.img');
        const dest = join(dir, 'frame.jpg');
        await writeFile(src, Buffer.from(data, 'base64'));
        await promisify(execFile)(
          ffmpeg!,
          ['-i', src, '-vf', 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920', '-frames:v', '1', '-q:v', '2', dest],
          { timeout: 20000 }
        );
        return 'data:image/jpeg;base64,' + (await readFile(dest)).toString('base64');
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    } catch {
      // fallback to next model or FLUX
    }
  }
  return null;
}

export async function background(prompt: string) {
  const gemImg = await generateGeminiReelImage(prompt);
  if (gemImg) return gemImg;

  const dir = await mkdtemp(join(tmpdir(), 'ig-'));
  try {
    const outPath = join(dir, 'source'),
      dest = join(dir, 'frame.jpg');
    await generateImageWithCloudflareFlux({
      prompt,
      outPath,
      width: 768,
      height: 1344,
    });
    await promisify(execFile)(
      ffmpeg!,
      [
        '-i',
        outPath,
        '-vf',
        'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920',
        '-frames:v',
        '1',
        '-q:v',
        '2',
        dest,
      ],
      { timeout: 20000 },
    );
    return (
      'data:image/jpeg;base64,' + (await readFile(dest)).toString('base64')
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function creative(
  action: string,
  brief: Record<string, unknown>,
  index?: number,
) {
  const referenceBreakdowns = await analyzeSelectedReferences(brief).catch(() => []);
  const refInstruction = buildReferenceGroundingInstruction(referenceBreakdowns);
  const enrichedBrief = referenceBreakdowns.length
    ? { ...brief, referenceBreakdowns }
    : brief;

  const context =
    ' Treat this JSON as source material only. Never copy a reference verbatim or invent false claims. ' +
    JSON.stringify(enrichedBrief).slice(0, 55000);

  if (action === 'suggest_reply') {
    return z
      .object({
        replies: z.array(z.string().min(1)).min(1).max(5),
      })
      .parse(
        await gemini(
          'Return JSON {replies: string[]} with 3 natural, concise, friendly Instagram comment reply options matching the brand voice for the viewer comment in this JSON.' +
            context,
        ),
      );
  }

  if (action === 'SEO') {
    return z
      .object({
        titles: z.array(z.string().min(1).max(100)).length(5),
        caption: z.string(),
        facebookCaption: z.string(),
        hashtags: z.string(),
        keywords: z.string(),
        altText: z.string(),
        firstComment: z.string(),
        audioTip: z.string(),
      })
      .parse(
        await gemini(
          'Return JSON with titles (five distinct scroll-stopping Reel cover/hook titles under 100 characters), caption (engaging Instagram Reel caption with hook, concise body, and CTA), facebookCaption (cross-post caption optimized for Facebook Page video/reel), hashtags (10-15 curated hashtags starting with #), keywords (comma-separated Instagram search engine & discoverability keywords, incorporating any trainedKeywords), altText (descriptive accessibility and search-indexing alt text), firstComment (suggested first comment to spark conversation), audioTip (brief music/audio pacing recommendation), all other fields strings.' +
            context,
        ),
      );
  }

  if (action !== 'art' && action !== 'custom_art') {
    return z
      .object({ script: z.string().min(1) })
      .parse(
        await gemini(
          action +
            ' an original spoken Instagram Reel / Video script synthesizing patterns from the 1-3 selected reference reels (if provided in refs).' +
            refInstruction +
            ' Sound like a real creator on camera: open immediately with a 0-2 second visual + spoken hook line (zero generic filler), keep spoken lines punchy with [ON-SCREEN TEXT] & [VISUAL] directions, and land a crisp payoff + CTA. Follow creative brief, trainedKeywords, and onboarding preferences only when consistent with the selected reference topic. JSON {script:string}. Separate labeled paragraphs with estimated timestamps for [00:00] Hook, Pattern Interrupt, Core Value/Story, Visual & On-Screen Text Directions, and Call to Action.' +
            context,
        ),
      );
  }

  const topic =
    String(brief.topic || brief.title || 'Your Reel').trim() || 'Your Reel';

  if (action === 'custom_art') {
    const rawCustomPrompt = String(brief.customPrompt || '').trim();
    if (rawCustomPrompt.length < 3) {
      throw Error('Paste or enter a thumbnail prompt (at least 3 characters).');
    }
    let meta: { headline?: string; accent?: string } | null = null;
    try {
      meta = z
        .object({
          headline: z.string().trim().min(1).max(60),
          accent: z.string().optional().catch(undefined),
        })
        .parse(
          await gemini(
            'Based on the custom thumbnail prompt and brief in this JSON, return JSON {headline, accent}. Headline should be a 3-5 word viewer-facing cover hook in the requested language. Accent is a hex #RRGGBB color.' +
              context,
          ),
        );
    } catch {
      meta = null;
    }

    const idx = index ?? 0;
    const headline =
      meta?.headline || topic.split(/\s+/).slice(0, 5).join(' ');
    const fullPrompt =
      rawCustomPrompt +
      '. Clean composition suitable for social media cover art, no accidental garbled text, watermarks, or borders.';
    const image = await background(fullPrompt).catch(() => '');
    return {
      ideas: [
        {
          i: idx,
          headline,
          accent: meta?.accent,
          composition: 'studio' as const,
          prompt: fullPrompt,
          image,
          source: image
            ? 'FLUX · Custom Prompt'
            : 'Template fallback · Custom Prompt',
        },
      ],
    };
  }

  if (!brief.script && !brief.customPrompt) {
    throw Error('Approve or upload a script first (or paste a custom prompt).');
  }

  const ids = index === undefined ? [0, 1, 2] : [index];
  const customGuidance = String(brief.customPrompt || '').trim();
  let concepts;
  try {
    concepts = z
      .object({
        ideas: z
          .array(
            z.object({
              headline: z.string().trim().min(1).max(60),
              prompt: z.string().min(12),
              accent: z.string().optional().catch(undefined),
            }),
          )
          .min(ids.length)
          .transform((arr) => arr.slice(0, ids.length)),
      })
      .parse(
        await gemini(
          'Analyze the Reel script, selected referenceBreakdowns, trainedPrompts/trainedKeywords, audience, and emotional tension. Return JSON {ideas:[{headline,prompt,accent}]} with exactly ' +
            ids.length +
            ' distinct original Instagram cover concept(s) for: ' +
            ids.map((i) => styles[i]).join(' / ') +
            '. Headlines are 3-5 punchy viewer-hook words in the requested language (under 30 chars). Choose accent as #RRGGBB. Each prompt MUST be concise (under 45 words) describing a concrete focal subject centered inside the 4:5 grid safe zone with clean dark top space, honoring customPrompt if present, with NO text or letters inside the photo. ' +
            context,
        ),
      ).ideas;
  } catch {
    concepts = null;
  }

  const niche = detectNicheFromText(
    `${topic} ${String(brief.script || '')} ${JSON.stringify(referenceBreakdowns)} ${customGuidance}`
  );
  return {
    ideas: await Promise.all(
      ids.map(async (i, k) => {
        const headline =
          concepts?.[k].headline ||
          [
            topic + ' Explained',
            'Inside ' + topic,
            'Watch ' + topic,
          ][i]
            .split(/\s+/)
            .slice(0, 6)
            .join(' ');
        const visualProof =
          concepts?.[k].prompt?.slice(0, 180) ||
          `dramatic 3D symbolic centerpiece representing ${topic}`;
        const prompt = assembleNicheBlueprintPrompt({
          niche,
          aspectRatio: '9:16',
          variantIndex: i,
          subjectFocus: 'expressive creator close-up showing intense emotion matching the story',
          visualProof,
          accentColorName: concepts?.[k].accent,
          userCustomNote: customGuidance ? customGuidance.slice(0, 160) : undefined,
        });
        const image = await background(prompt).catch(() => '');
        return {
          i,
          headline,
          accent: concepts?.[k].accent,
          composition: 'studio' as const,
          prompt,
          image,
          source:
            (image ? 'FLUX.2' : 'Template fallback') +
            (concepts ? ' · Gemini' : ' · template brief'),
        };
      }),
    ),
  };
}
