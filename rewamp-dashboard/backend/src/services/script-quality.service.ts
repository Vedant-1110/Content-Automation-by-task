/**
 * Duration-tiered strategy, niche-aware writing guidance, contextual multi-tone progression,
 * mixed-language balance, and zero-token deterministic script quality validation.
 */

const ROBOTIC_AI_PHRASES = [
  "in today's fast-paced world",
  'without further ado',
  'buckle up',
  'let us dive right in',
  "let's dive in",
  'delve into',
  'game-changer',
  'tapestry of',
  'testament to',
  'unlock your full potential',
];

const CLICHE_OPENERS = [
  'have you ever wondered',
  'in today\'s video',
  'you won\'t believe what happens next',
  'hello everyone',
  'welcome back to my channel',
  'today we are going to discuss',
  'let\'s dive into today\'s topic',
];

const HYPE_UNSUPPORTED_PHRASES = [
  'completely free',
  '100% guaranteed',
  'guaranteed returns',
  'guaranteed professional quality',
  'instantaneous results',
  'effortless production',
  'overnight success',
];

const MECHANICAL_TRANSITIONS = [
  'now let\'s move to the next point',
  'now let us move to the next point',
  'but wait, there\'s more',
  'but wait there is more',
  'coming to the next section',
  'as we discussed earlier',
  'moving on to the next',
];

export function buildDurationStrategyGuidance(durationSeconds: number): string {
  if (!durationSeconds || durationSeconds <= 0) {
    return ' PACING STRATEGY: Open with a strong hook, build logical momentum, and land a satisfying payoff.';
  }
  const mm = String(Math.floor(durationSeconds / 60)).padStart(2, '0');
  const ss = String(durationSeconds % 60).padStart(2, '0');
  const capLabel = `[${mm}:${ss}]`;
  const boundRule = ` Every timestamp MUST stay strictly within [00:00] to ${capLabel}, and the conclusion, CTA, and signature tagline MUST all finish within ${durationSeconds} seconds.`;

  if (durationSeconds <= 90) {
    return ` DURATION STRATEGY (Short <= ${durationSeconds}s): Deliver an immediate 0–5 second hook, tight context, focused core explanation, clear takeaway, and natural ending.${boundRule}`;
  }
  if (durationSeconds <= 180) {
    return ` DURATION STRATEGY (1–3 min): Open with a sharp topic-specific hook, provide just enough context without over-explaining, develop 1–2 concrete examples or story beats with natural transitions, and end with a strong, earned conclusion.${boundRule}`;
  }
  if (durationSeconds <= 420) {
    return ` DURATION STRATEGY (5 min): Develop multiple connected ideas or narrative shifts, weave curiosity-building transitions between beats, ground each point with concrete examples/details, and avoid repeating the same point.${boundRule}`;
  }
  if (durationSeconds <= 720) {
    return ` DURATION STRATEGY (10 min): Build a substantial, engaging narrative arc with logical progression across sections, introduce fresh insights, evolving stakes, or emotional shifts in every section, and never stretch a thin idea with filler.${boundRule}`;
  }
  return ` DURATION STRATEGY (15 min): Craft a comprehensive, deeply engaging multi-section experience with smooth transitions, callbacks to the opening hook, rising stakes or progressive depth across chapters, and a deeply satisfying resolution that pays off the central question.${boundRule}`;
}

