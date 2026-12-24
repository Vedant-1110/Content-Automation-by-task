import { useRef, useState } from 'react';
import { Check, Copy, Pencil, Sparkles, Upload, Wand2 } from 'lucide-react';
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
  const [addUserFace, setAddUserFace] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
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
      const typographyNote =
        '\n\nPhotorealistic & Typography requirement: Use authentic, real-world photography (natural skin texture, realistic lighting, real environment—no CGI, no plastic skin, no neon rim lights, no 3D/8K buzzwords). Include an exact 2-6 word high-CTR primary headline (in the same language as the brief), bold readable font, high-contrast colour, dynamic positioning, and mobile readability.';
      const faceNote = addUserFace
        ? '\n\nVisual requirement: Feature the creator\'s actual face from their attached reference photograph as a main, prominent, realistic visual element—describe their facial expression, pose, positioning, lighting, and composition while preserving their recognizable facial identity.'
        : '';
      const res = await apiFetch<{ prompt?: string; error?: string }>('/automation/thumbnail', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'script_prompt',
          thumbMode: 'custom_only',
          aspectRatio: '16:9',
          includeUserFace: addUserFace,
          prompt: draft.thumbnailPrompt?.trim() || undefined,
          brief: {
            title: draft.title,
            topic: draft.topic.trim() || draft.title.trim(),
            script: `${context}${typographyNote}${faceNote}`,
            niche: draft.nicheName,
            includeUserFace: addUserFace,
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
          ? `Authentic photorealistic 16:9 creator thumbnail for ${topicFallback}${contextSnippet ? `, ${contextSnippet}` : ''}, natural studio or real-world daylight photography, realistic skin texture, clean graphic-designer composition with bold high-contrast 3-5 word headline typography, no CGI, no plastic skin, no neon glow`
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
        images?: string[];
        prompt?: string;
        error?: string;
      }>('/automation/thumbnail', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'custom',
          thumbMode: 'custom_only',
          aspectRatio: '16:9',
          prompt: effectivePrompt,
          brief: {
            title: draft.title,
            topic: topicFallback || effectivePrompt.slice(0, 80),
            script: draft.script,
            niche: draft.nicheName,
          },
        }),
      });
      const url = res.thumbnailUrl || res.imageUrl || res.dataUri || res.images?.[0] || '';
      if (url) {
        onChange({
          thumbnailUrl: url,
          thumbnailPrompt: res.prompt || manualPrompt || effectivePrompt,
          thumbnailGeneratedForVersion: draft.scriptVersion,
        });
      } else {
        setError(res.error || 'Could not generate thumbnail.');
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
          Describe your cover prompt or auto-draft one from your topic, personalization, and script, then generate with Cloudflare FLUX.
        </p>
      </div>

      {/* 1. Thumbnail Prompt */}
      <div className="rounded-lg border border-black/15 dark:border-white/15 bg-[var(--qs-surface)] p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-4">
            <label
              htmlFor="composer-thumbnail-prompt"
              className="text-xs font-medium text-[var(--qs-text)]"
            >
              Thumbnail Prompt
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--qs-text)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={addUserFace}
                onChange={(e) => setAddUserFace(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--qs-accent)]"
              />
              Add my face
            </label>
          </div>
          <div className="flex items-center gap-2">
            {draft.thumbnailPrompt?.trim() && (
              <Button
                variant="secondary"
                size="sm"
                icon={copiedPrompt ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                onClick={() => {
                  navigator.clipboard.writeText(draft.thumbnailPrompt || '');
                  setCopiedPrompt(true);
                  window.setTimeout(() => setCopiedPrompt(false), 2000);
                }}
              >
                {copiedPrompt ? 'Copied!' : 'Copy'}
              </Button>
            )}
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
        </div>
        <textarea
          id="composer-thumbnail-prompt"
          rows={3}
          value={draft.thumbnailPrompt || ''}
          onChange={(e) => onChange({ thumbnailPrompt: e.target.value })}
          placeholder="Describe the thumbnail scene, subject, and mood (or click Generate prompt from brief)..."
          className="w-full rounded-lg border border-black/15 dark:border-white/15 bg-[var(--qs-surface)] p-2.5 text-sm text-[var(--qs-text)] focus:outline-none focus:ring-2 focus:ring-[var(--qs-accent)]"
        />
        <p className="text-[11px] text-[var(--qs-text-secondary)]">
          Enable Add my face to include facial reference instructions in the generated prompt. Copy the prompt and attach your photo when using an external image generator.
        </p>
      </div>

      {scriptChanged && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--qs-warning)]/40 bg-[var(--qs-warning-bg)] px-3 py-2 text-xs text-[var(--qs-warning)]">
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
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-black/15 dark:border-white/15 bg-[var(--qs-surface)] p-5">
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
        <div className="rounded-lg border border-black/15 dark:border-white/15 bg-[var(--qs-surface)] p-4 space-y-3">
          <img
            src={draft.thumbnailUrl}
            alt="Post thumbnail preview"
            className="w-full max-h-[320px] object-contain rounded bg-[var(--qs-raised)]"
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
            <div className="border-t border-black/10 dark:border-white/10 pt-3 text-xs text-[var(--qs-text-secondary)]">
              Advanced layer &amp; filter controls are preserved non-destructively with your current cover.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
