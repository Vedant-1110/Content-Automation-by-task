import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Circle,
  Compass,
  FileText,
  Inbox,
  Link2,
  Plus,
  Send,
  Sparkles,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useDashboard } from '../../providers/dashboard';
import { Button, EmptyState, ErrorState, Skeleton, StatusChip } from '../../components/ui';
import { PlatformLogo } from '../content/PlatformBadges';

interface ChecklistStep {
  id: string;
  label: string;
  completed: boolean;
  skipped: boolean;
  optional: boolean;
  href: string;
}

interface HomeDraft {
  id: string;
  title: string;
  platform: string;
  updatedAt: string;
  lastOpenSection: string;
  completedSteps: number;
  totalSteps: number;
  contentType: string;
  thumbnailUrl?: string | null;
}

interface ScheduledPost {
  id: string;
  title: string;
  platform: string;
  status: string;
  scheduledAt: string;
  thumbnailUrl?: string | null;
}

interface ActivityEvent {
  id: string;
  kind: 'published' | 'scheduled' | 'failed' | 'account' | 'automation' | 'inbox';
  title: string;
  detail: string;
  timestamp: string;
  href: string;
}

interface HomePayload {
  isFirstTimeUser: boolean;
  checklist: {
    dismissed: boolean;
    completedCount: number;
    totalCount: number;
    steps: ChecklistStep[];
  };
  counts: {
    drafts: number;
    scheduled: number;
    published: number;
    connectedAccounts: number;
    unreadInbox: number;
  };
  drafts: HomeDraft[];
  upcomingSchedule: ScheduledPost[];
  recentActivity: ActivityEvent[];
  performance: {
    days: number;
    hasConnectedAccounts: boolean;
    hasVideoData: boolean;
    views: number;
    engagement: number;
    engagementRate: number | null;
    followers: number;
    publishedVideos: number;
    clicksSupported: boolean;
  };
  recommendation: {
    title: string;
    message: string;
    ctaLabel: string;
    href: string;
  } | null;
}

const STEP_LABELS: Record<string, string> = {
  idea: 'Idea',
  personalize: 'Personalize',
  script: 'Script',
  video: 'Video',
  thumbnail: 'Thumbnail',
  details: 'Post details',
};

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatRelative(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString();
}

function activityIcon(kind: ActivityEvent['kind']) {
  switch (kind) {
    case 'published':
      return <Send className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    case 'scheduled':
      return <Calendar className="h-4 w-4 text-[var(--qs-accent)] shrink-0" />;
    case 'account':
      return <Link2 className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />;
    case 'automation':
      return <Zap className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />;
    case 'inbox':
      return <Inbox className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />;
    default:
      return <Activity className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />;
  }
}

