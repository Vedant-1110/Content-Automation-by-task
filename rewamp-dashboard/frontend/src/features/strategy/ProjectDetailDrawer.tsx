import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  ExternalLink,
  Film,
  Loader2,
  Send,
  Sparkles,
  Trash2,
  Upload,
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

interface AccountItem {
  id: string;
  platform: string;
  name: string;
  handle?: string | null;
  status: string;
}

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
  const [scriptText, setScriptText] = useState('');
  const [scriptLang, setScriptLang] = useState('English');
  const [scriptTone, setScriptTone] = useState('Conversational');
  const [scriptDuration, setScriptDuration] = useState(60);
  const [generatingScript, setGeneratingScript] = useState(false);

  const [shootInstructions, setShootInstructions] = useState('');
  const [shootEquipment, setShootEquipment] = useState('');
  const [shootLocation, setShootLocation] = useState('');
  const [shootRequirements, setShootRequirements] = useState('');

  const [editInstructions, setEditInstructions] = useState('');
  const [editRequirements, setEditRequirements] = useState('');
  const [uploadingVideo, setUploadingVideo] = useState(false);

  const [metaTitle, setMetaTitle] = useState('');
  const [metaDescription, setMetaDescription] = useState('');
  const [metaCaption, setMetaCaption] = useState('');
  const [metaHashtags, setMetaHashtags] = useState('');
  const [metaThumbUrl, setMetaThumbUrl] = useState('');
  const [generatingMeta, setGeneratingMeta] = useState(false);
  const [generatingThumb, setGeneratingThumb] = useState(false);

  // Publish stage state
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [publishMode, setPublishMode] = useState<'now' | 'schedule'>('now');
  const [publishScheduleAt, setPublishScheduleAt] = useState('');
  const [ytPrivacy, setYtPrivacy] = useState('private');
  const [ytMadeForKids, setYtMadeForKids] = useState<boolean | null>(null);
  const [publishing, setPublishing] = useState(false);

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
    setStageNotes(s.notes || '');
    setStageReminderEnabled(s.reminderEnabled);

    const c = s.content || {};
    const draft = project.linkedDraft;

    if (activeStage === 'script') {
      setScriptText(
        (typeof c.script === 'string' ? c.script : '') || draft?.script || ''
      );
      setScriptLang(typeof c.language === 'string' ? c.language : 'English');
      setScriptTone(typeof c.tone === 'string' ? c.tone : 'Conversational');
      setScriptDuration(typeof c.durationSec === 'number' ? c.durationSec : 60);
    } else if (activeStage === 'shoot') {
      setShootInstructions(typeof c.instructions === 'string' ? c.instructions : '');
      setShootEquipment(typeof c.equipment === 'string' ? c.equipment : '');
      setShootLocation(typeof c.location === 'string' ? c.location : '');
      setShootRequirements(typeof c.requirements === 'string' ? c.requirements : '');
    } else if (activeStage === 'editing') {
      setEditInstructions(typeof c.instructions === 'string' ? c.instructions : '');
      setEditRequirements(typeof c.requirements === 'string' ? c.requirements : '');
    } else if (activeStage === 'metadata') {
      setMetaTitle(
        (typeof c.title === 'string' ? c.title : '') || draft?.title || project.topic
      );
      setMetaDescription(
        (typeof c.description === 'string' ? c.description : '') || draft?.description || ''
      );
      setMetaCaption(
        (typeof c.caption === 'string' ? c.caption : '') || draft?.caption || ''
      );
      const tags = Array.isArray(c.hashtags)
        ? (c.hashtags as string[])
        : draft?.hashtags || [];
      setMetaHashtags(tags.join(', '));
      setMetaThumbUrl(
        (typeof c.thumbnailUrl === 'string' ? c.thumbnailUrl : '') ||
          draft?.thumbnailUrl ||
          ''
      );
    } else if (activeStage === 'publish') {
      if (s.scheduledDate) {
        const hhmm = s.scheduledTime || '09:00';
        setPublishScheduleAt(`${s.scheduledDate}T${hhmm}`);
      }
      apiFetch<{ accounts?: AccountItem[] }>('/accounts')
        .then((res) => {
          const list = (res.accounts || []).filter(
            (a) => a.status === 'ACTIVE' || a.status === 'CONNECTED'
          );
          setAccounts(list);
          const matching = list
            .filter((a) => project.platforms.includes(a.platform.toUpperCase()))
            .map((a) => a.id);
          setSelectedAccountIds(matching.length ? matching : list.map((a) => a.id));
        })
        .catch(() => {});
    }
  }, [activeStage, project]);

  const flashSaved = (msg: string) => {
    setSaveMsg(msg);
    setTimeout(() => setSaveMsg(null), 3000);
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
    if (activeStage === 'script') {
      return {
        script: scriptText,
        language: scriptLang,
        tone: scriptTone,
        durationSec: scriptDuration,
      };
    }
    if (activeStage === 'shoot') {
      return {
        instructions: shootInstructions,
        equipment: shootEquipment,
        location: shootLocation,
        requirements: shootRequirements,
      };
    }
    if (activeStage === 'editing') {
      return {
        instructions: editInstructions,
        requirements: editRequirements,
      };
    }
    if (activeStage === 'metadata') {
      const hashtags = metaHashtags
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);
      return {
        title: metaTitle.trim() || project.topic,
        description: metaDescription,
        caption: metaCaption,
        hashtags,
        thumbnailUrl: metaThumbUrl.trim(),
      };
    }
    return {};
  };

  const handleSaveStage = async (overrideStatus?: StageStatus) => {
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
    } catch (err) {
      setError((err as Error).message || 'Failed to save stage.');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateScript = async () => {
    setGeneratingScript(true);
    setError(null);
    try {
      const res = await apiFetch<{ script?: string }>('/automation/scripts', {
        method: 'POST',
        body: JSON.stringify({
          topic: topic.trim() || project.topic,
          platform: project.platforms[0] || 'YOUTUBE',
          tone: scriptTone,
          language: scriptLang,
          durationSeconds: scriptDuration,
          duration: `${scriptDuration} seconds`,
        }),
      });
      if (res.script) {
        setScriptText(res.script);
        flashSaved('AI script generated. Click Save Stage to persist.');
      }
    } catch (err) {
      setError((err as Error).message || 'Failed to generate script.');
    } finally {
      setGeneratingScript(false);
    }
  };

  const handleUploadVideo = async (file: File) => {
    if (!project.linkedDraftId) {
      setError('Linked draft missing. Save project first.');
      return;
    }
    setUploadingVideo(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('videoFile', file);
      form.append('draftId', project.linkedDraftId);
      await apiFetch('/automation/drafts/video', {
        method: 'POST',
        body: form,
      });
      const refreshed = await apiFetch<{ project: ContentProject }>(
        `/calendar/projects/${project.id}`
      );
      onUpdated(refreshed.project);
      flashSaved(`Video "${file.name}" linked to project.`);
    } catch (err) {
      setError((err as Error).message || 'Video upload failed.');
    } finally {
      setUploadingVideo(false);
    }
  };

  const handleGenerateMetadata = async () => {
    setGeneratingMeta(true);
    setError(null);
    try {
      const res = await apiFetch<{
        title?: string;
        description?: string;
        caption?: string;
        hashtags?: string[];
      }>('/automation/metadata', {
        method: 'POST',
        body: JSON.stringify({
          topic: topic.trim() || project.topic,
          script: project.linkedDraft?.script || scriptText,
          platform: project.platforms[0] || 'YOUTUBE',
        }),
      });
      if (res.title) setMetaTitle(res.title);
      if (res.description) setMetaDescription(res.description);
      if (res.caption) setMetaCaption(res.caption);
      if (Array.isArray(res.hashtags)) setMetaHashtags(res.hashtags.join(', '));
      flashSaved('Metadata generated. Click Save Stage to persist.');
    } catch (err) {
      setError((err as Error).message || 'Failed to generate metadata.');
    } finally {
      setGeneratingMeta(false);
    }
  };

  const handleGenerateThumbnail = async () => {
    setGeneratingThumb(true);
    setError(null);
    try {
      const res = await apiFetch<{ thumbnailUrl?: string; url?: string }>(
        '/automation/thumbnail',
        {
          method: 'POST',
          body: JSON.stringify({
            prompt: `${metaTitle || project.topic} — bold high-contrast creator thumbnail`,
            topic: project.topic,
          }),
        }
      );
      const url = res.thumbnailUrl || res.url;
      if (url) {
        setMetaThumbUrl(url);
        flashSaved('Thumbnail generated. Click Save Stage to persist.');
      }
    } catch (err) {
      setError((err as Error).message || 'Failed to generate thumbnail.');
    } finally {
      setGeneratingThumb(false);
    }
  };

  const handlePublish = async () => {
    if (selectedAccountIds.length === 0) {
      setError('Select at least one connected account.');
      return;
    }
    const selectedAccounts = accounts.filter((a) => selectedAccountIds.includes(a.id));
    const ytAcc = selectedAccounts.find((a) => a.platform === 'YOUTUBE');
    const igAcc = selectedAccounts.find((a) => a.platform === 'INSTAGRAM');
    const fbAcc = selectedAccounts.find((a) => a.platform === 'FACEBOOK');

    if (ytAcc && ytMadeForKids === null) {
      setError('Select whether this YouTube video is Made for Kids.');
      return;
    }
    if (publishMode === 'schedule' && !publishScheduleAt) {
      setError('Choose a future date and time to schedule.');
      return;
    }

    const draft = project.linkedDraft;
    const hasVideo = Boolean(draft?.videoUrl && !draft.videoUrl.startsWith('blob:'));
    if ((ytAcc || igAcc) && !hasVideo) {
      setError('Upload a video in the Editing stage before publishing to YouTube or Instagram.');
      return;
    }

    setPublishing(true);
    setError(null);
    try {
      const endpoint = publishMode === 'schedule' ? '/automation/schedule' : '/automation/upload';
      const scheduleIso =
        publishMode === 'schedule' ? new Date(publishScheduleAt).toISOString() : undefined;

      const targets: Record<string, unknown> = {};
      if (ytAcc) {
        targets.youtube = {
          accountId: ytAcc.id,
          privacyStatus: ytPrivacy,
          madeForKids: ytMadeForKids ?? false,
          tags: draft?.hashtags || [],
          ...(scheduleIso ? { scheduleAt: scheduleIso } : {}),
        };
      }
      if (igAcc) {
        targets.instagram = {
          accountId: igAcc.id,
          mediaType: 'REELS',
          ...(scheduleIso ? { scheduleAt: scheduleIso } : {}),
        };
      }
      if (fbAcc) {
        targets.facebook = {
          accountId: fbAcc.id,
          publishType: hasVideo ? 'video' : 'post',
          ...(scheduleIso ? { scheduleAt: scheduleIso } : {}),
        };
      }

      await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          id: project.linkedDraftId,
          title: draft?.title || project.topic,
          description: draft?.description || '',
          caption: draft?.caption || project.topic,
          hashtags: draft?.hashtags || [],
          thumbnailUrl: draft?.thumbnailUrl || undefined,
          videoUrl: draft?.videoUrl || undefined,
          targets,
        }),
      });

      const synced = await apiFetch<{ project: ContentProject }>(
        `/calendar/projects/${project.id}/sync-publish`,
        { method: 'POST' }
      );
      onUpdated(synced.project);
      flashSaved(
        publishMode === 'schedule'
          ? 'Publishing scheduled and synced with project.'
          : 'Publish request completed and synced.'
      );
    } catch (err) {
      setError((err as Error).message || 'Publishing failed.');
    } finally {
      setPublishing(false);
    }
  };

  const handleDeleteProject = async () => {
    if (!confirm(`Delete "${project.topic}" and all 5 production stages?`)) return;
    await apiFetch(`/calendar/projects/${project.id}`, { method: 'DELETE' });
    onDeleted(project.id);
  };

  const publishStatus = String(
    stageObj?.content?.publishStatus || project.linkedDraft?.status || ''
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45">
      <div className="w-full max-w-2xl h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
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
            {project.linkedDraftId && (
              <button
                type="button"
                onClick={() => navigate(`/dashboard/composer/${project.linkedDraftId}`)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                title="Open linked draft in full Composer"
              >
                Composer <ExternalLink className="h-3 w-3" />
              </button>
            )}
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
                <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Script Workspace (Synced with Content Studio)
                </h4>
                <button
                  type="button"
                  disabled={generatingScript}
                  onClick={() => void handleGenerateScript()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium disabled:opacity-50"
                >
                  {generatingScript ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  Generate with AI
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={scriptLang}
                  onChange={(e) => setScriptLang(e.target.value)}
                  className="input text-xs"
                >
                  <option value="English">English</option>
                  <option value="Hindi">Hindi</option>
                  <option value="Hinglish">Hinglish</option>
                </select>
                <select
                  value={scriptTone}
                  onChange={(e) => setScriptTone(e.target.value)}
                  className="input text-xs"
                >
                  <option value="Conversational">Conversational</option>
                  <option value="Educational">Educational</option>
                  <option value="Storytelling">Storytelling</option>
                  <option value="Direct">Direct</option>
                </select>
                <select
                  value={scriptDuration}
                  onChange={(e) => setScriptDuration(Number(e.target.value))}
                  className="input text-xs"
                >
                  <option value={30}>30 seconds</option>
                  <option value={60}>60 seconds</option>
                  <option value={180}>3 minutes</option>
                  <option value={300}>5 minutes</option>
                  <option value={600}>10 minutes</option>
                  <option value={900}>15 minutes</option>
                </select>
              </div>
              <textarea
                rows={8}
                className="input w-full text-xs font-mono"
                placeholder="Write, paste, or generate your script..."
                value={scriptText}
                onChange={(e) => setScriptText(e.target.value)}
              />
            </div>
          )}

          {activeStage === 'shoot' && (
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Shoot Plan &amp; Requirements
              </h4>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Shooting Instructions / Shot List
                </label>
                <textarea
                  rows={3}
                  className="input w-full text-xs"
                  placeholder="A-roll framing, B-roll shots, lighting notes..."
                  value={shootInstructions}
                  onChange={(e) => setShootInstructions(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Equipment</label>
                  <input
                    className="input w-full text-xs"
                    placeholder="Camera, mic, key light, tripod..."
                    value={shootEquipment}
                    onChange={(e) => setShootEquipment(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Location</label>
                  <input
                    className="input w-full text-xs"
                    placeholder="Studio desk, outdoor..."
                    value={shootLocation}
                    onChange={(e) => setShootLocation(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Other Requirements
                </label>
                <input
                  className="input w-full text-xs"
                  placeholder="Props, wardrobe, guest..."
                  value={shootRequirements}
                  onChange={(e) => setShootRequirements(e.target.value)}
                />
              </div>
            </div>
          )}

          {activeStage === 'editing' && (
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Editing Instructions &amp; Video Asset
              </h4>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Editing Instructions
                </label>
                <textarea
                  rows={3}
                  className="input w-full text-xs"
                  placeholder="Pacing, captions style, B-roll cues, music..."
                  value={editInstructions}
                  onChange={(e) => setEditInstructions(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Requirements / Deliverables
                </label>
                <input
                  className="input w-full text-xs"
                  placeholder="9:16 vertical export, burned-in captions..."
                  value={editRequirements}
                  onChange={(e) => setEditRequirements(e.target.value)}
                />
              </div>
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs min-w-0">
                  <Film className="h-4 w-4 text-sky-600 shrink-0" />
                  <span className="truncate text-slate-700 dark:text-slate-300">
                    {project.linkedDraft?.videoUrl
                      ? `Linked: ${project.linkedDraft.videoName || 'Uploaded video'}`
                      : 'No video asset linked yet'}
                  </span>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                  {uploadingVideo ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  {uploadingVideo ? 'Uploading...' : 'Upload Video'}
                  <input
                    type="file"
                    accept="video/*"
                    className="hidden"
                    disabled={uploadingVideo}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadVideo(f);
                    }}
                  />
                </label>
              </div>
            </div>
          )}

          {activeStage === 'metadata' && (
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Metadata &amp; Thumbnail (Synced with Draft)
                </h4>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={generatingMeta}
                    onClick={() => void handleGenerateMetadata()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium disabled:opacity-50"
                  >
                    {generatingMeta ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    AI Metadata
                  </button>
                  <button
                    type="button"
                    disabled={generatingThumb}
                    onClick={() => void handleGenerateThumbnail()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    {generatingThumb ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    AI Thumbnail
                  </button>
                </div>
              </div>
              <input
                className="input w-full text-xs"
                placeholder="Post / Video Title"
                value={metaTitle}
                onChange={(e) => setMetaTitle(e.target.value)}
              />
              <textarea
                rows={2}
                className="input w-full text-xs"
                placeholder="Description (YouTube / long-form)"
                value={metaDescription}
                onChange={(e) => setMetaDescription(e.target.value)}
              />
              <textarea
                rows={2}
                className="input w-full text-xs"
                placeholder="Caption (Instagram / Facebook)"
                value={metaCaption}
                onChange={(e) => setMetaCaption(e.target.value)}
              />
              <input
                className="input w-full text-xs"
                placeholder="Hashtags (comma separated)"
                value={metaHashtags}
                onChange={(e) => setMetaHashtags(e.target.value)}
              />
              <div className="space-y-2">
                <input
                  className="input w-full text-xs"
                  placeholder="Thumbnail URL"
                  value={metaThumbUrl}
                  onChange={(e) => setMetaThumbUrl(e.target.value)}
                />
                {metaThumbUrl && (
                  <img
                    src={metaThumbUrl}
                    alt="Project thumbnail"
                    className="w-48 aspect-video object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                  />
                )}
              </div>
            </div>
          )}

          {activeStage === 'publish' && (
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Publish or Schedule
                </h4>
                {publishStatus && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    Status: {publishStatus}
                  </span>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] text-slate-500">Connected Accounts</label>
                {accounts.length === 0 ? (
                  <p className="text-xs text-amber-600">
                    No active connected accounts found. Connect an account in Settings.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {accounts.map((acc) => {
                      const checked = selectedAccountIds.includes(acc.id);
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() =>
                            setSelectedAccountIds((prev) =>
                              prev.includes(acc.id)
                                ? prev.filter((x) => x !== acc.id)
                                : [...prev, acc.id]
                            )
                          }
                          className={`px-2.5 py-1.5 rounded-lg text-xs border ${
                            checked
                              ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-200 font-medium'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {acc.platform}: {acc.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {accounts.some(
                (a) => selectedAccountIds.includes(a.id) && a.platform === 'YOUTUBE'
              ) && (
                <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 dark:bg-slate-950/40 p-2.5">
                  <select
                    value={ytPrivacy}
                    onChange={(e) => setYtPrivacy(e.target.value)}
                    className="input text-xs"
                  >
                    <option value="private">YouTube: Private</option>
                    <option value="unlisted">YouTube: Unlisted</option>
                    <option value="public">YouTube: Public</option>
                  </select>
                  <select
                    value={ytMadeForKids === null ? '' : ytMadeForKids ? 'yes' : 'no'}
                    onChange={(e) =>
                      setYtMadeForKids(
                        e.target.value === '' ? null : e.target.value === 'yes'
                      )
                    }
                    className="input text-xs"
                  >
                    <option value="">Made for Kids? *</option>
                    <option value="no">No, not made for kids</option>
                    <option value="yes">Yes, made for kids</option>
                  </select>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="radio"
                    name="pubMode"
                    checked={publishMode === 'now'}
                    onChange={() => setPublishMode('now')}
                  />
                  <span>Publish Now</span>
                </label>
                <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="radio"
                    name="pubMode"
                    checked={publishMode === 'schedule'}
                    onChange={() => setPublishMode('schedule')}
                  />
                  <span>Schedule</span>
                </label>
                {publishMode === 'schedule' && (
                  <input
                    type="datetime-local"
                    value={publishScheduleAt}
                    onChange={(e) => setPublishScheduleAt(e.target.value)}
                    className="input text-xs"
                  />
                )}
              </div>

              <button
                type="button"
                disabled={publishing || accounts.length === 0}
                onClick={() => void handlePublish()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {publishing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {publishing
                  ? 'Processing...'
                  : publishMode === 'schedule'
                    ? 'Schedule Publish'
                    : 'Publish Now'}
              </button>
            </div>
          )}

          {/* Stage Notes */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {STAGE_META[activeStage].label} Notes
            </label>
            <textarea
              rows={2}
              className="input w-full text-xs"
              placeholder={`Notes for ${STAGE_META[activeStage].label.toLowerCase()}...`}
              value={stageNotes}
              onChange={(e) => setStageNotes(e.target.value)}
            />
          </div>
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