export function buildNicheWritingGuidance(niche: string, format: string): string {
  const n = `${niche} ${format}`.toLowerCase();
  const isAutoFormat = !format || /auto/i.test(format);
  const autoFormatHint = isAutoFormat
    ? ' FORMAT SELECTION (Auto): Choose the single most fitting format (Storytelling, Educational explanation, Documentary narration, Tutorial, Case study, Conversational presentation, Character dialogue, List-based, Problem-and-solution, or Analytical commentary) based on the topic, niche, and duration, and keep it consistent throughout.'
    : ` FORMAT: Follow the "${format}" format consistently throughout the script.`;

  if (/emotion|story|drama|love|relationship|heartbreak|fiction/.test(n)) {
    return ` NICHE & FORMAT STYLE (Emotional Stories): Write a genuine narrative with memorable, relatable characters, clear motivations, believable settings, natural dialogue, foreshadowing, rising emotional conflict, and a meaningful resolution. Do NOT write a generic commentary monologue.${autoFormatHint}`;
  }
  if (/psycholog|behavior|mindset|mental/.test(n)) {
    return ` NICHE & FORMAT STYLE (Human Psychology): Ground insights in relatable everyday human situations and emotional depth. Never fabricate fake studies, statistics, or scientific claims; distinguish clearly between observable patterns and personal reflection.${autoFormatHint}`;
  }
  if (/financ|money|invest|stock|wealth|tax/.test(n)) {
    return ` NICHE & FORMAT STYLE (Finance): Deliver clear, balanced, accurate explanations with practical real-world examples and clear takeaways. Never invent statistics, historical returns, or guaranteed financial outcomes.${autoFormatHint}`;
  }
  if (/business|startup|marketing|entrepreneur|career|sales/.test(n)) {
    return ` NICHE & FORMAT STYLE (Business): Provide actionable insights, real-world reasoning, and structured explanations grounded in practical trade-offs rather than generic hustle clichés.${autoFormatHint}`;
  }
  if (/tech|ai|software|coding|gadget|app/.test(n)) {
    return ` NICHE & FORMAT STYLE (Technology): Use clear, jargon-free explanations, practical use cases, concrete demonstrations, and honest comparisons.${autoFormatHint}`;
  }
  if (/educat|tutorial|step-by-step|learn|science|history/.test(n)) {
    return ` NICHE & FORMAT STYLE (Education): Structure ideas from a curiosity-driven hook through understandable concepts, concrete examples, and logical learning progression to a rewarding payoff.${autoFormatHint}`;
  }
  if (/entertain|comedy|roast|vlog|fun/.test(n)) {
    return ` NICHE & FORMAT STYLE (Entertainment): Prioritize originality, sharp timing, emotional engagement, humor, and unexpected but logical developments.${autoFormatHint}`;
  }
  if (/lifestyle|health|fitness|travel|daily|productivity/.test(n)) {
    return ` NICHE & FORMAT STYLE (Lifestyle): Use relatable everyday experiences, practical value, and natural conversational presentation.${autoFormatHint}`;
  }

  return ` NICHE & FORMAT STYLE (${niche || 'Creator'}): Adapt structure, examples, and pacing specifically to ${niche || 'this topic'} with an authentic creator voice.${autoFormatHint}`;
}

import { stripNonSpokenScriptText } from './script-duration.service.js';

export type CanonicalLanguageCode = 'en' | 'hi' | 'gu' | 'gu-Latn' | 'hinglish' | 'other';

export function normalizeLanguageCode(
  language?: string,
  scriptStyle?: string
): CanonicalLanguageCode {
  const raw = (language || '').trim().toLowerCase();
  if (!raw || raw === 'en' || raw === 'english') return 'en';
  if (raw === 'gu-latn' || raw === 'roman gujarati' || raw === 'gujarati roman' || raw === 'gujarati_roman') {
    return 'gu-Latn';
  }
  if (raw === 'gu' || raw.includes('gujarati') || raw.includes('ગુજરાતી')) {
    return scriptStyle === 'roman' ? 'gu-Latn' : 'gu';
  }
  if (raw === 'hinglish' || raw.includes('hinglish')) return 'hinglish';
  if (raw === 'hi' || raw === 'hindi' || raw.includes('hindi')) return 'hi';
  return 'other';
}

export function getLanguageDisplayLabel(language?: string, code?: CanonicalLanguageCode): string {
  const resolved = code || normalizeLanguageCode(language);
  if (resolved === 'en') return 'English';
  if (resolved === 'hi') return 'Hindi';
  if (resolved === 'gu') return 'Gujarati';
  if (resolved === 'gu-Latn') return 'Roman Gujarati';
  if (resolved === 'hinglish') return 'Hinglish';
  return (language || 'English').trim();
}