export function HomePage() {
  const { session } = useDashboard();
  const navigate = useNavigate();
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [data, setData] = useState<HomePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);

  const loadHome = useCallback(async (rangeDays = days, skipCache = false) => {
    setError(null);
    try {
      const res = await apiFetch<HomePayload>(
        `/workspace/home?days=${rangeDays}`,
        skipCache ? { skipCache: true } : {}
      );
      setData(res);
    } catch (err) {
      setError((err as Error).message || 'Could not load your workspace overview.');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void loadHome(days);
  }, [days, loadHome]);

  const userName = session.status === 'authenticated' ? session.user.name || 'Creator' : 'Creator';
  const greeting = useMemo(() => getTimeGreeting(), []);

  const skipStep = async (stepId: string) => {
    if (!data) return;
    setData((prev) =>
      prev
        ? {
            ...prev,
            checklist: {
              ...prev.checklist,
              steps: prev.checklist.steps.map((s) => (s.id === stepId ? { ...s, skipped: true } : s)),
            },
          }
        : prev
    );
    await apiFetch('/workspace/home/checklist', {
      method: 'PATCH',
      body: JSON.stringify({ skipStepId: stepId }),
    }).catch(() => {});
  };

  const dismissChecklist = async () => {
    if (!data) return;
    setData((prev) => (prev ? { ...prev, checklist: { ...prev.checklist, dismissed: true } } : prev));
    await apiFetch('/workspace/home/checklist', {
      method: 'PATCH',
      body: JSON.stringify({ dismissed: true }),
    }).catch(() => {});
  };

  const showChecklist =
    Boolean(data) &&
    !data!.checklist.dismissed &&
    data!.checklist.completedCount < data!.checklist.totalCount;

  const latestDraft = data?.drafts[0];
  const continueHref = latestDraft
    ? `/dashboard/composer/${latestDraft.id}`
    : data && data.counts.drafts > 0
      ? '/dashboard/drafts'
      : '/dashboard/create';

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-20 w-full" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
        <Skeleton className="h-56 w-full" />
      </div>
    );
  }

  const checklistSection = showChecklist && data && (
    <section
      aria-label="Getting started checklist"
      className="rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-pastel-lavender)] p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-bold text-[var(--qs-text)]">Getting Started Checklist</h2>
            <StatusChip
              label={`${data.checklist.completedCount}/${data.checklist.totalCount} completed`}
              tone="accent"
            />
          </div>
          <p className="mt-1 text-xs text-[var(--qs-text-secondary)]">
            Complete the essentials at your own pace. You can explore or create drafts anytime without connecting accounts first.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void dismissChecklist()}
          aria-label="Dismiss getting started checklist"
          className="inline-flex items-center gap-1 rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] px-2.5 py-1 text-xs font-medium text-[var(--qs-text)] hover:bg-[var(--qs-raised)]"
        >
          <X className="h-3.5 w-3.5" />
          Dismiss
        </button>
      </div>

      <div className="h-2.5 w-full overflow-hidden rounded-[var(--qs-radius-chip)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)]">
        <div
          className="h-full bg-[var(--qs-accent)] transition-all duration-300"
          style={{
            width: `${Math.max(
              6,
              Math.round((data.checklist.completedCount / Math.max(1, data.checklist.totalCount)) * 100)
            )}%`,
          }}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {data.checklist.steps.map((step, idx) => (
          <div
            key={step.id}
            className={`rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)] p-4 flex flex-col justify-between gap-3 transition-colors ${
              step.completed
                ? 'bg-[var(--qs-pastel-green)]'
                : step.skipped
                  ? 'bg-[var(--qs-surface)]/75 opacity-75'
                  : 'bg-[var(--qs-surface)]'
            }`}
          >
            <div className="flex items-start gap-2">
              {step.completed ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <Circle className="h-4 w-4 text-[var(--qs-text-secondary)] shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--qs-text-secondary)]">
                  Step {idx + 1}
                  {step.optional ? ' · Optional' : ''}
                </p>
                <p
                  className={`text-xs font-medium mt-0.5 ${
                    step.completed ? 'line-through text-[var(--qs-text-secondary)]' : 'text-[var(--qs-text)]'
                  }`}
                >
                  {step.label}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <Link
                to={step.href}
                className="text-xs font-semibold text-[var(--qs-accent)] hover:underline"
              >
                {step.completed ? 'Review' : 'Go →'}
              </Link>
              {step.optional && !step.completed && !step.skipped && (
                <button
                  type="button"
                  onClick={() => void skipStep(step.id)}
                  className="text-[11px] text-[var(--qs-text-secondary)] hover:text-[var(--qs-text)]"
                >
                  Skip
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );

  return (
    <div className="space-y-9">
      {/* A. Welcome Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight text-[var(--qs-text)]">
            {greeting}, {userName}
          </h1>
          <p className="mt-1 text-sm text-[var(--qs-text-secondary)]">
            {data?.isFirstTimeUser
              ? 'Follow the quick checklist below or jump straight into discovering trends and creating content.'
              : 'Pick up unfinished drafts, discover ideas in your niche, or schedule upcoming posts.'}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="relative">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setQuickMenuOpen((v) => !v)}
              icon={<ChevronDown className="h-3.5 w-3.5" />}
            >
              Quick Actions
            </Button>
            {quickMenuOpen && (
              <div
                onMouseLeave={() => setQuickMenuOpen(false)}
                className="absolute right-0 mt-1.5 z-40 w-56 rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-1.5 shadow-[var(--qs-shadow)] space-y-0.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => {
                    setQuickMenuOpen(false);
                    navigate('/dashboard/composer', { state: { section: 'idea' } });
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--qs-raised)]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[var(--qs-accent)]" />
                  Create from Idea
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickMenuOpen(false);
                    navigate('/dashboard/create');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--qs-raised)]"
                >
                  <FileText className="h-3.5 w-3.5 text-[var(--qs-accent)]" />
                  Paste Existing Script
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickMenuOpen(false);
                    navigate('/dashboard/create');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--qs-raised)]"
                >
                  <Upload className="h-3.5 w-3.5 text-[var(--qs-accent)]" />
                  Upload Ready Video
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickMenuOpen(false);
                    navigate('/dashboard/content?tab=calendar');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--qs-raised)]"
                >
                  <Calendar className="h-3.5 w-3.5 text-[var(--qs-accent)]" />
                  View Content Calendar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickMenuOpen(false);
                    navigate('/dashboard/settings?tab=accounts');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--qs-raised)]"
                >
                  <Link2 className="h-3.5 w-3.5 text-[var(--qs-accent)]" />
                  Connected Accounts ({data?.counts.connectedAccounts ?? 0})
                </button>
              </div>
            )}
          </div>

          <Button
            variant="primary"
            icon={<Plus className="h-4 w-4" />}
            onClick={() => navigate('/dashboard/create')}
          >
            Create a Post
          </Button>
        </div>
      </header>

      {error && <ErrorState message={error} onRetry={() => void loadHome(days, true)} />}

      {/* First-Time Users see Getting Started first */}
      {data?.isFirstTimeUser && checklistSection}

      {/* B. Four Main Quick Actions */}
      <section aria-label="Quick actions" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <button
          type="button"
          onClick={() => navigate('/dashboard/create')}
          className="text-left rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-pastel-lavender)] p-5 flex flex-col justify-between gap-5 shadow-[var(--qs-shadow-sm)] hover:translate-x-[-1px] hover:translate-y-[-1px] transition-transform"
        >
          <div className="space-y-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] text-[var(--qs-text)]">
              <Plus className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-[var(--qs-text)]">Create a Post</h2>
              <p className="mt-1 text-xs text-[var(--qs-text-secondary)]">
                Start creating content from scratch.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--qs-text)]">
            Start Creating <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => navigate(continueHref)}
          className="text-left rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-pastel-blue)] p-5 flex flex-col justify-between gap-5 shadow-[var(--qs-shadow-sm)] hover:translate-x-[-1px] hover:translate-y-[-1px] transition-transform"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] text-[var(--qs-text)]">
                <FileText className="h-4 w-4" />
              </span>
              <span className="rounded-[var(--qs-radius-chip)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] px-2 py-0.5 text-[11px] font-bold text-[var(--qs-text)]">
                {data?.counts.drafts ?? 0} draft{data?.counts.drafts === 1 ? '' : 's'}
              </span>
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--qs-text)]">Continue Draft</h2>
              <p className="mt-1 text-xs text-[var(--qs-text-secondary)]">
                Resume unfinished work cleanly.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--qs-text)]">
            Continue Editing <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => navigate('/dashboard/trends')}
          className="text-left rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-pastel-yellow)] p-5 flex flex-col justify-between gap-5 shadow-[var(--qs-shadow-sm)] hover:translate-x-[-1px] hover:translate-y-[-1px] transition-transform"
        >
          <div className="space-y-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] text-[var(--qs-text)]">
              <Compass className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-[var(--qs-text)]">Find Trending Ideas</h2>
              <p className="mt-1 text-xs text-[var(--qs-text-secondary)]">
                Explore popular content opportunities.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--qs-text)]">
            Explore Ideas <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => navigate('/dashboard/content?tab=calendar')}
          className="text-left rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-pastel-green)] p-5 flex flex-col justify-between gap-5 shadow-[var(--qs-shadow-sm)] hover:translate-x-[-1px] hover:translate-y-[-1px] transition-transform"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] text-[var(--qs-text)]">
                <Calendar className="h-4 w-4" />
              </span>
              {(data?.counts.scheduled ?? 0) > 0 && (
                <span className="rounded-[var(--qs-radius-chip)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] px-2 py-0.5 text-[11px] font-bold text-[var(--qs-text)]">
                  {data?.counts.scheduled} queued
                </span>
              )}
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--qs-text)]">Schedule Content</h2>
              <p className="mt-1 text-xs text-[var(--qs-text-secondary)]">
                Manage and plan upcoming posts.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--qs-text)]">
            Open Calendar <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>
      </section>

      {/* Returning Users see checklist tucked cleanly below Quick Actions if not completed/dismissed */}
      {!data?.isFirstTimeUser && checklistSection}

      {/* Main Workspace Grid: Drafts + Upcoming Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-7">
        {/* D. Continue Where You Left Off */}
        <section className="lg:col-span-2 rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--qs-text)]">
                Continue Where You Left Off
              </h2>
              <p className="text-xs text-[var(--qs-text-secondary)]">
                Recent unfinished drafts synced with Composer autosave
              </p>
            </div>
            <Link
              to="/dashboard/drafts"
              className="text-xs font-semibold text-[var(--qs-accent)] hover:underline"
            >
              View all drafts ({data?.counts.drafts ?? 0})
            </Link>
          </div>

          {!data?.drafts.length ? (
            <EmptyState
              message="No unfinished drafts yet. Start with a topic, script, or video to save your first draft."
              action={
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Plus className="h-4 w-4" />}
                  onClick={() => navigate('/dashboard/create')}
                >
                  Create Content
                </Button>
              }
            />
          ) : (
            <div className="space-y-2.5">
              {data.drafts.slice(0, 4).map((draft) => {
                const stepName = STEP_LABELS[draft.lastOpenSection] || 'Script';
                const pct = Math.round((draft.completedSteps / draft.totalSteps) * 100);
                return (
                  <div
                    key={draft.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-black/10 dark:border-white/10 p-3 hover:bg-[var(--qs-raised)]/40 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {draft.thumbnailUrl ? (
                        <img
                          src={draft.thumbnailUrl}
                          alt=""
                          className="h-12 w-20 rounded object-cover bg-[var(--qs-raised)] shrink-0"
                        />
                      ) : (
                        <div className="h-12 w-20 rounded bg-[var(--qs-raised)] flex items-center justify-center shrink-0">
                          <FileText className="h-4 w-4 text-[var(--qs-text-secondary)]" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-[var(--qs-text)] truncate">
                            {draft.title}
                          </p>
                          <StatusChip label={draft.contentType} tone="accent" />
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--qs-text-secondary)]">
                          <span>Step: {stepName}</span>
                          <span>·</span>
                          <span>
                            {draft.completedSteps}/{draft.totalSteps} completed
                          </span>
                          <span>·</span>
                          <span>Updated {formatRelative(draft.updatedAt)}</span>
                        </div>
                        <div className="h-1 w-full max-w-[220px] rounded-full bg-[var(--qs-raised)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--qs-accent)]"
                            style={{ width: `${Math.max(10, pct)}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<ArrowRight className="h-3.5 w-3.5" />}
                      onClick={() => navigate(`/dashboard/composer/${draft.id}`)}
                    >
                      Continue Editing
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* E. Upcoming Schedule */}
        <section className="rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--qs-text)]">Upcoming Schedule</h2>
              <p className="text-xs text-[var(--qs-text-secondary)]">Next queued posts</p>
            </div>
            <Link
              to="/dashboard/content?tab=calendar"
              className="text-xs font-semibold text-[var(--qs-accent)] hover:underline"
            >
              View Calendar
            </Link>
          </div>

          {!data?.upcomingSchedule.length ? (
            <div className="rounded-lg border border-dashed border-black/15 dark:border-white/15 p-5 text-center space-y-2">
              <Calendar className="mx-auto h-5 w-5 text-[var(--qs-text-secondary)]" />
              <p className="text-xs text-[var(--qs-text-secondary)]">
                No scheduled posts right now. Queue a post from the Composer or Content Calendar.
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigate('/dashboard/content?tab=calendar')}
              >
                Open Calendar
              </Button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.upcomingSchedule.map((item) => (
                <Link
                  key={item.id}
                  to={`/dashboard/composer/${item.id}`}
                  className="flex items-center gap-3 rounded-lg border border-black/10 dark:border-white/10 p-2.5 hover:bg-[var(--qs-raised)]/40 transition-colors"
                >
                  {item.thumbnailUrl ? (
                    <img
                      src={item.thumbnailUrl}
                      alt=""
                      className="h-10 w-16 rounded object-cover bg-[var(--qs-raised)] shrink-0"
                    />
                  ) : (
                    <div className="h-10 w-16 rounded bg-[var(--qs-raised)] flex items-center justify-center shrink-0">
                      <PlatformLogo platform={item.platform} />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[var(--qs-text)] truncate">
                      {item.title}
                    </p>
                    <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--qs-text-secondary)]">
                      <PlatformLogo platform={item.platform} />
                      <span>{new Date(item.scheduledAt).toLocaleString()}</span>
                    </div>
                  </div>
                  <StatusChip label={item.status} tone="accent" />
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* G. Performance Overview + F. Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-7">
        <section className="lg:col-span-2 rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--qs-text)]">Performance Overview</h2>
              <p className="text-xs text-[var(--qs-text-secondary)]">
                Real metrics synced from your connected channels
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)] p-0.5 text-xs">
                {([7, 30, 90] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDays(d)}
                    className={`rounded-[var(--qs-radius-chip)] px-2.5 py-1 font-semibold transition-colors ${
                      days === d
                        ? 'bg-[var(--qs-primary-fill)] text-[var(--qs-primary-fg)]'
                        : 'text-[var(--qs-text-secondary)] hover:text-[var(--qs-text)]'
                    }`}
                  >
                    {d}d
                  </button>
                ))}
              </div>
              <Link
                to="/dashboard/insights"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--qs-accent)] hover:underline"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Insights &amp; Strategy
              </Link>
            </div>
          </div>

          {!data?.performance.hasConnectedAccounts ? (
            <div className="rounded-[var(--qs-radius-control)] border-2 border-dashed border-[var(--qs-divider)]/40 p-6 text-center space-y-2.5">
              <p className="text-sm font-semibold text-[var(--qs-text)]">
                Connect a social account to view live analytics
              </p>
              <p className="text-xs text-[var(--qs-text-secondary)] max-w-md mx-auto">
                Publishing and live metrics require at least one connected channel. You can still discover ideas, write scripts, and save drafts anytime.
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigate('/dashboard/settings?tab=accounts')}
              >
                Connect Account
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)] bg-[var(--qs-raised)]/40 p-4">
                <p className="text-xs text-[var(--qs-text-secondary)]">Views ({days}d)</p>
                <p className="mt-1 text-2xl font-bold text-[var(--qs-text)]">
                  {data.performance.views.toLocaleString()}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--qs-text-secondary)]">
                  {data.performance.publishedVideos} synced videos
                </p>
              </div>
              <div className="rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)] bg-[var(--qs-raised)]/40 p-4">
                <p className="text-xs text-[var(--qs-text-secondary)]">Engagement</p>
                <p className="mt-1 text-2xl font-bold text-[var(--qs-text)]">
                  {data.performance.engagement.toLocaleString()}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--qs-text-secondary)]">
                  {data.performance.engagementRate !== null
                    ? `${data.performance.engagementRate}% rate`
                    : 'Likes + comments'}
                </p>
              </div>
              <div className="rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)] bg-[var(--qs-raised)]/40 p-4">
                <p className="text-xs text-[var(--qs-text-secondary)]">Followers</p>
                <p className="mt-1 text-2xl font-bold text-[var(--qs-text)]">
                  {data.performance.followers.toLocaleString()}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--qs-text-secondary)]">
                  Across {data.counts.connectedAccounts} active account{data.counts.connectedAccounts === 1 ? '' : 's'}
                </p>
              </div>
            </div>
          )}
        </section>

        {/* F. Recent Activity */}
        <section className="rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[var(--qs-text)]">Recent Activity</h2>
            <p className="text-xs text-[var(--qs-text-secondary)]">
              Publishing, inbox, automation, and account events
            </p>
          </div>

          {!data?.recentActivity.length ? (
            <p className="py-6 text-center text-xs text-[var(--qs-text-secondary)]">
              No workspace activity recorded yet. Published posts, connected accounts, and inbox events will appear here automatically.
            </p>
          ) : (
            <div className="divide-y divide-[var(--qs-divider)]/20">
              {data.recentActivity.slice(0, 6).map((act) => (
                <Link
                  key={act.id}
                  to={act.href}
                  className="flex items-start gap-2.5 py-2.5 hover:bg-[var(--qs-raised)]/40 rounded px-1 -mx-1 transition-colors"
                >
                  <div className="mt-0.5">{activityIcon(act.kind)}</div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-[var(--qs-text)] truncate">{act.title}</p>
                    <p className="text-[11px] text-[var(--qs-text-secondary)]">
                      {act.detail} · {formatRelative(act.timestamp)}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* H. Contextual Recommendation */}
      {data?.recommendation && (
        <section
          aria-label="Next recommended action"
          className="rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-pastel-peach)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] text-[var(--qs-accent)]">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--qs-accent)]">
                Suggested Next Step
              </p>
              <h3 className="text-sm font-semibold text-[var(--qs-text)]">
                {data.recommendation.title}
              </h3>
              <p className="text-xs text-[var(--qs-text-secondary)] mt-0.5">
                {data.recommendation.message}
              </p>
            </div>
          </div>
          <Button
            variant="primary"
            size="sm"
            icon={<ArrowRight className="h-3.5 w-3.5" />}
            onClick={() => navigate(data.recommendation!.href)}
          >
            {data.recommendation.ctaLabel}
          </Button>
        </section>
      )}
    </div>
  );
}
