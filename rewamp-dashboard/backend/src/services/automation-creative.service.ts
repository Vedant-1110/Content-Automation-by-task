import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ffmpeg from 'ffmpeg-static';
import { z } from 'zod';
import { prisma } from '../utils/prisma.js';
import { queryTrendingItems } from './trendingRead.service.js';
import { geminiJson, withGeminiTelemetry } from '../utils/gemini.js';
import { generateImageWithCloudflareFlux } from './cloudflare-image.service.js';
import {
  analyzeSelectedReferences,
  buildReferenceGroundingInstruction,
} from './reference-analyzer.service.js';
import {
  detectNicheFromText,
  generateNicheThumbnailPlan,
  THUMBNAIL_NICHE_BLUEPRINTS,
} from './thumbnail-blueprints.js';
import { getThumbnailPreset, type ThumbnailAspectRatio } from '../config/thumbnail-presets.js';
import {
  countSpokenWords,
  estimateDurationSeconds,
  getTargetWordCount,
  synchronizeScriptTimestamps,
} from './script-duration.service.js';
import {
  buildDurationStrategyGuidance,
  buildLanguageBalanceGuidance,
  buildNewsReportingGuidance,
  buildNicheWritingGuidance,
  buildToneProgressionGuidance,
  checkRequiredTopicCoverage,
  detectCrossSectionRepetition,
  evaluateFinalScriptQuality,
  getLanguageDisplayLabel,
  HUMAN_NARRATION_RULES,
  normalizeLanguageCode,
  validateOutputLanguage,
  validateScriptQuality,
} from './script-quality.service.js';
import { buildInternalFactSheet } from './script-grounding.service.js';

const execFileAsync = promisify(execFile);

export interface Scope {
  userId: string;
  workspaceId: string;
}

const ASPECT_DIMENSIONS: Record<ThumbnailAspectRatio, { w: number; h: number }> = {
  '16:9': { w: 1280, h: 720 },
  '9:16': { w: 1080, h: 1920 },
  '4:5': { w: 1080, h: 1350 },
  '1:1': { w: 1080, h: 1080 },
  '1.91:1': { w: 1080, h: 566 },
};

const FLUX_GENERATION_DIMENSIONS: Record<ThumbnailAspectRatio, { w: number; h: number }> = {
  '16:9': { w: 1280, h: 720 },
  '9:16': { w: 768, h: 1344 },
  '4:5': { w: 864, h: 1080 },
  '1:1': { w: 1024, h: 1024 },
  '1.91:1': { w: 1024, h: 536 },
};

function toBlueprintAspectRatio(ratio: ThumbnailAspectRatio): '16:9' | '9:16' | '1:1' {
  if (ratio === '9:16') return '9:16';
  if (ratio === '1:1' || ratio === '4:5') return '1:1';
  return '16:9';
}

function trimWords(text: string, maxWords: number): string {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  return words.length <= maxWords ? words.join(' ') : words.slice(0, maxWords).join(' ');
}

export async function loadCreatorContext(scope: Scope & { nicheId?: string }) {
  const workspaceId_userId = { workspaceId: scope.workspaceId, userId: scope.userId };
  const [brand, pref, topics, explicitBrief, activeBrief] = await Promise.all([
    prisma.brandKit.findUnique({ where: { workspaceId: scope.workspaceId } }).catch(() => null),
    prisma.onboardingPreference
      .findUnique({ where: { workspaceId_userId } })
      .catch(() => null),
    prisma.onboardingTopic
      .findUnique({ where: { workspaceId_userId } })
      .catch(() => null),
    scope.nicheId
      ? prisma.nicheBrief
          .findFirst({
            where: {
              workspaceId: scope.workspaceId,
              isCurrent: true,
              isArchived: false,
              OR: [{ profileId: scope.nicheId }, { id: scope.nicheId }],
            },
            include: { pillars: { orderBy: { targetSharePercent: 'desc' } } },
          })
          .catch(() => null)
      : Promise.resolve(null),
    prisma.nicheBrief
      .findFirst({
        where: { workspaceId: scope.workspaceId, isCurrent: true, isArchived: false },
        include: { pillars: { orderBy: { targetSharePercent: 'desc' } } },
        orderBy: [{ isActiveProfile: 'desc' }, { version: 'desc' }],
      })
      .catch(() => null),
  ]);

  return {
    brand,
    preferences: pref?.data || {},
    topics: topics?.data || {},
    nicheBrief: explicitBrief || activeBrief,
  };
}

async function processBufferToDataUrl(
  rawBuffer: Buffer,
  aspectRatio: ThumbnailAspectRatio,
  targetDim?: { w: number; h: number }
): Promise<string> {
  const dim = targetDim || ASPECT_DIMENSIONS[aspectRatio];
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
  aspectRatio: ThumbnailAspectRatio,
  referenceImageBuffer?: Buffer,
  extraReferenceBuffers?: Buffer[],
  preferSchnell = false,
  targetDim?: { w: number; h: number }
): Promise<string> {
  const dim = targetDim || ASPECT_DIMENSIONS[aspectRatio];
  const fluxDim = FLUX_GENERATION_DIMENSIONS[aspectRatio];
  const dir = await mkdtemp(join(tmpdir(), 'auto-flux-'));
  try {
    const outPath = join(dir, 'source');
    const destPath = join(dir, 'frame.jpg');
    await generateImageWithCloudflareFlux({
      prompt,
      outPath,
      width: fluxDim.w,
      height: fluxDim.h,
      referenceImageBuffer,
      extraReferenceBuffers,
      preferSchnell,
    });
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
  creatorThumbs?: Array<{ mimeType: string; data: string }>;
  thumbMode?: 'keep_layout' | 'merge_refs' | 'custom_only' | 'script_default';
}): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || /^(fixture|mock|test)/i.test(apiKey)) return null;

  const models = ['gemini-2.5-flash-image', 'gemini-3.1-flash-image'];
  const safeAreaRule =
    params.aspectRatio === '9:16'
      ? 'Keep the entire hero subject and focal details centered within the middle 55% vertical 4:5/1:1 grid safe box with at least 12% clean margin from left, right, top, and bottom borders so Instagram profile grid and YouTube Shorts overlays never clip any edge.'
      : 'Keep the hero subject cleanly framed inside the frame with at least 10% safe padding from all borders.';

  const hasCreatorThumbs = Boolean(params.creatorThumbs?.length);
  let instruction: string;
  if (hasCreatorThumbs && params.referenceImage) {
    instruction =
      params.thumbMode === 'merge_refs'
        ? `Recreate a single clean ${params.aspectRatio} thumbnail blending the strongest visual hooks, color lighting, and framing from the attached creator reference thumbnail(s), replacing the person/face seamlessly with the person in the final attached user face photo, and adapting props/scene to: ${params.prompt}. ${safeAreaRule} Strictly no text, letters, numbers, or watermarks.`
        : `Use the attached creator reference thumbnail's exact composition, camera framing, lighting mood, and color palette, keep that layout cohesive, swap/replace any featured person with the exact face & appearance from the user photo attached last, and update only the topic/props to match: ${params.prompt}. ${safeAreaRule} Strictly no text, letters, numbers, or watermarks.`;
  } else if (hasCreatorThumbs) {
    instruction =
      params.thumbMode === 'merge_refs'
        ? `Combine the strongest framing, lighting contrast, and visual hook from the attached ${params.creatorThumbs!.length} creator reference thumbnails into ONE clean ${params.aspectRatio} composition matching: ${params.prompt}. ${safeAreaRule} Strictly no text, letters, numbers, or watermarks.`
        : `Recreate the attached creator reference thumbnail's composition, framing, dramatic lighting, and color mood in ${params.aspectRatio}, updating ONLY the topic props/subject details to match: ${params.prompt}. ${safeAreaRule} Strictly no text, letters, numbers, or watermarks.`;
  } else if (params.referenceImage) {
    instruction = `Using the attached user/reference photo, create a high-contrast, scroll-stopping ${params.aspectRatio} creator cover photograph matching: ${params.prompt}. ${safeAreaRule} Strictly no text, letters, numbers, or watermarks inside the image.`;
  } else {
    instruction = `Create a high-contrast, dramatic, studio-lit ${params.aspectRatio} creator cover photograph: ${params.prompt}. ${safeAreaRule} Strictly no text, letters, numbers, or watermarks inside the image.`;
  }

  const parts: Array<Record<string, unknown>> = [];
  for (const t of params.creatorThumbs || []) {
    parts.push({ inlineData: { mimeType: t.mimeType, data: t.data } });
  }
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
    for (const withImageConfig of [true, false]) {
      try {
        const generationConfig: Record<string, unknown> = {
          responseModalities: ['IMAGE'],
          ...(withImageConfig ? { imageConfig: { aspectRatio: params.aspectRatio } } : {}),
        };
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
              generationConfig,
            }),
          }
        );
        if (!res.ok) {
          if (res.status === 400 && withImageConfig) continue;
          break;
        }
        const payload = (await res.json()) as {
          candidates?: Array<{
            content?: {
              parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }>;
            };
          }>;
        };
        const imagePart = payload.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
        if (!imagePart?.data) break;
        const rawBuf = Buffer.from(imagePart.data, 'base64');
        return await processBufferToDataUrl(rawBuf, params.aspectRatio);
      } catch {
        break;
      }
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

  const visionModels = ['gemini-3-flash-preview', 'gemini-3.5-flash-lite'];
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

