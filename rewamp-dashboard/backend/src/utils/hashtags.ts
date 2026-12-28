/**
 * Shared hashtag normalization and caption/description merging utilities.
 */

const EXISTING_HASHTAG_RE = /#([\p{L}\p{N}\p{M}_]+)/gu;

/**
 * Normalizes raw hashtag input (array, comma-separated string, or space-separated string)
 * into a deduplicated array of `#tag` strings, preserving first-occurrence casing and Unicode.
 */
export function normalizeHashtagList(
  input: string | string[] | null | undefined
): string[] {
  if (!input) return [];

  let rawItems: string[];
  if (Array.isArray(input)) {
    rawItems = input.map((item) => (typeof item === 'string' ? item : String(item ?? '')));
  } else if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return [];
    rawItems = trimmed.includes(',') ? trimmed.split(',') : trimmed.split(/\s+/);
  } else {
    return [];
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of rawItems) {
    const cleaned = raw.trim().replace(/^#+/, '').replace(/\s+/g, '');
    if (!cleaned) continue;

    const lower = cleaned.toLowerCase();
    if (seen.has(lower)) continue;

    seen.add(lower);
    result.push(`#${cleaned}`);
  }

  return result;
}

/**
 * Formats raw hashtag input into a single space-separated string of `#tag`s.
 */
export function formatHashtags(
  input: string | string[] | null | undefined
): string {
  return normalizeHashtagList(input).join(' ');
}

/**
 * Appends normalized hashtags to a caption/description, skipping any hashtags
 * already present in the text (case-insensitive) and preserving original formatting.
 */
export function appendHashtagsToText(
  text: string | null | undefined,
  hashtags: string | string[] | null | undefined
): string {
  const base = text ?? '';
  const normalized = normalizeHashtagList(hashtags);
  if (normalized.length === 0) return base;

  const existingLower = new Set<string>();
  for (const match of base.matchAll(EXISTING_HASHTAG_RE)) {
    if (match[1]) {
      existingLower.add(match[1].toLowerCase());
    }
  }

  const toAppend = normalized.filter((tag) => !existingLower.has(tag.slice(1).toLowerCase()));
  if (toAppend.length === 0) return base;

  const trimmedBase = base.trimEnd();
  if (!trimmedBase) return toAppend.join(' ');

  return `${trimmedBase}\n\n${toAppend.join(' ')}`;
}
