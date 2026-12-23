import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Circle, AlertCircle, Eye } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { Button, Sheet, StatusChip } from '../../components/ui';
import {
  DEFAULT_COMPOSER_STATE,
  type ComposerDraftState,
  type ComposerSectionId,
} from './types';
import { IdeaFinderSection } from './sections/IdeaFinderSection';
import { ScriptSection } from './sections/ScriptSection';
import { VideoSection } from './sections/VideoSection';
import { ThumbnailSection } from './sections/ThumbnailSection';
import { PostDetailsSection } from './sections/PostDetailsSection';
import { PublishSheet } from './PublishSheet';

const SECTIONS: Array<{ id: ComposerSectionId; label: string }> = [
  { id: 'idea', label: 'Idea' },
  { id: 'script', label: 'Script' },
  { id: 'video', label: 'Video' },
  { id: 'thumbnail', label: 'Thumbnail' },
  { id: 'details', label: 'Post details' },
];

export function ComposerPage() {
  const { id } = useParams<{ id?: string }>();
  const location = useLocation();
  const navState = (location.state || {}) as {
    initialTopic?: string;
    initialScript?: string;
    treatedAsScript?: boolean;
    initialVideoUrl?: string;
    initialVideoName?: string;
    initialVideoSize?: number;
    section?: ComposerSectionId;
  };

  const [draft, setDraft] = useState<ComposerDraftState>(() => ({
    ...DEFAULT_COMPOSER_STATE,
    topic: navState.initialTopic || '',
    title: navState.initialTopic ? navState.initialTopic.slice(0, 80) : DEFAULT_COMPOSER_STATE.title,
    script: navState.initialScript || '',
    treatedAsScript: navState.treatedAsScript,
    videoUrl: navState.initialVideoUrl || '',
    videoName: navState.initialVideoName || '',
    videoSize: navState.initialVideoSize,
    lastOpenSection: navState.section || 'script',
  }));

  const [activeSection, setActiveSection] = useState<ComposerSectionId>(
    navState.section || 'script'
  );
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [dirty, setDirty] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [publishOpen, setPublishOpen] = useState(false);
  const [previewOpenMobile, setPreviewOpenMobile] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const saveTimerRef = useRef<number | null>(null);

  // Restore existing draft when :id is present
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    apiFetch<{ draft?: Record<string, unknown>; body?: string; title?: string }>(`/automation/${id}`)
      .then((res) => {
        if (cancelled) return;
        const rawBody = res.body ? JSON.parse(res.body) : res.draft || res;
        setDraft((prev) => ({
          ...prev,
          id,
          title: (rawBody.title as string) || res.title || prev.title,
          topic: (rawBody.topic as string) || prev.topic,
          script: (rawBody.script as string) || (rawBody.finalScript as string) || prev.script,
          videoUrl: (rawBody.videoUrl as string) || prev.videoUrl,
          videoName: (rawBody.videoName as string) || prev.videoName,
          thumbnailUrl: (rawBody.thumbnail as string) || (rawBody.thumbnailUrl as string) || prev.thumbnailUrl,
          caption: (rawBody.caption as string) || prev.caption,
          hashtags: Array.isArray(rawBody.hashtags) ? (rawBody.hashtags as string[]) : prev.hashtags,
          lastOpenSection: (rawBody.lastOpenSection as ComposerSectionId) || prev.lastOpenSection,
        }));
        if (rawBody.lastOpenSection) {
          setActiveSection(rawBody.lastOpenSection as ComposerSectionId);
        }
      })
      .catch(() => {
        // Keep current state if draft load fails
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const persistDraft = useCallback(async (current: ComposerDraftState) => {
    const hasContent =
      Boolean(current.topic.trim()) ||
      Boolean(current.script.trim()) ||
      Boolean(current.videoUrl) ||
      Boolean(current.thumbnailUrl) ||
      Boolean(current.caption.trim());
    if (!hasContent) return;

    setSaveState('saving');
    try {
      const res = await apiFetch<{ id?: string; draft?: { id: string } }>('/automation/drafts', {
        method: 'POST',
        body: JSON.stringify({
          id: current.id,
          title: current.title || 'Untitled post',
          body: JSON.stringify(current),
        }),
      });
      const savedId = res.id || res.draft?.id;
      if (savedId && !current.id) {
        setDraft((prev) => ({ ...prev, id: savedId }));
      }
      setSaveState('saved');
      setDirty(false);
    } catch {
      setSaveState('error');
    }
  }, []);

  const updateDraft = useCallback((patch: Partial<ComposerDraftState>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  }, []);

  // 1s debounced autosave
  useEffect(() => {
    if (!dirty) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      persistDraft(draft);
    }, 1000);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [dirty, draft, persistDraft]);

  // Warn before leaving only while unsaved or uploading
  useEffect(() => {
    if (!dirty && !uploading) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty, uploading]);

  const switchSection = (next: ComposerSectionId) => {
    if (dirty) persistDraft({ ...draft, lastOpenSection: next });
    setActiveSection(next);
    setDraft((prev) => ({ ...prev, lastOpenSection: next }));
  };

  const handleSelectVideo = (file: File) => {
    const objectUrl = URL.createObjectURL(file);
    updateDraft({ videoUrl: objectUrl, videoName: file.name, videoSize: file.size });
    setUploading(true);
    setUploadProgress(25);
    window.setTimeout(() => {
      setUploadProgress(100);
      setUploading(false);
    }, 600);
  };

  const sectionStatus = useMemo(() => {
    const thumbStale =
      Boolean(draft.thumbnailUrl) &&
      typeof draft.thumbnailGeneratedForVersion === 'number' &&
      draft.scriptVersion > draft.thumbnailGeneratedForVersion;
    const detailsStale =
      Boolean(draft.caption.trim()) &&
      typeof draft.detailsGeneratedForVersion === 'number' &&
      draft.scriptVersion > draft.detailsGeneratedForVersion;

    return {
      idea: draft.topic.trim() ? 'done' : 'empty',
      script: draft.script.trim() ? 'done' : 'empty',
      video: draft.videoUrl ? 'done' : 'empty',
      thumbnail: thumbStale ? 'needs_update' : draft.thumbnailUrl ? 'done' : 'empty',
      details: detailsStale ? 'needs_update' : draft.caption.trim() ? 'done' : 'empty',
    } as Record<ComposerSectionId, 'empty' | 'done' | 'needs_update'>;
  }, [draft]);

  const blockers = useMemo(() => {
    const list: Array<{ label: string; section: ComposerSectionId }> = [];
    if (!draft.videoUrl) list.push({ label: 'Add a video', section: 'video' });
    if (!draft.title.trim() || draft.title === 'Untitled post') {
      list.push({ label: 'Add a post title', section: 'details' });
    }
    return list;
  }, [draft.videoUrl, draft.title]);

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--qs-divider)] pb-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <Link
            to="/dashboard/content"
            aria-label="Back to Content"
            className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--qs-radius-control)] text-[var(--qs-text-secondary)] hover:bg-[var(--qs-raised)]"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <input
            type="text"
            aria-label="Post title"
            value={draft.title}
            onChange={(e) => updateDraft({ title: e.target.value })}
            className="min-w-0 flex-1 bg-transparent text-lg font-semibold text-[var(--qs-text)] focus:outline-none focus:ring-2 focus:ring-[var(--qs-accent)] rounded-[var(--qs-radius-control)] px-2 py-1"
          />
        </div>

        <div className="flex items-center gap-2">
          {saveState === 'saving' && <StatusChip label="Saving..." tone="neutral" />}
          {saveState === 'saved' && <StatusChip label="Saved" tone="success" />}
          {saveState === 'error' && (
            <button
              type="button"
              onClick={() => persistDraft(draft)}
              className="text-xs font-medium text-[var(--qs-danger)] hover:underline"
            >
              Not saved. Retry
            </button>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="lg:hidden"
            icon={<Eye className="h-4 w-4" />}
            onClick={() => setPreviewOpenMobile(true)}
          >
            Preview
          </Button>
          <Button variant="primary" onClick={() => setPublishOpen(true)}>
            Review &amp; publish
          </Button>
        </div>
      </header>

      {/* Context Line */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--qs-text-secondary)]">
        <span>
          Niche: <strong className="text-[var(--qs-text)]">{draft.nicheName}</strong> · Language:{' '}
          <strong className="text-[var(--qs-text)]">{draft.language}</strong> · Tone:{' '}
          <strong className="text-[var(--qs-text)]">{draft.tone}</strong>
        </span>
        <button
          type="button"
          onClick={() => setContextOpen((v) => !v)}
          className="text-[var(--qs-accent)] hover:underline font-medium"
        >
          Change
        </button>
      </div>

      {contextOpen && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-3 text-sm">
          <input
            aria-label="Niche"
            value={draft.nicheName}
            onChange={(e) => updateDraft({ nicheName: e.target.value })}
            className="h-9 rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2.5"
          />
          <input
            aria-label="Language"
            value={draft.language}
            onChange={(e) => updateDraft({ language: e.target.value })}
            className="h-9 rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2.5"
          />
          <input
            aria-label="Tone"
            value={draft.tone}
            onChange={(e) => updateDraft({ tone: e.target.value })}
            className="h-9 rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2.5"
          />
        </div>
      )}

      {/* 3-Column Composer Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[190px_minmax(0,1fr)_280px] gap-6 items-start">
        {/* Left Rail */}
        <nav aria-label="Composer sections" className="flex lg:flex-col gap-1 overflow-x-auto pb-1">
          {SECTIONS.map((sec) => {
            const active = activeSection === sec.id;
            const st = sectionStatus[sec.id];
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => switchSection(sec.id)}
                className={`flex items-center justify-between gap-2 whitespace-nowrap rounded-[var(--qs-radius-control)] px-3 py-2 text-sm font-medium transition-colors min-h-[40px] ${
                  active
                    ? 'bg-[var(--qs-accent-soft)] text-[var(--qs-accent)] font-semibold'
                    : 'text-[var(--qs-text-secondary)] hover:bg-[var(--qs-raised)] hover:text-[var(--qs-text)]'
                }`}
              >
                <span>{sec.label}</span>
                {st === 'done' && <CheckCircle2 className="h-3.5 w-3.5 text-[var(--qs-success)] shrink-0" />}
                {st === 'needs_update' && (
                  <AlertCircle className="h-3.5 w-3.5 text-[var(--qs-warning)] shrink-0" />
                )}
                {st === 'empty' && <Circle className="h-3.5 w-3.5 opacity-30 shrink-0" />}
              </button>
            );
          })}
        </nav>

        {/* Centre Active Section */}
        <section className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-5">
          {activeSection === 'idea' && (
            <IdeaFinderSection
              nicheName={draft.nicheName}
              onUseIdea={(topic) => {
                updateDraft({ topic, title: topic.slice(0, 80) });
                switchSection('script');
              }}
            />
          )}
          {activeSection === 'script' && (
            <ScriptSection draft={draft} onChange={updateDraft} />
          )}
          {activeSection === 'video' && (
            <VideoSection
              draft={draft}
              uploadProgress={uploadProgress}
              uploading={uploading}
              onSelectFile={handleSelectVideo}
              onRemoveVideo={() => updateDraft({ videoUrl: '', videoName: '', videoSize: undefined })}
            />
          )}
          {activeSection === 'thumbnail' && (
            <ThumbnailSection draft={draft} onChange={updateDraft} />
          )}
          {activeSection === 'details' && (
            <PostDetailsSection draft={draft} onChange={updateDraft} />
          )}
        </section>

        {/* Right Rail Preview & Blockers */}
        <aside className="hidden lg:block space-y-4">
          <div className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--qs-text-secondary)]">
              Preview
            </h3>
            {draft.thumbnailUrl ? (
              <img
                src={draft.thumbnailUrl}
                alt="Preview"
                className="w-full aspect-video object-cover rounded-[var(--qs-radius-control)] bg-[var(--qs-raised)]"
              />
            ) : (
              <div className="w-full aspect-video rounded-[var(--qs-radius-control)] bg-[var(--qs-raised)] flex items-center justify-center text-xs text-[var(--qs-text-secondary)]">
                No cover yet
              </div>
            )}
            <p className="text-sm font-medium text-[var(--qs-text)] line-clamp-2">
              {draft.title || 'Untitled post'}
            </p>
            {draft.caption && (
              <p className="text-xs text-[var(--qs-text-secondary)] line-clamp-3">{draft.caption}</p>
            )}
          </div>

          {blockers.length > 0 && (
            <div className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--qs-text-secondary)]">
                Still needed
              </h3>
              <ul className="space-y-1">
                {blockers.map((b) => (
                  <li key={b.section}>
                    <button
                      type="button"
                      onClick={() => switchSection(b.section)}
                      className="text-xs font-medium text-[var(--qs-accent)] hover:underline"
                    >
                      {b.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>

      {/* Mobile Preview Sheet */}
      <Sheet open={previewOpenMobile} onClose={() => setPreviewOpenMobile(false)} title="Preview">
        <div className="space-y-3">
          {draft.thumbnailUrl && (
            <img
              src={draft.thumbnailUrl}
              alt="Preview"
              className="w-full aspect-video object-cover rounded-[var(--qs-radius-control)]"
            />
          )}
          <p className="text-sm font-semibold">{draft.title}</p>
          <p className="text-xs text-[var(--qs-text-secondary)]">{draft.caption || 'No caption yet.'}</p>
        </div>
      </Sheet>

      <PublishSheet
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        draft={draft}
      />
    </div>
  );
}
