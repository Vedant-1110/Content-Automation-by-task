import { z } from 'zod';
import { geminiJson } from '../utils/gemini.js';

export type ThumbnailNicheId =
  | 'entertainment'
  | 'finance'
  | 'tech'
  | 'fitness'
  | 'education'
  | 'business'
  | 'lifestyle'
  | 'motivation';

export interface NicheBlueprint {
  id: ThumbnailNicheId;
  styleName: string;
  defaultAccentColor: string;
  defaultAccentHex: string;
  keywords: RegExp;
  template: string;
}

export const THUMBNAIL_NICHE_BLUEPRINTS: Record<ThumbnailNicheId, NicheBlueprint> = {
  finance: {
    id: 'finance',
    styleName: 'Modern Fintech Wealth Editorial',
    defaultAccentColor: 'emerald green and electric cyan',
    defaultAccentHex: '#00FF66',
    keywords: /\b(finance|fintech|stock|share\s*market|sip|mutual\s*fund|crore|lakh|ppp|currency|rupee|dollar|bank|credit|tax|invest|wealth|money|rich|income|loan|emi|crypto|bitcoin|trading)\b/i,
    template:
      'Modern fintech editorial thumbnail design, [FORMAT & RATIO]. [SUBJECT PLACEMENT], a sharp, ultra-detailed studio portrait of a confident young creator in a minimalist dark charcoal blazer over a black crewneck t-shirt, looking toward the graphic with an intrigued, knowing expression, illuminated by crisp studio key lighting and a vibrant [ACCENT COLOR] rim light separating the subject from the backdrop. In the foreground, a sleek, floating 3D glassmorphic visual centerpiece showing [VISUAL PROOF], framed with subtle metallic accents and a sharp directional arrow. [NEGATIVE SPACE], intentionally kept clean, dark, and uncluttered for bold headline typography. The background is a softly blurred, dark obsidian-navy modern architectural office with subtle volumetric bokeh, faint financial grid textures, and a subtle split-contrast lighting shift from cool muted slate to [ACCENT COLOR] glow. Shot on 85mm lens, f/1.8 shallow depth of field, ultra-sharp foreground, high-contrast commercial color grading, 8k resolution, optimized for mobile readability, no gibberish text, no clutter',
  },
  entertainment: {
    id: 'entertainment',
    styleName: 'Viral Entertainment & Story Drama',
    defaultAccentColor: 'electric amber gold and crimson red',
    defaultAccentHex: '#FFE600',
    keywords: /\b(comedy|funny|laugh|roast|prank|skit|drama|story|shinchan|tmkoc|jethalal|iyer|cartoon|anime|movie|episode|reaction|parody|scene|act|horror|ghost|thriller|emotional)\b/i,
    template:
      'High-impact viral entertainment & storytelling thumbnail design, [FORMAT & RATIO]. [SUBJECT PLACEMENT], a sharp, ultra-detailed expressive close-up visual featuring [SUBJECT FOCUS], illuminated by dramatic cinema key lighting and a vibrant [ACCENT COLOR] rim light separating the subject from the backdrop. In the foreground, a sleek, dramatic focal prop or contrasting scene element showing [VISUAL PROOF], framed with dynamic cinematic depth. [NEGATIVE SPACE], intentionally kept clean, dark, and uncluttered for bold headline typography. The background is a softly blurred, moody atmospheric stage or stylized cinematic scene with volumetric bokeh, rich shadow contrast, and a split-contrast lighting shift from deep indigo-violet to [ACCENT COLOR] glow. Shot on 50mm lens, f/1.4 shallow depth of field, ultra-sharp foreground, high-contrast commercial color grading, 8k resolution, optimized for mobile readability, no gibberish text, no clutter',
  },
  tech: {
    id: 'tech',
    styleName: 'Futuristic Tech & AI Review',
    defaultAccentColor: 'neon cyber blue and electric violet',
    defaultAccentHex: '#00F0FF',
    keywords: /\b(ai|artificial\s*intelligence|gpt|chatgpt|gemini|iphone|samsung|android|tech|software|app|laptop|gadget|coding|robot|automation|cyber|gpu|chip|algorithm|smartphone)\b/i,
    template:
      'Futuristic tech editorial thumbnail design, [FORMAT & RATIO]. [SUBJECT PLACEMENT], a sharp, ultra-detailed studio portrait of an expressive tech creator wearing a sleek matte-black minimalist jacket, pointing intently at the graphic with an amazed expression, illuminated by crisp studio lighting and a vibrant [ACCENT COLOR] rim light separating the subject from the backdrop. In the foreground, a floating holographic 3D interface visual centerpiece showing [VISUAL PROOF], framed with sleek glass edges and glowing particle accents. [NEGATIVE SPACE], intentionally kept clean, dark, and uncluttered for bold headline typography. The background is a softly blurred, dark obsidian cyberpunk studio with volumetric bokeh, faint circuit grid textures, and a subtle split-contrast lighting shift from deep slate blue to [ACCENT COLOR] glow. Shot on 85mm lens, f/1.8 shallow depth of field, ultra-sharp foreground, high-contrast commercial color grading, 8k resolution, optimized for mobile readability, no gibberish text, no clutter',
  },
  fitness: {
    id: 'fitness',
    styleName: 'Elite Fitness & Transformation',
    defaultAccentColor: 'fiery ember orange and crimson',
    defaultAccentHex: '#FF4500',
    keywords: /\b(gym|workout|fitness|muscle|fat\s*loss|weight|diet|protein|cardio|abs|strength|training|marathon|athlete|running|yoga|health|calories)\b/i,
    template:
      'High-intensity elite fitness thumbnail design, [FORMAT & RATIO]. [SUBJECT PLACEMENT], a sharp, sweat-gleaming ultra-detailed studio portrait of an athletic creator in dark fitted sportswear showing intense focus and determination, illuminated by dramatic overhead gym key lighting and a vibrant [ACCENT COLOR] rim light separating the subject from the backdrop. In the foreground, a bold 3D sculptural visual centerpiece showing [VISUAL PROOF], framed with subtle metallic grit accents. [NEGATIVE SPACE], intentionally kept clean, dark, and uncluttered for bold headline typography. The background is a softly blurred, dark industrial gym with volumetric light beams, faint chalk dust particles, and a split-contrast lighting shift from deep charcoal to [ACCENT COLOR] glow. Shot on 85mm lens, f/1.8 shallow depth of field, ultra-sharp foreground, high-contrast commercial color grading, 8k resolution, optimized for mobile readability, no gibberish text, no clutter',
  },
  education: {
    id: 'education',
    styleName: 'Curiosity & Deep-Dive Education',
    defaultAccentColor: 'warm amber gold and cyan blue',
    defaultAccentHex: '#FFB800',
    keywords: /\b(facts|science|history|secret|mystery|study|exam|student|learn|brain|psychology|world|country|space|physics|explained|reason|why|how|india|law|evm)\b/i,
    template:
      'Cinematic educational curiosity thumbnail design, [FORMAT & RATIO]. [SUBJECT PLACEMENT], a sharp, ultra-detailed studio portrait of an engaging creator in smart dark casual attire with an intrigued mind-blown expression, illuminated by soft cinematic key lighting and a vibrant [ACCENT COLOR] rim light separating the subject from the backdrop. In the foreground, a striking 3D conceptual artifact centerpiece showing [VISUAL PROOF], framed with clean depth and sharp visual contrast. [NEGATIVE SPACE], intentionally kept clean, dark, and uncluttered for bold headline typography. The background is a softly blurred, dark obsidian-indigo observatory or modern library with volumetric bokeh, faint blueprint textures, and a split-contrast lighting shift from muted navy to [ACCENT COLOR] glow. Shot on 85mm lens, f/1.8 shallow depth of field, ultra-sharp foreground, high-contrast commercial color grading, 8k resolution, optimized for mobile readability, no gibberish text, no clutter',
  },
  business: {
    id: 'business',
    styleName: 'Startup & Entrepreneurship Editorial',
    defaultAccentColor: 'electric cobalt blue and warm gold',
    defaultAccentHex: '#38BDF8',
    keywords: /\b(business|startup|founder|entrepreneur|marketing|brand|sales|agency|client|saas|revenue|profit|company|strategy|career|fresher|job|interview|ceo|scale)\b/i,
    template:
      'High-stakes entrepreneurship editorial thumbnail design, [FORMAT & RATIO]. [SUBJECT PLACEMENT], a sharp, ultra-detailed studio portrait of a driven founder in a tailored dark jacket over a clean crewneck shirt with a confident, knowing expression, illuminated by crisp executive key lighting and a vibrant [ACCENT COLOR] rim light separating the subject from the backdrop. In the foreground, a sleek floating 3D glassmorphic visual centerpiece showing [VISUAL PROOF], framed with subtle metallic accents and an upward pointer. [NEGATIVE SPACE], intentionally kept clean, dark, and uncluttered for bold headline typography. The background is a softly blurred, high-rise modern dark architectural studio at twilight with soft city bokeh, subtle geometric grid lines, and a split-contrast lighting shift from cool slate to [ACCENT COLOR] glow. Shot on 85mm lens, f/1.8 shallow depth of field, ultra-sharp foreground, high-contrast commercial color grading, 8k resolution, optimized for mobile readability, no gibberish text, no clutter',
  },
  lifestyle: {
    id: 'lifestyle',
    styleName: 'Modern Lifestyle & Aesthetic Vlog',
    defaultAccentColor: 'warm sunset amber gold and coral',
    defaultAccentHex: '#F59E0B',
    keywords: /\b(travel|food|vlog|luxury|hotel|car|bike|daily|morning|routine|minimal|fashion|style|home|city|trip|vacation|coffee|couple)\b/i,
    template:
      'Cinematic modern lifestyle editorial thumbnail design, [FORMAT & RATIO]. [SUBJECT PLACEMENT], a sharp, ultra-detailed portrait of a stylish creator in modern dark minimalism with an authentic, captivating expression, illuminated by warm directional golden-hour key lighting and a subtle [ACCENT COLOR] rim light separating the subject from the backdrop. In the foreground, an inviting tactile 3D focal object or scene highlight showing [VISUAL PROOF], framed with effortless editorial depth. [NEGATIVE SPACE], intentionally kept clean, dark, and uncluttered for bold headline typography. The background is a softly blurred, moody luxury architectural space with warm atmospheric bokeh and a split-contrast lighting shift from deep bronze to [ACCENT COLOR] glow. Shot on 85mm lens, f/1.8 shallow depth of field, ultra-sharp foreground, high-contrast commercial color grading, 8k resolution, optimized for mobile readability, no gibberish text, no clutter',
  },
  motivation: {
    id: 'motivation',
    styleName: 'Deep Mindset & Comeback Motivation',
    defaultAccentColor: 'intense ember orange and crisp ice blue',
    defaultAccentHex: '#FF6B35',
    keywords: /\b(motivation|mindset|discipline|success|failure|hustle|lonely|respect|hard\s*work|never\s*give\s*up|lesson|truth|life|respect|pain|win|dream|sacrifice)\b/i,
    template:
      'Cinematic mindset & comeback thumbnail design, [FORMAT & RATIO]. [SUBJECT PLACEMENT], a sharp, ultra-detailed moody studio portrait of a resilient speaker in a heavy dark hoodie with raw emotional grit and fierce determination, illuminated by dramatic low-key lighting and a vibrant [ACCENT COLOR] rim light separating the subject from the backdrop. In the foreground, a powerful symbolic 3D visual centerpiece showing [VISUAL PROOF], framed with dramatic stark shadow contrast. [NEGATIVE SPACE], intentionally kept clean, dark, and uncluttered for bold headline typography. The background is a softly blurred, dark concrete hall with soft volumetric haze, cinematic bokeh, and a split-contrast lighting shift from deep obsidian black to [ACCENT COLOR] glow. Shot on 85mm lens, f/1.8 shallow depth of field, ultra-sharp foreground, high-contrast commercial color grading, 8k resolution, optimized for mobile readability, no gibberish text, no clutter',
  },
};

