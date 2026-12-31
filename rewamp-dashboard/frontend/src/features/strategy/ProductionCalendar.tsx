import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Trash2, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { PlatformLogo } from '../content/PlatformBadges';
import { CreateProjectModal } from './CreateProjectModal';
import { ProjectDetailDrawer } from './ProjectDetailDrawer';
import { ScriptStageModal } from './ScriptStageModal';
import { ShootStageModal } from './ShootStageModal';
import { EditingStageModal } from './EditingStageModal';
import { STAGE_META, type ContentProject, type StageType } from './plannerTypes';

type CalendarEvent = {
  id: string;
  kind: string;
  title: string;
  platform?: string;
  status?: string;
  startAt: string;
  description?: string;
  taskType?: string;
  priority?: string;
  assignee?: string;
  notes?: string;
  url?: string;
  thumbnailUrl?: string;
  accountName?: string;
  error?: string;
  projectId?: string;
  stageType?: StageType;
  stageLabel?: string;
  topic?: string;
  publishStatus?: string;
};
type CalendarAccount = { id: string; name: string; platform: string };
type Task = {
  title: string;
  description: string;
  taskType: string;
  platform: string;
  accountId: string | null;
  startAt: string;
  dueAt: string | null;
  priority: 'low' | 'normal' | 'high';
  assignee: string;
  status: 'todo' | 'in_progress' | 'done' | 'cancelled';
  notes: string;
  relatedContentId: string | null;
};
const blankTask = (): Task => ({
  title: '',
  description: '',
  taskType: 'general',
  platform: 'GENERAL',
  accountId: null,
  startAt: new Date().toISOString(),
  dueAt: null,
  priority: 'normal',
  assignee: '',
  status: 'todo',
  notes: '',
  relatedContentId: null,
});
const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();
const startOfMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1);
const eventColor = (platform?: string, stageType?: StageType) => {
  if (stageType && STAGE_META[stageType]) {
    return STAGE_META[stageType].eventClass;
  }
  return platform === 'YOUTUBE'
    ? 'border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40'
    : platform === 'INSTAGRAM'
      ? 'border-pink-200 dark:border-pink-800/60 text-pink-700 dark:text-pink-300 bg-pink-50 dark:bg-pink-950/40'
      : platform === 'FACEBOOK'
        ? 'border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40'
        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60';
};

