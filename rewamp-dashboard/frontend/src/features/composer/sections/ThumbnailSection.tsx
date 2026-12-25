import { useRef, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Pencil, Sparkles, Upload, Wand2 } from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { Button, ErrorState } from '../../../components/ui';
import type { ComposerDraftState } from '../types';
import {
  getPresetsForPlatform,
  getThumbnailPreset,
  type ThumbnailPlatform,
} from '../thumbnailPresets';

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
  if (draft.script.trim()) parts.push(`Script:\n${draft.script.trim().slice(0, 6000)}`);

  return parts.join('\n').slice(0, 6800);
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
  const [headlineRec, setHeadlineRec] = useState<{
    primary: string;
    alternative?: string;
    placement: string;
    contrastStyle: string;
  } | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [externalNotice, setExternalNotice] = useState<string | null>(null);
  const [platform, setPlatform] = useState<ThumbnailPlatform>('youtube');
  const [contentType, setContentType] = useState<string>('long_video');
  const [imageDims, setImageDims] = useState<{ w: number; h: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const platformPresets = getPresetsForPlatform(platform);
  const activePreset = getThumbnailPreset(platform, contentType);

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
      const res = await apiFetch<{
        prompt?: string;
        headlineRecommendation?: {
          primary: string;
          alternative?: string;
          placement: string;
          contrastStyle: string;
        };
        error?: string;
      }>('/automation/thumbnail', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'script_prompt',
          thumbMode: 'custom_only',
          aspectRatio: activePreset.aspectRatio,
          platform: activePreset.platform,
          contentType: activePreset.contentType,
          targetWidth: activePreset.width,
          targetHeight: activePreset.height,
          prompt: draft.thumbnailPrompt?.trim() || undefined,
          brief: {
            title: draft.title,
            topic: draft.topic.trim() || draft.title.trim(),
            script: draft.script.trim().slice(0, 6000) || context,
            niche: draft.nicheName,
            language: draft.language,
            tone: draft.tone,
            personalization: draft.personalize,
            includeUserFace: addUserFace,
            previousPrompt: draft.thumbnailPrompt?.trim() || undefined,
          },
        }),
      });
      if (res.prompt?.trim()) {
        onChange({ thumbnailPrompt: res.prompt.trim() });
        if (res.headlineRecommendation) {
          setHeadlineRec(res.headlineRecommendation);
        }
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
          ? `Authentic photorealistic ${activePreset.aspectRatio} creator thumbnail for ${topicFallback}${contextSnippet ? `, ${contextSnippet}` : ''}, natural studio or real-world daylight photography, realistic skin texture, clean graphic-designer composition with bold high-contrast 3-5 word headline typography, ${activePreset.safeZoneHint}, no CGI, no plastic skin, no neon glow`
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
        ideas?: Array<{ image?: string }>;
        prompt?: string;
        error?: string;
      }>('/automation/thumbnail', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'custom',
          thumbMode: 'custom_only',
          aspectRatio: activePreset.aspectRatio,
          platform: activePreset.platform,
          contentType: activePreset.contentType,
          targetWidth: activePreset.width,
          targetHeight: activePreset.height,
          prompt: effectivePrompt,
          brief: {
            title: draft.title,
            topic: topicFallback || effectivePrompt.slice(0, 80),
            script: draft.script,
            niche: draft.nicheName,
          },
        }),
      });
      const url = res.thumbnailUrl || res.imageUrl || res.dataUri || res.images?.[0] || res.ideas?.[0]?.image || '';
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

  const copyPromptToClipboard = async (noticeText: string) => {
    const text = draft.thumbnailPrompt || '';
    if (!text.trim()) return false;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPrompt(true);
      setExternalNotice(noticeText);
      window.setTimeout(() => setCopiedPrompt(false), 2000);
      return true;
    } catch {
      setExternalNotice('Could not copy automatically. Please copy the prompt from the box above.');
      return false;
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-[var(--qs-text)]">Thumbnail</h2>
        <p className="text-xs text-[var(--qs-text-secondary)]">
          Describe your cover prompt or auto-draft one from your topic, personalization, and script, then generate with Cloudflare FLUX.
        </p>
      </div>

      {/* Platform & Content Type Format Selector */}
      <div className="rounded-lg border border-black/15 dark:border-white/15 bg-[var(--qs-surface)] p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Thumbnail platform"
              value={platform}
              onChange={(e) => {
                const nextPlat = e.target.value as ThumbnailPlatform;
                setPlatform(nextPlat);
                setContentType(getPresetsForPlatform(nextPlat)[0].contentType);
              }}
              className="h-8 rounded-md border border-black/15 dark:border-white/15 bg-[var(--qs-surface)] px-2.5 text-xs font-medium text-[var(--qs-text)]"
            >
              <option value="youtube">YouTube</option>
              <option value="instagram">Instagram</option>
              <option value="facebook">Facebook</option>
            </select>

            <select
              aria-label="Thumbnail content type"
              value={activePreset.contentType}
              onChange={(e) => setContentType(e.target.value)}
              className="h-8 rounded-md border border-black/15 dark:border-white/15 bg-[var(--qs-surface)] px-2.5 text-xs font-medium text-[var(--qs-text)]"
            >
              {platformPresets.map((p) => (
                <option key={p.contentType} value={p.contentType}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <span className="inline-flex items-center rounded-md bg-[var(--qs-accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--qs-accent)]">
            {activePreset.width} × {activePreset.height} · {activePreset.aspectRatio}
          </span>
        </div>
        <p className="text-[11px] text-[var(--qs-text-secondary)]">
          Safe zone: {activePreset.safeZoneHint}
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

        {headlineRec && (
          <div className="rounded-lg border border-black/10 dark:border-white/10 bg-[var(--qs-raised)] p-2.5 text-xs space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[var(--qs-text)]">
                Recommended Headline: &ldquo;{headlineRec.primary}&rdquo;
              </span>
              {headlineRec.alternative && (
                <span className="text-[11px] text-[var(--qs-text-secondary)]">
                  Alt: &ldquo;{headlineRec.alternative}&rdquo;
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--qs-text-secondary)]">
              {headlineRec.placement} · {headlineRec.contrastStyle}
            </p>
          </div>
        )}

        {draft.thumbnailPrompt?.trim() && (
          <div className="pt-2.5 border-t border-black/10 dark:border-white/10 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--qs-text)]">Generate with AI</span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<ExternalLink className="h-3.5 w-3.5" />}
                  onClick={() => {
                    const encoded = encodeURIComponent(draft.thumbnailPrompt || '');
                    window.open(`https://chatgpt.com/?q=${encoded}`, '_blank', 'noopener,noreferrer');
                  }}
                >
                  Open in ChatGPT
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<ExternalLink className="h-3.5 w-3.5" />}
                  onClick={async () => {
                    await copyPromptToClipboard(
                      'Prompt copied to clipboard. Paste it in Gemini (Nano Banana) to generate your image.'
                    );
                    window.open('https://gemini.google.com/app', '_blank', 'noopener,noreferrer');
                  }}
                >
                  Open in Gemini (Nano Banana)
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={copiedPrompt ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  onClick={() => void copyPromptToClipboard('Prompt copied to clipboard!')}
                >
                  {copiedPrompt ? 'Copied!' : 'Copy Prompt'}
                </Button>
              </div>
            </div>
            {externalNotice && (
              <p className="text-[11px] text-[var(--qs-accent)] font-medium">{externalNotice}</p>
            )}
          </div>
        )}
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
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth && img.naturalHeight) {
                setImageDims({ w: img.naturalWidth, h: img.naturalHeight });
              }
            }}
            className="w-full max-h-[320px] object-contain rounded bg-[var(--qs-raised)]"
          />
          {imageDims && (
            <div className="flex items-center justify-between text-[11px] text-[var(--qs-text-secondary)]">
              <span>
                Output: {imageDims.w} × {imageDims.h}px
                {imageDims.w === activePreset.width && imageDims.h === activePreset.height
                  ? ' (Matches preset)'
                  : ` (Target: ${activePreset.width} × ${activePreset.height}px)`}
              </span>
            </div>
          )}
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
              <a
                href={draft.thumbnailUrl}
                download={`thumbnail-${activePreset.platform}-${activePreset.contentType}.jpg`}
                className="inline-flex h-8 items-center gap-1.5 rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-xs font-medium text-[var(--qs-text)] hover:bg-[var(--qs-raised)]"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </a>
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