export interface CanvasSlotPlacement {
  formatAndRatio: string;
  subjectPlacement: string;
  negativeSpace: string;
}

export function getPlacementForSlot(
  aspectRatio: '16:9' | '9:16' | '1:1',
  variantIndex: number
): CanvasSlotPlacement {
  if (aspectRatio === '9:16') {
    const formatAndRatio =
      'vertical 9:16 short-form video cover (1080x1920), hero anchored cleanly inside Instagram 4:5 center profile-grid safe bounds';
    if (variantIndex === 1) {
      return {
        formatAndRatio,
        subjectPlacement:
          'Positioned cleanly in the upper-middle center zone (between 24% and 56% height)',
        negativeSpace:
          'Lower-middle safe third (from 58% to 78% height below the subject)',
      };
    }
    return {
      formatAndRatio,
      subjectPlacement:
        'Positioned cleanly in the lower-middle center zone (between 42% and 76% height inside the 4:5 safe frame)',
      negativeSpace:
        'Upper-middle safe area above the subject head (between 22% and 40% height)',
    };
  }

  if (aspectRatio === '1:1') {
    return {
      formatAndRatio: 'square 1:1 feed thumbnail (1080x1080)',
      subjectPlacement:
        variantIndex === 1
          ? 'Positioned cleanly in the upper half center'
          : 'Positioned cleanly in the lower-right center',
      negativeSpace:
        variantIndex === 1
          ? 'Lower third of the square frame'
          : 'Upper third of the frame',
    };
  }

  // 16:9 horizontal widescreen matching youtube/canvas.ts coordinates
  const formatAndRatio = 'widescreen 16:9 YouTube thumbnail (1280x720)';
  if (variantIndex === 1) {
    return {
      formatAndRatio,
      subjectPlacement: 'Framed sharply in the upper-center two-thirds of the wide shot',
      negativeSpace: 'Lower third band across the bottom 36% of the frame',
    };
  }
  if (variantIndex === 2) {
    return {
      formatAndRatio,
      subjectPlacement: 'Framed sharply on the left half of the widescreen canvas',
      negativeSpace: 'Right 46% of the frame',
    };
  }
  return {
    formatAndRatio,
    subjectPlacement: 'Framed sharply on the right half of the widescreen canvas',
    negativeSpace: 'Left 48% of the frame',
  };
}