const SCRIPT_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    script: { type: 'STRING' },
  },
  required: ['script'],
};

const BLUEPRINT_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    centralPremise: { type: 'STRING' },
    openingHook: { type: 'STRING' },
    finalPayoff: { type: 'STRING' },
    emotionalArc: { type: 'STRING' },
    sections: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          purpose: { type: 'STRING' },
          keyPoints: { type: 'ARRAY', items: { type: 'STRING' } },
          emotionalBeat: { type: 'STRING' },
          transitionToNext: { type: 'STRING' },
        },
        required: ['title', 'purpose'],
      },
    },
  },
  required: ['centralPremise', 'openingHook', 'finalPayoff', 'emotionalArc', 'sections'],
};

const SECTION_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    sectionScript: { type: 'STRING' },
    memoryDelta: {
      type: 'OBJECT',
      properties: {
        newFactsOrEvents: { type: 'ARRAY', items: { type: 'STRING' } },
        examplesUsed: { type: 'ARRAY', items: { type: 'STRING' } },
        resolvedQuestions: { type: 'ARRAY', items: { type: 'STRING' } },
        newOpenQuestions: { type: 'ARRAY', items: { type: 'STRING' } },
        currentEmotionalState: { type: 'STRING' },
      },
    },
  },
  required: ['sectionScript'],
};

function toStringArray(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          return String(obj.name || obj.title || obj.label || obj.text || JSON.stringify(obj)).trim();
        }
        return String(item ?? '').trim();
      })
      .filter(Boolean);
  }
  if (typeof val === 'string' && val.trim()) return [val.trim()];
  return [];
}

function normalizeBlueprintResponse(raw: unknown) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid AI response format: blueprint object was empty.');
  }
  const obj = raw as Record<string, unknown>;
  const rawSections = Array.isArray(obj.sections) ? obj.sections : [];
  const sections = rawSections
    .map((s, idx) => {
      if (!s || typeof s !== 'object') return null;
      const item = s as Record<string, unknown>;
      const title = String(item.title || item.heading || item.name || `Section ${idx + 1}`).trim();
      const purpose = String(
        item.purpose || item.summary || item.goal || item.objective || item.description || title
      ).trim();
      return {
        title,
        purpose,
        keyPoints: toStringArray(item.keyPoints ?? item.points ?? item.topics),
        emotionalBeat: String(item.emotionalBeat || item.tone || '').trim(),
        transitionToNext: String(item.transitionToNext || item.transition || '').trim(),
      };
    })
    .filter((s): s is NonNullable<typeof s> => Boolean(s && s.title && s.purpose));

  if (sections.length < 2) {
    throw new Error('Incomplete script generation: blueprint did not include enough sections.');
  }

  const rawStoryBible = obj.storyBible && typeof obj.storyBible === 'object'
    ? (obj.storyBible as Record<string, unknown>)
    : null;
  const rawSpine = obj.informationalSpine && typeof obj.informationalSpine === 'object'
    ? (obj.informationalSpine as Record<string, unknown>)
    : null;

  return {
    centralPremise: String(obj.centralPremise || obj.premise || obj.thesis || sections[0].purpose).trim(),
    openingHook: String(obj.openingHook || obj.hook || sections[0].purpose).trim(),
    finalPayoff: String(obj.finalPayoff || obj.payoff || obj.conclusion || sections[sections.length - 1].purpose).trim(),
    emotionalArc: String(obj.emotionalArc || obj.arc || 'Steady progression').trim(),
    storyBible: rawStoryBible
      ? {
          characters: toStringArray(rawStoryBible.characters ?? rawStoryBible.protagonist),
          setting: String(rawStoryBible.setting || '').trim(),
          coreConflict: String(rawStoryBible.coreConflict || rawStoryBible.antagonist || '').trim(),
        }
      : undefined,
    informationalSpine: rawSpine
      ? {
          centralThesis: String(rawSpine.centralThesis || rawSpine.thesis || '').trim(),
          keyTerms: toStringArray(rawSpine.keyTerms ?? rawSpine.primaryDataPoints),
        }
      : undefined,
    sections,
  };
}

function normalizeSectionResponse(raw: unknown) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid AI response format: section object was empty.');
  }
  const obj = raw as Record<string, unknown>;
  const sectionScript = String(
    obj.sectionScript || obj.script || obj.content || obj.text || ''
  ).trim();
  if (!sectionScript) {
    throw new Error('Incomplete script generation: section script text was empty.');
  }
  const md = obj.memoryDelta && typeof obj.memoryDelta === 'object'
    ? (obj.memoryDelta as Record<string, unknown>)
    : null;
  return {
    sectionScript,
    memoryDelta: md
      ? {
          newFactsOrEvents: toStringArray(md.newFactsOrEvents),
          examplesUsed: toStringArray(md.examplesUsed),
          resolvedQuestions: toStringArray(md.resolvedQuestions),
          newOpenQuestions: toStringArray(md.newOpenQuestions),
          currentEmotionalState: String(md.currentEmotionalState || '').trim(),
        }
      : undefined,
  };
}

