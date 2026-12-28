import { Suspense, lazy } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { Button } from '../../../components/ui';
import type { ComposerDraftState } from '../types';
import { getThumbnailPreset } from '../thumbnailPresets';

const ThumbnailStudio = lazy(() =>
  import('../studio/ThumbnailStudio').then((m) => ({ default: m.ThumbnailStudio }))
);

export function ThumbnailStudioSection({
  draft,
  onChange,
  onGoToThumbnail,
}: {
  draft: ComposerDraftState;
  onChange: (patch: Partial<ComposerDraftState>) => void;
  onGoToThumbnail: () => void;
}) {
  const preset = getThumbnailPreset('youtube', 'long');

  if (!draft.thumbnailUrl) {
    return (
      <div className="rounded-[var(--qs-radius-panel)] border-2 border-dashed border-[var(--qs-divider)] bg-[var(--qs-surface)] p-8 text-center space-y-3">
        <ImageIcon className="mx-auto h-8 w-8 text-[var(--qs-text-secondary)]" />
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--qs-text)]">No thumbnail yet</h3>
          <p className="text-xs text-[var(--qs-text-secondary)]">
            Upload or generate a thumbnail in Step 5 (Thumbnail) to edit it in Thumbnail Studio, or click Next to continue without a custom thumbnail.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={onGoToThumbnail}>
          Go to Step 5: Thumbnail
        </Button>
      </div>
    );
  }

  return (
    <Suspense
      fallback={
        <div className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] p-6 text-xs text-[var(--qs-text-secondary)]">
          Loading Thumbnail Studio...
        </div>
      }
    >
      <ThumbnailStudio
        imageUrl={draft.thumbnailUrl}
        baseImageUrl={draft.thumbnailBaseUrl}
        width={preset.width}
        height={preset.height}
        platform="youtube"
        formatLabel={preset.label}
        safeZoneLabel={preset.safeZoneHint}
        initialHeadline={draft.thumbnailHeadline}
        initialProjectJson={draft.thumbnailProject}
        onSave={({ thumbnailUrl, projectJson }) => {
          onChange({
            thumbnailUrl,
            thumbnailBaseUrl: draft.thumbnailBaseUrl || draft.thumbnailUrl,
            thumbnailProject: projectJson,
          });
        }}
      />
    </Suspense>
  );
}