export function ProductionCalendar() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [cursor, setCursor] = useState(startOfMonth(new Date()));
  const [view, setView] = useState<'month' | 'week' | 'day' | 'agenda'>('month');
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [accounts, setAccounts] = useState<CalendarAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [platform, setPlatform] = useState('all');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<{ date?: Date; event?: CalendarEvent } | null>(null);
  const [overflowDay, setOverflowDay] = useState<{ date: Date; events: CalendarEvent[] } | null>(null);
  const [task, setTask] = useState<Task>(blankTask());
  const [saving, setSaving] = useState(false);

  // Content Production Planner modals/drawers
  const [createProjectDate, setCreateProjectDate] = useState<Date | null>(null);
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [activeProject, setActiveProject] = useState<ContentProject | null>(null);
  const [activeStage, setActiveStage] = useState<StageType>('script');

  const range = useMemo(() => {
    const from = new Date(
      cursor.getFullYear(),
      cursor.getMonth(),
      view === 'month' ? -6 : cursor.getDate() - 7
    );
    const to = new Date(
      cursor.getFullYear(),
      cursor.getMonth() + 1,
      view === 'month' ? 14 : cursor.getDate() + 14
    );
    return { from: from.toISOString(), to: to.toISOString() };
  }, [cursor, view]);

  const activeRequest = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setLoading(true);
    setEvents([]);
    setError(null);
    try {
      const data = await apiFetch<{ events: CalendarEvent[]; accounts: CalendarAccount[] }>(
        `/calendar/events?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`,
        { skipCache: true, signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      setEvents(data.events || []);
      setAccounts(data.accounts || []);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError((err as Error).message || 'Failed to load calendar events.');
    } finally {
      if (activeRequest.current === controller) setLoading(false);
    }
  }, [range.from, range.to]);

  useEffect(() => {
    void load();
    return () => {
      activeRequest.current?.abort();
      activeRequest.current = null;
    };
  }, [load]);

  const openProjectById = async (projectId: string, stage: StageType = 'script') => {
    try {
      const res = await apiFetch<{ project: ContentProject }>(
        `/calendar/projects/${encodeURIComponent(projectId)}`,
        { skipCache: true }
      );
      if (stage === 'metadata' || stage === 'publish') {
        let draftId = res.project.linkedDraftId;
        if (!draftId) {
          const ensured = await apiFetch<{ linkedDraftId?: string | null }>(
            `/calendar/projects/${encodeURIComponent(projectId)}/ensure-draft`,
            { method: 'POST' }
          );
          draftId = ensured.linkedDraftId || null;
        }
        if (draftId) {
          navigate(`/dashboard/composer/${draftId}`, {
            state: {
              section: 'details',
              openPublish: stage === 'publish',
            },
          });
          return;
        }
      }
      setActiveStage(stage);
      setActiveProject(res.project);
    } catch (err) {
      setError((err as Error).message || 'Could not load project.');
    }
  };

  // Support deep-linking from Notifications: ?tab=calendar&projectId=...&stage=...
  useEffect(() => {
    const pid = searchParams.get('projectId');
    const stRaw = searchParams.get('stage') as StageType | null;
    if (pid) {
      const validStage: StageType =
        stRaw && ['script', 'shoot', 'editing', 'metadata', 'publish'].includes(stRaw)
          ? stRaw
          : 'script';
      void openProjectById(pid, validStage);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  useEffect(() => {
    if (!overflowDay) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOverflowDay(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [overflowDay]);

  const handleCloseDrawer = () => {
    setActiveProject(null);
    if (searchParams.has('projectId') || searchParams.has('stage')) {
      const next = new URLSearchParams(searchParams);
      next.delete('projectId');
      next.delete('stage');
      setSearchParams(next, { replace: true });
    }
  };

  const filtered = events.filter(
    (event) =>
      (platform === 'all' || event.platform === platform) &&
      (status === 'all' || event.status === status) &&
      (!search || event.title.toLowerCase().includes(search.toLowerCase()))
  );

  const days = Array.from(
    { length: 42 },
    (_, index) =>
      new Date(cursor.getFullYear(), cursor.getMonth(), index - startOfMonth(cursor).getDay() + 1)
  );

  const openNewProject = (date?: Date) => {
    setCreateProjectDate(date || null);
    setShowCreateProject(true);
  };

  const handleEventClick = (event: CalendarEvent) => {
    if (event.kind === 'project_stage' && event.projectId) {
      void openProjectById(event.projectId, event.stageType || 'script');
      return;
    }
    setModal({ event });
  };

  const saveTask = async () => {
    setSaving(true);
    try {
      await apiFetch('/calendar/tasks', { method: 'POST', body: JSON.stringify(task) });
      setModal(null);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const removeTask = async (event: CalendarEvent) => {
    if (event.kind !== 'task' || !confirm('Delete this production task?')) return;
    await apiFetch(`/calendar/tasks/${event.id.replace('task-', '')}`, { method: 'DELETE' });
    await load();
    setModal(null);
  };

  const selectedEvents = modal?.event ? [modal.event] : [];
  const monthLabel = cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const scheduledCount = filtered.filter(
    (e) => e.status === 'scheduled' || (e.kind === 'project_stage' && e.status !== 'completed')
  ).length;
  const publishedCount = filtered.filter((e) => e.status === 'published').length;
  const todoCount = filtered.filter(
    (e) =>
      (e.kind === 'task' && e.status !== 'done') ||
      (e.kind === 'project_stage' && e.status !== 'completed' && e.status !== 'skipped')
  ).length;

  return (
    <section className="space-y-4">
      {error && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          <span>{error}</span>
          <button type="button" onClick={() => void load()} className="font-semibold underline">
            Retry
          </button>
        </div>
      )}
      {loading && !events.length && (
        <div className="text-xs text-slate-500">Loading calendar events...</div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-indigo-600" />
            Production calendar
          </h2>
          <p className="text-sm text-slate-500">
            Plan content projects across Script, Shoot, Editing, Metadata, and Publish stages.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm hover:bg-slate-50 dark:hover:bg-slate-800"
            onClick={() => setCursor(startOfMonth(new Date()))}
          >
            Today
          </button>
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            <button
              className="p-2 hover:bg-slate-50 dark:hover:bg-slate-800"
              onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2 sm:px-3 text-sm font-semibold text-slate-900 dark:text-white min-w-[120px] sm:min-w-[140px] text-center">
              {monthLabel}
            </span>
            <button
              className="p-2 hover:bg-slate-50 dark:hover:bg-slate-800"
              onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <select
            className="input w-full sm:w-28"
            value={view}
            onChange={(e) => setView(e.target.value as typeof view)}
          >
            <option value="month">Month</option>
            <option value="week">Week</option>
            <option value="day">Day</option>
            <option value="agenda">Agenda</option>
          </select>
          <button
            type="button"
            className="w-full sm:w-auto px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
            onClick={() => openNewProject()}
          >
            <Plus className="inline h-4 w-4 mr-1" />
            Add Content
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Scheduled</div>
          <div className="text-lg font-semibold text-indigo-600">{scheduledCount}</div>
        </div>
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Published</div>
          <div className="text-lg font-semibold text-emerald-600">{publishedCount}</div>
        </div>
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Open Stages &amp; Tasks</div>
          <div className="text-lg font-semibold text-amber-600">{todoCount}</div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2">
        <input
          className="input w-full sm:max-w-xs"
          placeholder="Search events"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input w-full sm:w-36"
          value={platform}
          onChange={(e) => setPlatform(e.target.value)}
        >
          <option value="all">All platforms</option>
          <option value="YOUTUBE">YouTube</option>
          <option value="INSTAGRAM">Instagram</option>
          <option value="FACEBOOK">Facebook</option>
          <option value="GENERAL">General</option>
        </select>
        <select
          className="input w-full sm:w-36"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="all">All statuses</option>
          <option value="not_started">Not Started</option>
          <option value="in_progress">In Progress</option>
          <option value="completed">Completed</option>
          <option value="scheduled">Scheduled</option>
          <option value="published">Published</option>
          <option value="failed">Failed</option>
        </select>
      </div>

      {view === 'agenda' ? (
        <div className="space-y-2">
          {filtered.map((event) => (
            <button
              key={event.id}
              className={`w-full text-left p-4 rounded-xl border ${eventColor(event.platform, event.stageType)}`}
              onClick={() => handleEventClick(event)}
            >
              <strong>{event.title}</strong>
              <p className="text-xs mt-1">
                {new Date(event.startAt).toLocaleString()} · {event.status || 'scheduled'}
              </p>
            </button>
          ))}
          {!loading && !error && !filtered.length && (
            <p className="p-8 text-center text-sm text-slate-500">No events in this range.</p>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto bg-white dark:bg-slate-900">
          <div className="min-w-[680px]">
          <div className="grid grid-cols-7 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-500">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
              <div key={day} className="p-2.5 sm:p-3">
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((day) => {
              const dayEvents = filtered.filter((event) => sameDay(new Date(event.startAt), day));
              const inMonth = day.getMonth() === cursor.getMonth();
              return (
                <div
                  key={day.toISOString()}
                  className={`group min-h-24 sm:min-h-28 p-2 border-t border-r border-slate-100 dark:border-slate-800 ${
                    inMonth ? '' : 'bg-slate-50/70 dark:bg-slate-950/50'
                  }`}
                  onDoubleClick={() => openNewProject(day)}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div
                      className={`text-xs ${
                        sameDay(day, new Date())
                          ? 'inline-flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-white font-semibold'
                          : inMonth
                            ? 'text-slate-700 dark:text-slate-300'
                            : 'text-slate-400'
                      }`}
                    >
                      {day.getDate()}
                    </div>
                    <button
                      type="button"
                      onClick={() => openNewProject(day)}
                      className="sm:opacity-0 sm:group-hover:opacity-100 text-[10px] text-indigo-600 hover:underline transition-opacity"
                    >
                      + Add
                    </button>
                  </div>
                  <div className="space-y-1">
                    {dayEvents.slice(0, 3).map((event) => (
                      <button
                        key={event.id}
                        onClick={() => handleEventClick(event)}
                        className={`flex items-center gap-1 w-full truncate rounded border px-1.5 py-0.5 text-left text-[11px] ${eventColor(event.platform, event.stageType)}`}
                      >
                        {event.stageType && STAGE_META[event.stageType] ? (
                          <span
                            className={`h-1.5 w-1.5 rounded-full shrink-0 ${STAGE_META[event.stageType].dotClass}`}
                          />
                        ) : (
                          event.platform &&
                          event.platform !== 'GENERAL' && (
                            <PlatformLogo
                              platform={event.platform}
                              className={`scale-75 ${event.status === 'scheduled' ? 'opacity-55 grayscale-[35%]' : ''}`}
                            />
                          )
                        )}
                        <span className="truncate">{event.title}</span>
                      </button>
                    ))}
                    {dayEvents.length > 3 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOverflowDay({ date: day, events: dayEvents });
                        }}
                        className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        +{dayEvents.length - 3} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          </div>
        </div>
      )}

      {overflowDay && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
          onClick={() => setOverflowDay(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {overflowDay.date.toLocaleDateString('en-US', {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </h3>
                <p className="text-[11px] text-slate-500">{overflowDay.events.length} events</p>
              </div>
              <button
                type="button"
                onClick={() => setOverflowDay(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-3 max-h-[320px] overflow-y-auto space-y-1.5">
              {overflowDay.events.map((event) => (
                <button
                  key={event.id}
                  type="button"
                  onClick={() => {
                    setOverflowDay(null);
                    handleEventClick(event);
                  }}
                  className={`flex items-center justify-between gap-2 w-full rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${eventColor(event.platform, event.stageType)}`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {event.stageType && STAGE_META[event.stageType] ? (
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${STAGE_META[event.stageType].dotClass}`}
                      />
                    ) : (
                      event.platform &&
                      event.platform !== 'GENERAL' && (
                        <PlatformLogo platform={event.platform} className="scale-75 shrink-0" />
                      )
                    )}
                    <span className="truncate font-medium">{event.title}</span>
                  </div>
                  <span className="text-[10px] opacity-80 shrink-0">
                    {new Date(event.startAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    {event.status ? ` · ${event.status}` : ''}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {showCreateProject && (
        <CreateProjectModal
          initialDate={createProjectDate || undefined}
          onClose={() => setShowCreateProject(false)}
          onCreated={(proj) => {
            setShowCreateProject(false);
            void load();
            setActiveStage('script');
            setActiveProject(proj);
          }}
        />
      )}

      {activeProject && activeStage === 'script' && (
        <ScriptStageModal
          project={activeProject}
          onClose={handleCloseDrawer}
          onSaved={() => {
            void load();
          }}
        />
      )}

      {activeProject && activeStage === 'shoot' && (
        <ShootStageModal
          project={activeProject}
          onClose={handleCloseDrawer}
          onSaved={() => {
            void load();
          }}
        />
      )}

      {activeProject && activeStage === 'editing' && (
        <EditingStageModal
          project={activeProject}
          onClose={handleCloseDrawer}
          onSaved={() => {
            void load();
          }}
        />
      )}

      {activeProject &&
        activeStage !== 'script' &&
        activeStage !== 'shoot' &&
        activeStage !== 'editing' && (
        <ProjectDetailDrawer
          project={activeProject}
          initialStage={activeStage}
          onClose={handleCloseDrawer}
          onUpdated={(updated) => {
            setActiveProject(updated);
            void load();
          }}
          onDeleted={() => {
            handleCloseDrawer();
            void load();
          }}
        />
      )}

      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 overflow-y-auto">
          <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xl">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold">
                {selectedEvents.length ? 'Event details' : 'Create production task'}
              </h3>
              <button className="text-slate-500" onClick={() => setModal(null)}>
                Close
              </button>
            </div>
            {selectedEvents.length ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  {modal.event?.platform && modal.event.platform !== 'GENERAL' && (
                    <PlatformLogo
                      platform={modal.event.platform}
                      className={
                        modal.event.status === 'scheduled' ? 'opacity-55 grayscale-[35%]' : ''
                      }
                    />
                  )}
                  <h4 className="font-semibold">{modal.event?.title}</h4>
                </div>
                <p className="text-sm text-slate-500">
                  {modal.event?.platform || 'General'}
                  {modal.event?.accountName ? ` (${modal.event.accountName})` : ''} ·{' '}
                  {modal.event?.status || 'scheduled'}
                </p>
                <p className="text-sm">{new Date(modal.event!.startAt).toLocaleString()}</p>
                {modal.event?.error && (
                  <p className="text-sm text-rose-600">{modal.event.error}</p>
                )}
                {modal.event?.url && (
                  <a
                    className="text-indigo-600 hover:underline text-sm"
                    href={modal.event.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open published content
                  </a>
                )}
                {modal.event?.kind === 'task' && (
                  <button
                    className="text-rose-600 text-sm"
                    onClick={() => void removeTask(modal.event!)}
                  >
                    <Trash2 className="inline h-4 w-4 mr-1" />
                    Delete task
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <input
                  className="input"
                  placeholder="Task title"
                  value={task.title}
                  onChange={(e) => setTask({ ...task, title: e.target.value })}
                />
                <textarea
                  className="input"
                  placeholder="Description"
                  value={task.description}
                  onChange={(e) => setTask({ ...task, description: e.target.value })}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    className="input"
                    value={task.taskType}
                    onChange={(e) => setTask({ ...task, taskType: e.target.value })}
                  >
                    {[
                      'general',
                      'research',
                      'script writing',
                      'content creation',
                      'shooting',
                      'editing',
                      'thumbnail creation',
                      'review',
                      'approval',
                      'publishing',
                    ].map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                  <select
                    className="input"
                    value={task.platform}
                    onChange={(e) => setTask({ ...task, platform: e.target.value })}
                  >
                    <option value="GENERAL">General</option>
                    <option value="YOUTUBE">YouTube</option>
                    <option value="INSTAGRAM">Instagram</option>
                    <option value="FACEBOOK">Facebook</option>
                  </select>
                  <select
                    className="input"
                    value={task.accountId || ''}
                    onChange={(e) => setTask({ ...task, accountId: e.target.value || null })}
                  >
                    <option value="">No connected account</option>
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name} · {account.platform}
                      </option>
                    ))}
                  </select>
                  <input
                    className="input"
                    placeholder="Assignee"
                    value={task.assignee}
                    onChange={(e) => setTask({ ...task, assignee: e.target.value })}
                  />
                  <select
                    className="input"
                    value={task.priority}
                    onChange={(e) =>
                      setTask({ ...task, priority: e.target.value as Task['priority'] })
                    }
                  >
                    <option value="low">Low priority</option>
                    <option value="normal">Normal priority</option>
                    <option value="high">High priority</option>
                  </select>
                </div>
                <input
                  className="input"
                  type="datetime-local"
                  value={task.startAt.slice(0, 16)}
                  onChange={(e) =>
                    setTask({ ...task, startAt: new Date(e.target.value).toISOString() })
                  }
                />
                <textarea
                  className="input"
                  placeholder="Notes"
                  value={task.notes}
                  onChange={(e) => setTask({ ...task, notes: e.target.value })}
                />
                <div className="flex justify-end gap-2">
                  <button
                    className="px-3 py-2 rounded-lg border"
                    onClick={() => setModal(null)}
                  >
                    Cancel
                  </button>
                  <button
                    className="px-3 py-2 rounded-lg bg-indigo-600 text-white"
                    disabled={!task.title.trim() || saving}
                    onClick={() => void saveTask()}
                  >
                    {saving ? 'Saving…' : 'Save task'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