export function buildLanguageBalanceGuidance(
  language: string,
  _scriptStyle?: string,
  _languageMix?: string
): string {
  const lang = language.trim();
  if (!lang) return '';
  const code = normalizeLanguageCode(lang);

  if (code === 'en') {
    return ' STRICT LANGUAGE (en / English): Write 100% in natural, fluent English ONLY. Do NOT include any Hindi, Gujarati, Hinglish, or Romanized Hindi words or sentences anywhere in the script.';
  }

  if (code === 'gu') {
    return ` STRICT LANGUAGE (gu / Gujarati):
You must generate the complete spoken script in natural, conversational Gujarati using Gujarati script (ગુજરાતી લિપિ).
Use Gujarati vocabulary, grammar, sentence structure and expressions appropriate for native Gujarati speakers.
Do not generate Hindi sentences.
Do not use Devanagari script.
Do not generate Hinglish.
Do not write Gujarati using English letters unless Roman Gujarati has been explicitly selected.
The hook, introduction, main content, examples, transitions, conclusion and call to action must all be in Gujarati.
English brand names and necessary technical terms may be retained where natural.
The language of the reference material, saved profile preferences, or topic title must never override the selected Gujarati output language.`;
  }

  if (code === 'gu-Latn') {
    return ` STRICT LANGUAGE (gu-Latn / Roman Gujarati):
You must generate the complete spoken script in natural, conversational Gujarati written using English (Roman) letters (for example: "Shu tame kyarey vicharyu chhe ke dar mahine kamani karva chhata pan tamara paisa kem bachta nathi?").
Do NOT use Devanagari script, do NOT use Gujarati Unicode script, and do NOT switch into Hindi or Hinglish ("kya", "nahi", "aap", "kaise"). Keep Gujarati grammar and expressions (e.g. "chhe", "tame", "aapne", "kevi rite", "kem").`;
  }

  if (code === 'hi') {
    return ` STRICT LANGUAGE (hi / Hindi): Write 100% in natural, fluent Hindi using Devanagari script (हिन्दी). English brand names and necessary technical terms may be retained where natural. The language of reference material or saved profile preferences must never override the selected Hindi output language.`;
  }

  if (code === 'hinglish' || lang.toLowerCase().includes('hinglish')) {
    return ` STRICT LANGUAGE (Hinglish): Write 100% in Hinglish — a natural conversational mixture of Hindi and English. Automatically choose an appropriate language balance based on the topic, audience, and selected tone. Mix languages naturally as a real speaker would—never translate common technical/everyday English terms awkwardly, and NEVER repeat the same sentence in both languages.`;
  }

  return ` STRICT LANGUAGE (${code} / ${lang}): Write 100% in ${lang}. Mix languages naturally as a real speaker would—never translate common technical/everyday English terms awkwardly, and NEVER repeat the same sentence in both languages. The language of reference material must never override the selected output language.`;
}

export interface LanguageValidationResult {
  valid: boolean;
  reason?: string;
  stats: {
    gujaratiChars: number;
    devanagariChars: number;
    latinChars: number;
  };
}

