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

export interface HeadlineRecommendation {
  primary: string;
  alternative?: string;
  alternatives?: string[];
  headlineOptions?: string[];
  placement: string;
  contrastStyle: string;
}

export const THUMBNAIL_NICHE_BLUEPRINTS: Record<ThumbnailNicheId, NicheBlueprint> = {
  finance: {
    id: 'finance',
    styleName: 'Editorial Financial Photography',
    defaultAccentColor: 'forest green and warm brass',
    defaultAccentHex: '#15803D',
    keywords: /\b(finance|fintech|stock|share\s*market|sip|mutual\s*fund|crore|lakh|ppp|currency|rupee|dollar|bank|credit|tax|invest|wealth|money|rich|income|loan|emi|crypto|bitcoin|trading|pce|gdp|inflation|gold|silver)\b/i,
    template:
      'Authentic editorial photograph, [FORMAT & RATIO]. [SUBJECT PLACEMENT], [SUBJECT FOCUS] in a real modern office or broadcast desk with natural daylight and crisp softbox key lighting, grounded skin texture and realistic proportions. [VISUAL PROOF] placed cleanly as physical objects or credible editorial visuals in the midground. [NEGATIVE SPACE], kept clean and uncluttered for bold headline typography. Natural shallow depth of field, true-to-life color grading, mobile-readable composition, no gibberish text',
  },
  entertainment: {
    id: 'entertainment',
    styleName: 'Candid Story & Reaction Photography',
    defaultAccentColor: 'warm amber and deep crimson',
    defaultAccentHex: '#D97706',
    keywords: /\b(comedy|funny|laugh|roast|prank|skit|drama|story|cartoon|anime|movie|episode|reaction|parody|scene|act|horror|ghost|thriller|emotional|romantic)\b/i,
    template:
      'Authentic narrative lifestyle photograph, [FORMAT & RATIO]. [SUBJECT PLACEMENT], [SUBJECT FOCUS] captured mid-moment in a believable real-world location with natural directional lighting, realistic facial expression, and natural clothing texture. [VISUAL PROOF] supporting the story naturally in frame. [NEGATIVE SPACE], uncluttered for crisp headline placement. Realistic camera depth of field, balanced color grading, mobile-friendly framing, no gibberish text',
  },
  tech: {
    id: 'tech',
    styleName: 'Practical Tech Documentary Photography',
    defaultAccentColor: 'slate blue and crisp white',
    defaultAccentHex: '#2563EB',
    keywords: /\b(ai|artificial\s*intelligence|gpt|chatgpt|gemini|iphone|samsung|android|tech|software|app|laptop|gadget|coding|robot|automation|cyber|gpu|chip|algorithm|smartphone)\b/i,
    template:
      'Authentic tech documentary photograph, [FORMAT & RATIO]. [SUBJECT PLACEMENT], [SUBJECT FOCUS] interacting naturally with real hardware in a bright, practical workspace with soft window light and clean desk details. [VISUAL PROOF] clearly visible in focus without artificial screen glow. [NEGATIVE SPACE], open clean wall or desk area for headline readability. Natural lens depth, accurate skin and material textures, no gibberish text',
  },
  fitness: {
    id: 'fitness',
    styleName: 'Authentic Athletic Photography',
    defaultAccentColor: 'warm terracotta and charcoal',
    defaultAccentHex: '#EA580C',
    keywords: /\b(gym|workout|fitness|muscle|fat\s*loss|weight|diet|protein|cardio|abs|strength|training|marathon|athlete|running|yoga|health|calories)\b/i,
    template:
      'Candid sports photography, [FORMAT & RATIO]. [SUBJECT PLACEMENT], [SUBJECT FOCUS] in a genuine training environment under natural gym or outdoor daylight, authentic skin pores, natural sweat sheen, and realistic athletic posture. [VISUAL PROOF] grounded cleanly in the scene. [NEGATIVE SPACE], open uncluttered backdrop for bold text. Crisp shutter clarity, natural color tones, no gibberish text',
  },
  education: {
    id: 'education',
    styleName: 'Documentary Explainer Photography',
    defaultAccentColor: 'warm ochre and navy slate',
    defaultAccentHex: '#0F172A',
    keywords: /\b(facts|science|history|secret|mystery|study|exam|student|learn|brain|psychology|mental|depression|anxiety|world|country|space|physics|explained|reason|why|how|india|law)\b/i,
    template:
      'Authentic documentary portrait photograph, [FORMAT & RATIO]. [SUBJECT PLACEMENT], [SUBJECT FOCUS] in a relatable everyday environment (home study, library, or natural indoor setting) with soft window light, genuine thoughtful expression, and natural skin texture. [VISUAL PROOF] clearly integrated as real physical props or scene context. [NEGATIVE SPACE], clean calm background area for mobile-readable typography. True-to-life depth of field, no gibberish text',
  },
  business: {
    id: 'business',
    styleName: 'Executive Editorial Photography',
    defaultAccentColor: 'deep navy and warm sand',
    defaultAccentHex: '#1E3A8A',
    keywords: /\b(business|startup|founder|entrepreneur|marketing|brand|sales|agency|client|saas|revenue|profit|company|strategy|career|fresher|job|interview|ceo|scale)\b/i,
    template:
      'Editorial business portrait photograph, [FORMAT & RATIO]. [SUBJECT PLACEMENT], [SUBJECT FOCUS] in an authentic sunlit workspace or meeting room, natural candid posture, grounded wardrobe, and credible expression. [VISUAL PROOF] placed cleanly on the desk or background context. [NEGATIVE SPACE], uncluttered architectural wall space for crisp headline contrast. Natural shallow depth of field, accurate tones, no gibberish text',
  },
  lifestyle: {
    id: 'lifestyle',
    styleName: 'Natural Lifestyle Photography',
    defaultAccentColor: 'warm daylight gold and sage',
    defaultAccentHex: '#D97706',
    keywords: /\b(travel|food|vlog|luxury|hotel|car|bike|daily|morning|routine|minimal|fashion|style|home|city|trip|vacation|coffee|couple)\b/i,
    template:
      'Candid lifestyle photograph, [FORMAT & RATIO]. [SUBJECT PLACEMENT], [SUBJECT FOCUS] in an authentic real-world home, street, or travel setting bathed in natural morning or golden-hour daylight, relaxed believable expression and textures. [VISUAL PROOF] integrated seamlessly as a real part of the scene. [NEGATIVE SPACE], clean open area for readable headline placement. Natural film-like color grading, no gibberish text',
  },
  motivation: {
    id: 'motivation',
    styleName: 'Human Documentary Portrait',
    defaultAccentColor: 'warm amber and slate gray',
    defaultAccentHex: '#B45309',
    keywords: /\b(motivation|mindset|discipline|success|failure|hustle|lonely|respect|hard\s*work|never\s*give\s*up|lesson|truth|life|pain|win|dream|sacrifice)\b/i,
    template:
      'Intimate documentary photograph, [FORMAT & RATIO]. [SUBJECT PLACEMENT], [SUBJECT FOCUS] in a quiet, believable real-world setting with honest emotion, natural lighting contrast, and unretouched skin detail. [VISUAL PROOF] captured subtly in the environment. [NEGATIVE SPACE], calm shadowy or sunlit negative space for clear typography. Natural depth of field, grounded tones, no gibberish text',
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
      'vertical 9:16 short-form video cover (1080x1920), main subject anchored inside Instagram 4:5 center profile-grid safe bounds';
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

  const formatAndRatio = 'widescreen 16:9 thumbnail';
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

const BANNED_ARTIFICIAL_TERMS: RegExp[] = [
  /\b8k\b/gi,
  /\b4k\b/gi,
  /\bmasterpiece\b/gi,
  /\bultra[- ]detailed\b/gi,
  /\bhyper[- ]?realistic\b/gi,
  /\bglassmorphic\b/gi,
  /\bholographic\b/gi,
  /\bhologram(?:s)?\b/gi,
  /\bneon\s+rim\s+light(?:s|ing)?\b/gi,
  /\bcyberpunk\b/gi,
  /\bvolumetric\s+(?:haze|fog|bokeh|light\s*beams?)\b/gi,
  /\bglowing\s+(?:particles?|brain|rim)\b/gi,
  /\bsplit[- ]face\b/gi,
];

function stripArtificialCliches(prompt: string): string {
  let cleaned = prompt;
  for (const rx of BANNED_ARTIFICIAL_TERMS) {
    cleaned = cleaned.replace(rx, '');
  }
  return cleaned
    .replace(/\b(a|an),\s+/gi, '$1 ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.])/g, '$1')
    .replace(/,{2,}/g, ',')
    .trim();
}

function jaccardSimilarity(a: string, b: string): number {
  const stop = new Set(['the', 'and', 'with', 'for', 'from', 'that', 'this', 'into', 'natural', 'photo', 'photograph', 'thumbnail', 'lighting', 'clean', 'frame']);
  const toSet = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => w.length >= 4 && !stop.has(w))
    );
  const sa = toSet(a);
  const sb = toSet(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter += 1;
  return inter / (sa.size + sb.size - inter);
}

const THUMBNAIL_PLAN_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    niche: { type: 'STRING' },
    conceptAnalysis: {
      type: 'OBJECT',
      properties: {
        centralMessage: { type: 'STRING' },
        openingHook: { type: 'STRING' },
        strongestVisualMoment: { type: 'STRING' },
        dominantEmotion: { type: 'STRING' },
        nicheApproach: { type: 'STRING' },
      },
    },
    headline: {
      type: 'OBJECT',
      properties: {
        primary: { type: 'STRING' },
        alternative: { type: 'STRING' },
        placement: { type: 'STRING' },
        contrastStyle: { type: 'STRING' },
      },
      required: ['primary'],
    },
    headlineOptions: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    accentHex: { type: 'STRING' },
    finalPrompt: { type: 'STRING' },
    compactPrompt: { type: 'STRING' },
  },
  required: ['headline', 'headlineOptions', 'finalPrompt'],
};