function normalizeScriptResponse(raw: unknown): string {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid AI response format: script object was empty.');
  }
  const obj = raw as Record<string, unknown>;
  const script = String(obj.script || obj.sectionScript || obj.content || obj.text || '').trim();
  if (!script) {
    throw new Error('Incomplete script generation: returned script was empty.');
  }
  return script;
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
  const explicitTopic = String(input.brief.topic || '').trim();
  const explicitNiche = String(input.brief.niche || '').trim();
  const rawExplicitLang = String(input.brief.language || input.brief.languageCode || '').trim();
  const draftLang = String(input.brief.draftLanguage || '').trim();
  const explicitTone = String(input.brief.tone || '').trim();
  const effectiveFormat = String(input.brief.scriptFormat || 'Auto — AI Recommended').trim();
  const targetCountry = typeof input.brief.targetCountry === 'string' ? input.brief.targetCountry.trim() : '';

  const [ctx, referenceBreakdowns, factSheet] = await Promise.all([
    loadContext({
      ...scope,
      nicheId: typeof input.brief.nicheId === 'string' ? input.brief.nicheId : undefined,
    }),
    analyzeSelectedReferences(input.brief).catch(() => []),
    buildInternalFactSheet({
      topic: explicitTopic,
      niche: explicitNiche,
      format: effectiveFormat,
      country: targetCountry,
    }).catch(() => ({
      requiresGrounding: false,
      verifiedAvailable: true,
      groundingSummary: '',
      verifiedFacts: [],
      unverifiedOrSpeculativeNotes: [],
      sources: [],
      requiredTopics: [],
    })),
  ]);

  const savedPrefLang = Array.isArray((ctx.preferences as { contentLanguages?: unknown[] } | null)?.contentLanguages)
    ? String((ctx.preferences as { contentLanguages: unknown[] }).contentLanguages[0] || '').trim()
    : '';
  const savedPrefTone =
    typeof (ctx.preferences as { scriptTone?: unknown } | null)?.scriptTone === 'string'
      ? String((ctx.preferences as { scriptTone: string }).scriptTone).trim()
      : '';
  const savedPrefFormat =
    typeof (ctx.preferences as { scriptFormat?: unknown } | null)?.scriptFormat === 'string'
      ? String((ctx.preferences as { scriptFormat: string }).scriptFormat).trim()
      : '';
  const savedSignatureTagline =
    typeof (ctx.preferences as { signatureTagline?: unknown } | null)?.signatureTagline === 'string'
      ? String((ctx.preferences as { signatureTagline: string }).signatureTagline).trim()
      : '';

  const resolvedTone = explicitTone || savedPrefTone || 'Conversational';
  const resolvedFormat =
    (typeof input.brief.scriptFormat === 'string' && input.brief.scriptFormat.trim()) ||
    savedPrefFormat ||
    'Auto — AI Recommended';
  const resolvedLanguage = rawExplicitLang || draftLang || savedPrefLang || 'English';
  const languageScriptStyle = typeof input.brief.languageScriptStyle === 'string' ? input.brief.languageScriptStyle : undefined;
  const languageCode = normalizeLanguageCode(resolvedLanguage, languageScriptStyle);
  const explicitLanguage = getLanguageDisplayLabel(resolvedLanguage, languageCode);

  const sanitizedPreferences =
    ctx.preferences && typeof ctx.preferences === 'object'
      ? (({
          contentLanguages: _dropLangs,
          languages: _dropLangs2,
          language: _dropLang,
          primaryLanguage: _dropPrimaryLang,
          languageCode: _dropLangCode,
          ...rest
        }) => rest)(ctx.preferences as Record<string, unknown>)
      : ctx.preferences;

  const isNewsMode = /news|trending|anchor/i.test(`${resolvedFormat} ${resolvedTone}`);
  const newsReportingGuidance = buildNewsReportingGuidance(isNewsMode, factSheet.verifiedAvailable);
  const compactFactSheetInstruction = factSheet.requiresGrounding
    ? ` VERIFIED INTERNAL FACT SHEET (do NOT print metadata/URLs in spoken dialogue; use ONLY verified numbers/dates and qualify expectations): ${JSON.stringify({
        summary: factSheet.groundingSummary,
        verifiedFacts: factSheet.verifiedFacts.slice(0, 8),
        cautions: factSheet.unverifiedOrSpeculativeNotes.slice(0, 4),
      })}`
    : '';
  const requiredTopicInstruction =
    factSheet.requiredTopics.length > 0
      ? ` MANDATORY TOPIC COVERAGE: Meaningfully cover ALL of these entities/subjects from the topic without omitting any from the body or conclusion: ${factSheet.requiredTopics.join(', ')}.`
      : '';
  const refInstruction = buildReferenceGroundingInstruction(referenceBreakdowns);
  const useNicheBrief = referenceBreakdowns.length === 0 || Boolean(input.brief.selectedPillar);
  const cleanBrief = useNicheBrief
    ? input.brief
    : (({ nicheBrief: _omit, ...rest }) => rest)(input.brief);
  const resolvedBrief = (input.brief.nicheBrief || ctx.nicheBrief) as
    | {
        profileName?: string;
        category?: string;
        pillars?: Array<{ name: string; description?: string | null; targetSharePercent: number }>;
      }
    | null;
  const weightedPillarSummary =
    resolvedBrief?.pillars?.length
      ? [...resolvedBrief.pillars]
          .sort((a, b) => (b.targetSharePercent || 0) - (a.targetSharePercent || 0))
          .map((pl) => `${pl.name} (${pl.targetSharePercent}%)`)
          .join(', ')
      : undefined;

  const mergedContext = JSON.stringify({
    ...cleanBrief,
    language: explicitLanguage,
    languageCode,
    ...(referenceBreakdowns.length ? { referenceBreakdowns } : {}),
    creatorProfile: {
      brand: ctx.brand,
      preferences: sanitizedPreferences,
      topics: ctx.topics,
      ...(useNicheBrief ? { nicheBrief: resolvedBrief, weightedPillarSummary } : {}),
    },
  }).slice(0, 55000);

  const target = input.targetPlatform || 'unified';
  const countryInstruction =
    targetCountry && targetCountry !== 'WW'
      ? ` Target Audience Country: ${targetCountry}. Adapt cultural references, local expressions, regional examples, and currency where applicable, while strictly respecting the user-selected language (do not assume everyone in ${targetCountry} speaks the same language).`
      : '';

  const p = (input.brief.personalization && typeof input.brief.personalization === 'object'
    ? input.brief.personalization
    : null) as {
    mode?: string;
    perspective?: string;
    personalExperience?: string;
    coreTakeaway?: string;
    hookStyle?: string;
    ctaChoice?: string;
    commentKeyword?: string;
    adaptiveQuestion?: string;
    adaptiveAnswer?: string;
    feedback?: string;
  } | null;

  const personalizationInstruction = p
    ? [
        p.perspective ? ` Creator Perspective: ${p.perspective}.` : '',
        p.personalExperience?.trim()
          ? ` Creator's Real Experience (incorporate naturally): "${p.personalExperience.trim()}".`
          : ' IMPORTANT: Do NOT invent any personal stories, client testimonials, or unverified statistics.',
        p.coreTakeaway?.trim() ? ` Core Takeaway: ${p.coreTakeaway.trim()}.` : '',
        p.hookStyle ? ` Hook Style: ${p.hookStyle}.` : '',
        p.commentKeyword?.trim()
          ? ` CTA Instruction: Naturally ask viewers to comment "${p.commentKeyword.trim()}" to receive the resource via DM.`
          : p.ctaChoice
            ? ` CTA Style: ${p.ctaChoice}.`
            : '',
        p.adaptiveAnswer?.trim()
          ? ` Topic-Specific Insight (${p.adaptiveQuestion || 'Context'}): ${p.adaptiveAnswer.trim()}.`
          : '',
        p.feedback ? ` Style Adjustment Feedback: Avoid being "${p.feedback}".` : '',
      ]
        .filter(Boolean)
        .join('')
    : ' IMPORTANT: Do NOT invent any personal stories, client testimonials, or unverified statistics.';

  const signatureTaglineInstruction = savedSignatureTagline
    ? ` CREATOR SIGNATURE TAGLINE: Incorporate the creator's exact signature tagline "${savedSignatureTagline}" naturally ONCE in the script (preserve its exact wording, and do not repeat it alongside any video-specific CTA).`
    : ' Do NOT invent or force a signature tagline.';

  const topicDriftGuard = explicitTopic
    ? ` STRICT TOPIC & NICHE: The script MUST be 100% about "${explicitTopic}"${explicitNiche ? ` in the "${explicitNiche}" niche` : ''}. Never drift into unrelated topics (such as finance, investing, or wealth) from older profiles.${signatureTaglineInstruction}`
    : signatureTaglineInstruction;

  const q5Personalize = (input.brief.personalization || {}) as {
    keyTakeaway?: string;
    personalAngle?: string;
    painPoint?: string;
    proofOrExample?: string;
    cta?: string;
    requiredKeywords?: string;
    restrictedKeywords?: string;
  };
  const personalStory = typeof q5Personalize.personalAngle === 'string' ? q5Personalize.personalAngle.trim() : '';
  const keyTakeaway = typeof q5Personalize.keyTakeaway === 'string' ? q5Personalize.keyTakeaway.trim() : '';
  const painPoint = typeof q5Personalize.painPoint === 'string' ? q5Personalize.painPoint.trim() : '';
  const proofOrExample = typeof q5Personalize.proofOrExample === 'string' ? q5Personalize.proofOrExample.trim() : '';
  const storyInstruction = personalStory
    ? ` PRIMARY STORY SOURCE (MUST PRESERVE): Build the script's narrative around this exact user-provided story: "${personalStory}". Preserve its characters, goals, conflict, turning point, and narrative perspective — do NOT replace it with an unrelated story or invent fake first-person experiences.`
    : '';
  const extraPersonalize = [
    keyTakeaway ? ` Key takeaway: ${keyTakeaway}.` : '',
    painPoint ? ` Pain point: ${painPoint}.` : '',
    proofOrExample ? ` Proof/example: ${proofOrExample}.` : '',
  ]
    .filter(Boolean)
    .join('');
  const explicitCta = typeof q5Personalize.cta === 'string' ? q5Personalize.cta.trim() : '';
  const reqKw = typeof q5Personalize.requiredKeywords === 'string' ? q5Personalize.requiredKeywords.trim() : '';
  const restKw = typeof q5Personalize.restrictedKeywords === 'string' ? q5Personalize.restrictedKeywords.trim() : '';
  const vocabInstruction = [
    reqKw ? ` REQUIRED SPOKEN KEYWORDS/PHRASES (must appear naturally in the spoken dialogue, not just visual cues): ${reqKw}.` : '',
    restKw ? ` RESTRICTED WORDS (must NOT appear anywhere in the script): ${restKw}.` : '',
  ]
    .filter(Boolean)
    .join('');
  const strictCtaInstruction = explicitCta
    ? ` STRICT CTA: End the script with a Call to Action strictly based on the creator's Question 5 answer: "${explicitCta}". Preserve its exact intended action and any specified keyword; do NOT invent unrelated comment keywords or override it with generic defaults.`
    : '';
  const languageInstruction = buildLanguageBalanceGuidance(
    explicitLanguage,
    typeof input.brief.languageScriptStyle === 'string' ? input.brief.languageScriptStyle : undefined,
    typeof input.brief.languageMix === 'string' ? input.brief.languageMix : undefined
  );
  const toneInstruction = explicitTone
    ? buildToneProgressionGuidance(explicitTone)
    : '';
  const nicheGuidance = buildNicheWritingGuidance(explicitNiche, effectiveFormat);

  const rawDurationSeconds = Number(input.brief.durationSeconds || 0);
  const durationSeconds = rawDurationSeconds > 0 ? Math.min(900, Math.max(15, rawDurationSeconds)) : 0;
  const durationStrategy = buildDurationStrategyGuidance(durationSeconds);
  const existingScript = typeof input.brief.existingScript === 'string' ? input.brief.existingScript.trim() : '';
  const computedTargetWords =
    durationSeconds > 0
      ? getTargetWordCount(durationSeconds, explicitLanguage, explicitTone, effectiveFormat)
      : Number(input.brief.targetWordCount || 0);
  const targetWordCount = computedTargetWords;
  const maxOutputTokens =
    targetWordCount > 0
      ? Math.min(16384, Math.max(4096, Math.round(targetWordCount * 4)))
      : 4096;
  const qualityCraftInstruction =
    ' SCRIPT QUALITY, COHERENCE & FACTUAL ACCURACY: (1) HOOK: Start immediately with a compelling hook (curiosity-driven question, surprising verified fact, relatable problem, sharp contrast, storytelling intro, or common misconception). NEVER open with "Hello everyone", "Welcome back to my channel", "Today we are going to discuss", "Let\'s dive into today\'s topic", "In today\'s fast-paced world", or "Have you ever wondered". (2) NARRATIVE COHERENCE: Follow one clear central narrative; if multiple trends or points are supplied, connect them logically around the core theme, explain why each point matters to the audience, and drop unrelated noise. (3) FACTUAL ACCURACY: Never fabricate statistics, percentages, dates, quotes, or company valuations. Use only supplied source facts/dates or reliably known information, distinguish forecasts/opinions from confirmed facts, and omit or clearly qualify uncertain claims. For tech/AI/educational/tutorial scripts, name specific reliably known tools/methods (or give a concrete tool-independent workflow) and answer what to use, how to use it, and what realistic result to expect. Never make unsupported claims ("completely free", "instantaneous", "effortless", "guaranteed professional quality") or fake personal stories. (4) VISUALS & CONCLUSION: Keep [VISUAL] cues clearly separated from spoken dialogue, and end with a meaningful conclusion that resolves the opening hook and delivers a clear takeaway.';
  const durationInstruction =
    targetWordCount > 0 && durationSeconds > 0
      ? ` STRICT MANDATORY LENGTH: Write approximately ${targetWordCount} spoken words (between ${Math.round(targetWordCount * 0.95)} and ${Math.round(targetWordCount * 1.05)} spoken words, excluding [VISUAL] cues, speaker labels, and timestamps) to fill ${durationSeconds} seconds of natural narration.${qualityCraftInstruction}`
      : qualityCraftInstruction;

  const regenInstruction =
    input.action === 'Regenerate' && existingScript
      ? ' FRESH REGENERATION: Write a completely fresh angle, new opening hook, and different concrete examples—do NOT repeat the previous script phrasing.'
      : '';
  console.info('[ScriptGen]', {
    promptVersion: 'v3-creator-craft',
    action: input.action,
    target,
    durationSeconds,
    language: explicitLanguage,
  });

  if (target === 'unified') {
    const startedAt = Date.now();
    let correctionAttempts = 0;

    const { result: unifiedResult, telemetry } = await withGeminiTelemetry(async () => {
      let scriptText = '';
      let sectionList: string[] | null = null;

      if ((input.action === 'Shorten' || input.action === 'Expand') && existingScript) {
        const actionDirective =
          input.action === 'Shorten'
            ? `CONDENSE the existing script below to ~${targetWordCount} spoken words (${durationSeconds}s). Preserve the strongest hook, core ideas, narrative continuity, and conclusion—trim only redundancy and filler.`
            : `EXPAND the existing script below to ~${targetWordCount} spoken words (${durationSeconds}s, max 15 minutes). Deepen the story, add concrete examples, insights, or dialogue that fit seamlessly without padding or repeating earlier sentences.`;
        const editPrompt = `${actionDirective}${nicheGuidance}${durationStrategy}${HUMAN_NARRATION_RULES}${languageInstruction}${toneInstruction}${strictCtaInstruction}${vocabInstruction}${topicDriftGuard} Return JSON { "script": string }.\n\nExisting Script:\n${existingScript}`;
        const edited = normalizeScriptResponse(
          await geminiJson(editPrompt, {
            maxOutputTokens,
            timeoutMs: 120000,
            responseSchema: SCRIPT_RESPONSE_SCHEMA,
          })
        );
        scriptText = edited;
      } else if (durationSeconds >= 300 && targetWordCount >= 600) {
        // Master Script Blueprint for 5–15 minute scripts
        const sectionCount = Math.min(8, Math.max(3, Math.ceil(durationSeconds / 180)));
        const wordsPerSection = Math.round(targetWordCount / sectionCount);
        const blueprint = normalizeBlueprintResponse(
          await geminiJson(
            `Create a cohesive ${sectionCount}-section MASTER BLUEPRINT for a ${durationSeconds}-second (~${targetWordCount} spoken words) video script so the entire script reads as ONE continuous, intentional piece.${durationStrategy}${nicheGuidance}${newsReportingGuidance}${compactFactSheetInstruction}${requiredTopicInstruction} Preserve all user preferences, story elements, language (${explicitLanguage || 'English'}), tone (${explicitTone || 'Conversational'}), format (${effectiveFormat}), and CTA.${storyInstruction}${extraPersonalize}${topicDriftGuard}${strictCtaInstruction}${vocabInstruction}${refInstruction}${countryInstruction}${personalizationInstruction}
Define:
- centralPremise: core storyline or central argument
- openingHook: exact hook promise the ending must resolve
- finalPayoff: how the ending fulfills the openingHook
- emotionalArc: tonal/emotional progression across sections
- sections: ${sectionCount} sequential sections with NON-OVERLAPPING information progression (title, purpose, distinct keyPoints never repeated later, emotionalBeat, transitionToNext).
Return JSON matching the schema. Context JSON: ` + mergedContext,
            { maxOutputTokens: 4096, timeoutMs: 60000, responseSchema: BLUEPRINT_RESPONSE_SCHEMA }
          )
        );

        const narrativeMemory = {
          establishedFacts: [] as string[],
          examplesUsed: [] as string[],
          openQuestions: [] as string[],
          resolvedQuestions: [] as string[],
          currentEmotionalState: blueprint.emotionalArc,
        };

        const compactBlueprint = JSON.stringify({
          centralPremise: blueprint.centralPremise,
          openingHook: blueprint.openingHook,
          finalPayoff: blueprint.finalPayoff,
          emotionalArc: blueprint.emotionalArc,
          ...(blueprint.storyBible ? { storyBible: blueprint.storyBible } : {}),
          ...(blueprint.informationalSpine ? { informationalSpine: blueprint.informationalSpine } : {}),
        });

        const generatedSections: string[] = [];
        for (let idx = 0; idx < blueprint.sections.length; idx++) {
          const sec = blueprint.sections[idx];
          const nextSec = blueprint.sections[idx + 1];
          const upcomingSections = blueprint.sections.slice(idx + 1).map((s) => s.title);
          const isFirst = idx === 0;
          const isLast = idx === blueprint.sections.length - 1;
          const prevTail = generatedSections.length
            ? generatedSections[generatedSections.length - 1].slice(-450)
            : '';

          const secPrompt = `${input.action} Section ${idx + 1} of ${blueprint.sections.length} ("${sec.title}") for a ${durationSeconds}-second script on "${explicitTopic}".
MASTER BLUEPRINT (follow strictly—same characters, facts, thesis, and arc):
${compactBlueprint}
${compactFactSheetInstruction}

INFORMATION PROGRESSION & NARRATIVE MEMORY (DO NOT repeat concepts, facts, or examples already explained below; advance directly to new depth):
${JSON.stringify({
  alreadyExplained: narrativeMemory.establishedFacts.slice(-12),
  examplesUsed: narrativeMemory.examplesUsed.slice(-10),
  openQuestions: narrativeMemory.openQuestions.slice(-6),
  reservedForUpcomingSections: upcomingSections,
  currentEmotionalState: narrativeMemory.currentEmotionalState,
})}

CURRENT SECTION SPEC:
- Purpose: ${sec.purpose}
- Key points to cover: ${sec.keyPoints.join('; ')}
- Emotional beat: ${sec.emotionalBeat || explicitTone || 'Natural'}
- Target spoken words for THIS section: ${wordsPerSection} spoken words (between ${Math.round(wordsPerSection * 0.9)} and ${Math.round(wordsPerSection * 1.1)} spoken words, excluding [VISUAL] cues and [00:00] headers).
${isFirst ? `OPENING HOOK: Open with "${blueprint.openingHook}" in the first 0–2 seconds with an immediate curiosity gap.` : `CONTINUATION RULE: Continue seamlessly mid-flow from the exact ending of the previous section below. Do NOT restart the introduction, repeat the opening hook, re-explain previously covered definitions/causes, or use mechanical transitions ("Now let's move to", "But wait, there's more", "As we discussed earlier").\nPrevious ending:\n"${prevTail}"`}
${isLast ? `CONCLUSION & PAYOFF: Directly resolve "${blueprint.openingHook}" by delivering "${blueprint.finalPayoff}". Reflect all covered topics (${factSheet.requiredTopics.join(', ') || explicitTopic}) without repeating the whole script or introducing brand-new major subjects. ${strictCtaInstruction || 'Land a natural, earned CTA.'}` : `NATURAL BRIDGE TO NEXT SECTION ("${nextSec.title}" — ${nextSec.purpose}): End this section with a natural narrative/logical bridge (${sec.transitionToNext || 'cause-and-effect curiosity'}) without concluding early.`}
${nicheGuidance}${newsReportingGuidance}${requiredTopicInstruction}${durationStrategy}${languageInstruction}${toneInstruction}${HUMAN_NARRATION_RULES}${storyInstruction}${extraPersonalize}${topicDriftGuard}${vocabInstruction}
Start with a [00:00] placeholder header (exact timestamps will be calculated programmatically from spoken length) and clear [VISUAL] cues.
Return JSON matching the schema with "sectionScript" and "memoryDelta".`;

          const secMaxTokens = Math.min(16384, Math.max(4096, wordsPerSection * 6));
          let secRes: ReturnType<typeof normalizeSectionResponse> | null = null;
          let secErr: Error | null = null;
          let langMismatchHint = '';
          for (let secAttempt = 0; secAttempt < 2; secAttempt++) {
            try {
              const candidateSec = normalizeSectionResponse(
                await geminiJson(
                  langMismatchHint ? `${secPrompt}\n\nCRITICAL LANGUAGE CORRECTION: ${langMismatchHint}` : secPrompt,
                  {
                    maxOutputTokens: secMaxTokens,
                    timeoutMs: 90000,
                    responseSchema: SECTION_RESPONSE_SCHEMA,
                  }
                )
              );
              const langCheck = validateOutputLanguage(candidateSec.sectionScript, languageCode);
              if (!langCheck.valid) {
                langMismatchHint = langCheck.reason || `Must be strictly in ${explicitLanguage}.`;
                correctionAttempts += 1;
                if (secAttempt === 1) {
                  throw new Error(`Language validation failed for section ${idx + 1} ("${sec.title}"): ${langMismatchHint}`);
                }
                continue;
              }
              secRes = candidateSec;
              break;
            } catch (err) {
              secErr = err as Error;
              correctionAttempts += 1;
            }
          }
          if (!secRes) {
            throw new Error(
              `Failed section generation (${idx + 1}/${blueprint.sections.length}: "${sec.title}"): ${secErr?.message || 'Incomplete response'}`
            );
          }

          generatedSections.push(secRes.sectionScript.trim());
          if (secRes.memoryDelta) {
            narrativeMemory.establishedFacts.push(...secRes.memoryDelta.newFactsOrEvents);
            narrativeMemory.examplesUsed.push(...secRes.memoryDelta.examplesUsed);
            narrativeMemory.resolvedQuestions.push(...secRes.memoryDelta.resolvedQuestions);
            const resolvedSet = new Set(narrativeMemory.resolvedQuestions.map((q) => q.toLowerCase()));
            narrativeMemory.openQuestions = [
              ...narrativeMemory.openQuestions.filter((q) => !resolvedSet.has(q.toLowerCase())),
              ...secRes.memoryDelta.newOpenQuestions,
            ];
            if (secRes.memoryDelta.currentEmotionalState) {
              narrativeMemory.currentEmotionalState = secRes.memoryDelta.currentEmotionalState;
            }
          }
        }
        sectionList = generatedSections;
        scriptText = generatedSections.join('\n\n');
      } else {
        const productionHint =
          durationSeconds > 0 && durationSeconds < 60
            ? 'Use minimal, concise [VISUAL] cues so spoken dialogue stays crisp.'
            : 'Use crisp beat transitions with [VISUAL / ON-SCREEN] cues.';
        const promptText =
          `${input.action} ONE unified, high-retention spoken Final Script that works seamlessly across YouTube, Instagram Reels, and Facebook Video.${regenInstruction}${nicheGuidance}${newsReportingGuidance}${compactFactSheetInstruction}${requiredTopicInstruction}${durationStrategy}${HUMAN_NARRATION_RULES}${storyInstruction}${extraPersonalize}${topicDriftGuard}${languageInstruction}${toneInstruction}${strictCtaInstruction}${vocabInstruction}${refInstruction}${countryInstruction}${personalizationInstruction}${durationInstruction} Open with an immediate 0-2 second retention hook, ${productionHint} and land a memorable payoff + CTA. Never copy reference scripts or phrases verbatim. Format cleanly with [00:00] section headers (exact timestamps will be calculated from spoken words). Return JSON { "script": string }.` +
          ' Context JSON: ' +
          mergedContext;

        scriptText = normalizeScriptResponse(
          await geminiJson(promptText, {
            maxOutputTokens,
            timeoutMs: 90000,
            responseSchema: SCRIPT_RESPONSE_SCHEMA,
          })
        );
      }

      for (let langPass = 0; langPass < 2; langPass++) {
        const langValidation = validateOutputLanguage(scriptText, languageCode);
        if (langValidation.valid) break;
        correctionAttempts += 1;
        scriptText = normalizeScriptResponse(
          await geminiJson(
            `CRITICAL LANGUAGE CORRECTION (${langValidation.reason}).\n${languageInstruction}\nTranslate/rewrite the ENTIRE spoken script strictly into ${explicitLanguage} (${languageCode}) while keeping the exact same topic, story, structure, CTA, and spoken word count (~${targetWordCount} words). Do NOT leave Hindi or Devanagari sentences when Gujarati is selected. Return JSON { "script": string }.\n\nDraft:\n${scriptText}`,
            { maxOutputTokens, timeoutMs: 90000, responseSchema: SCRIPT_RESPONSE_SCHEMA }
          )
        );
      }
      const finalLangCheck = validateOutputLanguage(scriptText, languageCode);
      if (!finalLangCheck.valid) {
        throw new Error(
          `Language validation failed (${explicitLanguage}): ${finalLangCheck.reason} Please try again.`
        );
      }

      // Bounded duration + quality + repetition + topic coverage validation & targeted correction (max 2 attempts)
      let spokenWords = countSpokenWords(scriptText);
      let estimatedDurationSeconds = estimateDurationSeconds(spokenWords, explicitLanguage, explicitTone, effectiveFormat);
      for (let pass = 0; pass < 2 && durationSeconds > 0; pass++) {
        const diffRatio = Math.abs(estimatedDurationSeconds - durationSeconds) / durationSeconds;
        const qualityCheck = validateScriptQuality(scriptText, explicitTopic);
        const missingEntities = checkRequiredTopicCoverage(scriptText, factSheet.requiredTopics);
        const repetitions = detectCrossSectionRepetition(scriptText);
        const allIssues = [
          ...qualityCheck.issues,
          ...(missingEntities.length ? [`Cover these omitted topic subjects meaningfully: ${missingEntities.join(', ')}.`] : []),
          ...(repetitions.length ? [`Remove/rewrite repeated explanations across sections without adding filler (e.g. "${repetitions[0]}").`] : []),
        ];
        const overDuration = estimatedDurationSeconds > durationSeconds * 1.05;
        const underDuration = estimatedDurationSeconds < durationSeconds * 0.88;
        if ((!overDuration && !underDuration && allIssues.length === 0) || correctionAttempts >= 1) break;

        correctionAttempts += 1;
        const isShort = estimatedDurationSeconds < durationSeconds;
        const deltaWords = Math.abs(targetWordCount - spokenWords);
        const qualityFixes = allIssues.length
          ? ` Also fix these quality issues: ${allIssues.join(' ')}`
          : '';

        // Targeted section-level correction for multi-section scripts (avoids rewriting the whole 5-15m script)
        if (sectionList && sectionList.length >= 3 && (allIssues.length === 0 || missingEntities.length > 0 || repetitions.length > 0)) {
          const targetIdx = missingEntities.length > 0 ? Math.max(1, sectionList.length - 2) : Math.floor(sectionList.length / 2);
          const targetSec = sectionList[targetIdx];
          const secWords = countSpokenWords(targetSec);
          const desiredSecWords =
            diffRatio > 0.05
              ? Math.max(80, isShort ? secWords + deltaWords : Math.max(60, secWords - deltaWords))
              : secWords;
          const secAdjustPrompt = `${diffRatio > 0.05 ? (isShort ? `Expand ONLY this section by ~${deltaWords} meaningful spoken words` : `Tighten ONLY this section by ~${deltaWords} spoken words`) : 'Refine ONLY this section'} (target ~${desiredSecWords} spoken words).${qualityFixes}${compactFactSheetInstruction}${languageInstruction} Preserve continuity, language (${explicitLanguage || 'English'}), and tone (${explicitTone || 'Conversational'}). Return JSON { "sectionScript": string }.\n\nSection:\n${targetSec}`;
          try {
            const adj = normalizeSectionResponse(
              await geminiJson(secAdjustPrompt, {
                maxOutputTokens: Math.min(16384, Math.max(4096, desiredSecWords * 6)),
                timeoutMs: 90000,
                responseSchema: SECTION_RESPONSE_SCHEMA,
              })
            );
            sectionList[targetIdx] = adj.sectionScript.trim();
            scriptText = sectionList.join('\n\n');
            spokenWords = countSpokenWords(scriptText);
            estimatedDurationSeconds = estimateDurationSeconds(spokenWords, explicitLanguage, explicitTone, effectiveFormat);
            continue;
          } catch {
            // fall through to standard correction if section adjustment fails
          }
        }

        const lengthFix =
          diffRatio > 0.05
            ? isShort
              ? `Expand by adding ~${deltaWords} meaningful spoken words of deeper storytelling, concrete examples, dialogue, or practical explanations (target ${durationSeconds}s / ~${targetWordCount} spoken words).`
              : `Tighten and trim ~${deltaWords} spoken words to match ${durationSeconds}s (~${targetWordCount} spoken words) without losing the hook, core story, or CTA.`
            : `Preserve the current length (~${spokenWords} spoken words).`;

        const correctionPrompt = `${lengthFix}${qualityFixes}${languageInstruction} Keep language (${explicitLanguage || 'English'}), tone (${explicitTone || 'Conversational'}), niche (${explicitNiche}), and CTA intact. Return JSON { "script": string }.\n\nCurrent script:\n${scriptText}`;
        try {
          const correctedScript = normalizeScriptResponse(
            await geminiJson(correctionPrompt, {
              maxOutputTokens,
              timeoutMs: 90000,
              responseSchema: SCRIPT_RESPONSE_SCHEMA,
            })
          );
          if (validateOutputLanguage(correctedScript, languageCode).valid) {
            scriptText = correctedScript;
            sectionList = null;
            spokenWords = countSpokenWords(scriptText);
            estimatedDurationSeconds = estimateDurationSeconds(spokenWords, explicitLanguage, explicitTone, effectiveFormat);
          }
        } catch {
          break;
        }
      }

      if (!validateOutputLanguage(scriptText, languageCode).valid) {
        const postCheck = validateOutputLanguage(scriptText, languageCode);
        throw new Error(
          `Language validation failed (${explicitLanguage}): ${postCheck.reason} Please try again.`
        );
      }

      scriptText = synchronizeScriptTimestamps(scriptText, explicitLanguage, explicitTone, effectiveFormat, durationSeconds);
      spokenWords = countSpokenWords(scriptText);
      estimatedDurationSeconds = estimateDurationSeconds(spokenWords, explicitLanguage, explicitTone, effectiveFormat);
      const withinTolerance =
        durationSeconds > 0
          ? Math.abs(estimatedDurationSeconds - durationSeconds) / durationSeconds <= 0.05
          : true;

      const qualityReport = evaluateFinalScriptQuality({
        script: scriptText,
        topic: explicitTopic,
        requiredTopics: factSheet.requiredTopics,
        targetDurationSeconds: durationSeconds,
        estimatedDurationSeconds,
        requiresGrounding: factSheet.requiresGrounding,
        verifiedAvailable: factSheet.verifiedAvailable,
      });

      return {
        scriptText,
        spokenWords,
        estimatedDurationSeconds,
        withinTolerance,
        durationWarning:
          !withinTolerance && durationSeconds > 0
            ? `Estimated duration (${estimatedDurationSeconds}s) differs from requested target (${durationSeconds}s) after ${correctionAttempts} bounded refinement pass(es).`
            : undefined,
        detectedLanguage: explicitLanguage,
        qualityReport,
      };
    });

    return {
      targetPlatform: 'unified',
      generationMode: referenceBreakdowns.length > 0 ? 'reference_based' : 'preference_based',
      script: unifiedResult.scriptText,
      youtubeScript: unifiedResult.scriptText,
      instagramScript: unifiedResult.scriptText,
      facebookScript: unifiedResult.scriptText,
      spokenWords: unifiedResult.spokenWords,
      estimatedDurationSeconds: unifiedResult.estimatedDurationSeconds,
      targetDurationSeconds: durationSeconds,
      withinTolerance: unifiedResult.withinTolerance,
      durationWarning: unifiedResult.durationWarning,
      detectedLanguage: unifiedResult.detectedLanguage,
      sources: factSheet.sources,
      groundingStatus: {
        requiresGrounding: factSheet.requiresGrounding,
        verifiedAvailable: factSheet.verifiedAvailable,
        summary: factSheet.groundingSummary,
      },
      qualityReport: unifiedResult.qualityReport,
      telemetry: {
        ...telemetry,
        correctionAttempts,
        generationMs: Date.now() - startedAt,
      },
    };
  }

  if (target !== 'all') {
    const platformLabel =
      target === 'youtube'
        ? 'YouTube (engaging hook, clear structured value, visual cues, and subscribe CTA)'
        : target === 'instagram'
          ? 'Instagram Reels (ultra-fast 2-second hook, pattern interrupts, punchy spoken cadence, on-screen text cues, and save/share CTA)'
          : 'Facebook Video & Post (relatable story hook, scroll-stopping mid-roll, community discussion/share CTA)';

    let singleText = normalizeScriptResponse(
      await geminiJson(
        `${input.action} an original spoken final script specifically tailored for ${platformLabel}.${regenInstruction}${nicheGuidance}${durationStrategy}${HUMAN_NARRATION_RULES}${storyInstruction}${extraPersonalize}${topicDriftGuard}${languageInstruction}${toneInstruction}${strictCtaInstruction}${vocabInstruction}${refInstruction}${countryInstruction}${personalizationInstruction}${durationInstruction} Never copy references verbatim. Return JSON { "script": string } with labeled timestamped sections.` +
          ' Context JSON: ' +
          mergedContext,
        { maxOutputTokens, timeoutMs: 90000, responseSchema: SCRIPT_RESPONSE_SCHEMA }
      )
    );

    if (!validateOutputLanguage(singleText, languageCode).valid) {
      try {
        singleText = normalizeScriptResponse(
          await geminiJson(
            `CRITICAL LANGUAGE CORRECTION.\n${languageInstruction}\nRewrite strictly in ${explicitLanguage} (${languageCode}). Return JSON { "script": string }.\n\nDraft:\n${singleText}`,
            { maxOutputTokens, timeoutMs: 90000, responseSchema: SCRIPT_RESPONSE_SCHEMA }
          )
        );
      } catch {
        // leave error to validation check below
      }
      const postLang = validateOutputLanguage(singleText, languageCode);
      if (!postLang.valid) {
        throw new Error(`Language validation failed (${explicitLanguage}): ${postLang.reason}`);
      }
    }

    singleText = synchronizeScriptTimestamps(singleText, explicitLanguage, explicitTone, effectiveFormat, durationSeconds);
    const spokenWords = countSpokenWords(singleText);
    const estimatedDurationSeconds = estimateDurationSeconds(spokenWords, explicitLanguage, explicitTone, effectiveFormat);

    return {
      targetPlatform: target,
      script: singleText,
      spokenWords,
      estimatedDurationSeconds,
      targetDurationSeconds: durationSeconds,
      withinTolerance:
        durationSeconds > 0
          ? Math.abs(estimatedDurationSeconds - durationSeconds) / durationSeconds <= 0.05
          : true,
      detectedLanguage: explicitLanguage,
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
      `${input.action} an original content script package from ONE unified brief into THREE platform-tailored final scripts (plus a unified master script).${refInstruction}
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
  const topicText = String(brief.topic || brief.title || '').trim();
  const [ctx, trendingMatch] = await Promise.all([
    loadContext(scope),
    topicText
      ? queryTrendingItems({ keyword: topicText, sort: 'score', limit: 6 }).catch(() => null)
      : Promise.resolve(null),
  ]);
  const trendingHashtags = Array.from(
    new Set(
      (trendingMatch?.items || [])
        .flatMap((item) => item.hashtags || [])
        .map((h) => h.replace(/^#/, '').trim())
        .filter(Boolean)
    )
  ).slice(0, 12);

  const contextStr = JSON.stringify({
    ...brief,
    trendingHashtagsFromDb: trendingHashtags,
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

  const metaLang = String(brief.language || brief.languageCode || '').trim();
  const metaLangCode = normalizeLanguageCode(
    metaLang,
    typeof brief.languageScriptStyle === 'string' ? brief.languageScriptStyle : undefined
  );
  const metaLangInstruction = metaLang
    ? buildLanguageBalanceGuidance(
        getLanguageDisplayLabel(metaLang, metaLangCode),
        typeof brief.languageScriptStyle === 'string' ? brief.languageScriptStyle : undefined,
        typeof brief.languageMix === 'string' ? brief.languageMix : undefined
      )
    : '';

  return schema.parse(
    await geminiJson(
      `Generate platform-specific publishing metadata from the brief and final scripts for YouTube, Instagram Reels, and Facebook.${metaLangInstruction}
Return JSON with:
- "titles": 5 distinct high-CTR hook titles (under 100 chars each)
- "youtubeTitle": Best YouTube video title (under 100 chars)
- "youtubeDescription": Complete SEO-friendly YouTube description with summary, timestamps/chapters, and CTA
- "youtubeTags": Comma-separated YouTube tags
- "instagramCaption": Engaging Instagram Reel caption with hook, key value from personalization/topic, and CTA
- "instagramHashtags": 6-10 space-separated trending and topic-relevant Instagram hashtags starting with # (prioritize relevant tags from trendingHashtagsFromDb when provided)
- "instagramFirstComment": Conversation-starting pinned/first comment
- "facebookTitle": Punchy Facebook video/post headline
- "facebookDescription": Engaging Facebook Page video/post copy encouraging shares and comments
- "facebookHashtags": 4-6 space-separated trending and topic-relevant Facebook hashtags starting with #
Context JSON: ` + contextStr
    )
  );
}

const THUMB_STYLES = [
  'Bold high-contrast closeup photo, dramatic studio rim lighting, vivid focal subject, dark upper negative space',
  'Warm cinematic film still, expressive emotion, shallow depth of field, moody background gradient',
  'Clean editorial studio photo, crisp directional lighting, minimalist uncluttered backdrop',
];

async function fetchCreatorThumbnailImages(
  urls?: string[]
): Promise<Array<{ mimeType: string; data: string; buffer: Buffer }>> {
  const clean = (urls || [])
    .map((u) => u.trim())
    .filter((u) => /^https?:\/\//i.test(u))
    .slice(0, 3);
  if (!clean.length) return [];

  const results = await Promise.all(
    clean.map(async (u) => {
      try {
        const res = await fetch(u, { signal: AbortSignal.timeout(5000) });
        if (!res.ok) return null;
        const mimeType = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
        if (!mimeType.startsWith('image/')) return null;
        const buffer: Buffer = Buffer.from(await res.arrayBuffer());
        if (buffer.length < 500 || buffer.length > 4_000_000) return null;
        return { mimeType, data: buffer.toString('base64'), buffer };
      } catch {
        return null;
      }
    })
  );
  return results.filter((x): x is { mimeType: string; data: string; buffer: Buffer } => Boolean(x));
}

async function analyzeCreatorThumbsAndSwapPrompt(params: {
  creatorThumbs: Array<{ mimeType: string; data: string }>;
  userFaceImage: { mimeType: string; data: string } | null;
  userPrompt: string;
  script: string;
  topic: string;
  thumbMode: 'keep_layout' | 'merge_refs' | 'custom_only' | 'script_default';
  aspectRatio: '16:9' | '9:16' | '1:1';
}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || /^(fixture|mock|test)/i.test(apiKey) || !params.creatorThumbs.length) {
    return params.userPrompt;
  }
  const visionModels = ['gemini-3-flash-preview', 'gemini-3.5-flash-lite'];
  const faceNote = params.userFaceImage
    ? 'A final photo of the USER/CREATOR FACE is also attached: integrate that exact person face/identity and expression naturally into the subject position in place of the original reference person.'
    : '';
  const mergeNote =
    params.thumbMode === 'merge_refs' && params.creatorThumbs.length > 1
      ? `Blend ONLY the single strongest visual hook/composition cues across the ${params.creatorThumbs.length} attached creator thumbnails into ONE clean uncluttered scene.`
      : 'Preserve the exact framing, lighting mood, color contrast, camera angle, and visual style of the attached creator thumbnail while swapping only the topic details/props.';

  const formatDescription =
    params.aspectRatio === '16:9'
      ? '16:9 horizontal widescreen'
      : params.aspectRatio === '1:1'
        ? '1:1 square'
        : '9:16 vertical portrait';

  const parts: Array<Record<string, unknown>> = [
    ...params.creatorThumbs.map((t) => ({ inlineData: { mimeType: t.mimeType, data: t.data } })),
    ...(params.userFaceImage ? [{ inlineData: { mimeType: params.userFaceImage.mimeType, data: params.userFaceImage.data } }] : []),
    {
      text: `You are a YouTube & Instagram thumbnail director.
${mergeNote}
${faceNote}
Topic: "${params.topic}".
Script excerpt: "${params.script.slice(0, 600)}".
User custom direction: "${params.userPrompt || 'Recreate accurately for my script'}".
Write ONE crisp photography prompt (strictly 30-55 words, in ${formatDescription} framing) keeping the reference layout/colors intact with clear space for text and NO text/letters inside the background.`,
    },
  ];

  for (const model of visionModels) {
    try {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          signal: AbortSignal.timeout(25000),
          body: JSON.stringify({ contents: [{ parts }] }),
        }
      );
      if (!r.ok) continue;
      const d = (await r.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      const text = d.candidates?.[0]?.content?.parts?.at(-1)?.text?.trim();
      if (text && text.length > 15) return text;
    } catch {
      // Try fallback model
    }
  }
  return params.userPrompt;
}

export async function generateAutomationThumbnail(
  scope: Scope,
  input: {
    mode: 'custom' | 'concepts' | 'script_prompt';
    thumbMode?: 'keep_layout' | 'merge_refs' | 'custom_only' | 'script_default';
    prompt?: string;
    referenceImage?: string;
    referenceThumbUrls?: string[];
    aspectRatio: ThumbnailAspectRatio;
    platform?: 'youtube' | 'instagram' | 'facebook';
    contentType?: string;
    targetWidth?: number;
    targetHeight?: number;
    brief: Record<string, unknown>;
  },
  loadContext = loadCreatorContext
) {
  const preset = getThumbnailPreset(input.platform, input.contentType);
  const effectiveAspectRatio: ThumbnailAspectRatio = preset?.aspectRatio || input.aspectRatio;
  const blueprintAspectRatio = toBlueprintAspectRatio(effectiveAspectRatio);
  const targetDim = {
    w: input.targetWidth || preset?.width || ASPECT_DIMENSIONS[effectiveAspectRatio].w,
    h: input.targetHeight || preset?.height || ASPECT_DIMENSIONS[effectiveAspectRatio].h,
  };
  const safeZoneHint = preset?.safeZoneHint || '';
  const thumbMode = input.thumbMode || 'script_default';
  const [ctx, referenceBreakdowns, creatorThumbs] = await Promise.all([
    loadContext(scope),
    analyzeSelectedReferences(input.brief).catch(() => []),
    thumbMode === 'custom_only'
      ? Promise.resolve([])
      : fetchCreatorThumbnailImages(input.referenceThumbUrls),
  ]);
  const topic = String(input.brief.topic || input.brief.title || 'Your Video').trim() || 'Your Video';
  const finalScript = String(input.brief.script || '').trim();
  const refImg = input.referenceImage ? parseImageDataUri(input.referenceImage) : null;
  const refImgBuffer = refImg ? Buffer.from(refImg.data, 'base64') : undefined;
  const creatorThumbBuffers = creatorThumbs.map((t) => t.buffer);
  const creatorThumbParts = creatorThumbs.map(({ mimeType, data }) => ({ mimeType, data }));

  if (input.mode === 'script_prompt') {
    if (!finalScript && !topic) {
      throw new Error('Write or paste a Final Script (or topic) first so AI can draft a thumbnail prompt.');
    }
    const plan = await generateNicheThumbnailPlan({
      topic,
      script: finalScript,
      refsText: JSON.stringify(referenceBreakdowns),
      userCustomNote: typeof input.brief.customNote === 'string' ? input.brief.customNote : undefined,
      previousPrompt: typeof input.brief.previousPrompt === 'string' ? input.brief.previousPrompt : undefined,
      nicheName: typeof input.brief.niche === 'string' ? input.brief.niche : ctx.nicheBrief?.category || undefined,
      language: typeof input.brief.language === 'string' ? input.brief.language : undefined,
      tone: typeof input.brief.tone === 'string' ? input.brief.tone : undefined,
      targetAudience: typeof input.brief.targetAudience === 'string' ? input.brief.targetAudience : ctx.nicheBrief?.persona || undefined,
      platform: preset?.platform || input.platform,
      contentType: preset?.contentType || input.contentType,
      dimensionsLabel: `${targetDim.w}x${targetDim.h}`,
      safeZoneHint,
      aspectRatio: blueprintAspectRatio,
      variantCount: 1,
      hasUserFacePhoto: Boolean(refImg) || Boolean(input.brief.includeUserFace),
    });
    const fallbackH = topic.split(/\s+/).slice(0, 5).join(' ') || 'Watch Now';
    const headlineOptions = plan.headlineOptions?.length
      ? plan.headlineOptions
      : [plan.ideas[0].headline || fallbackH];
    return {
      prompt: plan.ideas[0].prompt,
      headline: headlineOptions[0] || plan.ideas[0].headline || fallbackH,
      headlineOptions,
      headlineRecommendation: plan.headlineRecommendation,
      detectedNiche: { id: plan.niche, styleName: plan.styleName },
      width: targetDim.w,
      height: targetDim.h,
      aspectRatio: effectiveAspectRatio,
      ideas: [],
    };
  }

  if (input.mode === 'custom') {
    const rawPrompt = String(input.prompt || '').trim();
    if (rawPrompt.length < 3 && !creatorThumbParts.length) {
      throw new Error('Enter a thumbnail prompt (at least 3 characters) or select a video reference thumbnail.');
    }
    const detectedCustomNiche = detectNicheFromText(
      `${topic} ${finalScript} ${rawPrompt}`
    );
    const bp = THUMBNAIL_NICHE_BLUEPRINTS[detectedCustomNiche];
    const effectiveRawPrompt =
      rawPrompt ||
      (thumbMode === 'merge_refs' && creatorThumbParts.length > 1
        ? `Combine the visual hooks of these ${creatorThumbParts.length} creator thumbnails cleanly for "${topic}"`
        : `Recreate the creator reference thumbnail layout for "${topic}", replacing subject & props cleanly`);

    let meta: { headline?: string; headlineOptions?: string[]; placement?: string; contrastStyle?: string; accent?: string } | null = null;
    try {
      const customLang = typeof input.brief.language === 'string' ? input.brief.language : 'English';
      meta = z
        .object({
          headline: z.string().trim().min(1).max(60),
          headlineOptions: z.array(z.string().trim().min(1).max(60)).min(1).max(3).optional(),
          placement: z.string().optional(),
          contrastStyle: z.string().optional(),
          accent: z.string().optional().catch(undefined),
        })
        .parse(
          await geminiJson(
            `Based on this thumbnail brief, script, and topic, return JSON with 3 DISTINCT 2-6 word high-CTR headline hooks in ${customLang} (use native Gujarati script for Gujarati, Devanagari for Hindi, never copy the full video title verbatim): { "headline": "strongest 2-6 word hook", "headlineOptions": ["option 1", "option 2", "option 3"], "placement": "top or bottom negative space", "contrastStyle": "bold high-contrast white/yellow over dark scrim", "accent": "#RRGGBB hex color" }. Context: ` +
              JSON.stringify({
                prompt: effectiveRawPrompt,
                topic,
                script: finalScript.slice(0, 1200),
                title: input.brief.title,
                language: customLang,
                platform: input.platform || preset?.platform,
                aspectRatio: effectiveAspectRatio,
              }).slice(0, 8000)
          )
        );
    } catch {
      meta = null;
    }

    let image = '';
    let source = '';
    let usedPrompt = effectiveRawPrompt;
    let imageWarning = '';

    const primaryRefBuf = refImgBuffer || creatorThumbBuffers[0];
    const extraRefBufs = refImgBuffer ? creatorThumbBuffers : creatorThumbBuffers.slice(1);

    if (refImg || creatorThumbParts.length) {
      const blendedPrompt = creatorThumbParts.length
        ? await analyzeCreatorThumbsAndSwapPrompt({
            creatorThumbs: creatorThumbParts,
            userFaceImage: refImg,
            userPrompt: effectiveRawPrompt,
            script: finalScript,
            topic,
            thumbMode,
            aspectRatio: blueprintAspectRatio,
          })
        : await describeReferenceImageForFlux(effectiveRawPrompt, refImg!);
      usedPrompt = blendedPrompt;
      const safeMargins =
        safeZoneHint ||
        (effectiveAspectRatio === '9:16'
          ? 'vertical 9:16 frame, hero anchored inside 4:5 center profile-grid safe bounds, clean dark upper negative space, no gibberish text'
          : 'widescreen 16:9 composition, clean dark negative space for bold headline typography, no gibberish text');
      try {
        image = await generateFluxImage(
          `${blendedPrompt.slice(0, 950)}. ${safeMargins}.`,
          effectiveAspectRatio,
          primaryRefBuf,
          extraRefBufs,
          true,
          targetDim
        );
        source =
          creatorThumbParts.length && refImg
            ? 'Cloudflare FLUX.1 schnell · Face Swap + Creator Layout'
            : creatorThumbParts.length
              ? 'Cloudflare FLUX.1 schnell · Creator Layout Match'
              : 'Cloudflare FLUX.1 schnell · Reference + Prompt';
      } catch (err) {
        imageWarning = (err as Error).message;
        if (refImg) {
          image = input.referenceImage!;
          source = 'Uploaded Reference Image';
        } else {
          source = 'Template fallback · Quota Reached';
        }
      }
    } else {
      const safeMargins =
        safeZoneHint ||
        (effectiveAspectRatio === '9:16'
          ? 'vertical 9:16 frame, hero centered inside 4:5 grid safe bounds, clean dark negative space, no gibberish text'
          : 'widescreen 16:9 composition, clean dark negative space, no gibberish text');
      const fluxPrompt = effectiveRawPrompt.length > 80 ? `${effectiveRawPrompt.slice(0, 950)}. ${safeMargins}.` : `${effectiveRawPrompt}. ${safeMargins}.`;
      usedPrompt = fluxPrompt;
      try {
        image = await generateFluxImage(fluxPrompt, effectiveAspectRatio, undefined, undefined, true, targetDim);
        source = 'Cloudflare FLUX.1 schnell · Custom Prompt';
      } catch (err) {
        imageWarning = (err as Error).message;
        source = 'Template fallback · Custom Prompt';
      }
    }

    const primaryCustomHeadline = meta?.headline || topic.split(/\s+/).slice(0, 5).join(' ');
    const customHeadlineOptions = Array.from(
      new Set([primaryCustomHeadline, ...(meta?.headlineOptions || [])].map((s) => s.trim()).filter(Boolean))
    ).slice(0, 3);

    return {
      detectedNiche: { id: bp.id, styleName: bp.styleName },
      width: targetDim.w,
      height: targetDim.h,
      aspectRatio: effectiveAspectRatio,
      headline: primaryCustomHeadline,
      headlineOptions: customHeadlineOptions,
      headlineRecommendation: {
        primary: primaryCustomHeadline,
        alternative: customHeadlineOptions[1],
        alternatives: customHeadlineOptions.slice(1),
        headlineOptions: customHeadlineOptions,
        placement: meta?.placement || safeZoneHint || 'Clean negative space opposite focal subject',
        contrastStyle: meta?.contrastStyle || 'High-contrast bold text with subtle dark backdrop scrim',
      },
      ideas: [
        {
          i: 0,
          headline: primaryCustomHeadline,
          headlineOptions: customHeadlineOptions,
          accent: meta?.accent || bp.defaultAccentHex,
          composition: 'studio' as const,
          prompt: usedPrompt,
          image,
          source,
          ratio: effectiveAspectRatio,
          width: targetDim.w,
          height: targetDim.h,
        },
      ],
      ...(imageWarning ? { warning: imageWarning } : {}),
    };
  }

  // 'concepts' mode: 3 structured Niche Blueprint variations grounded in Final Script & creator thumbnails
  let refDescription = '';
  if (creatorThumbParts.length) {
    refDescription = await analyzeCreatorThumbsAndSwapPrompt({
      creatorThumbs: creatorThumbParts,
      userFaceImage: refImg,
      userPrompt: input.prompt?.trim() || topic,
      script: finalScript,
      topic,
      thumbMode,
      aspectRatio: blueprintAspectRatio,
    });
  } else if (refImg) {
    refDescription = await describeReferenceImageForFlux(
      input.prompt?.trim() || topic,
      refImg
    );
  }

  const plan = await generateNicheThumbnailPlan({
    topic,
    script: finalScript,
    refsText: JSON.stringify(referenceBreakdowns),
    userCustomNote: input.prompt?.trim(),
    aspectRatio: blueprintAspectRatio,
    variantCount: 3,
    hasUserFacePhoto: Boolean(refImg),
    creatorLayoutHint: refDescription || undefined,
  });

  const primaryConceptRef = refImgBuffer || creatorThumbBuffers[0];
  const extraConceptRefs = refImgBuffer ? creatorThumbBuffers : creatorThumbBuffers.slice(1);
  let lastImgError = '';
  const ideas = await Promise.all(
    [0, 1, 2].map(async (i) => {
      const conceptItem = plan.ideas[i];
      const headline = conceptItem.headline;
      const fullPrompt = conceptItem.prompt;
      const fluxPrompt = i === 0 ? fullPrompt.slice(0, 1150) : conceptItem.compactPrompt;

      let image = '';
      const usedGeminiImage = false;
      try {
        image = await generateFluxImage(
          fluxPrompt,
          effectiveAspectRatio,
          i === 0 ? primaryConceptRef : undefined,
          i === 0 ? extraConceptRefs : undefined,
          true,
          targetDim
        );
      } catch (err) {
        lastImgError = (err as Error).message;
        image = '';
      }
      if (!image && refImg) {
        image = input.referenceImage!;
      }

      return {
        i,
        headline,
        accent: conceptItem.accent,
        composition: 'studio' as const,
        prompt: fullPrompt,
        image,
        source:
          (image
            ? usedGeminiImage
              ? `Gemini ${input.aspectRatio}${creatorThumbParts.length ? ' · Ref Layout' : ''}${refImg && i === 0 ? ' + Face' : ''}`
              : i === 0 && (refImg || creatorThumbParts.length)
                ? `FLUX.2${creatorThumbParts.length ? ' · Ref Layout' : ''}${refImg ? ' + Face' : ''}`
                : i === 0
                  ? 'FLUX.2'
                  : 'FLUX'
            : 'Template fallback') +
          ` · ${plan.styleName}`,
        ratio: input.aspectRatio,
      };
    })
  );

  return {
    ideas,
    suggestedPrompt: plan.ideas[0]?.prompt || '',
    detectedNiche: { id: plan.niche, styleName: plan.styleName },
    ...(lastImgError && ideas.some((x) => !x.image) ? { warning: lastImgError } : {}),
  };
}