export function validateOutputLanguage(
  script: string,
  codeOrLanguage: CanonicalLanguageCode | string
): LanguageValidationResult {
  const code = normalizeLanguageCode(String(codeOrLanguage));
  const spoken = stripNonSpokenScriptText(script);
  const gujaratiChars = (spoken.match(/[\u0A80-\u0AFF]/g) || []).length;
  const devanagariChars = (spoken.match(/[\u0900-\u097F]/g) || []).length;
  const latinChars = (spoken.match(/[A-Za-z]/g) || []).length;
  const totalAlpha = Math.max(1, gujaratiChars + devanagariChars + latinChars);

  const stats = { gujaratiChars, devanagariChars, latinChars };

  if (code === 'en') {
    const hasRomanHindi = /\b(aap|nahi|karo|toh|kya|kaise|bhai|yaar|rahe ho|hota hai|kyunki)\b/i.test(spoken);
    if (devanagariChars > 0 || gujaratiChars > 0 || hasRomanHindi) {
      return { valid: false, reason: 'English script contained non-English or Hindi/Hinglish words.', stats };
    }
    return { valid: true, stats };
  }

  if (code === 'gu') {
    const devanagariRatio = devanagariChars / totalAlpha;
    if (devanagariChars > 3 || devanagariRatio > 0.05) {
      return {
        valid: false,
        reason: `Output contained Devanagari/Hindi characters (${devanagariChars}) instead of Gujarati script.`,
        stats,
      };
    }
    const gujaratiRatio = gujaratiChars / totalAlpha;
    const minGujChars = spoken.length < 40 ? 6 : 20;
    if (gujaratiChars < minGujChars || gujaratiRatio < 0.45) {
      return {
        valid: false,
        reason: `Spoken content was not predominantly Gujarati Unicode script (gujaratiRatio=${gujaratiRatio.toFixed(2)}).`,
        stats,
      };
    }
    return { valid: true, stats };
  }

  if (code === 'gu-Latn') {
    if (devanagariChars > 0 || gujaratiChars > 0) {
      return {
        valid: false,
        reason: 'Roman Gujarati must use English (Roman) letters, not Devanagari or Gujarati script.',
        stats,
      };
    }
    const hindiOnlyHits = (spoken.match(/\b(kya|kaise|kyunki|nahi|aapka|mera|humara|hota hai|karna chahiye)\b/gi) || []).length;
    const gujaratiMarkers = (spoken.match(/\b(chhe|che|tame|tamne|tamara|tamaru|aapne|aapde|kevi|kem|nathi|hoy|pan|ane|mate|karvi|karvu)\b/gi) || []).length;
    if (hindiOnlyHits > gujaratiMarkers + 1) {
      return {
        valid: false,
        reason: 'Roman Gujarati output drifted into Roman Hindi/Hinglish vocabulary.',
        stats,
      };
    }
    if (spoken.split(/\s+/).filter(Boolean).length >= 8 && gujaratiMarkers === 0) {
      return {
        valid: false,
        reason: 'Roman Gujarati output lacked Gujarati phrasing markers and appeared to be another language.',
        stats,
      };
    }
    return { valid: true, stats };
  }

  if (code === 'hi') {
    const devanagariRatio = devanagariChars / totalAlpha;
    const minHindiChars = spoken.length < 40 ? 6 : 20;
    if (devanagariChars < minHindiChars || devanagariRatio < 0.4) {
      return {
        valid: false,
        reason: `Hindi output must be written naturally in Devanagari script (devanagariRatio=${devanagariRatio.toFixed(2)}).`,
        stats,
      };
    }
    return { valid: true, stats };
  }

  if (code === 'hinglish') {
    const devanagariRatio = devanagariChars / totalAlpha;
    if (devanagariChars > 8 && devanagariRatio > 0.25) {
      return {
        valid: false,
        reason: 'Hinglish output should use Roman script rather than heavy Devanagari.',
        stats,
      };
    }
    return { valid: true, stats };
  }

  return { valid: true, stats };
}