const LEGACY_STRUCTURED_SCHEMA = z.object({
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
  previousPrompt?: string;
  nicheName?: string;
  language?: string;
  tone?: string;
  targetAudience?: string;
  platform?: 'youtube' | 'instagram' | 'facebook';
  contentType?: string;
  dimensionsLabel?: string;
  safeZoneHint?: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  variantCount: number;
  hasUserFacePhoto: boolean;
  creatorLayoutHint?: string;
}): Promise<{
  niche: ThumbnailNicheId;
  styleName: string;
  accentHex?: string;
  headlineRecommendation?: HeadlineRecommendation;
  headlineOptions?: string[];
  ideas: Array<{
    headline: string;
    headlineOptions?: string[];
    prompt: string;
    compactPrompt: string;
    accent?: string;
  }>;
}> {
  const heuristicNiche = detectNicheFromText(
    `${params.nicheName || ''} ${params.topic} ${params.script} ${params.refsText} ${params.userCustomNote || ''}`
  );

  // Script-driven, photorealistic single-prompt path (used by Composer "Generate prompt from brief")
  if (params.variantCount === 1) {
    try {
      const faceRequirement = params.hasUserFacePhoto
        ? `ADD MY FACE IS ENABLED: Feature the creator's actual face from their attached reference photograph as the primary subject, preserving their recognizable facial features, natural skin tone, facial proportions, age, and authentic texture. Adapt their posture, wardrobe, and believable facial expression directly to the script.`
        : `ADD MY FACE IS DISABLED: Choose the strongest visual subject for this script—either a relatable human subject matching the scene OR a compelling object/environmental photograph if that communicates the script better than a generic portrait.`;

      const variationInstruction = params.previousPrompt?.trim()
        ? `REGENERATION / CREATIVE VARIATION: The user already has this prompt:\n"${params.previousPrompt.trim().slice(0, 600)}"\nGenerate a GENUINELY DIFFERENT visual concept for the SAME script (e.g., a different narrative moment, candid scene vs editorial portrait vs meaningful object composition, or a different perspective)—do NOT merely change lighting colors on the same scene.`
        : '';

      const promptRequest = `You are a veteran commercial editorial photographer and social-media thumbnail art director.
Analyze the COMPLETE script and creator context below, then craft ONE coherent, photorealistic thumbnail prompt directly inspired by the most visually compelling moment or central metaphor in the script.

CREATOR & SCRIPT CONTEXT:
${JSON.stringify({
  topic: params.topic,
  niche: params.nicheName || heuristicNiche,
  language: params.language || 'English',
  tone: params.tone || 'Natural',
  targetAudience: params.targetAudience || '',
  platform: params.platform || 'youtube',
  contentType: params.contentType || 'long_video',
  dimensions: params.dimensionsLabel || params.aspectRatio,
  aspectRatio: params.aspectRatio,
  safeZoneHint: params.safeZoneHint || '',
  script: params.script.slice(0, 6000),
  creatorGuidance: params.userCustomNote || '',
  referenceInsights: params.refsText.slice(0, 1200),
})}

STRICT PHOTOGRAPHY & CONCEPT RULES:
1. SCRIPT-DRIVEN CONCEPT: Identify the central message, opening hook, strongest visual moment, dominant emotion, and real objects/locations in the script (e.g., if a psychology script jokes about staying in bed, photograph a tired creator sitting on the edge of an unmade bed in morning window light; if a finance news script covers PCE, GDP, and gold, photograph an authentic financial presenter/desk with physical gold bars and a real broadcast chart). Never invent unrelated props.
2. AUTHENTIC PHOTOGRAPHY BY DEFAULT: Describe real-world environments, believable natural/studio lighting & shadows, natural skin pores/texture, authentic wardrobe, grounded proportions, and realistic camera framing.
3. FORBIDDEN ARTIFICIAL CLICHÉS (unless explicitly requested in creatorGuidance): NEVER use glowing holograms, floating 3D objects, glassmorphic UI cards, neon/purple-blue rim lights, excessive volumetric fog/smoke, glowing particles, dark split-face templates, luxury clichés, crying silhouettes, glowing brains, or "8k / masterpiece / ultra-detailed" buzzwords.
4. ${faceRequirement}
5. PLATFORM & SAFE ZONES: Frame specifically for ${params.platform || 'youtube'} (${params.contentType || 'long_video'}, ${params.dimensionsLabel || params.aspectRatio}, ${params.aspectRatio}). Leave clean, uncluttered negative space respecting: ${params.safeZoneHint || 'balanced focal subject and readable negative space'}.
6. 3 DISTINCT HEADLINE OPTIONS IN TARGET LANGUAGE: Generate "headlineOptions" containing 3 distinct, punchy, high-CTR headlines (strictly 2–6 words each) in the creator's target language (${params.language || 'English'} — use native ગુજરાતી script if Gujarati, हिन्दी script if Hindi, Roman Gujarati if Roman Gujarati, never English fallbacks when Gujarati/Hindi is chosen, and NEVER copy the long video title verbatim). Put the single strongest headline as "headline.primary" and "headlineOptions[0]", and provide distinct angles (e.g., curiosity gap, bold claim/number, emotional contrast) in positions 2 and 3. Keep "finalPrompt" focused on clean photography + uncluttered negative space with NO rendered gibberish text in the background photo.
7. ${variationInstruction || 'Ensure strong single-concept focal hierarchy and mobile readability.'}

In "finalPrompt", output ONLY the following 10 numbered sections in this exact order (using clear numbered headings, no introductory explanations or extra AI commentary, and writing "None required" when an optional visual element does not improve the thumbnail):
1. Background: Environment, scene, colors, atmosphere and depth of field.
2. Main Subject: Appearance, facial expression, clothing, positioning and relevant details (do not force the subject onto the right side in every thumbnail).
3. Text Hook: Catchy 2–4-word headline with exact text, placement and typography.
4. Visual Cues: Select 1–3 meaningful, script-specific visual cues (e.g., curved/directional arrows, focus rings/highlight circles, question/exclamation marks, checkmarks/crosses, magnifying glasses, warning symbols, connecting lines, number badges, or growth/trend indicators) that guide attention toward the main subject, headline, or key object. Describe each cue's appearance, size, color, placement, and purpose; avoid defaulting to "None required" (only omit if cues genuinely weaken the composition) and avoid covering the face/headline or using artificial neon clutter.
5. Supporting Graphics: Topic-relevant props, objects, icons or graphics (or "None required").
6. Foreground Elements: Objects and visual layers that improve composition (or "None required").
7. Lighting & Glows: Natural or cinematic lighting appropriate to the topic (avoid repetitive dark backgrounds, neon lighting, or holographic graphics).
8. Shadows & Outlines: Contrast, shadows and strokes for visual separation.
9. Negative Space: Uncluttered space for text and balanced composition.
10. Safe-Zone Margins: Correct placement of important elements for ${params.platform || 'youtube'} (${params.dimensionsLabel || params.aspectRatio}, ${params.aspectRatio}) to prevent cropping or obstruction.

Output JSON with "headline", "headlineOptions" (3 items), "conceptAnalysis", "finalPrompt", and "compactPrompt" (<=40 words for diffusion fallback).`;

      const raw = await geminiJson(promptRequest, {
        maxOutputTokens: 2048,
        timeoutMs: 45000,
        responseSchema: THUMBNAIL_PLAN_RESPONSE_SCHEMA,
      });

      const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
      const rawHeadline =
        obj.headline && typeof obj.headline === 'object'
          ? (obj.headline as Record<string, unknown>)
          : ({
              primary: typeof obj.headline === 'string' ? obj.headline : undefined,
            } as Record<string, unknown>);
      const rawOptions = Array.isArray(obj.headlineOptions)
        ? obj.headlineOptions.map((h) => String(h || '').trim()).filter(Boolean)
        : [];
      const fallbackPrimary = String(
        rawHeadline.primary ||
          rawOptions[0] ||
          (params.topic || 'Your Story').split(/\s+/).slice(0, 5).join(' ')
      ).trim();
      const altOne = String(rawHeadline.alternative || rawOptions[1] || '').trim();
      const combinedOptions = Array.from(
        new Set(
          [fallbackPrimary, altOne, ...rawOptions].map((s) => s.trim()).filter(Boolean)
        )
      ).slice(0, 3);
      while (combinedOptions.length < 3) {
        if (combinedOptions.length === 1) {
          const words = fallbackPrimary.split(/\s+/);
          combinedOptions.push(words.length > 2 ? words.slice(0, 3).join(' ') : `${fallbackPrimary}!`);
        } else {
          combinedOptions.push(`${params.nicheName || heuristicNiche}: ${fallbackPrimary.split(/\s+/).slice(0, 3).join(' ')}`.slice(0, 48));
        }
      }
      const primaryHeadline = combinedOptions[0] || fallbackPrimary;

      let finalPrompt = stripArtificialCliches(
        String(obj.finalPrompt || obj.prompt || '').trim()
      );
      if (finalPrompt.length < 30) {
        throw new Error('Empty photorealistic prompt');
      }

      // Deterministic quality check & bounded single refinement if needed
      const needsIdentityFix =
        params.hasUserFacePhoto && !/reference photo|facial identity|recognizable|creator's face/i.test(finalPrompt);
      const tooSimilarOnRegen =
        Boolean(params.previousPrompt?.trim()) &&
        jaccardSimilarity(finalPrompt, params.previousPrompt!) >= 0.65;

      if (needsIdentityFix || tooSimilarOnRegen) {
        try {
          const refineRaw = await geminiJson(
            `Refine this thumbnail photograph prompt to fix ONLY these items:
${needsIdentityFix ? '- Explicitly include instructions to preserve the creator\'s recognizable facial identity, natural skin tone, and proportions from their attached reference photograph.' : ''}
${tooSimilarOnRegen ? '- Make the visual scene, setting, or camera perspective genuinely distinct from the previous prompt while staying true to the script.' : ''}
Keep it photorealistic with zero CGI/neon/3D/8k buzzwords. Return JSON matching the schema.
Script topic: ${params.topic}
Current prompt: ${finalPrompt}`,
            {
              maxOutputTokens: 1536,
              timeoutMs: 30000,
              responseSchema: THUMBNAIL_PLAN_RESPONSE_SCHEMA,
            }
          );
          const refObj = (refineRaw && typeof refineRaw === 'object' ? refineRaw : {}) as Record<string, unknown>;
          const refined = stripArtificialCliches(String(refObj.finalPrompt || '').trim());
          if (refined.length >= 30) finalPrompt = refined;
        } catch {
          if (needsIdentityFix) {
            finalPrompt = `${finalPrompt} Preserve the creator's exact facial identity, natural skin tone, and proportions from the attached reference photo.`;
          }
        }
      }

      const detectedNiche = detectNicheFromText(
        `${String(obj.niche || '')} ${params.nicheName || ''} ${params.topic}`
      );
      const bp = THUMBNAIL_NICHE_BLUEPRINTS[detectedNiche];
      const headlineRecommendation: HeadlineRecommendation = {
        primary: primaryHeadline,
        alternative: combinedOptions[1] || String(rawHeadline.alternative || '').trim() || undefined,
        alternatives: combinedOptions.slice(1),
        headlineOptions: combinedOptions,
        placement: String(rawHeadline.placement || 'Clean negative space opposite the focal subject').trim(),
        contrastStyle: String(rawHeadline.contrastStyle || 'High-contrast bold sans-serif text matching the backdrop').trim(),
      };

      const compactPrompt = stripArtificialCliches(
        String(obj.compactPrompt || finalPrompt.split('.').slice(0, 2).join('. ')).trim()
      );

      return {
        niche: detectedNiche,
        styleName: params.nicheName || bp.styleName,
        accentHex: typeof obj.accentHex === 'string' ? obj.accentHex : bp.defaultAccentHex,
        headlineRecommendation,
        headlineOptions: combinedOptions,
        ideas: [
          {
            headline: headlineRecommendation.primary,
            headlineOptions: combinedOptions,
            accent: typeof obj.accentHex === 'string' ? obj.accentHex : bp.defaultAccentHex,
            prompt: finalPrompt,
            compactPrompt,
          },
        ],
      };
    } catch {
      // Fall through to grounded photography blueprint fallback below
    }
  }

  try {
    const raw = await geminiJson(
      `Analyze the creator's script, topic, selected video/reel references, and optional guidance to select the SINGLE best matching niche from [entertainment, finance, tech, fitness, education, business, lifestyle, motivation].
Then design ${params.variantCount} distinct, photorealistic thumbnail scene variable sets matching the exact story beats, items, numbers, characters, or emotion in the script/references (no neon rim lights, no floating 3D holograms, no cyberpunk, no 8k buzzwords).
${params.hasUserFacePhoto ? 'IMPORTANT: The creator uploaded their OWN face photo — describe [subjectFocus] featuring the creator from that photo preserving their recognizable facial features.' : ''}
Return ONLY valid JSON matching:
{
  "niche": "entertainment|finance|tech|fitness|education|business|lifestyle|motivation",
  "accentColorName": "natural palette description (e.g. warm daylight and forest green)",
  "accentHex": "#RRGGBB",
  "concepts": [{ "headline": "2-4 punchy words", "subjectFocus": "...", "visualProof": "...", "compactPrompt": "..." }]
}
Context JSON: ` +
        JSON.stringify({
          topic: params.topic,
          nicheName: params.nicheName || '',
          language: params.language || '',
          tone: params.tone || '',
          script: params.script.slice(0, 5000),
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
          prompt: stripArtificialCliches(legacyMock.data.prompt),
          compactPrompt: stripArtificialCliches(legacyMock.data.prompt),
        })),
      };
    }

    const parsed = LEGACY_STRUCTURED_SCHEMA.parse(raw);
    const bp = THUMBNAIL_NICHE_BLUEPRINTS[parsed.niche];
    const items = parsed.concepts.slice(0, params.variantCount);
    while (items.length < params.variantCount) {
      items.push(items[items.length - 1]);
    }

    return {
      niche: parsed.niche,
      styleName: params.nicheName || bp.styleName,
      accentHex: parsed.accentHex || bp.defaultAccentHex,
      ideas: items.map((c, idx) => ({
        headline: c.headline,
        accent: parsed.accentHex || bp.defaultAccentHex,
        prompt: stripArtificialCliches(
          assembleNicheBlueprintPrompt({
            niche: parsed.niche,
            aspectRatio: params.aspectRatio,
            variantIndex: idx,
            subjectFocus: c.subjectFocus,
            visualProof: c.visualProof,
            accentColorName: parsed.accentColorName,
            userCustomNote: params.userCustomNote,
            creatorLayoutHint: params.creatorLayoutHint,
          })
        ),
        compactPrompt: stripArtificialCliches(
          c.compactPrompt ||
            `${c.subjectFocus}, ${c.visualProof}, natural daylight photography, shallow depth of field, clean negative space, no text`
        ),
      })),
    };
  } catch {
    const bp = THUMBNAIL_NICHE_BLUEPRINTS[heuristicNiche];
    const cleanTopic = (params.topic || 'The Untold Truth').split(/[|#]/)[0].trim() || 'The Untold Truth';
    const fallbackHeadline = cleanTopic.split(/\s+/).slice(0, 4).join(' ');
    return {
      niche: heuristicNiche,
      styleName: params.nicheName || bp.styleName,
      accentHex: bp.defaultAccentHex,
      ideas: Array.from({ length: params.variantCount }, (_, idx) => ({
        headline: fallbackHeadline,
        accent: bp.defaultAccentHex,
        prompt: assembleNicheBlueprintPrompt({
          niche: heuristicNiche,
          aspectRatio: params.aspectRatio,
          variantIndex: idx,
          subjectFocus: 'a relatable creator photographed candidly with a natural, authentic expression matching the topic',
          visualProof: `realistic props and real-world setting representing ${cleanTopic}`,
          userCustomNote: params.userCustomNote,
          creatorLayoutHint: params.creatorLayoutHint,
        }),
        compactPrompt: `Authentic real-world photography for ${cleanTopic}, natural lighting, realistic skin texture, clean uncluttered negative space, no text`,
      })),
    };
  }
}
