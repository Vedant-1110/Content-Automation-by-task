import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  ExternalLink,
  Film,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  STAGE_META,
  STAGE_ORDER,
  STATUS_LABELS,
  type ContentProject,
  type StageStatus,
  type StageType,
} from './plannerTypes';

interface ProjectDetailDrawerProps {
  project: ContentProject;
  initialStage?: StageType;
  onClose: () => void;
  onUpdated: (project: ContentProject) => void;
  onDeleted: (projectId: string) => void;
}

export function ProjectDetailDrawer({
  project,
  initialStage = 'script',
  onClose,
  onUpdated,
  onDeleted,
}: ProjectDetailDrawerProps) {
  const navigate = useNavigate();
  const [activeStage, setActiveStage] = useState<StageType>(initialStage);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Project-level editable fields
  const [topic, setTopic] = useState(project.topic);
  const [format, setFormat] = useState(project.format);
  const [projectNotes, setProjectNotes] = useState(project.notes);
  const [defaultReminderTime, setDefaultReminderTime] = useState(project.defaultReminderTime);
  const [remindersEnabled, setRemindersEnabled] = useState(project.remindersEnabled);

  // Current stage editable fields
  const stageObj = project.stages.find((s) => s.type === activeStage) || project.stages[0];
  const [schedDate, setSchedDate] = useState(stageObj?.scheduledDate || '');
  const [schedTime, setSchedTime] = useState(stageObj?.scheduledTime || '');
  const [stageNotes, setStageNotes] = useState(stageObj?.notes || '');
  const [stageReminderEnabled, setStageReminderEnabled] = useState(
    stageObj?.reminderEnabled ?? true
  );

  // Stage-specific content fields
  const [rawVideoLink, setRawVideoLink] = useState('');
  const [editedVideoLink, setEditedVideoLink] = useState('');

  useEffect(() => {
    setActiveStage(initialStage);
  }, [initialStage, project.id]);

  useEffect(() => {
    setTopic(project.topic);
    setFormat(project.format);
    setProjectNotes(project.notes);
    setDefaultReminderTime(project.defaultReminderTime);
    setRemindersEnabled(project.remindersEnabled);
  }, [project]);

  useEffect(() => {
    const s = project.stages.find((st) => st.type === activeStage);
    if (!s) return;
    setSchedDate(s.scheduledDate || '');
    setSchedTime(s.scheduledTime || '');
    setStageReminderEnabled(s.reminderEnabled);

    const c = s.content || {};
    const savedRemarks =
      (typeof c.remarks === 'string' && c.remarks) ||
      s.notes ||
      (typeof c.instructions === 'string' ? c.instructions : '') ||
      '';
    setStageNotes(savedRemarks);

    if (activeStage === 'shoot') {
      setRawVideoLink(typeof c.rawVideoLink === 'string' ? c.rawVideoLink : '');
    } else if (activeStage === 'editing') {
      setEditedVideoLink(typeof c.editedVideoLink === 'string' ? c.editedVideoLink : '');
    }
  }, [activeStage, project]);

  const flashSaved = (msg: string) => {
    setSaveMsg(msg);
    setTimeout(() => setSaveMsg(null), 3000);
  };

  const validateReferenceUrl = (url: string, label: string): boolean => {
    const trimmed = url.trim();
    if (!trimmed) return true;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setError(`${label} must start with http:// or https://`);
        return false;
      }
      return true;
    } catch {
      setError(`${label} must be a valid HTTP or HTTPS URL.`);
      return false;
    }
  };

  const handleSaveProjectMeta = async () => {
    if (!topic.trim()) {
      setError('Topic cannot be empty.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ project: ContentProject }>(
        `/calendar/projects/${project.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            topic: topic.trim(),
            format,
            notes: projectNotes,
            defaultReminderTime,
            remindersEnabled,
          }),
        }
      );
      onUpdated(res.project);
      flashSaved('Project updated.');
    } catch (err) {
      setError((err as Error).message || 'Failed to update project.');
    } finally {
      setSaving(false);
    }
  };

  const buildStageContent = (): Record<string, unknown> => {
    if (activeStage === 'shoot') {
      return {
        rawVideoLink: rawVideoLink.trim(),
        remarks: stageNotes,
      };
    }
    if (activeStage === 'editing') {
      return {
        editedVideoLink: editedVideoLink.trim(),
        remarks: stageNotes,
      };
    }
    return {
      remarks: stageNotes,
    };
  };

  const handleSaveStage = async (
    overrideStatus?: StageStatus
  ): Promise<ContentProject | null> => {
    if (activeStage === 'shoot' && !validateReferenceUrl(rawVideoLink, 'Raw Shoot Video Link')) {
      return null;
    }
    if (activeStage === 'editing' && !validateReferenceUrl(editedVideoLink, 'Edited / Final Video Link')) {
      return null;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ project: ContentProject }>(
        `/calendar/projects/${project.id}/stages/${activeStage}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            scheduledDate: schedDate.trim() || null,
            scheduledTime: schedTime.trim() || null,
            ...(overrideStatus ? { status: overrideStatus } : {}),
            notes: stageNotes,
            reminderEnabled: stageReminderEnabled,
            content: buildStageContent(),
          }),
        }
      );
      onUpdated(res.project);
      flashSaved(`${STAGE_META[activeStage].label} stage saved.`);
      return res.project;
    } catch (err) {
      setError((err as Error).message || 'Failed to save stage.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const resolveDraftId = async (currentProject: ContentProject): Promise<string | null> => {
    if (currentProject.linkedDraftId) return currentProject.linkedDraftId;
    const ensured = await apiFetch<{ project: ContentProject; linkedDraftId?: string | null }>(
      `/calendar/projects/${currentProject.id}/ensure-draft`,
      { method: 'POST' }
    );
    onUpdated(ensured.project);
    return ensured.linkedDraftId || ensured.project.linkedDraftId || null;
  };

  const openComposer = async (
    targetSection: 'script' | 'video' | 'details',
    openPublish = false,
    saveBeforeNavigate = false
  ) => {
    setError(null);
    let currentProj = project;
    if (saveBeforeNavigate) {
      const saved = await handleSaveStage();
      if (!saved) return;
      currentProj = saved;
    }
    try {
      const draftId = await resolveDraftId(currentProj);
      if (!draftId) {
        setError('Could not resolve associated draft for this project.');
        return;
      }
      navigate(`/dashboard/composer/${draftId}`, {
        state: {
          section: targetSection,
          ...(openPublish ? { openPublish: true } : {}),
        },
      });
    } catch (err) {
      setError((err as Error).message || 'Failed to open Content Composer.');
    }
  };

  const handleDeleteProject = async () => {
    if (!confirm(`Delete "${project.topic}" and all 5 production stages?`)) return;
    await apiFetch(`/calendar/projects/${project.id}`, { method: 'DELETE' });
    onDeleted(project.id);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45">
      <div className="w-full max-w-2xl h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center gap-2">
              <input
                aria-label="Project topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="text-base font-semibold bg-transparent border-b border-transparent focus:border-indigo-500 focus:outline-none text-slate-900 dark:text-white w-full"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{project.platforms.join(' · ')}</span>
              <span>·</span>
              <select
                aria-label="Content format"
                value={format}
                onChange={(e) => setFormat(e.target.value)}
                className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-xs"
              >
                <option value="Short / Reel">Short / Reel</option>
                <option value="Long-form Video">Long-form Video</option>
                <option value="Carousel / Post">Carousel / Post</option>
              </select>
              <span>·</span>
              <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                {project.completedCount}/{project.totalStages} stages ({project.progressPercent}%)
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-indigo-600 transition-all"
                style={{ width: `${project.progressPercent}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                void openComposer(
                  activeStage === 'editing'
                    ? 'video'
                    : activeStage === 'metadata' || activeStage === 'publish'
                      ? 'details'
                      : 'script',
                  activeStage === 'publish'
                )
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              title="Open linked draft in Content Composer"
            >
              Composer <ExternalLink className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => void handleDeleteProject()}
              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
              title="Delete project"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close drawer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Project Settings Bar */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2">
            <Bell className="h-3.5 w-3.5 text-indigo-500" />
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={remindersEnabled}
                onChange={(e) => setRemindersEnabled(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>Reminders</span>
            </label>
            <input
              type="time"
              value={defaultReminderTime}
              disabled={!remindersEnabled}
              onChange={(e) => setDefaultReminderTime(e.target.value)}
              className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-xs"
            />
            <span className="text-[11px] text-slate-400">({project.timezone})</span>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveProjectMeta()}
            className="px-2.5 py-1 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium disabled:opacity-50"
          >
            Save Project Info
          </button>
        </div>

        {/* 5-Stage Selector */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {STAGE_ORDER.map((st, idx) => {
            const s = project.stages.find((x) => x.type === st);
            const meta = STAGE_META[st];
            const isActive = activeStage === st;
            const isDone = s?.status === 'completed';
            return (
              <button
                key={st}
                type="button"
                onClick={() => setActiveStage(st)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap transition-colors ${
                  isActive
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-200 font-semibold'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                <span>
                  {idx + 1}. {meta.label}
                </span>
                {isDone && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
          {saveMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              {saveMsg}
            </div>
          )}

          {/* Stage Schedule & Status Controls */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3 bg-slate-50/50 dark:bg-slate-950/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {STAGE_META[activeStage].label} Schedule &amp; Status
              </span>
              {stageObj?.reminder && (
                <span className="text-[11px] text-slate-500">
                  Reminder: {stageObj.reminder.deliveryStatus} (
                  {new Date(stageObj.reminder.scheduledFor).toLocaleString()})
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Scheduled Date</label>
                <input
                  type="date"
                  value={schedDate}
                  onChange={(e) => setSchedDate(e.target.value)}
                  className="input w-full text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Time (Optional)</label>
                <input
                  type="time"
                  value={schedTime}
                  onChange={(e) => setSchedTime(e.target.value)}
                  className="input w-full text-xs"
                />
              </div>
              <div className="flex items-end pb-1.5">
                <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stageReminderEnabled}
                    onChange={(e) => setStageReminderEnabled(e.target.checked)}
                    className="accent-indigo-600"
                  />
                  <span>Stage reminder</span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(['not_started', 'in_progress', 'completed', 'skipped'] as StageStatus[]).map(
                (st) => {
                  const selected = stageObj?.status === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveStage(st)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                        selected
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {STATUS_LABELS[st]}
                    </button>
                  );
                }
              )}
            </div>
          </div>

          {/* Stage-Specific Functional Content */}
          {activeStage === 'script' && (
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Script Stage
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Create or edit your script inside the Main Content Composer.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void openComposer('script', false, true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  Create / Edit Script <ExternalLink className="h-3.5 w-3.5" />
                </button>
              </div>
              {project.linkedDraft?.script ? (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 p-3">
                  <div className="text-[11px] font-medium text-slate-500 mb-1">
                    Saved Script Preview
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap line-clamp-6">
                    {project.linkedDraft.script}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-500 italic">
                  No script saved yet. Click &quot;Create / Edit Script&quot; to write or generate one in Content Composer.
                </p>
              )}
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Remarks (Optional)
                </label>
                <textarea
                  rows={2}
                  className="input w-full text-xs"
                  placeholder="Optional script remarks..."
                  value={stageNotes}
                  onChange={(e) => setStageNotes(e.target.value)}
                />
              </div>
            </div>
          )}

          {activeStage === 'shoot' && (
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Shoot Details
              </h4>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Raw Shoot Video Link
                </label>
                <input
                  type="url"
                  className="input w-full text-xs"
                  placeholder="Paste Google Drive link or video URL..."
                  value={rawVideoLink}
                  onChange={(e) => setRawVideoLink(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Shoot Notes
                </label>
                <textarea
                  rows={3}
                  className="input w-full text-xs"
                  placeholder="Filming instructions and remarks..."
                  value={stageNotes}
                  onChange={(e) => setStageNotes(e.target.value)}
                />
              </div>
            </div>
          )}

          {activeStage === 'editing' && (
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Editing Details
                </h4>
                {project.linkedDraft?.videoUrl && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                    <Film className="h-3 w-3" />
                    Uploaded: {project.linkedDraft.videoName || 'Final video'}
                  </span>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Edited / Final Video Link
                </label>
                <input
                  type="url"
                  className="input w-full text-xs"
                  placeholder="Paste Google Drive link or video URL..."
                  value={editedVideoLink}
                  onChange={(e) => setEditedVideoLink(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Editing Notes / Remarks (Optional)
                </label>
                <textarea
                  rows={3}
                  className="input w-full text-xs"
                  placeholder="Pacing, captions style, music cues, or remarks..."
                  value={stageNotes}
                  onChange={(e) => setStageNotes(e.target.value)}
                />
              </div>

              {editedVideoLink.trim() ? (
                <div className="rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 p-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    Would you like to upload this video to your content?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveStage()}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                    >
                      No, not now
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void openComposer('video', false, true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      Yes, upload video <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-slate-500">
                    Or upload the final video directly in Content Composer.
                  </span>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void openComposer('video', false, true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-medium hover:bg-indigo-50 dark:hover:bg-indigo-950/40 disabled:opacity-50"
                  >
                    Upload Video <ExternalLink className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          )}

          {activeStage === 'metadata' && (
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Metadata Stage
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Edit titles, captions, hashtags, and thumbnails in Main Content Composer.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void openComposer('details', false, true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  Open Post Details <ExternalLink className="h-3.5 w-3.5" />
                </button>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Remarks (Optional)
                </label>
                <textarea
                  rows={2}
                  className="input w-full text-xs"
                  placeholder="Optional metadata notes..."
                  value={stageNotes}
                  onChange={(e) => setStageNotes(e.target.value)}
                />
              </div>
            </div>
          )}

          {activeStage === 'publish' && (
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Publish Stage
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Select accounts and publish or schedule inside Main Content Composer.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void openComposer('details', true, true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  Open Review &amp; Publish <ExternalLink className="h-3.5 w-3.5" />
                </button>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Remarks (Optional)
                </label>
                <textarea
                  rows={2}
                  className="input w-full text-xs"
                  placeholder="Optional publish notes..."
                  value={stageNotes}
                  onChange={(e) => setStageNotes(e.target.value)}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Close
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveStage()}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            {saving ? 'Saving...' : `Save ${STAGE_META[activeStage].label} Stage`}
          </button>
        </div>
      </div>
    </div>
  );
}
