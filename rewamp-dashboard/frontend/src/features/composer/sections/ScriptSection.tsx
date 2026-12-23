import { useState } from 'react';
import { RotateCcw, Sparkles } from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { Button, ErrorState, Input } from '../../../components/ui';
import type { ComposerDraftState } from '../types';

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

  const generateScript = async () => {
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
          action: draft.script.trim() ? 'Regenerate' : 'Generate',
          targetPlatform: 'unified',
          brief: {
            topic: topicToUse,
            niche: draft.nicheName,
            language: draft.language,
            tone: draft.tone,
            durationSeconds: draft.durationSec,
            referenceUrl: referenceUrl.trim() || undefined,
            personalization: draft.personalize,
          },
        }),
      });
      const nextScript = res.finalScript || res.script || '';
      if (nextScript) {
        onChange({
          scriptPrevious: draft.script,
          script: nextScript,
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-[var(--qs-text)]">Script</h2>
          <p className="text-xs text-[var(--qs-text-secondary)]">
            Suggested duration: {draft.durationSec}s · {draft.language} · {draft.tone}
          </p>
        </div>
        <div className="flex items-center gap-2">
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
          <Button
            variant="primary"
            size="sm"
            loading={generating}
            icon={<Sparkles className="h-3.5 w-3.5" />}
            onClick={generateScript}
          >
            {draft.script.trim() ? 'Regenerate' : 'Generate script'}
          </Button>
        </div>
      </div>

      {draft.treatedAsScript && (
        <div className="flex items-center justify-between gap-3 rounded-[var(--qs-radius-control)] border border-[var(--qs-divider)] bg-[var(--qs-raised)] px-3 py-2 text-xs">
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

      {error && <ErrorState message={error} onRetry={generateScript} />}

      <Input
        label="Topic"
        value={draft.topic}
        onChange={(e) => onChange({ topic: e.target.value })}
        placeholder="What is this video about?"
      />

      <div className="flex flex-col gap-1.5">
        <label htmlFor="composer-script" className="text-[13px] font-medium text-[var(--qs-text)]">
          Script
        </label>
        <textarea
          id="composer-script"
          rows={10}
          value={draft.script}
          onChange={(e) =>
            onChange({
              script: e.target.value,
              scriptVersion: draft.scriptVersion + 1,
            })
          }
          placeholder="Write your script or click Generate script above..."
          className="w-full rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] p-3 text-sm leading-relaxed text-[var(--qs-text)] placeholder:text-[var(--qs-text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--qs-accent)]"
        />
      </div>

      <div>
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="text-xs font-medium text-[var(--qs-text-secondary)] hover:text-[var(--qs-text)]"
        >
          {showAdvanced ? 'Hide options' : 'Match a reference video or adjust length'}
        </button>
        {showAdvanced && (
          <div className="mt-3 space-y-3 rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4">
            <Input
              label="Reference video URL (optional — guides style only, not published)"
              value={referenceUrl}
              onChange={(e) => setReferenceUrl(e.target.value)}
              placeholder="https://youtube.com/watch?v=..."
              hint="A reference video guides pacing and style. It is NOT the video being published."
            />
            <div>
              <label className="block text-[13px] font-medium text-[var(--qs-text)] mb-1">
                Target duration (seconds)
              </label>
              <input
                type="number"
                min={15}
                max={600}
                value={draft.durationSec}
                onChange={(e) => onChange({ durationSec: Number(e.target.value) || 60 })}
                className="h-10 w-32 rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
