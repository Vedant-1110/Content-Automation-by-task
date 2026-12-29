import { useMemo, useState } from 'react';
import { Check, Copy, RotateCcw, Sparkles } from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { Button, ErrorState, Input } from '../../../components/ui';
import type { ComposerDraftState } from '../types';

const DURATION_PRESETS = [
  { label: '15 seconds', value: 15 },
  { label: '30 seconds', value: 30 },
  { label: '45 seconds', value: 45 },
  { label: '60 seconds', value: 60 },
  { label: '90 seconds', value: 90 },
  { label: '2 minutes', value: 120 },
  { label: '3 minutes', value: 180 },
  { label: '5 minutes', value: 300 },
  { label: '8 minutes', value: 480 },
  { label: '10 minutes', value: 600 },
  { label: '15 minutes', value: 900 },
];

const LANGUAGES = [
  'English',
  'Hindi',
  'Hinglish',
  'Gujarati',
  'Roman Gujarati',
  'Marathi',
  'Tamil',
  'Telugu',
  'Bengali',
  'Punjabi',
  'Kannada',
  'Malayalam',
  'Urdu',
  'Custom',
];

const TONES = [
  'Conversational',
  'Professional',
  'Educational',
  'Friendly',
  'Authoritative',
  'Informative',
  'Energetic',
  'Humorous',
  'Witty',
  'Motivational',
  'Emotional',
  'Inspirational',
  'Analytical',
  'Persuasive',
  'Dramatic',
  'Casual',
  'Storytelling',
  'Investigative',
  'News Anchor',
  'Custom',
];

const SCRIPT_FORMATS = [
  'Auto — AI Recommended',
  'Talking Head',
  'Problem–Solution',
  'Hook–Value–CTA',
  'Storytelling',
  'Educational Explainer',
  'Myth vs Reality',
  'Comparison',
  'Listicle',
  'Case Study',
  'News and Trending Updates',
  'Step-by-Step Tutorial',
  'Question and Answer',
  'Podcast Style',
  'Faceless Video / Voiceover',
  'Documentary Style',
  'Custom',
];

