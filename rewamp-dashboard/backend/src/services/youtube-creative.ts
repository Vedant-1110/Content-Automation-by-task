import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ffmpeg from 'ffmpeg-static';
import { generateImageWithCloudflareFlux } from './cloudflare-image.service.js';
import { geminiJson as gemini } from '../utils/gemini.js';
import {
  analyzeSelectedReferences,
  buildReferenceGroundingInstruction,
} from './reference-analyzer.service.js';
import {
  assembleNicheBlueprintPrompt,
  detectNicheFromText,
} from './thumbnail-blueprints.js';
import { z } from 'zod';

const styles = [
  'Bold high-contrast YouTube thumbnail closeup photo, dramatic studio rim light, saturated focal subject, dark negative space for text',
  'Cinematic film still, warm amber rim light against cool shadows, intense focal emotion, dark clean upper/lower backdrop',
  'Clean editorial studio photograph, vivid visual contrast props, crisp directional sunlight, uncluttered negative space',
];

async function generateGeminiYouTubeImage(
  prompt: string,
  aspectRatio: '16:9' | '9:16'
): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || /^(fixture|mock|test)/i.test(apiKey)) return null;
  const targetDim = aspectRatio === '9:16' ? '1080:1920' : '1280:720';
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
                text: `Create a high-contrast ${aspectRatio} YouTube ${aspectRatio === '9:16' ? 'Short' : 'video'} cover photo: ${prompt}. Clean composition inside safe borders with negative space for headline text. Strictly no text, words, letters, or watermarks.`,
              }],
            }],
            generationConfig: {
              responseModalities: ['IMAGE'],
              imageConfig: { aspectRatio },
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
      const dir = await mkdtemp(join(tmpdir(), 'yt-gem-'));
      try {
        const src = join(dir, 'raw.img');
        const dest = join(dir, 'frame.jpg');
        await writeFile(src, Buffer.from(data, 'base64'));
        await promisify(execFile)(
          ffmpeg!,
          ['-i', src, '-vf', `scale=${targetDim}:force_original_aspect_ratio=increase,crop=${targetDim}`, '-frames:v', '1', '-q:v', '2', dest],
          { timeout: 20000 }
        );
        return 'data:image/jpeg;base64,' + (await readFile(dest)).toString('base64');
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    } catch {
      // Fall back to next model or FLUX
    }
  }
  return null;
}

export async function background(
  prompt: string,
  aspectRatio: '16:9' | '9:16' = '16:9'
) {
  const gemImg = await generateGeminiYouTubeImage(prompt, aspectRatio).catch(() => null);
  if (gemImg) return gemImg;

  const fluxDim = aspectRatio === '9:16' ? { w: 768, h: 1344 } : { w: 1280, h: 720 };
  const targetDim = aspectRatio === '9:16' ? '1080:1920' : '1280:720';
  const dir = await mkdtemp(join(tmpdir(), 'yt-'));
  try {
    const outPath = join(dir, 'source'),
      dest = join(dir, 'frame.jpg');
    await generateImageWithCloudflareFlux({
      prompt,
      outPath,
      width: fluxDim.w,
      height: fluxDim.h,
    });
    await promisify(execFile)(
      ffmpeg!,
      [
        '-i',
        outPath,
        '-vf',
        `scale=${targetDim}:force_original_aspect_ratio=increase,crop=${targetDim}`,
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
  const isShortScript =
    brief.short === true || brief.isShort === true || brief.aspectRatio === '9:16';
  const aspectRatio: '16:9' | '9:16' =
    brief.aspectRatio === '9:16' ? '9:16' : '16:9';

  const context =
    ' Treat this JSON as source material only. Never copy a reference dialogue verbatim or invent claims. ' +
    JSON.stringify(enrichedBrief).slice(0, 55000);
  if (action === 'SEO')
    return z
      .object({
        titles: z.array(z.string().min(1).max(100)).length(5),
        description: z.string(),
        tags: z.string(),
        hashtags: z.string(),
        chapters: z.string(),
        comment: z.string(),
      })
      .parse(
        await gemini(
          'Return JSON with titles (five distinct search-friendly titles under 100 characters), description, tags (comma separated), hashtags, chapters (estimated timestamps), comment (pinned suggestion), all other fields strings.' +
            context,
        ),
      );
  if (action !== 'art')
    return z
      .object({ script: z.string().min(1) })
      .parse(
        await gemini(
          action +
            ' an original spoken YouTube ' +
            (isShortScript ? 'Short' : 'video') +
            ' script.' +
            refInstruction +
            ' Sound like a real creator speaking on camera: open with an immediate 0-2 second visual + spoken hook line (zero generic intro filler), use crisp beat transitions with [VISUAL] and [ON-SCREEN] cues, and end cleanly. Follow the brief and creator voice/language without letting unrelated profile/onboarding fields override the selected viral reference topic. Return JSON {script:string}. Separate labeled paragraphs with estimated timestamps for [00:00] Hook, Setup/Introduction, Core Scenes & Beat Twist, Visual Directions, and CTA.' +
            context,
        ),
      );
  if (!brief.script) throw Error('Approve a script first.');
  const ids = index === undefined ? [0, 1, 2] : [index];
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
          'Analyze the script, selected referenceBreakdowns, audience, and emotional tension. Return JSON {ideas:[{headline,prompt,accent}]} with exactly ' +
            ids.length +
            ' distinct original thumbnail concept(s) for: ' +
            ids.map((i) => styles[i]).join(' / ') +
            '. Headlines are 3-5 punchy viewer-facing hook words in the requested language (under 32 chars). Choose accent as #RRGGBB. Each prompt MUST be concise (under 45 words) describing concrete visual subjects/props/expressions from the script & reference with clean negative space and NO text/letters/logos inside the photo. ' +
            context,
        ),
      ).ideas;
  } catch {
    concepts = null;
  }
  const niche = detectNicheFromText(
    `${String(brief.topic || '')} ${String(brief.script || '')} ${JSON.stringify(referenceBreakdowns)}`
  );
  return {
    ideas: await Promise.all(
      ids.map(async (i, k) => {
        const topic =
          String(brief.topic || brief.title || 'Your story').trim() ||
          'Your story';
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
          `dramatic high-contrast visual centerpiece representing ${topic}`;
        const prompt = assembleNicheBlueprintPrompt({
          niche,
          aspectRatio,
          variantIndex: i,
          subjectFocus: 'expressive creator showing unmistakable emotion matching the story',
          visualProof,
          accentColorName: concepts?.[k].accent,
        });
        const image = await background(prompt, aspectRatio).catch(() => '');
        return {
          i,
          headline,
          accent: concepts?.[k].accent,
          composition: 'studio' as const,
          prompt,
          image,
          ratio: aspectRatio,
          source:
            (image ? 'FLUX.2' : 'Template fallback') +
            (concepts ? ' · Gemini' : ' · template brief'),
        };
      }),
    ),
  };
}