export function detectNicheFromText(text: string): ThumbnailNicheId {
  let bestId: ThumbnailNicheId = 'entertainment';
  let bestHits = 0;

  for (const blueprint of Object.values(THUMBNAIL_NICHE_BLUEPRINTS)) {
    const matches = text.match(new RegExp(blueprint.keywords.source, 'gi'));
    const hits = matches ? matches.length : 0;
    if (hits > bestHits) {
      bestHits = hits;
      bestId = blueprint.id;
    }
  }
  return bestHits > 0 ? bestId : 'education';
}

const structuredPlanSchema = z.object({
  niche: z.enum([
    'entertainment',
    'finance',
    'tech',
    'fitness',
    'education',
    'business',
    'lifestyle',
    'motivation',
  ]),
  accentColorName: z.string().min(3),
  accentHex: z.string().optional().catch(undefined),
  concepts: z
    .array(
      z.object({
        headline: z.string().trim().min(1).max(60),
        subjectFocus: z.string().min(5),
        visualProof: z.string().min(5),
        compactPrompt: z.string().min(10).optional(),
      })
    )
    .min(1)
    .max(3),
});

export function assembleNicheBlueprintPrompt(params: {
  niche: ThumbnailNicheId;
  aspectRatio: '16:9' | '9:16' | '1:1';
  variantIndex: number;
  subjectFocus: string;
  visualProof: string;
  accentColorName?: string;
  userCustomNote?: string;
  creatorLayoutHint?: string;
}): string {
  const bp = THUMBNAIL_NICHE_BLUEPRINTS[params.niche] || THUMBNAIL_NICHE_BLUEPRINTS.education;
  const placement = getPlacementForSlot(params.aspectRatio, params.variantIndex);
  const cleanSegment = (s: string) => s.trim().replace(/[.。,]+$/, '');
  const accent = cleanSegment(params.accentColorName || bp.defaultAccentColor)
    .replace(/^vibrant\s+/i, '')
    .replace(/\s+(?:rim\s+)?lights?$/i, '')
    .replace(/\s+glow$/i, '');

  let filled = bp.template
    .replaceAll('[FORMAT & RATIO]', placement.formatAndRatio)
    .replaceAll('[SUBJECT PLACEMENT]', placement.subjectPlacement)
    .replaceAll('[SUBJECT FOCUS]', cleanSegment(params.subjectFocus))
    .replaceAll('[VISUAL PROOF]', cleanSegment(params.visualProof))
    .replaceAll('[ACCENT COLOR]', accent)
    .replaceAll('[NEGATIVE SPACE]', placement.negativeSpace);

  if (params.creatorLayoutHint?.trim()) {
    filled = `${filled}. Reference composition & style guidance: ${params.creatorLayoutHint.trim()}`;
  }
  if (params.userCustomNote?.trim()) {
    filled = `${filled}. Creator custom detail: ${params.userCustomNote.trim()}`;
  }
  return filled;
}

