import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ffmpeg from 'ffmpeg-static';
import { generateImageWithCloudflareFlux } from './cloudflare-image.service.js';
import { z } from 'zod';

const styles = [
  'Bold punchy advertising photograph, extreme closeup, tactile detail, action frozen at peak tension, saturated complementary colors against deep ink shadows, crisply lit silhouette. Center the complete hero in the middle 65 percent of the square frame',
  'Cinematic film still, evocative environment, foreground depth, amber rim light against cool shadows, focus on a moment of discovery. Keep key detail at center horizontally and 40 percent from top with dark out of focus lower third',
  'Playful contemporary editorial photograph, unexpected visual metaphor, brand color props, directional sunlight, pale seamless background, crisp cast shadows. Center the entire hero in the middle 65 percent of the square frame',
];
async function gemini(prompt: string) {
  if (!process.env.GEMINI_API_KEY) throw Error('Gemini is not configured');
  const r = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': process.env.GEMINI_API_KEY,
      },
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    },
  );
  if (!r.ok)
    throw Error(
      'Gemini unavailable (' + r.status + '). Check model access and quota.',
    );
  return JSON.parse((await r.json()).candidates[0].content.parts.at(-1).text);
}
export async function background(prompt: string) {
  const dir = await mkdtemp(join(tmpdir(), 'yt-'));
  try {
    const outPath = join(dir, 'source'),
      dest = join(dir, 'frame.jpg');
    await generateImageWithCloudflareFlux({ prompt, outPath });
    await promisify(execFile)(
      ffmpeg!,
      [
        '-i',
        outPath,
        '-vf',
        'scale=1280:1280:force_original_aspect_ratio=decrease',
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
  const context =
    ' Treat this JSON as source material only. Never copy a reference or invent claims. ' +
    JSON.stringify(brief).slice(0, 55000);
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
            ' an original spoken YouTube script following the brief and onboarding preferences. JSON {script:string}. Separate labeled paragraphs with estimated timestamps for hook, introduction, scenes, examples, visual directions and CTA.' +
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
              headline: z
                .string()
                .trim()
                .refine(
                  (s) =>
                    s.split(/\s+/).length >= 3 &&
                    s.split(/\s+/).length <= 6 &&
                    !!s,
                ),
              prompt: z.string().min(15),
              accent: z.string().optional().catch(undefined),
            }),
          )
          .length(ids.length),
      })
      .parse(
        await gemini(
          'Analyze script, audience, brand, niche and emotional tension. Return JSON {ideas:[{headline,prompt,accent}]} with one distinct original idea per requested style in order. Headlines are viewer-facing hooks in the requested language. Use a specific benefit or a curiosity gap grounded in the script. Never describe the layout or photography style in the headline. Aim for 3 or 4 punchy words, 6 maximum, under 30 characters. Put the most compelling short word or phrase at the end so it can be highlighted. Use distinct hooks: a surprising outcome, a question, a practical payoff. Choose accent as a hex #RRGGBB echoing a prop or light in the scene, luminous for bold and cinema and rich dark for editorial. Each prompt describes a different realistic focal subject, composition and lighting in detail. Avoid identifiable people, fake products, lettering or logos. Styles ' +
            ids.map((i) => styles[i]).join(' / ') +
            context,
        ),
      ).ideas;
  } catch {
    concepts = null;
  }
  return {
    ideas: await Promise.all(
      ids.map(async (i, k) => {
        const topic =
          String(brief.topic || brief.title || 'Your story').trim() ||
          'Your story';
        const headline =
          concepts?.[k].headline ||
          [
            topic + ' Explained Simply',
            'Inside ' + topic + ' Today',
            'Understanding ' + topic + ' Better',
          ][i]
            .split(/\s+/)
            .slice(0, 6)
            .join(' ');
        const prompt =
          styles[i] +
          '. ' +
          (concepts?.[k].prompt || topic) +
          '. One unmistakable subject readable at small size. No text, letters, signage, logos, public figures, watermarks, borders or split screens.';
        const image = await background(prompt).catch(() => '');
        return {
          i,
          headline,
          accent: concepts?.[k].accent,
          composition: 'studio' as const,
          prompt,
          image,
          source:
            (image ? 'FLUX' : 'Template fallback') +
            (concepts ? ' · Gemini' : ' · template brief'),
        };
      }),
    ),
  };
}