function formatMmSs(totalSeconds: number): string {
  const sec = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function getInternalWpm(language?: string, tone?: string, format?: string): number {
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

function countSpokenWords(text: string): number {
  if (!text) return 0;
  const clean = text
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return '';
      if (/^#{1,6}\s+/.test(trimmed) || /^[-*_]{3,}$/.test(trimmed)) return '';
      if (/^(\*\*|__)?\[?\d{1,2}:\d{2}(?:\s*[-–]\s*\d{1,2}:\d{2})?\]?(\*\*|__)?\s*[\p{L}\p{N}\s/&–()-]{1,48}(\*\*|__)?$/u.test(trimmed)) {
        return '';
      }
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
  if (!clean) return 0;
  const tokens = clean.match(/[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu);
  return tokens ? tokens.length : 0;
}

export function ScriptSection({
  draft,
  onChange,
}: {
  draft: ComposerDraftState;
  onChange: (patch: Partial<ComposerDraftState>) => void;
}) {
  const [generating, setGenerating] = useState(false);
  const [generationStatus, setGenerationStatus] = useState<string | null>(null);
  const [durationNotice, setDurationNotice] = useState<string | null>(null);
  const [personalizeOpen, setPersonalizeOpen] = useState(false);
  const [serverEstimatedSec, setServerEstimatedSec] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCopyScript = async () => {
    if (!draft.script.trim()) return;
    try {
      await navigator.clipboard.writeText(draft.script);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy script to clipboard.');
    }
  };
  const [showSources, setShowSources] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [referenceUrl, setReferenceUrl] = useState('');

  const selectedPresetValue = useMemo(() => {
    if (DURATION_PRESETS.some((p) => p.value === draft.durationSec)) {
      return String(draft.durationSec);
    }
    const clamped = Math.min(900, Math.max(15, draft.durationSec || 60));
    const nearest = DURATION_PRESETS.reduce((prev, curr) =>
      Math.abs(curr.value - clamped) < Math.abs(prev.value - clamped) ? curr : prev
    );
    return String(nearest.value);
  }, [draft.durationSec]);

  const effectiveLanguage =
    draft.language === 'Custom' ? draft.customLanguage || 'English' : draft.language;
  const effectiveTone = draft.tone === 'Custom' ? draft.customTone || 'Conversational' : draft.tone;
  const effectiveFormat =
    (draft.scriptFormat || 'Auto — AI Recommended') === 'Custom'
      ? draft.customScriptFormat || 'Auto — AI Recommended'
      : draft.scriptFormat || 'Auto — AI Recommended';

  const wpm = getInternalWpm(effectiveLanguage, effectiveTone, effectiveFormat);

  const spokenStats = useMemo(() => {
    const words = countSpokenWords(draft.script || '');
    const estSec = words > 0 ? Math.round((words / wpm) * 60) : 0;
    return { words, estSec };
  }, [draft.script, wpm]);

  const runScriptAction = async (action: 'Generate' | 'Regenerate' | 'Shorten' | 'Expand') => {
    const topicToUse = draft.topic.trim() || draft.title.trim();
    if (!topicToUse || topicToUse === 'Untitled post') {
      setError('Enter a topic first so we know what to write about.');
      return;
    }
    const nextDurationSec =
      action === 'Shorten'
        ? Math.max(15, Math.round(draft.durationSec * 0.75))
        : action === 'Expand'
          ? Math.min(900, Math.round(draft.durationSec * 1.25))
          : draft.durationSec;
    const nextTargetWords = Math.max(20, Math.round((nextDurationSec / 60) * wpm));

    setGenerating(true);
    setGenerationStatus(
      nextDurationSec >= 300
        ? `Generating multi-section script for ${formatMmSs(nextDurationSec)} (outline, sections & duration validation)…`
        : `Generating ${formatMmSs(nextDurationSec)} script…`
    );
    setError(null);
    setDurationNotice(null);
    try {
      const res = await apiFetch<{
        script?: string;
        finalScript?: string;
        estimatedDurationSeconds?: number;
        targetDurationSeconds?: number;
        withinTolerance?: boolean;
        durationWarning?: string;
        sources?: ComposerDraftState['scriptSources'];
      }>('/automation/scripts', {
        method: 'POST',
        timeoutMs: 240000,
        body: JSON.stringify({
          action,
          targetPlatform: 'unified',
          brief: {
            topic: topicToUse,
            nicheId: draft.nicheId,
            niche: draft.nicheName,
            language: effectiveLanguage,
            languageCode:
              effectiveLanguage === 'Gujarati'
                ? draft.languageScriptStyle === 'roman'
                  ? 'gu-Latn'
                  : 'gu'
                : effectiveLanguage === 'Roman Gujarati'
                  ? 'gu-Latn'
                  : effectiveLanguage === 'Hindi'
                    ? 'hi'
                    : effectiveLanguage === 'Hinglish'
                      ? 'hinglish'
                      : effectiveLanguage === 'English'
                        ? 'en'
                        : effectiveLanguage,
            draftLanguage: draft.language,
            languageScriptStyle: draft.languageScriptStyle || 'mixed',
            languageMix: draft.languageMix || '50_50',
            tone: effectiveTone,
            scriptFormat: effectiveFormat,
            durationSeconds: nextDurationSec,
            duration: `${nextDurationSec} seconds`,
            targetWordCount: nextTargetWords,
            referenceUrl: referenceUrl.trim() || undefined,
            personalization: draft.personalize,
            existingScript: action !== 'Generate' ? draft.script : undefined,
          },
        }),
      });
      const nextScript = res.finalScript || res.script || '';
      if (nextScript) {
        setServerEstimatedSec(
          typeof res.estimatedDurationSeconds === 'number' ? res.estimatedDurationSeconds : null
        );
        if (res.durationWarning) {
          setDurationNotice(res.durationWarning);
        } else if (res.withinTolerance === false && typeof res.estimatedDurationSeconds === 'number') {
          setDurationNotice(
            `Estimated duration (${formatMmSs(res.estimatedDurationSeconds)}) differs slightly from target (${formatMmSs(res.targetDurationSeconds || nextDurationSec)}). Use Longer, Shorter, or edit directly.`
          );
        }
        onChange({
          durationSec: res.targetDurationSeconds || nextDurationSec,
          scriptPrevious: draft.script,
          script: nextScript,
          productionScript: nextScript,
          scriptVersion: draft.scriptVersion + 1,
          treatedAsScript: false,
          ...(Array.isArray(res.sources) ? { scriptSources: res.sources } : {}),
        });
      }
    } catch (err) {
      setError((err as Error).message || 'Could not generate script. Your existing text is safe.');
    } finally {
      setGenerating(false);
      setGenerationStatus(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-[var(--qs-text)]">Script</h2>
          <p className="text-xs text-[var(--qs-text-secondary)]">
            {formatMmSs(draft.durationSec)} · {effectiveLanguage} · {effectiveTone} · {effectiveFormat}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {draft.scriptPrevious && (
            <Button
              variant="ghost"
              size="sm"
              icon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={() =>
                onChange({
                  script: draft.scriptPrevious,
                  scriptPrevious: undefined,
                  scriptVersion: draft.scriptVersion + 1,
                })
              }
            >
              Undo
            </Button>
          )}
          {draft.script.trim() && (
            <>
              <Button
                variant="secondary"
                size="sm"
                disabled={generating}
                onClick={() => runScriptAction('Shorten')}
              >
                Shorter
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={generating}
                onClick={() => runScriptAction('Expand')}
              >
                Longer
              </Button>
            </>
          )}
          <Button
            variant={personalizeOpen ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setPersonalizeOpen((o) => !o)}
          >
            Personalize
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={generating}
            icon={<Sparkles className="h-3.5 w-3.5" />}
            onClick={() => runScriptAction(draft.script.trim() ? 'Regenerate' : 'Generate')}
          >
            {draft.script.trim() ? 'Regenerate' : 'Generate script'}
          </Button>
        </div>
      </div>
      {personalizeOpen && (
        <div className="rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-raised)]/40 p-4 space-y-4">
      {/* 4 Primary Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">Duration</label>
          <select
            value={selectedPresetValue}
            onChange={(e) => onChange({ durationSec: Number(e.target.value) })}
            className="h-10 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2.5 text-sm"
          >
            {DURATION_PRESETS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">Language</label>
          <select
            value={LANGUAGES.includes(draft.language) ? draft.language : 'Custom'}
            onChange={(e) => onChange({ language: e.target.value })}
            className="h-10 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2.5 text-sm"
          >
            {LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {l === 'Hinglish'
                  ? 'Hinglish — Hindi + English'
                  : l === 'Gujarati'
                    ? 'Gujarati (ગુજરાતી)'
                    : l === 'Roman Gujarati'
                      ? 'Roman Gujarati (Gujarati in English letters)'
                      : l === 'Custom'
                        ? 'Other / Custom'
                        : l}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">Tone</label>
          <select
            value={TONES.includes(draft.tone) ? draft.tone : 'Custom'}
            onChange={(e) => onChange({ tone: e.target.value })}
            className="h-10 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2.5 text-sm"
          >
            {TONES.map((t) => (
              <option key={t} value={t}>
                {t === 'Custom' ? 'Custom Tone' : t}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">Script Format</label>
          <select
            value={draft.scriptFormat || 'Auto — AI Recommended'}
            onChange={(e) => onChange({ scriptFormat: e.target.value })}
            className="h-10 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2.5 text-sm"
          >
            {SCRIPT_FORMATS.map((f) => (
              <option key={f} value={f}>
                {f === 'Custom' ? 'Custom Format' : f}
              </option>
            ))}
          </select>
        </div>
      </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">
                Share one real number, example, or proof. (Optional)
              </label>
              <textarea
                rows={2}
                value={draft.personalize?.proofOrExample || ''}
                onChange={(e) =>
                  onChange({
                    personalize: { ...draft.personalize, proofOrExample: e.target.value },
                  })
                }
                placeholder="₹2,000/month invested over 20 years — include the relevant calculation and assumptions."
                className="w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] p-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">
                What should viewers do at the end of the video? (CTA — Optional)
              </label>
              <textarea
                rows={2}
                value={draft.personalize?.cta || ''}
                onChange={(e) =>
                  onChange({
                    personalize: { ...draft.personalize, cta: e.target.value },
                  })
                }
                placeholder="Comment SIP and I will send you my free beginner checklist."
                className="w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] p-2 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button variant="primary" size="sm" onClick={() => setPersonalizeOpen(false)}>
              Done
            </Button>
          </div>
        </div>
      )}

      {/* Conditional Custom Inputs */}

      {(draft.language === 'Hindi' || draft.language === 'Hinglish') && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] p-3">
          <div>
            <label className="block text-xs font-medium mb-1">Writing preference</label>
            <select
              value={draft.languageScriptStyle || 'mixed'}
              onChange={(e) =>
                onChange({ languageScriptStyle: e.target.value as ComposerDraftState['languageScriptStyle'] })
              }
              className="h-9 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2 text-sm"
            >
              <option value="mixed">Natural mixed language</option>
              <option value="roman">Roman Hindi (English alphabet)</option>
              <option value="devanagari">Devanagari</option>
            </select>
          </div>
          {draft.language === 'Hinglish' && (
            <div>
              <label className="block text-xs font-medium mb-1">Language balance</label>
              <select
                value={draft.languageMix || '50_50'}
                onChange={(e) =>
                  onChange({ languageMix: e.target.value as ComposerDraftState['languageMix'] })
                }
                className="h-9 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2 text-sm"
              >
                <option value="70_30">70% Hindi + 30% English</option>
                <option value="50_50">50% Hindi + 50% English</option>
                <option value="30_70">30% Hindi + 70% English</option>
              </select>
            </div>
          )}
        </div>
      )}

      {draft.language === 'Custom' && (
        <Input
          label="Custom language"
          value={draft.customLanguage || ''}
          onChange={(e) => onChange({ customLanguage: e.target.value })}
          placeholder="e.g. Spanish, French, Rajasthani"
        />
      )}

      {draft.tone === 'Custom' && (
        <Input
          label="Describe your custom tone"
          value={draft.customTone || ''}
          onChange={(e) => onChange({ customTone: e.target.value })}
          placeholder="e.g. Speak like a friendly Indian finance educator using everyday examples"
        />
      )}

      {draft.scriptFormat === 'Custom' && (
        <Input
          label="Describe your custom script structure"
          value={draft.customScriptFormat || ''}
          onChange={(e) => onChange({ customScriptFormat: e.target.value })}
          placeholder="e.g. 5s hook -> 20s personal story -> 3 bullet tips -> CTA"
        />
      )}

      {draft.treatedAsScript && (
        <div className="flex items-center justify-between gap-3 rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)] bg-[var(--qs-raised)] px-3 py-2 text-xs">
          <span>Treated as your script.</span>
          <button
            type="button"
            onClick={() =>
              onChange({
                topic: draft.script.slice(0, 140),
                script: '',
                treatedAsScript: false,
              })
            }
            className="font-medium text-[var(--qs-accent)] hover:underline"
          >
            Use as topic instead
          </button>
        </div>
      )}

      {error && <ErrorState message={error} onRetry={() => runScriptAction('Generate')} />}
      {durationNotice && !error && (
        <div className="rounded-[var(--qs-radius-control)] border border-[var(--qs-warning)]/40 bg-[var(--qs-warning-bg)] px-3 py-2 text-xs text-[var(--qs-warning)]">
          {durationNotice}
        </div>
      )}

      <Input
        label="Topic"
        value={draft.topic}
        onChange={(e) => onChange({ topic: e.target.value })}
        placeholder="What is this video about?"
      />

      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <label htmlFor="composer-script" className="text-[13px] font-medium text-[var(--qs-text)]">
              Script
            </label>
            {draft.script.trim() && (
              <Button
                variant="secondary"
                size="sm"
                icon={copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                onClick={handleCopyScript}
              >
                {copied ? 'Copied' : 'Copy'}
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--qs-text-secondary)]">
            {generationStatus && (
              <span className="text-[var(--qs-accent)] font-medium">{generationStatus}</span>
            )}
            <span>Target duration: <strong className="text-[var(--qs-text)]">{formatMmSs(draft.durationSec)}</strong></span>
            <span>Estimated duration: <strong className="text-[var(--qs-text)]">{formatMmSs(serverEstimatedSec ?? spokenStats.estSec)}</strong></span>
            <span>Spoken words: <strong className="text-[var(--qs-text)]">{spokenStats.words}</strong></span>
          </div>
        </div>
        <textarea
          id="composer-script"
          rows={10}
          value={draft.script}
          onChange={(e) => {
            setServerEstimatedSec(null);
            onChange({
              script: e.target.value,
              scriptVersion: draft.scriptVersion + 1,
            });
          }}
          placeholder="Write your script or click Generate script above..."
          className="w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] p-3 text-sm leading-relaxed text-[var(--qs-text)] placeholder:text-[var(--qs-text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--qs-accent)]"
        />
      </div>

      {draft.scriptSources && draft.scriptSources.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowSources((v) => !v)}
            className="text-xs font-medium text-[var(--qs-accent)] hover:underline"
          >
            {showSources
              ? `Hide sources (${draft.scriptSources.length})`
              : `Sources (${draft.scriptSources.length})`}
          </button>
          {showSources && (
            <div className="mt-2 space-y-2 rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-3">
              {draft.scriptSources.map((src, idx) => (
                <div key={idx} className="text-xs space-y-0.5 border-b border-[var(--qs-divider)] last:border-b-0 pb-2 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-[var(--qs-accent)] hover:underline"
                    >
                      {src.title}
                    </a>
                    <span className="text-[11px] text-[var(--qs-text-secondary)]">
                      {src.publisher}
                      {src.publishedAt ? ` · ${src.publishedAt}` : ''}
                    </span>
                  </div>
                  {src.claim && (
                    <p className="text-[11px] text-[var(--qs-text-secondary)]">{src.claim}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div>
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="text-xs font-medium text-[var(--qs-text-secondary)] hover:text-[var(--qs-text)]"
        >
          {showAdvanced ? 'Hide reference video' : 'Reference video (optional)'}
        </button>
        {showAdvanced && (
          <div className="mt-3 space-y-3 rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4">
            <Input
              label="Reference video URL (optional — guides style only, not published)"
              value={referenceUrl}
              onChange={(e) => setReferenceUrl(e.target.value)}
              placeholder="https://youtube.com/watch?v=..."
              hint="A reference video guides pacing and style. It is NOT the video being published."
            />
          </div>
        )}
      </div>
    </div>
  );
}
