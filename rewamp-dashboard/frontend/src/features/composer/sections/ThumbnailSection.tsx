import { useRef, useState } from 'react';
import { Pencil, Sparkles, Upload } from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { Button, ErrorState } from '../../../components/ui';
import type { ComposerDraftState } from '../types';

export function ThumbnailSection({
  draft,
  onChange,
}: {
  draft: ComposerDraftState;
  onChange: (patch: Partial<ComposerDraftState>) => void;
}) {
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const scriptChanged =
    Boolean(draft.thumbnailUrl) &&
    typeof draft.thumbnailGeneratedForVersion === 'number' &&
    draft.scriptVersion > draft.thumbnailGeneratedForVersion;

  const generateThumbnail = async () => {
    const promptContext = draft.script.trim() || draft.topic.trim() || draft.title.trim();
    if (!promptContext || promptContext === 'Untitled post') {
      setError('Add a topic or script first so we can generate a cover.');
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const res = await apiFetch<{ thumbnailUrl?: string; imageUrl?: string; dataUri?: string }>(
        '/automation/thumbnail',
        {
          method: 'POST',
          body: JSON.stringify({
            title: draft.title,
            topic: draft.topic,
            script: draft.script,
            niche: draft.nicheName,
            aspectRatio: '16:9',
          }),
        }
      );
      const url = res.thumbnailUrl || res.imageUrl || res.dataUri || '';
      if (url) {
        onChange({
          thumbnailUrl: url,
          thumbnailGeneratedForVersion: draft.scriptVersion,
        });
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
          Generate a cover with AI or upload your own.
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
