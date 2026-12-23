import { useRef, useState } from 'react';
import { Pencil, Sparkles, Upload, Wand2 } from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { Button, ErrorState } from '../../../components/ui';
import type { ComposerDraftState } from '../types';

function buildCompactContext(draft: ComposerDraftState): string {
  const parts: string[] = [];
  if (draft.topic.trim()) parts.push(`Topic: ${draft.topic.trim()}`);
  else if (draft.title.trim() && draft.title !== 'Untitled post') parts.push(`Title: ${draft.title.trim()}`);

  const p = draft.personalize;
  if (p?.keyTakeaway?.trim()) parts.push(`Key takeaway: ${p.keyTakeaway.trim()}`);
  if (p?.personalAngle?.trim()) parts.push(`Angle: ${p.personalAngle.trim()}`);
  if (p?.painPoint?.trim()) parts.push(`Pain point: ${p.painPoint.trim()}`);
  if (p?.proofOrExample?.trim()) parts.push(`Example: ${p.proofOrExample.trim()}`);
  if (draft.videoName?.trim()) parts.push(`Video file: ${draft.videoName.trim()}`);
  if (draft.script.trim()) parts.push(`Script: ${draft.script.trim().slice(0, 600)}`);

  return parts.join('\n').slice(0, 1100);
}

