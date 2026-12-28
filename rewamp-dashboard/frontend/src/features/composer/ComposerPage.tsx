import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Circle, AlertCircle, Eye } from 'lucide-react';
import { apiFetch, getStoredToken } from '../../lib/api';
import { Button, Sheet, StatusChip } from '../../components/ui';
import {
  DEFAULT_COMPOSER_STATE,
  type ComposerDraftState,
  type ComposerSectionId,
} from './types';
import { IdeaFinderSection } from './sections/IdeaFinderSection';
import { PersonalizeSection } from './sections/PersonalizeSection';
import { ScriptSection } from './sections/ScriptSection';
import { VideoSection } from './sections/VideoSection';
import { ThumbnailSection } from './sections/ThumbnailSection';
import { ThumbnailStudioSection } from './sections/ThumbnailStudioSection';
import { PostDetailsSection } from './sections/PostDetailsSection';
import { PublishSheet } from './PublishSheet';

const SECTIONS: Array<{ id: ComposerSectionId; label: string }> = [
  { id: 'idea', label: 'Idea' },
  { id: 'personalize', label: 'Personalize' },
  { id: 'script', label: 'Script' },
  { id: 'video', label: 'Video' },
  { id: 'thumbnail', label: 'Thumbnail' },
  { id: 'thumbnail_studio', label: 'Thumbnail Studio' },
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
    nicheId?: string;
    nicheName?: string;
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
    nicheId: navState.nicheId,
    nicheName: navState.nicheName || DEFAULT_COMPOSER_STATE.nicheName,
    lastOpenSection: navState.section || 'script',
  }));

  const [activeSection, setActiveSection] = useState<ComposerSectionId>(
    navState.section || 'script'
  );
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [dirty, setDirty] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const hydratedRef = useRef(!id);
  const saveSeqRef = useRef(0);
  const [publishOpen, setPublishOpen] = useState(false);
  const [previewOpenMobile, setPreviewOpenMobile] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const [nicheProfiles, setNicheProfiles] = useState<
    Array<{ id: string; profileName: string; category?: string; isActiveProfile?: boolean }>
  >([]);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    apiFetch<{
      profiles?: Array<{
        id: string;
        profileId?: string;
        profileName: string;
        category?: string;
        isActiveProfile?: boolean;
        metadata?: { language?: string; tone?: string } | null;
      }>;
    }>('/niche-brief/profiles')
      .then((res) => {
        const list = res.profiles || [];
        setNicheProfiles(list);
        const preferred =
          (navState.nicheId &&
            list.find((p) => p.profileId === navState.nicheId || p.id === navState.nicheId)) ||
          list.find((p) => p.isActiveProfile) ||
          list[0];
        if (preferred && !id) {
          setDraft((prev) => ({
            ...prev,
            nicheId: prev.nicheId || preferred.profileId || preferred.id,
            nicheName:
              prev.nicheName === 'Default Niche'
                ? preferred.profileName || preferred.category || prev.nicheName
                : prev.nicheName,
            ...(preferred.metadata?.language && prev.language === DEFAULT_COMPOSER_STATE.language
              ? { language: preferred.metadata.language }
              : {}),
            ...(preferred.metadata?.tone && prev.tone === DEFAULT_COMPOSER_STATE.tone
              ? { tone: preferred.metadata.tone }
              : {}),
          }));
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Restore existing draft when :id is present
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    apiFetch<Record<string, unknown>>(`/automation/${id}`)
      .then((res) => {
        if (cancelled) return;
        const container = (res.draft as Record<string, unknown>) || res;
        const rawSource = container.liteBody ?? container.body ?? container;
        const rawBody: Record<string, unknown> =
          typeof rawSource === 'string'
            ? (JSON.parse(rawSource) as Record<string, unknown>)
            : ((rawSource as Record<string, unknown>) || {});
        setDraft((prev) => ({
          ...prev,
          id,
          title: (rawBody.title as string) || (container.title as string) || prev.title,
          topic: (rawBody.topic as string) || prev.topic,
          script:
            (rawBody.script as string) ||
            (rawBody.finalScript as string) ||
            (rawBody.unifiedScript as string) ||
            prev.script,
          personalize: (rawBody.personalize as ComposerDraftState['personalize']) || prev.personalize,
          nicheName: (rawBody.nicheName as string) || prev.nicheName,
          language: (rawBody.language as string) || prev.language,
          tone: (rawBody.tone as string) || prev.tone,
          durationSec: (rawBody.durationSec as number) || prev.durationSec,
          videoUrl:
            typeof rawBody.videoUrl === 'string' && !rawBody.videoUrl.startsWith('blob:')
              ? rawBody.videoUrl
              : prev.videoUrl,
          videoName: (rawBody.videoName as string) || prev.videoName,
          videoSize: (rawBody.videoSize as number) || prev.videoSize,
          thumbnailUrl:
            (rawBody.thumbnailUrl as string) || (rawBody.thumbnail as string) || prev.thumbnailUrl,
          thumbnailBaseUrl: (rawBody.thumbnailBaseUrl as string) || prev.thumbnailBaseUrl,
          thumbnailProject: (rawBody.thumbnailProject as string) || prev.thumbnailProject,
          thumbnailHeadline: (rawBody.thumbnailHeadline as string) || prev.thumbnailHeadline,
          thumbnailHeadlineOptions: Array.isArray(rawBody.thumbnailHeadlineOptions)
            ? (rawBody.thumbnailHeadlineOptions as string[])
            : prev.thumbnailHeadlineOptions,
          thumbnailOverlay:
            rawBody.thumbnailOverlay && typeof rawBody.thumbnailOverlay === 'object'
              ? (rawBody.thumbnailOverlay as ComposerDraftState['thumbnailOverlay'])
              : prev.thumbnailOverlay,
          thumbnailSource:
            rawBody.thumbnailSource === 'manual' || rawBody.thumbnailSource === 'ai'
              ? rawBody.thumbnailSource
              : prev.thumbnailSource,
          thumbnailPrompt: (rawBody.thumbnailPrompt as string) || prev.thumbnailPrompt,
          scriptSources: Array.isArray(rawBody.scriptSources)
            ? (rawBody.scriptSources as ComposerDraftState['scriptSources'])
            : prev.scriptSources,
          scriptVersion:
            typeof rawBody.scriptVersion === 'number' ? rawBody.scriptVersion : prev.scriptVersion,
          thumbnailGeneratedForVersion:
            typeof rawBody.thumbnailGeneratedForVersion === 'number'
              ? rawBody.thumbnailGeneratedForVersion
              : prev.thumbnailGeneratedForVersion,
          detailsGeneratedForVersion:
            typeof rawBody.detailsGeneratedForVersion === 'number'
              ? rawBody.detailsGeneratedForVersion
              : prev.detailsGeneratedForVersion,
          treatedAsScript:
            typeof rawBody.treatedAsScript === 'boolean'
              ? rawBody.treatedAsScript
              : prev.treatedAsScript,
          caption: (rawBody.caption as string) || prev.caption,
          hashtags: Array.isArray(rawBody.hashtags) ? (rawBody.hashtags as string[]) : prev.hashtags,
          platformOverrides:
            (rawBody.platformOverrides as ComposerDraftState['platformOverrides']) ||
            prev.platformOverrides,
          selectedPlatforms: Array.isArray(rawBody.selectedPlatforms)
            ? (rawBody.selectedPlatforms as ComposerDraftState['selectedPlatforms'])
            : prev.selectedPlatforms,
          lastOpenSection: (rawBody.lastOpenSection as ComposerSectionId) || prev.lastOpenSection,
        }));
        if (rawBody.lastOpenSection) {
          setActiveSection(rawBody.lastOpenSection as ComposerSectionId);
        }
        hydratedRef.current = true;
      })
      .catch(() => {
        hydratedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const persistDraft = useCallback(async (current: ComposerDraftState) => {
    if (!hydratedRef.current) return;
    const persistentVideoUrl =
      current.videoUrl && !current.videoUrl.startsWith('blob:') ? current.videoUrl : '';
    const hasContent =
      Boolean(current.topic.trim()) ||
      Boolean(current.script.trim()) ||
      Boolean(persistentVideoUrl) ||
      Boolean(current.thumbnailUrl) ||
      Boolean(current.caption.trim());
    if (!hasContent) return;

    const seq = ++saveSeqRef.current;
    setSaveState('saving');
    try {
      const payloadToSave = {
        ...current,
        videoUrl: persistentVideoUrl,
        thumbnail: current.thumbnailUrl || undefined,
      };
      const res = await apiFetch<{ id?: string; draft?: { id: string } }>('/automation/drafts', {
        method: 'POST',
        body: JSON.stringify({
          ...payloadToSave,
          id: current.id,
          title: current.title || 'Untitled post',
        }),
      });
      if (seq !== saveSeqRef.current) return;
      const savedId = res.id || res.draft?.id;
      if (savedId && !current.id) {
        setDraft((prev) => ({ ...prev, id: savedId }));
      }
      setSaveState('saved');
      setDirty(false);
    } catch {
      if (seq === saveSeqRef.current) setSaveState('error');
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

  // Flush unsaved draft when navigating away
  const latestDraftRef = useRef(draft);
  const latestDirtyRef = useRef(dirty);
  latestDraftRef.current = draft;
  latestDirtyRef.current = dirty;
  useEffect(() => {
    return () => {
      if (latestDirtyRef.current) {
        persistDraft(latestDraftRef.current);
      }
    };
  }, [persistDraft]);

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
    const localPreviewUrl = URL.createObjectURL(file);
    setDraft((prev) => ({
      ...prev,
      videoUrl: localPreviewUrl,
      videoName: file.name,
      videoSize: file.size,
    }));
    setUploading(true);
    setUploadProgress(0);
    setUploadError(null);

    const formData = new FormData();
    formData.append('videoFile', file);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/automation/drafts/video', true);
    xhr.withCredentials = true;
    const token = getStoredToken();
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) {
        setUploadProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };

    xhr.onload = () => {
      setUploading(false);
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const data = JSON.parse(xhr.responseText) as {
            videoUrl: string;
            videoName?: string;
            videoSize?: number;
          };
          URL.revokeObjectURL(localPreviewUrl);
          setUploadProgress(100);
          setDraft((prev) => {
            const next = {
              ...prev,
              videoUrl: data.videoUrl,
              videoName: data.videoName || file.name,
              videoSize: data.videoSize || file.size,
            };
            persistDraft(next);
            return next;
          });
        } catch {
          setUploadError('Invalid response from video upload.');
        }
      } else {
        setUploadError(`Video upload failed (${xhr.status}).`);
      }
    };

    xhr.onerror = () => {
      setUploading(false);
      setUploadError('Network error while uploading video.');
    };

    xhr.send(formData);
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

    const hasPersonalize = Boolean(
      draft.personalize?.keyTakeaway?.trim() ||
        draft.personalize?.personalAngle?.trim() ||
        draft.personalize?.painPoint?.trim() ||
        draft.personalize?.proofOrExample?.trim() ||
        draft.personalize?.cta?.trim()
    );

    return {
      idea: draft.topic.trim() ? 'done' : 'empty',
      personalize: hasPersonalize ? 'done' : 'empty',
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
          {uploading && <StatusChip label={`Uploading video ${uploadProgress}%`} tone="accent" />}
          {uploadError && <StatusChip label={uploadError} tone="danger" />}
          {!uploading && saveState === 'saving' && <StatusChip label="Saving..." tone="neutral" />}
          {!uploading && saveState === 'saved' && <StatusChip label="Saved" tone="success" />}
          {!uploading && saveState === 'error' && (
            <button
              type="button"
              onClick={() => persistDraft(draft)}
              className="text-xs font-medium text-[var(--qs-danger)] hover:underline"
            >
              Not saved. Retry
            </button>
          )}
          <Button
            variant="secondary"
            size="sm"
            disabled={uploading || saveState === 'saving'}
            onClick={() => persistDraft(draft)}
          >
            Save draft
          </Button>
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
          Niche: <strong className="text-[var(--qs-text)]">{draft.nicheName}</strong>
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
        <div className="max-w-sm rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] p-3 text-sm">
          {nicheProfiles.length > 0 ? (
            <select
              aria-label="Niche Brief"
              value={draft.nicheName}
              onChange={(e) => {
                const nextName = e.target.value;
                const matched = nicheProfiles.find(
                  (p) => (p.profileName || p.category || 'Niche Brief') === nextName
                );
                const nextId = matched?.id;
                updateDraft({ nicheId: nextId, nicheName: nextName });
                window.dispatchEvent(
                  new CustomEvent('rewamp:niche-changed', {
                    detail: { nicheId: nextId, nicheName: nextName },
                  })
                );
              }}
              className="h-9 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2.5"
            >
              {nicheProfiles.map((p) => {
                const label = p.profileName || p.category || 'Niche Brief';
                return (
                  <option key={p.id} value={label}>
                    {label}
                  </option>
                );
              })}
            </select>
          ) : (
            <input
              aria-label="Niche"
              value={draft.nicheName}
              onChange={(e) => updateDraft({ nicheName: e.target.value })}
              className="h-9 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2.5"
            />
          )}
        </div>
      )}

      {/* Dedicated Full-Width Thumbnail Studio Workspace */}
      {activeSection === 'thumbnail_studio' ? (
        <div className="space-y-3">
          <nav aria-label="Composer steps" className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {SECTIONS.map((sec, idx) => {
              const active = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => switchSection(sec.id)}
                  className={`flex items-center gap-1.5 whitespace-nowrap rounded-[var(--qs-radius-control)] border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-[var(--qs-divider)] bg-[var(--qs-primary-fill)] text-[var(--qs-primary-fg)] font-semibold'
                      : 'border-transparent text-[var(--qs-text-secondary)] hover:bg-[var(--qs-raised)] hover:text-[var(--qs-text)]'
                  }`}
                >
                  <span className="opacity-65">{idx + 1}.</span>
                  <span>{sec.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setPublishOpen(true)}
              className="flex items-center gap-1.5 whitespace-nowrap rounded-[var(--qs-radius-control)] px-2.5 py-1.5 text-xs font-medium text-[var(--qs-accent)] hover:bg-[var(--qs-accent-soft)] transition-colors"
            >
              <span className="opacity-75">{SECTIONS.length + 1}.</span>
              <span>Review &amp; Publish</span>
            </button>
          </nav>

          <ThumbnailStudioSection
            draft={draft}
            onChange={updateDraft}
            onGoToThumbnail={() => switchSection('thumbnail')}
          />

          <div className="flex items-center justify-between pt-1">
            <Button variant="secondary" size="sm" onClick={() => switchSection('thumbnail')}>
              Back to Thumbnail
            </Button>
            <Button variant="primary" size="sm" onClick={() => switchSection('details')}>
              Continue to Post Details
            </Button>
          </div>
        </div>
      ) : (
      /* 3-Column Composer Workspace */
      <div className="grid grid-cols-1 lg:grid-cols-[190px_minmax(0,1fr)_280px] gap-6 items-start">
        {/* Left Rail */}
        <nav aria-label="Composer sections" className="flex lg:flex-col gap-1 overflow-x-auto pb-1">
          {SECTIONS.map((sec, idx) => {
            const active = activeSection === sec.id;
            const st = sectionStatus[sec.id];
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => switchSection(sec.id)}
                className={`flex items-center justify-between gap-2 whitespace-nowrap rounded-[var(--qs-radius-control)] border-2 px-3 py-2 text-sm font-medium transition-colors min-h-[40px] ${
                  active
                    ? 'border-[var(--qs-divider)] bg-[var(--qs-primary-fill)] text-[var(--qs-primary-fg)] font-semibold shadow-[var(--qs-shadow-sm)]'
                    : 'border-transparent text-[var(--qs-text-secondary)] hover:bg-[var(--qs-raised)] hover:text-[var(--qs-text)]'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span className="text-[11px] opacity-65">{idx + 1}.</span>
                  <span>{sec.label}</span>
                </span>
                {st === 'done' && <CheckCircle2 className="h-3.5 w-3.5 text-[var(--qs-success)] shrink-0" />}
                {st === 'needs_update' && (
                  <AlertCircle className="h-3.5 w-3.5 text-[var(--qs-warning)] shrink-0" />
                )}
                {st === 'empty' && <Circle className="h-3.5 w-3.5 opacity-30 shrink-0" />}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setPublishOpen(true)}
            className="flex items-center justify-between gap-2 whitespace-nowrap rounded-[var(--qs-radius-control)] px-3 py-2 text-sm font-medium text-[var(--qs-accent)] hover:bg-[var(--qs-accent-soft)] transition-colors min-h-[40px]"
          >
            <span className="flex items-center gap-1.5">
              <span className="text-[11px] opacity-75">{SECTIONS.length + 1}.</span>
              <span>Review &amp; Publish</span>
            </span>
          </button>
        </nav>

        {/* Centre Active Section */}
        <section className="rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] p-6">
          {activeSection === 'idea' && (
            <IdeaFinderSection
              nicheId={draft.nicheId}
              nicheName={draft.nicheName}
              onUseIdea={(topic) => {
                updateDraft({ topic, title: topic.slice(0, 80) });
                switchSection('personalize');
              }}
            />
          )}
          {activeSection === 'personalize' && (
            <PersonalizeSection draft={draft} onChange={updateDraft} />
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

          {/* Previous / Next Step Navigation */}
          <div className="mt-6 flex items-center justify-between border-t-2 border-[var(--qs-divider)] pt-4">
            <Button
              variant="secondary"
              size="sm"
              disabled={SECTIONS.findIndex((s) => s.id === activeSection) === 0}
              onClick={() => {
                const idx = SECTIONS.findIndex((s) => s.id === activeSection);
                if (idx > 0) switchSection(SECTIONS[idx - 1].id);
              }}
            >
              Previous
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                const idx = SECTIONS.findIndex((s) => s.id === activeSection);
                if (idx < SECTIONS.length - 1) {
                  switchSection(SECTIONS[idx + 1].id);
                } else {
                  setPublishOpen(true);
                }
              }}
            >
              {activeSection === 'details' ? 'Next: Publish' : 'Next'}
            </Button>
          </div>
        </section>

        {/* Right Rail Preview & Blockers */}
        <aside className="hidden lg:block space-y-5">
          <div className="rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] p-5 space-y-3">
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
            <div className="rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-pastel-yellow)] p-4 space-y-2">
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
      )}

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
