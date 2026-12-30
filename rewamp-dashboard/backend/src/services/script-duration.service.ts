/**
 * Duration, spoken-word counting, and timestamp synchronization utilities
 * for multi-language script generation.
 */

export function getNarrationWpm(
  language?: string,
  tone?: string,
  format?: string
): number {
  let wpm = 140;
  const lang = (language || '').toLowerCase();
  const t = (tone || '').toLowerCase();
  const f = (format || '').toLowerCase();

  if (lang.includes('hindi') || lang.includes('gujarati') || lang.includes('marathi') || lang.includes('tamil') || lang.includes('telugu') || lang.includes('bengali')) {
    wpm -= 8;
  }
  if (t.includes('emotional') || t.includes('dramatic') || t.includes('storytelling') || t.includes('inspirational')) {
    wpm -= 8;
  } else if (t.includes('energetic') || t.includes('humorous') || t.includes('witty')) {
    wpm += 8;
  }
  if (f.includes('documentary') || f.includes('podcast')) {
    wpm -= 5;
  } else if (f.includes('hook–value–cta') || f.includes('hook-value-cta')) {
    wpm += 5;
  }

  return Math.max(115, Math.min(165, wpm));
}

export function stripNonSpokenScriptText(script: string): string {
  if (!script) return '';
  return script
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return '';
      // Drop pure section headings like "## Hook", "**[00:00] Hook**", "**[00:00] પરિચય**", "---"
      if (/^#{1,6}\s+/.test(trimmed)) return '';
      if (/^[-*_]{3,}$/.test(trimmed)) return '';
      if (/^(\*\*|__)?\[?\d{1,2}:\d{2}(?:\s*[-–]\s*\d{1,2}:\d{2})?\]?(\*\*|__)?\s*[\p{L}\p{N}\s/&–()-]{1,48}(\*\*|__)?$/u.test(trimmed)) {
        return '';
      }
      // Strip inline [VISUAL: ...] / [ON-SCREEN: ...] / [00:00] / (pause) / Speaker: labels
      return trimmed
        .replace(/\[[^\]]*\]/g, ' ')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/\b\d{1,2}:\d{2}(?:\s*[-–]\s*\d{1,2}:\d{2})?\b/g, ' ')
        .replace(/^(?:\*\*|__)?(?:Host|Narrator|Speaker\s*\d*|Creator|Voiceover|VO|Anchor)(?:\*\*|__)?\s*:\s*/i, '')
        .replace(/[*_`~]/g, '');
    })
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countSpokenWords(script: string): number {
  const clean = stripNonSpokenScriptText(script);
  if (!clean) return 0;
  // Match Unicode letters/numbers/combining marks so Devanagari, Gujarati, Tamil, etc. count accurately
  const tokens = clean.match(/[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu);
  return tokens ? tokens.length : 0;
}

export function getTargetWordCount(
  durationSeconds: number,
  language?: string,
  tone?: string,
  format?: string
): number {
  const wpm = getNarrationWpm(language, tone, format);
  return Math.max(20, Math.round((durationSeconds / 60) * wpm));
}

export function estimateDurationSeconds(
  spokenWords: number,
  language?: string,
  tone?: string,
  format?: string
): number {
  if (spokenWords <= 0) return 0;
  const wpm = getNarrationWpm(language, tone, format);
  return Math.max(1, Math.round((spokenWords / wpm) * 60));
}

export function formatMmSs(totalSeconds: number): string {
  const sec = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function synchronizeScriptTimestamps(
  script: string,
  language?: string,
  tone?: string,
  format?: string,
  targetDurationSeconds?: number
): string {
  const lines = script.split('\n');
  const wpm = getNarrationWpm(language, tone, format);
  const totalWords = countSpokenWords(script);
  const rawTotalSec = Math.round((totalWords / wpm) * 60);
  const capTarget = targetDurationSeconds && targetDurationSeconds > 0 ? targetDurationSeconds : 0;
  // Proportionally scale timestamps only when spoken narration slightly exceeds targetDurationSeconds
  // so section start timestamps stay within [00:00, targetDurationSeconds - 2] without compressing normal scripts.
  const scaleFactor =
    capTarget > 0 && rawTotalSec > capTarget ? Math.max(0.75, (capTarget - 2) / rawTotalSec) : 1;

  let cumulativeWords = 0;
  let lastSec = -1;

  const nextTimestamp = (): string => {
    let currentSec = Math.round(((cumulativeWords / wpm) * 60) * scaleFactor);
    if (capTarget > 0) {
      currentSec = Math.min(currentSec, Math.max(0, capTarget - 2));
    }
    if (lastSec >= 0 && currentSec <= lastSec) {
      currentSec = capTarget > 0 ? Math.min(Math.max(0, capTarget - 1), lastSec + 1) : lastSec + 1;
    }
    lastSec = currentSec;
    const mm = String(Math.floor(currentSec / 60)).padStart(2, '0');
    const ss = String(currentSec % 60).padStart(2, '0');
    return `[${mm}:${ss}]`;
  };

  return lines
    .map((line) => {
      const tsMatch = line.match(/^(\s*(?:\*\*)?)\[\d{1,2}:\d{2}(?:\s*[-–]\s*\d{1,2}:\d{2})?\](.*)$/);
      if (tsMatch) {
        const ts = nextTimestamp();
        cumulativeWords += countSpokenWords(tsMatch[2]);
        return `${tsMatch[1]}${ts}${tsMatch[2]}`;
      }
      const headingMatch = line.match(/^(\s*#{1,3}\s+)(.+)$/);
      if (headingMatch && !/\[\d{1,2}:\d{2}\]/.test(line)) {
        const ts = nextTimestamp();
        return `${headingMatch[1]}${ts} ${headingMatch[2]}`;
      }
      cumulativeWords += countSpokenWords(line);
      return line;
    })
    .join('\n');
}