export function ThumbnailSection({
  draft,
  onChange,
}: {
  draft: ComposerDraftState;
  onChange: (patch: Partial<ComposerDraftState>) => void;
}) {
  const [generatingPrompt, setGeneratingPrompt] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const scriptChanged =
    Boolean(draft.thumbnailUrl) &&
    typeof draft.thumbnailGeneratedForVersion === 'number' &&
    draft.scriptVersion > draft.thumbnailGeneratedForVersion;

  const generatePromptFromContext = async () => {
    const context = buildCompactContext(draft);
    if (!context) {
      setError('Add a topic, personalized info, video, or script first so we can draft a thumbnail prompt.');
      return;
    }

    setGeneratingPrompt(true);
    setError(null);
    try {
      const res = await apiFetch<{ prompt?: string; error?: string }>('/automation/thumbnail', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'script_prompt',
          thumbMode: 'custom_only',
          aspectRatio: '16:9',
          prompt: draft.thumbnailPrompt?.trim() || undefined,
          brief: {
            title: draft.title,
            topic: draft.topic.trim() || draft.title.trim(),
            script: context,
            niche: draft.nicheName,
          },
        }),
      });
      if (res.prompt?.trim()) {
        onChange({ thumbnailPrompt: res.prompt.trim() });
      } else {
        setError(res.error || 'Could not draft a thumbnail prompt.');
      }
    } catch (err) {
      setError((err as Error).message || 'Could not draft thumbnail prompt.');
    } finally {
      setGeneratingPrompt(false);
    }
  };

  const generateThumbnail = async () => {
    const manualPrompt = (draft.thumbnailPrompt || '').trim();
    const topicFallback = draft.topic.trim() || (draft.title !== 'Untitled post' ? draft.title.trim() : '');
    const contextSnippet =
      draft.personalize?.keyTakeaway?.trim() ||
      draft.script.trim().slice(0, 140) ||
      draft.videoName?.trim() ||
      '';

    const effectivePrompt =
      manualPrompt.length >= 3
        ? manualPrompt
        : topicFallback
          ? `High-contrast 16:9 creator thumbnail for ${topicFallback}${contextSnippet ? `, ${contextSnippet}` : ''}, dramatic studio lighting, clean negative space for headline, no text`
          : '';

    if (effectivePrompt.length < 3) {
      setError('Enter a thumbnail prompt (at least 3 characters) or add a topic/script first.');
      return;
    }

    setGenerating(true);
    setError(null);
    try {
      const res = await apiFetch<{
        thumbnailUrl?: string;
        imageUrl?: string;
        dataUri?: string;
        warning?: string;
        ideas?: Array<{ image?: string; source?: string }>;
      }>('/automation/thumbnail', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'custom',
          thumbMode: 'custom_only',
          prompt: effectivePrompt,
          aspectRatio: '16:9',
          brief: {
            title: draft.title,
            topic: topicFallback || 'Creator post',
            script: buildCompactContext(draft),
            niche: draft.nicheName,
          },
        }),
      });

      const url =
        res.ideas?.find((i) => i.image)?.image ||
        res.thumbnailUrl ||
        res.imageUrl ||
        res.dataUri ||
        '';

      if (url) {
        onChange({
          thumbnailUrl: url,
          thumbnailGeneratedForVersion: draft.scriptVersion,
          ...(manualPrompt ? {} : { thumbnailPrompt: effectivePrompt }),
        });
      } else {
        setError(res.warning || 'No thumbnail image was returned by Cloudflare Workers AI.');
      }
    } catch (err) {
      setError((err as Error).message || 'Could not generate thumbnail.');
    } finally {
      setGenerating(false);
    }
  };

  const handleUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange({
          thumbnailUrl: reader.result,
          thumbnailGeneratedForVersion: draft.scriptVersion,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-[var(--qs-text)]">Thumbnail</h2>
        <p className="text-xs text-[var(--qs-text-secondary)]">
          Describe your cover prompt or auto-draft one from your topic, personalization, and video, then generate with Cloudflare FLUX.
        </p>
      </div>

      {/* Thumbnail Prompt Box */}
      <div className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="composer-thumbnail-prompt"
            className="text-xs font-medium text-[var(--qs-text)]"
          >
            Thumbnail Prompt
          </label>
          <Button
            variant="secondary"
            size="sm"
            loading={generatingPrompt}
            icon={<Wand2 className="h-3.5 w-3.5" />}
            onClick={generatePromptFromContext}
          >
            Generate prompt from brief
          </Button>
        </div>
        <textarea
          id="composer-thumbnail-prompt"
          rows={3}
          value={draft.thumbnailPrompt || ''}
          onChange={(e) => onChange({ thumbnailPrompt: e.target.value })}
          placeholder="Describe the thumbnail visual scene (e.g. dramatic studio portrait with glowing indigo rim light and clean space for text)..."
          className="w-full rounded-[var(--qs-radius-control)] border border-[var(--qs-divider)] bg-[var(--qs-bg)] px-3 py-2 text-sm text-[var(--qs-text)] placeholder:text-[var(--qs-text-tertiary)] focus:outline-none focus:ring-2 focus:ring-[var(--qs-accent)]"
        />
        <p className="text-[11px] text-[var(--qs-text-tertiary)]">
          Generating a prompt uses only lightweight text tokens. Cloudflare FLUX image credits are only used when you click Generate with AI.
        </p>
      </div>

      {scriptChanged && (
        <div className="flex items-center justify-between gap-3 rounded-[var(--qs-radius-control)] border border-[var(--qs-warning)]/40 bg-[var(--qs-warning-bg)] px-3 py-2 text-xs text-[var(--qs-warning)]">
          <span>Script changed since this thumbnail was created.</span>
          <Button variant="secondary" size="sm" onClick={generateThumbnail} loading={generating}>
            Update thumbnail
          </Button>
        </div>
      )}

      {error && <ErrorState message={error} onRetry={generateThumbnail} />}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUpload(f);
          e.target.value = '';
        }}
      />

      {!draft.thumbnailUrl ? (
        <div className="flex flex-wrap items-center gap-3 rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-6">
          <Button
            variant="primary"
            loading={generating}
            icon={<Sparkles className="h-4 w-4" />}
            onClick={generateThumbnail}
          >
            Generate with AI
          </Button>
          <Button
            variant="secondary"
            icon={<Upload className="h-4 w-4" />}
            onClick={() => fileInputRef.current?.click()}
          >
            Upload image
          </Button>
        </div>
      ) : (
        <div className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 space-y-3">
          <img
            src={draft.thumbnailUrl}
            alt="Post thumbnail preview"
            className="w-full max-h-[320px] object-contain rounded-[var(--qs-radius-control)] bg-[var(--qs-raised)]"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={<Pencil className="h-3.5 w-3.5" />}
              onClick={() => setShowEditor((v) => !v)}
            >
              {showEditor ? 'Done editing' : 'Edit'}
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => fileInputRef.current?.click()}>
                Replace
              </Button>
              <Button variant="primary" size="sm" loading={generating} onClick={generateThumbnail}>
                Regenerate
              </Button>
            </div>
          </div>

          {showEditor && (
            <div className="border-t border-[var(--qs-divider)] pt-3 text-xs text-[var(--qs-text-secondary)]">
              Advanced layer &amp; filter controls are available in the full editor; your current cover is preserved non-destructively.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
