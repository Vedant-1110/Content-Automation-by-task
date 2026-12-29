import { useState } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { ContentProject } from './plannerTypes';

interface ShootStageModalProps {
  project: ContentProject;
  onClose: () => void;
  onSaved: (project: ContentProject) => void;
}

function formatYyyyMmDdInTz(iso: string, timeZone: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    return y && m && day ? `${y}-${m}-${day}` : '';
  } catch {
    return '';
  }
}

function toDisplayDdMmYyyy(yyyyMmDd: string): string {
  if (!yyyyMmDd) return '';
  const [y, m, d] = yyyyMmDd.split('-');
  return y && m && d ? `${d}-${m}-${y}` : yyyyMmDd;
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function ShootStageModal({ project, onClose, onSaved }: ShootStageModalProps) {
  const stage = project.stages.find((s) => s.type === 'shoot');
  const stageContent = (stage?.content || {}) as Record<string, unknown>;

  const startDateYyyyMmDd = formatYyyyMmDdInTz(project.createdAt, project.timezone);
  const startDateDisplay = toDisplayDdMmYyyy(startDateYyyyMmDd);
  const completionDateDisplay = stage?.scheduledDate
    ? toDisplayDdMmYyyy(stage.scheduledDate)
    : 'Not scheduled';

  const initialRawVideoLink =
    typeof stageContent.rawVideoLink === 'string' ? stageContent.rawVideoLink : '';
  const initialRemarks =
    (typeof stageContent.remarks === 'string' && stageContent.remarks) ||
    stage?.notes ||
    (typeof stageContent.instructions === 'string' ? stageContent.instructions : '') ||
    '';

  const [rawVideoLink, setRawVideoLink] = useState(initialRawVideoLink);
  const [remarks, setRemarks] = useState(initialRemarks);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedLink = rawVideoLink.trim();
    if (trimmedLink && !isValidHttpUrl(trimmedLink)) {
      setError('Raw Shoot Video Link must be a valid HTTP or HTTPS URL.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ project: ContentProject }>(
        `/calendar/projects/${project.id}/stages/shoot`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            notes: remarks,
            content: {
              rawVideoLink: trimmedLink,
              remarks,
            },
          }),
        }
      );
      onSaved(res.project);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Failed to save shoot stage.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden my-6"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
            Shoot — {project.topic}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Topic Name
            </label>
            <input
              type="text"
              readOnly
              value={project.topic}
              className="input w-full text-xs bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 cursor-default"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Raw Shoot Video Link
            </label>
            <input
              type="url"
              value={rawVideoLink}
              onChange={(e) => setRawVideoLink(e.target.value)}
              placeholder="Paste Google Drive link or video URL..."
              className="input w-full text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Start Date
              </label>
              <input
                type="text"
                readOnly
                value={startDateDisplay}
                className="input w-full text-xs bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 cursor-default"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Completion Date
              </label>
              <input
                type="text"
                readOnly
                value={completionDateDisplay}
                className="input w-full text-xs bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 cursor-default"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Comments / Remarks (Optional)
            </label>
            <textarea
              rows={4}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Write or paste filming instructions, notes, links or other remarks..."
              className="input w-full text-xs"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  );
}
