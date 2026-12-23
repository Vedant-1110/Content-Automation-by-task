import { useMemo, useState } from 'react';
import { RotateCcw, Sparkles } from 'lucide-react';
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
  { label: '20 minutes', value: 1200 },
  { label: '30 minutes', value: 1800 },
];

const LANGUAGES = [
  'English',
  'Hindi',
  'Hinglish',
  'Gujarati',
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

function formatDuration(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s > 0 ? `${m} min ${s} sec` : `${m} min`;
}

function stripStageDirections(text: string): string {
  return text
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\b\d{1,2}:\d{2}(?:-\d{1,2}:\d{2})?\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function ScriptSection({
  draft,
  onChange,
}: {
  draft: ComposerDraftState;
  onChange: (patch: Partial<ComposerDraftState>) => void;
}) {
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [referenceUrl, setReferenceUrl] = useState('');

  const isPresetDuration = DURATION_PRESETS.some((p) => p.value === draft.durationSec);
  const [customDurationMode, setCustomDurationMode] = useState(!isPresetDuration);

  const speed = draft.speakingSpeed || 'normal';
  const wpm =
    speed === 'slow' ? 115 : speed === 'fast' ? 165 : speed === 'custom' ? draft.customWpm || 140 : 140;
  const targetWordCount = Math.max(20, Math.round((draft.durationSec / 60) * wpm));

  const effectiveLanguage =
    draft.language === 'Custom' ? draft.customLanguage || 'English' : draft.language;
  const effectiveTone = draft.tone === 'Custom' ? draft.customTone || 'Conversational' : draft.tone;
  const effectiveFormat =
    (draft.scriptFormat || 'Auto — AI Recommended') === 'Custom'
      ? draft.customScriptFormat || 'Auto — AI Recommended'
      : draft.scriptFormat || 'Auto — AI Recommended';

  const viewMode = draft.scriptView || 'clean';

  const spokenStats = useMemo(() => {
    const clean = stripStageDirections(draft.script || '');
    const words = clean ? clean.split(/\s+/).length : 0;
    const estSec = words > 0 ? Math.round((words / wpm) * 60) : 0;
    return { words, estSec };
  }, [draft.script, wpm]);

  const runScriptAction = async (action: 'Generate' | 'Regenerate' | 'Shorten' | 'Expand') => {
    const topicToUse = draft.topic.trim() || draft.title.trim();
    if (!topicToUse || topicToUse === 'Untitled post') {
      setError('Enter a topic first so we know what to write about.');
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const res = await apiFetch<{ script?: string; finalScript?: string }>('/automation/scripts', {
        method: 'POST',
        body: JSON.stringify({
          action,
          targetPlatform: 'unified',
          brief: {
            topic: topicToUse,
            niche: draft.nicheName,
            language: effectiveLanguage,
            languageScriptStyle: draft.languageScriptStyle || 'mixed',
            languageMix: draft.languageMix || '50_50',
            tone: effectiveTone,
            scriptFormat: effectiveFormat,
            durationSeconds: draft.durationSec,
            duration: `${draft.durationSec} seconds`,
            targetWordCount,
            speakingSpeedWpm: wpm,
            referenceUrl: referenceUrl.trim() || undefined,
            personalization: draft.personalize,
            existingScript: action !== 'Generate' ? draft.script : undefined,
          },
        }),
      });
      const nextScript = res.finalScript || res.script || '';
      if (nextScript) {
        onChange({
          scriptPrevious: draft.script,
          script: nextScript,
          productionScript: nextScript,
          scriptVersion: draft.scriptVersion + 1,
          treatedAsScript: false,
        });
      }
    } catch (err) {
      setError((err as Error).message || 'Could not generate script. Your existing text is safe.');
    } finally {
      setGenerating(false);
    }
  };

  const displayedScript =
    viewMode === 'clean' ? stripStageDirections(draft.script) : draft.script;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-[var(--qs-text)]">Script</h2>
          <p className="text-xs text-[var(--qs-text-secondary)]">
            {formatDuration(draft.durationSec)} · {effectiveLanguage} · {effectiveTone} · {effectiveFormat}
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

      {/* 4 Primary Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">Duration</label>
          <select
            value={customDurationMode ? 'custom' : String(draft.durationSec)}
            onChange={(e) => {
              if (e.target.value === 'custom') {
                setCustomDurationMode(true);
              } else {
                setCustomDurationMode(false);
                onChange({ durationSec: Number(e.target.value) });
              }
            }}
            className="h-10 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2.5 text-sm"
          >
            {DURATION_PRESETS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
            <option value="custom">Custom duration</option>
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
                {l === 'Hinglish' ? 'Hinglish — Hindi + English' : l === 'Custom' ? 'Other / Custom' : l}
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

      {/* Conditional Custom Inputs */}
      {customDurationMode && (
        <div className="grid grid-cols-2 gap-3 rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] p-3">
          <Input
            label="Minutes"
            type="number"
            min={0}
            max={60}
            value={Math.floor(draft.durationSec / 60)}
            onChange={(e) => {
              const mins = Math.max(0, Math.min(60, Number(e.target.value) || 0));
              const secs = draft.durationSec % 60;
              onChange({ durationSec: Math.max(10, mins * 60 + secs) });
            }}
          />
          <Input
            label="Seconds"
            type="number"
            min={0}
            max={59}
            value={draft.durationSec % 60}
            onChange={(e) => {
              const secs = Math.max(0, Math.min(59, Number(e.target.value) || 0));
              const mins = Math.floor(draft.durationSec / 60);
              onChange({ durationSec: Math.max(10, mins * 60 + secs) });
            }}
          />
        </div>
      )}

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

      <Input
        label="Topic"
        value={draft.topic}
        onChange={(e) => onChange({ topic: e.target.value })}
        placeholder="What is this video about?"
      />

      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="composer-script" className="text-[13px] font-medium text-[var(--qs-text)]">
            Script {spokenStats.words > 0 ? `(${spokenStats.words} spoken words · ~${formatDuration(spokenStats.estSec)})` : `(Target: ~${targetWordCount} words)`}
          </label>
          <div className="inline-flex rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)] overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => onChange({ scriptView: 'clean' })}
              className={`px-2.5 py-1 font-medium ${
                viewMode === 'clean'
                  ? 'bg-[var(--qs-accent)] text-[var(--qs-accent-fg)]'
                  : 'bg-[var(--qs-surface)] text-[var(--qs-text-secondary)]'
              }`}
            >
              Clean Script
            </button>
            <button
              type="button"
              onClick={() => onChange({ scriptView: 'production' })}
              className={`px-2.5 py-1 font-medium ${
                viewMode === 'production'
                  ? 'bg-[var(--qs-accent)] text-[var(--qs-accent-fg)]'
                  : 'bg-[var(--qs-surface)] text-[var(--qs-text-secondary)]'
              }`}
            >
              Production Script
            </button>
          </div>
        </div>
        <textarea
          id="composer-script"
          rows={10}
          value={displayedScript}
          onChange={(e) =>
            onChange({
              script: e.target.value,
              scriptVersion: draft.scriptVersion + 1,
            })
          }
          placeholder="Write your script or click Generate script above..."
          className="w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] p-3 text-sm leading-relaxed text-[var(--qs-text)] placeholder:text-[var(--qs-text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--qs-accent)]"
        />
      </div>

      <div>
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="text-xs font-medium text-[var(--qs-text-secondary)] hover:text-[var(--qs-text)]"
        >
          {showAdvanced ? 'Hide advanced settings' : 'Speaking speed & reference video'}
        </button>
        {showAdvanced && (
          <div className="mt-3 space-y-3 rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[13px] font-medium text-[var(--qs-text)] mb-1">
                  Speaking speed
                </label>
                <select
                  value={speed}
                  onChange={(e) =>
                    onChange({ speakingSpeed: e.target.value as ComposerDraftState['speakingSpeed'] })
                  }
                  className="h-10 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2.5 text-sm"
                >
                  <option value="slow">Slow — clear &amp; relaxed (~115 WPM)</option>
                  <option value="normal">Normal — natural pace (~140 WPM)</option>
                  <option value="fast">Fast — energetic short-form (~165 WPM)</option>
                  <option value="custom">Custom words per minute</option>
                </select>
              </div>
              {speed === 'custom' && (
                <Input
                  label="Custom WPM"
                  type="number"
                  min={80}
                  max={220}
                  value={draft.customWpm || 140}
                  onChange={(e) => onChange({ customWpm: Number(e.target.value) || 140 })}
                />
              )}
            </div>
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