export function buildToneProgressionGuidance(tone: string): string {
  const parts = tone
    .split(/[,/&+]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (parts.length <= 1) {
    return ` STRICT TONE: Deliver the script naturally in a "${tone || 'Conversational'}" tone without forced sarcasm, unrequested insults, or repetitive catchphrases.`;
  }

  return ` CONTEXTUAL MULTI-TONE ARC (${parts.join(' → ')}): Progress naturally through [${parts.join(', ')}] across the script's narrative beats instead of forcing every emotion into every paragraph. Establish context first, build tension/humor at fitting moments, peak during conflict, and land a coherent emotional resolution.`;
}

export const HUMAN_NARRATION_RULES =
  ' HUMAN NARRATION & HOOKS: Speak like a real creator on camera—vary sentence length, use conversational phrasing, smooth transitions, and curiosity gaps that genuinely pay off (no artificial cliffhangers at fixed intervals). Choose a fresh hook strategy (surprising question, relatable problem, unexpected situation, emotional moment, contradiction, or direct value) and avoid cliché openers ("Have you ever wondered?", "Imagine this...", "In today\'s video...", "You won\'t believe what happens next") and robotic AI filler ("In today\'s fast-paced world", "Let\'s dive in", "Without further ado"). Avoid generic "like, share, comment, and subscribe" spam; never force a promotional CTA into an emotional ending. Never fabricate statistics, studies, quotes, or financial returns.';

export interface QualityCheckResult {
  passed: boolean;
  issues: string[];
}

export function validateScriptQuality(
  script: string,
  topic: string
): QualityCheckResult {
  const issues: string[] = [];
  const lower = script.toLowerCase();

  const foundFiller = ROBOTIC_AI_PHRASES.filter((phrase) => lower.includes(phrase));
  if (foundFiller.length > 0) {
    issues.push(`Remove robotic AI filler phrases: ${foundFiller.join(', ')}`);
  }

  const first300 = lower.slice(0, 300);
  const foundClicheOpener = CLICHE_OPENERS.filter((phrase) => first300.includes(phrase));
  if (foundClicheOpener.length > 0) {
    issues.push(`Replace cliché opening phrase (${foundClicheOpener.join(', ')}) with a sharper topic-specific hook.`);
  }

  const foundHype = HYPE_UNSUPPORTED_PHRASES.filter((phrase) => lower.includes(phrase));
  if (foundHype.length > 0) {
    issues.push(`Remove unsupported hype claims: ${foundHype.join(', ')}`);
  }

  const foundMechanical = MECHANICAL_TRANSITIONS.filter((phrase) => lower.includes(phrase));
  if (foundMechanical.length > 0) {
    issues.push(`Replace mechanical transition phrases (${foundMechanical.join(', ')}) with natural narrative/logical bridges.`);
  }

  // Check for repeated non-trivial sentences
  const sentences = script
    .replace(/\[[^\]]*\]/g, ' ')
    .split(/[.!?।\n]+/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length > 25);
  const seen = new Set<string>();
  let duplicates = 0;
  for (const s of sentences) {
    if (seen.has(s)) duplicates += 1;
    seen.add(s);
  }
  if (duplicates >= 2) {
    issues.push('Remove repeated sentences and redundant phrasing.');
  }

  // Check topic relevance (at least one significant topic word present)
  const stop = new Set(['the', 'and', 'for', 'with', 'about', 'how', 'why', 'what', 'your', 'this', 'that']);
  const topicWords = topic
    .toLowerCase()
    .split(/[\s,&/–-]+/)
    .filter((w) => w.length > 3 && !stop.has(w));
  if (topicWords.length > 0 && !topicWords.some((w) => lower.includes(w))) {
    issues.push(`Ensure the script stays directly grounded in the topic "${topic}".`);
  }

  return {
    passed: issues.length === 0,
    issues,
  };
}

export function buildNewsReportingGuidance(isNews: boolean, verifiedAvailable: boolean): string {
  if (!isNews) return '';
  const dataNote = verifiedAvailable
    ? 'Use ONLY the verified figures, dates, and comparisons from the internal Fact Sheet.'
    : 'Because live release numbers could not be verified externally, explicitly note that viewers should confirm live release numbers from official sources (e.g., BEA/BLS/Fed/RBI) and NEVER invent recent percentages, dates, or prices.';
  return ` NEWS REPORTING STRUCTURE: Lead in the opening 20 seconds with what happened, when, why it matters, and actual figures vs expectations where verified—do NOT waste the first minutes defining basic terms before giving the news. Clearly separate confirmed facts, background context, market expectations, and possible scenarios (never present hypothetical outcomes as certainties). Keep delivery authoritative and clear without excessive sensationalism. ${dataNote}`;
}

export function checkRequiredTopicCoverage(script: string, requiredTopics: string[]): string[] {
  if (!requiredTopics.length) return [];
  const lower = script.toLowerCase();
  return requiredTopics.filter((entity) => {
    const clean = entity.toLowerCase().trim();
    return clean.length >= 2 && !lower.includes(clean);
  });
}