export async function generateNicheThumbnailPlan(params: {
  topic: string;
  script: string;
  refsText: string;
  userCustomNote?: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  variantCount: number;
  hasUserFacePhoto: boolean;
  creatorLayoutHint?: string;
}): Promise<{
  niche: ThumbnailNicheId;
  styleName: string;
  accentHex?: string;
  ideas: Array<{
    headline: string;
    prompt: string;
    compactPrompt: string;
    accent?: string;
  }>;
}> {
  const heuristicNiche = detectNicheFromText(
    `${params.topic} ${params.script} ${params.refsText} ${params.userCustomNote || ''}`
  );

  try {
    const raw = await geminiJson(
      `Analyze the creator's script, topic, selected video/reel references, and optional guidance to select the SINGLE best matching niche from [entertainment, finance, tech, fitness, education, business, lifestyle, motivation].
Then design ${params.variantCount} distinct, ultra-specific thumbnail scene variable sets matching the exact story beats, items, numbers, characters, or emotion in the script/references.
${params.hasUserFacePhoto ? 'IMPORTANT: The creator uploaded their OWN face photo — describe [subjectFocus] featuring the creator/person from that photo matching the scene mood.' : ''}
Rules:
- "headline": 2-4 punchy viewer hook words matching the script language/style (no full sentences).
- "visualProof": concrete, tangible visual centerpiece for the foreground (e.g. "two glowing golden bars vs a trembling wooden hand-cart", "a glassmorphic ₹1 Crore compound growth chart with a glowing arrow", "split expression contrasting false accusation and secret toy box") — NEVER generic clip-art or text paragraphs.
- "subjectFocus": exact person/character expression, wardrobe, pose, or emotional reaction fitting that niche (e.g. if animation/storytelling drama like Shinchan, describe expressive stylized emotional close-up or relatable Hindi creator reaction; if finance, describe studio creator in dark blazer).
- "compactPrompt": concise <=35-word pure visual version (no text in image) for fast fallback diffusion models.

Return ONLY valid JSON matching this exact schema:
{
  "niche": "entertainment|finance|tech|fitness|education|business|lifestyle|motivation",
  "accentColorName": "descriptive 2-4 word neon/rim light color name without the word vibrant",
  "accentHex": "#RRGGBB",
  "concepts": [
    {
      "headline": "2-4 punchy words",
      "subjectFocus": "...",
      "visualProof": "...",
      "compactPrompt": "..."
    }
  ]
}

Context JSON: ` +
        JSON.stringify({
          topic: params.topic,
          script: params.script.slice(0, 3500),
          refs: params.refsText.slice(0, 1500),
          userNote: params.userCustomNote || '',
          suggestedHeuristicNiche: heuristicNiche,
        })
    );

    const legacyMock = z
      .object({
        prompt: z.string().min(10),
        headline: z.string().trim().min(1).max(60).optional(),
      })
      .safeParse(raw);
    if (legacyMock.success && (!raw || typeof raw !== 'object' || !('concepts' in raw))) {
      const bp = THUMBNAIL_NICHE_BLUEPRINTS[heuristicNiche];
      return {
        niche: heuristicNiche,
        styleName: bp.styleName,
        accentHex: bp.defaultAccentHex,
        ideas: Array.from({ length: params.variantCount }, () => ({
          headline:
            legacyMock.data.headline ||
            (params.topic || 'Your Story').split(/\s+/).slice(0, 4).join(' '),
          accent: bp.defaultAccentHex,
          prompt: legacyMock.data.prompt,
          compactPrompt: legacyMock.data.prompt,
        })),
      };
    }

    const parsed = structuredPlanSchema.parse(raw);
    const bp = THUMBNAIL_NICHE_BLUEPRINTS[parsed.niche];
    const items = parsed.concepts.slice(0, params.variantCount);
    while (items.length < params.variantCount) {
      items.push(items[items.length - 1]);
    }

    return {
      niche: parsed.niche,
      styleName: bp.styleName,
      accentHex: parsed.accentHex || bp.defaultAccentHex,
      ideas: items.map((c, idx) => ({
        headline: c.headline,
        accent: parsed.accentHex || bp.defaultAccentHex,
        prompt: assembleNicheBlueprintPrompt({
          niche: parsed.niche,
          aspectRatio: params.aspectRatio,
          variantIndex: idx,
          subjectFocus: c.subjectFocus,
          visualProof: c.visualProof,
          accentColorName: parsed.accentColorName,
          userCustomNote: params.userCustomNote,
          creatorLayoutHint: params.creatorLayoutHint,
        }),
        compactPrompt:
          c.compactPrompt ||
          `${c.subjectFocus}, ${c.visualProof}, dramatic ${parsed.accentColorName} rim light, dark uncluttered negative space, 85mm shallow depth of field, no text`,
      })),
    };
  } catch {
    const bp = THUMBNAIL_NICHE_BLUEPRINTS[heuristicNiche];
    const cleanTopic = (params.topic || 'The Untold Truth').split(/[|#]/)[0].trim() || 'The Untold Truth';
    const fallbackHeadline = cleanTopic.split(/\s+/).slice(0, 4).join(' ');
    return {
      niche: heuristicNiche,
      styleName: bp.styleName,
      accentHex: bp.defaultAccentHex,
      ideas: Array.from({ length: params.variantCount }, (_, idx) => ({
        headline: fallbackHeadline,
        accent: bp.defaultAccentHex,
        prompt: assembleNicheBlueprintPrompt({
          niche: heuristicNiche,
          aspectRatio: params.aspectRatio,
          variantIndex: idx,
          subjectFocus: 'an expressive creator showing intense curiosity and dramatic emotion',
          visualProof: `a dramatic 3D visual metaphor representing ${cleanTopic}`,
          userCustomNote: params.userCustomNote,
          creatorLayoutHint: params.creatorLayoutHint,
        }),
        compactPrompt: `${cleanTopic}, dramatic ${bp.defaultAccentColor} rim lighting, studio portrait + symbolic visual centerpiece, clean dark negative space, no text`,
      })),
    };
  }
}
