/**
 * Niche-aware writing guidance, contextual multi-tone progression,
 * and zero-token deterministic script quality validation.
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

export function buildNicheWritingGuidance(niche: string, format: string): string {
  const n = `${niche} ${format}`.toLowerCase();

  if (/emotion|story|drama|love|relationship|heartbreak|fiction/.test(n)) {
    return ' NICHE & FORMAT STYLE (Storytelling): Write a genuine narrative with memorable, relatable characters, clear motivations, a believable setting, natural dialogue, rising emotional conflict, and a meaningful resolution. Do NOT write a generic commentary monologue.';
  }
  if (/psycholog|behavior|mindset|mental/.test(n)) {
    return ' NICHE & FORMAT STYLE (Human Psychology): Ground insights in relatable everyday human situations and emotional depth. Never fabricate fake studies, statistics, or scientific claims; distinguish clearly between observable patterns and personal reflection.';
  }
  if (/financ|money|invest|stock|wealth|tax|business/.test(n)) {
    return ' NICHE & FORMAT STYLE (Finance): Deliver practical, accurate explanations with relatable real-world examples and clear, actionable takeaways. Never invent statistics or guaranteed returns.';
  }
  if (/tech|ai|software|coding|gadget|app/.test(n)) {
    return ' NICHE & FORMAT STYLE (Technology): Use clear, jargon-free explanations, practical demonstrations, and honest comparisons.';
  }
  if (/educat|tutorial|step-by-step|learn|science|history/.test(n)) {
    return ' NICHE & FORMAT STYLE (Education): Structure ideas progressively from curiosity hook to clear step-by-step understanding and a rewarding payoff.';
  }
  if (/entertain|comedy|roast|vlog|fun/.test(n)) {
    return ' NICHE & FORMAT STYLE (Entertainment): Prioritize sharp comedic timing, unexpected turns, engaging situations, and a strong payoff.';
  }

  return ` NICHE & FORMAT STYLE (${niche || 'Creator'}): Adapt structure, examples, and pacing specifically to ${niche || 'this topic'} and the "${format || 'spoken'}" format with authentic creator voice.`;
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
  ' HUMAN NARRATION & ACCURACY: Speak like a real human on camera—vary sentence length, use natural spoken phrasing, smooth transitions, and curiosity gaps that pay off. Never use robotic AI filler ("In today\'s fast-paced world", "Let\'s dive in", "Without further ado"), excessive metaphors, or fabricated statistics/quotes. Clearly distinguish facts, opinions, and fictional story events.';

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
