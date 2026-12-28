import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crop,
  Download,
  ExternalLink,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { Button, ErrorState } from '../../../components/ui';
import type { ComposerDraftState } from '../types';
import {
  getPresetsForPlatform,
  getThumbnailPreset,
  type ThumbnailPlatform,
} from '../thumbnailPresets';
import { ThumbnailOverlayStudio } from '../thumbnailOverlay';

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
    alternatives?: string[];
    headlineOptions?: string[];
    placement: string;
    contrastStyle: string;
  } | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [externalNotice, setExternalNotice] = useState<string | null>(null);
  const [platform, setPlatform] = useState<ThumbnailPlatform>('youtube');
  const [contentType, setContentType] = useState<string>('long_video');
  const [imageDims, setImageDims] = useState<{ w: number; h: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const [cropAspect, setCropAspect] = useState<'preset' | '16:9' | '9:16' | '4:5' | '1:1'>('preset');
  const [cropZoom, setCropZoom] = useState(1);
  const [cropOffset, setCropOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [applyingCrop, setApplyingCrop] = useState(false);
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
        headline?: string;
        headlineOptions?: string[];
        headlineRecommendation?: {
          primary: string;
          alternative?: string;
          alternatives?: string[];
          headlineOptions?: string[];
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
            language: draft.language === 'Custom' ? draft.customLanguage || 'English' : draft.language,
            tone: draft.tone,
            personalization: draft.personalize,
            includeUserFace: addUserFace,
            previousPrompt: draft.thumbnailPrompt?.trim() || undefined,
          },
        }),
      });
      if (res.prompt?.trim()) {
        const nextOptions = Array.from(
          new Set(
            [
              ...(res.headlineOptions || []),
              res.headlineRecommendation?.primary || '',
              res.headlineRecommendation?.alternative || '',
              ...(res.headlineRecommendation?.alternatives || []),
              res.headline || '',
            ]
              .map((s) => s.trim())
              .filter(Boolean)
          )
        ).slice(0, 3);
        onChange({
          thumbnailPrompt: res.prompt.trim(),
          ...(nextOptions.length ? { thumbnailHeadlineOptions: nextOptions } : {}),
          ...(nextOptions[0] ? { thumbnailHeadline: nextOptions[0] } : {}),
          ...(res.headlineRecommendation
            ? {
                thumbnailOverlay: {
                  ...draft.thumbnailOverlay,
                  enabled: draft.thumbnailOverlay?.enabled !== false,
                  placementHint: res.headlineRecommendation.placement,
                  contrastHint: res.headlineRecommendation.contrastStyle,
                },
              }
            : {}),
        });
        if (res.headlineRecommendation) {
          setHeadlineRec({ ...res.headlineRecommendation, headlineOptions: nextOptions });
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

    if (draft.thumbnailUrl && draft.thumbnailSource === 'manual') {
      const ok = window.confirm(
        'You have a manually uploaded thumbnail. Replace it with an AI-generated thumbnail?'
      );
      if (!ok) return;
    }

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
        ideas?: Array<{ image?: string; headline?: string; headlineOptions?: string[]; accent?: string }>;
        prompt?: string;
        headline?: string;
        headlineOptions?: string[];
        headlineRecommendation?: {
          primary: string;
          alternative?: string;
          alternatives?: string[];
          headlineOptions?: string[];
          placement: string;
          contrastStyle: string;
        };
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
            language: draft.language === 'Custom' ? draft.customLanguage || 'English' : draft.language,
            tone: draft.tone,
          },
        }),
      });
      const url = res.thumbnailUrl || res.imageUrl || res.dataUri || res.images?.[0] || res.ideas?.[0]?.image || '';
      if (url) {
        const nextOptions = Array.from(
          new Set(
            [
              ...(res.headlineOptions || []),
              ...(res.ideas?.[0]?.headlineOptions || []),
              res.headline || '',
              res.ideas?.[0]?.headline || '',
              ...(draft.thumbnailHeadlineOptions || []),
            ]
              .map((s) => s.trim())
              .filter(Boolean)
          )
        ).slice(0, 3);
        const chosenHeadline =
          draft.thumbnailHeadline?.trim() ||
          nextOptions[0] ||
          res.headlineRecommendation?.primary ||
          '';
        if (res.headlineRecommendation) {
          setHeadlineRec({ ...res.headlineRecommendation, headlineOptions: nextOptions });
        }
        onChange({
          thumbnailBaseUrl: url,
          thumbnailUrl: url,
          thumbnailSource: 'ai',
          thumbnailPrompt: res.prompt || manualPrompt || effectivePrompt,
          ...(nextOptions.length ? { thumbnailHeadlineOptions: nextOptions } : {}),
          ...(chosenHeadline ? { thumbnailHeadline: chosenHeadline } : {}),
          thumbnailOverlay: {
            ...draft.thumbnailOverlay,
            enabled: draft.thumbnailOverlay?.enabled !== false,
            ...(res.ideas?.[0]?.accent ? { accentColor: res.ideas[0].accent } : {}),
            ...(res.headlineRecommendation
              ? {
                  placementHint: res.headlineRecommendation.placement,
                  contrastHint: res.headlineRecommendation.contrastStyle,
                }
              : {}),
          },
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

  const handleUpload = useCallback(
    async (file: File) => {
      const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
      const extOk = /\.(jpe?g|png|webp)$/i.test(file.name || '');
      if (!allowedTypes.has(file.type) && !extOk) {
        setError('Unsupported image format. Please use JPG, JPEG, PNG, or WEBP.');
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        setError('Thumbnail file size must be 15 MB or less.');
        return;
      }

      setUploading(true);
      setError(null);
      try {
        const formData = new FormData();
        formData.append('file', file);
        const uploaded = await apiFetch<{
          url: string;
          width?: number | null;
          height?: number | null;
        }>('/media/upload', {
          method: 'POST',
          body: formData,
        });

        if (uploaded.width && uploaded.height) {
          setImageDims({ w: uploaded.width, h: uploaded.height });
        }
        onChange({
          thumbnailBaseUrl: uploaded.url,
          thumbnailUrl: uploaded.url,
          thumbnailSource: 'manual',
          thumbnailGeneratedForVersion: draft.scriptVersion,
        });
        setShowEditor(false);
      } catch (err) {
        setError((err as Error).message || 'Could not upload thumbnail.');
      } finally {
        setUploading(false);
      }
    },
    [draft.scriptVersion, onChange]
  );

  // Scoped Ctrl+V / Cmd+V image paste handler (never interferes with text input pasting)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable ||
          (active.tagName === 'INPUT' &&
            !['file', 'button', 'checkbox', 'submit'].includes(
              (active as HTMLInputElement).type
            )))
      ) {
        return;
      }

      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            const ext = item.type === 'image/png' ? 'png' : item.type === 'image/webp' ? 'webp' : 'jpg';
            const pastedFile = new File([blob], `pasted-thumbnail.${ext}`, {
              type: item.type || 'image/png',
            });
            void handleUpload(pastedFile);
            break;
          }
        }
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleUpload]);

  const applyCropAndSave = async () => {
    const cropSource = draft.thumbnailBaseUrl || draft.thumbnailUrl;
    if (!cropSource) return;
    setApplyingCrop(true);
    setError(null);
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Unable to load image for cropping.'));
        img.src = cropSource;
      });

      const ratioMap: Record<'16:9' | '9:16' | '4:5' | '1:1' | 'preset', number> = {
        preset: activePreset.width / activePreset.height,
        '16:9': 16 / 9,
        '9:16': 9 / 16,
        '4:5': 4 / 5,
        '1:1': 1,
      };
      const targetRatio = ratioMap[cropAspect];
      const outW =
        cropAspect === 'preset'
          ? Math.min(1920, activePreset.width)
          : targetRatio >= 1
            ? 1280
            : Math.round(1280 * targetRatio);
      const outH = Math.round(outW / targetRatio);

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas rendering is unavailable.');

      const baseScale = Math.max(outW / img.naturalWidth, outH / img.naturalHeight);
      const drawW = img.naturalWidth * baseScale * cropZoom;
      const drawH = img.naturalHeight * baseScale * cropZoom;
      const maxPanX = Math.max(0, (drawW - outW) / 2);
      const maxPanY = Math.max(0, (drawH - outH) / 2);
      const dx = (outW - drawW) / 2 + (cropOffset.x / 100) * maxPanX;
      const dy = (outH - drawH) / 2 + (cropOffset.y / 100) * maxPanY;

      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(img, dx, dy, drawW, drawH);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
      );
      if (!blob) throw new Error('Could not export cropped image.');

      const croppedFile = new File([blob], 'cropped-thumbnail.jpg', { type: 'image/jpeg' });
      await handleUpload(croppedFile);
      setCropZoom(1);
      setCropOffset({ x: 0, y: 0 });
    } catch (err) {
      setError((err as Error).message || 'Crop failed.');
    } finally {
      setApplyingCrop(false);
    }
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
                Art Direction · Placement &amp; Contrast
              </span>
              <span className="text-[11px] text-[var(--qs-text-secondary)]">
                {headlineRec.placement} · {headlineRec.contrastStyle}
              </span>
            </div>
          </div>
        )}

        <ThumbnailOverlayStudio
          draft={draft}
          onChange={onChange}
          activePreset={{
            platform: activePreset.platform,
            contentType: activePreset.contentType,
            label: activePreset.label,
            width: activePreset.width,
            height: activePreset.height,
            aspectRatio: activePreset.aspectRatio,
          }}
          headlineOptions={
            headlineRec?.headlineOptions ||
            draft.thumbnailHeadlineOptions ||
            (headlineRec ? [headlineRec.primary, headlineRec.alternative || ''].filter(Boolean) : [])
          }
          accentHex={draft.thumbnailOverlay?.accentColor}
          placementHint={headlineRec?.placement}
        />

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
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const dropped = e.dataTransfer?.files?.[0];
            if (dropped) void handleUpload(dropped);
          }}
          className={`rounded-xl border-2 border-dashed p-6 transition-colors space-y-4 ${
            dragActive
              ? 'border-[var(--qs-accent)] bg-[var(--qs-accent-soft)]/50'
              : 'border-black/15 dark:border-white/15 bg-[var(--qs-surface)]'
          }`}
        >
          <div className="flex flex-col items-center text-center gap-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--qs-raised)] text-[var(--qs-accent)]">
              <Upload className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-[var(--qs-text)]">
                {uploading
                  ? 'Uploading thumbnail...'
                  : 'Drag and drop a thumbnail image, browse files, or press Ctrl+V / Cmd+V to paste'}
              </p>
              <p className="text-[11px] text-[var(--qs-text-secondary)] mt-0.5">
                Supports JPG, JPEG, PNG, and WEBP up to 15 MB. Recommended for {activePreset.label}: {activePreset.width} × {activePreset.height}px.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button
              variant="secondary"
              loading={uploading}
              icon={<Upload className="h-4 w-4" />}
              onClick={() => fileInputRef.current?.click()}
            >
              Upload image
            </Button>
            <Button
              variant="primary"
              loading={generating}
              icon={<Sparkles className="h-4 w-4" />}
              onClick={generateThumbnail}
            >
              Generate with AI
            </Button>
          </div>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const dropped = e.dataTransfer?.files?.[0];
            if (dropped) void handleUpload(dropped);
          }}
          className={`rounded-lg border p-4 space-y-3 transition-colors ${
            dragActive
              ? 'border-[var(--qs-accent)] bg-[var(--qs-accent-soft)]/30'
              : 'border-black/15 dark:border-white/15 bg-[var(--qs-surface)]'
          }`}
        >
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
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--qs-text-secondary)]">
              <span>
                Output: {imageDims.w} × {imageDims.h}px
                {imageDims.w === activePreset.width && imageDims.h === activePreset.height
                  ? ' (Matches preset)'
                  : ` (Target: ${activePreset.width} × ${activePreset.height}px)`}
              </span>
              {draft.thumbnailSource === 'manual' && (
                <span className="rounded-full bg-[var(--qs-raised)] px-2 py-0.5 text-[10px] font-medium text-[var(--qs-text)]">
                  Manual upload · protected
                </span>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={<Crop className="h-3.5 w-3.5" />}
              onClick={() => setShowEditor((v) => !v)}
            >
              {showEditor ? 'Close Crop' : 'Crop & Adjust'}
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={draft.thumbnailUrl}
                download={`thumbnail-${activePreset.platform}-${activePreset.contentType}.jpg`}
                className="inline-flex h-8 items-center gap-1.5 rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-xs font-medium text-[var(--qs-text)] hover:bg-[var(--qs-raised)]"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </a>
              <Button variant="ghost" size="sm" loading={uploading} onClick={() => fileInputRef.current?.click()}>
                Replace
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={() => {
                  setImageDims(null);
                  setShowEditor(false);
                  onChange({
                    thumbnailBaseUrl: undefined,
                    thumbnailUrl: '',
                    thumbnailSource: undefined,
                  });
                }}
              >
                Remove
              </Button>
              <Button variant="primary" size="sm" loading={generating} onClick={generateThumbnail}>
                Regenerate
              </Button>
            </div>
          </div>

          {showEditor && (
            <div className="border-t border-black/10 dark:border-white/10 pt-3 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[var(--qs-text)]">Crop & Reposition</span>
                <div className="flex flex-wrap gap-1.5">
                  {(['preset', '16:9', '9:16', '4:5', '1:1'] as const).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setCropAspect(ratio)}
                      className={`px-2 py-1 rounded text-[11px] font-medium border ${
                        cropAspect === ratio
                          ? 'border-[var(--qs-accent)] bg-[var(--qs-accent-soft)] text-[var(--qs-accent)]'
                          : 'border-black/15 dark:border-white/15 text-[var(--qs-text-secondary)]'
                      }`}
                    >
                      {ratio === 'preset' ? `Format (${activePreset.aspectRatio})` : ratio}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mx-auto max-w-[360px] overflow-hidden rounded-lg border border-black/20 dark:border-white/20 bg-black relative">
                <div
                  className="w-full overflow-hidden relative"
                  style={{
                    aspectRatio:
                      cropAspect === 'preset'
                        ? activePreset.aspectRatio.replace(':', ' / ')
                        : cropAspect.replace(':', ' / '),
                  }}
                >
                  <img
                    src={draft.thumbnailUrl}
                    alt="Crop preview"
                    className="h-full w-full object-cover select-none"
                    style={{
                      transform: `scale(${cropZoom}) translate(${cropOffset.x * 0.25}%, ${cropOffset.y * 0.25}%)`,
                      transformOrigin: 'center center',
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--qs-text-secondary)]">Zoom ({cropZoom.toFixed(2)}x)</span>
                  <input
                    type="range"
                    min={1}
                    max={2.5}
                    step={0.05}
                    value={cropZoom}
                    onChange={(e) => setCropZoom(Number(e.target.value))}
                    className="w-full accent-[var(--qs-accent)]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--qs-text-secondary)]">Horizontal ({cropOffset.x}%)</span>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={2}
                    value={cropOffset.x}
                    onChange={(e) => setCropOffset((prev) => ({ ...prev, x: Number(e.target.value) }))}
                    className="w-full accent-[var(--qs-accent)]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--qs-text-secondary)]">Vertical ({cropOffset.y}%)</span>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={2}
                    value={cropOffset.y}
                    onChange={(e) => setCropOffset((prev) => ({ ...prev, y: Number(e.target.value) }))}
                    className="w-full accent-[var(--qs-accent)]"
                  />
                </label>
              </div>

              <div className="flex items-center justify-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<RotateCcw className="h-3.5 w-3.5" />}
                  onClick={() => {
                    setCropAspect('preset');
                    setCropZoom(1);
                    setCropOffset({ x: 0, y: 0 });
                  }}
                >
                  Reset
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  loading={applyingCrop}
                  onClick={() => void applyCropAndSave()}
                >
                  Apply &amp; Save Crop
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
