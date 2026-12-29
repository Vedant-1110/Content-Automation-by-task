import { useState } from 'react';
import { Bell, Calendar, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { STAGE_META, STAGE_ORDER, type ContentProject, type StageType } from './plannerTypes';

interface CreateProjectModalProps {
  initialDate?: Date;
  onClose: () => void;
  onCreated: (project: ContentProject) => void;
}

function toYyyyMmDd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function CreateProjectModal({
  initialDate,
  onClose,
  onCreated,
}: CreateProjectModalProps) {
  const defaultDate = initialDate ? toYyyyMmDd(initialDate) : '';
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  const [topic, setTopic] = useState('');
  const [platforms, setPlatforms] = useState<string[]>(['YOUTUBE']);
  const [format, setFormat] = useState('Short / Reel');
  const [notes, setNotes] = useState('');
  const [defaultReminderTime, setDefaultReminderTime] = useState('09:00');
  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [schedules, setSchedules] = useState<
    Record<StageType, { date: string; time: string }>
  >({
    script: { date: defaultDate, time: '' },
    shoot: { date: '', time: '' },
    editing: { date: '', time: '' },
    metadata: { date: '', time: '' },
    publish: { date: '', time: '' },
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const togglePlatform = (p: string) => {
    setPlatforms((prev) =>
      prev.includes(p)
        ? prev.length > 1
          ? prev.filter((x) => x !== p)
          : prev
        : [...prev, p]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) {
      setError('Content topic is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const stageSchedules: Record<string, { date: string | null; time: string | null }> = {};
      for (const st of STAGE_ORDER) {
        stageSchedules[st] = {
          date: schedules[st].date.trim() || null,
          time: schedules[st].time.trim() || null,
        };
      }
      const res = await apiFetch<{ project: ContentProject }>('/calendar/projects', {
        method: 'POST',
        body: JSON.stringify({
          topic: topic.trim(),
          platforms,
          format,
          notes: notes.trim(),
          timezone: browserTz,
          defaultReminderTime,
          remindersEnabled,
          stageSchedules,
        }),
      });
      onCreated(res.project);
    } catch (err) {
      setError((err as Error).message || 'Failed to create content project.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl my-6">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3 mb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Calendar className="h-4 w-4 text-indigo-600" />
              New Content Production Project
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              One topic with 5 independently scheduled stages. Leave any date empty to plan later.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Content Topic *
            </label>
            <input
              required
              className="input w-full"
              placeholder="e.g. Laws of Human Nature — Breakdown"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Target Platforms
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(['YOUTUBE', 'INSTAGRAM', 'FACEBOOK'] as const).map((plat) => {
                  const active = platforms.includes(plat);
                  return (
                    <button
                      key={plat}
                      type="button"
                      onClick={() => togglePlatform(plat)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {plat}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Content Format
              </label>
              <select
                className="input w-full"
                value={format}
                onChange={(e) => setFormat(e.target.value)}
              >
                <option value="Short / Reel">Short / Reel</option>
                <option value="Long-form Video">Long-form Video</option>
                <option value="Carousel / Post">Carousel / Post</option>
              </select>
            </div>
          </div>

          {/* 5 Production Stages Schedule */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2.5 bg-slate-50/60 dark:bg-slate-950/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Production Stages (Optional Dates &amp; Times)
              </span>
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <Bell className="h-3.5 w-3.5 text-indigo-500" />
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={remindersEnabled}
                    onChange={(e) => setRemindersEnabled(e.target.checked)}
                    className="accent-indigo-600"
                  />
                  <span>Remind at</span>
                </label>
                <input
                  type="time"
                  value={defaultReminderTime}
                  disabled={!remindersEnabled}
                  onChange={(e) => setDefaultReminderTime(e.target.value)}
                  className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-xs"
                />
              </div>
            </div>

            <div className="space-y-2">
              {STAGE_ORDER.map((st) => {
                const meta = STAGE_META[st];
                return (
                  <div
                    key={st}
                    className="grid grid-cols-1 sm:grid-cols-[120px_1fr_130px] items-center gap-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className={`h-2.5 w-2.5 rounded-full ${meta.dotClass}`} />
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {meta.label}
                      </span>
                    </div>
                    <input
                      type="date"
                      aria-label={`${meta.label} date`}
                      value={schedules[st].date}
                      onChange={(e) =>
                        setSchedules((prev) => ({
                          ...prev,
                          [st]: { ...prev[st], date: e.target.value },
                        }))
                      }
                      className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
                    />
                    <input
                      type="time"
                      aria-label={`${meta.label} time`}
                      value={schedules[st].time}
                      onChange={(e) =>
                        setSchedules((prev) => ({
                          ...prev,
                          [st]: { ...prev[st], time: e.target.value },
                        }))
                      }
                      className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Project Notes (Optional)
            </label>
            <textarea
              rows={2}
              className="input w-full"
              placeholder="Hooks, references, or general production notes..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !topic.trim()}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              {saving ? 'Creating...' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