export function detectCrossSectionRepetition(script: string): string[] {
  const stop = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'about', 'have', 'been', 'will', 'when', 'what', 'into', 'more', 'they', 'their', 'which', 'also', 'than', 'then', 'because', 'while']);
  const sentences = script
    .replace(/\[[^\]]*\]/g, ' ')
    .split(/[.!?।\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 45);

  const tokenSets = sentences.map((s) => {
    const toks = s
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 4 && !stop.has(w));
    return new Set(toks);
  });

  const repeated: string[] = [];
  for (let i = 0; i < tokenSets.length; i++) {
    if (tokenSets[i].size < 5) continue;
    for (let j = i + 2; j < tokenSets.length; j++) {
      if (tokenSets[j].size < 5) continue;
      let inter = 0;
      for (const tok of tokenSets[i]) {
        if (tokenSets[j].has(tok)) inter += 1;
      }
      const union = tokenSets[i].size + tokenSets[j].size - inter;
      const jaccard = union > 0 ? inter / union : 0;
      if (jaccard >= 0.58) {
        repeated.push(sentences[j].slice(0, 90));
        break;
      }
    }
    if (repeated.length >= 3) break;
  }
  return repeated;
}

export interface FinalQualityEvaluation {
  overallScore: number;
  factors: {
    factualReliabilityOrConsistency: number;
    narrativeContinuity: number;
    informationProgression: number;
    audienceRetention: number;
    nicheAndTopicRelevance: number;
    naturalSpeakingStyle: number;
    durationAndTimestampConsistency: number;
    topicCoverageAndConclusion: number;
  };
  criticalIssues: string[];
}

export function evaluateFinalScriptQuality(params: {
  script: string;
  topic: string;
  requiredTopics: string[];
  targetDurationSeconds: number;
  estimatedDurationSeconds: number;
  requiresGrounding: boolean;
  verifiedAvailable: boolean;
}): FinalQualityEvaluation {
  const baseCheck = validateScriptQuality(params.script, params.topic);
  const missingTopics = checkRequiredTopicCoverage(params.script, params.requiredTopics);
  const repetitions = detectCrossSectionRepetition(params.script);

  const durationDiffRatio =
    params.targetDurationSeconds > 0
      ? Math.abs(params.estimatedDurationSeconds - params.targetDurationSeconds) /
        params.targetDurationSeconds
      : 0;

  const criticalIssues: string[] = [];
  if (missingTopics.length > 0) {
    criticalIssues.push(`Missing required topic coverage: ${missingTopics.join(', ')}`);
  }
  if (repetitions.length > 0) {
    criticalIssues.push(`Repeated/redundant explanations detected across sections (${repetitions.length})`);
  }
  if (durationDiffRatio > 0.08) {
    criticalIssues.push(
      `Estimated duration (${params.estimatedDurationSeconds}s) differs from target (${params.targetDurationSeconds}s) by ${Math.round(durationDiffRatio * 100)}%`
    );
  }
  for (const issue of baseCheck.issues) {
    criticalIssues.push(issue);
  }

  const factualScore = !params.requiresGrounding ? 92 : params.verifiedAvailable ? 90 : 70;
  const continuityScore = repetitions.length === 0 ? 92 : Math.max(60, 90 - repetitions.length * 12);
  const progressionScore = repetitions.length === 0 ? 90 : Math.max(58, 88 - repetitions.length * 12);
  const retentionScore = baseCheck.issues.some((i) => i.includes('cliché')) ? 74 : 90;
  const relevanceScore = missingTopics.length === 0 ? 95 : Math.max(55, 92 - missingTopics.length * 15);
  const styleScore = baseCheck.issues.some((i) => i.includes('robotic')) ? 72 : 90;
  const durationScore = durationDiffRatio <= 0.05 ? 96 : Math.max(50, Math.round((1 - durationDiffRatio) * 100));
  const coverageScore = missingTopics.length === 0 ? 94 : Math.max(50, 90 - missingTopics.length * 15);

  const overallScore = Math.round(
    factualScore * 0.20 +
      continuityScore * 0.15 +
      progressionScore * 0.15 +
      retentionScore * 0.10 +
      relevanceScore * 0.10 +
      styleScore * 0.10 +
      durationScore * 0.10 +
      coverageScore * 0.10
  );

  return {
    overallScore,
    factors: {
      factualReliabilityOrConsistency: factualScore,
      narrativeContinuity: continuityScore,
      informationProgression: progressionScore,
      audienceRetention: retentionScore,
      nicheAndTopicRelevance: relevanceScore,
      naturalSpeakingStyle: styleScore,
      durationAndTimestampConsistency: durationScore,
      topicCoverageAndConclusion: coverageScore,
    },
    criticalIssues,
  };
}
