import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ffmpeg from 'ffmpeg-static';
import { generateImageWithCloudflareFlux } from './cloudflare-image.service.js';
import { z } from 'zod';

const styles = [
  'Bold punchy vertical social media cover photograph, extreme closeup, tactile detail, action frozen at peak tension, saturated complementary colors against deep ink shadows, crisply lit silhouette. Center the complete hero in the middle 60 percent of the frame',
  'Cinematic film still for Instagram Reel cover, evocative environment, foreground depth, amber rim light against cool shadows, focus on a moment of discovery. Keep key detail centered horizontally and 40 percent from top with dark out of focus lower third',
  'Playful contemporary editorial studio photograph, unexpected visual metaphor, brand color props, directional sunlight, pale seamless background, crisp cast shadows. Center the entire hero in the middle 60 percent of the frame',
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
  const dir = await mkdtemp(join(tmpdir(), 'ig-'));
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
    ' Treat this JSON as source material only. Never copy a reference verbatim or invent false claims. ' +
    JSON.stringify(brief).slice(0, 55000);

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
            ' an original spoken Instagram Reel / Video script synthesizing patterns from the 1-3 selected reference reels (if provided in refs) and following the creative brief, trainedKeywords, and onboarding preferences. JSON {script:string}. Separate labeled paragraphs with estimated timestamps for [00:00] Hook, Pattern Interrupt, Core Value/Story, Visual & On-Screen Text Directions, and Call to Action.' +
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
              headline: z
                .string()
                .trim()
                .refine(
                  (s) =>
                    s.split(/\s+/).length >= 2 &&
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
          'Analyze the Reel script, 1-3 selected reference reels, trainedPrompts/trainedKeywords, audience, brand, and emotional tension. Return JSON {ideas:[{headline,prompt,accent}]} with one distinct original Instagram cover concept per requested style in order. Headlines are viewer-facing hooks in the requested language (3-5 punchy words, 6 max, under 30 chars). Choose accent as a hex #RRGGBB. Each prompt describes a different realistic focal subject, composition and lighting in detail, honoring any customPrompt guidance if present. Avoid identifiable people, fake products, lettering or logos. Styles ' +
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
        const headline =
          concepts?.[k].headline ||
          [
            topic + ' Explained Simply',
            'Inside ' + topic + ' Today',
            'Master ' + topic + ' Fast',
          ][i]
            .split(/\s+/)
            .slice(0, 6)
            .join(' ');
        const prompt = [
          styles[i],
          customGuidance ? `User guidance: ${customGuidance}` : '',
          concepts?.[k].prompt || topic,
          'One unmistakable subject readable at mobile Reel grid size. No text, letters, signage, logos, public figures, watermarks, borders or split screens.',
        ]
          .filter(Boolean)
          .join('. ');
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
