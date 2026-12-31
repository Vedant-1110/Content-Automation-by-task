import { useRef, useState, type DragEvent } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { Button, StatusChip } from '../../../components/ui';
import type { ComposerDraftState } from '../types';

export function VideoSection({
  draft,
  uploadProgress,
  uploading,
  onSelectFile,
  onRemoveVideo,
}: {
  draft: ComposerDraftState;
  uploadProgress: number;
  uploading: boolean;
  onSelectFile: (file: File) => void;
  onRemoveVideo: () => void;
}) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('video/')) {
      onSelectFile(file);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-[var(--qs-text)]">Video</h2>
          <p className="text-xs text-[var(--qs-text-secondary)]">
            MP4, MOV, or WebM up to 2 GB. Uploads continue if you switch sections.
          </p>
        </div>
        {uploading && <StatusChip label={`Uploading ${uploadProgress}%`} tone="accent" />}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onSelectFile(file);
          e.target.value = '';
        }}
      />

      {!draft.videoUrl ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`rounded-[var(--qs-radius-panel)] border-2 border-dashed p-6 sm:p-10 text-center transition-colors ${
            dragging
              ? 'border-[var(--qs-accent)] bg-[var(--qs-accent-soft)]'
              : 'border-[var(--qs-divider)] bg-[var(--qs-surface)]'
          }`}
        >
          <Upload className="mx-auto h-7 w-7 text-[var(--qs-text-secondary)]" />
          <p className="mt-2 text-sm font-medium text-[var(--qs-text)]">
            Drop your video here, or browse
          </p>
          <div className="mt-3">
            <Button variant="primary" size="sm" onClick={() => inputRef.current?.click()}>
              Choose video
            </Button>
          </div>
        </div>
      ) : (
        <div className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 space-y-3">
          <video
            src={draft.videoUrl}
            controls
            className="w-full max-h-[340px] rounded-[var(--qs-radius-control)] bg-black"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-medium text-[var(--qs-text)] truncate">
                {draft.videoName || 'Selected video'}
              </p>
              {draft.videoSize ? (
                <p className="text-xs text-[var(--qs-text-secondary)]">
                  {(draft.videoSize / (1024 * 1024)).toFixed(1)} MB
                </p>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => inputRef.current?.click()}>
                Replace
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={onRemoveVideo}
              >
                Remove
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
